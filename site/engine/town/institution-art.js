"use strict";
function civicArtPoint(q, u, v) {
    const back = (1 - u) * (1 - v), right = u * (1 - v), front = u * v, left = (1 - u) * v;
    return [q[0] * back + q[2] * right + q[4] * front + q[6] * left,
        q[1] * back + q[3] * right + q[5] * front + q[7] * left];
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
// One winding gives overlapping aprons and lanes a continuous silhouette.
function civicPavingOutline(path, q) {
    const forward = (q[2] - q[0]) * (q[7] - q[1]) >= (q[3] - q[1]) * (q[6] - q[0]);
    path.moveTo(q[0], q[1]);
    for (const i of forward ? [2, 4, 6] : [6, 4, 2]) path.lineTo(q[i], q[i + 1]);
    path.closePath();
}
const civicTilePatterns = new WeakMap();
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
function buildCivicArt(d, roofTypes) {
    const grounds = new Map(), paving = new Path2D();
    let axisArea = 0, pavingGrid;
    const layers = { 4: "pool", 5: "stone", 6: "planting", 7: "earth" };
    for (let i = 0; i < d.yardKind.length; i++) {
        const layer = d.civicSurfaces[i] ?? layers[d.yardKind[i]];
        if (!layer)
            continue;
        const q = d.yards.subarray(i * 8, i * 8 + 8);
        const width = Math.hypot(q[2] - q[0], q[3] - q[1]), depth = Math.hypot(q[6] - q[0], q[7] - q[1]);
        if (width < .2 || depth < .2)
            continue;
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
            // Align every joint to the same court, including angled and branching lanes.
            const area = width * depth;
            if (area > axisArea) {
                axisArea = area;
                const ux = (q[2] - q[0]) / width, uy = (q[3] - q[1]) / width, unit = 1 / 14;
                pavingGrid = new DOMMatrix([ux * unit, uy * unit, -uy * unit, ux * unit, q[0], q[1]]);
            }
        }
        if (layer === "pool" || layer === "terrace" || layer === "planting") {
            const edge = layer === "pool" ? .74 : .55;
            const u = Math.min(.19, edge / width), v = Math.min(.19, edge / depth);
            civicArtRect(group.inset, q, u, v, 1 - u, 1 - v);
        }
        if (layer === "pool") {
            civicArtLine(group.lines, q, .20, .66, .41, .66);
            civicArtLine(group.lines, q, .51, .32, .82, .32);
        }
        else if (layer === "steps") {
            const treads = Math.min(7, Math.max(2, Math.round(depth / .78)));
            for (let r = 1; r < treads; r++)
                civicArtLine(group.lines, q, .025, r / treads, .975, r / treads);
        }
        else if (layer === "earth") {
            civicArtLine(group.lines, q, .08, .14, .92, .14);
            civicArtLine(group.lines, q, .08, .86, .92, .86);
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
            const [x, y] = civicArtPoint(q, .5, .5);
            path.moveTo(x + Math.min(width, depth) * .43, y);
            path.arc(x, y, Math.min(width, depth) * .43, 0, Math.PI * 2);
            continue;
        }
        const trim = d.partH[i] >= 3 ? .66 : .42;
        const u = Math.min(.17, trim / width), v = Math.min(.17, trim / depth);
        civicArtRect(path, q, u, v, 1 - u, 1 - v);
        if (d.partRoof[i] === roofTypes.tower) {
            civicArtRect(path, q, .24, .24, .76, .76);
        }
    }
    let streetMouths;
    if (d.civicStreetLinks?.length) {
        streetMouths = new Path2D();
        for (const i of d.civicStreetLinks) civicPavingOutline(streetMouths, d.yards.subarray(i * 8, i * 8 + 8));
    }
    return { grounds, paving, pavingGrid, streetMouths, eaves, prominent };
}
function paintCivicGround(ctx, art, scale, culture, bare) {
    const court = culture === "mideast" ? "#d9c6a0" : culture === "east" ? "#cbbfa3" : "#d6c6ad";
    const walk = culture === "mideast" ? "#e7d6b1" : "#e9dec2";
    const shades = {
        earth: "#cfb78b", stone: court, planting: bare ? "#bdad86" : "#9eae75", pool: "#ac9b79",
        walk, terrace: "#c8b99a", steps: "#e4d8bb",
    };
    const order = ["earth", "walk", "stone", "planting", "pool", "terrace", "steps"];
    const detail = scale >= .88;
    ctx.save();
    ctx.lineJoin = "round";
    // Draw curbs first. The common base covers shared edges at T junctions and thresholds.
    if (scale >= .46) {
        ctx.strokeStyle = "rgba(104,82,56,.58)";
        ctx.lineWidth = .64;
        ctx.stroke(art.paving);
    }
    ctx.fillStyle = court;
    ctx.fill(art.paving);
    for (const layer of order) {
        const group = art.grounds.get(layer);
        if (!group)
            continue;
        ctx.fillStyle = shades[layer];
        ctx.fill(group.body);
        if (detail && (layer === "stone" || layer === "walk")) civicPavingGrout(ctx, art, group.body);
        if (scale >= .46 && (layer === "pool" || layer === "planting")) {
            ctx.strokeStyle = layer === "planting" ? "rgba(89,102,62,.52)" : "rgba(104,82,56,.58)";
            ctx.lineWidth = .34;
            ctx.stroke(group.body);
        }
        if (layer === "pool" || layer === "terrace" || layer === "planting") {
            ctx.fillStyle = layer === "pool" ? "#7599a6" : layer === "terrace" ? "#ddd0b0" : bare ? "#ccbe97" : "#aebb83";
            ctx.fill(group.inset);
        }
        // Garden beds can surround a branch of the path. Leave a paved passage through the bed.
        if (layer === "planting" && art.grounds.has("walk")) {
            const footpath = art.grounds.get("walk").body;
            ctx.save();
            ctx.clip(group.body);
            ctx.fillStyle = walk;
            ctx.fill(footpath);
            if (detail) civicPavingGrout(ctx, art, footpath);
            ctx.restore();
        }
        if (detail || (layer === "steps" && scale > .5)) {
            ctx.strokeStyle = layer === "pool" ? "rgba(229,242,228,.60)"
                : layer === "steps" ? "rgba(118,95,67,.72)" : "rgba(113,96,70,.35)";
            ctx.lineWidth = layer === "steps" ? .39 : .22;
            ctx.stroke(group.lines);
            if (detail && (layer === "pool" || layer === "terrace")) {
                ctx.strokeStyle = "rgba(244,231,203,.58)";
                ctx.lineWidth = .28;
                ctx.stroke(group.inset);
            }
        }
    }
    ctx.restore();
}
function paintCivicEntrance(ctx, art, scale, culture) {
    ctx.fillStyle = culture === "mideast" ? "#e7d6b1" : "#e9dec2";
    ctx.fill(art.streetMouths);
    if (scale >= .88 && art.pavingGrid) civicPavingGrout(ctx, art, art.streetMouths);
}
function paintCivicRoof(ctx, art, scale, ridge, texture) {
    if (scale < .58)
        return;
    ctx.save();
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(40,29,24,.48)";
    ctx.lineWidth = .78;
    ctx.stroke(art.prominent);
    ctx.strokeStyle = "rgba(247,226,182,.49)";
    ctx.lineWidth = .32;
    ctx.stroke(art.prominent);
    ctx.strokeStyle = "rgba(246,224,188,.33)";
    ctx.lineWidth = .28;
    ctx.stroke(art.eaves);
    if (scale >= 1.05) {
        ctx.strokeStyle = "rgba(247,234,214,.27)";
        ctx.lineWidth = .21;
        ctx.stroke(texture);
        ctx.strokeStyle = "rgba(247,228,195,.42)";
        ctx.lineWidth = .3;
        ctx.stroke(ridge);
    }
    ctx.restore();
}
const townCivicArt = { build: buildCivicArt, ground: paintCivicGround, entrance: paintCivicEntrance, roof: paintCivicRoof };
Object.defineProperty(globalThis, "TownCivicArt", { value: townCivicArt });
