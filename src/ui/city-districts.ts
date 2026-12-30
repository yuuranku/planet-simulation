// Geometry that belongs to the whole settlement or a surveyed municipal plot.
// All framing and elevations are in town metres and use the same grid as the street network.
const CityDistricts = (function (scope: NoiseCoreScope) {
    'use strict';
    const { cos, sin, hypot, PI, max, min } = Math;
    const tau = 2 * PI,
        gold = 0xf3c864,
        oak = 0x83573b,
        slate = 0x49505e;
    type Layout = NonNullable<CityGroundRenderer['sk']>;
    type Lot = Layout['blocks'][number] & { bbox?: ArrayLike<number>; village?: boolean };
    type Frame = WonderFrame & { w: number; d: number };
    const aim = (m: WonderMesh, x: number, y: number, angle = 0) => m.aim({ x, y, angle }, undefined, 0, 0, 0);

    // Enclose all four corners of every inhabited parcel, excluding independent rural villages.
    function extent(sk: Layout): CityExtent {
        let left = Infinity,
            right = -Infinity,
            top = Infinity,
            bottom = -Infinity;
        const boxes = sk.blocks
            .filter((b: Lot) => !b.village)
            .map((b: Lot) => b.bbox)
            .filter((p): p is ArrayLike<number> => !!p);
        for (const p of boxes) {
            left = min(left, p[0]);
            top = min(top, p[1]);
            right = max(right, p[2]);
            bottom = max(bottom, p[3]);
        }
        if (!boxes.length) return { cx: 0, cy: 0, width: sk.half, height: sk.half };
        const cx = (left + right) / 2,
            cy = (top + bottom) / 2;
        const rx = (right - left) / 2 + 26,
            ry = (bottom - top) / 2 + 26;
        let k = 1;
        for (const p of boxes) k = max(k, hypot(max(cx - p[0], p[2] - cx) / rx, max(cy - p[1], p[3] - cy) / ry));
        return { cx, cy, width: 2.15 * rx * k, height: 2.15 * ry * k };
    }

    function crystal(m: WonderMesh, x: number, y: number, z: number, r: number, h: number, tint: number) {
        m.ring(tint, x, y, z, r, h * 0.73, r * 0.84, 5);
        m.ring(0x99edf0, x, y, z + h * 0.73, r * 0.84, h * 0.27, 0.01, 5);
    }

    // The shoreline of the upper surface is shared with citySkyGLSL.
    function floating(m: WonderMesh, b: CityExtent, sk: Layout) {
        const { cx, cy, width, height } = b,
            d = min(width, height) * 0.5;
        const sections = 256;
        type Knot = [number, number, number, number, number];
        const edge = (i: number): Knot[] => {
            const a = (i * tau) / sections,
                radius = 1 + 0.055 * sin(5 * a + 0.7) + 0.032 * sin(9 * a) + 0.027 * cos(17 * a) + 0.013 * sin(29 * a);
            const x = width * 0.5 * cos(a) * radius,
                y = height * 0.5 * sin(a) * radius;
            const knot = (r: number, h: number): Knot => [cx + x * r, cy + y * r, d * h, cx + x, cy + y];
            const v = 0.04 * sin(13 * a) + 0.025 * cos(41 * a) + 0.029 * sin(5 * a);
            return [
                knot(0.991, -0.012),
                knot(1, 0.003),
                knot(0.995, -0.023),
                knot(0.97, -0.081 + v * 0.22),
                knot(0.927 + v * 0.38, -0.19 + v),
                knot(0.74 + v, -0.33 + v),
                knot(0.49 + v * 1.2, -0.476 + 2 * v),
                knot(0.42 + v, -0.537 + 2.1 * v),
                knot(0.18 + v, -0.637 + v),
                knot(0, -0.823)
            ];
        };
        const add = (k: Knot, tint: number) => {
            m.ax = k[3];
            m.ay = k[4];
            m.point(tint, [k[0], k[1], k[2]]);
        };
        const palette = [0x738a5d, 0xa1a170, 0x76614d, 0x947967, 0x74635d, 0x5b5963, 0x997657, 0x515569, 0x48526a];
        let prev = edge(0);
        for (let i = 1; i <= sections; i++) {
            const row = edge(i);
            for (let j = 0; j < palette.length; j++) {
                const c = palette[j] + (i % 5 === 0 ? 0x090705 : 0);
                add(prev[j], c);
                add(row[j], c);
                add(row[j + 1], c);
                add(prev[j], c);
                add(row[j + 1], c);
                add(prev[j + 1], c);
            }
            prev = row;
        }
        // Check shore polygons once per cliff segment. Streams keep their
        // surveyed width as they leave the island, then break into spray.
        const onRiver = (x: number, y: number) => {
            let wet = false;
            for (const { pts: p } of sk.water) {
                for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
                    if (
                        p[i + 1] > y !== p[j + 1] > y &&
                        x < p[i] + ((y - p[i + 1]) * (p[j] - p[i])) / (p[j + 1] - p[i + 1])
                    )
                        wet = !wet;
                }
            }
            return wet;
        };
        const rand = scope.NoiseCore.mulberry32(Math.round(cx * 59 + cy * 11 + width));
        for (let i = 0; i < sections; i++) {
            const a = (i * tau) / sections,
                [x, y] = edge(i)[1],
                [u, v] = edge(i + 1)[1];
            const wet = onRiver((x + u) * 0.5, (y + v) * 0.5);
            if (wet) {
                aim(m, 0, 0);
                for (let j = 0; j < 7; j++) {
                    const t = j / 7,
                        height = d * (0.29 + rand() * 0.43);
                    const point = (s: number, l: number): WonderPoint => {
                        const h = l * l;
                        const f = 1 - 0.018 + 0.052 * Math.sqrt(l) + 0.038 * h;
                        return [
                            cx + ((1 - s) * x + s * u - cx) * f,
                            cy + ((1 - s) * y + s * v - cy) * f,
                            2 - height * h
                        ];
                    };
                    m.ax = x;
                    m.ay = y;
                    const tint = [0x81dede, 0xdefeff, 0x60bbcd, 0x92dfe7][j % 4];
                    for (let k = 0; k < 8; k++) {
                        const t1 = t + (1 - k * 0.063) / 7,
                            t2 = t + (1 - (k + 1) * 0.063) / 7;
                        const r = point(t, k / 8),
                            s = point(t1, k / 8),
                            p = point(t2, (k + 1) / 8),
                            q = point(t, (k + 1) / 8);
                        m.tri(tint, r, s, p);
                        m.tri(tint, p, q, r);
                    }
                }
                continue;
            }
            const swell = 0.5 + 0.23 * cos(7 * a) + 0.23 * sin(11 * a) + 0.13 * rand();
            const lip = d * (0.019 + 0.027 * swell);
            const r = 0.983 - 0.027 * rand();
            aim(m, cx + (x - cx) * r, cy + (y - cy) * r, a);
            const h = d * (0.055 + 0.124 * swell + 0.051 * rand());
            const c = rand() < 0.6 ? 0x89745e : 0x73655b;
            m.ring(c, 0, 0, -h, lip * (0.18 + 0.51 * rand()), h, lip, 6);
            m.ring(0x6d8052, 0, 0, -lip * 0.26, lip, lip * (0.39 + swell * 0.57), lip * 0.67, 6);
            if (swell > 0.49 && rand() < 0.56) {
                for (let tree = 0; tree < 4; tree++) {
                    const z = tree ? 0 : lip * (0.11 + swell * 0.53),
                        size = d * (0.007 + 0.022 * rand());
                    const u = tree ? -d * (0.018 + 0.048 * rand()) : 0,
                        v = tree ? (rand() - 0.5) * 0.074 * d : 0;
                    m.ring(0x644a33, u, v, z - size * 0.61, size * 0.15, size * 1.9, size * 0.12, 5);
                    m.ring(0x31584a, u, v, z + 0.35 * size, size, 1.84 * size, size * 0.33, 6);
                    m.ring(
                        rand() < 0.5 ? 0x4a7651 : 0x749150,
                        u,
                        v,
                        z + size * 1.27,
                        0.91 * size,
                        size * 1.75,
                        0.08 * size,
                        6
                    );
                }
            }
            // Hanging basalt spurs run down the underside in overlapping shelves.
            if (rand() < 0.53) continue;
            const k = 0.26 + 0.53 * rand();
            aim(m, cx + (x - cx) * k, cy + (y - cy) * k, a);
            const drop = d * (0.91 - 0.83 * k + 0.19 * rand() * swell);
            const rr = d * (0.05 + 0.078 * rand());
            m.ring(
                rand() < 0.55 ? 0x726d78 : 0x756562,
                0,
                0,
                -drop,
                rr * (0.1 + rand() * 0.51),
                drop * 0.68,
                rr * 1.3,
                5
            );

            if (i % 8 === 1) m.ring(0x78cacc, 0, 0, -drop - rr * 1.5, 0.02, rr * 1.68, rr * 0.26, 5);
        }
    }

    function pagoda(m: WonderMesh, x: number, y: number, r: number, levels: number, a: number) {
        aim(m, x, y, a);
        m.ring(0xc9baa2, 0, 0, -1.6, r, 3, r * 0.9, 8);
        let z = 1.4;
        for (let j = 0; j < levels; j++) {
            const s = r * (1 - j * 0.078),
                h = s * 0.61;
            m.ring(0xad4932, 0, 0, z, s * 0.56, h, s * 0.55, 8);
            for (let i = 0; i < 8; i++) {
                const b = (i * PI) / 4;
                m.ring(0xe9c077, s * 0.56 * cos(b), s * 0.56 * sin(b), z, s * 0.042, h, s * 0.038, 4);
            }
            m.ring(gold, 0, 0, z + h, s * 0.94, 0.45, s, 8);
            m.ring(j === levels - 1 ? 0xb88c35 : 0x235257, 0, 0, z + h + 0.45, s, s * 0.39, s * 0.39, 8);
            z += h + 0.45 + s * 0.39;
        }
        m.ring(gold, 0, 0, z, r * 0.19, r * 0.92, 0.1, 8);
    }

    // Each pagoda replaces one surveyed building. Reserve that lot before uploading houses.
    function temples(m: WonderMesh, sk: Layout, reserved: Map<number, number>) {
        const sites: number[][] = [];
        for (const [i, block] of sk.blocks.entries()) {
            if (block.courtFrame || (block as Lot).village) continue;
            const d = sk.cityDetails[i];
            let best = 0,
                parcel = 0,
                x = 0,
                y = 0,
                a = 0;
            for (let k = 0; k < d.parts.length; k += 8) {
                const p = d.parts,
                    dx = p[k + 2] - p[k],
                    dy = p[k + 3] - p[k + 1];
                const size = min(hypot(dx, dy), hypot(p[k + 6] - p[k], p[k + 7] - p[k + 1]));
                if (size < best) continue;
                best = size;
                parcel = k / 8;
                x = (p[k] + p[k + 4]) / 2;
                y = (p[k + 1] + p[k + 5]) / 2;
                a = Math.atan2(dy, dx);
            }
            if (best < 6 || sites.some(([u, v]) => hypot(u - x, v - y) < 102)) continue;
            sites.push([x, y]);
            reserved.set(i, parcel);
            pagoda(m, x, y, min(15, max(6.6, best * 0.55)), 4 + (i % 4), a);
        }
    }

    function seaWall(m: WonderMesh, sk: Layout) {
        const b = extent(sk);
        for (const w of sk.water) {
            const p = w.pts;
            if (p.length < 4) continue;
            const closed = p.length >= 6 && Math.hypot(p[0] - p[p.length - 2], p[1] - p[p.length - 1]) > 0.4;
            const segs = closed ? p.length : p.length - 2;
            for (let i = 0; i < segs; i += 2) {
                const next = (i + 2) % p.length;
                const x = p[i],
                    y = p[i + 1],
                    dx = p[next] - x,
                    dy = p[next + 1] - y;
                const length = hypot(dx, dy);
                if (length < 0.4) continue;
                const a = Math.atan2(dy, dx),
                    n = Math.ceil(length / 14),
                    size = length / n;
                for (let j = 0; j < n; j++) {
                    const t = (j + 0.5) / n,
                        u = x + t * dx,
                        v = y + t * dy;
                    if (hypot((u - b.cx) / b.width, (v - b.cy) / b.height) > 0.51) continue;
                    if (sk.docks.some((d) => hypot(d.poly[0] - u, d.poly[1] - v) < 15)) continue;
                    aim(m, u, v, a);
                    const h = 6.6 + 1.7 * sin(u * 0.17 + v * 0.05);
                    m.box(0x766c5f, 0, 0, -5, size + 0.4, 12, h + 4, 0, size, 8.3);
                    for (const z of [1, 3]) m.box(0x9b907b, 0, 0, z, size + 0.1, 10.7 - z * 0.44, 0.38);
                    m.box(i % 6 === 0 ? 0xb3aa93 : 0xaba08a, 0, 0, h - 1, size - 0.16, 8.7, 1.37);
                    if ((i + j) % 6 === 0) {
                        m.box(0x8f806e, 0, 0, h, 7, 8, 4);
                        m.box(0xcac2a9, 0, 0, h + 4, 8, 9, 1);
                    }
                }
            }
        }
    }

    // Find the outer downhill edge of the measured plateau. Place a continuous
    // timber gallery on the steep face and split its rooms into stepped tiers.
    function ledges(m: WonderMesh, sk: Layout, mesh: CityHeightGrid) {
        const n = Math.sqrt(mesh.heights.length),
            step = (mesh.half * 2) / (n - 1 - 2 * mesh.rim);
        const b = extent(sk);
        const usable = (i: number) => max(0, min(n - 1, Math.round(i / step + (n - 1) / 2)));
        const z = (x: number, y: number) => mesh.heights[usable(x) + n * usable(y)];
        const centres: number[][] = [];
        for (let x = b.cx - b.width * 0.52; x < b.cx + b.width * 0.52; x += 11)
            for (let y = b.cy - b.height * 0.52; y < b.cy + b.height * 0.52; y += 11) {
                const dx = z(x + 20, y) - z(x - 20, y),
                    dy = z(x, y + 20) - z(x, y - 20);
                if (hypot(dx, dy) > 15) centres.push([x, y, Math.atan2(-dy, -dx), hypot(dx, dy)]);
            }
        const chosen: number[][] = [];
        for (const [x, y, a] of centres.sort((p, q) => q[3] - p[3])) {
            if (chosen.length > 65 || chosen.some(([u, v]) => hypot(u - x, v - y) < 32)) continue;
            const levels = min(4, 2 + Math.floor((z(x, y) - z(x + 25 * cos(a), y + 25 * sin(a))) / 22));
            if (levels <= 0) continue;
            chosen.push([x, y]);
            aim(m, x, y, a);
            for (let level = 0; level < levels; level++) {
                const u = 7 + level * 8,
                    h = 4 - level * 8;
                m.box(0xa47145, u, 0, h - 1.7, 17, 34, 1.7);
                for (const v of [-14, -5, 5, 14]) {
                    m.beam(oak, [u + 7, v, h], [u - 10, v, h - 15], 0.72);
                    m.box(oak, u + 7, v, h - 17, 1.2, 1.2, 18);
                }
                m.box(0xe3cdac, u - 2, 0, h, 10, 24, 6);
                for (const v of [-9, -4, 1, 6, 10]) m.box(0x744636, u + 3, v, h + 0.9, 0.45, 2.1, 4);
                m.box(0x324958, u - 2, 0, h + 6, 14, 27, 3, 0, 1.1, 23);
                m.box(oak, u + 8, 0, h + 1.5, 0.4, 33, 0.55);
            }
        }
    }

    // Both the bedrock and the exposed ledges follow the same folded outline.
    function caveEdge(a: number): number {
        return (
            0.524 +
            0.037 * sin(3 * a + 0.7) +
            0.023 * cos(7 * a - 1.4) +
            0.013 * sin(13 * a + 0.4) +
            0.007 * cos(23 * a)
        );
    }

    function excavate(mesh: CityHeightGrid, b: CityExtent): Float32Array {
        const h = mesh.heights.slice(),
            n = Math.sqrt(h.length),
            half = (n - 1) / 2;
        const cell = (2 * mesh.half) / (n - 1 - 2 * mesh.rim),
            scale = min(b.width, b.height);
        // Use the same non-linear overflow spacing as cityGround beyond the town sheet.
        const coord = (i: number) => {
            const d = max(0, Math.abs(i - half) - (half - mesh.rim));
            return d ? Math.sign(i - half) * (mesh.half + mesh.reach * (d / mesh.rim) ** 2) : (i - half) * cell;
        };
        const axis = Array.from({ length: n }, (_, i) => coord(i));
        const ramp = (t: number) => {
            const v = min(1, max(0, t));
            return v * v * (3 - 2 * v);
        };
        for (let j = 0; j < n; j++)
            for (let i = 0; i < n; i++) {
                const x = (axis[i] - b.cx) / b.width,
                    y = (axis[j] - b.cy) / b.height;
                const r = hypot(x, y);
                if (r > 0.77) continue;
                const a = Math.atan2(y, x),
                    d = r - caveEdge(a);
                // Keep the floor continuous through the streets. Only the margins
                // climb to the rim, without concentric steps across the river.
                const depth = 0.072 * ramp((0.117 - d) / 0.116) + 0.014 * ramp((0.016 - d) / 0.115);
                h[j * n + i] -= depth * scale;
            }
        return h;
    }

    function cavern(m: WonderMesh, b: CityExtent, sk: Layout) {
        const { cx, cy, width, height } = b,
            size = min(width, height),
            count = 288;
        const gaps = new Float32Array(count);
        // Reserve a notch through the entire outcrop wherever water or an
        // approach road crosses it, including narrow tributaries.
        const passage = (p: ArrayLike<number>, stride: number, clearance: number, closed = false) => {
            for (let k = 0; k < p.length - (closed ? 0 : stride); k += stride) {
                const j = (k + stride) % p.length,
                    dx = p[j] - p[k],
                    dy = p[j + 1] - p[k + 1];
                const steps = max(1, Math.ceil(hypot(dx, dy) / 14));
                for (let s = 0; s <= steps; s++) {
                    const x = (p[k] + (dx * s) / steps - cx) / width,
                        y = (p[k + 1] + (dy * s) / steps - cy) / height;
                    const a = Math.atan2(y, x),
                        d = hypot(x, y) - caveEdge(a);
                    if (d < -0.074 || d > 0.121) continue;
                    const index = Math.round((a * count) / tau),
                        span = (clearance * count) / (PI * size);
                    for (let q = -Math.ceil(span) - 3; q <= Math.ceil(span) + 3; q++) {
                        const u = (((index + q) % count) + count) % count;
                        gaps[u] = max(gaps[u], min(1, 1 + (span - Math.abs(q)) / 3));
                    }
                }
            }
        };
        for (const w of sk.water) passage(w.pts, 2, 38, true);
        for (const c of sk.creeks) passage(c, 3, 20);
        for (const r of sk.roads) passage(r.pts, 2, r.w * 0.5 + 12);

        let seed = Math.round(cx * 31 + cy * 139 + width * 7 + height * 13) | 0;
        const rand = () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        const stations = Array.from(gaps, (gap, i) => {
            const a = (i * tau) / count,
                edge = caveEdge(a);
            const fold = 0.41 + 0.22 * cos(a * 5 - 0.3) + 0.16 * sin(a * 9) + 0.12 * cos(a * 17) + 0.08 * sin(a * 23);
            const thickness = (0.79 + rand() * 0.31) * (0.8 + fold * 0.54);
            const high = size * (0.034 + 0.097 * fold + 0.029 * rand()) * (1 - gap);
            const pos = (d: number): [number, number] => [
                cx + width * (edge + d * thickness) * cos(a),
                cy + height * (edge + d * thickness) * sin(a)
            ];
            return { a, pos, high, gap, fold };
        });

        // A continuous broken cross section, inwards talus, undercut bands,
        // weathered shelves and a back slope that merges with the high ground.
        const beds = [
            0x463b4d, 0x625062, 0x816879, 0x594959, 0x695564, 0x826f78, 0x665963, 0x816e76, 0x665a6b, 0x4b414f
        ];
        const sections = stations.map(({ a, pos, high, gap }) => {
            const notch = 0.006 * sin(a * 29) + 0.009 * rand(),
                ripple = 0.073 * sin(a * 12) + 0.033 * cos(a * 26);
            const erosion = 0.013 * sin(a * 21) + 0.006 * cos(a * 33),
                fissure = 0.1 * cos(a * 18);
            const row: WonderPoint[] = [];
            const point = (d: number, h: number) => {
                const [x, y] = pos(d + notch);
                row.push([x, y, high * h - size * (0.003 + 0.019 * gap)]);
            };
            point(-0.053, -0.25);
            point(-0.027, 0.13);
            point(-0.01 + erosion, 0.32 + ripple + fissure);
            point(0.003 + erosion, 0.36 + ripple + fissure);
            point(-0.004, 0.53 + ripple);
            point(0.004 - erosion, 0.68 + ripple - fissure);
            point(0.016 - erosion, 0.71 + ripple - fissure);
            point(0.013, 0.91 + fissure * 0.6);
            point(0.04 + erosion, 1 + ripple);
            point(0.069 + erosion, 0.56 + fissure);
            point(0.101, -0.21);
            return row;
        });
        aim(m, 0, 0);
        const vertex = (p: WonderPoint, tint: number) => {
            m.ax = p[0];
            m.ay = p[1];
            m.point(tint, p);
        };
        for (let i = 0; i < count; i++) {
            const u = sections[i],
                v = sections[(i + 1) % count];
            if (gaps[i] === 1 && gaps[(i + 1) % count] === 1) continue;
            for (let j = 0; j < beds.length; j++) {
                const c = beds[j] + Math.floor(rand() * 13) * 0x010101;
                vertex(u[j], c);
                vertex(v[j], c);
                vertex(v[j + 1], c);
                vertex(u[j], c);
                vertex(v[j + 1], c);
                vertex(u[j + 1], c);
            }
        }

        // Spires share a footing, but each has its own lean, growth bands,
        // facets and broken tip. Crystals branch away from their host rock.
        const spire = (x: number, y: number, r: number, h: number, angle: number, gem: boolean) => {
            aim(m, x, y, angle);
            const n = gem ? 5 : 7,
                lean = h * (gem ? 0.16 + rand() * 0.29 : 0.035 + rand() * 0.113);
            const sides = Array.from({ length: n }, () => 0.8 + rand() * 0.37);
            const ring = (w: number, z: number): WonderPoint[] =>
                sides.map((d, i) => {
                    const a = (i * tau) / n;
                    return [w * r * d * cos(a) + lean * z, w * r * d * sin(a) * 0.82, z * h];
                });
            const tip = gem ? 0xb5fded : 0xa88e91;
            const foot = ring(1.23, -0.38),
                waist = ring(gem ? 0.94 : 0.73, 0.25),
                shoulder = ring(gem ? 0.71 : 0.36, 0.72);
            m.shell(gem ? 0x246672 : 0x554452, foot, waist, false);
            m.shell(gem ? (rand() > 0.5 ? 0x3995a3 : 0x4896bc) : 0x756274, waist, shoulder, false);
            m.shell(tip, shoulder, ring(gem ? 0.018 : 0.07, 1));
        };
        for (let i = 0; i < count; i++) {
            const { a, pos, high, gap, fold } = stations[i];
            if (gap > 0.05 || gaps[(i + count - 2) % count] > 0.5 || gaps[(i + 2) % count] > 0.5) continue;
            // Detached slabs and broken debris gather on both sides of the ledge.
            if (rand() < 0.72) {
                const [x, y] = pos(rand() < 0.74 ? -0.031 : 0.079);
                const radius = size * (0.007 + 0.022 * rand() ** 2);
                for (let j = 0; j < 4; j++) {
                    const angle = rand() * tau,
                        d = j ? radius * (0.84 + rand()) : 0;
                    const r = j ? radius * (0.1 + rand() * 0.35) : radius;
                    const height = r * (0.4 + rand() ** 2 * 1.7);
                    aim(m, x + cos(angle) * d, y + sin(angle) * d, angle);
                    const rock = (s: number, h: number): WonderPoint[] =>
                        Array.from({ length: 6 }, (_, k) => {
                            const q = (k * tau) / 6,
                                w = s * r * (0.75 + rand() * 0.47);
                            return [cos(q) * w, sin(q) * w * 0.74, height * (h + 0.22 * cos(q))];
                        });
                    const ledge = rock(0.93, 0.47);
                    m.shell(0x5a4b55, rock(1.19, -0.59), ledge, false);
                    m.shell(rand() > 0.5 ? 0x877483 : 0x70647a, ledge, rock(0.61, 1));
                }
            }
            if (rand() < 0.22 + 0.26 * fold) {
                const [x, y] = pos(-0.022);
                const h = high * (0.45 + rand() ** 2 * 0.86);
                spire(x, y, size * (0.01 + 0.018 * rand()), h, a, false);
                if (rand() < 0.4)
                    spire(x + 13 * cos(a + 1), y + 13 * sin(a + 1), size * 0.009, 0.56 * h, a + 0.9, false);
            }
            if (rand() > 0.16) continue;
            const [x, y] = pos(-0.05);
            for (let j = 0; j < 6; j++) {
                const b = rand() * tau,
                    d = size * rand() * 0.013;
                const h = size * (0.012 + 0.05 * rand() ** 2);
                spire(x + d * cos(b), y + d * sin(b), h * (0.12 + 0.1 * rand()), h, b, true);
            }
        }
    }
    function ward(m: WonderMesh, sk: Layout) {
        for (const wall of sk.fort?.walls ?? []) {
            if (!wall.closed) continue;
            const p = wall.pts,
                n = p.length;
            for (let i = 0; i < n; i += 2) {
                const j = (i + 2) % n,
                    x = p[i],
                    y = p[i + 1],
                    dx = p[j] - x,
                    dy = p[j + 1] - y;
                aim(m, x, y);
                const h = 23 + max(0, wall.w);
                for (const [level, c, r] of [
                    [0, 0x4890d0, 1.4],
                    [2, 0x95eafb, 0.72],
                    [5, 0x86c6ff, 0.42]
                ]) {
                    const z = h + level;
                    const begin = m.data.length;
                    m.beam(c, [0, 0, z], [dx, dy, z], r);
                    for (let k = begin; k < m.data.length; k += 8) {
                        m.data[k + 6] = m.data[k];
                        m.data[k + 7] = m.data[k + 1];
                    }
                }
                if (i % 6 === 0) {
                    m.ring(0x3a5270, 0, 0, 0, 4.35, h - 4, 1.9, 8);
                    m.ring(gold, 0, 0, h - 4, 3.9, 1.3, 4.8, 8);
                    crystal(m, 0, 0, h - 2.7, 2.8, 13, 0x4eb2ff);
                }
            }
        }
    }

    function pool(m: WonderMesh, u: number, v: number, r: number, hot: boolean) {
        m.ring(slate, u, v, -0.4, r, 0.96, r, 14);
        m.ring(0xdbc197, u, v, 0.56, r, 0.45, r * 0.95, 14);
        m.ring(0x349baf, u, v, 1.01, r * 0.82, 0.19, r * 0.82, 16);
        if (hot) {
            m.ring(0xb1efe1, u, v, 1.2, r * 0.61, 0.26, r * 0.53, 12);
            for (let i = 0; i < 8; i++) {
                const a = i * 2.4,
                    h = r * (0.7 + 0.52 * cos(5 * a) + i * 0.084);
                const x = u + r * 0.36 * cos(a),
                    y = v + r * 0.36 * sin(a);
                m.beam(0x83d9db, [u, v, 1.2], [x, y, h + 1.3], r * 0.057);
                m.dome(0xe8fff7, x, y, h + 1.6, r * 0.089, 0.45);
            }
            m.ring(0xa4eced, u, v, 1.25, r * 0.196, r * 2.25, r * 0.042, 8);
            for (let j = 0; j < 5; j++) {
                const t = j * 0.24;
                m.dome(
                    0xd4f7f5,
                    u + 0.45 * r * t,
                    v + 0.13 * r * sin(3 * j),
                    r * (2.7 + t * 1.4),
                    r * (0.12 + t * 0.11),
                    r * 0.23
                );
            }
        }
    }

    // Each municipal building has a surveyed footprint and a street-facing +Y axis.
    // The canvas and triangle batch use the same assembly, including the small lots.
    type Fabric = Pick<WonderMesh, 'box' | 'ring' | 'dome' | 'beam' | 'shell'>;
    type DistrictInput = { heat: number; ore: number; source?: string };
    const iron = 0x473e3c, bronze = 0xad693f, brass = 0xd8a15c, recess = 0x342e33;

    function planInk(c: CanvasRenderingContext2D): Fabric {
        const css = (n: number) => '#' + n.toString(16).padStart(6, '0');
        const fill = (tint: number) => {
            c.fillStyle = css(tint);
            c.fill();
            c.lineWidth = 0.19;
            c.strokeStyle = 'rgba(49,36,32,.63)';
            c.stroke();
        };
        const disc = (tint: number, x: number, y: number, r: number, ry: number) => {
            c.beginPath();
            c.ellipse(x, y, r, ry, 0, 0, tau);
            fill(tint);
        };
        return {
            box(tint, x, y, _z, w, d, _h, turn = 0, topW = w, topD = d) {
                c.save();
                c.translate(x, y);
                c.rotate(turn);
                c.beginPath();
                c.rect(-w / 2, -d / 2, w, d);
                fill(tint);
                if (topW !== w || topD !== d) {
                    c.beginPath();
                    c.rect(-topW / 2, -topD / 2, topW, topD);
                    fill(tint);
                }
                c.restore();
            },
            ring(tint, x, y, _z, r, _h, topR = r, _n, ry = r) {
                disc(tint, x, y, max(r, topR), ry * max(r, topR) / r);
            },
            dome(tint, x, y, _z, r) {
                disc(tint, x, y, r, r);
            },
            beam(tint, a, b, r) {
                if (a[0] === b[0] && a[1] === b[1]) return;
                c.beginPath();
                c.moveTo(a[0], a[1]);
                c.lineTo(b[0], b[1]);
                c.lineWidth = 2 * r;
                c.strokeStyle = css(tint);
                c.stroke();
            },
            shell(tint, _base, cap) {
                c.beginPath();
                c.moveTo(cap[0][0], cap[0][1]);
                for (let i = 1; i < cap.length; i++) c.lineTo(cap[i][0], cap[i][1]);
                c.closePath();
                fill(tint);
            }
        };
    }

    // A stepped masonry pier has a broad foot against uneven rock and a splayed capital.
    function pier(m: Fabric, x: number, y: number, r: number, h: number, stone: number) {
        m.box(iron, x, y, -1.25, r * 2.5, r * 2.5, 2.15, 0, r * 2, r * 2);
        m.box(stone, x, y, 0.9, r * 2, r * 2, h - 2, 0, r * 1.54, r * 1.54);
        m.box(bronze, x, y, h - 1.44, r * 1.76, r * 1.76, 0.36);
        m.box(stone, x, y, h - 1.1, r * 1.74, r * 1.74, 1.12, 0, r * 2.56, r * 2.56);
    }

    function vault(m: Fabric, w: number, d: number, rock: number, roof: number, ore: boolean, bays: number) {
        const h = min(12, 5.8 + w * 0.25), foot = w * 0.34, run = d * 0.32;
        // Parallel aisles bear the roof around an open central shaft.
        for (const sign of [-1, 1]) {
            const x = sign * foot;
            for (let i = 0; i < bays; i++) {
                const y = run * (2 * i / (bays - 1) - 1);
                pier(m, x, y, min(1.52, d * 0.093, w * 0.095), h, rock);
                m.beam(bronze, [x, y, h - 3], [x * 0.52, y, h + 0.2], 0.34);
            }
            m.box(roof, x, 0, h, w * 0.29, d * 0.95, 1.45, 0, w * 0.22, d * 0.89);
            m.box(rock, x, 0, h + 1.45, w * 0.19, d * 0.84, 0.46);
            m.box(iron, 0, sign * run, h, w * 0.76, d * 0.2, 1.2);
            m.box(brass, 0, sign * run, h + 1.2, w * 0.5, d * 0.1, 0.24);
            m.box(iron, sign * 0.95, 0, 0.14, 0.2, d * 0.97, 0.19);
        }
        const z = ore ? h + 13.7 : h + 3.6;
        for (const sign of [-1, 1]) {
            const x = sign * w * 0.135;
            if (ore) for (const side of [-1, 1]) {
                const a: WonderPoint = [x * 1.64, side * run, h + 0.45];
                m.beam(iron, a, [x, side * run * 0.45, z], 0.43);
                m.beam(bronze, a, [-x, side * run * 0.45, z], 0.23);
            }
            else m.box(rock, x, 0, h + 0.7, w * 0.091, 2 * run, 3.1);
        }
        if (ore) {
            m.beam(brass, [-w * 0.15, 0, z - 1.2], [w * 0.15, 0, z - 1.2], 0.71);
            for (const side of [-1, 1]) m.beam(iron, [side * 0.82, 0, z - 1], [side * 0.82, 0, 3], 0.09);
            m.box(bronze, 0, 0, 1.24, 1.96, 2.55, 1.96, 0, 2.38, 2.97);
        }
        m.box(roof, 0, 0, z - 0.25, w * 0.39, d * 0.52, 1.33, 0, w * 0.33, 0.87);
        m.box(brass, 0, 0, z + 1.08, w * 0.345, 0.69, 0.19);
    }

    function cistern(m: Fabric, w: number, d: number, stone: number, roof: number, hot: boolean) {
        const x = w * 0.375, y = -d * 0.29, h = hot ? 7.7 : 5.4;
        for (const side of [-1, 1]) {
            pier(m, x * side, y, 0.76, h, stone);
            m.box(iron, x * side, 0.1 * d, -0.75, w * 0.13, d * 0.63, 1.83);
            for (let i = 0; i < 4; i++)
                m.box(stone, side * x, d * (0.34 - i * 0.13), 1.08, w * 0.153, d * 0.115, 0.23 + i * 0.22);
        }
        m.box(roof, 0, y, h, w * 0.97, d * 0.33, 1.42, 0, w * 0.88, 0.48);
        m.box(brass, 0, y, h + 1.42, w * 0.91, 0.62, 0.23);
        const v = d * 0.126;
        m.ring(iron, 0, v, -0.94, w * 0.315, 1.99, w * 0.315, 12, d * 0.33);
        m.ring(stone, 0, v, 1.05, w * 0.323, 0.52, w * 0.313, 12, d * 0.339);
        m.ring(hot ? 0x68b6a7 : 0x467e86, 0, v, 1.57, w * 0.265, 0.09, w * 0.265, 12, d * 0.281);
        for (const side of [-1, 1]) {
            const u = side * w * 0.15;
            m.ring(bronze, u, y, -0.85, 0.66, h * 0.64 + 0.85, 0.42, 8);
            m.beam(brass, [u, y, h * 0.6], [u, -0.042 * d, h * 0.58], 0.36);
            m.beam(0xace3d4, [u, -0.042 * d, h * 0.58], [u, 0.039 * d, 1.62], hot ? 0.23 : 0.14);
            if (hot) m.ring(0xb7ead8, u, 0.039 * d, 1.66, 0.81, 0.12, 0.65, 9);
        }
    }

    // The open side of the shell faces the entrance. The descending tiers cut
    // back into the canopy instead of closing a solid dome over the audience.
    function reef(m: Fabric, w: number, d: number, shell: number, edge: number, count: number) {
        const h = min(10.8, 2.3 + w * 0.38);
        const sector = (i: number) => PI * (0.75 + 1.5 * i / count);
        const point = (a: number, r: number, z: number): WonderPoint =>
            [w * r * cos(a), d * (0.035 + r * sin(a)), z];
        const panel = (tint: number, top: WonderPoint[], depth: number) =>
            m.shell(tint, top.map(([x, y, z]) => [x, y, z - depth]), top);
        m.ring(0x826549, 0, d * 0.035, -1.2, w * 0.445, 1.82, w * 0.435, 20, d * 0.433);
        m.ring(shell, 0, d * 0.035, 0.62, w * 0.193, 0.28, w * 0.193, 16, d * 0.173);
        for (let i = 0; i <= count; i++) {
            const a = sector(i), b = sector(i + 1), mid = (a + b) / 2;
            const base = point(a, 0.396, 0.4);
            m.beam(shell, base, point(a, 0.41, h * 0.66), 0.36);
            m.beam(bronze, point(a, 0.406, h * 0.42), point(a, 0.26, h * 0.88), 0.19);
            if (i === count) continue;
            for (let j = 0; j < 3; j++) {
                const r = 0.19 + j * 0.065, z = 1.02 + j * 0.46;
                panel(j === 1 ? 0xcb8d66 : shell, [
                    point(a, r, z), point(a, r + 0.06, z), point(b, r + 0.06, z), point(b, r, z)
                ], z - 0.59);
            }
            // Paired scallops span each bay, with the high lip over the open forum.
            const crown = h * (1 - 0.105 * cos(2 * mid));
            for (const end of [a, b]) {
                const leaf = [
                    point(end, 0.137, h * 0.98), point(end, 0.442, h * 0.64),
                    point(mid, 0.476, h * 0.7), point(mid, 0.132, crown + 0.45)
                ];
                if (end === b) leaf.reverse();
                panel(i % 3 === 1 ? 0xe2aa7f : shell, leaf, 0.34);
            }
            m.beam(edge, point(a, 0.137, h * 0.98), point(a, 0.442, h * 0.64), 0.18);
            m.beam(edge, point(a, 0.442, h * 0.64), point(mid, 0.476, h * 0.7), 0.19);
            m.beam(edge, point(mid, 0.476, h * 0.7), point(b, 0.442, h * 0.64), 0.19);
        }
    }

    function barrel(m: Fabric, r: number, depth: number, h: number, rise: number, ceramic: number, trim: number, ribs: number) {
        const arch = (i: number, y: number, delta: number): WonderPoint => {
            const a = i * PI / 8;
            return [(r + delta) * cos(a), y, h + (rise + delta) * sin(a)];
        };
        for (let i = 0; i < 8; i++) {
            const row = [arch(i, -depth, 0), arch(i, depth, 0), arch(i + 1, depth, 0), arch(i + 1, -depth, 0)];
            m.shell(ceramic, row.map(([x, y]) => [x, y, h - 0.05]), row);
        }
        for (let j = 0; j < ribs; j++) {
            const v = 2 * (depth - 0.26) * (j / (ribs - 1) - 0.5);
            for (let i = 0; i < 8; i++) m.beam(trim, arch(i, v, 0.03), arch(i + 1, v, 0.03), 0.19);
        }
    }

    // Pressure locks have transverse ribs over the pedestrian bore. Pump
    // cylinders instead share a manifold over a low service gallery.
    function pressure(m: Fabric, w: number, d: number, ceramic: number, trim: number, lock: boolean, hot: boolean) {
        const r = w * 0.212, depth = d * (lock ? 0.45 : 0.296), h = lock ? 3.1 : 4.5;
        m.box(iron, 0, 0, -1.16, 2 * r, depth * 2, h + 1.16);
        for (const side of [-1, 1]) {
            const x = side * w * 0.36, y = (lock ? -0.18 : 0.104 * side) * d;
            const a = w * 0.115, height = lock ? 7.8 : 11.65 + side * 1.55 + (hot ? 1.4 : 0);
            m.ring(ceramic, x, y, -0.88, a, height + 0.88, a * 0.97);
            for (const t of [0.088, 0.61, 0.96]) m.ring(trim, x, y, height * t, a * 1.08, 0.37, a * 1.08);
            m.dome(lock ? trim : 0x758e71, x, y, height, a, a * 0.61);
            m.ring(iron, x, y, height + a * 0.47, a * 0.48, 0.53);
            m.ring(brass, x, y, height + a * 0.47 + 0.53, a * 0.31, 0.28);
            const z = lock ? 3.1 : 5.3;
            m.beam(bronze, [x * 0.83, y, z], [side * r * 0.84, y, z], lock ? 0.63 : 0.42);
            if (lock) {
                m.box(recess, 0, side * depth, 0.15, 1.39 * r, 0.085, h);
                for (const s of [-1, 1])
                    m.box(brass, s * 0.68 * r, side * depth, 0.04, 0.19, 0.24, h + 0.06);
            } else {
                const q = 0.42 * d;
                m.beam(bronze, [x, y, 3.5], [x, q, 3.5], 0.35);
                m.beam(bronze, [x, q, 3.5], [x, q, -0.56], 0.37);
                m.ring(brass, x, q, 2.75, 0.59, 0.3);
            }
        }
        if (lock) {
            barrel(m, r, depth, h, r, ceramic, trim, 5);
            for (const side of [-1, 1]) for (let j = -2; j <= 2; j++)
                m.box(trim, side * r, j * (depth - 0.26) * 0.5, -0.35, 0.48, 0.48, h + 0.46);
            const wheel = min(1.71, r * 0.62);
            flywheel(m, 0, depth + 0.04, h, wheel, bronze);
        } else {
            m.box(ceramic, 0, 0, h, r * 2.38, depth * 2.23, 1.63, 0, 2 * r, depth * 1.49);
            m.box(recess, 0, 0, h + 1.63, r * 1.28, depth * 1.3, 1.05);
            m.box(trim, 0, 0, h + 2.68, r * 1.55, depth * 1.53, 0.72);
            for (const sign of [-1, 1])
                m.box(brass, sign * r * 0.48, depth, 1.8, 0.57 * r, 0.18, 1.37);
        }
    }

    type Crop = 'fungus' | 'shell' | 'kelp' | 'fish' | 'catch';

    function nursery(m: Fabric, x: number, y: number, w: number, d: number, crop: Crop, phase: number) {
        const dry = crop === 'fungus', shells = crop === 'shell';
        m.box(dry ? oak : 0xa6774c, x, y, -0.8, w, d, 1.96);
        m.box(dry ? 0x614b3b : 0x447566, x, y, 1.16, w * 0.89, d * 0.87, 0.18);
        if (crop === 'fish' || crop === 'catch') {
            // Hoist a sorting net above the trough, with the catch in baskets along its lip.
            for (const side of [-1, 1])
                m.box(iron, x + w * 0.38 * side, y - d * 0.3, 1.26, 0.21, 0.19, 3.15);
            m.box(oak, x, y - d * 0.3, 4.3, w * 0.89, 0.26, 0.24);
            for (let j = 0; j <= 6; j++) {
                const u = x + w * (j - 3) * 0.111;
                m.beam(0x9d9263, [u, y - d * 0.3, 4.31], [u, y + d * 0.05, 1.33], 0.067);
            }
            for (let j = 0; j < 3; j++) {
                if (j === 1 && phase < 1.7) continue;
                const u = x + w * (j - 1) * 0.254, v = y + d * 0.233, a = min(w * 0.106, d * 0.16);
                m.ring(0xc69d68, u, v, 1.33, 0.68 * a, 0.99, a, 8);
                m.ring(iron, u, v, 2.32, a * 0.8, 0.08, a * 0.8, 8);
                if (crop === 'fish' && sin(phase + 2 * j) < 0.76)
                    m.ring(0xb9cec2, u, v, 2.4, a * 0.77, 0.19, a * 0.6, 7, a * 0.38);
            }
            return;
        }
        for (let i = -1; i <= 1; i++) {
            const u = x + i * 0.267 * w;
            if (!dry) {
                for (const side of [-1, 1]) m.box(iron, u, y + side * d * 0.375, 1.3, 0.22, 0.23, 2.4);
                m.beam(oak, [u, y - d * 0.4, 3.6], [u, y + d * 0.4, 3.6], 0.16);
            }
            for (const side of [-1, 1]) {
                const v = y + side * d * 0.199;
                const t = sin(i * 2 + side + phase), a = min(w * 0.106, d * 0.156);
                if (dry) {
                    if (t < -0.86) continue;
                    const h = 2.52 + t * 0.52;
                    m.ring(0xecc590, u, v, 1.34, a * 0.37, h - 1.34, a * 0.22, 6);
                    m.dome(t > 0 ? 0xce6342 : 0xba8192, u, v, h, a, a * 0.68);
                    m.dome(0xffca96, u, v, h + a * 0.59, a * 0.17, 0.12);
                } else if (shells) {
                    m.beam(oak, [u, v, 3.6], [u, v, 1.4], 0.08);
                    for (let k = 0; k < 3; k++)
                        m.ring(k === 2 ? 0xffdfae : 0xc88e67, u + (k % 2 - 0.5) * a, v, 1.56 + k * 0.61, a * 0.68, 0.46, a * 0.32, 7);
                } else for (const tilt of [-1, 1]) {
                    const top = u + tilt * a * 0.82;
                    m.beam(tilt < 0 ? 0x769338 : 0xa89d40, [u, v, 1.27], [top, v + 0.28 * t, 3.5 + t * 0.55], a * 0.29);
                }
            }
        }
    }

    // The racks sit below a slatted work loft. Its open central aisle faces the road.
    function workshop(m: Fabric, w: number, d: number, roof: number, crop: Crop, bays: number) {
        const h = min(7.5, w * 0.24 + 3.6), span = w * 0.44;
        for (const side of [-1, 1]) {
            nursery(m, side * 0.277 * w, d * 0.103, w * 0.308, d * 0.59, crop, side * bays);
            for (const end of [-1, 1]) {
                const y = end * d * 0.383;
                m.box(oak, side * span, y, -0.9, 0.57, 0.64, h + 1);
                m.beam(bronze, [side * span, y, h - 2.5], [side * span * 0.7, y, h], 0.18);
            }
        }
        for (let i = 0; i <= bays; i++) {
            const v = d * (i / bays - 0.5) * 0.8;
            m.box(oak, 0, v, h, w * 0.94, 0.4, 0.48);
            if (i < bays) {
                const b = d * 0.8 / bays;
                m.box(i % 2 ? roof : 0xb0834f, 0, v + 0.42 * b, h + 0.45, w * 0.974, b * 0.81, 0.37);
            }
        }
        m.box(iron, -0.16 * w, -0.254 * d, h + 0.82, w * 0.49, d * 0.22, 1.11);
        m.box(roof, -0.16 * w, -0.254 * d, h + 1.93, w * 0.54, d * 0.276, 0.68, 0, w * 0.46, 0.29);
    }

    // The main hall is against the rear boundary. Keep the public aisle and
    // the narrow servicing lanes along the outbuildings free of added work bays.
    type CourtPart = NonNullable<Lot['civicAssembly']>['parts'][number];
    function workBays(frame: Frame, parts: CourtPart[]) {
        const main = parts[0], bays: CourtPart[] = [];
        const depth = min(38, frame.d - 4.8 - (main.v + main.depth * 0.5));
        if (depth < 11) return bays;
        for (const side of [-1, 1]) {
            let edge = frame.w;
            for (const p of parts)
                if (p.u * side > 0 && p.id !== 'tree' && p.id !== 'cypress')
                    edge = min(edge, Math.abs(p.u) - p.width / 2);
            const width = min(16, edge - 5.9);
            if (width >= 5) bays.push({
                id: 'workBay', width, depth, u: side * (edge - 2.6 - width * 0.5),
                v: main.v + main.depth * 0.5 + 1.45 + depth * 0.5
            });
        }
        return bays;
    }

    function flywheel(m: Fabric, x: number, y: number, z: number, r: number, tint: number) {
        const hub: WonderPoint = [x, y, z];
        const rim = (i: number): WonderPoint => [x + r * cos(i * PI / 8), y, z + r * sin(i * PI / 8)];
        for (let i = 0; i < 16; i++) {
            m.beam(tint, rim(i), rim(i + 1), 0.13 * r);
            if (i % 2 === 0) m.beam(brass, hub, rim(i), r * 0.052);
        }
        m.beam(iron, [x, y - 0.4 * r, z], [x, y + r * 0.25, z], r * 0.22);
    }

    function compressor(m: Fabric, w: number, d: number, roof: number, stone: number, phase: number) {
        const r = min(3.65, 0.354 * w, d * 0.23), top = 4.6 + r;
        m.box(iron, 0, 0, -1.33, w * 0.97, d * 0.98, 2.16, 0, w * 0.93, d * 0.98);
        m.box(stone, 0, -d * 0.27, 0.83, w * 0.87, d * 0.36, top - 0.83);
        m.box(roof, 0, -d * 0.27, top, w * 0.93, d * 0.395, 1.93, 0, w * 0.72, 0.58);
        m.box(iron, 0, -d * 0.27, top + 1.93, w * 0.54, 1.15, 0.92);
        m.box(bronze, 0, -d * 0.27, top + 2.85, w * 0.61, 1.58, 0.31);
        for (const s of [-1, 1]) {
            const x = s * w * 0.31;
            m.box(recess, x, -d * 0.09, 2.46, w * 0.168, 0.14, 2.75);
            m.box(brass, x, -d * 0.09, 3.29, w * 0.17, 0.19, 0.31);
            m.box(iron, s * w * 0.435, -d * 0.27, top * 0.5, 0.19, d * 0.262, 1.72);
            for (let j = 0; j < 4; j++)
                m.box(bronze, s * w * 0.435, d * (0.077 * j - 0.385), top * 0.5, 0.29, 0.32, 1.75);
            const z = s > 0 ? 2.83 : 2.13, a = min(0.57, w * 0.056);
            m.beam(bronze, [x, -d * 0.13, z], [x, d * 0.41, z], a);
            m.beam(iron, [x, d * 0.41, z], [x, d * 0.41, 0.81], a);
            for (let j = 0; j < 4; j++) {
                const y = d * (0.12 * j - 0.03);
                m.box(iron, x, y, 0.83, a * 2.4, a * 1.55, z - 0.83);
                m.beam(brass, [x, y - 0.16, z], [x, y + 0.16, z], a * 1.28);
            }
        }
        m.box(stone, 0, 0, 0.83, 1.24 * r, d * 0.28, 3.37 + r, 0, r, d * 0.2);
        m.ring(iron, 0, 0, 4.2 + r, r * 0.44, 1.37, r * 0.45, 9);
        m.ring(brass, 0, 0, 5.57 + r, r * 0.51, 0.24, r * 0.42, 9);
        const y = 0.225 * d;
        m.beam(iron, [0, 0, 2.51 + r], [0, y, 2.51 + r], 0.34);
        flywheel(m, 0, y, 2.51 + r, r, phase > 3 ? roof : bronze);
    }

    function gallery(m: Fabric, kind: string, w: number, d: number, side: number, stone: number, roof: number, phase: number) {
        const carts = kind === 'deep-vault', guard = kind === 'deep-seal', bath = kind === 'deep-cistern';
        const ridge = guard || carts, bays = max(2, Math.round(d / (ridge ? 7 : 8.3)));
        const h = (ridge ? 7.61 : 4.36) + 1.1 * sin(phase), outer = side * w * 0.319;
        m.box(iron, 0, 0, -1.25, w * 0.98, d * 0.96, 1.83, 0, w * 0.93, d * 0.95);
        m.box(stone, 0, 0, 0.58, w * 0.93, d * 0.95, 0.23);
        m.box(roof, outer, 0, 0.81, w * 0.16, d * 0.9, h - 1.35);
        for (let j = 0; j <= bays; j++) {
            const y = d * 0.83 * (j / bays - 0.5);
            pier(m, outer, y, min(w * 0.11, 0.56), h, stone);
            if (ridge) pier(m, -outer, y, min(w * 0.11, 0.56), h, stone);
            if (j === bays) break;
            const len = d * 0.83 / bays, v = y + len * 0.5;
            if (bath) {
                m.ring(iron, -outer * 0.35, v, 0.81, 0.298 * w, 0.45, 0.285 * w, 10, len * 0.437);
                m.ring(0x569c94, -outer * 0.35, v, 1.26, w * 0.245, 0.15, w * 0.245, 10, len * 0.357);
                m.beam(brass, [outer, v, 2.6], [0, v, 2.6], 0.14);
                m.beam(0xbce3d8, [0, v, 2.6], [0, v, 1.41], 0.104);
            } else {
                const a = ridge ? 0 : -outer * 0.36, bw = min(2.97, w * 0.33);
                if (guard || carts) {
                    m.box(iron, outer * 0.72, v, 1.08, w * 0.12, len * 0.77, h - 1.96);
                    for (const level of [2.54, 3.73]) m.box(brass, outer * 0.652, v, level, w * 0.095, len * 0.54, 0.38);
                }
                if (guard) {
                    m.box(iron, 0, v, 0.81, w * 0.32, len * 0.78, 1.02);
                    m.box(roof, 0, v, 1.83, w * 0.31, len * 0.76, 0.41);
                } else {
                    const z = 1.22 + 0.72 * (1 + sin(phase + j * 3.7));
                    m.box(oak, a, v, 0.81, bw, len * 0.62, z, 0, 1.2 * bw, len * 0.69);
                    for (const u of [0.39, 0.86])
                        m.box(iron, a, v, 0.81 + z * u, bw * (1.08 + u * 0.22), len * (0.645 + u * 0.08), 0.17);
                    m.box(carts ? 0x5d5550 : 0xccac71, a, v, 0.81 + z, bw, len * 0.58, 0.45, 0, bw * 0.71, len * 0.43);
                }
            }
        }
        if (guard) {
            barrel(m, w * 0.437, d * 0.461, h, 0.234 * w, stone, roof, 2 * bays + 1);
            return;
        }
        const x = ridge ? 0 : outer;
        const width = w * (ridge ? 0.91 : 0.344);
        m.box(roof, x, 0, h, width, d * 0.96, ridge ? 1.95 : 0.97, 0, width * 0.26, d * 0.87);
        m.box(bronze, x, 0, h + (ridge ? 1.95 : 0.97), width * 0.28, d * 0.88, 0.32);
        for (let j = 0; j <= bays; j++) {
            const y = (j / bays - 0.5) * d * 0.81;
            for (const s of [-1, 1]) m.beam(stone, [x + s * width * 0.489, y, h + 0.06],
                [x + s * width * 0.13, y, h + (ridge ? 2 : 1.02)], min(0.15, w * 0.013));
        }
    }

    function branches(m: Fabric, axis: number, radius: number, height: number, tint: number) {
        const trunk: WonderPoint = [0, 0, 0.47 * height];
        m.beam(0x9b5a44, [0, 0, -0.76], trunk, radius * 0.18);
        for (let j = 0; j < 4; j++) {
            const a = axis + j * 1.72, x = cos(a) * radius, y = sin(a) * radius;
            const fork: WonderPoint = [x * 0.49, y * 0.49, height * 0.65];
            m.beam(tint, trunk, fork, radius * 0.126);
            for (const s of [-1, 1]) {
                const tip: WonderPoint = [(x * 0.75 + y * 0.212 * s), y * 0.75 - x * 0.212 * s, height * (0.985 + sin(a + s) * 0.16)];
                m.beam(tint, fork, tip, radius * 0.093);
                m.dome(0xf8bc8c, ...tip, radius * 0.1, radius * 0.13);
            }
        }
    }

    function bench(m: Fabric, w: number, d: number, side: number, stone: number, paint: number) {
        const n = Math.ceil(d / 8);
        for (let j = 0; j < n; j++) {
            const y = d * ((j + 0.5) / n - 0.5), x = w * side * (0.17 - 0.25 * cos(PI * y / d));
            const a = min(w * 0.32, d / n * 0.396);
            for (let i = 0; i < 3; i++) {
                const u = x + side * w * (i - 1) * 0.212;
                m.box(i % 2 ? paint : stone, u, y, -1, w * 0.207, d / n * 0.85, 2 + 0.65 * i);
            }
            const h = 6.7 + 1.36 * cos(4 * y / d);
            const heel: WonderPoint = [x + side * w * 0.25, y, 2.27];
            const crown: WonderPoint = [x, y, h];
            m.beam(bronze, heel, crown, 0.29);
            for (const edge of [-1, 1]) {
                const points: WonderPoint[] = [
                    [x - side * a * 0.97, y, h + 1.15], [x + side * a * 0.86, y, h - 0.62],
                    [x + side * a * 0.65, y + a * edge, h - 1.19], [x - side * a * 1.05, y + a * edge, h + 0.56]
                ];
                if (side * edge < 0) points.reverse();
                m.shell((j + side) % 3 === 0 ? paint : stone, points.map(([u,v,z]) => [u,v,z - 0.29]), points);
            }
            m.beam(brass, [x - side * a * 0.97, y, h + 1.15], [x + side * a * 0.86, y, h - 0.62], 0.17);
        }
    }

    function deepCourt(r: CityGroundRenderer, block: Lot, target: WonderMesh | CanvasRenderingContext2D) {
        const sk = r.sk!, f = block.courtFrame as Frame, kind = block.wonderQuarter!;
        const deep: DistrictInput | undefined = r.wonderInput?.deep;
        const cave = sk.deep?.cave, sealed = sk.deep?.sealed;
        const seed = sk.params.seed ^ Math.imul(Math.round(f.x * 8), 1597) ^ Math.imul(Math.round(f.y * 8), 3571);
        const rand = scope.NoiseCore.mulberry32(seed);
        const stone = cave ? (rand() > 0.5 ? 0xdbbd90 : 0xb69276) : sealed ? 0xe6dab3 : 0xefdbb8;
        const roof = cave ? (rand() > 0.5 ? 0xb76b44 : 0x49605c)
            : sealed ? (rand() > 0.5 ? 0xb4563c : 0x79947c) : (rand() > 0.5 ? 0xca6c58 : 0x8a783c);
        const hot = (deep?.heat ?? 0) > 65, ore = (deep?.ore ?? 0) > 65;
        const source = deep?.source ?? '';
        const crop: Crop = cave ? 'fungus' : /贝|蚌/.test(source) ? 'shell'
            : source.includes('鱼') ? 'fish' : /海带|藻/.test(source) ? 'kelp' : 'catch';
        const m = target instanceof CityWonders.Mesh ? target : planInk(target);
        const parts = block.civicAssembly!.parts;
        for (const part of [...parts, ...workBays(f, parts)]) {
            const { id, u, v, width: w, depth: d } = part;
            if (target instanceof CityWonders.Mesh) target.aim(f, { x: u, y: v, angle: 0 }, 0, 0, 0);
            else {
                target.save();
                target.translate(u, v);
            }
            const phase = 6 * rand();
            if (id === 'workBay') {
                const patina = cave ? 0x49605c : sealed ? 0x79947c : 0xa06b4a;
                const tile = phase > 3 ? roof : patina;
                if (kind === 'deep-pump') compressor(m, w, d, tile, stone, phase);
                else if (kind === 'deep-reef') bench(m, w, d, Math.sign(u), stone, roof);
                else gallery(m, kind, w, d, Math.sign(u), stone, tile, phase);
            } else if (id === 'tree' || id === 'cypress') {
                const a = w * 0.243;
                if (cave || sealed) m.ring(iron, 0, 0, -1.42, w * 0.48, 1.85, w * 0.42, 7, d * 0.34);
                if (!cave && !sealed) branches(m, phase, w * 0.51, 2.51 + 1.24 * cos(phase), phase > 3 ? 0xce7151 : 0xc19849);
                else if (phase < 1.5) {
                    m.ring(stone, 0, 0, 0.43, a, 0.86, a * 0.89, 8);
                    m.ring(roof, 0, 0, 1.29, a * 1.08, 0.36, a * 0.8, 8);
                } else for (const side of [-1, 0, 1]) {
                    const x = w * side * 0.261, y = a * sin(side + phase);
                    const h = (side ? 1.51 : 3.4) + 0.66 * cos(phase + 3 * side);
                    m.beam(cave ? 0xbb906e : 0x91654e, [x * 0.37, 0, 0.25], [x, y, h], 0.22);
                    m.dome(cave ? 0xb86651 : sealed ? 0x758d54 : 0xca7255, x, y, h, a * (side ? 0.72 : 0.99), cave ? 0.5 : 1.3);
                }
            } else if (id === 'well') {
                if (kind === 'deep-beds') nursery(m, 0, 0, w * 0.95, d * 0.93, crop, phase);
                else {
                    m.ring(stone, 0, 0, -0.8, 3.72, 1.9, 3.57, 12, 2.68);
                    m.ring(hot ? 0x82b4a1 : 0x487679, 0, 0, 1.1, 3.05, 0.15, 3.05, 12, 2.04);
                    m.box(roof, 0, -2.41, -0.3, 2.44, 0.72, 2.69);
                    m.beam(brass, [0, -2.45, 2.2], [0, -1.12, 2.2], 0.2);
                    m.beam(0xa2d6c5, [0, -1.12, 2.2], [0, -0.8, 1.22], 0.13);
                }
            } else if (id === 'portico') {
                for (const s of [-1, 1]) {
                    m.box(bronze, s * 0.81, 0, 0.14, 0.19, d * 0.96, 0.18);
                    for (const y of [-6.6, 0, 6.6]) pier(m, s * 1.93, y, 0.37, 5.4, stone);
                }
                for (const y of [-6.6, 0, 6.6]) m.box(oak, 0, y, 5.4, 4.7, 0.58, 0.53);
                m.box(roof, 0, -3.32, 5.93, 4.83, 8.75, 0.87, 0, 0.65, 8.23);
                m.box(iron, 0, 3.29, 0.3, 2.14, 3.33, 1.66, 0, 2.48, 3.53);
                m.box(ore ? bronze : stone, 0, 3.29, 1.96, 2.04, 3.14, 0.66, 0, 1.26, 2.41);
            } else if (u !== 0) {
                const z = id === 'windTower' ? 8.75 : 4.72;
                if (kind === 'deep-reef') {
                    m.ring(0xc8a87e, 0, 0, -0.8, w * 0.483, 2.26, w * 0.359, 8);
                    branches(m, phase, w * 0.506, z, roof);
                } else if (kind === 'deep-vault') {
                    m.box(stone, 0, 0, -0.84, w * 0.95, d * 0.95, z, 0, w * 0.71, d * 0.74);
                    for (let j = 0; j < 3; j++) {
                        m.box(recess, 0, 0, z - 0.84 + j * 0.91, w * 0.65, d * 0.65, 0.66);
                        m.box(roof, 0, 0, z - 0.18 + j * 0.91, w * 0.79, d * 0.79, 0.25);
                    }
                } else {
                    m.ring(stone, 0, 0, -0.9, w * 0.463, z + 0.9, w * 0.42, 10);
                    m.ring(iron, 0, 0, z - 1.6, w * 0.448, 1.05, w * 0.448, 10);
                    m.ring(bronze, 0, 0, 0.71, w * 0.467, 0.48);
                    m.dome(roof, 0, 0, z - 0.49, w * 0.457, 1.86);
                    m.ring(brass, 0, 0, z + 1.13, w * 0.17, 0.47);
                }
            } else if (kind === 'deep-vault') vault(m, w, d, stone, roof, ore, d < 10 ? 2 : 3 + (phase > 3 ? 1 : 0));
            else if (kind === 'deep-reef') reef(m, w, d, stone, roof, (w < 10 ? 5 : 8) + Math.floor(phase * 0.5));
            else if (kind === 'deep-cistern') cistern(m, w, d, stone, roof, hot);
            else if (kind === 'deep-beds') workshop(m, w, d, roof, crop, 3 + Math.floor(phase * 0.5));
            else pressure(m, w, d, stone, roof, kind === 'deep-seal', hot);
            if (!(target instanceof CityWonders.Mesh)) target.restore();
        }
    }

    function build(
        r: CityGroundRenderer,
        mesh: CityHeightGrid,
        sky: CityExtent | null,
        heightAt: (x: number, y: number) => number
    ) {
        const sk = r.sk!,
            city = r.wonderInput;
        const m = new CityWonders.Mesh(),
            form = sk.params.wonderCityForm;
        const reserved = new Map<number, number>();
        if (sky) floating(m, sky, sk);
        if (form === 'city-under') cavern(m, extent(sk), sk);
        if (form === 'city-cliff') ledges(m, sk, mesh);
        if (form === 'city-temples') temples(m, sk, reserved);
        if (form === 'city-reef') seaWall(m, sk);
        if ((sk.params as { wardColor?: string }).wardColor) ward(m, sk);
        const galleries: TerraceLink[] = [];
        for (const block of sk.blocks) {
            if (block.terrace) {
                CityTerraces.build(m, block.terrace, heightAt);
                galleries.push(...block.terrace.links);
                continue;
            }
            const f = block.courtFrame as Frame | undefined;
            const kind = block.wonderQuarter;
            if (!f || !kind) continue;
            aim(m, f.x, f.y, f.angle);
            if (kind === 'ice-hearth' && city?.refuge?.kind === 'geothermal') pool(m, 0, 9, 4.18, true);
            if (!kind.startsWith('deep-') || !block.civicAssembly) continue;
            const first = m.data.length;
            deepCourt(r, block, m);
            // Keep each floor level at its own anchor. Extend only the buried ends
            // of downhill supports, allowing for the terrain slider's 2× maximum.
            const vertices = m.data;
            for (let i = first; i < vertices.length; i += 8) {
                if (vertices[i + 2] >= 0) continue;
                const floor = heightAt(vertices[i + 6], vertices[i + 7]);
                const ground = heightAt(vertices[i], vertices[i + 1]);
                vertices[i + 2] = min(vertices[i + 2], 2 * (ground - floor) - 0.2);
            }
        }
        // A bridge may end on a neighbouring block. Build shared landings once.
        if (galleries.length && sk.deep) CityWalkways.build(m, galleries, sk.deep.cave, heightAt);
        return { district: m, reserved };
    }
    return { build, extent, excavate, deepCourt };
})(globalThis as typeof globalThis & NoiseCoreScope);
