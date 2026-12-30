interface CityRuinLayout {
    sitePlan?: { kind: string; cx: number; cy: number; heading?: number; front?: number[] };
    remnants?: {
        decay: number;
        width?: number;
        walls: Float32Array;
        foundations: Float32Array;
        roofs: Float32Array;
    };
}

const CityRuins = (function () {
    'use strict';
    const { sin, cos, PI, min, max, hypot, atan2 } = Math;
    const stone = 0xb09a79,
        ash = 0x89765e,
        mortar = 0xd3bc96;

    // Cut the roof away and leave the actual perimeter, door and surviving bays.
    function hall(
        m: WonderMesh,
        x: number,
        y: number,
        w: number,
        d: number,
        h: number,
        p: WonderPalette,
        ruin: boolean
    ) {
        const z = min(1.35, h * 0.15),
            t = min(w * 0.08, d * 0.12, 1.5);
        m.box(p.stone, x, y, -0.4, w, d, z + 0.4);
        for (const s of [-1, 1]) {
            const u = x + s * w * 0.41;
            m.box(p.wall, u, y, z, t, d * 0.78, h * (s < 0 ? 0.69 : 0.34));
            m.box(p.stone, x + s * w * 0.27, y + d * 0.39, z, 0.27 * w, t, h * 0.32);
            for (let i = 0; i < 4; i++) {
                const b = x + (i - 1.5) * w * 0.24;
                m.box(p.wood, b, y + s * d * 0.38, z, t, t, h * (i === 2 && s > 0 ? 0.23 : 0.84));
            }
        }
        m.box(p.wall, x, y - d * 0.39, z, w * 0.82, t, h * 0.72);
        if (!ruin) {
            m.box(p.wood, x, y - d * 0.34, z + 0.72 * h, w, d * 0.26, h * 0.07);
            m.box(p.roof, x, y - d * 0.34, z + 0.79 * h, w, d * 0.31, h * 0.17, 0, w * 0.93, t);
        }
        m.beam(p.wood, [x - 0.4 * w, y, z + 0.42 * h], [x + 0.23 * w, y + 0.26 * d, z + t / 2], t / 2);
    }

    // Use a single fracture field in world space. Shared vertices, including those
    // on different storeys, subside together without splitting the triangle seams.
    function weather(m: WonderMesh, start: number, plan: WonderPlan, op: WonderOp, base: number) {
        const data = m.data;
        const ruin = plan.state === 'ruin';
        const phase = (plan.seed % 997) + op.id * 1.713;
        const strength = plan.lost ? 0.92 : ruin ? 0.68 : 0.41;
        let l = Infinity,
            r = -Infinity,
            t = Infinity,
            b = -Infinity;
        for (let i = start; i < data.length; i += 8) {
            const x = data[i],
                y = data[i + 1];
            l = min(l, x);
            r = max(r, x);
            t = min(t, y);
            b = max(b, y);
            const fault = 0.5 + 0.31 * sin(phase + x * 0.12 + y * 0.08) + 0.19 * cos(x * 0.37 - y * 0.53);
            if (data[i + 2] > base)
                data[i + 2] = base + (data[i + 2] - base) * (plan.lost ? 0.09 : 1 - strength * fault);
            const patina = strength * (0.52 + 0.37 * fault);
            const tone = data[i + 3] * 0.32 + data[i + 4] * 0.48 + data[i + 5] * 0.2;
            data[i + 3] += (tone * 0.72 + 0.16 - data[i + 3]) * patina;
            data[i + 4] += (tone * 0.65 + 0.15 - data[i + 4]) * patina;
            data[i + 5] += (tone * 0.54 + 0.12 - data[i + 5]) * patina;
        }
        if (op.type === 'sacredRoadNet' || op.type === 'bridgeSpan') return;
        const size = min(r - l, b - t);
        if (size < 2) return;
        const { TownPrefabKit } = globalThis as typeof globalThis & {
            TownPrefabKit: { mkRng(seed: number): () => number };
        };
        const rand = TownPrefabKit.mkRng(plan.seed ^ (op.id * 367));
        const count = min(ruin ? 9 : 3, 1 + Math.floor(size / 6));
        for (let i = 0; i < count; i++) {
            const a = rand() * 2 * PI,
                radius = min(2.6, size * 0.13);
            const x = (l + r) / 2 + (r - l) * 0.49 * cos(a),
                y = (t + b) / 2 + (b - t) * 0.49 * sin(a);
            // Fallen stones are on the ground, even when the building stands on a dais.
            m.aim({ x, y, angle: a }, undefined, 0, 0, 0);
            for (let j = 0; j < 6; j++) {
                const k = radius * (0.22 + rand());
                m.box(
                    j === 5 && ruin ? 0x798058 : j % 2 ? stone : ash,
                    radius * (rand() * 3 - 1),
                    radius * (rand() * 4 - 2),
                    -0.25,
                    k * 1.6,
                    k,
                    k * (0.36 + rand() * 0.48) + 0.25,
                    rand() * PI,
                    k,
                    k * 0.68
                );
            }
        }
    }

    function heritage(sk: CityRuinLayout & { params: { seed: number } }, kind: string) {
        const m = new CityWonders.Mesh();
        const site = sk.remnants;
        if (site) {
            const { walls, foundations, roofs, decay } = site;
            const frame = { x: 0, y: 0, angle: 0 };
            const preservation = (x: number, y: number) =>
                (0.55 + 0.3 * sin(x * 0.17 + sk.params.seed) + 0.15 * cos(y * 0.45)) * (1 - 0.8 * decay);
            for (let i = 0; i < walls.length; i += 4) {
                const x = (walls[i] + walls[i + 2]) / 2,
                    y = (walls[i + 1] + walls[i + 3]) / 2;
                const dx = walls[i + 2] - walls[i],
                    dy = walls[i + 3] - walls[i + 1];
                const w = max(4, site.width || 0),
                    length = hypot(dx, dy);
                m.aim({ x, y, angle: atan2(dy, dx) }, undefined, 0, 0, 0);
                for (let j = -1; j <= 1; j++) {
                    const h = 0.6 + 9.5 * preservation(x + j * 3.2, y + j * 1.3);
                    m.box(
                        j ? stone : mortar,
                        (j * length) / 3,
                        0,
                        -1.5,
                        length / 3,
                        w,
                        h + 1.5,
                        0,
                        length * 0.31,
                        w * 0.79
                    );
                }
            }
            for (const parts of [foundations, roofs]) {
                for (let i = 0; i < parts.length; i += 8) {
                    const x = (parts[i] + parts[i + 4]) / 2,
                        y = (parts[i + 1] + parts[i + 5]) / 2;
                    m.aim(frame, undefined, x, y, 0);
                    if (parts === roofs) {
                        const w = hypot(parts[i + 2] - parts[i], parts[i + 3] - parts[i + 1]);
                        const d = hypot(parts[i + 6] - parts[i], parts[i + 7] - parts[i + 1]);
                        const a = atan2(parts[i + 3] - parts[i + 1], parts[i + 2] - parts[i]);
                        m.box(ash, x, y, -0.6, w, d, 3.6, a);
                        m.box(0x935d46, x, y, 3, w * 1.03, d * 1.03, 1.42, a, w * 0.7, 0.4);
                        continue;
                    }
                    for (let j = 0; j < 4; j++) {
                        const k = i + 2 * j,
                            v = i + 2 * ((j + 1) % 4);
                        const u = parts[k],
                            q = parts[k + 1],
                            dx = parts[v] - u,
                            dy = parts[v + 1] - q;
                        const h = preservation(u, q);
                        if (h < 0.1 || (j === 0 && h < 0.35)) continue;
                        if (j === 2 && h > 0.19) {
                            // Fallen masonry trails back to the surviving corner.
                            for (let k = 1; k <= 3; k++) {
                                const size = 0.68 + 0.3 * sin(k + u);
                                m.box(
                                    k === 2 ? mortar : ash,
                                    u + k * 0.83,
                                    q + 1.4 * cos(k + q),
                                    -0.24,
                                    size * 1.8,
                                    size,
                                    0.4 + size * 0.5,
                                    u + k
                                );
                            }
                        }
                        m.box(
                            j % 2 ? stone : ash,
                            u + dx / 2,
                            q + dy / 2,
                            -0.6,
                            hypot(dx, dy),
                            0.86,
                            0.76 + 3.1 * h,
                            atan2(dy, dx)
                        );
                    }
                }
            }
        } else if (sk.sitePlan?.kind === 'heritage') {
            const { cx: x, cy: y, front: [fx, fy] = [0, 1] } = sk.sitePlan;
            m.aim({ x, y, angle: atan2(-fx, fy) }, undefined, 0, 0, 0);
            const tomb = kind === 'mausoleum';
            m.box(0xd2bc96, 0, 39, -0.28, 6, 78, 0.38);
            if (tomb) {
                for (let i = 0; i < 5; i++) m.box(stone, 0, -30, i * 1.6 - 0.3, 72 - 3 * i, 72 - 3 * i, 1.9);
                m.dome(mortar, 0, -30, 8, 23, 16);
                for (const [u, v, w, d, h] of [
                    [0, 18.5, 38, 15, 9],
                    [0, 73, 20, 10, 6],
                    [-31, 45, 10, 30, 5],
                    [31, 45, 10, 30, 5]
                ]) {
                    m.box(stone, u, v, -0.5, w, d, h + 0.5);
                    m.box(0x6a5845, u, v, h, w + 2, d + 2, h * 0.42, 0, w * 0.7, d * 0.05);
                }
            } else {
                m.box(stone, 0, -7, -0.5, 32, 32, 3.5, 0, 29, 29);
                m.box(mortar, 0, -7, 3, 12, 12, 4, 0, 11, 11);
                m.box(ash, 0, -7, 7, 6, 6, 14, 0, 4, 4);
            }
            for (const s of [-1, 1])
                for (let i = 0; i < 5; i++) {
                    m.box(mortar, s * 9, 33.4 + i * 7, -0.3, 2.8, 2.8, 3.3);
                    m.ring(ash, s * 17, 34 + i * 8, -0.4, 0.56, 4);
                    m.ring(0x667245, s * 17, 34 + i * 8, 2.8, 3.2, 5, 0.4, 7);
                }
        }
        return m;
    }
    return { hall, weather, heritage };
})();
