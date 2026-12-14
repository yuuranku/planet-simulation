interface CivicArtDetail {
    yards: Float32Array;
    yardKind: Uint8Array;
    civicSurfaces: Array<CivicArtLayer | null>;
    civicStreetLinks?: number[];
    parts: Float32Array;
    partRoof: Uint8Array;
    partH: Uint8Array;
}
type CivicArtLayer = "earth" | "stone" | "planting" | "pool" | "walk" | "terrace" | "steps" | "well" | "motte" | "ramp" | "bailey" | "track" | "foundation";
type CivicQuad = ArrayLike<number>;
type ArtPoint = [number, number];
interface CivicGroundInk {
    body: Path2D;
    lines: Path2D;
    inset: Path2D;
}
interface CivicArtMound {
    x: number;
    y: number;
    r: number;
    gate?: number;
}
interface InstitutionInk {
    grounds: Map<CivicArtLayer, CivicGroundInk>;
    paving: Path2D;
    pavingGrid: DOMMatrix;
    streetMouths: Path2D;
    eaves: Path2D;
    prominent: Path2D;
    mound: CivicArtMound | undefined;
    wells: number[][];
    caps: CivicQuad[];
    shutters: Path2D;
}

function civicArtPoint(q: CivicQuad, u: number, v: number): ArtPoint {
    const back = (1 - u) * (1 - v), right = u * (1 - v), front = u * v, left = (1 - u) * v;
    return [q[0] * back + q[2] * right + q[4] * front + q[6] * left,
        q[1] * back + q[3] * right + q[5] * front + q[7] * left];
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

// One winding gives overlapping aprons and lanes a continuous silhouette.
function civicPavingOutline(path: Path2D, q: CivicQuad) {
    const forward = (q[2] - q[0]) * (q[7] - q[1]) >= (q[3] - q[1]) * (q[6] - q[0]);
    path.moveTo(q[0], q[1]);
    for (const i of forward ? [2, 4, 6] : [6, 4, 2]) path.lineTo(q[i], q[i + 1]);
    path.closePath();
}

const civicTilePatterns = new WeakMap<CanvasRenderingContext2D, CanvasPattern>();

function civicPavingGrout(ctx: CanvasRenderingContext2D, art: InstitutionInk, body: Path2D) {
    let pattern = civicTilePatterns.get(ctx);
    if (!pattern) {
        const tile = document.createElement("canvas");
        tile.width = 48;
        tile.height = 56;
        const ink = tile.getContext("2d")!;
        ink.fillStyle = "rgba(115,95,68,.34)";
        ink.fillRect(0, 0, 48, 1.6);
        ink.fillRect(0, 28, 48, 1.6);
        ink.fillRect(0, 1.6, 1.6, 26.4);
        ink.fillRect(24, 29.6, 1.6, 26.4);
        pattern = ctx.createPattern(tile, "repeat")!;
        civicTilePatterns.set(ctx, pattern);
    }
    pattern.setTransform(art.pavingGrid);
    ctx.fillStyle = pattern;
    ctx.fill(body);
}

function buildCivicArt(d: CivicArtDetail, roofTypes: { dome: number; tower: number }, fort?: boolean): InstitutionInk {
    const grounds = new Map<CivicArtLayer, CivicGroundInk>(), paving = new Path2D();
    const wells: number[][] = [], caps: CivicQuad[] = [], shutters = new Path2D();
    let axisArea = 0, pavingGrid!: DOMMatrix, mound: CivicArtMound | undefined, rampCenter: ArtPoint | undefined;
    const layers: Record<number, CivicArtLayer> = { 4: "pool", 5: "stone", 6: "planting", 7: "earth" };
    for (let i = 0; i < d.yardKind.length; i++) {
        const layer = d.civicSurfaces[i] ?? layers[d.yardKind[i]];
        if (!layer)
            continue;
        const q = d.yards.subarray(i * 8, i * 8 + 8);
        const width = Math.hypot(q[2] - q[0], q[3] - q[1]), depth = Math.hypot(q[6] - q[0], q[7] - q[1]);
        if (width < .2 || depth < .2)
            continue;
        if (layer === "well") {
            wells.push([...civicArtPoint(q, .5, .5), Math.min(width, depth) * .47]);
            continue;
        }
        if (layer === "motte") {
            const [x, y] = civicArtPoint(q, .5, .5);
            mound = { x, y, r: Math.min(width, depth) / 2 };
            continue;
        }
        if (layer === "ramp") rampCenter = civicArtPoint(q, .5, .5);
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
        if (layer === "foundation") {
            civicArtRect(group.inset, q, .08, .08, .92, .92);
            const n = Math.min(10, Math.ceil(width / 5));
            for (let k = 1; k < n; k++) civicArtLine(group.lines, q, k / n, .08, k / n, .92);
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
        else if (layer === "ramp") {
            const beams = Math.max(3, Math.round(depth / 1.7));
            for (let n = 1; n < beams; n++) civicArtLine(group.lines, q, .04, n / beams, .96, n / beams);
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
            if (fort) caps.push(q);
        } else if (fort && Math.max(width, depth) > 6) {
            const along = width >= depth, count = Math.max(1, Math.floor(Math.max(width, depth) / 5));
            const h = .54 / Math.max(width, depth);
            for (let k = 0; k < count; k++) {
                const s = (k + .5) / count;
                if (along) civicArtRect(shutters, q, s - h, .79, s + h, .94);
                else civicArtRect(shutters, q, .79, s - h, .94, s + h);
            }
        }
    }
    let streetMouths!: Path2D;
    if (d.civicStreetLinks?.length) {
        streetMouths = new Path2D();
        for (const i of d.civicStreetLinks) civicPavingOutline(streetMouths, d.yards.subarray(i * 8, i * 8 + 8));
    }
    if (mound && rampCenter) mound.gate = Math.atan2(rampCenter[1] - mound.y, rampCenter[0] - mound.x);
    return { grounds, paving, pavingGrid, streetMouths, eaves, prominent, mound, wells, caps, shutters };
}

function paintCivicGround(ctx: CanvasRenderingContext2D, art: InstitutionInk, scale: number, culture: string, bare: boolean) {
    const court = culture === "mideast" ? "#d9c6a0" : culture === "east" ? "#cbbfa3" : "#d6c6ad";
    const walk = culture === "mideast" ? "#e7d6b1" : "#e9dec2";
    const shades: Record<string, string> = {
        earth: "#cfb78b", stone: court, planting: bare ? "#bdad86" : "#9eae75", pool: "#ac9b79",
        walk, terrace: "#c8b99a", steps: "#e4d8bb", ramp: "#b59c74", bailey: "#cbbb98", track: "#d6c5a2",
    };
    const order: CivicArtLayer[] = ["earth", "bailey", "walk", "stone", "planting", "pool", "terrace", "steps", "track", "ramp", "foundation"];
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
    if (art.mound) {
        const { x, y, r } = art.mound;
        const slope = ctx.createLinearGradient(x - .75 * r, y - .65 * r, x + .75 * r, y + .65 * r);
        slope.addColorStop(0, "#b1af78");
        slope.addColorStop(.53, "#a49f69");
        slope.addColorStop(1, "#887d57");
        ctx.fillStyle = slope;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(102,91,60,.47)";
        ctx.lineWidth = .38;
        ctx.stroke();
        ctx.fillStyle = "#c4b18b";
        ctx.beginPath();
        ctx.arc(x, y, .71 * r, 0, Math.PI * 2);
        ctx.fill();
        const gate = art.mound.gate ?? 0, radius = .70 * r;
        ctx.beginPath();
        ctx.arc(x, y, radius, gate + .35, gate + Math.PI * 2 - .35);
        ctx.lineWidth = .84;
        ctx.strokeStyle = "#70583c";
        ctx.stroke();
        if (detail) {
            const posts = Math.max(14, Math.round(radius * 2.7));
            ctx.fillStyle = "#594a36";
            for (let i = 0; i <= posts; i++) {
                const a = gate + .35 + i / posts * (Math.PI * 2 - .70);
                const dx = Math.cos(a), dy = Math.sin(a);
                ctx.beginPath();
                ctx.arc(x + radius * dx, y + radius * dy, .34, 0, Math.PI * 2);
                ctx.fill();
                if (i % 2) {
                    ctx.beginPath();
                    ctx.moveTo(x + dx * r * .78, y + dy * r * .78);
                    ctx.lineTo(x + dx * r * .92, y + dy * r * .92);
                    ctx.lineWidth = .22;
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
            ctx.fillStyle = "#b3a383"; ctx.fill(group.inset);
            ctx.strokeStyle = "#705e49"; ctx.lineWidth = .36; ctx.setLineDash([1.2, .65]);
            ctx.stroke(group.body); ctx.setLineDash([]);
        }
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
            const footpath = art.grounds.get("walk")!.body;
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
    for (const [x, y, r] of art.wells) {
        for (const [ratio, ink] of [[1, "#6b5944"], [.84, "#ead6ac"], [.59, "#435862"], [.43, "#618e98"]] as Array<[number, string]>) {
            ctx.beginPath(); ctx.arc(x, y, r * ratio, 0, Math.PI * 2); ctx.fillStyle = ink; ctx.fill();
        }
        if (scale > 1.35) {
            ctx.beginPath(); ctx.moveTo(x - r * .96, y); ctx.lineTo(x + r * .96, y);
            ctx.lineWidth = .29; ctx.strokeStyle = "#6e482f"; ctx.stroke();
        }
    }
    ctx.restore();
}

function paintCivicEntrance(ctx: CanvasRenderingContext2D, art: InstitutionInk, scale: number, culture: string) {
    ctx.fillStyle = culture === "mideast" ? "#e7d6b1" : "#e9dec2";
    ctx.fill(art.streetMouths);
    if (scale >= .88 && art.pavingGrid) civicPavingGrout(ctx, art, art.streetMouths);
}

function paintCivicRoof(ctx: CanvasRenderingContext2D, art: InstitutionInk, scale: number, ridge: Path2D, texture: Path2D, culture?: string) {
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
        if (scale > 1.45) {
            ctx.fillStyle = "rgba(50,38,31,.65)"; ctx.fill(art.shutters);
            ctx.strokeStyle = "rgba(243,224,183,.65)"; ctx.lineWidth = .16; ctx.stroke(art.shutters);
        }
    }
    for (const q of art.caps) {
        const edge = new Path2D(), deck = new Path2D(), corners: ArtPoint[] = [];
        civicArtRect(edge, q, .17, .17, .83, .83);
        civicArtRect(deck, q, .22, .22, .78, .78);
        ctx.fillStyle = "#604833"; ctx.fill(edge); ctx.fillStyle = "#d0b589"; ctx.fill(deck);
        for (const [u, v] of [[.27, .27], [.73, .27], [.73, .73], [.27, .73]]) corners.push(civicArtPoint(q, u, v));
        const colors = culture === "east" ? ["#87918b", "#384346", "#525e60", "#697677"] : ["#bc7955", "#754534", "#8e523c", "#ad6849"];
        for (let k = 0; k < 4; k++) {
            ctx.beginPath(); ctx.moveTo(...corners[k]); ctx.lineTo(...corners[(k + 1) % 4]);
            ctx.lineTo(...civicArtPoint(q, .5, .5)); ctx.closePath();
            ctx.fillStyle = colors[k]; ctx.strokeStyle = "#513c2c"; ctx.lineWidth = .26;
            ctx.fill(); ctx.stroke();
        }
    }
    ctx.restore();
}

const townCivicArt = { build: buildCivicArt, ground: paintCivicGround, entrance: paintCivicEntrance, roof: paintCivicRoof };
Object.defineProperty(globalThis, "TownCivicArt", { value: townCivicArt });
