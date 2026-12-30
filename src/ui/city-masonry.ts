// The compound plan is drawn in entrance coordinates (+Y towards the road).
// These builders use the surveyed width, height and variant, in metres.
const CityMasonry = (function () {
    'use strict';
    const { PI, sin, cos, min, max, round } = Math;
    const limestone = 0xecd2a1,
        sandstone = 0xd4ae76,
        ochre = 0xbb8957,
        lapis = 0x366577,
        copper = 0x5f827b,
        gold = 0xf0ba55,
        shade = 0x382c27;
    const palette: WonderPalette = {
        stone: sandstone,
        wall: limestone,
        wood: ochre,
        roof: lapis,
        gold,
        shade,
        leaf: 0x678058,
        aqua: 0x5ea4ac
    };

    // A deep doorway recessed between two battered pylons. The horizontal
    // lintel stops at the piers so the cornices remain readable at distance.
    function gate(m: WonderMesh, x: number, y: number, z: number, w: number, d: number, h: number, ruin: boolean) {
        for (const side of [-1, 1]) {
            const u = x + side * w * 0.315,
                H = ruin && side === 1 ? h * 0.54 : h;
            m.box(sandstone, u, y, z, w * 0.385, d, H, 0, w * 0.304, d * 0.76);
            m.box(ochre, u, y, z, w * 0.396, d * 1.02, H * 0.1);
            if (ruin) continue;
            m.box(lapis, u, y, z + H * 0.86, w * 0.327, d * 0.815, H * 0.066);
            m.box(limestone, u, y, z + H * 0.926, w * 0.33, d * 0.81, H * 0.09, 0, w * 0.36, d * 0.92);
            m.box(gold, u, y, z + H * 1.01, w * 0.356, d * 0.91, H * 0.021);
            for (const k of [-1, 1]) {
                const b = u + k * w * 0.079;
                m.box(ochre, b, y + d * 0.429, z + h * 0.195, w * 0.03, d * 0.077, h * 0.535);
                m.box(limestone, b, y + d * 0.45, z + h * 0.195, w * 0.017, d * 0.058, h * 0.535);
            }
            m.ring(gold, u, y + d * 0.451, z + H * 0.768, w * 0.027, H * 0.04, w * 0.027, 8);
        }
        if (ruin) return;
        m.box(ochre, x, y, z + h * 0.51, w * 0.368, d * 0.73, 0.164 * h);
        m.box(lapis, x, y, z + h * 0.595, w * 0.36, d * 0.77, h * 0.058);
        m.box(limestone, x, y, z + h * 0.664, w * 0.385, d * 0.859, h * 0.065);
        m.beam(gold, [x, y + 0.386 * d, z + h * 0.626], [x, y + 0.427 * d, z + h * 0.626], w * 0.023);
    }
    function column(m: WonderMesh, x: number, y: number, z: number, h: number, r: number) {
        m.ring(ochre, x, y, z, 1.4 * r, 0.085 * h, 1.2 * r, 8);
        m.ring(limestone, x, y, z + h * 0.08, r, h * 0.7, r * 0.8, 8);
        m.ring(lapis, x, y, z + h * 0.78, 0.84 * r, h * 0.067, 0.84 * r, 8);
        m.ring(copper, x, y, z + h * 0.847, r * 0.87, h * 0.106, 1.48 * r, 8);
        m.box(gold, x, y, z + h * 0.953, 2.72 * r, 2.72 * r, 0.047 * h);
    }
    function obelisk(m: WonderMesh, x: number, y: number, z: number, h: number) {
        const w = h * 0.139;
        m.box(ochre, x, y, z, w * 1.85, w * 1.85, h * 0.078);
        m.box(limestone, x, y, z + h * 0.078, w * 1.58, w * 1.58, h * 0.046);
        m.box(sandstone, x, y, z + h * 0.124, w, w, h * 0.782, 0, 0.69 * w, 0.69 * w);
        m.box(gold, x, y, z + h * 0.906, w * 0.69, w * 0.69, h * 0.094, 0, 0, 0);
        for (let j = 0; j < 5; j++) {
            const u = y + w * (0.46 - 0.017 * j);
            m.box(ochre, x, u, z + h * (0.24 + 0.086 * j), w * (j % 2 ? 0.22 : 0.32), 0.077 * w, h * 0.039);
        }
    }
    function guardian(m: WonderMesh, x: number, y: number, z: number, r: number) {
        // Recumbent guardian, forepaws and striped stone headdress.
        m.box(ochre, x, y, z, 2 * r, 3.9 * r, 0.34 * r);
        m.box(sandstone, x, y - r * 0.51, z + 0.34 * r, 1.4 * r, 2.45 * r, 0.93 * r, 0, r, 2.22 * r);
        for (const s of [-1, 1]) {
            m.box(limestone, x + r * 0.5 * s, y + r * 0.92, z + 0.34 * r, r * 0.44, r * 1.76, r * 0.38);
            m.box(ochre, x + r * 0.52 * s, y + r * 0.5, z + r, r * 0.39, r * 0.77, r * 1.32, 0, r * 0.33, r * 0.82);
            m.box(lapis, x + r * 0.52 * s, y + r * 0.5, z + 1.95 * r, r * 0.39, r * 0.84, r * 0.135);
        }
        m.box(limestone, x, y + r * 0.52, z + 0.88 * r, r * 1.28, 1.31 * r, 1.31 * r, 0, 0.85 * r, 0.96 * r);
        m.box(lapis, x, y + 0.45 * r, z + 2.16 * r, 1.55 * r, r * 1.27, 0.34 * r, 0, 1.18 * r, 0.91 * r);
        m.box(gold, x, y + r, z + 1.98 * r, 0.92 * r, 0.15 * r, 0.12 * r);
    }
    function sanctuary(m: WonderMesh, x: number, y: number, w: number, d: number, h: number, ruin: boolean) {
        m.box(ochre, x, y, -0.5, w, d, h * 0.09 + 0.5);
        m.box(limestone, x, y - d * 0.12, h * 0.09, w * 0.89, d * 0.68, h * 0.73, 0, w * 0.808, d * 0.596);
        m.box(shade, x, y + d * 0.2, h * 0.09, w * 0.19, 0.062 * d, h * 0.57);
        const n = max(4, min(10, round(w / 9) * 2));
        for (let i = 0; i < n; i++)
            column(
                m,
                x + w * ((i + 0.5) / n - 0.5),
                y + d * 0.36,
                h * 0.09,
                ruin ? (0.3 + 0.13 * (i % 4)) * h : 0.73 * h,
                min((w / n) * 0.198, d * 0.083)
            );
        if (!ruin) {
            m.box(lapis, x, y, h * 0.82, w * 0.974, d * 0.894, h * 0.078);
            m.box(limestone, x, y, h * 0.898, w * 0.99, d * 0.918, h * 0.107, 0, w, d * 0.97);
            m.box(sandstone, x, y, h * 1.005, w * 0.91, d * 0.844, h * 0.032);
        }
    }
    function palm(m: WonderMesh, x: number, y: number, r: number) {
        const h = 2.43 * r;
        m.ring(ochre, x, y, -0.2, r * 0.106, h + 0.2, 0.07 * r, 6);
        for (let i = 0; i < 8; i++) {
            const a = i * 2.4,
                b = r * (0.66 + sin(i * 1.4) * 0.21),
                dx = r * cos(a),
                dy = r * sin(a);
            const tip: WonderPoint = [x + 1.26 * dx, y + 1.26 * dy, h + b - r * 0.73];
            const left: WonderPoint = [x + 0.69 * dx - 0.24 * dy, y + 0.69 * dy + 0.24 * dx, h + b * 0.56],
                right: WonderPoint = [x + 0.69 * dx + 0.24 * dy, y + 0.69 * dy - 0.24 * dx, h + b * 0.56];
            m.tri(i % 2 ? 0x567756 : 0x78945b, [x, y, h], left, right);
            m.tri(i % 2 ? 0x708c4c : 0x8f9a51, right, left, tip);
        }
    }

    function pyramid(
        m: WonderMesh,
        x: number,
        y: number,
        w: number,
        h: number,
        principal: boolean,
        accent: boolean,
        broken: boolean,
        seed: number
    ) {
        const random = () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        const rows = min(principal ? 92 : 32, max(14, round(h / 1.39))),
            dz = h / rows;
        const slope = broken ? 0.68 : 0.998;
        const hues = [0xe6c48d, 0xddbc85, 0xe1bf87, 0xeaca95, 0xe2bd84, 0xe3c390];
        m.box(ochre, x, y, -1.7, w * 1.084, w * 1.084, 2.14, 0, w * 1.055, w * 1.055);
        m.box(limestone, x, y, 0.44, w * 1.054, w * 1.054, 0.48);
        // Treads between courses catch the light at grazing angles. The upper
        // casing is still fitted, the lower courses have exposed rougher blocks.
        for (let i = 0; i < rows; i++) {
            const t = i / rows,
                z = t * h;
            const side = w * (1 - t * slope),
                run = (w * slope) / rows;
            const trim = !broken && t > 0.77;
            const top = side - run * (trim ? 0.968 : 0.73 + random() * 0.19);
            const color = trim ? (t > 0.82 ? 0xf2deae : 0xeed4a1) : hues[Math.floor(random() * hues.length)];
            m.box(color, x, y, z, side, side, dz, 0, top, top);
            if (trim || side < 12) continue;
            for (let j = 0; j < (principal ? 7 : 2); j++) {
                const a = PI * 0.5 * Math.floor(random() * 4),
                    u = (random() - 0.5) * (side - 5);
                const v = side * 0.5 - 0.35 * run;
                const b = min(side * 0.16, 1.83 + 2.35 * random());
                m.box(
                    random() > 0.5 ? 0xd7b47e : 0xebca94,
                    x + u * cos(a) - v * sin(a),
                    y + v * cos(a) + u * sin(a),
                    z + 0.02,
                    b,
                    run * 0.88,
                    dz * 0.935,
                    a,
                    b * 0.995,
                    run * 0.43
                );
            }
        }
        const tip = h * (accent ? 0.06 : 0.039),
            cap = w * (tip / h + 0.002);
        if (!broken)
            m.box(accent ? gold : limestone, x, y, h - tip, cap * 1.024, cap * 1.024, tip + 0.15, 0, 0.012, 0.012);
        if (!principal) return;
        const front = y + 0.5 * w;
        const t = min(1.27, w / 106),
            landing = 2.1 * t;
        m.box(ochre, x, front + 4 * t, -0.1, 30 * t, 15 * t, landing + 0.1, 0, 27 * t, 14 * t);
        m.box(limestone, x, front + 4 * t, landing - 0.17, 27.3 * t, 14.3 * t, 0.28);
        m.box(shade, x, front - 0.51 * t, landing + 0.01, 5.5 * t, 5 * t, 7.6 * t);
        gate(m, x, front + 3.9 * t, landing, 22 * t, 6.2 * t, 12.6 * t, broken);
        for (let i = 0; i < 7; i++)
            m.box(
                limestone,
                x,
                front + (11.7 + i * 0.78) * t,
                -0.13,
                11.2 * t,
                0.83 * t,
                0.13 + ((7 - i) * landing) / 7
            );
        for (const side of [-1, 1]) {
            obelisk(m, x + side * 12 * t, front + 9 * t, 0.35, broken ? 5 * t : 17 * t);
            for (let i = 0; i < 2; i++) guardian(m, x + side * 8.2 * t, front + (16 + i * 9) * t, 0.28, 1.56 * t);
        }
    }
    return { palette, pyramid, gate, column, sanctuary, palm, obelisk };
})();
