// Additional plantings use the surveyed, dry public lots. Never scatter trees
// over a whole block or over a civic prefab with its own grounds.
const CityGardens = (() => {
    'use strict';
    type Path = ArrayLike<number>;
    const landmark =
        /^(palace|palace-wing|temple|shrine|buddhist|daoist|academy|yamen|church|cathedral|monastery|masjid|jami|madrasa|hospital|townhall)$/;

    function near(x: number, y: number, a: number, b: number, c: number, d: number, r: number): boolean {
        const u = c - a,
            v = d - b;
        const t = Math.min(1, Math.max(0, ((x - a) * u + (y - b) * v) / (u * u + v * v || 1)));
        return (x - a - u * t) ** 2 + (y - b - v * t) ** 2 < r * r;
    }

    // Test the entire crown against a parcel or exclusion polygon.
    function fits(p: Path, x: number, y: number, r: number, inside: boolean): boolean {
        let hit = false;
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
            const a = p[j],
                b = p[j + 1],
                c = p[i],
                d = p[i + 1];
            if (near(x, y, a, b, c, d, r)) return false;
            if (b > y !== d > y && x < a + ((c - a) * (y - b)) / (d - b)) hit = !hit;
        }
        return hit === inside;
    }

    function bounds(pts: Path) {
        let left = Infinity,
            top = Infinity,
            right = -Infinity,
            bottom = -Infinity;
        for (let i = 0; i < pts.length; i += 2) {
            left = Math.min(left, pts[i]);
            right = Math.max(right, pts[i]);
            top = Math.min(top, pts[i + 1]);
            bottom = Math.max(bottom, pts[i + 1]);
        }
        return { left, top, right, bottom, pts };
    }

    function plant(sk: CitySceneryLayout): Float32Array {
        const out: number[] = [];
        const east = sk.params.axes.culture === 'east',
            arid = sk.params.axes.culture === 'mideast' || sk.landscape.canopy === 'scrub';
        const sites = sk.blocks.flatMap((block, id) => {
            const garden = block.kind === 4 || block.estateUse === 'garden';
            const hall = block.kind === 2 && landmark.test(block.role ?? '');
            const d = sk.cityDetails[id];
            if (block.courtFrame || (!garden && !hall) || d.lotOff.length !== 1 || d.lots.length < 6) return [];
            return [{ id, garden, d, palace: block.role === 'palace' || block.role === 'palace-wing' }];
        });
        if (!sites.length) return new Float32Array();

        // Index obstacles only in cells containing a public parcel.
        const grid = new Map<number, number[]>();
        const cell = (x: number) => Math.floor(x / 40);
        for (const { d } of sites) {
            const { left, top, right, bottom } = bounds(d.lots);
            for (let j = cell(top); j <= cell(bottom); j++)
                for (let i = cell(left); i <= cell(right); i++) grid.set(i + 65536 * j, []);
        }
        const edge = (a: number, b: number, c: number, d: number, r: number) => {
            const pad = r + 5;
            for (let j = cell(Math.min(b, d) - pad); j <= cell(Math.max(b, d) + pad); j++)
                for (let i = cell(Math.min(a, c) - pad); i <= cell(Math.max(a, c) + pad); i++)
                    grid.get(i + 65536 * j)?.push(a, b, c, d, r);
        };
        const line = (p: Path, w: number, closed = false) => {
            for (let i = 2; i < p.length; i += 2) edge(p[i - 2], p[i - 1], p[i], p[i + 1], w * 0.5 + 0.7);
            if (closed && p.length >= 6) edge(p[0], p[1], p[p.length - 2], p[p.length - 1], w * 0.5 + 0.7);
        };
        for (const road of sk.roads) line(road.pts, Math.max(road.w, road.widths?.[0] ?? 0, road.widths?.[1] ?? 0));
        for (const p of sk.creeks)
            for (let i = 3; i < p.length; i += 3)
                edge(p[i - 3], p[i - 2], p[i], p[i + 1], p[i + 2] < 2.4 ? 1.5 : p[i + 2] < 4.6 ? 2.3 : 3.7);
        if (sk.fort) {
            for (const w of sk.fort.walls) line(w.pts, w.w, w.closed);
            for (const m of sk.fort.moats) line(m.pts, m.w, m.closed !== false);
            const t = sk.fort.towers;
            for (let i = 0; i < t.length; i += 5) edge(t[i], t[i + 1], t[i], t[i + 1], t[i + 2]);
            for (const f of sk.fort.features)
                if (f.x !== undefined && f.y !== undefined && f.s) edge(f.x, f.y, f.x, f.y, f.s);
        }
        const existing = (trees: Float32Array) => {
            for (let i = 0; i < trees.length; i += 3)
                edge(trees[i], trees[i + 1], trees[i], trees[i + 1], trees[i + 2]);
        };
        existing(sk.trees);
        for (const d of sk.cityDetails) existing(d.trees);

        const water = sk.water.map(({ pts }) => bounds(pts));
        for (const { id, d, garden, palace } of sites) {
            const p = d.lots;
            let area = 0;
            for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) area += p[j] * p[i + 1] - p[i] * p[j + 1];
            const density = (garden ? 112 : palace ? 190 : 230) * (arid ? 1.55 : east ? 1 : 1.18);
            let budget =
                Math.min(palace ? 105 : garden ? 58 : 34, Math.round((Math.abs(area) * 0.5) / density)) -
                Math.floor(d.trees.length / 6);
            if (budget <= 0) continue;
            let seed = Math.imul(id + 1, 0x85ebca6b) ^ Math.round(p[0] * 31 + p[1] * 47);
            const unit = () => {
                seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
                return seed / 4294967296;
            };
            const avoid: Float32Array[] = [],
                lawns: Float32Array[] = [];
            for (const q of [d.parts, d.stalls]) for (let i = 0; i < q.length; i += 8) avoid.push(q.subarray(i, i + 8));
            const roofs = avoid.length;
            const inset = new Map<Float32Array, Float32Array[]>();
            for (let i = 0; i < d.yardKind.length; i++) {
                const q = d.yards.subarray(i * 8, i * 8 + 8);
                if (d.yardKind[i] === 6) lawns.push(q);
                // In palace gardens, an inset green bed can be drawn over a
                // larger paved base. Paths, ponds and stairs always win.
                else {
                    avoid.push(q);
                    if (d.yardKind[i] !== 5) continue;
                    const beds: Float32Array[] = [];
                    for (let j = i + 1; j < d.yardKind.length; j++) {
                        if (d.yardKind[j] !== 6) continue;
                        const bed = d.yards.subarray(j * 8, j * 8 + 8);
                        if ([0, 2, 4, 6].every((k) => fits(q, bed[k], bed[k + 1], 0, true))) beds.push(bed);
                    }
                    if (beds.length) inset.set(q, beds);
                }
            }
            const w = d.walls,
                l = d.lanes,
                g = d.doors;
            for (let i = 0; i < w.length; i += 4) edge(w[i], w[i + 1], w[i + 2], w[i + 3], 0.8);
            for (let i = 0; i < l.length; i += 5) edge(l[i], l[i + 1], l[i + 2], l[i + 3], l[i + 4] * 0.5 + 0.65);
            for (let i = 0; i < g.length; i += 4) {
                const dx = -Math.sin(g[i + 2]) * 5,
                    dy = Math.cos(g[i + 2]) * 5;
                edge(g[i] - dx, g[i + 1] - dy, g[i] + dx, g[i + 1] + dy, g[i + 3] * 0.5 + 0.9);
            }
            function place(x: number, y: number, r: number): boolean {
                const reach = r * 1.24;
                if (budget <= 0 || !fits(p, x, y, reach + 0.75, true)) return false;
                const nearby = grid.get(cell(x) + cell(y) * 65536);
                if (!nearby) return false;
                for (let i = 0; i < nearby.length; i += 5)
                    if (near(x, y, nearby[i], nearby[i + 1], nearby[i + 2], nearby[i + 3], nearby[i + 4] + reach))
                        return false;
                for (let i = 0; i < avoid.length; i++)
                    if (
                        !fits(avoid[i], x, y, reach + (i < roofs ? 1.1 : 0.4), false) &&
                        !inset.get(avoid[i])?.some((q) => fits(q, x, y, reach, true))
                    )
                        return false;
                for (const a of water)
                    if (
                        x + reach >= a.left &&
                        x - reach <= a.right &&
                        y + reach >= a.top &&
                        y - reach <= a.bottom &&
                        !fits(a.pts, x, y, reach, false)
                    )
                        return false;
                edge(x, y, x, y, r);
                out.push(x, y, r);
                budget--;
                return true;
            }

            // Small groves on planting beds, with occasional shorter companions.
            for (const q of lawns) {
                const ux = q[2] - q[0],
                    uy = q[3] - q[1],
                    vx = q[6] - q[0],
                    vy = q[7] - q[1];
                const attempts = Math.min(120, Math.ceil(Math.abs(ux * vy - uy * vx) / 38));
                for (let k = 0; k < attempts && budget > 0; k++) {
                    const u = 0.08 + 0.84 * unit(),
                        v = 0.08 + 0.84 * unit();
                    const x = q[0] + ux * u + vx * v,
                        y = q[1] + uy * u + vy * v;
                    const r = 1.55 + unit() * 1.65;
                    if (!fits(q, x, y, r, true) || !place(x, y, r) || unit() > 0.6) continue;
                    const a = unit() * Math.PI * 2;
                    place(x + Math.cos(a) * (r + 2.7), y + Math.sin(a) * (r + 2.7), 1.36 + unit() * 0.65);
                }
            }
            // Follow the measured edges, breaking at the central approach.
            for (let i = 0, j = p.length - 2; i < p.length && budget > 0; j = i, i += 2) {
                const dx = p[i] - p[j],
                    dy = p[i + 1] - p[j + 1],
                    len = Math.hypot(dx, dy);
                const count = Math.floor(len / (arid ? 12 : east ? 8 : 9));
                for (let k = 0; k < count && budget > 0; k++) {
                    const u = (k + 0.5 + (unit() - 0.5) * 0.4) / count;
                    if (Math.abs(u - 0.5) < 0.1 || unit() < (garden ? 0.16 : 0.23)) continue;
                    const r = 1.65 + unit() * (arid ? 0.88 : 1.5);
                    const s = (Math.sign(area) * (r * 1.24 + 1.65 + unit() * (garden ? 6 : 2.7))) / len;
                    const x = p[j] + u * dx - s * dy,
                        y = p[j + 1] + u * dy + s * dx;
                    if (place(x, y, r) && unit() < (garden ? 0.58 : east ? 0.34 : 0.22)) {
                        const a = unit() * Math.PI * 2;
                        place(x + Math.cos(a) * (r + 3.1), y + Math.sin(a) * (r + 3.1), 1.48 + unit() * 0.64);
                    }
                }
            }
        }
        return Float32Array.from(out);
    }
    return { plant };
})();
