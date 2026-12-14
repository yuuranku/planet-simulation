"use strict";
function civicArtPoint(q, u, v) {
  const back = (1 - u) * (1 - v), right = u * (1 - v), front = u * v, left = (1 - u) * v;
  return [
    q[0] * back + q[2] * right + q[4] * front + q[6] * left,
    q[1] * back + q[3] * right + q[5] * front + q[7] * left
  ];
}
function civicArtRect(path, q, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
  path.moveTo(...civicArtPoint(q, u0, v0));
  path.lineTo(...civicArtPoint(q, u1, v0));
  path.lineTo(...civicArtPoint(q, u1, v1));
  path.lineTo(...civicArtPoint(q, u0, v1));
  path.closePath();
}
function civicArtLine(path, q, u0, v0, u1, v1) {
  path.moveTo(...civicArtPoint(q, u0, v0));
  path.lineTo(...civicArtPoint(q, u1, v1));
}
function civicPavingOutline(path, q) {
  const forward = (q[2] - q[0]) * (q[7] - q[1]) >= (q[3] - q[1]) * (q[6] - q[0]);
  path.moveTo(q[0], q[1]);
  for (const i of forward ? [2, 4, 6] : [6, 4, 2]) path.lineTo(q[i], q[i + 1]);
  path.closePath();
}
const civicTilePatterns = /* @__PURE__ */ new WeakMap();
function civicPavingGrout(ctx, art, body) {
  let pattern = civicTilePatterns.get(ctx);
  if (!pattern) {
    const tile = document.createElement("canvas");
    tile.width = 48;
    tile.height = 56;
    const ink = tile.getContext("2d");
    ink.fillStyle = "rgba(115,95,68,.34)";
    ink.fillRect(0, 0, 48, 1.6);
    ink.fillRect(0, 28, 48, 1.6);
    ink.fillRect(0, 1.6, 1.6, 26.4);
    ink.fillRect(24, 29.6, 1.6, 26.4);
    pattern = ctx.createPattern(tile, "repeat");
    civicTilePatterns.set(ctx, pattern);
  }
  pattern.setTransform(art.pavingGrid);
  ctx.fillStyle = pattern;
  ctx.fill(body);
}
function buildCivicArt(d, roofTypes, fort) {
  const grounds = /* @__PURE__ */ new Map(), paving = new Path2D();
  const wells = [], caps = [], shutters = new Path2D();
  let axisArea = 0, pavingGrid, mound, rampCenter;
  const layers = { 4: "pool", 5: "stone", 6: "planting", 7: "earth" };
  for (let i = 0; i < d.yardKind.length; i++) {
    const layer = d.civicSurfaces[i] ?? layers[d.yardKind[i]];
    if (!layer)
      continue;
    const q = d.yards.subarray(i * 8, i * 8 + 8);
    const width = Math.hypot(q[2] - q[0], q[3] - q[1]), depth = Math.hypot(q[6] - q[0], q[7] - q[1]);
    if (width < 0.2 || depth < 0.2)
      continue;
    if (layer === "well") {
      wells.push([...civicArtPoint(q, 0.5, 0.5), Math.min(width, depth) * 0.47]);
      continue;
    }
    if (layer === "motte") {
      const [x, y] = civicArtPoint(q, 0.5, 0.5);
      mound = { x, y, r: Math.min(width, depth) / 2 };
      continue;
    }
    if (layer === "ramp") rampCenter = civicArtPoint(q, 0.5, 0.5);
    let group = grounds.get(layer);
    if (!group) {
      group = { body: new Path2D(), lines: new Path2D(), inset: new Path2D() };
      grounds.set(layer, group);
    }
    civicPavingOutline(group.body, q);
    if (["walk", "stone", "earth", "terrace", "steps"].includes(layer)) {
      civicPavingOutline(paving, q);
    }
    if (layer === "walk" || layer === "stone") {
      const area = width * depth;
      if (area > axisArea) {
        axisArea = area;
        const ux = (q[2] - q[0]) / width, uy = (q[3] - q[1]) / width, unit = 1 / 14;
        pavingGrid = new DOMMatrix([ux * unit, uy * unit, -uy * unit, ux * unit, q[0], q[1]]);
      }
    }
    if (layer === "foundation") {
      civicArtRect(group.inset, q, 0.08, 0.08, 0.92, 0.92);
      const n = Math.min(10, Math.ceil(width / 5));
      for (let k = 1; k < n; k++) civicArtLine(group.lines, q, k / n, 0.08, k / n, 0.92);
    }
    if (layer === "pool" || layer === "terrace" || layer === "planting") {
      const edge = layer === "pool" ? 0.74 : 0.55;
      const u = Math.min(0.19, edge / width), v = Math.min(0.19, edge / depth);
      civicArtRect(group.inset, q, u, v, 1 - u, 1 - v);
    }
    if (layer === "pool") {
      civicArtLine(group.lines, q, 0.2, 0.66, 0.41, 0.66);
      civicArtLine(group.lines, q, 0.51, 0.32, 0.82, 0.32);
    } else if (layer === "ramp") {
      const beams = Math.max(3, Math.round(depth / 1.7));
      for (let n = 1; n < beams; n++) civicArtLine(group.lines, q, 0.04, n / beams, 0.96, n / beams);
    } else if (layer === "steps") {
      const treads = Math.min(7, Math.max(2, Math.round(depth / 0.78)));
      for (let r = 1; r < treads; r++)
        civicArtLine(group.lines, q, 0.025, r / treads, 0.975, r / treads);
    } else if (layer === "earth") {
      civicArtLine(group.lines, q, 0.08, 0.14, 0.92, 0.14);
      civicArtLine(group.lines, q, 0.08, 0.86, 0.92, 0.86);
    }
  }
  const eaves = new Path2D(), prominent = new Path2D();
  for (let i = 0; i < d.partRoof.length; i++) {
    const q = d.parts.subarray(i * 8, i * 8 + 8);
    const width = Math.hypot(q[2] - q[0], q[3] - q[1]), depth = Math.hypot(q[6] - q[0], q[7] - q[1]);
    if (Math.min(width, depth) < 3)
      continue;
    const path = d.partH[i] >= 3 ? prominent : eaves;
    if (d.partRoof[i] === roofTypes.dome) {
      const [x, y] = civicArtPoint(q, 0.5, 0.5);
      path.moveTo(x + Math.min(width, depth) * 0.43, y);
      path.arc(x, y, Math.min(width, depth) * 0.43, 0, Math.PI * 2);
      continue;
    }
    const trim = d.partH[i] >= 3 ? 0.66 : 0.42;
    const u = Math.min(0.17, trim / width), v = Math.min(0.17, trim / depth);
    civicArtRect(path, q, u, v, 1 - u, 1 - v);
    if (d.partRoof[i] === roofTypes.tower) {
      civicArtRect(path, q, 0.24, 0.24, 0.76, 0.76);
      if (fort) caps.push(q);
    } else if (fort && Math.max(width, depth) > 6) {
      const along = width >= depth, count = Math.max(1, Math.floor(Math.max(width, depth) / 5));
      const h = 0.54 / Math.max(width, depth);
      for (let k = 0; k < count; k++) {
        const s = (k + 0.5) / count;
        if (along) civicArtRect(shutters, q, s - h, 0.79, s + h, 0.94);
        else civicArtRect(shutters, q, 0.79, s - h, 0.94, s + h);
      }
    }
  }
  let streetMouths;
  if (d.civicStreetLinks?.length) {
    streetMouths = new Path2D();
    for (const i of d.civicStreetLinks) civicPavingOutline(streetMouths, d.yards.subarray(i * 8, i * 8 + 8));
  }
  if (mound && rampCenter) mound.gate = Math.atan2(rampCenter[1] - mound.y, rampCenter[0] - mound.x);
  return { grounds, paving, pavingGrid, streetMouths, eaves, prominent, mound, wells, caps, shutters };
}
function paintCivicGround(ctx, art, scale, culture, bare) {
  const court = culture === "mideast" ? "#d9c6a0" : culture === "east" ? "#cbbfa3" : "#d6c6ad";
  const walk = culture === "mideast" ? "#e7d6b1" : "#e9dec2";
  const shades = {
    earth: "#cfb78b",
    stone: court,
    planting: bare ? "#bdad86" : "#9eae75",
    pool: "#ac9b79",
    walk,
    terrace: "#c8b99a",
    steps: "#e4d8bb",
    ramp: "#b59c74",
    bailey: "#cbbb98",
    track: "#d6c5a2"
  };
  const order = ["earth", "bailey", "walk", "stone", "planting", "pool", "terrace", "steps", "track", "ramp", "foundation"];
  const detail = scale >= 0.88;
  ctx.save();
  ctx.lineJoin = "round";
  if (scale >= 0.46) {
    ctx.strokeStyle = "rgba(104,82,56,.58)";
    ctx.lineWidth = 0.64;
    ctx.stroke(art.paving);
  }
  ctx.fillStyle = court;
  ctx.fill(art.paving);
  if (art.mound) {
    const { x, y, r } = art.mound;
    const slope = ctx.createLinearGradient(x - 0.75 * r, y - 0.65 * r, x + 0.75 * r, y + 0.65 * r);
    slope.addColorStop(0, "#b1af78");
    slope.addColorStop(0.53, "#a49f69");
    slope.addColorStop(1, "#887d57");
    ctx.fillStyle = slope;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(102,91,60,.47)";
    ctx.lineWidth = 0.38;
    ctx.stroke();
    ctx.fillStyle = "#c4b18b";
    ctx.beginPath();
    ctx.arc(x, y, 0.71 * r, 0, Math.PI * 2);
    ctx.fill();
    const gate = art.mound.gate ?? 0, radius = 0.7 * r;
    ctx.beginPath();
    ctx.arc(x, y, radius, gate + 0.35, gate + Math.PI * 2 - 0.35);
    ctx.lineWidth = 0.84;
    ctx.strokeStyle = "#70583c";
    ctx.stroke();
    if (detail) {
      const posts = Math.max(14, Math.round(radius * 2.7));
      ctx.fillStyle = "#594a36";
      for (let i = 0; i <= posts; i++) {
        const a = gate + 0.35 + i / posts * (Math.PI * 2 - 0.7);
        const dx = Math.cos(a), dy = Math.sin(a);
        ctx.beginPath();
        ctx.arc(x + radius * dx, y + radius * dy, 0.34, 0, Math.PI * 2);
        ctx.fill();
        if (i % 2) {
          ctx.beginPath();
          ctx.moveTo(x + dx * r * 0.78, y + dy * r * 0.78);
          ctx.lineTo(x + dx * r * 0.92, y + dy * r * 0.92);
          ctx.lineWidth = 0.22;
          ctx.strokeStyle = "rgba(92,83,54,.52)";
          ctx.stroke();
        }
      }
    }
  }
  for (const layer of order) {
    const group = art.grounds.get(layer);
    if (!group)
      continue;
    ctx.fillStyle = layer === "foundation" ? "#958165" : shades[layer];
    ctx.fill(group.body);
    if (layer === "foundation") {
      ctx.fillStyle = "#b3a383";
      ctx.fill(group.inset);
      ctx.strokeStyle = "#705e49";
      ctx.lineWidth = 0.36;
      ctx.setLineDash([1.2, 0.65]);
      ctx.stroke(group.body);
      ctx.setLineDash([]);
    }
    if (detail && (layer === "stone" || layer === "walk")) civicPavingGrout(ctx, art, group.body);
    if (scale >= 0.46 && (layer === "pool" || layer === "planting")) {
      ctx.strokeStyle = layer === "planting" ? "rgba(89,102,62,.52)" : "rgba(104,82,56,.58)";
      ctx.lineWidth = 0.34;
      ctx.stroke(group.body);
    }
    if (layer === "pool" || layer === "terrace" || layer === "planting") {
      ctx.fillStyle = layer === "pool" ? "#7599a6" : layer === "terrace" ? "#ddd0b0" : bare ? "#ccbe97" : "#aebb83";
      ctx.fill(group.inset);
    }
    if (layer === "planting" && art.grounds.has("walk")) {
      const footpath = art.grounds.get("walk").body;
      ctx.save();
      ctx.clip(group.body);
      ctx.fillStyle = walk;
      ctx.fill(footpath);
      if (detail) civicPavingGrout(ctx, art, footpath);
      ctx.restore();
    }
    if (detail || layer === "steps" && scale > 0.5) {
      ctx.strokeStyle = layer === "pool" ? "rgba(229,242,228,.60)" : layer === "steps" ? "rgba(118,95,67,.72)" : "rgba(113,96,70,.35)";
      ctx.lineWidth = layer === "steps" ? 0.39 : 0.22;
      ctx.stroke(group.lines);
      if (detail && (layer === "pool" || layer === "terrace")) {
        ctx.strokeStyle = "rgba(244,231,203,.58)";
        ctx.lineWidth = 0.28;
        ctx.stroke(group.inset);
      }
    }
  }
  for (const [x, y, r] of art.wells) {
    for (const [ratio, ink] of [[1, "#6b5944"], [0.84, "#ead6ac"], [0.59, "#435862"], [0.43, "#618e98"]]) {
      ctx.beginPath();
      ctx.arc(x, y, r * ratio, 0, Math.PI * 2);
      ctx.fillStyle = ink;
      ctx.fill();
    }
    if (scale > 1.35) {
      ctx.beginPath();
      ctx.moveTo(x - r * 0.96, y);
      ctx.lineTo(x + r * 0.96, y);
      ctx.lineWidth = 0.29;
      ctx.strokeStyle = "#6e482f";
      ctx.stroke();
    }
  }
  ctx.restore();
}
function paintCivicEntrance(ctx, art, scale, culture) {
  ctx.fillStyle = culture === "mideast" ? "#e7d6b1" : "#e9dec2";
  ctx.fill(art.streetMouths);
  if (scale >= 0.88 && art.pavingGrid) civicPavingGrout(ctx, art, art.streetMouths);
}
function paintCivicRoof(ctx, art, scale, ridge, texture, culture) {
  if (scale < 0.58)
    return;
  ctx.save();
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(40,29,24,.48)";
  ctx.lineWidth = 0.78;
  ctx.stroke(art.prominent);
  ctx.strokeStyle = "rgba(247,226,182,.49)";
  ctx.lineWidth = 0.32;
  ctx.stroke(art.prominent);
  ctx.strokeStyle = "rgba(246,224,188,.33)";
  ctx.lineWidth = 0.28;
  ctx.stroke(art.eaves);
  if (scale >= 1.05) {
    ctx.strokeStyle = "rgba(247,234,214,.27)";
    ctx.lineWidth = 0.21;
    ctx.stroke(texture);
    ctx.strokeStyle = "rgba(247,228,195,.42)";
    ctx.lineWidth = 0.3;
    ctx.stroke(ridge);
    if (scale > 1.45) {
      ctx.fillStyle = "rgba(50,38,31,.65)";
      ctx.fill(art.shutters);
      ctx.strokeStyle = "rgba(243,224,183,.65)";
      ctx.lineWidth = 0.16;
      ctx.stroke(art.shutters);
    }
  }
  for (const q of art.caps) {
    const edge = new Path2D(), deck = new Path2D(), corners = [];
    civicArtRect(edge, q, 0.17, 0.17, 0.83, 0.83);
    civicArtRect(deck, q, 0.22, 0.22, 0.78, 0.78);
    ctx.fillStyle = "#604833";
    ctx.fill(edge);
    ctx.fillStyle = "#d0b589";
    ctx.fill(deck);
    for (const [u, v] of [[0.27, 0.27], [0.73, 0.27], [0.73, 0.73], [0.27, 0.73]]) corners.push(civicArtPoint(q, u, v));
    const colors = culture === "east" ? ["#87918b", "#384346", "#525e60", "#697677"] : ["#bc7955", "#754534", "#8e523c", "#ad6849"];
    for (let k = 0; k < 4; k++) {
      ctx.beginPath();
      ctx.moveTo(...corners[k]);
      ctx.lineTo(...corners[(k + 1) % 4]);
      ctx.lineTo(...civicArtPoint(q, 0.5, 0.5));
      ctx.closePath();
      ctx.fillStyle = colors[k];
      ctx.strokeStyle = "#513c2c";
      ctx.lineWidth = 0.26;
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.restore();
}
const townCivicArt = { build: buildCivicArt, ground: paintCivicGround, entrance: paintCivicEntrance, roof: paintCivicRoof };
Object.defineProperty(globalThis, "TownCivicArt", { value: townCivicArt });
