interface CivicArtDetail {
    yards: Float32Array;
    yardKind: Uint8Array;
    civicSurfaces: Array<"walk" | "terrace" | "steps" | null>;
    parts: Float32Array;
    partRoof: Uint8Array;
    partH: Uint8Array;
}
type CivicArtLayer = "earth" | "stone" | "planting" | "pool" | "walk" | "terrace" | "steps";
type CivicQuad = ArrayLike<number>;
type ArtPoint = [number, number];
interface CivicGroundInk {
    body: Path2D;
    lines: Path2D;
    inset: Path2D;
}
interface InstitutionInk {
    grounds: Map<CivicArtLayer, CivicGroundInk>;
    eaves: Path2D;
    prominent: Path2D;
}

function civicArtPoint(q: CivicQuad, u: number, v: number): ArtPoint {
    return [q[0] + (q[2] - q[0]) * u + (q[6] - q[0]) * v,
        q[1] + (q[3] - q[1]) * u + (q[7] - q[1]) * v];
}

function civicArtRect(path: Path2D, q: CivicQuad, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    path.moveTo(...civicArtPoint(q, u0, v0));
    path.lineTo(...civicArtPoint(q, u1, v0));
    path.lineTo(...civicArtPoint(q, u1, v1));
    path.lineTo(...civicArtPoint(q, u0, v1));
    path.closePath();
}

function civicArtLine(path: Path2D, q: CivicQuad, u0: number, v0: number, u1: number, v1: number) {
    path.moveTo(...civicArtPoint(q, u0, v0));
    path.lineTo(...civicArtPoint(q, u1, v1));
}

function civicArtSlabs(path: Path2D, q: CivicQuad, width: number, depth: number, tile: number) {
    const rows = Math.max(1, Math.min(13, Math.round(depth / tile)));
    const columns = Math.max(1, Math.min(15, Math.round(width / (tile * 1.24))));
    for (let row = 0; row < rows; row++) {
        const v = row / rows, next = (row + 1) / rows;
        if (row) civicArtLine(path, q, .025, v, .975, v);
        const offset = row % 2 ? .5 : 0;
        for (let col = 1; col < columns + offset; col++) {
            const u = (col - offset) / columns;
            civicArtLine(path, q, u, Math.max(.028, v), u, Math.min(.972, next));
        }
    }
}

function buildCivicArt(d: CivicArtDetail, roofTypes: { dome: number; tower: number }): InstitutionInk {
    const grounds = new Map<CivicArtLayer, CivicGroundInk>();
    const layers: Record<number, CivicArtLayer> = { 4: "pool", 5: "stone", 6: "planting", 7: "earth" };
    for (let i = 0; i < d.yardKind.length; i++) {
        const layer = d.civicSurfaces[i] ?? layers[d.yardKind[i]];
        if (!layer) continue;
        const q = d.yards.subarray(i * 8, i * 8 + 8);
        const width = Math.hypot(q[2] - q[0], q[3] - q[1]), depth = Math.hypot(q[6] - q[0], q[7] - q[1]);
        if (width < .2 || depth < .2) continue;
        let group = grounds.get(layer);
        if (!group) {
            group = { body: new Path2D(), lines: new Path2D(), inset: new Path2D() };
            grounds.set(layer, group);
        }
        civicArtRect(group.body, q);
        if (layer === "pool" || layer === "terrace" || layer === "planting") {
            const edge = layer === "pool" ? .74 : .55;
            const u = Math.min(.19, edge / width), v = Math.min(.19, edge / depth);
            civicArtRect(group.inset, q, u, v, 1 - u, 1 - v);
        }
        if (layer === "pool") {
            civicArtLine(group.lines, q, .20, .66, .41, .66);
            civicArtLine(group.lines, q, .51, .32, .82, .32);
        } else if (layer === "steps") {
            const treads = Math.min(7, Math.max(2, Math.round(depth / .78)));
            for (let r = 1; r < treads; r++) civicArtLine(group.lines, q, .025, r / treads, .975, r / treads);
        } else if (layer === "stone" || layer === "walk") {
            civicArtSlabs(group.lines, q, width, depth, layer === "walk" ? 2.45 : 3.7);
        } else if (layer === "earth") {
            civicArtLine(group.lines, q, .08, .14, .92, .14);
            civicArtLine(group.lines, q, .08, .86, .92, .86);
        }
    }
    const eaves = new Path2D(), prominent = new Path2D();
    for (let i = 0; i < d.partRoof.length; i++) {
        const q = d.parts.subarray(i * 8, i * 8 + 8);
        const width = Math.hypot(q[2] - q[0], q[3] - q[1]), depth = Math.hypot(q[6] - q[0], q[7] - q[1]);
        if (Math.min(width, depth) < 3) continue;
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
    return { grounds, eaves, prominent };
}

function paintCivicGround(ctx: CanvasRenderingContext2D, art: InstitutionInk, scale: number, culture: string, bare: boolean) {
    const court = culture === "mideast" ? "#d9c6a0" : culture === "east" ? "#cbbfa3" : "#d6c6ad";
    const walk = culture === "mideast" ? "#e7d6b1" : "#e9dec2";
    const shades: Record<CivicArtLayer, string> = {
        earth: "#cfb78b", stone: court, planting: bare ? "#bdad86" : "#9eae75", pool: "#ac9b79",
        walk, terrace: "#c8b99a", steps: "#e4d8bb",
    };
    const order: CivicArtLayer[] = ["earth", "stone", "planting", "pool", "walk", "terrace", "steps"];
    const detail = scale >= .88;
    ctx.save();
    ctx.lineJoin = "round";
    for (const layer of order) {
        const group = art.grounds.get(layer);
        if (!group) continue;
        ctx.fillStyle = shades[layer];
        ctx.fill(group.body);
        if (scale >= .46) {
            ctx.strokeStyle = layer === "planting" ? "rgba(89,102,62,.52)" : "rgba(104,82,56,.58)";
            ctx.lineWidth = layer === "steps" || layer === "terrace" ? .46 : .34;
            ctx.stroke(group.body);
        }
        if (layer === "pool" || layer === "terrace" || layer === "planting") {
            ctx.fillStyle = layer === "pool" ? "#7599a6" : layer === "terrace" ? "#ddd0b0" : bare ? "#ccbe97" : "#aebb83";
            ctx.fill(group.inset);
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

function paintCivicRoof(ctx: CanvasRenderingContext2D, art: InstitutionInk, scale: number, ridge: Path2D, texture: Path2D) {
    if (scale < .58) return;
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

const townCivicArt = { build: buildCivicArt, ground: paintCivicGround, roof: paintCivicRoof };
Object.defineProperty(globalThis, "TownCivicArt", { value: townCivicArt });
