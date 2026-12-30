// Neighbouring households face the same low opening. Never group across a
// bend, a garden, or an intervening plot lost to a stair or a road cut.
function groupValleyFronts(site: InstanceType<typeof Site>, lots: TownStreetLot[]): void {
    for (let i = 0; i < lots.length; ) {
        const first = lots[i++];
        if (first.kind !== 0) continue;
        const start = i - 1;
        let run = first.fw;
        while (i < lots.length && run < 23) {
            const next = lots[i];
            const [x, y] = W(first, run, 0);
            if (
                next.kind !== 0 ||
                Math.hypot(next.ox - x, next.oy - y) > 0.1 ||
                next.ux * first.ux + next.uy * first.uy < 0.999
            )
                break;
            run += next.fw;
            i++;
        }
        const rise = site.groundAt(...W(first, run, 1)) - site.groundAt(...W(first, 0, 1));
        let entry = run / 2 - clamp(rise * 2, -run * 0.2, run * 0.2);
        for (let j = start; j < i; j++) {
            lots[j].valleyEntry = entry;
            entry -= lots[j].fw;
        }
    }
}

// Turn the two wings in towards the opening, with the middle house further
// back. Fit the entire rotated rectangle and its approach inside its own lot.
function valleyDwelling(
    lot: TownStreetLot,
    entry: number,
    span: number,
    depth: number,
    fitsLot: (q: number[]) => boolean
): { roof: number[]; door: [number, number, number, number]; lane: [number, number, number, number, number] } | undefined {
    const reach = Math.min(1, Math.abs(entry - lot.fw / 2) / span);
    const front = 1.05 + (1 - reach) * Math.min(5, depth * 0.24);
    // Tapered lots at street corners can fit a full house short of the tip.
    let end = Math.min(depth - 0.4, front + span * 1.42);
    let [lo, hi] = usable(lot, front, end);
    while (hi - lo < Math.min(6.8, lot.fw * 0.8) && end - front > 5.6) {
        end -= (end - front) * 0.24;
        [lo, hi] = usable(lot, front, end);
    }
    const space = hi - lo - 0.7;
    if (space < 3.6 || end - front < 4.2) return;
    const mid = (lo + hi) / 2;
    const turn = Math.min(0.41, (space - 3.4) / (end - front));
    const angle = clamp(Math.atan2(entry - mid, span * 1.8), -turn, turn);
    const ca = Math.cos(angle),
        sa = Math.sin(angle);
    const d = Math.min(end - front, space * 1.35, span * 1.18);
    const w = Math.min(space, span * 1.4, d * 1.6);
    // Both projections must fit, including the uphill corner of each wing.
    const scale = Math.min(1, space / (ca * w + Math.abs(sa) * d), (end - front) / (ca * d + Math.abs(sa) * w));
    if (Math.min(w, d) * scale < 3.4) return;
    const center = W(lot, mid, front + scale * (ca * d + Math.abs(sa) * w) / 2);
    const ux = lot.ux * ca + lot.vx * sa,
        uy = lot.uy * ca + lot.vy * sa;
    const roof = box(...center, ux, uy, w * scale, d * scale);
    if (!fitsLot(roof)) return;
    const x = (roof[0] + roof[2]) / 2,
        y = (roof[1] + roof[3]) / 2;
    const [left, right] = spanAt(lot, 0.8);
    const r = 0.64;
    if (right - left < 1.6) return;
    const start = W(lot, clamp(entry, left + 0.8, right - 0.8), 0.8);
    const stop: [number, number] = [x + uy * (r + 0.04), y - ux * (r + 0.04)];
    const path = pathQuad(start, stop, r);
    if (!path || !fitsLot(path) || distPolySeg(roof, ...start, ...stop) < r) return;
    return { roof, door: [x, y, Math.atan2(uy, ux), 1.7], lane: [...start, ...stop, r * 2] };
}

// Recover low ground between the original streets and the rock reservations.
// Only the first edge fronts a street. The usual parcel and civic passes decide
// how many homes, shops or public courts the recovered ground can carry.
function fillDeepValleys(
    site: DeepTownSite,
    g: InstanceType<typeof RoadGraph>,
    blocks: TerracePlot[],
    beds: RockBed[],
    seed: number,
    urbanAt: (x: number, y: number) => number,
    clear: (poly: number[]) => boolean
): void {
    if (!beds.length) return;
    const plots = new Grid<TerracePlot>(60);
    const occupied = plotOccupancy(blocks.map(({ poly, bbox }) => ({ poly: Array.from(poly), bbox })));
    for (const block of blocks) plots.insertBox(block, ...block.bbox);
    for (const [i, bed] of beds.entries()) {
        const { ring: poly, bounds: box } = bed;
        const plot = { id: blocks.length + i, kind: BLOCK_KIND.res, area: area(poly), poly, bbox: box };
        plots.insertBox(plot, ...box);
        occupied.add(plot);
    }
    // Reuse the actual stair planner before filling a valley. A gap between
    // two outcrops can be the only way up to a whole series of ledges.
    for (const bed of beds) {
        const [x, y, u, v] = bed.bounds;
        const bounds: [number, number, number, number] = [x - 40, y - 40, u + 40, v + 40];
        const roads = g.edgesNear(...bounds).map((e) => {
            const a = g.ea[e],
                b = g.eb[e];
            return { pts: [g.x[a], g.y[a], g.x[b], g.y[b]], w: g.ew[e], bridge: g.ebridge[e] };
        });
        const near = Array.from(new Set(plots.query(...bounds, [])));
        const ward = settleRockBed(site, bed, roads, near);
        for (const { a, b, entry, width } of ward.links)
            if (entry) {
                const poly = pathQuad([a.x, a.y], [b.x, b.y], width / 2 + 0.52, 1.7);
                if (poly) occupied.add({ poly, bbox: bbox(poly) });
            }
    }
    const streets: { e: number; length: number }[] = [];
    let clearance = 0;
    for (let e = 0; e < g.ea.length; e++) {
        if (!g.alive[e]) continue;
        clearance = Math.max(clearance, g.ew[e] / 2 + 3);
        if (g.ebridge[e] || g.ecls[e] > 2) continue;
        const a = g.ea[e],
            b = g.eb[e];
        const length = Math.hypot(g.x[b] - g.x[a], g.y[b] - g.y[a]);
        if (length >= 6) streets.push({ e, length });
    }
    // Give the wider continuous frontages a chance to keep a civic-sized
    // plot. Short segments can span a bend if they clear both road widths.
    streets.sort((a, b) => g.ecls[a.e] - g.ecls[b.e] || b.length - a.length);
    for (const { e, length } of streets)
        for (const side of [1, -1]) {
            const a = side === 1 ? g.ea[e] : g.eb[e],
                b = side === 1 ? g.eb[e] : g.ea[e];
            const ux = (g.x[b] - g.x[a]) / length,
                uy = (g.y[b] - g.y[a]) / length;
            const at = (u: number, v: number): [number, number] => [g.x[a] + ux * u - uy * v, g.y[a] + uy * u + ux * v];
            const roll = rng(hash32(seed, 'valley', e, side));
            const shoulder = g.ew[e] / 2;
            const end = length + (g.degree(b) === 2 ? 11 : 0);
            let start = g.degree(a) === 2 ? -11 : 0;
            while (start + 15 <= end) {
                const middle = at(start + 8, shoulder + 7);
                if (urbanAt(...middle) < 0.32 || site.wet(...middle, 1) || site.slopeAt(...middle) > 0.24) {
                    start += 6;
                    continue;
                }
                const wide = g.ecls[e] === 0 || roll.chance(0.32);
                const width = Math.min(end - start, wide ? roll.range(36, 55) : roll.range(24, 42));
                const depth = wide ? roll.range(23, 34) : roll.range(15, 24);
                const left = shoulder + roll.range(1.24, 4.2),
                    right = shoulder + roll.range(1.24, 4.2);
                let used = 0;
                // Shorten each side at the first rock or existing plot. The
                // final polygon test still catches a spur between the rays.
                const back = (u: number, setback: number, d: number) => {
                    const [x, y] = at(u, setback);
                    const depth = d * roll.range(0.88, 1.1);
                    const [p, q] = at(u, setback + depth);
                    const l = Math.min(x, p),
                        t = Math.min(y, q),
                        r = Math.max(x, p),
                        bottom = Math.max(y, q);
                    let reach = depth;
                    for (const { poly, bbox: box } of plots.query(l, t, r, bottom, [])) {
                        if (box[0] > r || box[2] < l || box[1] > bottom || box[3] < t) continue;
                        for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
                            const cut = segX(x, y, p, q, poly[j], poly[j + 1], poly[i], poly[i + 1]);
                            if (cut) reach = Math.min(reach, depth * cut[0] - 0.9);
                        }
                    }
                    const rise = Math.abs(site.groundAt(...at(u, setback + reach)) - site.groundAt(x, y));
                    return setback + reach * Math.min(1, 4.2 / (rise || 1));
                };
                for (const [w, d] of [
                    [width, depth],
                    [Math.min(30, width), 21],
                    [width, 14],
                    [Math.min(20, width), 15],
                    [15, 11]
                ]) {
                    const rearLeft = back(start, left, d),
                        rearRight = back(start + w, right, d);
                    if (Math.min(rearLeft - left, rearRight - right) < 9.5) continue;
                    const poly = [
                        ...at(start, left),
                        ...at(start + w, right),
                        ...at(start + w - roll.range(0, 2), rearRight),
                        ...at(start + roll.range(0, 2), rearLeft)
                    ];
                    const box = bbox(poly);
                    if (occupied.overlaps(poly, box)) continue;
                    const [x, y, u, v] = box;
                    if (
                        g.edgesNear(x - clearance, y - clearance, u + clearance, v + clearance).some((other) => {
                            if (other === e) return false;
                            const p = g.ea[other],
                                q = g.eb[other];
                            return (
                                distPolySeg(poly, g.x[p], g.y[p], g.x[q], g.y[q]) <
                                g.ew[other] / 2 + (g.ebridge[other] ? 3 : 1.2)
                            );
                        })
                    )
                        continue;
                    const [cx, cy] = centroid(poly),
                        cover = urbanAt(cx, cy);
                    if (cover < 0.4 || !site.polyDry(poly, 0.7, 3)) continue;
                    const base = site.groundAt(cx, cy);
                    let suitable = true;
                    for (let i = 0; i < 8; i += 2) {
                        const px = poly[i],
                            py = poly[i + 1];
                        if (
                            Math.abs(site.groundAt(px, py) - base) > Math.min(3.5, d * 0.18) ||
                            !site.segDry(cx, cy, px, py, 0.8, 3) ||
                            urbanAt(px, py) < 0.18
                        ) {
                            suitable = false;
                            break;
                        }
                    }
                    if (!suitable || !clear(poly)) continue;
                    const face = Float32Array.from(poly);
                    const lot = {
                        id: blocks.length,
                        poly: face,
                        face,
                        bbox: box,
                        area: area(poly),
                        kind: BLOCK_KIND.res,
                        edgeCls: Uint8Array.of(g.ecls[e], 255, 255, 255),
                        density: roll.range(0.66, 0.85) + 0.14 * cover,
                        wealth: roll.range(0.2, 0.53)
                    };
                    blocks.push(lot);
                    occupied.add({ poly, bbox: box });
                    used = w;
                    break;
                }
                start += used ? used + roll.range(0.8, 3.7) : 4;
            }
        }
}
