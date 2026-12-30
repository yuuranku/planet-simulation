// The rock follows the relief slider. The dwelling follows its threshold, but
// remains human-sized when the user changes the vertical scale.
const CityTerraces = (() => {
    'use strict';
    const { cos, sin, PI, min } = Math;
    const oak = 0x604037,
        brass = 0xd9a45e,
        iron = 0x39363a,
        amber = 0xffc462;
    const nacre = 0xeed6ac,
        patina = 0x34615f,
        glass = 0x31767b;
    const underground = [0xa86143, 0x53716a, 0x785453, 0xa47853, 0x586372, 0xb37549];
    const marine = [0xdc926b, 0xe6ce9e, 0x8cb89c, 0xc17567, 0xae9259, 0xddae85];
    const roofs = (cave: boolean): readonly number[] => (cave ? underground : marine);

    // A radial rim can be strongly indented. Intersect the inward half-planes
    // to locate a point that sees every edge, including the edges of a cove.
    // The arithmetic mean of the original rim need not have that property.
    function rockCenter(rim: TerracePoint[]) {
        if (!rim.length) return { x: 0, y: 0 };
        const xs = rim.map((p) => p.x),
            ys = rim.map((p) => p.y);
        const l = min(...xs),
            r = Math.max(...xs),
            t = min(...ys),
            b = Math.max(...ys);
        let kernel = [
            { x: l, y: t },
            { x: r, y: t },
            { x: r, y: b },
            { x: l, y: b }
        ];
        for (let i = 0; i < rim.length; i++) {
            const a = rim[i],
                c = rim[(i + 1) % rim.length];
            const side = (p: { x: number; y: number }) => (c.x - a.x) * (p.y - a.y) - (c.y - a.y) * (p.x - a.x);
            const clipped: typeof kernel = [];
            let prev = kernel[kernel.length - 1],
                d = side(prev);
            for (const cur of kernel) {
                const e = side(cur);
                if (d < 0 !== e < 0) {
                    const f = d / (d - e);
                    clipped.push({ x: prev.x + f * (cur.x - prev.x), y: prev.y + f * (cur.y - prev.y) });
                }
                if (e >= 0) clipped.push(cur);
                prev = cur;
                d = e;
            }
            kernel = clipped;
            if (!kernel.length) break;
        }
        const pts = kernel.length ? kernel : rim;
        return {
            x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
            y: pts.reduce((s, p) => s + p.y, 0) / pts.length
        };
    }

    // Exclude projecting growth from the occupied space of each rotated
    // dwelling or walkway. Elevations here precede vertical exaggeration.
    function reservations(ward: TerraceWard) {
        const plots = ward.homes.map((h) => ({
            x: h.x,
            y: h.y,
            z: h.z,
            c: cos(h.angle),
            s: sin(h.angle),
            u: h.width / 2,
            v: h.depth / 2 + 0.2
        }));
        for (const { a, b, width } of ward.links) {
            const dx = b.x - a.x,
                dy = b.y - a.y,
                len = Math.hypot(dx, dy);
            if (len < 0.01) continue;
            plots.push({
                x: (a.x + b.x) / 2,
                y: (a.y + b.y) / 2,
                z: min(a.z, b.z),
                c: dx / len,
                s: dy / len,
                u: len / 2 + width * 0.5,
                v: width * 0.5
            });
        }
        return (a: TerracePoint, b: TerracePoint, top: number) => {
            const x = (a.x + b.x) / 2,
                y = (a.y + b.y) / 2;
            const r = 1.72 + 0.21 * Math.hypot(b.x - a.x, b.y - a.y);
            for (const p of plots) {
                if (top < p.z) continue;
                const dx = x - p.x,
                    dy = y - p.y;
                if (Math.abs(dx * p.c + dy * p.s) < p.u + r && Math.abs(dy * p.c - dx * p.s) < p.v + r) return true;
            }
            return false;
        };
    }

    // Long edges need intermediate fault lines. Carry each joint through
    // all beds and erode into the rock, keeping the surveyed rims intact.
    function fracture({ rings }: TerraceRock, cave: boolean) {
        const top = rings[rings.length - 1];
        const segments = top.map((_, i) => {
            const j = (i + 1) % top.length;
            const span = Math.max(...rings.map((row) => Math.hypot(row[i].x - row[j].x, row[i].y - row[j].y)));
            return Math.max(1, Math.ceil(span / (cave ? 6.7 : 6.2)));
        });
        return rings.map((row, k) =>
            row.flatMap((a, i) => {
                const b = row[(i + 1) % row.length];
                const dx = b.x - a.x,
                    dy = b.y - a.y;
                const len = Math.max(1, Math.hypot(dx, dy));
                return Array.from({ length: segments[i] }, (_, j) => {
                    if (!j) return a;
                    const phase = 1.32 * top[i].x - 0.7 * top[i].y + 3.69 * j;
                    const t = (j + 0.18 * sin(phase + k * 0.74)) / segments[i];
                    const cut =
                        row === top ? 0 : min(1, len / 6) * (0.58 + 0.5 * sin(phase) + 0.32 * cos(phase + 1.71 * k));
                    const fold =
                        k && row !== top
                            ? min(0.48, Math.abs(top[i].z - rings[0][i].z) * 0.04) * sin(phase + 2.63 * k)
                            : 0;
                    return {
                        x: a.x + dx * t - (dy * cut) / len,
                        y: a.y + dy * t + (dx * cut) / len,
                        z: a.z + (b.z - a.z) * t + fold
                    };
                });
            })
        );
    }

    // Plate corals spread from a short section of the actual lip, with the
    // growing rim lighter than the old limestone at the attachment.
    function coral(m: WonderMesh, a: TerracePoint, b: TerracePoint, phase: number) {
        const dx = b.x - a.x,
            dy = b.y - a.y;
        const length = Math.hypot(dx, dy);
        if (length < 1.7) return;
        const u = dx / length,
            v = dy / length;
        for (const offset of [0.36, 0.66]) {
            const r = min(length * 0.345, offset === 0.36 ? 1.54 : 1.18);
            const x = a.x + dx * offset,
                y = a.y + dy * offset;
            const root: WonderPoint = [x, y, 0];
            m.level(a.z + (b.z - a.z) * offset);
            const arc = (i: number): WonderPoint => {
                const t = (i * PI) / 6;
                const across = cos(t) * r,
                    out = (0.88 * sin(t) - 0.064) * r;
                return [x + u * across + v * out, y + v * across - u * out, r * (0.34 + 0.166 * sin(i * 3.7 + phase))];
            };
            const tint = phase > 0.86 ? 0xc16a56 : 0xc69761;
            const foot: WonderPoint = [x - v * 0.19, y + u * 0.19, -r * 0.48];
            for (let i = 0; i < 6; i++) {
                const p = arc(i),
                    q = arc(i + 1);
                m.point(0x98594a, root);
                m.point(i % 2 ? tint : 0xe8b17d, p);
                m.point(i % 2 ? 0xe8b17d : tint, q);
                m.tri(i % 2 ? 0xa4514d : 0xbf7153, foot, p, q);
            }
        }
    }

    // Angular blocks split along the bedding plane. On a reef, the same
    // anchors support colonies of flared tube sponges instead of scree.
    function outcrop(m: WonderMesh, a: TerracePoint, b: TerracePoint, cave: boolean, phase: number, room: number) {
        const dx = b.x - a.x,
            dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 1.37) return;
        const along = Math.atan2(dy, dx);
        const scale = min(1, len / 3.54);
        for (const t of cave ? (phase > 0.942 ? [0.36, 0.72] : [0.54]) : [0.31, 0.62]) {
            const x = a.x + t * dx,
                y = a.y + t * dy;
            const f = scale * (0.78 + 0.29 * sin(phase * 3.4 + 7 * t));
            m.level(a.z + t * (b.z - a.z));
            if (cave) {
                const r = 1.57 * f,
                    h = 1.89 * f;
                const ring = (k: number, z: number, slide: number): WonderPoint[] =>
                    Array.from({ length: 5 }, (_, i) => {
                        const a = (2 * PI * i) / 5 + 0.24;
                        const u = k * cos(a) * r + slide * r,
                            v = k * sin(a) * f * 0.91;
                        return [
                            x + (dx * u + dy * v) / len,
                            y + (dy * u - dx * v) / len,
                            z + h * 0.133 * sin(3 * a + phase)
                        ];
                    });
                const shelf = ring(1, -0.16, 0);
                m.shell(0x534855, ring(0.42, -h * 1.17, 0.11), shelf, false);
                m.shell(phase > 0.81 ? 0x977564 : 0x766370, shelf, ring(0.84, h * 0.28, -0.1));
            } else {
                const r = 0.56 * f,
                    h = min(room * 0.77, 2.3 * f);
                const cx = x + (dy * f * 0.39) / len,
                    cy = y - (dx * f * 0.39) / len;
                const colony = t === 0.31 ? 0xd77457 : phase > 0.87 ? 0xbb5965 : 0xb48758;
                const rim = (radius: number, z: number, offset: number): WonderPoint[] =>
                    Array.from({ length: 5 }, (_, i) => {
                        const angle = along + (i * 2 * PI) / 5;
                        return [
                            x + (cx - x) * offset + radius * cos(angle),
                            y + (cy - y) * offset + radius * sin(angle),
                            z + 0.15 * f * cos(angle)
                        ];
                    });
                const mouth = rim(r, h, 1),
                    inside = rim(r * 0.69, h - 0.12, 1);
                m.shell(colony, rim(r * 0.73, -0.33, 0), mouth, false);
                m.shell(0xffbc82, mouth, inside, false);
                for (let i = 0; i < 5; i++) m.tri(0x73393e, inside[i], inside[(i + 1) % 5], [cx, cy, h * 0.69]);
            }
        }
    }

    const strata = (x: number, y: number) => sin(0.061 * x - 0.037 * y) + 0.51 * cos(0.083 * y + 0.021 * x);
    function reefGrowth(x: number, y: number): -1 | 0 | 1 {
        const band = strata(x, y);
        return band > 0.42 ? 1 : band < -0.38 ? -1 : 0;
    }

    // Use the same cap triangles as the terrain. Each blade or plate starts
    // on its surveyed facet and stays within the outline as relief changes.
    function colonize(
        center: TerracePoint,
        crest: TerracePoint[],
        growth: number,
        point: (p: TerracePoint, color: number) => void
    ): void {
        const { x, y } = center;
        for (let i = 0; i < crest.length; i += 2) {
            const a = crest[i],
                b = crest[(i + 1) % crest.length];
            const wave = sin(2.3 * i + x * 0.59 + y * 0.17);
            const mix = (p: TerracePoint, q: TerracePoint, t: number, h: number) => ({
                x: p.x + (q.x - p.x) * t,
                y: p.y + (q.y - p.y) * t,
                z: p.z + (q.z - p.z) * t + h
            });
            const tip = mix(a, b, 0.5, 0);
            if (growth < 0) {
                const l = mix(center, a, 0.48, -0.04),
                    r = mix(center, b, 0.48, -0.04);
                const bud = mix(center, tip, 0.6, 1.4 + 0.63 * wave);
                point(l, 0x235951);
                point(r, 0x316657);
                point(bud, 0x81b48a);
                point(r, 0x316657);
                point(bud, 0x81b48a);
                point(mix(l, a, 0.64, 0.81), 0x4a967f);
            } else {
                const h = 0.67 + wave * 0.28;
                const root = mix(center, tip, 0.44, -0.08);
                const lip = mix(center, tip, 0.98, h + 0.17);
                const inner = mix(center, tip, 0.28, h);
                for (const arm of [a, b]) {
                    const fan = mix(center, arm, 0.87, h + 0.14 * wave);
                    point(root, 0x8e4c46);
                    point(lip, 0xe8a073);
                    point(fan, 0xd67e63);
                    point(fan, 0xe18f67);
                    point(lip, 0xf3c291);
                    point(inner, 0xb96051);
                }
            }
        }
    }

    function cliff(
        m: WonderMesh,
        rock: TerraceRock,
        cave: boolean,
        heightAt: (x: number, y: number) => number,
        occupied: ReturnType<typeof reservations>
    ) {
        const rings = fracture(rock, cave);
        const cap = rings[rings.length - 1];
        const n = cap.length;
        const outline = rock.rings[rock.rings.length - 1];
        const { x, y } = rockCenter(outline);
        // Carry a common bedding direction through adjacent outcrops. Iron
        // seams cut across the cave face and reef rims bleach toward the top.
        const strike = strata(x, y);
        const beds = cave
            ? strike > 0
                ? [0x493840, 0x62484b, 0x795951, 0x8a6761]
                : [0x393947, 0x524953, 0x665862, 0x79636a]
            : strike > 0
              ? [0x285366, 0x376e72, 0x548478, 0x869676]
              : [0x304c65, 0x466170, 0x5e7978, 0x918770];
        const seam = cave ? 0x352e3c : 0x274b53;
        const point = (p: TerracePoint, tint: number) => {
            m.level(p.z);
            m.point(tint, [p.x, p.y, 0]);
        };
        // Keep the basal contacts buried on slopes without moving the upper
        // surveyed ledges. Between rings, carve a thin shadow under each bed.
        let low = rings[0].map((p) => ({ ...p, z: min(p.z, heightAt(p.x, p.y) - 1) }));
        for (let k = 1; k < rings.length; k++) {
            const high = rings[k];
            const bed = beds[Math.round(((k - 1) * (beds.length - 1)) / Math.max(1, rings.length - 2))];
            const notch = high.map((q, i) => {
                const p = low[i];
                const fold = sin(0.17 * q.x + 0.08 * q.y + 0.4 * k);
                const t = cave
                    ? 0.51 + 0.21 * fold + 0.066 * cos(i * 4.1 + strike)
                    : 0.54 + 0.137 * fold + 0.132 * cos(3 * i + k);
                const dx = p.x + (q.x - p.x) * t - x,
                    dy = p.y + (q.y - p.y) * t - y;
                const cut = cave ? 0.52 + 0.29 * cos(i * 4.1 + 0.3 * k) : 0.36 + 0.23 * cos(i * 1.9 + 2.3 * k);
                const shift = min(0.16, cut / Math.max(1, Math.hypot(dx, dy)));
                return { x: x + dx * (1 - shift), y: y + dy * (1 - shift), z: p.z + (q.z - p.z) * t };
            });
            const lip = notch.map((p, i) => {
                const reach = cave ? 0.46 + 0.19 * sin(k + i * 1.7) : 0.45 + 0.28 * cos(2.3 * k + i * 1.9);
                const shift = min(0.16, reach / Math.max(1, Math.hypot(p.x - x, p.y - y)));
                return {
                    x: p.x + (p.x - x) * shift,
                    y: p.y + (p.y - y) * shift,
                    z: p.z + (high[i].z - p.z) * (cave ? 0.103 : 0.243)
                };
            });
            for (let i = 0; i < n; i++) {
                const j = (i + 1) % n;
                const grain = Math.round(8 * sin(i * 7.31 + k * 3.2 + x * 0.17)) * 0x010101;
                const face = (a: TerracePoint[], b: TerracePoint[], color: number, upper: number) => {
                    point(a[i], color);
                    point(a[j], color);
                    point(b[j], upper);
                    point(a[i], color);
                    point(b[j], upper);
                    point(b[i], upper);
                };
                const phase = sin(lip[i].x * 0.61 + lip[i].y * 0.34 + 1.63 * k);
                const weathered = bed + grain;
                const lipColor =
                    weathered + (cave ? (phase > 0.34 ? 0x271a0d : 0x120e0c) : phase > 0.21 ? 0x322715 : 0x141508);
                face(low, notch, weathered, weathered - 0x100e0a);
                face(notch, lip, seam, phase < -0.48 ? weathered - 0x140f0b : seam);
                face(lip, high, lipColor, weathered + 0x060805);
                const room = min(high[i].z - lip[i].z, high[j].z - lip[j].z);
                const start = m.data.length;
                if (phase > 0.806 && room > (cave ? 0.89 : 1.45)) {
                    const rise = cave ? 0.86 : min(room * 0.77, 2.47) + 0.17;
                    if (!occupied(lip[i], lip[j], Math.max(lip[i].z, lip[j].z) + rise))
                        outcrop(m, lip[i], lip[j], cave, phase, room);
                } else if (
                    !cave &&
                    phase < -0.812 &&
                    room > 0.83 &&
                    !occupied(lip[i], lip[j], Math.max(lip[i].z, lip[j].z) + 0.79)
                )
                    coral(m, lip[i], lip[j], -phase);
                // Shells are modelled about each lip. Move their local rise
                // into the surveyed elevation so cityLift scales the entire
                // outcrop with the cliff, including its flared rim.
                for (let v = start; v < m.data.length; v += 8) {
                    m.data[v + 7] += m.data[v + 2];
                    m.data[v + 2] = 0;
                }
                // Tapered joints on a single triangular facet follow the
                // actual edge even on a strongly undercut face.
                if ((i + 3 * k) % 5 === 1) {
                    const a = lip[i],
                        b = lip[j],
                        c = high[j];
                    const at = (u: number, v: number) => {
                        const px = a.x + (b.x - a.x) * u + (c.x - a.x) * v;
                        const py = a.y + (b.y - a.y) * u + (c.y - a.y) * v;
                        const r = 0.036 / Math.max(1, Math.hypot(px - x, py - y));
                        point(
                            { x: px + (px - x) * r, y: py + (py - y) * r, z: a.z + (b.z - a.z) * u + (c.z - a.z) * v },
                            seam
                        );
                    };
                    at(0.56, 0);
                    at(0.596, 0);
                    at(0.09, 0.62);
                }
            }
            low = high;
        }
        const tint = cave ? 0x726265 : 0x7a9785;
        if (outline.every((p) => p.z === outline[0].z)) {
            const core = { x, y, z: outline[0].z };
            const corner = (i: number) => point(cap[i], tint + Math.round(9 * cos(i * 2.6 + x)) * 0x010101);
            for (let i = 0; i < n; i++) {
                corner(i);
                corner((i + 1) % n);
                point(core, tint - 0x130f0c);
            }
            return;
        }
        const topZ = cap.reduce((sum, p) => sum + p.z, 0) / n;
        const summit = Math.max(...cap.map((p) => p.z));
        const relief = summit - Math.min(...cap.map((p) => p.z));
        const center = { x, y, z: min(summit, topZ + relief * 0.34) };
        // A broken crest gathers a second ring of facets.
        const crest = cap.map((p, i) => {
            const t = 0.43 + 0.13 * cos(3.5 * i + y);
            return {
                x: p.x + (x - p.x) * t,
                y: p.y + (y - p.y) * t,
                z: min(summit, p.z + (center.z - p.z) * t + 0.21 * relief * sin(i * 2.41 + x))
            };
        });
        const growth = cave ? 0 : reefGrowth(x, y);
        const crown = growth > 0 ? 0xa66351 : growth < 0 ? 0x356e5d : tint;
        const rim = (i: number) => point(cap[i], tint + 0x090605 + Math.round(7 * cos(i * 2.6 + x)) * 0x010101);
        for (let i = 0; i < n; i++) {
            const j = (i + 1) % n;
            rim(i);
            rim(j);
            const color = crown + (i % 3 ? 0x160f0a : 0x050401);
            point(crest[j], color);
            rim(i);
            point(crest[j], color);
            point(crest[i], color);
            point(crest[i], color);
            point(crest[j], color);
            point(center, crown + 0x211c15);
        }
        if (growth && !occupied(center, center, summit + 2.1)) colonize(center, crest, growth, point);
    }

    function gallery(m: WonderMesh, home: TerraceHome, roof: number) {
        const { width: w, depth: d, floors, tone } = home;
        const wall = tone % 2 ? 0xb69476 : 0xc6a483;
        const front = d * 0.24,
            post = w * 0.397,
            ledge = d * 0.444;
        // Broad corbels carry the front gallery. Keep the central bay open
        // to the path and turn the back of the house into the rock.
        m.box(0x736056, 0, -d * 0.17, -d * 0.53, w * 0.61, d * 0.52, d * 0.53, 0, w * 0.938, d * 0.643);
        for (const x of [-post, post]) {
            m.beam(oak, [x * 0.71, -d * 0.35, -d * 0.45], [x, ledge, -0.42], 0.235);
            m.box(iron, x, 0, -0.73, 0.54, d * 0.977, 0.37);
        }
        m.box(oak, 0, 0, -0.37, w, d, 0.37);
        const h = 3 * floors;
        m.box(wall, 0, (front - d * 0.474) / 2, 0, w * 0.88, front + d * 0.474, h);
        for (const s of [-1, 1]) {
            m.box(oak, s * post, ledge, 0, 0.32, 0.32, h);
            m.box(0x90725c, s * post, front, 0, w * 0.102, 0.64, h, 0, w * 0.076, 0.43);
        }
        // Inset window panels are planar so that another storey only needs
        // the floor, window casings and the open balcony, not a second box.
        function panel(tint: number, x: number, y: number, z: number, dx: number, dy: number, rise: number) {
            const a: WonderPoint = [x - dx, y - dy, z],
                b: WonderPoint = [x + dx, y + dy, z];
            const c: WonderPoint = [b[0], b[1], z + rise],
                e: WonderPoint = [a[0], a[1], z + rise];
            m.tri(tint, a, b, c);
            m.tri(tint, a, c, e);
        }
        for (let i = 0; i < floors; i++) {
            const z = 3 * i;
            m.box(oak, 0, 0, z + 2.71, w * 0.979, d * 0.976, 0.29);
            panel(brass, 0, d * 0.488 + 0.033, z + 2.77, w * 0.478, 0, 0.138);
            for (const s of [-1, 1]) {
                const u = w * 0.44 * s;
                panel(iron, u + s * 0.027, -d * 0.048, z + 0.65, 0, d * 0.155, 1.65);
                panel((i + tone + s) % 3 ? amber : 0x956044, u + s * 0.061, -d * 0.048, z + 0.94, 0, d * 0.108, 1.13);
                panel(oak, u + s * 0.083, -d * 0.048, z + 0.93, 0, 0.067, 1.15);
                panel(iron, w * 0.239 * s, front + 0.027, z + 0.65, w * 0.085, 0, 1.65);
                panel(amber, w * 0.239 * s, front + 0.067, z + 0.9, w * 0.056, 0, 1.13);
            }
            panel(iron, 0, front + 0.032, z, w * 0.11, 0, 2.32);
            panel(i ? amber : oak, 0, front + 0.067, z + 0.14, w * 0.073, 0, 1.89);
            // Some ledges face each other across a cleft. The back has a
            // high, recessed vent protected by the upper slab.
            const back = -d * 0.474;
            panel(iron, 0, back - 0.031, z + 1.37, w * 0.29, 0, 0.84);
            for (const side of [-1, 1])
                panel(
                    (i + tone + side) % 3 ? 0xe4a360 : oak,
                    side * w * 0.127,
                    back - 0.061,
                    z + 1.57,
                    w * 0.088,
                    0,
                    0.45
                );
            if (i > 0) {
                m.box(oak, 0, ledge, z + 0.116, 0.84 * w, 0.17, 0.59);
                m.box(brass, 0, ledge, z + 0.705, 0.868 * w, 0.21, 0.154);
            }
        }
        const lampX = w * (tone % 2 ? -0.289 : 0.289);
        m.box(amber, lampX, ledge, 2.07, 0.32, 0.31, 0.64, 0, 0.5, 0.47);
        m.box(iron, lampX, ledge, 2, 0.368, 0.36, 0.102);
        const y = -0.06 * d;
        m.box(roof, 0, y, h, w * 0.97, d * 0.86, 0.85, 0, w * 0.789, d * 0.639);
        if (tone % 3 === 1) {
            m.box(iron, 0, y, h + 0.85, w * 0.54, d * 0.347, 0.62);
            m.box(amber, 0, y, h + 1.47, w * 0.493, d * 0.294, 0.27);
            m.box(roof, 0, y, h + 1.74, w * 0.641, d * 0.45, 0.47, 0, w * 0.568, d * 0.38);
        } else {
            const twin = tone % 3 === 2;
            const rise = twin ? 0.69 : 1.1;
            const depth = d * (twin ? 0.28 : 0.55);
            for (const v of twin ? [y - d * 0.151, y + d * 0.151] : [y]) {
                m.box(roof - 0x171214, 0, v, h + 0.85, w * 0.766, depth, rise, 0, w * 0.678, 0.45);
                m.box(brass, 0, v, h + 0.85 + rise, w * 0.688, 0.48, 0.17);
            }
        }
    }

    function pod(m: WonderMesh, home: TerraceHome, roof: number, sealed: boolean) {
        const { width: w, depth: d, floors, tone } = home;
        const n = 8;
        const shell = sealed ? [0xb4bf9f, 0xd4ad90, 0x959e83][tone % 3] : [0xd9ac85, 0xd8c89d, 0x98bba4][tone % 3];
        // Taper the upper chambers, or flare a lantern storey above a slim shaft.
        // Every profile stays inside the surveyed bay, even at the crown.
        const tall = floors >= 3;
        const profile = (i: number) => {
            if (!tall || !i) return 1;
            const t = i / (floors - 1);
            return tone % 3 === 0 ? 1 - 0.31 * t : tone % 3 === 1 ? 1 - 0.21 * sin(PI * t) : 1 - 0.18 * t;
        };
        // One chord faces the door. Diminishing offsets toward the front
        // project the observation deck beyond the cabin, inside its lot.
        const loop = (z: number, rx: number, ry: number, cy: number): WonderPoint[] =>
            Array.from({ length: n }, (_, i) => [
                w * rx * cos(((2 * i + 1) * PI) / n),
                d * (cy + ry * sin(((2 * i + 1) * PI) / n)),
                z
            ]);
        const bulb = loop(-0.51, 0.45, 0.481, 0.005);
        m.shell(patina, loop(-d * 0.56, 0.24, 0.221, -0.261), bulb, false);
        m.shell(nacre, bulb, loop(0, 0.54, 0.54, 0));
        let waist = loop(0, 0.369, 0.332, -0.061);
        for (let i = 0; i < floors; i++) {
            const z = i * 3;
            const k0 = profile(i);
            const sill = loop(z + 0.84, 0.45 * k0, 0.395 * k0, -0.051);
            const head = loop(z + 2.21, 0.444 * k0, 0.391 * k0, -0.051);
            m.shell(shell, waist, sill, false);
            m.shell(glass, sill, head, false);
            waist = loop(z + 3, 0.366 * k0, 0.336 * k0, -0.054);
            if (!i && floors > 1) {
                const deck = loop(3, 0.503, 0.516, 0.018);
                m.shell(patina, head, deck, false);
                m.shell(nacre, deck, waist, false);
                // Only the projecting bow has a parapet. The side returns
                // stop at the two ribs where the deck meets the rock.
                const rail = loop(3.64, 0.503, 0.516, 0.018);
                for (let j = 0; j < 3; j++) {
                    m.tri(patina, deck[j], deck[j + 1], rail[j]);
                    m.tri(patina, rail[j], deck[j + 1], rail[j + 1]);
                    m.beam(brass, rail[j], rail[j + 1], 0.093);
                }
            } else m.shell(shell, head, waist, false);
            for (let j = 0; j < n; j++) {
                const k = (j + 1) % n;
                if (j === 1 && !i) continue;
                const aft = j >= 4 && j <= 6;
                if (aft && j !== 5) continue;
                const pane = (u: number, t: number): WonderPoint => [
                    (sill[j][0] * (1 - u) + sill[k][0] * u) * (1.019 - 0.017 * t),
                    (sill[j][1] * (1 - u) + sill[k][1] * u) * (1.019 - 0.008 * t),
                    z + 0.84 + 1.37 * t
                ];
                const light = (tone + i + j) % 4 === 1 ? 0xffda82 : 0x8cdbcd;
                const a = pane(aft ? 0.23 : 0.09, aft ? 0.37 : 0.16),
                    b = pane(aft ? 0.77 : 0.91, aft ? 0.37 : 0.16),
                    c = pane(aft ? 0.68 : 0.81, 0.8),
                    e = pane(aft ? 0.32 : 0.19, 0.8);
                m.tri(light, a, b, c);
                m.tri(light, a, c, e);
            }
        }
        const h = floors * 3;
        if (tall) {
            // Ventilation flues run beside the glazed bays. On the tall open
            // reefs braces tie their inlets back to the living chambers.
            const side = tone % 2 === 0 ? 1 : -1;
            for (const s of tone % 3 === 0 ? [-1, 1] : [side]) {
                const x = s * w * 0.39,
                    y = -d * 0.16,
                    top = h - (tone % 3 === 1 ? 1.5 : 0.38);
                const radius = min(0.47, w * 0.079);
                m.ring(patina, x, y, -0.2, radius, top + 0.2, radius * 0.65, 6);
                m.ring(brass, x, y, top, radius * 0.72, 0.71, radius * 1.19, 6);
                m.ring(oak, x, y, top + 0.71, radius * 0.84, 0.1, radius * 0.84, 6);
                for (let i = 1; i < floors; i++) {
                    m.beam(patina, [x, y, i * 3], [x * 0.47, y + 0.36, i * 3 - 0.76], 0.28);
                }
            }
        }
        m.box(patina, 0, 0.307 * d, 0, min(1.92, 0.294 * w), 0.194 * d, 2.36, 0, min(1.66, 0.234 * w), 0.194 * d);
        m.box(0x213e49, 0, 0.41 * d, 0, min(1.24, 0.201 * w), 0.067, 1.98);
        m.box(0xffce79, 0, 0.411 * d, 2.06, 1.08, 0.117, 0.243);
        // The roof folds converge on a rear hinge. Smooth pressure caps use
        // the same outline as the reef's fluted, upturned shell valves.
        const fan = tone % 3 === 0;
        const cap = profile(floors - 1);
        const edge = loop(h, 0.516 * cap, 0.464 * cap, -0.05);
        const bowl = loop(h + (tall && fan ? 1.95 : 1.36), 0.371 * cap, 0.309 * cap, -0.094);
        const crown = loop(h + (tall && fan ? 2.48 : 1.83), 0.136, 0.122, fan ? -0.19 : -0.159);
        for (let j = 0; j < n; j++) {
            const a = ((2 * j + 1) * PI) / n;
            const rise = sealed ? 0 : (fan ? 0.79 : 0.31) * sin(a) + 0.369 * (j % 2);
            edge[j][2] += (fan ? 0.8 : 0.52) + rise;
            bowl[j][2] += 0.81 * rise;
        }
        m.shell(nacre, waist, edge, false);
        for (let j = 0; j < n; j++) {
            const k = (j + 1) % n;
            const tint = j % 2 ? roof : roof - 0x231d14;
            m.tri(tint, edge[j], edge[k], bowl[j]);
            m.tri(tint, bowl[j], edge[k], bowl[k]);
            m.tri(tint, bowl[j], bowl[k], crown[j]);
            m.tri(tint, crown[j], bowl[k], crown[k]);
        }
        if (tone % 3 === 1) {
            m.shell(patina, crown, loop(h + 2.02, 0.152, 0.143, -0.159), false);
            m.shell(0x9be6cb, loop(h + 2.02, 0.152, 0.143, -0.159), loop(h + 2.34, 0.101, 0.093, -0.159));
        } else {
            for (let j = 0; j < n; j++)
                m.tri(nacre, crown[j], crown[(j + 1) % n], [0, -0.159 * d, h + (tall && fan ? 2.93 : 2.15)]);
            if (tone % 3 === 2)
                for (const s of [-1, 1]) {
                    const x = w * 0.195 * s,
                        y = -0.186 * d;
                    m.ring(patina, x, y, h + 0.79, 0.267, 1.62, 0.267, 5, 0.267, 0, false);
                    m.ring(brass, x, y, h + 2.41, 0.364, 0.26, 0.299, 5);
                }
        }
    }

    function build(m: WonderMesh, ward: TerraceWard, heightAt: (x: number, y: number) => number): void {
        m.aim({ x: 0, y: 0, angle: 0 }, undefined, 0, 0, 0);
        const occupied = reservations(ward);
        for (const rock of ward.rocks) cliff(m, rock, ward.cave, heightAt, occupied);
        const palette = roofs(ward.cave);
        for (const home of ward.homes) {
            m.aim(home, undefined, 0, 0, 0);
            m.level(home.z);
            if (ward.cave) gallery(m, home, palette[home.tone]);
            else pod(m, home, palette[home.tone], ward.sealed);
            m.box(ward.cave ? 0xbc8655 : 0xb6c6a8, 0, home.depth * 0.5, -0.14, 1.8, 0.38, 0.184);
        }
    }
    return { build, roofs, reefGrowth, rockCenter };
})();
