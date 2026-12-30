// The survey, section widths and structure design are shared with the plan view.
// Mesh coordinates are metres. Each rigid body keeps a single DEM anchor, while
// long paths follow the terrain independently at every sampled cross section.
interface CityRailStation extends WonderFrame {
    lot: number;
    through: boolean;
    access: [number, number, number, number];
    tracks: [number, number][][];
    bridges: [number, number, number, number][];
}
const CityWorks = (function (scope: typeof globalThis) {
    'use strict';
    const { min, max, sin, cos, PI } = Math;
    type Site = NonNullable<NonNullable<CityGroundRenderer['wonderInput']>['workSite']>;
    type Shelf = { pts: number[]; bounds: number[]; holes: number[][]; level: number; tone: number };
    type District = {
        origin: number[];
        angle: number;
        shafts: number[][];
        extent: number[];
        fields: Shelf[];
        channels: { pts: number[]; width: number; openEnd?: boolean }[];
        tracks?: number[][];
        spans?: number[][];
        polder?: boolean;
        terrace?: boolean;
        interval: number;
        furrows: Float32Array;
        bunds: Float32Array;
        yards: { cx: number; cy: number; w: number; d: number; angle: number; service: string; door: string }[];
    };
    type Layout = NonNullable<CityGroundRenderer['sk']> & {
        shoreLines?: ArrayLike<unknown>;
        siteGeo?: {
            fieldDistrict?: District;
            causeway?: { heading: number; ends: [number, number] };
            lock?: { x: number; y: number; angle: number; width: number; lockHalf: number };
            ridgePts?: Float32Array;
            corridorPts?: Float32Array;
            passPos?: number[];
            coast?: { x: number; y: number; heading: number; seaSide: number };
            landward?: { x: number; y: number; heading: number; paths: number[][] };
        };
    };
    type Design = { form: number; pitch: number; seed: number };
    type Dam = {
        damX: number;
        damY: number;
        rot: number;
        riverW: number;
        span: number;
        thick: number;
        isBreach: boolean;
        hw: number;
        arch: number;
        sluices: number;
    };
    type Path = ArrayLike<number>;
    type Table = { acc: number[]; total: number };
    type Sample = { x: number; y: number; ang: number };
    type Grounds = {
        workDesign(sk: Layout, ws: Site): Design;
        workStructures(sk: Layout, ws: Site): WonderOp[];
        breakwaterSite(
            sk: Layout,
            x: number,
            y: number,
            angle: number,
            design: Design
        ): { arms: { x: number; y: number; tipX: number; tipY: number }[] };
        sampleSiteGeo(
            sg: Layout['siteGeo'],
            x: number,
            y: number
        ): { elev: number; land: number; slope: number; creekDist: number } | null;
        fieldHall(ws: Site, district: { terrace?: boolean }, design: Design): string;
        farmsteadHouses(form: number, house: (x: number, y: number, w: number, d: number, angle: number) => void): void;
        damSite(sk: Layout, ws: Site, x: number, y: number, design: Design): Dam | undefined;
        tunnelSite(
            sk: Layout,
            ws: Site,
            x: number,
            y: number,
            half: number
        ): { tx: number; ty: number; tang: number; halfTunnel: number; portalW: number };
        bridgeSite(
            sk: Layout,
            ws: Site,
            x: number,
            y: number
        ): { bx: number; by: number; bang: number; span: number; deck: number };
        polylineLengthTable(path: Path): Table;
        samplePolylineAt(path: Path, table: Table, dist: number): Sample;
        nearestPointOnPolyline(path: Path, x: number, y: number): Sample & { distAlong: number };
        bankPath(sk: Layout, x: number, y: number, angle: number): number[] | null;
    };
    const G = scope as typeof globalThis & {
        TownWorkGrounds: Grounds;
        TownCivicPrefabs: { recipe(id: string, x: number, y: number): [string, ...unknown[]][] };
    };
    const ashlar = 0xb9a68a,
        coping = 0xe0cba1,
        foot = 0x897963,
        timber = 0x76432e,
        tile = 0x625248;
    const sides = [-1, 1];
    function quad(m: WonderMesh, c: number, a: WonderPoint, b: WonderPoint, d: WonderPoint, e: WonderPoint) {
        m.tri(c, a, b, d);
        m.tri(c, a, d, e);
    }
    function dam(m: WonderMesh, site: Dam, state?: string) {
        const { damX: x, damY: y, rot: angle, riverW, hw, arch, thick, sluices, isBreach } = site;
        if (!(hw > 0)) return;
        m.aim({ x, y, angle }, undefined, 0, 0, 0);
        const h = min(43, thick * 1.13, hw * 0.62);
        const bend = (u: number) => arch * (1 - (u / hw) ** 2);
        const crest = (u: number) => -0.86 * bend(u) - 2;
        const toe = (u: number) => thick * 0.5 - 0.72 * bend(u);
        const bank = min(0.52 * hw, 0.5 * riverW);
        const chipped = state === 'decay';
        // A curved, tapered gravity section, with a walkway and two parapets.
        // Each half of a failed dam ends at the actual washed-out channel.
        for (const side of sides) {
            const gap = isBreach ? hw * (side < 0 ? 0.24 : 0.22) : 0;
            const n = max(10, Math.ceil((hw - gap) / 8));
            const section = (i: number): WonderPoint[] => {
                const u = side * (gap + ((hw - gap) * i) / n);
                const z = h * (isBreach && i < 3 ? [0.27, 0.68, 0.83][i] : 1);
                const lip = crest(u),
                    depth = thick * 0.18;
                const broken = isBreach && i < 3;
                const rail = broken || (chipped && (i + side) % 5 === 0) ? 0.27 : 1.6;
                return [
                    [u, -thick * 0.5 - bend(u), -10],
                    [u, lip - depth, z],
                    [u, lip - depth, z + rail],
                    [u, lip - depth + 1, z + rail],
                    [u, lip - depth + 1, z],
                    [u, lip + depth - 1, z],
                    [u, lip + depth - 1, z + rail],
                    [u, lip + depth, z + rail],
                    [u, lip + depth, z],
                    [u, toe(u), -1]
                ];
            };
            let prev = section(0);
            for (let i = 1; i <= n; i++) {
                const cur = section(i);
                for (let j = 1; j < cur.length; j++) {
                    const paint = j === 1 || j === 9 ? ashlar : j === 5 ? 0xb09b7b : coping;
                    quad(m, paint, prev[j - 1], cur[j - 1], cur[j], prev[j]);
                }
                if (i === 1 && isBreach) quad(m, foot, prev[0], prev[1], prev[8], prev[9]);
                prev = cur;
            }
            const abut = side * (hw + 5);
            m.box(foot, abut, 0, -13, 24, thick * 1.35, h + 12, 0, 20, thick);
            m.box(coping, abut, 0, h - 1, 21, thick + 1, 1.27);
            if (!isBreach) {
                m.box(ashlar, abut, -1, h + 0.27, 12, 13, 6.4);
                m.box(tile, abut, -1, h + 6.67, 15, 16, 3.4, 0, 2, 10);
                for (const k of [-1, 0, 1]) m.box(0x4a4038, abut + 3 * k, -7.6, h + 2.2, 1.4, 0.34, 3);
            }
            const start = toe(bank + 2.5) - 3,
                end = thick * 0.35 + (isBreach ? 24 : 48);
            const length = end - start;
            m.box(
                ashlar,
                side * (bank + 4),
                (start + end) * 0.5,
                -4,
                5.2,
                length,
                10,
                -side * Math.atan2(3, length),
                3.8,
                length
            );
            const joints = max(2, Math.round(hw / 17));
            for (let i = 1; i < joints; i++) {
                const u = (side * hw * i) / joints;
                if (isBreach && Math.abs(u) < gap + 22) continue;
                m.beam(0x9f8b70, [u, -thick * 0.5 - bend(u), -10], [u, crest(u) - thick * 0.18, h - 0.5], 0.74);
            }
            if (isBreach) {
                for (let i = 0; i < 20; i++) {
                    const u = side * (gap + sin(i * 23) * min(7, gap * 0.46)),
                        v = crest(u) + i * 2.4 - 7;
                    const r = 2.3 + cos(i * 8.65) * 1.2;
                    m.box(i % 2 ? foot : ashlar, u, v, -2, r * 2.3, r * 1.8, 1.9 + r, i, r * 1.35, r);
                }
            }
            const ribs = Math.floor((hw - bank - 13) / 20);
            for (let i = 0; i < ribs; i++) {
                const u = side * (bank + 12 + i * 20);
                m.box(foot, u, toe(u) - 3, -4, 5.7, 19, h + 2, 0, 4, 4.7);
            }
        }
        if (isBreach || !(sluices > 0)) return;
        // Sluices rest on the crest. Spillways widen as the water descends.
        const step = min(26, (bank * 1.45) / sluices),
            w = min(11, step * 0.75);
        for (let i = 0; i < sluices; i++) {
            const u = step * (i - (sluices - 1) * 0.5),
                v = crest(u);
            m.box(timber, u, v, h, w, 8, 6.1);
            m.box(0x443b35, u, v + 4.08, h + 1.1, w * 0.69, 0.25, 3.5);
            if (!chipped || i !== 0) m.box(tile, u, v, h + 6.1, w * 1.18, 10, 3, 0, w * 0.81, 0.5);
            const lip = v + thick * 0.18 + 0.35;
            quad(
                m,
                0x81c6cf,
                [u - w * 0.4, lip, h - 1],
                [u + w * 0.4, lip, h - 1],
                [u + w * 0.56, toe(u) + 4, 0.7],
                [u - w * 0.56, toe(u) + 4, 0.7]
            );
            for (const side of sides) {
                m.beam(coping, [u + side * w * 0.47, lip, h], [u + side * w * 0.64, toe(u) + 4, 1], 0.62);
                m.beam(0xc9edec, [u + side * w * 0.38, lip, h - 1], [u + side * w * 0.55, toe(u) + 4, 0.9], 0.36);
            }
        }
    }
    function portal(m: WonderMesh, frame: WonderFrame, width: number, broken: boolean) {
        m.aim(frame, undefined, 0, 0, 0);
        const r = width * 0.35,
            spring = r * 0.75;
        const p = (a: number, outer: boolean, x: number): WonderPoint => [
            x,
            (outer ? r + 3 : r) * cos(a),
            spring + (outer ? r + 3 : r) * sin(a)
        ];
        for (let i = 0; i < 13; i++) {
            const a = (i * PI) / 13,
                b = ((i + 1) * PI) / 13;
            quad(m, i % 2 ? coping : ashlar, p(a, false, 6), p(b, false, 6), p(b, true, 6), p(a, true, 6));
            quad(m, ashlar, p(a, true, -10), p(b, true, -10), p(b, true, 6), p(a, true, 6));
            quad(m, foot, p(a, false, -2), p(b, false, -2), p(b, false, 6), p(a, false, 6));
        }
        for (const side of sides) {
            m.box(ashlar, -2, side * (r + 1.5), -9, 16, 3, spring + 9);
            m.aim(frame, undefined, 16, side * (r + 4), 0);
            m.box(foot, 16, side * (r + 4), -9, 22, 3.8, spring + 9, side * 0.23, 20, 2.4);
            m.box(coping, 16, side * (r + 4), spring, 20.4, 2.8, 0.55, side * 0.23);
            m.aim(frame, undefined, 0, 0, 0);
        }
        const ramp = (x: number) => ({
            x: frame.x + x * cos(frame.angle),
            y: frame.y + x * sin(frame.angle),
            angle: frame.angle
        });
        for (let i = 0; i < 6; i++)
            ribbon(
                m,
                ramp(i * 4),
                ramp(i * 4 + 4),
                [
                    [-r, -4],
                    [-r, 0.63],
                    [r, 0.63],
                    [r, -4]
                ],
                [foot, i % 2 ? 0xa4957d : 0xa99b84, foot]
            );
        m.aim(frame, undefined, 0, 0, 0);
        if (broken)
            for (let i = 0; i < 17; i++)
                m.ring(foot, 5 + sin(i) * 4, cos(3 * i) * r, -1, 2.3, 3.6 + sin(7 * i) * 1.4, 1, 5);
    }
    function lock(m: WonderMesh, x: number, w: number, half: number, count: number, broken: boolean) {
        if (!(count > 0) || !(half > 0) || !(w > 0)) return;
        for (const side of sides) {
            const bank = x + side * (w / 2 + 3);
            m.box(ashlar, bank, 0, -5, 6, 2 * half + 14, 10);
            m.box(coping, bank, 0, 5, 6.4, 2 * half + 15, 0.65);
            for (let i = 0; i <= count; i++) {
                const v = -half + (2 * half * i) / count;
                m.box(foot, bank, v + 5, 5.65, 5, 5, 3);
                if (broken && i === 1 && side > 0) continue;
                const a = Math.atan2(11, w / 2);
                m.box(timber, x + side * w * 0.25, v - 0.5, -3, Math.hypot(11, w / 2), 1.5, 8.2, side * a);
            }
        }
    }
    // Shared cross sections keep the top and both flanks stitched on slopes.
    function pathMesh(
        m: WonderMesh,
        frame: WonderFrame,
        pts: Path,
        width: number,
        h: number,
        color: number,
        gap?: number
    ) {
        const terrainVertex = (i: number, side: number, top: boolean) => {
            const x = pts[i],
                y = pts[i + 1];
            const a = max(i - 2, 0),
                b = min(i + 2, pts.length - 2);
            const angle = Math.atan2(pts[b + 1] - pts[a + 1], pts[b] - pts[a]);
            const offset = side * width * (top ? 0.4 : 0.5);
            m.aim(frame, undefined, x, y, 0);
            m.point(top ? color : foot, [x - sin(angle) * offset, y + cos(angle) * offset, top ? h : -4]);
        };
        let length = 0;
        for (let i = 2; i < pts.length; i += 2) {
            const step = Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
            const inside = gap !== undefined && length < gap + 7 && length + step > gap - 7;
            length += step;
            if (!step || inside) continue;
            for (const side of sides) {
                terrainVertex(i - 2, side, false);
                terrainVertex(i, side, false);
                terrainVertex(i, side, true);
                terrainVertex(i - 2, side, false);
                terrainVertex(i, side, true);
                terrainVertex(i - 2, side, true);
            }
            terrainVertex(i - 2, -1, true);
            terrainVertex(i, -1, true);
            terrainVertex(i, 1, true);
            terrainVertex(i - 2, -1, true);
            terrainVertex(i, 1, true);
            terrainVertex(i - 2, 1, true);
        }
    }
    function watchtower(m: WonderMesh, sp: Sample, r: number, broken: boolean) {
        m.aim({ x: sp.x, y: sp.y, angle: sp.ang }, undefined, 0, 0, 0);
        const h = r * (broken ? 0.8 : 1.72);
        m.box(ashlar, 0, 0, -8, 2 * r, 2 * r, h + 8, 0, 1.65 * r, 1.65 * r);
        m.box(coping, 0, 0, h, 1.77 * r, 1.77 * r, 1.2);
        for (const side of sides)
            for (let i = -2; i <= 2; i++) {
                if (broken && i * side > 0) continue;
                m.box(ashlar, r * 0.8 * side, r * 0.36 * i, h + 1.2, r * 0.14, r * 0.16, 1.65);
                if (Math.abs(i) < 2) m.box(ashlar, r * 0.36 * i, r * 0.8 * side, h + 1.2, r * 0.16, r * 0.14, 1.65);
            }
        if (!broken) {
            m.box(timber, 0, 0, h + 1.2, 1.16 * r, 1.04 * r, 5.5);
            m.box(tile, 0, 0, h + 6.7, 1.5 * r, 1.33 * r, 4, 0, r, 0.43);
        }
    }
    // Use the same gauge, bend normals and sleeper pitch as drawStationTracks.
    // Long approaches can run for kilometres. Sample the DEM along each rail
    // instead of resting a whole segment on the elevation of its midpoint.
    function track(m: WonderMesh, points: CityRailStation['tracks'][number], lift: number) {
        const bearing = (i: number) => {
            const a = points[max(0, i - 1)],
                b = points[min(points.length - 1, i + 1)];
            return Math.atan2(b[1] - a[1], b[0] - a[0]);
        };
        let tie = 0.26;
        for (let i = 1; i < points.length; i++) {
            const [x, y] = points[i - 1],
                [u, v] = points[i];
            const dx = u - x,
                dy = v - y,
                length = Math.hypot(dx, dy);
            if (!length) continue;
            const angle = Math.atan2(dy, dx),
                n = Math.ceil(length / 7);
            let a = { x, y, angle: bearing(i - 1) };
            for (let k = 1; k <= n; k++) {
                const b = { x: x + (dx * k) / n, y: y + (dy * k) / n, angle: k === n ? bearing(i) : angle };
                const vertex = (f: WonderFrame, offset: number, z: number, color: number) => {
                    m.aim(f, undefined, 0, 0, lift);
                    m.point(color, [0, offset, z]);
                };
                const strip = (left: number, bottom: number, right: number, top: number, paint: number) => {
                    vertex(a, left, bottom, paint);
                    vertex(b, left, bottom, paint);
                    vertex(b, right, top, paint);
                    vertex(a, left, bottom, paint);
                    vertex(b, right, top, paint);
                    vertex(a, right, top, paint);
                };
                strip(-2.3, -0.65, -1.88, 0.29, foot);
                strip(-1.88, 0.29, 1.88, 0.29, 0xa2957d);
                strip(1.88, 0.29, 2.3, -0.65, foot);
                for (const side of sides) {
                    const offset = side * 0.87;
                    strip(offset - 0.16, 0.41, offset - 0.12, 0.71, 0x303739);
                    strip(offset - 0.12, 0.71, offset + 0.12, 0.71, 0xb7c0bc);
                    strip(offset + 0.12, 0.71, offset + 0.16, 0.41, 0x303739);
                }
                a = b;
            }
            for (; tie < length; tie += 1.59) {
                m.aim({ x: x + (dx * tie) / length, y: y + (dy * tie) / length, angle }, undefined, 0, 0, lift);
                m.box(0x564938, 0, 0, 0.19, 0.52, 3.45, 0.26);
            }
            tie -= length;
        }
    }
    function railway(sk: Layout, station: CityRailStation) {
        const { courtFrame: frame, civicAssembly } = sk.blocks[station.lot] as CityBuildingLayout['blocks'][number] & {
            courtFrame: WonderFrame & { w: number; d: number };
            civicAssembly: { culture: string; mat: string; ops: Pick<WonderOp, 'type' | 'args'>[] };
        };
        // The civic plan starts with the yard paving, then three platforms,
        // the access road and the actual station/warehouse modules.
        const [, ...parts] = civicAssembly.ops;
        const platforms = parts.filter((op) => op.type === 'terrace' && Number(op.args[3]) < 4);
        const ops = parts.filter((op) => op.type !== 'road' && !platforms.includes(op));
        const m = CityWonders.build(
            {
                frame,
                plot: { ...frame, bw: frame.w * 2, bd: frame.d * 2 },
                proto: 'work-railway',
                culture: civicAssembly.culture,
                material: civicAssembly.mat,
                seed: station.lot + 1,
                state: 'whole',
                ops: ops.map((op, id) => ({ ...op, id, zone: 'core' }))
            },
            sk.params.tradition
        );
        for (const { args } of platforms) {
            const [x, y, w, d] = args.slice(0, 4).map(Number);
            const u = x + w / 2,
                v = y + d / 2;
            m.aim(frame, undefined, u, v, 0);
            m.box(foot, u, v, -1.4, w, d, 2.45);
            m.box(ashlar, u, v, 1.05, w + 0.14, d + 0.14, 0.24);
            for (const side of sides) m.box(coping, u, v + side * (d / 2 - 0.14), 1.29, w, 0.31, 0.06);
        }
        // Keep the overlapping ballast and rails at the switches off the same plane.
        station.tracks.forEach((path, i) => track(m, path, i * 0.016));
        for (const [x, y, u, v] of station.bridges) {
            const span = Math.hypot(u - x, v - y);
            m.aim({ x, y, angle: Math.atan2(v - y, u - x) }, undefined, span / 2, 0, 0);
            m.box(foot, span / 2, 0, -1.1, span, 7.9, 1.25);
            for (const side of sides) {
                m.box(ashlar, span / 2, side * 3.7, 0.15, span, 0.54, 0.91);
                m.box(foot, (span * (1 + side)) / 2, 0, -5, 1.6, 8.2, 4.98);
            }
        }
        if (!station.through) {
            m.aim(station, undefined, -76.3, 0, 0);
            m.box(timber, -76.3, 0, -0.6, 1.4, 4.4, 2.2);
            m.box(coping, -76.3, 0, 1.6, 0.8, 2, 0.12);
        }
        return m;
    }
    // The survey supplies smoothed contour rings, including holes around
    // roads and courtyards. The cap follows the upper contour of each band.
    const ledge = (d: District, f: Shelf) => (f.level + 0.69) * d.interval;
    function yardPad(survey: Layout['siteGeo'], x: number, y: number) {
        const origin = survey?.fieldDistrict?.origin;
        if (!origin) return;
        const { sampleSiteGeo } = G.TownWorkGrounds;
        const datum = sampleSiteGeo(survey, origin[0], origin[1])?.elev;
        const point = sampleSiteGeo(survey, x, y)?.elev;
        if (point === undefined || datum === undefined) return;
        return datum + min(6.2, max(-2.4, (point - datum) * 0.4));
    }
    function grade(r: CityGroundRenderer, grid: CityHeightGrid) {
        const survey = (r.sk as Layout | null)?.siteGeo,
            d = survey?.fieldDistrict;
        if (!d?.terrace) return;
        const { heights, half, rim } = grid,
            n = Math.sqrt(heights.length);
        const k = (n - 1 - rim * 2) / (2 * half);
        // Short, flat pads keep courtyard corners and the headpond out of the
        // hillside. Read the surveyed datum, never a previously graded vertex.
        const [cx, cy] = d.origin;
        for (const p of [...d.yards, { cx, cy, w: 46, d: 40, angle: d.angle }]) {
            const z = yardPad(survey, p.cx, p.cy);
            if (z === undefined) continue;
            const c = cos(p.angle),
                s = sin(p.angle),
                radius = Math.hypot(p.w, p.d) / 2 + 2 / k;
            const axis = (x: number) => rim + Math.floor((x + half) * k);
            for (let j = max(rim, axis(p.cy - radius)); j <= min(n - rim - 1, axis(p.cy + radius)); j++)
                for (let i = max(rim, axis(p.cx - radius)); i <= min(n - rim - 1, axis(p.cx + radius)); i++) {
                    const u = (i - rim) / k - half - p.cx,
                        v = (j - rim) / k - half - p.cy;
                    if (Math.abs(c * u + s * v) <= p.w / 2 + 1 / k && Math.abs(c * v - s * u) <= p.d / 2 + 1 / k)
                        heights[j * n + i] = z - 0.17;
                }
        }
        // Trim only supporting DEM cells where raw ridges would poke through.
        // Both the initial grid and the incoming regional grid use this datum.
        for (const f of d.fields) {
            const z = ledge(d, f) - 0.28;
            for (const ring of [f.pts, ...f.holes])
                for (let i = 0, a = ring.length - 2; i < ring.length; a = i, i += 2) {
                    const dx = ring[i] - ring[a],
                        dy = ring[i + 1] - ring[a + 1];
                    const count = max(1, Math.ceil(Math.hypot(dx, dy) * k * 2));
                    for (let b = 0; b < count; b++) {
                        const x = ring[a] + (dx * b) / count,
                            y = ring[a + 1] + (dy * b) / count;
                        const ix = max(rim, min(n - rim - 2, rim + Math.floor((x + half) * k)));
                        const iy = max(rim, min(n - rim - 2, rim + Math.floor((y + half) * k)));
                        const j = ix + n * iy;
                        for (const at of [j, j + 1, j + n, j + n + 1]) heights[at] = min(heights[at], z);
                    }
                }
        }
    }
    function section(r: CityGroundRenderer) {
        const sk = r.sk as Layout | null,
            ws = r.wonderInput?.workSite;
        if (!sk || !ws) return;
        if (ws.proto === 'work-tunnel') {
            const { tx, ty, tang, halfTunnel, portalW } = G.TownWorkGrounds.tunnelSite(
                sk,
                ws,
                sk.sitePlan?.cx ?? 0,
                sk.sitePlan?.cy ?? 0,
                sk.half
            );
            const start = halfTunnel - min(halfTunnel * 1.5, 118),
                end = halfTunnel + 2;
            return {
                x: tx + start * cos(tang),
                y: ty + start * sin(tang),
                u: tx + end * cos(tang),
                v: ty + end * sin(tang),
                width: portalW * 0.35
            };
        }
        const shafts = sk.siteGeo?.fieldDistrict?.shafts;
        if (shafts && shafts.length > 1) {
            const [x, y] = shafts[0],
                [u, v] = shafts[shafts.length - 1];
            return { x, y, u, v, width: 3.2 };
        }
        return undefined;
    }
    // Sweep at each boundary vertex. Pairing active edges by parity keeps
    // concave ends and any interior holes open without rasterising the cap.
    function fillShelf(m: WonderMesh, rings: number[][], paint: number) {
        type Edge = { y: number; end: number; x: number; dx: number };
        const edges: Edge[] = [];
        for (const p of rings)
            for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
                const [a, b] = p[i + 1] < p[j + 1] ? [i, j] : [j, i];
                const y = p[a + 1],
                    end = p[b + 1];
                if (end > y) edges.push({ y, end, x: p[a], dx: (p[b] - p[a]) / (end - y) });
            }
        edges.sort((a, b) => a.y - b.y);
        let live: Edge[] = [],
            k = 0;
        const x = (e: Edge, y: number) => e.x + (y - e.y) * e.dx;
        for (let y = edges[0]?.y; Number.isFinite(y);) {
            live = live.filter((e) => e.end > y);
            while (k < edges.length && edges[k].y <= y) live.push(edges[k++]);
            let v = edges[k]?.y ?? Infinity;
            for (const e of live) v = min(v, e.end);
            live.sort((a, b) => x(a, (y + v) / 2) - x(b, (y + v) / 2));
            for (let i = 1; i < live.length; i += 2) {
                const a = live[i - 1],
                    b = live[i];
                quad(m, paint, [x(a, y), y, 0], [x(b, y), y, 0], [x(b, v), v, 0], [x(a, v), v, 0]);
            }
            y = v;
        }
    }
    const world = { x: 0, y: 0, angle: 0 };
    function contains(p: number[], x: number, y: number) {
        let inside = false;
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
            if (p[i + 1] > y !== p[j + 1] > y && x < p[i] + ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]))
                inside = !inside;
        }
        return inside;
    }
    function terraces(m: WonderMesh, d: District, survey: Layout['siteGeo'], old: boolean) {
        const soils = [0x849659, 0x91a460, 0xae9859, 0x809653, 0x9b9f5c, 0x679a98];
        const crops = [0x667d43, 0x81984c, 0xd0b159, 0x708f48, 0xacb368, 0xa9c8ae];
        m.aim(world, undefined, 0, 0, 0);
        for (const f of d.fields) {
            const z = ledge(d, f),
                rings = [f.pts, ...f.holes];
            m.level(z);
            fillShelf(m, rings, old ? 0x9e915d : soils[f.tone]);
            for (const ring of rings) {
                // Outward face, stone coping, a grass bank and a lined inlet
                // along the uphill edge. Shared corner normals close every bend.
                const uphill = (i: number) =>
                    (G.TownWorkGrounds.sampleSiteGeo(survey, ring[i], ring[i + 1])?.elev ?? z) > z - d.interval * 0.16;
                const row = (i: number) => {
                    const a = (i + ring.length - 2) % ring.length,
                        b = (i + 2) % ring.length;
                    const x = ring[i],
                        y = ring[i + 1];
                    const theta = Math.atan2(ring[b + 1] - ring[a + 1], ring[b] - ring[a]);
                    const at = (d: number, h: number): WonderPoint => [x - d * sin(theta), y + d * cos(theta), h];
                    return [
                        at(-9, -max(34, d.interval * 4)),
                        uphill(i) ? at(-4.5, -2.25) : at(-2, -d.interval * 0.55),
                        at(0, 0.35),
                        at(1.15, 0.42),
                        at(1.48, 0.09),
                        at(2.82, 0.09),
                        at(3.12, 0.31),
                        at(3.66, 0.24),
                        at(3.91, -0.08)
                    ];
                };
                let last = row(ring.length - 2);
                for (let i = 0; i < ring.length; i += 2) {
                    const next = row(i);
                    const high = uphill(i);
                    const colors = [0xa68d6d, high ? 0x8e8854 : i % 10 === 0 ? 0xa7855d : 0xaf946e, 0xa99564, 0x806b42];
                    if (!old && high) colors.push(0x578a93, 0x9d8e61, 0x9c935f, 0x826e44);
                    else colors.push(0x798849);
                    for (let j = 0; j < colors.length; j++)
                        quad(m, colors[j], last[j], next[j], next[j + 1], last[j + 1]);
                    // A bank of earth merges the back of the wall into the
                    // ungraded slope. Sparse bushes break up exposed headlands.
                    const a = last[2],
                        b = next[2];
                    const ux = b[0] - a[0],
                        uy = b[1] - a[1],
                        len = Math.hypot(ux, uy);
                    if (len > 0.7) {
                        const x = (a[0] + b[0]) / 2,
                            y = (a[1] + b[1]) / 2;
                        const theta = Math.atan2(uy, ux);
                        m.aim({ x, y, angle: theta }, undefined, 0, 0, 0);
                        m.level(z);
                        const seed = i / 2 + f.level * 13;
                        if (seed % 31 === 0) {
                            for (let j = 0; j < 3; j++)
                                m.ring(
                                    j === 0 ? 0x94815e : 0xb29c70,
                                    j * 1.25 - 1,
                                    -0.65,
                                    -1,
                                    1.5 - j * 0.2,
                                    1.32 + j * 0.29,
                                    1 - j * 0.19,
                                    6
                                );
                            const size = 1.8 + 1.7 * sin(seed) ** 2;
                            m.ring(0x74512e, 0, 0, 0.18, 0.48, size, 0.32, 6);
                            m.ring(0x536b35, 0, 0, size * 0.61, size * 0.48, size * 0.88, size, 7);
                            m.ring(0x798b42, 0, 0, size * 1.49, size, size * 0.76, size * 0.44, 7);
                        }
                        if (!high && seed % 113 === 0) {
                            for (let j = 0; j < 15; j++) {
                                const t = j / 15;
                                m.box(
                                    j % 2 ? 0xb49b76 : 0xc5ac85,
                                    (t - 0.5) * 12,
                                    -1.18 - t * 2.4,
                                    -d.interval * 1.26,
                                    1.04,
                                    2.62,
                                    d.interval * (1.26 - t) + 0.41
                                );
                            }
                        }
                        m.aim(world, undefined, 0, 0, 0);
                        m.level(z);
                    }
                    last = next;
                }
            }
        }
        const groups = new Map<number, Shelf[]>();
        for (const f of d.fields) {
            const [l, t, r, b] = f.bounds;
            for (let y = Math.floor(t / 100); y <= b / 100; y++)
                for (let x = Math.floor(l / 100); x <= r / 100; x++) {
                    const key = x + y * 1000;
                    if (!groups.has(key)) groups.set(key, []);
                    groups.get(key)!.push(f);
                }
        }
        for (const lines of [d.bunds, d.furrows]) {
            const bund = lines === d.bunds;
            if (!bund && old) continue;
            for (let i = 0; i < lines.length; i += 4) {
                const ax = lines[i],
                    ay = lines[i + 1],
                    bx = lines[i + 2],
                    by = lines[i + 3];
                const x = (ax + bx) / 2,
                    y = (ay + by) / 2,
                    k = Math.floor(x / 100) + 1000 * Math.floor(y / 100);
                const f = groups.get(k)?.find((q) => contains(q.pts, x, y) && !q.holes.some((h) => contains(h, x, y)));
                if (!f) continue;
                const length = Math.hypot(bx - ax, by - ay);
                if (length < 0.2) continue;
                m.aim({ x, y, angle: Math.atan2(by - ay, bx - ax) }, undefined, 0, 0, 0);
                m.level(ledge(d, f));
                if (bund) {
                    const end = (side: number) => {
                        let t = 0;
                        while (
                            t < 0.49 &&
                            contains(f.pts, x + (bx - ax) * side * (t + 0.03), y + (by - ay) * side * (t + 0.03))
                        )
                            t += 0.03;
                        return t * length;
                    };
                    const a = end(-1),
                        b = end(1);
                    if (a + b > 1) {
                        m.box(0x977848, (b - a) / 2, 0, -0.2, a + b, 1.94, 0.68, 0, a + b, 1.22);
                        m.box(0xb09456, (b - a) / 2, 0, 0.48, a + b, 1.22, 0.15);
                    }
                } else {
                    const wet = f.tone === 5;
                    const l = length * 0.51,
                        h = wet ? 0.16 : 0.83,
                        w = wet ? 0.43 : 1.29;
                    const paint = crops[f.tone];
                    quad(m, paint, [-l, -w, 0], [l, -w, 0], [l, 0, h], [-l, 0, h]);
                    quad(m, paint, [-l, 0, h], [l, 0, h], [l, w, 0], [-l, w, 0]);
                    if (!wet && i % 8)
                        for (let j = 0; j < 3; j++) {
                            const u = (j - 1) * l * 0.61,
                                r = 0.7 + 0.31 * cos(i + j);
                            m.tri(paint, [u - 0.88, -r, 0.2], [u + 0.91, -r, 0.2], [u, -r * 0.53, 1.32 + j * 0.1]);
                            m.tri(0xadb764, [u, 0, 0.66], [u + 0.32, 0.83, 1.24], [u - 0.4, 0.63, 0.69]);
                        }
                }
            }
        }
    }

    function principal(r: CityGroundRenderer): WonderMesh {
        const sk = r.sk as Layout | null,
            ws = r.wonderInput?.workSite;
        if (sk?.station) return railway(sk, sk.station);
        const m = new CityWonders.Mesh();
        if (!ws || !sk) return m;
        const grounds = G.TownWorkGrounds;
        const { proto, now } = ws;
        const design = grounds.workDesign(sk, ws),
            culture = sk.params?.axes?.culture,
            tradition = sk.params?.tradition;
        const survey = sk.siteGeo;
        const cx = sk.sitePlan?.cx ?? 0,
            cy = sk.sitePlan?.cy ?? 0;
        const broken = now === 'ruin' || now === 'abandoned' || now === 'breach';
        // Span geometry (arch stones, cutwaters, ramps and guard houses) is shared
        // with the monumental bridges. The approach bearing comes from the survey.
        function pieces(frame: WonderFrame, w: number, d: number, ops: WonderOp[]) {
            const plan: WonderPlan = {
                frame,
                plot: { ...frame, bw: w, bd: d },
                seed: design.seed,
                proto,
                culture,
                material: 'stone',
                state: broken ? 'ruin' : now === 'decay' ? 'hurt' : 'whole',
                ops
            };
            return CityWonders.build(plan, tradition);
        }
        function bridge(frame: WonderFrame, w: number, d: number, towers: boolean, covered: boolean) {
            return pieces(frame, w, d, [
                { id: 1, zone: 'core', type: 'bridgeSpan', args: [0, 0, w, d, { towers, covered }] }
            ]);
        }
        const district = survey?.fieldDistrict;
        if (district) {
            const {
                origin: [u, v],
                angle,
                shafts,
                yards
            } = district;
            const hall = grounds.fieldHall(ws, district, design);
            const ops: WonderOp[] = G.TownCivicPrefabs.recipe(hall, 0, -12).map(([type, ...args], id) => ({
                id,
                type,
                args,
                zone: 'core',
                turn: { x: u, y: v, angle }
            }));
            if (district.tracks)
                for (const yard of yards) {
                    if (yard.service !== 'village-cluster') continue;
                    const { cx, cy, w, d, angle: a } = yard;
                    grounds.farmsteadHouses(Math.floor(w + d) % 3, (x, y, b, t, turn) => {
                        const width = w * b,
                            depth = d * t;
                        ops.push({
                            id: ops.length,
                            zone: 'yard',
                            type: 'hall',
                            args: [-width / 2, -depth / 2, width, depth, { h: 8 }],
                            turn: {
                                x: cx + w * x * cos(a) - d * y * sin(a),
                                y: cy + w * x * sin(a) + d * y * cos(a),
                                angle: a + turn
                            }
                        });
                    });
                }
            const site = pieces({ x: 0, y: 0, angle: 0 }, sk.half * 2, sk.half * 2, ops);
            site.aim({ x: u, y: v, angle }, undefined, 0, 0, 0);
            site.box(foot, 0, -12, -4, 21, 11, 4.16);
            site.box(ashlar, 0, -12, 0.16, 22, 12, 0.28);
            if (!shafts.length) {
                site.box(foot, 0, 0, -3, 40, 27, 3.1);
                site.box(broken ? 0x817d60 : 0x5592a1, 0, 0, 0.1, 38, 25, 0.25);
                for (const s of sides) {
                    for (const side of sides) {
                        site.box(ashlar, 13 * s, 12 * side, 0.1, 14, 3, 1.84);
                        site.box(ashlar, 19 * s, 8 * side, 0.1, 2, 9, 1.85);
                        site.box(timber, 5.7 * s, 8 * side, -1, 1.3, 1.3, 7);
                    }
                    site.box(timber, 0, 8 * s, 5.9, 13, 1.36, 1.1);
                    site.box(0xa87246, 0, 8 * s, 2.4, 10, 1, 2.2);
                    site.box(0x594736, 0, 8 * s, 4.6, 0.5, 0.5, 3.8);
                }
            }
            if (district.terrace) terraces(site, district, survey, broken);
            if (district.channels.length) {
                site.aim(world, undefined, 0, 0, 0);
                canals(site, district, broken);
            }
            if (shafts.length) {
                site.aim(world, undefined, 0, 0, 0);
                conduits(site, district, broken);
            }
            return site;
        }
        switch (proto) {
            case 'work-breakwater': {
                const c = survey?.coast,
                    x = c?.x ?? cx,
                    y = c?.y ?? cy;
                const angle = (c?.heading ?? ws.heading ?? 0) + ((c?.seaSide ?? 0) < 0 ? PI : 0);
                const { arms } = grounds.breakwaterSite(sk, x, y, angle, design);
                for (const arm of arms) {
                    const { x: u, y: v, tipX: a, tipY: b } = arm;
                    const path = [u, v];
                    if (!design.form)
                        for (let i = 1; i < 12; i++) {
                            const t = i / 12;
                            path.push(u + (a - u) * t * t, b + (v - b) * (1 - t) ** 2);
                        }
                    else path.push(u, design.form === 1 ? v + (b - v) * 0.52 : b);
                    path.push(a, b);
                    pathMesh(m, { x, y, angle }, path, 16, broken ? 2 : 6, ashlar);
                    m.aim({ x, y, angle }, undefined, a, b, 0);
                    m.ring(coping, a, b, -4, 10, broken ? 13 : 32, 6, 8);
                    if (!broken) {
                        m.ring(foot, a, b, 28, 7.6, 2, 7.6, 8);
                        m.ring(0xe3b766, a, b, 30, 5, 4, 5, 8);
                        m.ring(tile, a, b, 34, 6.7, 4, 0.5, 8);
                    }
                }
                break;
            }
            case 'work-causeway': {
                if (!survey?.causeway) break;
                const {
                    heading: angle,
                    ends: [a, b]
                } = survey.causeway;
                const mid = (a + b) / 2,
                    gap = min(50, (b - a) * 0.13);
                const frame = { x: mid * cos(angle), y: mid * sin(angle), angle };
                const mesh = bridge(frame, 2 * gap + 6, 22, design.form === 2, design.form === 1);
                const length = (b - a) / 2 - gap;
                mesh.aim(frame, undefined, 0, 0, 0);
                for (const side of sides) {
                    const center = side * (gap + length * 0.5);
                    mesh.box(foot, center, 0, -7, length, 30, 7.3, 0, length, 23);
                    mesh.box(ashlar, center, 0, 0.3, length, 14, 0.31);
                }
                return mesh;
            }
            case 'work-aqueduct': {
                const mid = survey?.corridorPts?.length
                    ? grounds.nearestPointOnPolyline(survey.corridorPts, cx, cy)
                    : { x: cx, y: cy, ang: ws.heading ?? 0 };
                const frame = { x: mid.x, y: mid.y, angle: mid.ang };
                const span = sk.half * 1.6;
                const mesh = bridge(frame, span, 15, false, false);
                if (!broken && now !== 'decay') {
                    mesh.aim(frame, undefined, 0, 0, 0);
                    mesh.box(0x5b96a2, 0, 0, 9.36, span, 5.4, 0.2);
                    for (const side of sides) mesh.box(coping, 0, side * 3.1, 9.36, span, 0.86, 0.69);
                }
                return mesh;
            }
            case 'work-imperial-road': {
                const path = survey?.corridorPts;
                if (!path?.length) break;
                const table = grounds.polylineLengthTable(path);
                corridor(m, path, false, broken);
                for (let d = 60; d < table.total - 60; d += 48) {
                    const p = grounds.samplePolylineAt(path, table, d);
                    for (const side of sides) {
                        const x = p.x - side * 19 * sin(p.ang),
                            y = p.y + side * 19 * cos(p.ang);
                        const sample = grounds.sampleSiteGeo(survey, x, y);
                        if (sample && (sample.land < 5 || sample.slope > 0.42 || sample.creekDist < 5)) continue;
                        m.aim({ x, y, angle: p.ang }, undefined, 0, 0, 0);
                        m.ring(timber, 0, 0, -1, 0.64, 8, 0.52, 6);
                        m.ring(0x6c814a, 0, 0, 5, 4.6, 6, 2, 8);
                    }
                }
                break;
            }
            case 'work-seawall':
            case 'work-levee': {
                if (!sk.shoreLines?.length) break;
                const c = survey?.coast,
                    x = c?.x ?? cx,
                    y = c?.y ?? cy;
                const angle = (c?.heading ?? ws.heading ?? 0) + ((c?.seaSide ?? 0) > 0 ? PI : 0);
                const path = grounds.bankPath(sk, x, y, angle);
                if (path)
                    pathMesh(
                        m,
                        { x, y, angle },
                        path,
                        15,
                        broken ? 3.3 : 6.6,
                        ashlar,
                        broken ? grounds.nearestPointOnPolyline(path, 0, 0).distAlong : undefined
                    );
                break;
            }
            case 'work-plank-road': {
                if (survey?.corridorPts) corridor(m, survey.corridorPts, true, broken);
                break;
            }
            case 'work-coast-defense': {
                const land = survey?.landward;
                if (!land) break;
                const frame = { x: land.x, y: land.y, angle: land.heading };
                const points = [5, 6, 8][design.form];
                const perimeter: number[] = [];
                for (let i = 0; i <= 2 * points; i++) {
                    const angle = (i * PI) / points - PI / 2,
                        r = i % 2 ? 44.64 : 72;
                    perimeter.push(r * cos(angle), r * sin(angle));
                }
                pathMesh(m, frame, perimeter, 10, broken ? 4.3 : 12, ashlar);
                for (const path of land.paths) pathMesh(m, frame, path, 8.5, broken ? 3.2 : 7.3, ashlar);
                watchtower(m, { x: land.x, y: land.y, ang: land.heading }, 12, broken);
                break;
            }
            case 'work-great-wall':
            case 'work-beacon-line': {
                const path = survey?.ridgePts;
                if (!path || path.length < 4) break;
                const table = grounds.polylineLengthTable(path);
                const sample = (d: number) => grounds.samplePolylineAt(path, table, d);
                if (proto === 'work-beacon-line') {
                    const count = min(9, max(5, Math.round(table.total / [205, 240, 275, 310][design.pitch])));
                    for (let i = 0; i < count; i++)
                        watchtower(
                            m,
                            sample((table.total * (i + 0.5)) / count),
                            i === Math.floor(count / 2) ? 16 : 11,
                            broken
                        );
                } else {
                    const [x, y] = survey.passPos ?? [cx, cy];
                    const pass = grounds.nearestPointOnPolyline(path, x, y);
                    pathMesh(m, { x: 0, y: 0, angle: 0 }, path, 12, broken ? 6 : 13, ashlar, pass.distAlong);
                    for (let d = 90; d < table.total - 90; d += [145, 165, 185, 205][design.pitch]) {
                        if (Math.abs(pass.distAlong - d) > 82) watchtower(m, sample(d), 10.5, broken);
                    }
                    for (const side of sides) watchtower(m, sample(pass.distAlong + side * 19), 11, broken);
                }
                break;
            }

            case 'work-dam': {
                const site = grounds.damSite(sk, ws, cx, cy, design);
                if (site) dam(m, site, now);
                break;
            }
            case 'work-tunnel': {
                const { tx, ty, tang, halfTunnel, portalW } = grounds.tunnelSite(sk, ws, cx, cy, sk.half);
                bore(m, { x: tx, y: ty, angle: tang }, halfTunnel, portalW * 0.35);
                for (const side of sides)
                    portal(
                        m,
                        {
                            x: tx + side * halfTunnel * cos(tang),
                            y: ty + side * halfTunnel * sin(tang),
                            angle: side < 0 ? tang + PI : tang
                        },
                        portalW,
                        broken
                    );
                break;
            }
            case 'work-bridge': {
                const { bx: x, by: y, bang: angle, span, deck } = grounds.bridgeSite(sk, ws, cx, cy);
                return bridge({ x, y, angle }, span, deck, design.form === 0, design.form === 1);
            }
            case 'work-grand-canal':
            case 'work-isthmus-canal': {
                if (!survey?.lock) break;
                const { x, y, angle, width, lockHalf } = survey.lock;
                const station = lockHalf + 36;
                const mesh = bridge(
                    { x: x + station * cos(angle), y: y + station * sin(angle), angle: angle - PI / 2 },
                    width + 10,
                    13,
                    false,
                    false
                );
                mesh.aim({ x, y, angle: angle - PI / 2 }, undefined, 0, 0, 0);
                if (proto === 'work-grand-canal') lock(mesh, 0, width, lockHalf, design.form + 1, broken);
                else
                    for (const side of sides)
                        lock(mesh, side * (width / 4 + 3), width / 2 - 7, lockHalf, design.form + 1, broken);
                return mesh;
            }
        }
        return m;
    }
    function canals(m: WonderMesh, d: District, old: boolean) {
        const deep = d.polder;
        const water = old ? 0x87856b : 0x5592a1;
        // A lateral can join the middle of a long trunk segment. Split at
        // surveyed outlets so the main banks stop at every branch mouth.
        const outlets = new Map<string, number[]>();
        for (const {
            pts: [x, y, u, v]
        } of d.channels)
            for (const p of [
                [x, y],
                [u, v]
            ]) {
                const key = p.join();
                outlets.set(key, outlets.has(key) ? [] : p);
            }
        const singles = Array.from(outlets.values()).filter((p) => p.length);
        const channels = d.channels.flatMap((ch) => {
            const [x, y, u, v] = ch.pts,
                dx = u - x,
                dy = v - y,
                l2 = dx * dx + dy * dy;
            const cuts: number[][] = [];
            if (l2 > 1)
                for (const [a, b] of singles) {
                    const t = ((a - x) * dx + (b - y) * dy) / l2;
                    if (t < 0.001 || t > 0.999) continue;
                    if ((x + dx * t - a) ** 2 + (y + dy * t - b) ** 2 < 0.01) cuts.push([a, b, t]);
                }
            if (!cuts.length) return [ch];
            cuts.sort((a, b) => a[2] - b[2]);
            cuts.unshift([x, y]);
            cuts.push([u, v]);
            return cuts.slice(1).map(([a, b], i) => ({ ...ch, pts: [cuts[i][0], cuts[i][1], a, b] }));
        });
        type Branch = { nx: number; ny: number; r: number };
        const joints = new Map<string, Branch[]>();
        for (const {
            pts: [x, y, u, v],
            width
        } of channels) {
            const length = Math.hypot(u - x, v - y);
            if (length < 0.05) continue;
            for (const side of sides) {
                const key = side === 1 ? [x, y].join() : [u, v].join();
                if (!joints.has(key)) joints.set(key, []);
                joints.get(key)!.push({ nx: (side * (y - v)) / length, ny: (side * (u - x)) / length, r: width * 0.5 });
            }
        }
        // An elbow shares one mitred cross-section. At a T junction only the
        // bank facing the lateral opens. The opposite bank stays continuous.
        for (const [key, branches] of joints) {
            if (branches.length < 3) continue;
            const [x, y] = key.split(',').map(Number),
                r = max(...branches.map((b) => b.r));
            const branch =
                branches.find((b) => !branches.some((q) => q.nx * b.nx + q.ny * b.ny < -0.96)) ??
                branches.reduce((a, b) => (a.r < b.r ? a : b));
            m.aim({ x, y, angle: Math.atan2(-branch.nx, branch.ny) }, undefined, 0, 0, 0);
            m.ring(water, 0, 0, -0.42, r * 1.02, 0.93, r * 1.02, 12);
            for (const s of sides) m.box(foot, r * 0.82, s * (branch.r + 0.48), -1, 1.98, 1.32, 4.21);
            m.box(timber, r * 0.82, 0, 3.2, 1.04, 2 * branch.r + 2.92, 0.84);
            m.box(0x936742, r * 0.82, 0, 1.8, 0.63, 2 * branch.r, 1.11);
        }
        m.aim(world, undefined, 0, 0, 0);
        for (const {
            pts: [x, y, u, v],
            width,
            openEnd
        } of channels) {
            const length = Math.hypot(u - x, v - y);
            if (length < 0.05) continue;
            const nx = (y - v) / length,
                ny = (u - x) / length;
            const n = Math.ceil(length / 26);
            const a = width * 0.5,
                b = deep ? 4.6 : 2.1;
            const h = old ? 0.87 : deep ? 4.05 : 1.35 + width * 0.085;
            const z = old ? 0.28 : 0.52;
            // Top water surface, inner lining, crest and the planted outer toe.
            const section = [
                [-a - b, -2],
                [-a - b * 0.47, h],
                [-a - 0.28, h],
                [-a, z],
                [a, z],
                [a + 0.28, h],
                [a + b * 0.47, h],
                [a + b, -2]
            ];
            const colors = [
                deep ? 0x768341 : 0x897552,
                0xbca16c,
                0x847158,
                water,
                0x847158,
                0xbca16c,
                deep ? 0x768341 : 0x897552
            ];
            const ends = [
                [x, y],
                [u, v]
            ].map((xy, k) => {
                const joint = joints.get(xy.join())!;
                const sign = k === 0 ? 1 : -1;
                const cut = joint.length > 2 ? sign * min(length * 0.39, max(...joint.map((o) => o.r)) * 0.86) : 0;
                if (joint.length === 3 && joint.some((o) => sign * (o.nx * nx + o.ny * ny) < -0.96)) {
                    const lateral = joint.find((o) => Math.abs(o.nx * nx + o.ny * ny) < 0.96);
                    if (lateral) return { dx: nx, dy: ny, cut, opening: nx * lateral.ny - ny * lateral.nx };
                }
                const other = joint.find((o) => sign * (o.nx * nx + o.ny * ny) < 0.65);
                if (joint.length !== 2 || !other) return { dx: nx, dy: ny, cut };
                const denom = max(0.8, 1 - sign * (other.nx * nx + other.ny * ny));
                return { dx: (nx - sign * other.nx) / denom, dy: (ny - sign * other.ny) / denom, cut };
            });
            function point(i: number, j: number) {
                const [offset, height] = section[j];
                const t = i / n,
                    a = x + (u - x) * t,
                    b = y + (v - y) * t;
                const taper = openEnd ? 1 - t : 1;
                const {
                    dx,
                    dy,
                    cut: trim,
                    opening
                } = i === 0 ? ends[0] : i === n ? ends[1] : { dx: nx, dy: ny, cut: 0 };
                const cut = opening && opening * offset < 0 ? 0 : trim;
                const p: WonderPoint = [a + dx * offset + ny * cut, b + dy * offset - nx * cut, height * taper];
                return { a, b, p };
            }
            for (let i = 0; i < n; i++) {
                const emit = (j: number, k: number, paint: number) => {
                    const { a, b, p } = point(j, k);
                    m.ax = a;
                    m.ay = b;
                    m.point(paint, p);
                };
                for (let j = 0; j < colors.length; j++) {
                    const c = colors[j];
                    emit(i, j, c);
                    emit(i + 1, j, c);
                    emit(i + 1, j + 1, c);
                    emit(i, j, c);
                    emit(i + 1, j + 1, c);
                    emit(i, j + 1, c);
                }
            }
        }
        for (const [x, y, u, v] of d.spans ?? []) {
            const length = Math.hypot(u - x, v - y);
            if (length < 1) continue;
            m.aim({ x: (x + u) / 2, y: (y + v) / 2, angle: Math.atan2(v - y, u - x) }, undefined, 0, 0, 0);
            m.box(0xb18a59, 0, 0, 1.93, length + 3, 5.2, 0.66);
            for (const sign of sides) {
                m.box(timber, 0, sign * 2.36, 2.59, length + 3, 0.36, 0.54);
                m.box(foot, sign * length * 0.5, 0, -2.1, 1.55, 5.8, 4.1);
            }
        }
    }
    function conduits(m: WonderMesh, d: District, old: boolean) {
        for (let i = 1; i < d.shafts.length; i++) {
            const [x, y] = d.shafts[i - 1],
                [u, v] = d.shafts[i];
            const length = Math.hypot(u - x, v - y),
                a = Math.atan2(v - y, u - x);
            const n = Math.max(2, Math.ceil(length / 9));
            const px = (t: number, j: number) => {
                const h = old ? -4.5 : -4.2;
                const [off, z] = [
                    [-3.8, 0],
                    [-3.2, 0],
                    [-3.2, -5],
                    [-1.8, -5],
                    [-1.8, h],
                    [1.8, h],
                    [1.8, -5],
                    [3.2, -5],
                    [3.2, 0],
                    [3.8, 0]
                ][j];
                return [x + (u - x) * t - off * sin(a), y + (v - y) * t + off * cos(a), z] as WonderPoint;
            };
            for (let k = 0; k < n; k++) {
                m.aim(world, undefined, 0, 0, 0);
                const colors = [
                    ashlar,
                    0x967957,
                    0x8a7656,
                    foot,
                    old ? foot : 0x458a95,
                    foot,
                    0x8a7656,
                    0x967957,
                    ashlar
                ];
                const add = (t: number, j: number, c: number) => {
                    m.ax = x + (u - x) * t;
                    m.ay = y + (v - y) * t;
                    m.point(c, px(t, j));
                };
                for (let j = 0; j < colors.length; j++) {
                    const c = colors[j];
                    add(k / n, j, c);
                    add((k + 1) / n, j, c);
                    add((k + 1) / n, j + 1, c);
                    add(k / n, j, c);
                    add((k + 1) / n, j + 1, c);
                    add(k / n, j + 1, c);
                }
                if (k % 3 === 1 && !old) {
                    m.aim({ x: x + ((u - x) * k) / n, y: y + ((v - y) * k) / n, angle: a }, undefined, 0, 0, 0);
                    m.box(timber, 0, 0, 0.27, 0.76, 8.5, 0.55);
                    for (const s of sides) m.box(timber, 0, s * 2.73, -4.97, 0.56, 0.56, 5.34);
                }
            }
        }
        for (const [i, [x, y]] of d.shafts.entries()) {
            const r = i === 0 ? 11 : 6.3,
                h = old ? 1.2 : 2.45;
            m.aim({ x, y, angle: d.angle }, undefined, 0, 0, 0);
            for (let j = 0; j < 20; j++) {
                const at = (k: number, f: number, z: number): WonderPoint => [
                    r * f * cos((PI * k) / 10),
                    r * f * 0.89 * sin((PI * k) / 10),
                    z
                ];
                const c = j % 4 === 0 ? 0x928163 : 0xb19d77;
                quad(m, c, at(j, 1, -1), at(j + 1, 1, -1), at(j + 1, 0.88, h), at(j, 0.88, h));
                quad(m, 0x6f6149, at(j, 0.62, -3.7), at(j, 0.62, h), at(j + 1, 0.62, h), at(j + 1, 0.62, -3.7));
                quad(
                    m,
                    j % 2 ? coping : ashlar,
                    at(j, 0.88, h),
                    at(j + 1, 0.88, h),
                    at(j + 1, 0.62, h),
                    at(j, 0.62, h)
                );
            }
            if (!old && i % 3 === 0) {
                for (const side of sides) m.box(timber, r * side * 0.73, 0, h, 0.83, 0.91, 5.26);
                m.box(timber, 0, 0, h + 5.26, r * 1.76, 1, 0.88);
                m.box(foot, 0, 0, -3.7, 0.18, 0.18, h + 9.12);
                m.ring(0x785737, 0, 0, h - 0.8, 1, 1.5, 1.28, 9);
            }
        }
    }

    // Sweep the same contour at adjacent DEM anchors to keep the joints welded
    // even where the measured path bends or crosses a steep patch of terrain.
    function ribbon(m: WonderMesh, a: WonderFrame, b: WonderFrame, profile: number[][], colors: number[]) {
        const add = (p: WonderFrame, k: number, c: number) => {
            m.aim(p, undefined, 0, 0, 0);
            m.point(c, [0, profile[k][0], profile[k][1]]);
        };
        for (let k = 0; k < colors.length; k++) {
            const c = colors[k];
            add(a, k, c);
            add(b, k, c);
            add(b, k + 1, c);
            add(a, k, c);
            add(b, k + 1, c);
            add(a, k + 1, c);
        }
    }
    function corridor(m: WonderMesh, path: Path, wood: boolean, broken: boolean) {
        const g = G.TownWorkGrounds;
        const table = g.polylineLengthTable(path);
        if (!(table.total > 0)) return;
        const count = Math.ceil(table.total / (wood ? 1.55 : 5.5));
        let prev: WonderFrame | undefined;
        for (let i = 0; i <= count; i++) {
            const { x, y, ang } = g.samplePolylineAt(path, table, (table.total * i) / count);
            const p = { x, y, angle: ang };
            if (prev && !(broken && wood && i % 39 < 3)) {
                if (wood) {
                    ribbon(
                        m,
                        prev,
                        p,
                        [
                            [-5.45, 3.32],
                            [-5.45, 4.2],
                            [5.45, 4.2],
                            [5.45, 3.32],
                            [-5.45, 3.32]
                        ],
                        [timber, [0xaf7e52, 0xc29563, 0xb7885c, 0xc79f6c][i % 4], timber, timber]
                    );
                    for (const side of sides) {
                        const s = side * 4.7;
                        ribbon(
                            m,
                            prev,
                            p,
                            [
                                [s - 0.26, 6],
                                [s - 0.26, 6.48],
                                [s + 0.26, 6.48],
                                [s + 0.26, 6],
                                [s - 0.26, 6]
                            ],
                            [timber, 0xad7742, timber, timber]
                        );
                    }
                } else {
                    ribbon(
                        m,
                        prev,
                        p,
                        [
                            [-10, -1.5],
                            [-9, 1],
                            [-8, 1],
                            [-8, 0.66],
                            [8, 0.66],
                            [8, 1],
                            [9, 1],
                            [10, -1.5]
                        ],
                        [foot, ashlar, foot, i % 4 ? 0xbda379 : 0xb79d75, foot, ashlar, foot]
                    );
                }
            }
            m.aim(p, undefined, 0, 0, 0);
            if (wood && i % 4 === 0) {
                for (const s of sides) m.box(timber, 0, 4.7 * s, 4.15, 0.72, 0.72, 2.57);
                if (i % 8 === 0) {
                    m.box(0x684029, 0, 0, 2.31, 1.43, 13, 1.05);
                    for (const s of sides) {
                        m.box(timber, 0, 4 * s, -8, 1.16, 1.16, 10.4);
                        m.beam(0x845130, [0, s * 4, -3.8], [0, -s * 4, 2.48], 0.58);
                    }
                }
            } else if (!wood && i % 21 === 0) {
                m.box(foot, 0, -12, -1, 3, 2.55, 1.84);
                m.box(ashlar, 0, -12, 0.84, 1.96, 1.4, 4.28);
                m.box(coping, 0, -12, 5.12, 2.6, 1.96, 0.82, 0, 1.9, 1.17);
            }
            prev = p;
        }
    }
    function bore(m: WonderMesh, frame: WonderFrame, half: number, r: number) {
        if (!(half > 0) || !(r > 0)) return;
        const count = Math.ceil((2 * half) / 5);
        if (!(count > 0)) return;
        const point = (i: number, y: number, z: number, color: number, edge = false) => {
            const x = (half + 4) * ((2 * i) / count - 1);
            const drop = min(2.19 * r, max(0, (half - Math.abs(x) - 4) * 0.32));
            m.aim(frame, undefined, x, edge ? y : 0, 0);
            m.point(color, [x, y, edge ? z : z - drop]);
        };
        for (let i = 0; i < count; i++) {
            const band = (y: number, z: number, v: number, w: number, c: number, edge = false) => {
                point(i, y, z, c);
                point(i + 1, y, z, c);
                point(i + 1, v, w, c, edge);
                point(i, y, z, c);
                point(i + 1, v, w, c, edge);
                point(i, v, w, c, edge);
            };
            const arch = i % 5 === 1 || i < count * 0.5 || i < count - 26,
                spring = 0.75 * r,
                dark = 0x625647;
            band(-r, 0.14, r, 0.14, i % 2 ? 0x918268 : 0x8c7b62);
            for (const side of sides) {
                band(r * side, 0.1, r * side, spring, arch ? ashlar : dark);
                if ((half + 4) * ((2 * i) / count - 1) > half - 125)
                    band(r * side, 0.1, (r + 0.28) * side, 1.5, 0x876d55, true);
                band(0.77 * r * side, 0.17, 0.98 * r * side, 0.17, 0xb49b73);
            }
            // Expose a longitudinal section with regularly spaced complete
            // arches so the invert and clearance can be inspected from above.
            for (let j = 0; j < 14; j++) {
                if (!arch && j >= 2 && j < 12) continue;
                const a = (PI * j) / 14,
                    b = (PI * (j + 1)) / 14;
                band(
                    r * cos(a),
                    spring + r * sin(a),
                    r * cos(b),
                    spring + r * sin(b),
                    arch ? (j % 2 ? coping : ashlar) : dark
                );
            }
        }
    }

    function build(r: CityGroundRenderer): WonderMesh {
        const mesh = principal(r);
        const sk = r.sk as Layout | null,
            ws = r.wonderInput?.workSite;
        if (!ws || !sk) return mesh;
        const start = mesh.data.length;
        const ops = G.TownWorkGrounds.workStructures(sk, ws);
        if (!ops.length) return mesh;
        const wallState = ['abandoned', 'ruin', 'breach'].includes(ws.now ?? '')
            ? 'ruin'
            : ws.now === 'decay'
              ? 'hurt'
              : 'whole';
        const parts: WonderOp[] = [];
        for (const op of ops) {
            if (op.type === 'wallPolyline') {
                const p = op.args[0] as number[],
                    w = Number(op.args[1]);
                mesh.aim(world, op.turn, 0, 0, 0);
                if (wallState === 'whole' && p.length >= 2) {
                    mesh.box(ashlar, p[0], p[1], -6, w * 1.14, w * 1.14, 6 + w * 1.65);
                    mesh.box(tile, p[0], p[1], w * 1.65, w * 1.37, w * 1.37, 0.45);
                }
                for (let i = 2; i < p.length; i += 2) {
                    const dx = p[i] - p[i - 2],
                        dy = p[i + 1] - p[i - 1],
                        width = Math.hypot(dx, dy);
                    const x = p[i] - dx / 2,
                        y = p[i + 1] - dy / 2,
                        turn = Math.atan2(dy, dx);
                    mesh.box(foot, x, y, -9, width, w, 9, turn);
                    if (wallState === 'whole') {
                        mesh.box(tile, x, y, w * 1.5, width + 0.27, w + 0.34, 0.38, turn);
                        mesh.box(ashlar, p[i], p[i + 1], -6, w * 1.14, w * 1.14, 6 + w * 1.65);
                        mesh.box(tile, p[i], p[i + 1], w * 1.65, w * 1.37, w * 1.37, 0.45);
                    }
                }
            }
            if (op.type === 'hall') {
                const [x, y, w, d] = op.args.map(Number);
                mesh.aim(world, op.turn, x + w / 2, y + d / 2, 0);
                mesh.box(foot, x + w / 2, y + d / 2, -7, w, d, 6.6);
            }
            if (!['well', 'crate', 'hay', 'stone'].includes(op.type)) {
                parts.push(op);
                continue;
            }
            const [x, y, size] = op.args.map(Number);
            mesh.aim(world, op.turn, x, y, 0);
            if (op.type === 'well') {
                mesh.ring(foot, x, y, -1, size, 2.5, size * 0.96, 16);
                mesh.ring(coping, x, y, 1.5, size, 0.36, size, 16);
                mesh.ring(0x639baa, x, y, 1.86, size * 0.78, 0.06, size * 0.78, 16);
                for (const side of sides) mesh.box(timber, x + side * size * 0.89, y, 1.86, 0.45, 0.48, 3.5);
                mesh.box(timber, x, y, 5.36, size * 2, 0.64, 0.55);
                mesh.box(foot, x, y, 2, 0.13, 0.13, 3.38);
            } else if (op.type === 'crate') {
                mesh.box(0xa67243, x, y, -0.5, size, size, size * 0.83 + 0.5);
                for (const side of sides)
                    mesh.box(0x6b5038, x + side * size * 0.3, y, -0.5, 0.27, size + 0.1, size * 0.83 + 0.6);
            } else {
                const hay = op.type === 'hay';
                mesh.ring(hay ? 0xc4944f : foot, x, y, -0.65, size, size * 0.89 + 0.65, size * 0.73, 9);
                mesh.ring(hay ? 0xe1b95f : ashlar, x, y, size * 0.89, size * 0.73, size * 0.65, 0.37, 9);
            }
        }
        const details = CityWonders.build(
            {
                frame: world,
                plot: { ...world, bw: sk.half * 2, bd: sk.half * 2 },
                seed: G.TownWorkGrounds.workDesign(sk, ws).seed,
                proto: ws.proto,
                culture: sk.params?.axes?.culture,
                material: sk.params?.axes?.material,
                state: ['abandoned', 'ruin', 'breach'].includes(ws.now ?? '')
                    ? 'ruin'
                    : ws.now === 'decay'
                      ? 'hurt'
                      : 'whole',
                ops: parts
            },
            sk.params.tradition
        );
        for (const v of details.data) mesh.data.push(v);
        const district = sk.siteGeo?.fieldDistrict;
        if (district?.terrace)
            for (const p of district.yards) {
                const z = yardPad(sk.siteGeo, p.cx, p.cy);
                if (z === undefined) continue;
                // Furniture, roof, gate and foundations share the same platform
                // datum. The source grid is coarser than the narrow courtyards.
                const c = cos(p.angle),
                    s = sin(p.angle);
                for (let i = start + 6; i < mesh.data.length; i += 8) {
                    const u = mesh.data[i] - p.cx,
                        v = mesh.data[i + 1] - p.cy;
                    if (Math.abs(c * u + s * v) <= p.w * 0.5 + 1 && Math.abs(c * v - s * u) <= p.d * 0.5 + 1) {
                        mesh.data[i] = 1e9;
                        mesh.data[i + 1] = z;
                    }
                }
                mesh.aim({ x: p.cx, y: p.cy, angle: p.angle }, undefined, 0, 0, 0);
                mesh.level(z);
                mesh.box(0xb39a73, 0, 0, -22, p.w + 6, p.d + 6, 21.74, 0, p.w + 1, p.d + 1);
                mesh.box(0xb8a589, 0, 0, -0.26, p.w + 1, p.d + 1, 0.36);
                const sign = p.door === 'north' ? -1 : 1;
                for (let i = 0; i < 13; i++)
                    mesh.box(
                        i % 2 ? 0xc2ad85 : 0xbda980,
                        0,
                        sign * (p.d * 0.5 + i * 0.69),
                        -11,
                        8,
                        0.75,
                        11.13 - i * 0.51
                    );
            }
        mesh.left = min(mesh.left, details.left);
        mesh.top = min(mesh.top, details.top);
        mesh.bottom = max(mesh.bottom, details.bottom);
        mesh.right = max(mesh.right, details.right);
        return mesh;
    }
    return { build, grade, section };
})(globalThis);
