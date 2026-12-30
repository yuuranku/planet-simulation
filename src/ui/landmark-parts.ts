// Shared local solids and measure-based building and landscape prefabs.
const LandmarkParts = (() => {
    type Pt = LandmarkPoint;
    const { sin, cos, PI, abs, round, hypot } = Math;
    const tau = 2 * PI;
    const { variation } = LandmarkPlan;
    const chalk = 0xffefca,
        stone = 0xc8ab86,
        grey = 0x72646a,
        dark = 0x393346,
        wood = 0x854a2f,
        red = 0xbd4930,
        teal = 0x256b70,
        jade = 0x4fa37b,
        green = 0x477346,
        gold = 0xe6a43f,
        ember = 0xff6b2b,
        azure = 0x326a96,
        water = 0x4bbaba,
        deep = 0x254869,
        foam = 0xc0f5ec,
        lilac = 0x9976bf,
        coral = 0xee8176;
    const pt = (x: number, y: number, z: number): Pt => [x, y, z];
    function polar(x: number, y: number, z: number, r: number, a: number, ry = r): Pt {
        return [x + r * cos(a), y + ry * sin(a), z];
    }
    function mix(a: number, b: number, amount: number) {
        const t = Math.min(1, Math.max(0, amount));
        const channel = (s: number) => round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t);
        return (channel(16) << 16) | (channel(8) << 8) | channel(0);
    }
    // A coloured vertex keeps its shading across adjacent faces, including thin membranes.
    function wash(p: LandmarkVertex, color: number, opacity?: number) {
        p.tint = color;
        if (opacity !== undefined) p.alpha = opacity;
        return p;
    }
    function components(id: string, fine: boolean, form: number, inTerrain = false) {
        const { sample, jitter, count, phase, facet: fracture } = variation(form);
        const mesh: LandmarkFace[] = [];
        function tri(ink: number, a: Pt, b: Pt, c: Pt) {
            mesh.push([ink, a, b, c]);
        }
        function quad(ink: number, a: Pt, b: Pt, c: Pt, d: Pt) {
            tri(ink, a, b, c);
            tri(ink, a, c, d);
        }
        const n = fine ? 12 : 7;
        // Matching rings allow leaning, tapering and overhanging solids without horizontal seams.
        function loft(ink: number, base: Pt[], top: Pt[]) {
            for (let j = 0; j < base.length; j++) {
                const k = (j + 1) % base.length;
                quad(ink, base[j], base[k], top[k], top[j]);
                if (j > 0 && k !== 0) tri(ink, top[0], top[j], top[k]);
            }
            if (base[0][2] > 0.01) for (let j = 1; j < base.length - 1; j++) tri(ink, base[0], base[j + 1], base[j]);
        }
        function cone(
            ink: number,
            x: number,
            y: number,
            z: number,
            r: number,
            h: number,
            top = r,
            sides = n,
            aspect = 1,
            dx = 0,
            dy = 0
        ) {
            const base: Pt[] = [],
                cap: Pt[] = [];
            for (let j = 0; j < sides; j++) {
                const a = ((j + 0.5) * tau) / sides;
                base.push(polar(x, y, z, r, a, r * aspect));
                cap.push(polar(x + dx, y + dy, z + h, top, a, top * aspect));
            }
            loft(ink, base, cap);
        }
        function box(
            ink: number,
            x: number,
            y: number,
            z: number,
            w: number,
            d: number,
            h: number,
            angle = 0,
            taper = 1
        ) {
            const corners = (height: number, t: number) =>
                [-1, 1, 1, -1].map((i, j) => {
                    const u = 0.5 * i * w * t,
                        v = 0.5 * (j < 2 ? -1 : 1) * d * t;
                    return pt(x + u * cos(angle) - v * sin(angle), y + v * cos(angle) + u * sin(angle), height);
                });
            loft(ink, corners(z, 1), corners(z + h, taper));
        }
        function line(ink: number, a: Pt, b: Pt, r = 0.16, tip = r) {
            const dx = b[0] - a[0],
                dy = b[1] - a[1],
                dz = b[2] - a[2],
                l = hypot(dx, dy, dz);
            if (l < 0.00001) return;
            const h = hypot(dx, dy),
                cx = h ? dx / h : 1,
                cy = h ? dy / h : 0;
            const ring = ([x, y, z]: Pt, t: number) =>
                [-1, 1, 1, -1].map((i, j) => {
                    const u = t * i,
                        v = t * (j < 2 ? -1 : 1);
                    return pt(x - u * cy - (v * cx * dz) / l, y + u * cx - (v * cy * dz) / l, z + (v * h) / l);
                });
            loft(ink, ring(a, r), ring(b, tip));
        }
        function path(ink: number, r: number, k: number, fn: (t: number) => Pt) {
            let prev = fn(0);
            for (let j = 1; j <= k; j++) {
                const q = fn(j / k);
                line(ink, prev, q, r);
                prev = q;
            }
        }
        function ring(ink: number, x: number, y: number, z: number, r: number, width: number, lo = 0, span = tau) {
            path(ink, width, Math.max(4, round((n * 1.5 * span) / tau)), (t) => polar(x, y, z, r, lo + span * t));
        }
        // A narrow ribbon follows the current. Tapering both ends leaves the
        // surrounding sea visible between breakers at map scale.
        function streak(ink: number, width: number, fn: (t: number) => Pt) {
            const steps = fine ? 14 : 7;
            let left: Pt, right: Pt;
            for (let i = 0; i <= steps; i++) {
                const t = i / steps;
                const [x, y, z] = fn(t);
                const [x0, y0] = fn(t - 0.002);
                const [x1, y1] = fn(t + 0.002);
                const scale = (width * (0.04 + 0.96 * sin(t * PI))) / (hypot(x1 - x0, y1 - y0) || 1);
                const dx = (y0 - y1) * scale,
                    dy = (x1 - x0) * scale;
                const l = pt(x + dx, y + dy, z),
                    r = pt(x - dx, y - dy, z);
                if (i) quad(ink, left!, right!, r, l);
                left = l;
                right = r;
            }
        }
        function wake(x: number, y: number, rx: number, ry: number, angle: number, sweep: number, width = 0.13) {
            const trail = (t: number, off: number) => {
                const a = angle + t * sweep;
                const r = off + 0.082 * sin(a * 7 + off) + 0.06 * cos(a * 11);
                return polar(x, y, 0.12 + off * 0.025, rx + r, a, ry + r);
            };
            streak(0x79d3c8, width * 2.2, (t) => trail(t, 0));
            streak(foam, width, (t) => trail(0.76 * t, 0.165));
            if (fine) streak(0x98dfd2, width * 0.62, (t) => trail(0.48 + t * 0.65, 0.53));
        }
        function orb(ink: number, x: number, y: number, z: number, r: number, h = r, aspect = 1) {
            cone(ink, x, y, z - h, r * 0.35, h, r, n, aspect);
            cone(ink, x, y, z, r, h, 0.21 * r, n, aspect);
        }
        function flag(x: number, y: number, z: number, h: number, ink = red) {
            line(wood, [x, y, z], [x, y, z + h], 0.14, 0.085);
            const size = Math.min(1, h / 3.37),
                steps = fine ? 7 : 2;
            const cloth = (t: number, hem: number) =>
                pt(
                    x + 2.68 * size * t,
                    y + size * 0.336 * sin(t * 7 + phase) * Math.min(1, t * 6),
                    z + h + size * (0.176 * sin(phase + t * 4) - 0.45 * t - hem * (1 - 0.94 * t))
                );
            for (let j = 0; j < steps; j++) {
                const a = j / steps,
                    b = (j + 1) / steps;
                quad(ink, cloth(a, 0.08), cloth(b, 0.08), cloth(b, 1.42), cloth(a, 1.42));
                if (fine)
                    quad(ink === gold ? red : gold, cloth(a, 1.42), cloth(b, 1.42), cloth(b, 1.57), cloth(a, 1.57));
            }
            if (fine) orb(gold, x, y, z + h, 0.192 * size);
        }
        function sprig(x: number, y: number, z: number, h: number, ink = green) {
            cone(wood, x, y, z, 0.18, h * 0.65, 0.12, 4);
            cone(ink, x, y, z + 0.35 * h, h * 0.29, 0.62 * h, 0.13, 6);
            if (fine) cone(jade, x, y, z + 0.62 * h, h * 0.19, h * 0.46, 0.08, 6);
        }
        // From here down distances are the part's own measured spans. Short
        // sides, door widths and roof overhangs change together when a bay shrinks.
        function eaves(x: number, y: number, z: number, w: number, d: number, rise: number, ink: number, hip = 0.68) {
            const corners = (b: number, s: number, h: number) =>
                [-1, 1, 1, -1].map((sign, i) => pt(x + (sign * w * b) / 2, y + ((i < 2 ? -1 : 1) * d * s) / 2, z + h));
            const a = corners(1, 1, 0),
                b = corners(hip, 0.04, rise);
            loft(ink, a, b);
            if (!fine) return;
            const lip = Math.min(d, w) * 0.043;
            box(0x563b31, x, y, z - lip, 0.99 * w, 0.99 * d, lip * 0.94);
            const ridge = ink === teal ? 0x184750 : ink === red ? 0x85342b : 0x815031;
            box(ridge, x, y, z + rise - lip * 0.36, hip * w + lip * 2.3, lip * 1.65, lip * 1.23);
            const tiles = ink === teal ? 0x46898a : ink === red ? 0xd87147 : ink === gold ? 0xf2c36a : 0xe8d5a6;
            for (let i = 0; i < 4; i++) {
                line(tiles, a[i], b[i], lip * 0.43, lip * 0.54);
                const p = a[i],
                    q = a[(i + 1) % 4],
                    u = b[i],
                    v = b[(i + 1) % 4];
                const rows = Math.min(7, Math.max(2, round(hypot(p[0] - q[0], p[1] - q[1]) * 1.32)));
                const edge = (m: Pt, n: Pt, t: number) =>
                    pt(m[0] + t * (n[0] - m[0]), m[1] + t * (n[1] - m[1]), m[2] + lip * 0.053);
                for (let j = 1; j < rows; j++) {
                    const t = j / rows,
                        f = 0.048 / rows;
                    quad(tiles, edge(p, q, t - f), edge(p, q, t + f), edge(u, v, t + f), edge(u, v, t - f));
                }
            }
            if (ink === teal)
                for (const side of [-1, 1]) {
                    const tx = x + (side * hip * w) / 2;
                    line(
                        gold,
                        [tx, y, z + rise],
                        [tx + side * lip * 2, y, z + rise + lip * 1.52],
                        0.51 * lip,
                        0.26 * lip
                    );
                }
        }
        function joinery(x: number, y: number, z: number, w: number, d: number, h: number, bays: number) {
            const g = Math.min(w, d, h),
                t = 0.054 * g;
            box(stone, x, y, z, w + t * 1.43, d + t * 1.57, g * 0.12);
            box(wood, x, y, z + h - 1.42 * t, w + t, d + t, 1.37 * t);
            const cw = w / bays;
            const floors = Math.max(1, Math.min(3, round(h / (Math.min(d, cw) * 1.24))));
            const lh = h / floors;
            for (let j = 0; j < floors; j++) {
                const sill = z + j * lh;
                if (j) box(0x754127, x, y, sill - t * 0.48, w + t, d + t, t);
                for (let i = 0; i < bays; i++) {
                    const cx = x + (i + 0.5 - bays / 2) * cw;
                    for (const side of [-1, 1]) {
                        const face = y + side * d * 0.5;
                        if (side > 0 && i === Math.floor(bays / 2) && !j) {
                            const l = lh * 0.73,
                                b = cw * 0.46;
                            box(0x563727, cx, face, sill, b, 0.94 * t, l);
                            box(0x965a36, cx, face + t * 0.47, sill, b * 0.74, t * 0.66, l * 0.84);
                            box(0x492d24, cx, face + t * 0.79, sill, t * 0.46, t * 0.34, l * 0.84);
                            box(wood, cx, face + t * 0.4, sill + l, b * 1.24, t * 2, t);
                            box(stone, cx, face + t * 1.58, sill, b * 1.17, t * 2.56, t * 0.77);
                            box(gold, cx, face + 1.05 * t, sill + l * 0.41, b * 0.22, t * 0.24, t * 0.68);
                        } else {
                            const lo = sill + lh * 0.34,
                                hi = sill + lh * 0.71,
                                span = cw * 0.205;
                            const panel = (at: number, r: number, low: number, high: number, dy: number, col: number) =>
                                quad(
                                    col,
                                    [at - r, face + dy * side, low],
                                    [at + r, face + dy * side, low],
                                    [at + r, face + dy * side, high],
                                    [at - r, face + dy * side, high]
                                );
                            panel(cx, span, lo, hi, t * 0.21, 0x453737);
                            for (const s of [-1, 1])
                                panel(
                                    cx + s * span * 0.52,
                                    span * 0.34,
                                    lo + t * 0.54,
                                    hi - t * 0.46,
                                    t * 0.34,
                                    0x947555
                                );
                        }
                    }
                }
                for (const sx of [-1, 1]) {
                    const face = x + sx * (w * 0.5 + t * 0.1);
                    const lights = Math.max(1, round(d / cw));
                    for (let j = 0; j < lights; j++) {
                        const cy = y + d * ((j + 0.5) / lights - 0.5),
                            r = (0.17 * d) / lights;
                        quad(
                            0x443637,
                            [face, cy - r, sill + lh * 0.39],
                            [face, cy + r, sill + lh * 0.39],
                            [face, cy + r, sill + lh * 0.74],
                            [face, cy - r, sill + lh * 0.74]
                        );
                        box(wood, face, cy, sill + lh * 0.35, 0.93 * t, r * 2.48, t * 0.48);
                    }
                }
            }
            for (let i = 0; i <= bays; i++)
                for (const side of [-1, 1])
                    box(wood, x + (i / bays - 0.5) * (w - t * 0.63), y + side * d * 0.49, z, t, t * 1.31, h);
        }
        function hall(
            x: number,
            y: number,
            z: number,
            w: number,
            d: number,
            h: number,
            roof = red,
            body = chalk,
            bays = 3
        ) {
            const m = Math.min(w, d);
            box(body, x, y, z, w, d, h);
            if (fine) joinery(x, y, z, w, d, h, bays);
            eaves(x, y, z + h, w + 0.26 * m, d + 0.26 * m, 0.46 * m, roof, 0.78);
        }
        function hut(x: number, y: number, z: number, r: number, h: number, roof = red, body = chalk) {
            const tent = id === 'arena-moot';
            const roofType = tent ? 0 : count(501, 0, 3);
            const rise = r * (0.69 + 0.45 * sample(502));
            if (roofType === 1 || roofType === 2) {
                box(body, x, y, z, 1.82 * r, 1.59 * r, h);
                if (fine) joinery(x, y, z, 1.82 * r, 1.59 * r, h, r > 1.76 ? 3 : 1);
                eaves(x, y, z + h, r * 2.31, r * 2.06, rise, roof, roofType === 1 ? 0.77 : 0.42);
                return;
            }
            cone(body, x, y, z, r, h, 0.94 * r, 10);
            if (roofType === 3) {
                cone(roof, x, y, z + h, 1.24 * r, 0.4 * rise, 0.68 * r, 10);
                cone(body, x, y, z + h + 0.39 * rise, 0.65 * r, 0.29 * rise, 0.61 * r, 10);
                cone(roof, x, y, z + h + 0.67 * rise, 0.91 * r, 0.6 * rise, 0.12 * r, 10);
            } else cone(roof, x, y, z + h, r * 1.22, rise, r * 0.095, 10);
            if (!fine) return;
            const peak = z + h + rise * (roofType === 3 ? 1.27 : 1);
            const trim = tent ? 0x974b32 : wood;
            cone(trim, x, y, z, r * 1.03, h * 0.093, r * 1.04, 10);
            cone(trim, x, y, z + h * 0.925, r * 1.043, h * 0.075, r * 1.1, 10);
            if (tent) cone(body === red ? gold : red, x, y, z + h, r * 1.224, rise * 0.11, r * 1.108, 10);
            for (let j = 0; j < 10; j++) {
                const a = ((j + 0.5) * tau) / 10;
                const p = polar(x, y, z + h, 1.2 * r, a);
                const q = polar(
                    x,
                    y,
                    z + h + rise * (roofType === 3 ? 0.4 : 1),
                    r * (roofType === 3 ? 0.69 : 0.105),
                    a
                );
                line(tent ? stone : 0xd7a46c, p, q, 0.024 * r, 0.012 * r);
                if (tent) {
                    if (j % 2 === 0 && j !== 2) line(wood, p, polar(x, y, z, 1.41 * r, a), r * 0.016);
                } else {
                    line(wood, polar(x, y, z, r, a), polar(x, y, z + h, r * 0.94, a), 0.043 * r);
                    if (j === 2) continue;
                    const [fx, fy] = polar(x, y, z, 0.935 * r, a + PI / 10);
                    box(dark, fx, fy, z + h * 0.45, r * 0.269, 0.032 * r, h * 0.27, a - PI * 0.4);
                }
            }
            box(0x573727, x, y + r * 0.92, z, r * 0.55, r * 0.095, h * 0.77);
            box(0x38282a, x, y + r * 0.981, z, r * 0.36, r * 0.049, h * 0.64);
            box(trim, x, y + r, z + 0.74 * h, r * 0.72, r * 0.21, r * 0.071);
            cone(gold, x, y, peak, r * 0.102, r * 0.33, 0.019 * r, 6);
        }
        // Open timber deck. Thin inlaid strips keep the board pattern readable
        // from above without allocating six hidden faces for every plank.
        function pier(x: number, y: number, z: number, w: number, d: number, h: number, across = false) {
            box(wood, x, y, z, w, d, h);
            if (!fine) return;
            const span = across ? w : d,
                n = Math.max(3, round(span / 0.43));
            const at = (u: number, v: number) => pt(x + u * w, y + v * d, z + h + 0.015);
            for (let i = 0; i < n; i++) {
                const a = i / n - 0.5,
                    b = (i + 0.94) / n - 0.5;
                const ink = i % 4 === 0 ? 0xc08a52 : i % 3 === 0 ? 0xab6e40 : 0xb67d4f;
                if (across) quad(ink, at(a, -0.48), at(b, -0.48), at(b, 0.48), at(a, 0.48));
                else quad(ink, at(-0.48, a), at(0.48, a), at(0.48, b), at(-0.48, b));
            }
            for (const side of [-1, 1]) {
                const count = Math.max(2, Math.ceil(span / 2.2));
                for (let j = 0; j < count; j++) {
                    const f = 0.88 * (j / (count - 1) - 0.5);
                    const u = across ? x + f * w : x + side * w * 0.43,
                        v = across ? y + side * d * 0.43 : y + f * d;
                    cone(0x563630, u, v, z - 0.23, 0.12, h + 0.47, 0.115, 5);
                    cone(0xe0c195, u, v, z + h + 0.24, 0.117, 0.036, 0.1, 5);
                }
            }
        }
        function cargo(x: number, y: number, z: number, size: number, barrel = false) {
            if (!fine) return;
            const u = size;
            if (barrel) {
                cone(0xb37d48, x, y, z, 0.39 * u, 1.09 * u, 0.405 * u, 8);
                for (const t of [0.22, 0.85]) cone(0x543d37, x, y, z + t * u, 0.426 * u, 0.09 * u, 0.426 * u, 8);
                return;
            }
            box(0xc6945b, x, y, z, u, u * 0.87, u * 0.87);
            for (const s of [-1, 1]) box(0x88532e, x + s * 0.33 * u, y, z, u * 0.085, u * 0.91, u * 0.906);
            line(
                0x87552e,
                [x - 0.32 * u, y + 0.445 * u, z + 0.09 * u],
                [x + 0.32 * u, y + 0.445 * u, z + 0.78 * u],
                0.042 * u
            );
        }
        function rail(a: Pt, b: Pt, h: number, ink = wood) {
            const steps = Math.max(1, round(hypot(b[0] - a[0], b[1] - a[1]) / (h * 2.54)));
            for (let i = 0; i <= steps; i++) {
                const t = i / steps;
                box(
                    ink,
                    a[0] + (b[0] - a[0]) * t,
                    a[1] + (b[1] - a[1]) * t,
                    a[2] + (b[2] - a[2]) * t,
                    h * 0.17,
                    h * 0.17,
                    h * 1.11
                );
            }
            for (const r of fine ? [0.41, 1] : [1])
                line(ink, [a[0], a[1], a[2] + r * h], [b[0], b[1], b[2] + r * h], h * 0.068);
        }
        function crane(x: number, y: number, z: number, h: number, reach: number) {
            const head = x + reach;
            line(wood, [x, y, z], [x, y, z + h], 0.21, 0.14);
            line(wood, [x, y, z + h * 0.34], [head, y, z + h * 0.81], 0.15, 0.09);
            line(0xab713d, [x - 0.22 * reach, y, z + h * 0.88], [head, y, z + h * 0.81], 0.13);
            line(0x604333, [x, y, z + h], [head, y, z + h * 0.81], 0.048);
            line(0x543626, [head, y, z + h * 0.81], [head, y, z + h * 0.49], 0.055);
            if (!fine) return;
            line(0x543626, [x, y, z + h], [x - 0.22 * reach, y, z + h * 0.88], 0.045);
            cone(0x654439, x, y, z, 0.34, 0.58, 0.3, 8);
            for (const s of [-1, 1]) {
                line(wood, [x, y + 0.51 * s, z], [x, y, z + h * 0.35], 0.082);
                line(wood, [x, y + 0.52 * s, z], [x - 0.12 * reach, y, z + h * 0.88], 0.055);
            }
            for (const f of [0.31, 0.56, 0.87]) cone(gold, x, y, z + f * h, 0.229, 0.11, 0.228, 7);
            orb(gold, head, y, z + h * 0.8, 0.153);
            const drop = z + h * 0.49;
            line(0x4d392b, [head - 0.29, y, drop - 0.32], [head, y, drop], 0.032);
            line(0x4d392b, [head + 0.29, y, drop - 0.32], [head, y, drop], 0.032);
            cargo(head, y, drop - 0.87, 0.63);
        }
        // A continuous keel and paired bent ribs. A docked hull has no deck
        // until the planks are fitted: even the inside reads from above.
        function keel(x: number, y: number, z: number, w: number, l: number, stage: number, ink = red) {
            const n = fine ? 12 : 6;
            const top = (t: number) => z + 1.74 + 0.48 * t * t;
            const at = (t: number, side: number, s: number) => {
                const breadth = w * (1 - 0.936 * Math.pow(abs(t), 2.37)) * (0.052 + Math.sqrt(s) * 0.96);
                return pt(x + side * breadth, y + t * l, z + (top(t) - z) * s + 0.24 * t * t);
            };
            const tone = [0x673725, 0x995934, 0x63382a, 0xc38650];
            line(0x513428, [x, y - l, z], [x, y + l, z], 0.115);
            for (const side of [-1, 1]) {
                for (let j = 0; j <= n; j++) {
                    const t = (j * 2) / n - 1;
                    if (fine) {
                        const rib = (s: number) => at(t, side, s);
                        path(0xc08a54, 0.072, 4, rib);
                    }
                    if (j === n) break;
                    const u = t + 2 / n;
                    const plank = stage === 0 ? 1 : 4;
                    for (let k = 0; k < plank; k++) {
                        const one = k * 0.25,
                            two = one + 0.25;
                        quad(tone[k], at(t, side, one), at(u, side, one), at(u, side, two), at(t, side, two));
                    }
                    if (stage === 2)
                        quad(0xc79560, at(t, side, 0.93), at(u, side, 0.93), at(u, 0, 0.93), at(t, 0, 0.93));
                    if (stage || fine) line(stage ? ink : wood, at(t, side, 1), at(u, side, 1), 0.078);
                }
                line(0x75402a, [x, y + side * l, z], [x, y + side * l * 1.036, z + 2.95], 0.14, 0.074);
            }
            if (stage < 2) return;
            const mast = z + 5.74;
            line(wood, [x, y + 0.48, z + 1.58], [x, y + 0.48, mast], 0.119, 0.061);
            box(0x784932, x, y - l * 0.38, z + 1.55, 1.48 * w, 0.54 * l, 0.63);
            eaves(x, y - l * 0.38, z + 2.18, 1.61 * w, 0.64 * l, 0.56, ink);
            if (!fine) return;
            for (const s of [-1, 1]) {
                line(0x57433a, [x, y + 0.48, mast], [x, y + s * l * 0.99, z + 2.64], 0.038);
                line(0x62412c, [x, y + 0.48, mast - 0.44], [x + s * w, y + 0.41, z + 1.85], 0.038);
            }
            line(0x603e2a, [x - w, y + 0.48, mast - 0.89], [x + w, y + 0.48, mast - 0.89], 0.081);
            for (let j = 0; j < 7; j++)
                box(j % 3 ? chalk : ink, x + (j - 3) * w * 0.28, y + 0.43, mast - 1.14, 0.26 * w, 0.24, 0.25);
            tri(ink, [x, y + 0.48, mast], [x, y + 0.48, mast - 0.48], [x + 1.29, y + 0.34, mast - 0.14]);
        }

        function wheel(x: number, y: number, z: number, r: number, ink = wood, blades = false) {
            const edge = (a: number, reach = 1, off = 0) =>
                pt(x + r * cos(a) * reach, y + r * off, z + r * sin(a) * reach);
            const count = blades ? 4 : 8;
            const center = pt(x, y, z);
            if (!blades) {
                for (const side of fine ? [-0.159, 0.159] : [0])
                    path(ink, r * 0.069, n + 4, (t) => edge(t * tau, 1, side));
            }
            for (let j = 0; j < count; j++) {
                const a = (j * tau) / count + phase + 0.14 * x;
                line(ink, center, edge(a), 0.042 * r);
                if (blades) {
                    const point = (s: number, t: number) =>
                        pt(x + r * (cos(a) * s - sin(a) * t), y + t * 0.23 * r, z + r * (sin(a) * s + cos(a) * t));
                    const low = 0.24,
                        high = 1.01,
                        top = 0.22;
                    quad(chalk, point(low, 0), point(high, 0), point(high, top), point(low, top));
                    if (fine) {
                        for (let i = 0; i < 6; i++) {
                            const s = low + ((high - low) * i) / 5;
                            line(i === 5 ? red : 0xb18f63, point(s, 0), point(s, top + 0.019), r * 0.012);
                        }
                        line(wood, point(low, top), point(high, top), r * 0.012);
                        quad(red, point(0.888, 0), point(0.951, 0), point(0.951, top), point(0.888, top));
                    }
                } else {
                    const a0 = edge(a, 1.087, -0.228),
                        a1 = edge(a, 0.77, -0.228);
                    const a2 = edge(a, 0.77, 0.228),
                        a3 = edge(a, 1.087, 0.228);
                    quad(0xa25837, a0, a1, a2, a3);
                    if (fine) line(wood, a0, a3, r * 0.038);
                }
            }
            line(ink, [x, y - r * 0.31, z], [x, y + r * 0.238, z], 0.088 * r);
            orb(gold, x, y + 0.21 * r, z, 0.121 * r);
        }
        function stairs(x: number, y: number, z: number, w: number, len: number, h: number, k: number) {
            for (let i = 0; i < k; i++)
                box(i % 2 ? stone : chalk, x, y + (len * (i + 0.5)) / k, z, w, abs(len) / k + 0.02, h * (1 - i / k));
        }
        // A pair of fluted valves sharing the same hinge. Each fan narrows towards
        // the join and rolls over at the lip, so the underside reads from behind.
        function shell(x: number, y: number, z: number, r: number, col: number) {
            const flutes = count(431, 10, 15),
                slices = flutes * (fine ? 4 : 2);
            const bands = fine ? 9 : 5;
            const opening = 1.57 + sample(438) * 0.52;
            const spread = 1.24 + 0.13 * jitter(441);
            const nacre = [0x644268, 0x966495, 0xc999a0, 0xe2bcb6, 0xf6dfc3, 0xfaf0de];
            for (const upper of [false, true]) {
                const tilt = upper ? opening : 0.008;
                const valve = (i: number, t: number, back = false): Pt => {
                    const u = i / slices,
                        theta = (u - 0.5) * 2 * spread;
                    const groove = 0.5 + 0.5 * cos(tau * u * flutes);
                    const tip = (1.461 - 0.26 * theta * theta + 0.048 * sin(5 * theta + phase)) * (1 - 0.049 * groove);
                    const across = t * 1.08 * sin(theta) * tip;
                    const length = t * tip * cos(theta);
                    const bowl = (0.405 * sin(PI * t) ** 0.91 + 0.044 * cos(13 * t) - 0.085 * t) * cos(theta * 0.789);
                    const shell = bowl + (back ? 0.063 : 0) + t * 0.097 * (1 - groove);
                    const rise = (upper ? 1 : -1) * shell;
                    const width = (upper ? 0.95 : 1) * across;
                    return pt(
                        x + r * width,
                        y + r * (length * cos(tilt) - rise * sin(tilt) - 0.436),
                        z + r * (0.351 + length * sin(tilt) + rise * cos(tilt))
                    );
                };
                for (let i = 0; i < slices; i++) {
                    for (let j = 0; j < bands; j++) {
                        const t = j / bands,
                            q = (j + 1) / bands;
                        const ridge = i % (fine ? 4 : 2) === 0;
                        const index = Math.min(5, Math.floor(t * 4.67) + (ridge ? 0 : 1));
                        const hue = j === bands - 1 ? (ridge ? col : 0xf2d295) : nacre[index];
                        const a = valve(i, t),
                            b = valve(i + 1, t),
                            c = valve(i + 1, q),
                            d = valve(i, q);
                        if (upper) quad(hue, d, c, b, a);
                        else quad(hue, a, b, c, d);
                        const under = ridge ? 0x604273 : j % 3 ? col : 0x88658c;
                        const l = valve(i, t, true),
                            m = valve(i + 1, t, true),
                            n = valve(i + 1, q, true),
                            o = valve(i, q, true);
                        if (upper) quad(under, l, m, n, o);
                        else quad(under, o, n, m, l);
                        if (j === bands - 1) quad(0xffdeab, d, c, n, o);
                        if (i === 0) quad(col, a, d, o, l);
                        if (i === slices - 1) quad(col, b, m, n, c);
                    }
                }
            }
            // The pearl rests in the lower cup. Its highlights follow the curvature
            // rather than the angular seam of the two valves.
            const rings = fine ? 14 : 8,
                steps = fine ? 28 : 15;
            const px = x + 0.028 * r * jitter(53),
                py = y + 0.207 * r,
                pz = z + 0.333 * r;
            const pearl = (lat: number, lon: number): Pt => {
                const a = PI * (lat / rings - 0.5);
                return polar(px, py, pz + 0.358 * r * sin(a), 0.358 * r * cos(a), (tau * lon) / steps);
            };
            const glow = [0x49618f, 0x65b7c6, 0x7dd6d5, 0xafeae5, 0xdef8f4, 0xfff9dd, 0xfffefa];
            for (let i = 0; i < steps; i++)
                for (let j = 0; j < rings; j++) {
                    const light = 0.029 * sin(2.34 * j + phase) + 0.17 * cos((tau * i) / steps + 2.09);
                    const k = Math.min(6, Math.max(0, Math.floor((j / rings + light) * 6.68)));
                    quad(glow[k], pearl(j, i), pearl(j, i + 1), pearl(j + 1, i + 1), pearl(j + 1, i));
                }
            if (fine)
                for (const s of [-1, 1]) {
                    for (let i = 0; i < 6; i++) {
                        const t = i / 5;
                        orb(
                            i % 3 ? 0xf5e4cf : 0x84bbb9,
                            x + s * r * (0.51 + 0.38 * t),
                            y + r * (0.312 - 0.33 * t),
                            z + r * (0.175 + 0.14 * t + 0.053 * jitter(i)),
                            r * (0.078 - 0.032 * t)
                        );
                    }
                }
        }
        function boat(x: number, y: number, z: number, r: number, roof?: number) {
            // Sections taper to a stem at each end. The upper two strakes meet
            // at a raised prow and leave a flat, usable deck between them.
            place(
                x,
                y,
                z,
                0,
                () => {
                    const sections = fine ? 12 : 6;
                    const half = (t: number) => 0.042 + 0.357 * (1 - t * t);
                    const gunwale = (t: number, side: number, lift = 0, w = 1) =>
                        pt(t, side * w * half(t), 0.463 + lift + 0.123 * t * t);
                    for (let i = 0; i < sections; i++) {
                        const a = (i * 2) / sections - 1,
                            b = ((i + 1) * 2) / sections - 1;
                        for (const side of [-1, 1]) {
                            const lip = (t: number) => gunwale(t, side);
                            const strake = (t: number) => gunwale(t, side, -0.101, 1.004);
                            const beam = (t: number) => pt(t * 0.827, 0.51 * side * half(t), 0.015 + 0.083 * t * t);
                            quad(wood, beam(a), beam(b), strake(b), strake(a));
                            quad(0xd19a5c, strake(a), strake(b), lip(b), lip(a));
                            if (fine) line(0x552f25, lip(a), lip(b), 0.019);
                        }
                        quad(i % 2 ? 0xbb7540 : 0xb06b37, gunwale(a, -1), gunwale(a, 1), gunwale(b, 1), gunwale(b, -1));
                        if (fine && i % 2) line(wood, gunwale(a, -1), gunwale(a, 1), 0.025);
                    }
                    if (roof) {
                        if (fine)
                            for (const u of [-0.45, 0, 0.45])
                                for (const v of [-0.23, 0.23]) box(wood, u, v, 0.46, 0.043, 0.043, 0.3);
                        eaves(0, 0, 0.722, 1.208, 0.687, 0.235, roof, 0.89);
                    } else {
                        line(dark, [0, 0, 0.46], [0, 0, 1.44], 0.037, 0.024);
                        line(wood, [-0.46, 0, 1.286], [0.44, 0, 1.286], 0.027);
                        quad(chalk, [-0.41, 0, 1.261], [0.41, 0, 1.261], [0.352, 0.123, 0.657], [-0.352, 0.123, 0.657]);
                        if (fine) for (const s of [-1, 1]) line(wood, [0, 0, 1.39], [s * 0.95, 0, 0.557], 0.012);
                    }
                },
                r
            );
        }
        function pool(x: number, y: number, z: number, r: number, ink = water, aspect = 1) {
            cone(chalk, x, y, z, r, 0.33, r, n, aspect);
            cone(ink, x, y, z + 0.33, r * 0.87, 0.08, r * 0.87, n, aspect);
        }
        // Shared scalloped shore. Sampling the rim once keeps the lowest stone,
        // the overhang and the waterline joined, even along the irregular edges.
        function basin(
            x: number,
            y: number,
            r: number,
            aspect: number,
            height: number,
            phase: number,
            ink: number,
            karst = false
        ) {
            const count = fine ? 32 : 13;
            function ptAt(j: number, t: number, z: number) {
                const a = (j * tau) / count;
                const bend = 0.083 * sin(3 * a + phase) + 0.054 * cos(5 * a - phase) + 0.045 * cos(9 * a + 2 * phase);
                return polar(x + 0.19 * sin(2 * a + phase), y, z, r * t * (1 + bend), a, r * aspect * t * (1 + bend));
            }
            const edge = karst ? 0x967d66 : 0xe2c59a;
            const bank = karst ? 0x755f56 : 0x9e7854;
            const bankH = height * (karst ? 0.64 : 0.87);
            for (let j = 0; j < count; j++) {
                const pair = (scale: number, z: number) => [ptAt(j, scale, z), ptAt(j + 1, scale, z)];
                const [a, b] = pair(1.07, 0),
                    [c, d] = pair(0.99, bankH),
                    [e, f] = pair(1.02, height);
                const [g, h] = pair(0.935, height - 0.014),
                    [i, k] = pair(0.857, height - 0.06);
                const [m, l] = pair(0.64, height - 0.065);
                quad(bank, a, b, d, c);
                quad(j % 4 === 0 ? edge : karst ? grey : stone, c, d, f, e);
                quad(karst ? edge : chalk, e, f, h, g);
                quad(karst ? teal : 0xa6dfc6, g, h, k, i);
                quad(karst ? 0x2a7484 : ink, i, k, l, m);
                tri(ink, m, l, pt(x, y, height - 0.065));
            }
            if (fine) {
                streak(karst ? 0x538a94 : foam, 0.047, (t) => ptAt((0.2 + 0.25 * t) * count, 0.77, height + 0.012));
                streak(karst ? 0x69acac : foam, 0.03, (t) => ptAt((0.24 + 0.16 * t) * count, 0.72, height + 0.017));
            }
        }
        // Two families of joints break a length of bedrock into tilted sheets.
        // Common sections keep adjacent weathered faces closed even under an overhang.
        function crag(
            x: number,
            y: number,
            z: number,
            r: number,
            h: number,
            key: number,
            colors: number[],
            lean = 0,
            aspect = 0.72
        ) {
            const n = fine ? 8 : 6;
            const turn = phase + 1.83 * key;
            const end = 0.12 + 0.68 * sample(811 + key);
            const tilt = 0.36 * jitter(key + 818);
            const section = (t: number, k: number, w: number): Pt[] =>
                Array.from({ length: n }, (_, i) => {
                    const a = turn + (tau * (i + 0.226 * jitter(i + key + 11))) / n;
                    const side = r * w * (0.83 + 0.25 * sample(key + i + 3) + 0.117 * jitter(k * 94 + i + key));
                    const dx = side * cos(a),
                        dy = side * sin(a) * aspect;
                    return [
                        x + lean * t + dx,
                        y + dy + t * tilt * r,
                        z + h * t + (0.25 * dx + 0.43 * dy) * tilt + 0.068 * h * jitter(key + i * 15 + k)
                    ];
                });
            let from = section(0, 0, 1.13);
            const planes = fine ? [0.175, 0.41, 0.487, 0.75, 1] : [0.43, 1];
            for (const [k, t] of planes.entries()) {
                const to = section(t, k + 1, 1 - (1 - end) * t * t + (k === 2 ? 0.071 : -0.032));
                for (let j = 0; j < n; j++) {
                    const next = (j + 1) % n;
                    const ink =
                        colors[
                            Math.min(
                                colors.length - 1,
                                Math.floor((0.584 * t + 0.416 * sample(key + 9 * j + 13 * k)) * colors.length)
                            )
                        ];
                    quad(ink, from[j], from[next], to[next], to[j]);
                    if (t === 1 && j > 0 && next) tri(colors[colors.length - 1], to[0], to[j], to[next]);
                    if (!k && j > 0 && next && z > 0) tri(ink, from[0], from[next], from[j]);
                }
                from = to;
            }
        }
        function rock(ink: number, x: number, y: number, z: number, r: number, h: number, lean = 0) {
            const sides = fine ? 7 : 5;
            cone(ink, x, y, z, r, h * 0.74, r * 0.68, sides, 0.86, lean, 0);
            cone(ink, x + lean, y, z + h * 0.74, r * 0.68, h * 0.26, r * 0.25, sides, 0.86, 0.24 * lean, 0.16 * r);
        }
        // Parameterised strips let fine membranes share their edges and lighting.
        function sheet(ink: number, steps: number, across: number, p: (t: number, s: number) => Pt) {
            let prior: Pt[] = [];
            for (let i = 0; i <= steps; i++) {
                const next: Pt[] = [];
                for (let j = 0; j <= across; j++) {
                    next.push(p(i / steps, j / across));
                    if (i && j) quad(ink, prior[j - 1], next[j - 1], next[j], prior[j]);
                }
                prior = next;
            }
        }
        // Dense, irregular sprays of leaves. Darker lower leaves provide
        // depth at world scale; the upper rim breaks up at street scale.
        // A plate has a continuous crown, eroded bedding planes and a broken
        // underside. Attachments sample the same crown as the mesh.
        function plateau(
            rx: number,
            ry: number,
            depth: number,
            key: number,
            green: boolean,
            splinter = false,
            bank?: (x: number, y: number, h: number) => number
        ) {
            const shift = phase + sample(key + 30) * tau;
            const rough = (a: number) =>
                0.104 * sin(a * 3 + shift) +
                0.067 * cos(5 * a - shift * 2) +
                0.039 * sin(11 * a + shift) +
                0.034 * cos(14 * a - 1.16);
            const facet = (a: number) => Math.abs(cos(a * 4.5 + shift)) ** 0.29 - 0.843;
            const ledge = (a: number, r: number, t: number): Pt => {
                const lobe = r * (1 + rough(a) + 0.291 * facet(a));
                const x = lobe * rx * cos(a),
                    y = lobe * ry * sin(a);
                const dip = 0.081 * x + 0.054 * y * sin(shift);
                const frost = 0.124 * cos(a * 2.0 - shift) + 0.091 * sin(a * 6 + 1.7) + rough(a) * 0.191;
                const h = (dip + Math.min(1, depth) * frost * r) * (0.92 + 0.08 * t);
                return [x, y, bank ? bank(x, y, h) : h];
            };
            const radius = (a: number, r: number) => ledge(a, r, 1);
            const segments = fine ? (splinter ? 11 : bank ? 93 : 53) : 13;
            const dye = green ? [0x1c3a46, 0x48535b, 0x948477, 0x81916b] : [0x473c3e, 0x755246, 0xbe8555, 0xeece92];
            // Layer thickness varies at each fracture, while the rim stays
            // welded to the top edge, including where roots emerge.
            sheet(dye[1], segments, fine && !splinter ? 17 : 5, (t, s) => {
                const a = t * tau;
                const bend = 0.49 * cos(a * 5 + shift) + 0.21 * sin(a * 13 + shift * 2);
                const p = s + (0.036 * sin(a * 4 - s * 3 + shift) + 0.028 * bend) * Math.sin(s * PI);
                const fracture = 0.039 * cos(39 * p + shift) + 0.052 * sin(19 * p) + 0.021 * sin(73 * p + shift);
                const chips = 0.141 * facet(a) + 0.031 * cos(a * 9 + 5.61 * s) + 0.041 * sin(a * 17 - p * 6);
                const r = s ** 0.621 + Math.sin(s * PI) * (0.192 + 0.154 * bend + chips + fracture);
                const [x, y, z] = ledge(a, r, s);
                const lateral = (1 - s) * 0.241;
                const edge = 0.21 + 0.596 * s + 0.081 * cos(a + 2.61) + 0.94 * fracture + 0.81 * chips + 0.19 * bend;
                const shale = mix(dye[0], dye[1], 0.35 + edge);
                const color = mix(mix(shale, dye[2], edge), dye[3], s ** 9 * 0.614);
                return wash(
                    [
                        x + rx * lateral * sin(shift),
                        y + ry * lateral * cos(shift),
                        z - depth * (1 - s) * (1 + 0.26 * Math.sin(PI * s) * bend)
                    ],
                    color
                );
            });
            const vein = sample(key + 291) * 8;
            const top = (a: number, r: number): Pt => {
                const [x, y, z] = radius(a, r);
                const drift =
                    0.172 * sin(4 * x + vein - y * 1.77) +
                    0.146 * cos(4.61 * y + shift) +
                    0.081 * sin(8.3 * x + 6.35 * y);
                const stone = 0.38 + 0.268 * r + 0.24 * sin(2.44 * x + y * 0.71 + shift) + 0.376 * drift;
                const bump = (bank ? 0 : green ? 0.038 : 0.13) * depth * (0.17 + Math.abs(drift)) * (1 - r * r);
                if (!green && !splinter) {
                    // Cross-beds and short wind-scoured seams share the rock field
                    // of the surrounding gorge. Fade displacement to zero at the rim.
                    const bed = fracture(2.72 * x + 0.39 * y + vein, 1.16 * y - 0.313 * x);
                    const shear = fracture(3.27 * y - 1.154 * x + shift, 1.807 * x + 0.23 * y);
                    const joint = Math.max(0, 1 - 4.19 * abs(shear + 0.427 * bed)) ** 2;
                    const chip = Math.min(1, rx) * (0.129 * bed + 0.077 * shear - 0.137 * joint);
                    const topZ = z + 0.51 * bump + chip * Math.max(0, 1 - r * r);
                    const sandstone = mix(
                        0x855739,
                        0xedce92,
                        0.249 + 0.571 * stone + 0.264 * bed + 0.157 * shear - 0.352 * joint
                    );
                    return wash([x, y, topZ], mix(sandstone, dye[2], r ** 8 * 0.516));
                }
                const ink = green ? mix(0x32554e, 0x95ae5d, stone) : mix(0x925f43, 0xf2d899, stone + 0.144);
                return wash([x, y, z + bump], mix(ink, dye[2], r ** 8 * 0.66));
            };
            const rings = fine && !splinter ? (bank ? 31 : green ? 9 : 21) : 2;
            sheet(dye[2], segments, rings, (t, r) => top(t * tau, r));
            return top;
        }

        function copse(p: Pt, height: number, ink: number, key: number) {
            const [x, y, z] = p;
            const dx = jitter(key + 17) * height * 0.198,
                dy = jitter(key + 269) * height * 0.065;
            const root = pt(x, y, z - 0.17 * height),
                tip = pt(x + dx, y + dy, z + 0.86 * height);
            line(0x47362b, root, tip, 0.055 * height, 0.023 * height);
            const leaves = fine ? 4 : 2;
            for (let i = 0; i < leaves; i++) {
                const a = i * 2.39 + phase;
                const r = height * (0.19 + 0.173 * sample(key + 318 + i));
                const u = x + dx + r * cos(a) * 0.78,
                    v = y + dy + r * sin(a) * 0.73;
                const tone = mix(ink, 0xb2b359, 0.45 * sample(key + 91 + i));
                foliage(u, v, z + height * (0.614 + i * 0.111), r, r * 0.923, tone, key + 41 * i, false);
            }
        }

        function mist(p: Pt, r: number, h: number, color: number, alpha: number) {
            const [x, y, z] = p;
            for (const a of [phase, phase + 1.57]) {
                const center = wash(pt(x, y, z), color, alpha);
                const edge = (i: number) => {
                    const t = i * PI * 0.25;
                    return wash(pt(x + r * cos(t) * cos(a), y + r * cos(t) * sin(a), z + h * sin(t)), color, 0);
                };
                for (let i = 0; i < 8; i++) tri(color, center, edge(i), edge(i + 1));
            }
        }

        function spume(x: number, y: number, r: number, key: number) {
            // Rings open downwind. The outer crests are broken up by local
            // eddies and fade straight into the water sampled at the foot.
            for (let j = 0; j < (fine ? 15 : 4); j++) {
                const a = phase + 2.399 * j;
                const span = 0.543 + 1.483 * sample(72 + j + key);
                const radius = r * (0.331 + 0.879 * sample(j + 795 + key));
                sheet(0xdafffd, fine ? 19 : 8, 2, (t, s) => {
                    const b = a + span * t;
                    const f = sin(PI * t);
                    const spread = radius + 0.076 * cos(b * 9 + phase) + 0.044 * sin(b * 17 + j);
                    const w = spread + (s - 0.42) * (0.042 + 0.219 * sample(365 + j)) * f;
                    const p = polar(x, y, 0.062 + 0.021 * cos(b * 7) + 0.011 * j, w, b, w * 0.78);
                    return wash(p, 0xc8fff4, f * (s === 0.5 ? 0.71 : 0));
                });
            }
            for (let j = 0; j < (fine ? 76 : 7); j++) {
                const a = phase + j * 2.399;
                const s = sample(482 + key + j),
                    b = r * (0.16 + 0.58 * s);
                const h = 0.061 + 0.743 * sample(j + key + 38) * b;
                const center = polar(x, y, h, b, a, b * 0.671);
                const rad = 0.126 + 0.42 * sample(j + key + 624);
                mist(center, rad, rad * 0.76, j % 3 ? 0xd5fffc : 0x7be6f6, 0.382);
                if (j % 2 === 0)
                    mist(polar(x, y, h * 1.41 + 0.118, b * 1.2, a, b * 0.81), 0.042, 0.085, 0xf3fff6, 0.798);
            }
        }

        function foliage(
            x: number,
            y: number,
            z: number,
            r: number,
            h: number,
            ink: number,
            key: number,
            full: boolean
        ) {
            const n = full ? 11 : 7;
            const start = phase + sample(key + 123) * tau;
            const heart = wash(pt(x, y, z - h * 0.816), mix(ink, 0x362436, 0.59));
            const tip = wash(pt(x + r * 0.091, y - h * 0.069, z + h), mix(ink, 0xffe68b, 0.495));
            const belt: Pt[] = [],
                cap: Pt[] = [];
            for (let j = 0; j < n; j++) {
                const a = start + ((j + 0.128 * jitter(key + j + 130)) * tau) / n;
                const span = r * (0.64 + 0.521 * sample(key + 27 + j));
                const high = 0.186 * jitter(key + j + 11),
                    bright = 0.076 + 0.195 * cos(a + 1.26);
                const leaf = mix(ink, 0x240e2a, 0.411 + 0.277 * high - bright);
                belt.push(wash(polar(x, y, z + high * h, span, a, span * 0.83), leaf));
                if (full)
                    cap.push(
                        wash(
                            polar(x, y, z + h * (0.48 + 0.29 * sample(key + 71 + j)), span * 0.759, a + 0.262),
                            mix(ink, 0xffe391, bright + 0.18)
                        )
                    );
            }
            for (let j = 0; j < n; j++) {
                const k = (j + 1) % n;
                tri(ink, heart, belt[k], belt[j]);
                if (full) {
                    quad(ink, belt[j], belt[k], cap[k], cap[j]);
                    tri(ink, cap[j], cap[k], tip);
                    const a = start + (tau * j) / n;
                    const [u, v, w] = cap[j];
                    const leaf = wash(
                        pt(u + 0.37 * r * cos(a), v + 0.371 * r * sin(a), w + h * 0.287),
                        mix(ink, 0xffeda8, 0.55)
                    );
                    tri(ink, cap[j], leaf, belt[j]);
                    tri(ink, cap[j], cap[k], leaf);
                } else tri(ink, belt[j], belt[k], tip);
            }
        }
        function amberTree(mature: boolean) {
            const full = fine && mature;
            const bark = 0x623534;
            const x = 0.087 * jitter(201),
                y = 0.071 * jitter(162);
            const top = 0.914 + 0.24 * sample(37);
            const ink = mature
                ? [0xce681f, 0xe39f30, 0xcd5121, 0xc06227][count(31, 0, 3)]
                : [0x4f7847, 0xaf5f2c, 0x326658, 0xcb8a28, 0x7d9138, 0xd29134][count(19, 0, 5)];
            const axis = (t: number): Pt => [x * t + 0.036 * sin(t * 5.3), y * t + 0.032 * sin(t * 3.2), top * t];
            const trunk = (u: number, v: number) => line(bark, axis(u), axis(v), 0.073 - 0.064 * u, 0.072 - 0.064 * v);
            trunk(-0.28, 0.37);
            trunk(0.357, 0.667);
            trunk(0.654, 0.974);
            const boughs = full ? 8 : 5;
            for (let j = 0; j < boughs; j++) {
                const key = 233 * j;
                const a = phase + j * 2.401 + 0.196 * jitter(key + 102);
                const t = 0.351 + (j * 0.514) / boughs + 0.076 * sample(j + 18);
                const v = 0.234 + 0.193 * sample(j + 8);
                const origin = axis(t);
                const joint = polar(origin[0], origin[1], t * top + 0.087, v * 0.64, a + 0.291);
                const end = polar(origin[0], origin[1], top * (t + 0.211) + 0.196 * sample(key + 221), v, a);
                if (full) {
                    line(bark, origin, joint, 0.039, 0.03);
                    line(bark, joint, end, 0.033, 0.008);
                    const spur = polar(joint[0], joint[1], end[2] - 0.031, v * 0.59, a + 1.38);
                    line(bark, joint, spur, 0.021, 0.007);
                    foliage(...spur, 0.128, 0.106, mix(ink, 0xffce48, 0.154), key + 423, false);
                    const foot = polar(0, 0, -0.087, 0.324 + 0.143 * sample(47 + j), a);
                    line(0x543632, axis(0.199), foot, 0.046, 0.013);
                } else line(bark, origin, end, 0.041, 0.008);
                const leaf = mix(ink, j % 2 === 0 ? 0xa54429 : 0xffbf37, 0.37 * sample(key + 294));
                const r = 0.169 + 0.103 * sample(j + 67);
                foliage(...end, r, 0.162 + 0.068 * sample(624 + j), leaf, key + 48, full);
                if (full && j % 2 === 0) {
                    // Translucent flow encasing a branch and forming a pendant tear.
                    const [cx, cy, cz] = joint;
                    const len = 0.16 + 0.243 * sample(723 + j);
                    sheet(0xf99029, 9, 5, (s, f) => {
                        const w = 0.038 * (0.4 + f + Math.sin(2.6 * PI * f) * 0.26);
                        return wash(
                            polar(cx, cy, cz - (1 - f) * len, w, s * tau),
                            mix(0xff9e21, 0xffe06d, 0.48 + 0.45 * cos(s * tau)),
                            0.708
                        );
                    });
                }
            }
            foliage(...axis(0.967), 0.256, 0.249, mix(ink, 0xffac35, 0.186), 487, full);
            if (mature)
                sheet(0xc16425, full ? 15 : 8, full ? 8 : 3, (s, t) => {
                    const a = tau * s;
                    const [u, v, z] = axis(t * 0.692 - 0.083);
                    const r = (0.149 - 0.108 * t) * (1 + 0.146 * sin(7 * a + t * 4));
                    const shade = 0.343 + 0.27 * sin(a + 0.47) + 0.14 * cos(7 * a + 2.6 * t) + 0.206 * t;
                    return wash(polar(u, v, z, r, a), mix(0x942b13, 0xffc427, shade), 0.849 - 0.129 * t);
                });
        }
        function medusa(x: number, y: number, z: number, r: number, crown = 0.71) {
            const large = fine && r > 3,
                near = fine && r > 0.5;
            const segments = large ? 160 : near ? 52 : 16;
            const pulse = 0.11 * cos(phase + y * 1.57);
            const height = 0.38 + 0.405 * crown + pulse;
            const petals = sample(93) < 0.51 ? 12 : 16;
            const curl = phase + x + y;
            const light = 0xbffff9,
                dark = 0x25366e;
            const color = sample(108) < 0.52 ? 0x3fbcda : 0x6292df;
            const flow = phase * 0.61 + 0.684;
            const reach = Math.min(z * 0.917, r * 1.79);
            const drift = (a: number, t: number, radial: number, h: number): Pt => {
                const sway = t * t * (0.95 + sin(a * 3 + curl) * 0.21);
                const wave = (angle: number) =>
                    0.096 * t * sin(9.27 * t + a + angle) + 0.041 * t * cos(17.7 * t + 2 * a - angle);
                return pt(
                    x + r * (radial * cos(a) + wave(1) + sway * cos(flow)),
                    y + r * (radial * sin(a) + wave(3) + sway * sin(flow)),
                    z - t * h
                );
            };
            // Long oral arms have folded margins, shorter radial tentacles stay nearly threadlike.
            const oral = large ? 8 : near ? 5 : 3;
            for (let i = 0; i < oral; i++) {
                const a = curl + (tau * i) / oral;
                const len = reach * (0.696 + 0.169 * cos(i * 2.7 + phase));
                sheet(0x8887cd, large ? 97 : near ? 27 : 6, large ? 7 : near ? 3 : 1, (t, s) => {
                    const q = 2 * s - 1;
                    const flap = 1.18 * t + 0.356 * sin(8.37 * t + 2.2 * i) + 0.18 * sin(20 * t + curl);
                    const spiral = a + 0.43 * flap;
                    const w = (0.121 + 0.04 * cos(t * 11.62 + a)) * (0.11 + Math.pow(1 - t, 0.48));
                    const p = drift(spiral, t, 0.128 + 0.2 * t + 0.091 * sin(7 * t + a), len);
                    const axis = spiral + flap + 0.72;
                    const scallop = q * q * w * (0.41 * sin(42 * t + 7 * s + a) + 0.12 * sin(127 * t + phase));
                    p[0] += r * (w * q * cos(axis) - scallop * sin(axis));
                    p[1] += r * (w * q * sin(axis) + scallop * cos(axis));
                    p[2] += r * 0.046 * q * q * sin(26 * t + i);
                    const ink = mix(
                        mix(0x57468c, 0xb390c0, 0.56 + 0.4 * sin(flap * 2.16 + q * 2)),
                        0xb9fff5,
                        q * q * (1 - 0.487 * t)
                    );
                    return wash(p, ink, 0.84 - 0.27 * t);
                });
            }
            const strands = large ? 62 : near ? 19 : 7;
            for (let i = 0; i < strands; i++) {
                const a = (tau * i) / strands + curl;
                const length = reach * (0.324 + 0.646 * sample(i + 54));
                const radius = 0.712 + 0.247 * sample(i + 437);
                const ink = i % 3 ? mix(0x5477cc, 0x68f4f3, sample(37 + i)) : 0xf6bddd;
                const width = (large ? 0.0024 : near ? 0.0062 : 0.023) * (0.72 + 1.07 * sample(i + 31));
                sheet(ink, large ? 71 : near ? 18 : 5, 1, (t, s) => {
                    const bend = 0.088 * sin(8 * t + a * 2.21) + 0.067 * cos(11.1 * t + a);
                    const p = drift(a + t * 0.19 + t * bend, t, radius - 0.108 * t + bend * t, length);
                    const d = r * width * (s - 0.5) * 2 * (1 - 0.77 * t);
                    p[0] += d * cos(curl + i);
                    p[1] += d * sin(curl + i);
                    p[2] += d * 0.37;
                    return wash(p, mix(ink, light, Math.pow(0.5 + 0.5 * sin(40 * t + 4 * a), 8)), 0.92 - 0.56 * t * t);
                });
            }
            // The veins, internal organs, fringe and outer membrane all follow the same bell.
            function bell(a: number, t: number, bias = 0) {
                const b = 1.68 * t;
                const lobe = cos(petals * a + curl + 0.42 * sin(3 * a + 0.44));
                const rim = t ** 5;
                const rad =
                    (1 + 0.018 * cos(5 * a + phase) + 0.018 * cos(3 * a - curl) + 0.021 * rim * lobe) * sin(b) + bias;
                const h = height * cos(b) + rim * (0.054 * lobe + 0.037 * cos(3 * a + phase) + 0.013 * cos(37 * a));
                const p = polar(
                    x + r * 0.113 * cos(flow) * cos(b),
                    y + r * 0.113 * sin(flow) * cos(b),
                    z + r * (h + bias),
                    r * rad,
                    a
                );
                p[2] += r * rad * (0.106 * sin(flow + a) + 0.04 * sin(3 * a + phase));
                return p;
            }
            if (near) {
                sheet(0x475491, segments / 2, 7, (u, t) => {
                    const a = u * tau;
                    const p = bell(a, 0.69 * t);
                    p[0] = x + 0.81 * (p[0] - x);
                    p[1] = y + 0.81 * (p[1] - y);
                    p[2] -= r * (0.092 + 0.058 * cos(8 * a) * t);
                    return wash(
                        p,
                        mix(0xe59be1, 0x322c78, 0.5 * t + 0.28 - 0.28 * sin(4 * a + curl)),
                        0.929 * (1 - t ** 4)
                    );
                });
                for (let j = 0; j < 4; j++) {
                    const a = curl + (j * PI) / 2;
                    sheet(0xbff9fc, large ? 54 : 21, large ? 5 : 2, (t, s) => {
                        const q = 0.31 + 5.68 * t,
                            d = (s - 0.5) * 0.064;
                        const theta = a + (0.558 + d) * sin(q),
                            rad = 0.188 + (0.134 + d) * cos(q);
                        const p = bell(theta, rad, -0.047);
                        return wash(p, mix(0xb07ace, 0xfcf5db, Math.pow(sin(PI * s), 0.69)), 0.84);
                    });
                }
            }
            sheet(color, segments, large ? 26 : near ? 11 : 4, (u, t) => {
                const a = u * tau;
                const fibre = 0.5 + 0.5 * sin(a * petals + curl + 0.61 * sin(t * 6 + a * 3));
                const gleam = Math.max(0, sin(t * PI) * cos(a + 0.91)) ** 3;
                const band = 0.382 + 0.401 * cos(1.38 * t) + 0.132 * fibre + 0.081 * sin(a * 7.1) * t;
                const edge = Math.exp(-((t - 0.91) ** 2) * 165);
                let ink = mix(dark, color, band);
                ink = mix(ink, light, 0.25 * (1 - t) + 0.54 * gleam + 0.49 * edge + 0.091 * fibre);
                return wash(bell(a, t), ink, 0.372 + 0.141 * gleam + 0.113 * fibre + 0.348 * t * t);
            });
            if (near)
                for (let j = 0; j < petals; j++) {
                    const a = curl / petals + (tau * j) / petals;
                    const line = (start: number, split: number, width: number) => {
                        sheet(0xaeeae6, large ? 26 : 12, 1, (t, s) => {
                            const f = start + t * (0.967 - start);
                            const theta = a + 0.026 * sin(9 * f + a * 3) + split * t ** 0.81;
                            const p = bell(theta + ((s - 0.5) * width) / (0.113 + sin(f * 1.65)), f, 0.0028);
                            return wash(p, mix(0xf1bfe1, light, f), 0.47 + 0.25 * t);
                        });
                    };
                    line(0.032, 0, large ? 0.0076 : 0.017);
                    if (large) {
                        line(0.29, -0.119, 0.0047);
                        line(0.47, 0.122, 0.0049);
                        line(0.61, -0.066, 0.0039);
                        line(0.71, 0.051, 0.0036);
                    }
                }
            sheet(light, segments, large ? 7 : 3, (u, s) => {
                const a = u * tau;
                const p = bell(a, 0.947 + 0.053 * s, 0.003);
                p[2] -= r * s * s * (0.017 + 0.016 * cos(a * 41));
                const gleam = 0.19 + 0.81 * Math.pow(sin(s * PI), 1.5);
                return wash(p, mix(0x7275c6, light, gleam), 0.64 + 0.353 * gleam);
            });
            // Pinpoints follow the meridians instead of a machined ring.
            if (large)
                for (let i = 0; i < 530; i++) {
                    const a = tau * sample(i + 128);
                    const t = i % 4 === 0 ? 0.96 * sample(i + 1129) : 0.96 - 0.34 * sample(i + 1213) ** 3;
                    const [px, py, pz] = bell(a, t, 0.0051);
                    const size = r * (0.0015 + 0.0067 * sample(i + 258) ** 3);
                    const ink = i % 7 ? 0xd8fffb : 0xffdef7;
                    const tip = wash(pt(px, py, pz + size), ink);
                    const foot = wash(pt(px, py, pz - size), ink);
                    for (let j = 0; j < 3; j++) {
                        const p = wash(polar(px, py, pz, size, (tau * j) / 3), ink);
                        const q = wash(polar(px, py, pz, size, (tau * (j + 1)) / 3), ink);
                        tri(ink, tip, p, q);
                        tri(ink, foot, q, p);
                    }
                }
        }
        function bones(x: number, y: number, z: number, r: number) {
            line(chalk, [x - r, y, z], [x + r, y, z], 0.27, 0.1);
            for (let j = -3; j <= 3; j++) {
                const h = r * (0.5 - 0.022 * j * j);
                path(j % 2 ? chalk : stone, 0.16, fine ? 8 : 4, (t) =>
                    pt(x + j * r * 0.21, y + h * cos(t * PI), z + h * sin(t * PI))
                );
            }
            cone(chalk, x - r, y, z, 0.8, 0.74, 1.55, 6, 0.9);
        }
        // A sea fan branches in a shallow, rippled plane exposed to the current.
        function fan(x: number, y: number, z: number, r: number, ink = coral) {
            const hero = fine && r > 0.68;
            const cuts = hero ? 5 : fine ? 3 : 2;
            const n = hero ? 8 : fine ? 6 : 4;
            const key = round((x * 107 + y * 541 + z * 761) * 36);
            const turn = phase + sample(key + 2) * 1.3;
            const tone = mix(0x19384e, ink, 0.31);
            const bend = -0.308 - 0.351 * sample(key + 5);
            function at(u: number, v: number, color: number) {
                const drift = (0.071 * sin(6 * u + turn) + 0.073 * sin(3.86 * v + u * 3.59) + 0.12 * u * u) * v;
                return wash(pt(x + r * (u + 0.117 * v * sin(turn)), y + r * (bend * v + drift), z + r * v), color);
            }
            function branch(u: number, v: number, a: number, length: number, thick: number, depth: number, k: number) {
                const end = a + 0.282 * jitter(k + 7) - a * 0.074;
                const px = u + sin(end) * length,
                    py = v + cos(end) * length;
                const color = mix(tone, ink, 0.213 + 0.97 * v),
                    tip = mix(ink, 0xffebbf, 0.35 + 0.5 * sample(k + 15));
                const next = depth === 0 ? tip : mix(tone, ink, 0.213 + 0.97 * py);
                const left = cos(end) * thick,
                    top = -sin(end) * thick;
                quad(
                    ink,
                    at(u - left, v - top, color),
                    at(u + left, v + top, color),
                    at(px + left * 0.62, py + top * 0.62, next),
                    at(px - left * 0.62, py - top * 0.62, next)
                );
                if (depth === 0) return;
                const opening = 0.26 + 0.26 * sample(k + 31);
                const angle = end * 0.736 + 0.136 * jitter(k + 21);
                branch(
                    px,
                    py,
                    angle + opening,
                    length * (0.58 + 0.24 * sample(k)),
                    thick * 0.741,
                    depth - 1,
                    3 * k + 1
                );
                branch(
                    px,
                    py,
                    angle - opening,
                    length * (0.63 + 0.213 * sample(k + 17)),
                    thick * 0.73,
                    depth - 1,
                    3 * k + 2
                );
                if (depth === 2 && sample(k + 55) > 0.34) {
                    branch(px, py, angle + 0.075, length * 0.74, thick * 0.58, depth - 1, 3 * k + 3);
                }
            }
            quad(
                tone,
                at(-0.084, -0.038, tone),
                at(0.081, -0.035, tone),
                at(0.033, 0.194, ink),
                at(-0.033, 0.194, ink)
            );
            for (let j = 0; j < n; j++) {
                const a = -1.282 + (2.564 * (j + 0.16 * jitter(j + key))) / (n - 1);
                branch(
                    0,
                    0.151,
                    a,
                    (0.297 + 0.165 * sample(j + key + 317)) * (hero ? 1 : 1.16),
                    hero ? 0.027 : 0.048,
                    cuts,
                    j * 107 + 5
                );
            }
        }
        function place(x: number, y: number, z: number, angle: number, build: () => void, scale = 1, pitch = 0) {
            const start = mesh.length;
            build();
            const s = sin(angle) * scale,
                c = cos(angle) * scale;
            const ascent = sin(pitch),
                run = cos(pitch);
            const placed = new Map<Pt, Pt>();
            function world(q: LandmarkVertex): Pt {
                const known = placed.get(q);
                if (known) return known;
                const u = run * q[0] - ascent * q[2];
                const p = pt(x + c * u - s * q[1], y + s * u + c * q[1], z + scale * (ascent * q[0] + run * q[2]));
                if (q.tint !== undefined) wash(p, q.tint, q.alpha);
                placed.set(q, p);
                return p;
            }
            for (let i = start; i < mesh.length; i++) {
                const f = mesh[i];
                f[1] = world(f[1]);
                f[2] = world(f[2]);
                f[3] = world(f[3]);
            }
        }
        function column(x: number, y: number, z: number, r: number, h: number, ink = chalk, base = stone) {
            cone(ink, x, y, z, r, h, r * 0.83, 8);
            if (!fine) return;
            const foot = Math.min(0.13 * h, 0.88 * r);
            box(base, x, y, z, r * 2.63, r * 2.63, foot);
            cone(base, x, y, z + foot, r * 1.21, foot * 0.51, r * 1.08, 8);
            cone(base, x, y, z + h - 1.54 * foot, r * 0.92, 0.9 * foot, r * 1.34, 8);
            box(ink, x, y, z + h - foot * 0.73, r * 2.8, r * 2.8, foot * 0.73);
        }
        // Stone voussoirs, with the opening left free.
        function vault(
            x: number,
            y: number,
            z: number,
            r: number,
            rise: number,
            band: number,
            d: number,
            ink = stone,
            trim = chalk
        ) {
            const segments = fine ? 11 : 7;
            for (let j = 0; j < segments; j++) {
                const span = PI / segments;
                const a = j * span,
                    b = a + span;
                const top = j === (segments - 1) / 2;
                const ring = (theta: number, dh: number): Pt[] => {
                    const at = (t: number, dy: number) =>
                        pt(x + (r + t) * cos(theta), y + dy * d, z + (rise + t) * sin(theta));
                    return [at(0, -0.5), at(0, 0.5), at(dh, 0.5), at(dh, -0.5)];
                };
                const w = top ? band * 1.22 : band;
                loft(top || (fine && j % 3 === 0) ? trim : ink, ring(a, w), ring(b, w));
            }
        }
        function horse(x: number, y: number, z: number, h: number, a: number, hide: number, saddle = false) {
            place(
                x,
                y,
                z,
                a,
                () => {
                    const mane = hide === chalk ? 0x85725a : 0x472f25;
                    box(hide, 0, 0, 0.47, 0.37, 0.79, 0.37, 0, 0.92);
                    line(hide, [0, 0.25, 0.62], [0, 0.48, 1.05], 0.164, 0.104);
                    line(hide, [0, 0.43, 1.042], [0, 0.77, 0.893], 0.137, 0.078);
                    line(mane, [0, -0.41, 0.74], [0.044, -0.675, 0.191], 0.083, 0.045);
                    if (!fine) return;
                    for (const side of [-1, 1]) {
                        for (const fore of [-1, 1]) {
                            const x = side * 0.13,
                                y = fore * 0.31,
                                step = 0.079 * side * fore;
                            line(hide, [x, y, 0.55], [x, y + step, 0.025], 0.065, 0.039);
                            box(mane, x, y + step, 0.002, 0.111, 0.13, 0.071);
                        }
                        line(mane, [0.075 * side, 0.444, 1.075], [0.103 * side, 0.432, 1.254], 0.044, 0.007);
                    }
                    line(mane, [0, 0.158, 0.81], [0, 0.38, 1.14], 0.062);
                    if (saddle) {
                        box(teal, 0, 0, 0.728, 0.461, 0.4, 0.14);
                        box(wood, 0, 0, 0.854, 0.384, 0.329, 0.095);
                    }
                },
                h
            );
        }
        function vessel(x: number, y: number, z: number, r: number, ink = red) {
            cone(ink, x, y, z, 0.56 * r, 1.32 * r, r, 7);
            cone(ink, x, y, z + 1.32 * r, r, 0.73 * r, r * 0.48, 7);
            cone(ink, x, y, z + 2.05 * r, r * 0.48, 0.26 * r, r * 0.62, 7);
            cone(dark, x, y, z + 2.304 * r, r * 0.42, 0.008 * r, r * 0.42, 7);
            if (fine) cone(chalk, x, y, z + 1.11 * r, 0.97 * r, 0.17 * r, 1.008 * r, 7);
        }
        // Pin both ends to the same beam. The unpinned hem sags and moves
        // forward, with the weave and dyed borders following each fold.
        function fabric(x: number, y: number, z: number, w: number, h: number, ink: number, border: number) {
            const cols = fine ? 12 : 4;
            const at = (u: number, t: number) =>
                pt(
                    x + w * (u - 0.5),
                    y + w * (0.019 + 0.037 * sin(u * PI * 6 + phase)) * (1 + t) + 0.12 * h * t * t,
                    z - h * t - 0.078 * w * sin(u * PI) * t
                );
            const cuts = fine ? [0, 0.073, 0.111, 0.82, 0.854, 0.919, 0.951, 1] : [0, 0.89, 1];
            for (let i = 0; i < cols; i++) {
                const u = i / cols,
                    v = (i + 1) / cols;
                for (let j = 1; j < cuts.length; j++) {
                    const a = cuts[j - 1],
                        b = cuts[j],
                        color = j % 2 === 0 ? border : ink;
                    quad(color, at(u, a), at(v, a), at(v, b), at(u, b));
                }
                if (fine) line(border, at(u, 1), at(u, 1.043), 0.011 * w);
            }
        }
        return {
            mesh,
            mix,
            wash,
            sheet,
            fabric,
            place,
            column,
            vault,
            horse,
            vessel,
            form,
            inTerrain,
            sample,
            count,
            jitter,
            phase,
            fine,
            n,
            tri,
            quad,
            loft,
            cone,
            box,
            line,
            path,
            ring,
            streak,
            wake,
            orb,
            flag,
            sprig,
            hut,
            hall,
            eaves,
            pier,
            cargo,
            rail,
            crane,
            keel,
            wheel,
            stairs,
            shell,
            boat,
            pool,
            basin,
            crag,
            rock,
            foliage,
            plateau,
            copse,
            mist,
            spume,
            amberTree,
            medusa,
            bones,
            fan
        };
    }

    return {
        components,
        move(p: LandmarkVertex, x: number, y: number, z: number): LandmarkVertex {
            const target = pt(x, y, z);
            return p.tint === undefined ? target : wash(target, p.tint, p.alpha);
        },
        pt,
        polar,
        inks: {
            chalk,
            stone,
            grey,
            dark,
            wood,
            red,
            teal,
            jade,
            green,
            gold,
            ember,
            azure,
            water,
            deep,
            foam,
            lilac,
            coral
        }
    };
})();
