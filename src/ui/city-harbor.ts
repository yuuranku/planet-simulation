// Harbor coordinates are metres in the town frame. Ship and pier local X follows their long axis.
interface HarborLayout {
    landscape?: { geo?: { port?: string | null; fishery: number } };
    boats: Float32Array;
    lights: Float32Array;
    docks: readonly { kind: string; poly: ArrayLike<number> }[];
    params: { tradition: string; axes: { culture: string; material: string }; quayKind: string; seed: number };
}
type HarborPoint = [number, number, number];
interface HarborMesh {
    at(x: number, y: number, angle: number): void;
    face(color: number, a: HarborPoint, b: HarborPoint, c: HarborPoint, d?: HarborPoint): void;
    box(
        color: number,
        x: number,
        y: number,
        z: number,
        length: number,
        width: number,
        height: number,
        yaw?: number
    ): void;
    beam(color: number, a: HarborPoint, b: HarborPoint, radius: number): void;
}

const CityHarbor = (() => {
    ('use strict');
    class Batch implements HarborMesh {
        readonly vertices: number[] = [];
        private x = 0;
        private y = 0;
        private cos = 1;
        private sin = 0;
        at(x: number, y: number, angle: number) {
            this.x = x;
            this.y = y;
            this.cos = Math.cos(angle);
            this.sin = Math.sin(angle);
        }
        private vertex(color: number, [u, v, z]: HarborPoint) {
            this.vertices.push(
                this.x + u * this.cos - v * this.sin,
                this.y + v * this.cos + u * this.sin,
                z,
                this.x,
                this.y,
                color
            );
        }
        face(color: number, a: HarborPoint, b: HarborPoint, c: HarborPoint, d?: HarborPoint) {
            this.vertex(color, a);
            this.vertex(color, b);
            this.vertex(color, c);
            if (d) {
                this.vertex(color, c);
                this.vertex(color, d);
                this.vertex(color, a);
            }
        }
        // Negative pigment denotes a translucent footprint drawn at water level.
        // Reuse the origin attribute for normalised coordinates on those six vertices.
        contact(l: number, w: number, boat: boolean) {
            for (const [u, v] of [
                [-1, -1],
                [1, -1],
                [1, 1],
                [1, 1],
                [-1, 1],
                [-1, -1]
            ]) {
                const x = l * u * 0.5,
                    y = w * v * 0.5;
                this.vertices.push(
                    this.x + x * this.cos - y * this.sin + 0.36,
                    this.y + x * this.sin + y * this.cos + 0.26,
                    -0.6,
                    u,
                    v,
                    boat ? -1 : -2
                );
            }
        }
        private prism(color: number, a: HarborPoint, b: HarborPoint, u: HarborPoint, v: HarborPoint) {
            const ring = ([x, y, z]: HarborPoint) =>
                [
                    [-1, -1],
                    [1, -1],
                    [1, 1],
                    [-1, 1]
                ].map(([i, j]): HarborPoint => [
                    x + i * u[0] + j * v[0],
                    y + i * u[1] + j * v[1],
                    z + i * u[2] + j * v[2]
                ]);
            const bottom = ring(a),
                top = ring(b);
            this.face(color, top[0], top[1], top[2], top[3]);
            this.face(color, bottom[0], bottom[1], bottom[2], bottom[3]);
            for (let i = 0; i < 4; i++) {
                const j = (i + 1) % 4;
                this.face(color, bottom[i], bottom[j], top[j], top[i]);
            }
        }
        box(color: number, x: number, y: number, z: number, l: number, w: number, h: number, yaw = 0) {
            const c = Math.cos(yaw) / 2,
                s = Math.sin(yaw) / 2;
            this.prism(color, [x, y, z], [x, y, z + h], [c * l, s * l, 0], [-s * w, c * w, 0]);
        }
        beam(color: number, a: HarborPoint, b: HarborPoint, r: number) {
            const x = b[0] - a[0],
                y = b[1] - a[1],
                z = b[2] - a[2],
                run = Math.hypot(x, y),
                len = Math.hypot(run, z);
            if (!len) return;
            const c = run ? x / run : 1,
                s = run ? y / run : 0;
            this.prism(color, a, b, [-s * r, c * r, 0], [(-c * z * r) / len, (-s * z * r) / len, (run * r) / len]);
        }
    }

    // The same set of structures is projected onto the paper plan and built in relief.
    // Station coordinates are measured from the shore, never from a free patch of water.
    function palette(tradition: string) {
        return TerrainArchitecture.colors[tradition] ?? TerrainArchitecture.colors.east;
    }

    // A living fork supports either the pier light or the hoist. Its flared toes sit on
    // the planking, while the branch follows a bent centreline in the vertical plane.
    function fork(m: HarborMesh, y: number, path: [number, number, number][]) {
        let last: HarborPoint[] = [];
        for (const [i, [x, z, radius]] of path.entries()) {
            const [a, b] = path[Math.max(i - 1, 0)];
            const [u, v] = path[Math.min(i + 1, path.length - 1)];
            const angle = i ? Math.atan2(u - a, v - b) : 0;
            const ring: HarborPoint[] = [];
            for (let j = 0; j < 6; j++) {
                const t = (Math.PI * j) / 3;
                const r = radius * Math.cos(t);
                ring.push([x + r * Math.cos(angle), y + radius * Math.sin(t), z - r * Math.sin(angle)]);
            }
            if (i)
                for (let j = 0; j < 6; j++) {
                    const k = (j + 1) % 6;
                    const bark = j === 2 ? 0x82774b : j % 2 ? 0x75442c : 0x975a38;
                    m.face(bark, last[j], last[k], ring[k], ring[j]);
                }
            last = ring;
        }
    }

    function timberBundle(m: HarborMesh, y: number, z: number, half: number) {
        // Hexagonal end grain rests on its flat side, not on the circumscribed circle.
        const r = 0.31,
            rise = r * Math.sin(Math.PI / 3);
        for (const side of [-1, 0, 1]) {
            const v = y + side * r,
                h = z + rise * (side ? 1 : 3);
            const end = half + side * 0.09;
            const point = (x: number, j: number): HarborPoint => [
                x,
                v + r * Math.cos((j * Math.PI) / 3),
                h + r * Math.sin((j * Math.PI) / 3)
            ];
            for (let j = 0; j < 6; j++) {
                m.face(
                    side === 0 ? 0xac693b : 0x80432b,
                    point(-end, j),
                    point(end, j),
                    point(end, j + 1),
                    point(-end, j + 1)
                );
                for (const x of [-end, end]) m.face(0xf1c47c, [x, v, h], point(x, j), point(x, j + 1));
            }
        }
        for (const x of [-half * 0.6, half * 0.6]) {
            for (const k of [-1, 1]) {
                m.beam(0x432d23, [x, y + k * 0.65, z + 0.27], [x, y + k * 0.16, z + 1.14], 0.068);
                m.beam(0x432d23, [x, y + k * 0.65, z + 0.27], [x, y + k * 0.46, z + 0.055], 0.068);
            }
            m.box(0x432d23, x, y, z + 1.07, 0.15, 0.36, 0.12);
            m.box(0x432d23, x, y, z, 0.15, 0.95, 0.09);
        }
    }

    function rootRig(m: HarborMesh, y: number, seed: number, pierWidth?: number) {
        const pilot = pierWidth !== undefined;
        const brass = 0xe3a741,
            cord = 0x432d23;
        const h = (pilot ? 9.8 : 7.2) + (seed & 3) * 0.23;
        const foot = pilot ? Math.min(3.05, pierWidth * 0.5 - 0.49) : 3.05;
        const crown = pilot ? 1.25 : 1.95;
        for (const k of [-1, 1]) {
            fork(m, y, [
                [k * foot, 0.14, pilot ? 0.4 : 0.58],
                [k * (foot - 0.12), 1.34, 0.36],
                [k * (foot - 0.21), h * 0.51, 0.34],
                [k * crown, h * 0.78, 0.31],
                [k * 0.52, h, 0.32],
                [-k * 0.86, h + 0.53, 0.045]
            ]);
            if (!pilot) m.beam(cord, [k * (foot - 0.21), y, h * 0.51], [0, y, h - 0.53], 0.063);
        }
        m.box(0x512f24, 0, y, h - 0.71, foot * 1.34, 0.41, 0.37);
        m.box(brass, 0, y, h - 1.14, 0.68, 0.53, 0.74);
        if (pilot) {
            // Amber glass, bronze cage and overlapping green copper leaves.
            for (const k of [-1, 1]) {
                m.box(brass, 0, y, h - 2.54 + k * 1.17, 1.85, 1.22, 0.22);
                m.face(
                    0x208277,
                    [-1.24, y + k * 0.68, h - 1.18],
                    [1.24, y + k * 0.68, h - 1.18],
                    [0.92, y, h - 0.36],
                    [-0.92, y, h - 0.36]
                );
                m.box(cord, k * 0.74, y, h - 3.61, 0.12, 1.07, 2.24);
            }
            m.box(0xffe485, 0, y, h - 3.59, 1.44, 1.02, 2.12);
            m.box(0xbd6231, 0, y, h - 4.1, 0.62, 0.58, 0.45);
        } else {
            const lift = 1.18 + ((seed >>> 3) & 3) * 0.25;
            const knot: HarborPoint = [0, y, lift + 2.48];
            m.beam(cord, [0, y, h - 1], knot, 0.09);
            for (const k of [-1, 1]) m.beam(cord, knot, [k * 1.09, y, lift + 1.15], 0.067);
            timberBundle(m, y, lift, 1.82);
        }
        for (const k of [-1, 1]) {
            const x = k * crown;
            const drop = h * 0.78 - 1.56 - ((seed >>> (k + 5)) & 3) * 0.38;
            m.beam(0x41714c, [x, y, h * 0.78], [x, y + 0.15, drop], 0.063);
            for (let i = 0; i < 5; i++) {
                const z = drop + i * 0.43,
                    dx = (i % 2 ? -k : k) * 0.41;
                const a: HarborPoint = [x, y + 0.11, z + 0.26],
                    tip: HarborPoint = [x + dx, y + 0.32, z - 0.43];
                m.face(0x407957, a, [x + dx, y + 0.09, z + 0.04], tip);
                m.face(0x8bb65b, a, [x, y + 0.45, z - 0.08], tip);
            }
        }
    }

    function furnishings(m: HarborMesh, sk: HarborLayout, ancientPort?: string) {
        const [, roof, wood] = palette(sk.params.tradition);
        const timber = 0x5e3829,
            rope = 0x50342a,
            cream = 0xffe4ae,
            ochre = 0xd66a36,
            sea = 0x17767a;
        const coast = sk.landscape?.geo?.port;
        const fish = (sk.landscape?.geo?.fishery ?? 0) >= 5;
        const eastern = sk.params.axes.culture === 'east';
        const freight = sk.boats.some((kind, i) => i % 6 === 5 && (kind === 3 || kind === 4));
        function cargo(x: number, y: number, z: number, paint: number) {
            m.box(paint, x, y, z, 1.44, 1.08, 1.18);
            for (const dx of [-0.47, 0.47]) m.box(timber, x + dx, y, z, 0.11, 1.11, 1.215);
        }
        function flag(y: number, h: number, tint: number) {
            m.box(timber, 0, y, 0.12, 0.18, 0.18, h);
            m.box(cream, 0, y, h, 0.26, 0.26, 0.25);
            m.face(tint, [0, y, h - 0.13], [-1.5, y + 0.11, h - 0.32], [-1.37, y + 0.11, h - 1.54], [0, y, h - 1.26]);
            m.face(tint, [-1.5, y + 0.11, h - 0.32], [-2.75, y - 0.25, h - 1.13], [-1.37, y + 0.11, h - 1.54]);
            m.box(cream, -0.27, y, h - 1.28, 0.21, 0.15, 1.09);
        }
        function awning(y: number, half: number, tint: number, rigid = false) {
            const z = rigid ? 3.65 : 2.72;
            for (const x of [-2.75, 0, 2.75]) {
                for (const v of [-1, 1]) m.box(wood, x, y + v * (half - 0.24), 0.16, 0.19, 0.19, z);
                m.box(timber, x, y, z - 0.2, 0.22, half * 2, 0.18);
            }
            for (const k of [-1, 1]) {
                for (let i = -3; i < 3; i++) {
                    const x = i * 1.08;
                    const color = rigid ? roof : i % 2 ? tint : cream;
                    const rise = rigid ? 1.3 : 0.74;
                    m.face(
                        color,
                        [x, y + k * half, z],
                        [x + 1.09, y + k * half, z],
                        [x + 1.09, y, z + rise],
                        [x, y, z + rise]
                    );
                    m.box(rigid ? timber : color, x + 0.54, y + k * half, z - 0.27, 1.09, 0.11, 0.28);
                }
                if (rigid && eastern) m.beam(wood, [k * 2.6, y, z + 1.36], [k * 3.6, y, z + 1.78], 0.13);
            }
            m.box(rigid ? wood : cream, 0, y, z + (rigid ? 1.28 : 0.74), 6.75, 0.24, 0.14);
        }
        function nets(y: number) {
            // Poles support a shallow catenary of netting and a row of floats.
            for (const k of [-1, 1]) m.box(timber, k * 2.1, y, 0.13, 0.16, 0.16, 2.4);
            for (let i = -3; i <= 3; i++) {
                const x = 0.68 * i,
                    top = 1.94 + 0.059 * i * i;
                m.beam(0x306862, [x, y, 0.62], [x, y, top], 0.043);
                m.box(i % 2 ? cream : ochre, x, y, top - 0.05, 0.26, 0.24, 0.2);
                if (i < 3)
                    for (let j = 0; j < 4; j++)
                        m.beam(
                            0x659087,
                            [x, y, 0.64 + ((top - 0.64) * j) / 3],
                            [x + 0.68, y, 0.64 + ((top - 0.64 + 0.059 * (2 * i + 1)) * j) / 3],
                            0.047
                        );
            }
            m.box(0x97633a, 0, y + 0.41, 0.13, 3.1, 0.69, 0.6);
            for (let i = -2; i <= 2; i++)
                m.box(i % 2 ? 0x9ac6ba : 0x4a7a82, i * 0.54, y + 0.4, 0.73, 0.29, 0.63, 0.11, -0.35);
        }
        function derrick(y: number, wheel: boolean) {
            m.box(timber, 0, y, 0.16, 1.52, 1.48, 0.52);
            m.box(wood, 0, y, 0.67, 0.55, 0.55, 6.93);
            const tip: HarborPoint = [2.58, y - 1.3, 6.6];
            m.beam(timber, [-1.3, y + 0.53, 5.66], tip, 0.21);
            m.beam(wood, [0, y, 1.43], tip, 0.14);
            m.beam(rope, [0, y, 7.56], tip, 0.059);
            m.beam(rope, tip, [2.58, y - 1.3, 3.51], 0.051);
            m.box(ochre, 2.58, y - 1.3, 3.22, 0.46, 0.45, 0.42);
            if (wheel) {
                const pt = (i: number): HarborPoint => [
                    1.25 * Math.cos((i * Math.PI) / 6),
                    y + 0.46,
                    2.5 + 1.25 * Math.sin((i * Math.PI) / 6)
                ];
                for (let i = 0; i < 12; i++) {
                    m.beam(timber, pt(i), pt(i + 1), 0.13);
                    if (i % 2 === 0) m.beam(0xc38846, [0, y + 0.46, 2.5], pt(i), 0.084);
                }
                m.box(cream, 0, y, 7.35, 0.61, 0.6, 0.36);
            }
        }
        const root = ancientPort === 'root';
        let index = 0,
            pilot = false,
            hoist = false,
            store = false;
        const piers = sk.docks.filter((d) => d.kind.startsWith('pier'));
        for (const dock of piers) {
            const q = dock.poly;
            if (!q || q.length < 8) continue;
            const x = (q[0] + q[6]) / 2,
                y = (q[1] + q[7]) / 2;
            const dx = (q[2] + q[4]) / 2 - x,
                dy = (q[3] + q[5]) / 2 - y;
            const l = Math.hypot(dx, dy),
                w = Math.min(Math.hypot(q[0] - q[6], q[1] - q[7]), Math.hypot(q[2] - q[4], q[3] - q[5]));
            if (!(l >= 5 && w >= 2.8)) continue;
            const station = (u: number) => m.at(x + (dx * u) / l, y + (dy * u) / l, Math.atan2(dy, dx));
            const j = index++,
                tint = [sea, ochre, 0x446095, 0xc6963e][((sk.params.seed >>> 0) + j) % 4];
            const cargoPier = w >= 6 && l >= 16;
            const fishPier = fish && (!cargoPier || !freight || j % 3 === 2);
            const margin = w * 0.5 - 0.62;
            if (root && !pilot && w >= 3.6 && l >= 13) {
                pilot = true;
                // The lantern faces incoming boats. Only the two toes touch the deck.
                const t = 1 - 1.16 / l;
                m.at(x + dx * t, y + dy * t, Math.atan2(dy, dx) + Math.PI / 2);
                rootRig(m, 0, sk.params.seed, w);
                station(Math.min(l * 0.42, 7.1));
                timberBundle(m, 0.78 - w * 0.5, 0.14, 2.26);
                if (cargoPier && l >= 24) {
                    station(l - 10.41);
                    rootRig(m, 1.31 - w * 0.5, sk.params.seed);
                    hoist = true;
                }
                continue;
            }
            station(Math.min(l * 0.38, 4.9));
            if (!cargoPier) {
                if (l > 10 && fish) nets(-margin);
                else cargo(0, -margin, 0.14, 0xca9251);
                if (l >= 19 && w >= 4.05) {
                    station(l * 0.58);
                    awning(w * 0.5 - 1.21, 1.19, tint);
                }
                if (l >= 9 && w > 3.1) {
                    station(l - 0.69);
                    flag(-margin, fish ? 3.65 : 4.35, tint);
                }
                continue;
            }
            const bay = w * 0.5 - 1.82;
            // Keep the freight lane through the middle open from the gangway to the hoist.
            const commercial = !fishPier && (coast === 'deep' || freight || j === 0);
            awning(bay, 1.68, tint, commercial);
            cargo(-1.55, bay, 0.14, 0xc28551);
            cargo(1.55, bay, 0.14, 0xddad6a);
            if (fishPier) nets(-margin);
            else for (const k of [-1, 0, 1]) cargo(k * 1.61, -margin, 0.14, k === 0 ? 0x9a6642 : 0xd79f54);
            if (l >= 26) {
                station(l * 0.52);
                if (fishPier) awning(bay, 1.47, ochre);
                else if (l >= 39 && w > 7.5) {
                    awning(bay, 1.66, tint);
                    for (const k of [-1, 1]) cargo(k * 1.25, bay, 0.14, 0xad6732);
                }
                for (const k of [-1, 0, 1]) cargo(k * 1.61, -margin, 0.14, k % 2 ? 0xbf7e43 : 0xdeac64);
                if (commercial) cargo(-0.78, -margin, 1.32, 0xe3bf83);
            }
            station(l - 3.75);
            if (commercial) derrick(1.16 - w * 0.5, w >= 8 && l >= 26);
            else nets(-margin);
            station(l - 0.73);
            flag(margin, commercial ? 7.55 : 4.7, tint);
        }
        // Use the actual apron between road connections. Test the full roof rectangle against
        // the four slanted edges. Curved, narrow and torn-away sections stay completely clear.
        const mouths = piers.map(({ poly: q }) => [(q[0] + q[6]) * 0.5, (q[1] + q[7]) * 0.5]);
        let signal = false,
            chain = 0,
            prevX = Infinity,
            prevY = Infinity;
        for (const dock of sk.docks) {
            if (dock.kind !== 'quay') continue;
            const q = dock.poly;
            if (q.length !== 8) continue;
            const x = (q[0] + q[2] + q[4] + q[6]) / 4,
                y = (q[1] + q[3] + q[5] + q[7]) / 4;
            if (Math.hypot(x - prevX, y - prevY) > 14) chain = 0;
            prevX = x;
            prevY = y;
            const span = Math.min(Math.hypot(q[6] - q[0], q[7] - q[1]), Math.hypot(q[4] - q[2], q[5] - q[3]));
            if (span < (root ? 4.12 : 6.25) || mouths.some(([u, v]) => Math.hypot(u - x, v - y) < 10.6)) {
                chain = 0;
                continue;
            }
            const run = chain++;
            if (run % 4 === 3) continue;
            const a = Math.atan2(q[3] + q[5] - q[1] - q[7], q[2] + q[4] - q[0] - q[6]);
            const ux = Math.cos(a),
                uy = Math.sin(a);
            const wide = span >= 10.5;
            const forestBay = root && (!hoist || span < 6.25 || run % 3 === 1);
            const off = span * 0.5 - (forestBay ? 1.14 : wide ? 2.9 : 1.86);
            const cx = x - uy * off,
                cy = y + ux * off;
            const fits = (l: number, w: number) => {
                for (const u of [-l, l])
                    for (const v of [-w, w]) {
                        const px = cx + u * ux - v * uy,
                            py = cy + v * ux + u * uy;
                        for (let i = 0; i < 8; i += 2) {
                            const j = (i + 2) % 8;
                            if ((q[j] - q[i]) * (py - q[i + 1]) - (q[j + 1] - q[i + 1]) * (px - q[i]) < 0) return false;
                        }
                    }
                return true;
            };
            if (forestBay) {
                // The thin trading strip along the water leaves the landward lane clear.
                if (!fits(3.76, 0.98)) continue;
                m.at(cx, cy, a);
                if (!hoist && run > 0) {
                    rootRig(m, 0, sk.params.seed + run);
                    hoist = true;
                } else if (!store && run === 1) {
                    awning(0, 0.9, sea);
                    for (const side of [-1, 1]) cargo(side * 1.42, 0, 0.14, 0xc88546);
                    store = true;
                } else if (run % 2 === 0) {
                    timberBundle(m, 0, 0.14, 2.18 + ((sk.params.seed + run) & 3) * 0.35);
                }
                continue;
            }
            if (!fits(3.77, wide ? 2.45 : 1.44)) continue;
            m.at(cx, cy, a);
            const bay = (run + (sk.params.seed >>> 0)) % 4;
            if (wide && !signal && freight && piers.length >= 3 && !sk.lights.length) {
                // A harbour master's lookout, distinct from the light on the breakwater.
                signal = true;
                m.box(0xdcc495, 0, 0, 0.14, 4.1, 3.95, 6.1);
                m.box(wood, 0, 0, 6.2, 4.57, 4.57, 0.42);
                for (const u of [-1.66, 1.66]) for (const v of [-1.66, 1.66]) m.box(wood, u, v, 6.3, 0.34, 0.34, 2.95);
                m.box(ochre, 0, 0, 6.5, 2.74, 2.74, 2.2);
                const rim: HarborPoint[] = [
                    [-2.34, -2.34, 9],
                    [2.34, -2.34, 9],
                    [2.34, 2.34, 9],
                    [-2.34, 2.34, 9]
                ];
                for (let i = 0; i < 4; i++) m.face(roof, rim[i], rim[(i + 1) % 4], [0, 0, 11.6]);
                flag(0, 14.3, ochre);
            } else if (wide && (bay === 0 || (bay === 2 && !fish))) {
                m.box(0xc99365, 0, 0, 0.14, 5.82, 3.55, 3.42);
                awning(0, 2.28, roof, true);
                for (const k of [-1, 1]) {
                    m.box(timber, 0, 1.78 * k, 0.2, 2.93, 0.13, 2.81);
                    m.box(cream, 0, 1.91 * k, 2.81, 3, 0.17, 0.22);
                    m.box(wood, 0, 1.86 * k, 0.18, 0.18, 0.18, 2.62);
                }
            } else if (bay === 2 || (bay === 1 && fish)) {
                awning(0, wide ? 1.9 : 1.28, bay === 2 ? ochre : sea);
                if (fish) nets(-0.44);
                else for (const u of [-1.6, 0, 1.6]) cargo(u, 0, 0.16, 0xb98046);
            } else {
                for (const u of [-1.6, 0, 1.6]) cargo(u, 0, 0.16, u === 0 ? 0x966539 : 0xc58950);
                if (wide) cargo(-0.78, 0, 1.34, 0xdca453);
            }
        }
    }

    // Each highlight tapers at both ends. Use the same little strips in the water
    // pass and the overhead plan, without another draw call or a screen-space grid.
    function crest(
        m: HarborMesh,
        x0: number,
        y0: number,
        x1: number,
        y1: number,
        bend: number,
        width: number,
        ink: number
    ) {
        const dx = x1 - x0,
            dy = y1 - y0,
            span = Math.hypot(dx, dy);
        if (span < 0.15) return;
        let a: HarborPoint = [x0, y0, -0.57],
            b = a;
        for (let i = 1; i <= 6; i++) {
            const f = i / 6,
                arc = 4 * f * (1 - f);
            const x = x0 + dx * f,
                y = y0 + dy * f,
                lo = ((bend - width / 2) * arc) / span,
                hi = ((bend + width / 2) * arc) / span;
            const c: HarborPoint = [x - lo * dy, y + lo * dx, -0.57],
                d: HarborPoint = [x - hi * dy, y + hi * dx, -0.57];
            if (i === 1) m.face(ink, a, c, d);
            else if (i === 6) m.face(ink, a, c, b);
            else m.face(ink, a, c, d, b);
            a = c;
            b = d;
        }
    }

    function waterMarks(m: HarborMesh, sk: HarborLayout) {
        const { boats, docks } = sk;
        // Short ripples lap against a stationary hull. Don't give moored ships a long wake.
        for (let i = 0; i < boats.length; i += 6) {
            const len = boats[i + 3],
                beam = boats[i + 4],
                flat = boats[i + 5] === 1 || boats[i + 5] === 3;
            m.at(boats[i], boats[i + 1], boats[i + 2]);
            const w = Math.min(0.35, 0.085 * beam);
            for (const side of [-1, 1]) {
                const off = side * beam;
                crest(
                    m,
                    len * 0.09,
                    off * 0.61,
                    len * 0.51,
                    off * (flat ? 0.38 : 0.13),
                    off * (flat ? 0.05 : 0.112),
                    w,
                    -3
                );
                crest(m, -len * 0.49, off * 0.41, -len * 0.22, off * 0.61, off * 0.069, w * 0.75, -4);
            }
            if (len > 10) crest(m, len * 0.54, -beam * 0.24, len * 0.5, beam * 0.52, -beam * 0.09, w * 0.71, -4);
        }

        const port = basin(docks);
        if (!port) return;
        for (const { kind, poly: q } of docks) {
            if (kind !== 'mole' || q.length < 8) continue;
            const x = (q[0] + q[6]) * 0.5,
                y = (q[1] + q[7]) * 0.5;
            const dx = (q[2] + q[4]) * 0.5 - x,
                dy = (q[3] + q[5]) * 0.5 - y;
            const len = Math.hypot(dx, dy),
                half = Math.hypot(q[0] - q[6], q[1] - q[7]) * 0.5;
            if (len < 5) continue;
            // The outside of each bend faces away from the pier roots.
            const side = dx * (y - port.cy) - dy * (x - port.cx) < 0 ? -1 : 1;
            m.at(x, y, Math.atan2(dy, dx));
            crest(m, 0.06 * len, side * (half + 0.24), 0.91 * len, side * (half + 0.49), side * 0.87, 0.83, -3);
            crest(m, 0.18 * len, side * (half + 2.2), 0.67 * len, side * (half + 2.41), side * 0.72, 0.49, -4);
        }
    }

    function waterPlan(sk: HarborLayout) {
        const mesh = new Batch(),
            light = new Path2D(),
            soft = new Path2D();
        waterMarks(mesh, sk);
        const v = mesh.vertices;
        for (let i = 0; i < v.length; i += 18) {
            const path = v[i + 5] === -3 ? light : soft;
            path.moveTo(v[i], v[i + 1]);
            path.lineTo(v[i + 6], v[i + 7]);
            path.lineTo(v[i + 12], v[i + 13]);
            path.closePath();
        }
        return (ctx: CanvasRenderingContext2D, scale: number) => {
            if (!v.length || scale < 0.44) return;
            ctx.save();
            ctx.fillStyle = '#d5fff065';
            ctx.fill(light);
            ctx.fillStyle = '#e5fff939';
            ctx.fill(soft);
            ctx.restore();
        };
    }

    // Follow the surveyed depth contour for a few metres at a time. A brush
    // stroke never bridges separate arms of a cove or closes a river mouth.
    function shoreStrokes(path: Path2D, pts: ArrayLike<number>, band: number) {
        let skip = 0;
        for (let i = 2; i < pts.length; i += 2) {
            const x = pts[i - 2],
                y = pts[i - 1],
                dx = pts[i] - x,
                dy = pts[i + 1] - y;
            const length = Math.hypot(dx, dy);
            if (length < 0.01) continue;
            const u = dx / length,
                v = dy / length;
            while (skip < length) {
                const px = x + skip * u,
                    py = y + skip * v;
                const phase = Math.sin(px * 0.073 + py * 0.127 + band * 2.41);
                const size = Math.min(length - skip, 13 + 7 * phase);
                if (size > 2) {
                    const half = Math.min(0.85, size * 0.1) / (0.65 + 0.35 * band);
                    const cx = px + size * u * 0.5,
                        cy = py + size * v * 0.5;
                    const bow = size * 0.048 * phase;
                    path.moveTo(px, py);
                    path.quadraticCurveTo(cx - v * (bow + half), cy + u * (bow + half), px + u * size, py + v * size);
                    path.quadraticCurveTo(cx - v * (bow - half), cy + u * (bow - half), px, py);
                    path.closePath();
                }
                skip += size + 6 + band * 3.5 - 4 * phase;
            }
            skip -= length;
        }
    }

    // Project only upward-facing details once per layout, from the very same dock coordinates.
    // The paper plan uses colour layers, with a short shadow to separate awnings from the deck.
    function deckPlan(sk: HarborLayout, ancientPort?: string) {
        const batch = new Batch();
        furnishings(batch, sk, ancientPort);
        const v = batch.vertices,
            paths = new Map<number, Path2D>();
        const shade = new Path2D();
        for (let i = 0; i < v.length; i += 18) {
            const x = v[i],
                y = v[i + 1],
                u = v[i + 6],
                w = v[i + 7],
                a = v[i + 12],
                b = v[i + 13];
            if (Math.abs((u - x) * (b - y) - (w - y) * (a - x)) < 0.001) continue;
            const z = (v[i + 2] + v[i + 8] + v[i + 14]) / 3;
            const key = Math.round(z * 3) * 0x1000000 + v[i + 5];
            let path = paths.get(key);
            if (!path) {
                path = new Path2D();
                paths.set(key, path);
            }
            path.moveTo(x, y);
            path.lineTo(u, w);
            path.lineTo(a, b);
            path.closePath();
            if (z > 2.18) {
                const dx = z * 0.26,
                    dy = z * 0.34;
                shade.moveTo(x + dx, y + dy);
                shade.lineTo(u + dx, w + dy);
                shade.lineTo(a + dx, b + dy);
                shade.closePath();
            }
        }
        const order = [...paths]
            .sort(([a], [b]) => a - b)
            .map(([key, path]) => ({
                pigment: '#' + (key & 0xffffff).toString(16).padStart(6, '0'),
                path
            }));
        return (ctx: CanvasRenderingContext2D, scale: number) => {
            if (scale < 0.21 || !order.length) return;
            ctx.save();
            ctx.fillStyle = '#301f2352';
            ctx.fill(shade);
            for (const { pigment, path } of order) {
                ctx.fillStyle = ctx.strokeStyle = pigment;
                ctx.lineWidth = 0.16;
                ctx.fill(path);
                ctx.stroke(path);
            }
            ctx.restore();
        };
    }

    function lighthouse(m: HarborMesh, sk: HarborLayout) {
        const [lime, roof, wood] = palette(sk.params.tradition);
        const timber = 0x704435,
            ochre = 0xb35c36;
        for (let i = 0; i < sk.lights.length; i += 2) {
            m.at(sk.lights[i], sk.lights[i + 1], 0);
            const east = sk.params.axes.culture === 'east',
                n = east ? 4 : 10;
            const pt = (j: number, r: number, z: number): HarborPoint => [
                r * Math.cos(((2 * j + 1) * Math.PI) / n),
                r * Math.sin(((2 * j + 1) * Math.PI) / n),
                z
            ];
            function band(color: number, r0: number, r1: number, z0: number, z1: number) {
                for (let j = 0; j < n; j++)
                    m.face(color, pt(j, r0, z0), pt(j + 1, r0, z0), pt(j + 1, r1, z1), pt(j, r1, z1));
            }
            band(0x806956, 3.4, 2.97, -0.75, 1.45);
            band(lime, 2.97, 2.04, 1.45, 7.58);
            band(ochre, 2.6, 2.47, 4.16, 5.1);
            band(wood, 2.05, 3.12, 7.58, 8.18);
            band(roof, 3.12, 0, 8.18, 8.32);
            band(0xffce72, 1.45, 1.45, 8.25, 10.44);
            for (let j = 0; j < n; j++) m.beam(timber, pt(j, 1.69, 8.17), pt(j, 1.69, 10.6), 0.15);
            band(roof, 3.24, 1.65, 10.35, 10.97);
            band(roof, 1.65, 0, 10.97, 12.6);
            m.box(ochre, 0, 0, 12, 0.34, 0.34, 1.25);
        }
    }

    const vertex = `#version 300 es
precision highp float;
${cityProjectionGLSL}
layout(location=0) in vec3 point;
layout(location=1) in vec2 origin;
layout(location=2) in float pigment;
uniform bool castShadow;
out vec3 world;
out vec3 base;
void main() {
    if(castShadow) {
        vec2 p=point.xy+vec2(.72,.52)*max(0.,point.z-.14);
        gl_Position=cityProject(vec3(p,cityGround(p)+.17));
        return;
    }
    world=vec3(point.xy,point.z+cityGround(pigment<0. ? point.xy : origin));
    gl_Position=cityProject(world);
    int p=int(pigment);
    base=pigment<0. ? vec3(origin,pigment) : vec3(p>>16,(p>>8)&255,p&255)/255.;
}`;
    const fragment = `#version 300 es
precision highp float;
in vec3 world;
in vec3 base;
uniform bool castShadow;
out vec4 color;
void main() {
    if(castShadow) {
        color=vec4(.27,0.,0.,1.);
        return;
    }
    if(base.z< -2.5) {
        float footprint=length(fwidth(world.xy));
        float alpha=base.z< -3.5 ? .24 : .47;
        color=vec4(.83,.99,.95,alpha*(1.-smoothstep(.41,1.65,footprint)));
        return;
    }
    if(base.z<0.){
        float r=base.z< -1.5 ? max(abs(base.x),abs(base.y)) : length(base.xy);
        color=vec4(.056,.174,.181,.60*(1.-smoothstep(.46,1.,r)));
        return;
    }
    vec3 n=normalize(cross(dFdy(world),dFdx(world)));
    float sun=max(0.,dot(n,vec3(-.55,-.41,.72)));
    color=vec4(base*(vec3(.68,.71,.77)+sun*vec3(.57,.51,.38)),1.);
}`;

    // 港池长轴由实际岸段确定。防波堤比栈桥伸得更远时，平静水域延伸到堤口。
    function basin(docks: HarborLayout['docks']) {
        const tips: [number, number][] = [];
        let cx = 0,
            cy = 0,
            dx = 0,
            dy = 0,
            count = 0;
        for (const { kind, poly } of docks) {
            if (!poly || poly.length < 8) continue;
            if (kind === 'mole') {
                for (let i = 0; i < poly.length; i += 2) tips.push([poly[i], poly[i + 1]]);
            }
            if (!kind.startsWith('pier')) continue;
            const x = (poly[0] + poly[6]) * 0.5,
                y = (poly[1] + poly[7]) * 0.5;
            const tx = (poly[2] + poly[4]) * 0.5,
                ty = (poly[3] + poly[5]) * 0.5;
            cx += x;
            cy += y;
            dx += tx - x;
            dy += ty - y;
            count++;
            tips.push([tx, ty]);
        }
        const length = Math.hypot(dx, dy);
        if (!count || length < 1) return null;
        dx /= length;
        dy /= length;
        cx /= count;
        cy /= count;
        let reach = 0,
            span = 12;
        for (const [x, y] of tips) {
            reach = Math.max(reach, (x - cx) * dx + (y - cy) * dy);
            span = Math.max(span, Math.abs((x - cx) * dy - (y - cy) * dx));
        }
        return { cx, cy, dx, dy, reach, span };
    }

    return class CityHarbor {
        static basin = basin;
        static deckPlan = deckPlan;
        static waterPlan = waterPlan;
        static shoreStrokes = shoreStrokes;
        private readonly layer?: {
            vao: WebGLVertexArrayObject;
            vbo: WebGLBuffer;
            program: WebGLProgram;
            count: number;
            contacts: number;
            firstFitting: number;
            shadow: WebGLUniformLocation | null;
        };
        private readonly gl: WebGL2RenderingContext;
        constructor(gl: WebGL2RenderingContext, program: CityProgram, sk: HarborLayout, ancientPort?: string) {
            this.gl = gl;
            if (!sk.docks.length && !sk.boats.length && !sk.lights.length) return;
            const mesh = new Batch();
            const { boats } = sk;
            for (let i = 0; i < boats.length; i += 6) {
                mesh.at(boats[i], boats[i + 1], boats[i + 2]);
                mesh.contact(boats[i + 3] * 1.23, boats[i + 4] * 1.75, true);
            }
            for (const d of sk.docks) {
                if (!d.kind.startsWith('pier')) continue;
                const q = d.poly;
                if (!q || q.length < 8) continue;
                const dx = (q[2] + q[4] - q[0] - q[6]) * 0.5,
                    dy = (q[3] + q[5] - q[1] - q[7]) * 0.5;
                const len = Math.hypot(dx, dy);
                if (!(len > 0.01)) continue;
                mesh.at((q[0] + q[6] + dx) * 0.5, (q[1] + q[7] + dy) * 0.5, Math.atan2(dy, dx));
                mesh.contact(len + 5, Math.hypot(q[2] - q[4], q[3] - q[5]) + 4, false);
            }
            waterMarks(mesh, sk);
            const contacts = mesh.vertices.length / 6;
            HarborShips.build(mesh, sk);
            const firstFitting = mesh.vertices.length / 6;
            furnishings(mesh, sk, ancientPort);
            lighthouse(mesh, sk);
            if (!mesh.vertices.length) return;
            const shader = program(vertex, fragment);
            const vao = gl.createVertexArray()!,
                vbo = gl.createBuffer()!;
            gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.vertices), gl.STATIC_DRAW);
            for (const [i, n, start] of [
                [0, 3, 0],
                [1, 2, 3],
                [2, 1, 5]
            ]) {
                gl.enableVertexAttribArray(i);
                gl.vertexAttribPointer(i, n, gl.FLOAT, false, 24, start * 4);
            }
            gl.bindVertexArray(null);
            const shadow = ancientPort === 'root' ? gl.getUniformLocation(shader, 'castShadow') : null;
            this.layer = {
                vao,
                vbo,
                program: shader,
                contacts,
                firstFitting,
                shadow,
                count: mesh.vertices.length / 6 - contacts
            };
        }
        draw(frame: CitySceneFrame, shadow = false) {
            if (!this.layer) return;
            const { gl, layer } = this;
            frame.bind(layer.program);
            if (layer.shadow) gl.uniform1i(layer.shadow, Number(shadow));
            gl.bindVertexArray(layer.vao);
            if (shadow) {
                // Water contacts and hulls already have their own translucent footprint.
                gl.drawArrays(gl.TRIANGLES, layer.firstFitting, layer.contacts + layer.count - layer.firstFitting);
                gl.bindVertexArray(null);
                return;
            }
            if (layer.contacts) {
                gl.depthMask(false);
                gl.enable(gl.BLEND);
                gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
                gl.drawArrays(gl.TRIANGLES, 0, layer.contacts);
                gl.disable(gl.BLEND);
                gl.depthMask(true);
            }
            if (layer.count) gl.drawArrays(gl.TRIANGLES, layer.contacts, layer.count);
            gl.bindVertexArray(null);
        }
        dispose() {
            if (!this.layer) return;
            const { gl, layer } = this;
            gl.deleteBuffer(layer.vbo);
            gl.deleteVertexArray(layer.vao);
            gl.deleteProgram(layer.program);
        }
    };
})();
