// Miniatures for the relief map. XY lies in the map plane, Z points up.
// One model spans about 20 units. Units are cartographic, not building metres.
interface ReliefTown {
    tradition: string;
    rank: number;
    variant: number;
    port: boolean;
    deep?: 'cave' | 'reef' | 'sealed' | undefined;
    office?: 'capital' | 'seat' | undefined;
    fort?: 'pass' | 'ruin';
    wonder?: string;
    landform?: string;
    formSeed?: number;
    age?: LandmarkAge | undefined;
    survey?: LandmarkSurvey | undefined;
}
const TerrainArchitecture = (() => {
    type Point = [number, number, number];
    type Paint = [number, number, number, number]; // walls, roof, beams, architectural accent
    const colors: Record<string, Paint> & { east: Paint } = {
        east: [0xebe1c9, 0x415964, 0x98614c, 0xd99d44],
        jiangnan: [0xfffae8, 0x2f404c, 0x623729, 0xad4727],
        shancheng: [0xd48653, 0x593534, 0x743623, 0xeac469],
        japanese: [0xfff7e0, 0x354e59, 0x423128, 0xbb3b24],
        korean: [0xe9dcc5, 0x4b6765, 0x896556, 0x698071],
        west: [0xeee3c8, 0x99634d, 0x7e6252, 0x455760],
        mediterranean: [0xffecd1, 0xb66d50, 0xad7752, 0x507584],
        slavic: [0xffeed4, 0x346e65, 0x7e3922, 0xf0a923],
        boreal: [0xb36d38, 0x433539, 0x622e22, 0xad2e20],
        celtic: [0xd8bb88, 0x88703a, 0x6b4830, 0x304e55],
        fjord: [0xb64028, 0x332f33, 0x412b23, 0xeac685],
        arctic: [0xe6f2f6, 0x7999a9, 0x413430, 0x994125],
        steppe: [0xf6ead3, 0xe6c598, 0x694536, 0xb53b21],
        mideast: [0xe0ae6c, 0x974622, 0x754027, 0x1e947f],
        iranian: [0xf1cb8b, 0x185b7b, 0x99511f, 0x0eb6bd],
        southasian: [0xe59b67, 0xb74824, 0x873622, 0xffcf66],
        swahili: [0xffeccc, 0xc5763c, 0x774830, 0x408785],
        archipelago: [0xcf8145, 0x773328, 0x542f21, 0xeab342],
        sylvan: [0xd4c991, 0x216044, 0x522d1d, 0x79ac41],
        astral: [0xf6e7cc, 0x374392, 0x503d59, 0x4fc7dc],
        dwarven: [0xada296, 0x445265, 0x422d2a, 0xd07924]
    };
    function build(
        town: ReliefTown,
        fine: boolean,
        mods?: SceneStyle
    ) {
        const { tradition: original, rank, variant: v, port, fort, office, deep, wonder, landform, age = 'whole' } = town;
        const damaged=age!=='whole';
        const weather=damaged && !!wonder && !LandmarkDistricts.has(wonder) && age!=='lost';
        const arch = mods?.architecture(original);
        const t = arch?.style ?? original;
        const [baseWall, baseRoof, beam, accent] = colors[t] ?? colors.east;
        const wall = arch?.wall ?? baseWall, roof = arch?.roof ?? baseRoof;
        const gold = 0xc9a063,
            dark = 0x30242a;
        const east = ['east', 'jiangnan', 'japanese', 'shancheng', 'korean'].includes(t);
        const desert = ['mideast', 'iranian', 'swahili'].includes(t);
        const tents = t === 'steppe' || t === 'arctic';
        const palace = rank === 4,
            city = rank >= 3;
        const data: number[] = [];
        // The heading belongs to the site. Bring the relief's light into local space
        // before baking each face so its brightest side stays opposite the cast shadow.
        const yaw = fort ? 0.22 : [0.29, -0.23, 0.42][v];
        const cos = Math.cos(yaw),
            sin = Math.sin(yaw);
        const sunX = -0.59 * cos - 0.43 * sin,
            sunY = 0.59 * sin - 0.43 * cos;
        function vertex(p: Point, ink: number, k: number) {
            const fill = Math.max(0, 1 - k);
            if (weather) {
                const exposed=age==='ruin';
                if(exposed)ink=0x96826a;
                const roof=exposed?4.8:age==='unfinished'?6.4:10.2;
                p = [p[0], p[1], Math.min(p[2], roof + 0.29 * p[0] + 1.22 * Math.sin(p[1] * 1.6))];
            }
            data.push(
                cos * p[0] - sin * p[1],
                sin * p[0] + cos * p[1],
                // Extend only the walls that touch ground, keeping open courtyards.
                p[2] <= 0 ? (landform === 'magic-worldtree' ? -0.06 : -1.25) : p[2],
                (((ink >> 16) & 255) * k) / 255,
                (((ink >> 8) & 255) * k) / 255 + 0.019 * fill,
                ((ink & 255) * k) / 255 + 0.048 * fill
            );
        }
        function side(a: Point, b: Point, c: Point, d: Point, ink: number) {
            // Diagonal cross product also covers the swept eaves and tapered domes.
            const x = c[0] - a[0],
                y = c[1] - a[1],
                z = c[2] - a[2];
            const u = d[0] - b[0],
                v = d[1] - b[1],
                w = d[2] - b[2];
            const nx = y * w - z * v,
                ny = z * u - x * w,
                nz = x * v - y * u;
            const sun = (sunX * nx + sunY * ny + 0.683 * nz) / (Math.hypot(nx, ny, nz) || 1);
            const lum = 0.91 + 0.41 * sun;
            const lower = lum * (a[2] <= 0 ? 0.72 : 0.91);
            vertex(a, ink, lower);
            vertex(b, ink, lower);
            vertex(c, ink, lum);
            vertex(a, ink, lower);
            vertex(c, ink, lum);
            vertex(d, ink, lum);
        }
        function lid(ring: Point[], ink: number) {
            for (let i = 2; i < ring.length; i++) {
                vertex(ring[0], ink, 1.14);
                vertex(ring[i - 1], ink, 1.14);
                vertex(ring[i], ink, 1.14);
            }
        }
        function band(low: Point[], high: Point[], ink: number, cap = true) {
            for (let i = 0; i < low.length; i++) {
                const j = (i + 1) % low.length;
                side(low[i], low[j], high[j], high[i], ink);
            }
            if (cap) lid(high, ink);
        }
        function rect(x: number, y: number, z: number, w: number, d: number): Point[] {
            const a = w / 2,
                b = d / 2;
            return [
                [x - a, y - b, z],
                [x + a, y - b, z],
                [x + a, y + b, z],
                [x - a, y + b, z]
            ];
        }
        function box(x: number, y: number, z: number, w: number, d: number, h: number, ink: number, k = 1) {
            band(rect(x, y, z, w, d), rect(x, y, z + h, w * k, d * k), ink);
        }
        function ring(x: number, y: number, z: number, r: number, n: number): Point[] {
            const a: Point[] = [];
            for (let i = 0; i < n; i++)
                a.push([x + r * Math.cos((i * 2 * Math.PI) / n), y + r * Math.sin((i * 2 * Math.PI) / n), z]);
            return a;
        }
        function round(x: number, y: number, z: number, r: number, h: number, ink: number, top = r, n = fine ? 10 : 6) {
            band(ring(x, y, z, r, n), ring(x, y, z + h, top, n), ink, top > 0);
        }
        function dome(x: number, y: number, z: number, r: number, ink: number, onion = false) {
            const profile = onion
                ? [
                      [0.62, 0],
                      [1, 0.51],
                      [0.88, 1.01],
                      [0.32, 1.48],
                      [0.02, 1.98]
                  ]
                : [
                      [1, 0],
                      [0.93, 0.43],
                      [0.67, 0.79],
                      [0.28, 0.98],
                      [0, 1.04]
                  ];
            const n = fine ? 12 : 8;
            let prev = ring(x, y, z, r * profile[0][0], n);
            for (const [k, h] of profile.slice(1)) {
                const next = ring(x, y, z + r * h, r * k, n);
                band(prev, next, ink, false);
                prev = next;
            }
            if (onion || desert) round(x, y, z + r * (onion ? 1.65 : 0.95), 0.17, 1.05, gold, 0, 5);
        }
        function peak(x: number, y: number, z: number, w: number, d: number, h: number, ink: number, sweep = false) {
            const base = rect(x, y, z, w, d);
            const ridge = rect(x, y, z + h, Math.max(0.07, w - (sweep ? 0.74 : 0.3) * d), 0.06);
            if (sweep) {
                const edge: Point[] = [];
                for (let i = 0; i < 4; i++) {
                    const a = base[i],
                        b = base[(i + 1) % 4];
                    edge.push([a[0], a[1], z + 0.26 * h], [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, z]);
                }
                const mid: Point[] = [],
                    top: Point[] = [];
                for (let i = 0; i < 4; i++) {
                    const a = ridge[i],
                        b = ridge[(i + 1) % 4];
                    top.push(a, [(a[0] + b[0]) * 0.5, y, z + h]);
                }
                for (let i = 0; i < 8; i++)
                    mid.push([
                        edge[i][0] * 0.54 + top[i][0] * 0.46,
                        edge[i][1] * 0.54 + top[i][1] * 0.46,
                        z + 0.35 * h
                    ]);
                band(edge, mid, ink, false);
                band(mid, top, ink, false);
                if (fine) box(x, y, z + h, Math.max(0.2, w - 0.56 * d), 0.16, 0.14, t === 'japanese' ? wall : gold);
            } else band(base, ridge, ink, false);
        }
        function windows(x: number, y: number, z: number, w: number, d: number, h: number, n: number) {
            if (!fine) return;
            for (let i = 0; i < n; i++) {
                const dx = w * ((i + 0.5) / n - 0.5);
                box(x + dx, y, z + h * 0.32, Math.min(0.38, (w / n) * 0.44), d + 0.035, h * 0.41, dark);
            }
            box(x, y, z + h * 0.27, w + 0.035, d * 0.18, h * 0.46, dark);
        }
        function flag(x: number, y: number, z: number, base = z) {
            box(x, y, base, 0.16, 0.16, 2.25 + z - base, beam);
            const ink = t === 'astral' || t === 'west' ? 0x1c5686 : 0xd12f14;
            side(
                [x, y, z + 1.25],
                [x + 1.42, y + 0.18, z + 1.1],
                [x + 2.12, y - 0.12, z + 2.02],
                [x, y, z + 2.25],
                ink
            );
            if (fine) box(x + 0.48, y + 0.04, z + 1.76, 0.38, 0.1, 0.43, gold);
        }
        function pagoda(x: number, y: number, z: number, w: number, count: number) {
            for (let i = 0; i < count; i++) {
                const b = w * (1 - 0.108 * i),
                    h = i === 0 ? 2.3 : 1.42;
                box(x, y, z, b * 0.65, b * 0.56, h, i % 2 && t !== 'japanese' ? beam : wall);
                windows(x, y, z, b * 0.65, b * 0.56, h, 3);
                box(x, y, z + h - 0.21, b * 0.8, b * 0.68, 0.32, beam);
                peak(x, y, z + h, b, b * 0.82, 1.12, roof, true);
                z += h + 0.73;
            }
            round(x, y, z, w * 0.07, 1.72, gold, 0, 6);
        }
        function hall(x: number, y: number, z: number, w: number, d: number, h: number, ink: number) {
            box(x, y, z, w, d, h, wall);
            windows(x, y, z, w, d, h, Math.ceil(w / 1.25));
            for (const i of [-1, 1]) box(x + i * w * 0.47, y, z, 0.28, d + 0.14, h, beam);
            box(x, y, z + h - 0.26, w + 0.55, d + 0.46, 0.33, beam);
            peak(x, y, z + h, w + 1.55, d + 1.52, h * 0.73, ink, true);
        }
        function tower(x: number, y: number, z: number, r: number, h: number, ink: number, spire = true) {
            round(x, y, z, r, h, wall, 0.85 * r, 8);
            round(x, y, z + h - 0.7, r * 1.01, 0.7, beam, r * 1.13, 8);
            round(x, y, z + h, r * 1.17, spire ? 3.1 * r : 1.23 * r, ink, 0, 8);
        }
        function tree(x: number, y: number, s: number) {
            const leaf = t === 'arctic' || t === 'boreal' ? 0x224639 : t === 'sylvan' ? 0x629039 : 0x426236;
            round(x, y, 0, 0.19, s * 0.96, beam, 0.13, 4);
            round(x, y, s * 0.45, 0.86 * s, 1.84 * s, leaf, 0.09, 6);
            if (fine) round(x, y, 1.29 * s, 0.63 * s, 1.47 * s, 0x527643, 0, 6);
        }
        function yurt(x: number, y: number, s: number) {
            round(x, y, 0, 1.56 * s, 1.36 * s, wall, 1.48 * s);
            round(x, y, 1.18 * s, 1.55 * s, 0.21 * s, accent);
            round(x, y, 1.39 * s, 1.63 * s, 0.85 * s, roof, 0.44 * s);
            round(x, y, 2.22 * s, 0.44 * s, 0.2 * s, beam);
            box(x, y + 1.52 * s, 0.1, 0.65 * s, 0.18 * s, 1.01 * s, dark);
        }
        function home(x: number, y: number, s: number, i: number) {
            if (t === 'steppe') {
                yurt(x, y, s * 0.87);
                return;
            }
            if (t === 'arctic' || t === 'celtic') {
                round(x, y, 0, 1.34 * s, 1.35 * s, wall);
                if (t === 'arctic') dome(x, y, s, 1.43 * s, wall);
                else round(x, y, 1.31 * s, 1.67 * s, 1.73 * s, roof, 0.28 * s);
                box(x, y + 1.33 * s, 0.05, 0.62 * s, 0.63 * s, 1.05 * s, dark);
                return;
            }
            const w = 2.55 * s,
                d = 2.06 * s,
                h = (1.55 + 0.38 * (i % 3)) * s;
            // The smallest settlements rely on roof and porch silhouettes alone.
            if (t === 'archipelago') {
                for (const a of [-1, 1])
                    for (const b of [-1, 1]) box(x + a * w * 0.4, y + b * d * 0.38, 0, 0.22, 0.22, 0.83 * s, beam);
                box(x, y, 0.8 * s, w, d, h - 0.8 * s, wall);
            } else box(x, y, 0, w, d, h, wall);
            if (fine) {
                windows(x, y, 0, w, d, h, 2);
                if (rank <= 1) {
                    box(x, y + d * 0.5, 0, w * 0.18, 0.2, h * 0.68, beam);
                    if (east) peak(x, y + d * 0.5, h * 0.66, w * 0.58, 0.9, 0.38, roof);
                }
            }
            if (rank < 2) {
                if (t === 'japanese') box(x, y + d * 0.5, 0, w * 0.94, 0.84, 0.39 * s, beam);
                if (t === 'korean') box(x, y, 0, w + 0.52, d + 0.64, 0.55 * s, 0xa99277);
                if (t === 'jiangnan') for (const k of [-1, 1]) box(x + k * w * 0.48, y, 0, 0.26, d, h + 0.56 * s, wall);
                if (t === 'shancheng') box(x - w * 0.35, y + 0.68 * d, 0, 0.34 * w, 0.45 * d, h * 0.87, beam);
                if (t === 'mediterranean') box(x, y + d * 0.48, 0, 1.28 * s, 0.56 * s, 0.47 * s, wall);
                if (t === 'west') box(x + 0.6 * s, y - 0.34 * s, h, 0.49 * s, 0.55 * s, 1.85 * s, beam);
                if (t === 'boreal')
                    for (const k of [-1, 1]) box(x + k * w * 0.48, y, 0, 0.25 * s, d + 0.36 * s, h, beam);
                if (t === 'southasian') round(x, y, h + 1.49 * s, 0.21 * s, 1.03 * s, gold, 0, 5);
                if (t === 'sylvan') round(x, y, h, 0.91 * w, 2.58 * s, roof, 0.13, 7);
                if (t === 'astral') round(x, y, h, 0.67 * s, 3.28 * s, accent, 0.03, 5);
                if (t === 'slavic') dome(x, y, h + 0.86 * s, 0.85 * s, accent, true);
                if (t === 'iranian') box(x + w * 0.27, y - 0.36 * d, h, 0.64 * s, 0.69 * s, 1.79 * s, wall);
                if (t === 'dwarven') box(x, y + 0.48 * d, 0, w * 0.54, 0.63 * s, h * 0.94, roof);
            }
            if (t === 'swahili') {
                for (const k of [-1, 1]) box(x + k * w * 0.42, y + d * 0.69, 0, 0.26 * s, 0.26 * s, h * 0.85, beam);
                box(x, y + d * 0.59, h * 0.81, w * 1.05, d * 0.36, 0.27 * s, roof);
            }
            if (desert || t === 'dwarven') {
                box(x, y, h, w * 1.09, d * 1.09, 0.28, roof);
                if (i % 2) box(x - 0.24, y, h + 0.22, w * 0.57, d * 0.77, 0.88, wall);
            } else if (t === 'slavic' && i % 4 === 0) {
                dome(x, y, h, 1.15 * s, roof, true);
            } else {
                const color = i % 4 === 2 && !east && t !== 'astral' ? accent : roof;
                peak(x, y, h, w + 0.52, d + 0.51, s * (east ? 0.96 : t === 'fjord' ? 2.38 : 1.63), color, east && fine);
                if (fine && !east && i % 2 && !(t === 'west' && rank < 2))
                    box(x - 0.65 * s, y, h, 0.38, 0.49, 1.86 * s, beam);
            }
        }
        function landmark() {
            // Only the main masonry hall has a raised footing. Tents, stilts and
            // free-standing towers meet the terrain independently.
            const masonry = !tents && !['archipelago', 'celtic', 'sylvan', 'astral'].includes(t);
            const z = !masonry ? 0 : palace ? 1.9 : city ? 1.2 : 0.68;
            if (masonry) {
                const w = t === 'dwarven' ? 7.9 : east || desert ? 7.2 : 6.76;
                box(0, east ? -0.3 : 0, 0, w, w * 0.88, z, t === 'dwarven' ? roof : 0xa79b87, 0.91);
                if (fine && east) {
                    for (let step = 0; step < 3; step++)
                        box(0, 3.74 - 0.42 * step, 0, 2.37, 0.52, z * ((step + 1) / 4), 0xd6c7aa);
                }
            }
            switch (t) {
                case 'east':
                case 'korean':
                case 'jiangnan':
                case 'shancheng':
                case 'japanese': {
                    const gilded = t === 'east' && (palace || office === 'capital');
                    if (t === 'japanese' || v === 1 || t === 'shancheng') {
                        box(0, 0, z, 6.35, 5.45, 1.3, t === 'japanese' ? 0x77685e : beam, 0.82);
                        pagoda(0, 0, z + 1.3, t === 'japanese' ? 7.45 : 5.6, rank + (t === 'japanese' ? 0 : 1));
                    } else {
                        const lower = city ? 3.36 : 2.7,
                            upper = city ? 2.85 : 2.18;
                        const second = z + lower * 1.32;
                        hall(0, -0.46, z, 6.3, 4.65, lower, gilded ? accent : roof);
                        hall(0, -0.46, second, 4.64, 3.14, upper, gilded ? accent : roof);
                        if (palace || (rank === 3 && v === 2))
                            hall(0, -0.46, second + upper * 1.34, 3.18, 2.08, 1.97, roof);
                    }
                    if (!palace && (t === 'jiangnan' || v === 2))
                        pagoda(-5.26, -3.36, 0, t === 'jiangnan' ? 2.84 : 3.3, city ? 3 : 2);
                    if (t === 'shancheng') hall(0, 3.2, 0, 4.5, 1.3, 1.85, roof);
                    if (t === 'korean') box(0, 2.31, z, 4.6, 0.55, 1.85, beam);
                    break;
                }
                case 'west':
                case 'mediterranean': {
                    const cathedral = t === 'mediterranean' || v === 1;
                    box(0, 0, z, 5.68, 4.93, 3.97, wall);
                    windows(0, 0, z, 5.68, 4.93, 3.97, 4);
                    peak(0, 0, z + 3.97, 6.47, 5.43, cathedral ? 2.5 : 2, roof);
                    if (!city) {
                        if (t === 'mediterranean') dome(-0.52, -0.58, z + 5.14, 2.1, accent);
                        else tower(-2.7, 1.49, 0, 1.57, 6.32, accent);
                    } else if (cathedral) {
                        if (t === 'mediterranean') dome(0, -0.64, z + 5.06, 2.26, v === 2 ? accent : roof);
                        for (const k of [-1, 1]) {
                            const x = 2.28 * k;
                            box(x, 2.15, z, 1.94, 2, 6.27, wall);
                            windows(x, 2.15, z + 3.8, 1.94, 2, 2.4, 2);
                            peak(x, 2.15, z + 6.27, 2.34, 2.34, 3.5, accent);
                        }
                    } else {
                        for (const x of [-2.92, 2.92])
                            for (const y of [-2.3, 2.3])
                                tower(x, y, 0, 1.16, z + (y < 0 ? 6.2 : 4.4), v === 2 ? roof : accent);
                        tower(0, -1, z, 1.59, palace ? 8.6 : 6.41, accent);
                    }
                    box(0, 2.54, z, 1.24, 0.32, 2.42, dark);
                    break;
                }
                case 'slavic': {
                    box(0, 0, z, 5.8, 4.94, 3.56, wall);
                    for (const x of [-2.28, 2.28])
                        for (const y of [-1.75, 1.75]) {
                            round(x, y, z, 1.12, 5, wall);
                            dome(x, y, z + 5, 1.24, roof, true);
                        }
                    round(0, 0, z, 1.94, 6.52, wall);
                    dome(0, 0, z + 6.52, 1.98, accent, true);
                    break;
                }
                case 'mideast':
                case 'iranian':
                case 'swahili': {
                    box(0, 0, z, 6.38, 5.43, 3.58, wall);
                    box(0, 0, z + 3.44, 6.62, 5.65, 0.42, roof);
                    dome(0, -0.42, z + 3.84, 2.56, accent, t === 'iranian');
                    const count = t === 'swahili' ? 1 : palace ? 4 : t === 'iranian' ? (city ? 4 : 2) : city ? 2 : 1;
                    for (let i = 0; i < count; i++) {
                        const x = i % 2 === 0 ? -3.23 : 3.23,
                            y = i < 2 ? -2.48 : 2.48;
                        round(x, y, 0, 0.6, z + 7.9, wall, 0.36);
                        round(x, y, z + 5.62, 0.78, 0.47, roof);
                        round(x, y, z + 7.72, 0.57, 1.95, accent, 0);
                    }
                    box(0, 2.92, z, 2.7, 0.83, 4.72, wall);
                    box(0, 3.36, z, 1.7, 0.18, 3.5, roof);
                    box(0, 3.48, z, 1.14, 0.15, 2.98, dark);
                    break;
                }
                case 'southasian': {
                    for (let i = 0; i < 7; i++) {
                        const w = 5.77 - i * 0.68;
                        box(0, -0.5, z + i * 1.19, w, w * 0.87, 1.08, i % 2 === 0 ? wall : roof, 0.86);
                        box(0, -0.5, z + i * 1.19 + 0.94, w + 0.13, w * 0.87 + 0.13, 0.27, accent);
                    }
                    dome(0, -0.5, z + 8.33, 0.95, gold);
                    for (const x of [-2.93, 2.93]) {
                        box(x, 2, z, 1.77, 1.78, 3.34, roof);
                        dome(x, 2, z + 3.34, 1.02, accent);
                    }
                    break;
                }
                case 'steppe':
                    yurt(0, 0, 2.55);
                    round(0, 0, 6.09, 0.68, 1.42, accent, 0);
                    flag(0, 0, 7.1);
                    break;
                case 'arctic':
                    round(0, 0, 0, 3.74, 0.65, wall, 3.64);
                    dome(0, 0, 0.65, 3.64, wall);
                    box(0, 3.22, 0, 2.6, 3, 1.83, roof);
                    box(0, 4.77, 0, 1.53, 0.28, 1.54, dark);
                    flag(2.2, -1.59, 2.73, 1.8);
                    break;
                case 'celtic':
                    round(0, 0, z, 3.27, 3.8, wall);
                    round(0, 0, z + 3.8, 3.94, 3.51, roof, 0.35);
                    tower(-3, -2, z, 1.24, 7, accent);
                    break;
                case 'fjord':
                case 'boreal':
                case 'archipelago': {
                    const stilts = t === 'archipelago';
                    const h = stilts ? 2.14 : z;
                    if (stilts) for (const x of [-2.6, -0.93, 0.93, 2.6]) box(x, 0, 0, 0.28, 3.67, h, beam);
                    box(0, 0, h, 6.5, 4.16, 3, wall);
                    windows(0, 0, h, 6.5, 4.16, 3, 4);
                    peak(0, 0, h + 3, 7.86, 5.6, 4.46, roof, stilts);
                    if (t === 'fjord') for (const x of [-3, 3]) round(x, 0, h + 5, 0.44, 3.74, accent, 0);
                    if (t === 'boreal' || v === 1) tower(2.31, -1.6, h, 1.32, 5.2, roof);
                    break;
                }
                case 'sylvan':
                    round(0, 0, z, 2.01, 7.53, beam, 1.08);
                    round(0, 0, z + 4.1, 3.71, 0.75, wall);
                    for (const [x, y, k] of [
                        [-2.22, -0.54, 2.88],
                        [2.1, 0.52, 2.55],
                        [0, 0, 3.37]
                    ]) {
                        const h = z + (x === 0 ? 7.32 : 5);
                        round(x, y, h, k * 0.48, k * 0.51, roof, k);
                        round(x, y, h + 0.51 * k, k, 1.08 * k, accent, 0);
                    }
                    break;
                case 'astral':
                    for (const x of [-2.42, 2.42, 0]) {
                        const h = x ? 5.33 : 8.4;
                        round(x, 0, z, 1.36, h, wall, 0.81);
                        round(x, 0, z + h - 1, 1.53, 0.82, gold, 1.46);
                        round(x, 0, z + h, 1.6, 4.2, x ? roof : accent, 0);
                    }
                    break;
                case 'dwarven':
                    for (let i = 0; i < 4; i++) {
                        const w = 7.33 - i * 1.52;
                        box(0, -0.25, z + i * 2, w, w * 0.83, 1.93, wall, 0.88);
                        box(0, -0.25, z + i * 2 + 1.84, w + 0.23, w * 0.83 + 0.1, 0.33, roof);
                    }
                    box(0, 2.41, z, 2.06, 1.46, 3.75, accent);
                    box(0, 3.25, z, 1.33, 0.35, 2.87, dark);
                    break;
            }
        }
        function perimeter() {
            const stone = east ? 0xa79883 : t === 'west' ? 0xc4ab87 : wall;
            for (const k of [-1, 1]) {
                box(k * 8.28, 0, -0.5, 1.1, 16.8, 2.68, stone, 0.9);
                box(0, k * 8.28, -0.5, 16.8, 1.1, 2.68, stone, 0.9);
                box(k * 8.28, 0, 2.14, 0.93, 16.88, 0.28, beam);
                box(0, k * 8.28, 2.14, 16.88, 0.93, 0.28, beam);
                if (fine)
                    for (let i = -6; i <= 6; i += 2) {
                        box(i, k * 8.28, 2.4, 1.14, 0.86, 0.62, stone);
                        box(k * 8.28, i, 2.4, 0.86, 1.14, 0.62, stone);
                    }
                for (const j of [-1, 1]) {
                    const x = k * 8.06,
                        y = j * 8.06;
                    if (east) {
                        box(x, y, -0.65, 2.34, 2.34, 3.75, stone, 0.79);
                        hall(x, y, 3.1, 1.78, 1.54, 1.34, roof);
                    } else if (t === 'dwarven' || desert) {
                        box(x, y, -0.63, 2.66, 2.66, 5, stone, 0.76);
                        box(x, y, 4.22, 2.2, 2.2, 0.49, roof);
                    } else tower(x, y, -0.57, 1.29, 4.42, roof, false);
                }
            }
            box(0, 8.28, -0.68, 4.21, 2.15, 3.51, stone);
            box(0, 9.41, 0.16, 1.66, 0.29, 2.13, dark);
            if (east) hall(0, 8.22, 2.82, 3.73, 1.74, 1.82, t === 'east' ? accent : roof);
            else box(0, 8.3, 2.8, 4.54, 2.62, 0.72, roof);
            if (palace || office === 'capital') flag(-8.08, 8.04, east ? 5.17 : 5.36);
        }

        function pass(ruin: boolean) {
            const stone = 0xaca18e;
            for (const k of [-1, 1]) {
                for (let i = 0; i < 5; i++) {
                    if (ruin && i === 2) continue;
                    const x = k * (2.15 + i * 1.8),
                        y = i * (i - 2) * 0.21;
                    const h = ruin ? 0.64 + (i % 2) : 2.06 + i * 0.12;
                    box(x, y, -0.47, 2.03, 1.78, h + 0.47, stone, 0.87);
                    box(x, y, h, 1.92, 1.52, 0.19, 0x776f62);
                    for (const edge of [-1, 1]) {
                        box(x, y + edge * 0.66, h + 0.17, 1.95, 0.25, 0.28, stone);
                        if (fine && !ruin)
                            for (const dx of [-0.64, 0, 0.64])
                                box(x + dx, y + edge * 0.66, h + 0.43, 0.4, 0.27, 0.31, stone);
                    }
                }
                box(k * 8.7, 1, -0.5, 3.15, 3.24, ruin ? 1.91 : 4.3, stone, 0.85);
                if (ruin) continue;
                box(k * 8.7, 1, 3.67, 2.92, 3.02, 0.42, beam);
                if (east) hall(k * 8.7, 1, 4.04, 1.92, 1.82, 1.2, roof);
                else
                    for (const u of [-1, 1])
                        for (const j of [-1, 1]) box(k * 8.7 + u, 1 + j, 4, 0.75, 0.75, 0.93, wall);
                box(k * 1.95, 0, -0.46, 1.66, 3.9, 4.15, stone);
            }
            if (ruin) return;
            box(0, 0, 2.73, 5.63, 3.98, 1.18, stone);
            box(0, 0, 3.86, 6, 4.17, 0.42, beam);
            if (east) {
                hall(0, 0, 4.2, 4.55, 3.4, 1.94, roof);
                hall(0, 0, 7.2, 3.17, 2.4, 1.27, roof);
            } else {
                box(0, 0, 4.24, 4.47, 3.22, 2.57, wall);
                windows(0, 0, 4.24, 4.47, 3.22, 2.57, 3);
                if (desert) dome(0, 0, 6.8, 1.65, accent);
                else peak(0, 0, 6.8, 5.4, 3.91, 2.13, roof);
            }
            flag(-2.52, 1.81, 4.2);
        }
        // The same three settlement silhouettes as the deep city view. At atlas
        // scale a single cluster, fan or lantern identifies the central hall.
        function deepTown(realm: NonNullable<ReliefTown['deep']>) {
            const rock = 0x785345,
                copper = 0xc38a50,
                pearl = 0xf2e6c5,
                glass = 0x5fc9cb;
            const radius = [2.65, 3.18, 3.55, 4.06, 4.55][rank];
            const height = [1.62, 2.28, 3.15, 3.92, 4.56][rank];
            const distance = [4.43, 5.43, 6.25, 8.03, 9.71][rank];
            const count = [1, 2, 4, 6, 8][rank];
            const crest = office === 'capital' ? 0xffbf49 : office === 'seat' ? 0xffdd92 : pearl;

            function stone(x: number, y: number, r: number, h: number, main: boolean) {
                box(x, y, 0, r * 2, r * 1.76, h, rock, 0.85);
                box(x, y, h, r * 1.86, r * 1.62, 0.4, copper);
                box(x, y, h + 0.4, r * 1.54, r * 1.31, 0.32 * r, 0x50404a, 0.75);
                if (fine) box(x, y + r * 0.814, 0.07, r * 0.48, 0.18, h * 0.78, 0xf3b354);
                if (!main) return;
                // A hooded shaft carries a staggered crown of mineral crystals.
                const z = h + 0.4 + r * 0.32;
                box(x, y, z, r * 1.2, r, 0.44, office ? crest : 0xe39d46);
                function shard(dx: number, dy: number, w: number, rise: number, ink: number) {
                    const n = fine ? 6 : 4;
                    const shoulder = ring(x + dx * 1.29, y + dy * 1.32, z + 0.7 * rise, w * 0.77, n);
                    band(ring(x + dx, y + dy, z + 0.32, w, n), shoulder, ink, false);
                    band(shoulder, ring(x + dx * 1.53, y + dy * 1.48, z + rise, 0.045, n), ink);
                }
                const rise = [2.45, 3.53, 5.52, 7.15, 8.5][rank];
                shard(0, 0, r * 0.31, rise, 0x76ecdf);
                if (rank > 0) shard(-r * 0.39, r * 0.13, r * 0.209, rise * 0.67, 0x429dbb);
                if (rank > 1) shard(r * 0.37, -r * 0.17, r * 0.22, rise * 0.78, 0x62bdd8);
                if (city) shard(r * 0.14, r * 0.31, r * 0.17, rise * 0.52, 0xb2f6dd);
            }
            function chamber(x: number, y: number, r: number, h: number, main: boolean) {
                const reef = realm === 'reef';
                const n = main ? (fine ? 12 : 8) : fine ? 8 : 6;
                const neck = ring(x, y, h, r * 0.79, n);
                const rim = ring(x, y, h + 0.38, r, n);
                const shoulder = ring(x, y, h + 0.38 + r * 0.53, r * 0.8, n);
                if (reef)
                    for (let i = 1; i < n; i += 2) {
                        rim[i][2] += r * 0.23;
                        shoulder[i][0] = x + (shoulder[i][0] - x) * 0.63;
                        shoulder[i][1] = y + (shoulder[i][1] - y) * 0.63;
                    }
                band(ring(x, y, 0, r * 0.86, n), neck, reef ? 0x4b938b : 0x435c73, false);
                band(neck, rim, main ? crest : pearl, false);
                band(rim, shoulder, reef ? 0x419e93 : 0x598eaa, false);
                const z = h + 0.38 + r * 0.89;
                band(shoulder, ring(x, y, z, r * 0.31, n), glass);
                if (!main) return;
                if (reef) {
                    // Branch tips are offset from the trunk, not painted on the dome.
                    for (const side of [-1, 1]) {
                        const a = x + side * r * 0.56,
                            b = x + side * r * 0.93;
                        const tip = z + 0.62 + rank * (side < 0 ? 0.68 : 1.01);
                        const fork = ring(b, y, z, r * 0.16, 5);
                        band(ring(a, y, h + 0.46, r * 0.21, 5), fork, 0xb34e3d, false);
                        band(fork, ring(b + side * 0.56, y, tip, r * 0.105, 5), 0xef8253);
                        if (rank > 0) band(fork, ring(a, y + 0.36, tip - 0.36, r * 0.079, 5), 0xffa066);
                    }
                    if (city) round(x, y, z, r * 0.28, 1.24, pearl, 0.27, 6);
                } else {
                    round(x, y, z, r * 0.35, 0.49, crest, r * 0.31, 8);
                    if (rank >= 2) {
                        round(x, y, z + 0.49, r * 0.31, rank * 0.71, 0x274f68, r * 0.28, 8);
                        round(x, y, z + 0.49 + rank * 0.71, r * 0.38, 0.72, glass, r * 0.22, 8);
                    }
                }
            }
            const home = realm === 'cave' ? stone : chamber;
            home(0, 0, radius, height, true);
            for (let i = 0; i < count; i++) {
                // Keep the rock city's entrance open between the outer halls.
                const a =
                    realm === 'cave' && rank >= 2
                        ? Math.PI * 0.5 + ((i + 1) * 2 * Math.PI) / (count + 1) + 0.065 * (v - 1)
                        : (i * 2 * Math.PI) / count + 0.22 * v;
                const c = Math.cos(a),
                    s = Math.sin(a);
                const x = distance * c,
                    y = distance * s;
                const large = city && i % 3 === 0;
                const r = large ? 2.04 : 1.42 + 0.13 * ((i + v) % 3);
                home(x, y, r, large ? 3.32 : 1.55, false);
                if (large && palace) {
                    if (realm === 'cave') round(x, y, 4.34, 0.77, 2.9, 0x79dbd6, 0.09, 5);
                    else if (realm === 'reef') round(x, y, 5.45, 0.49, 1.83, 0xf68854, 0.14, 5);
                    else round(x, y, 5.45, 0.74, 1.39, pearl, 0.48, 6);
                }
                if (realm === 'sealed') {
                    // A covered pressure passage runs from each satellite to the core.
                    const passage = (z: number, w: number): Point[] => [
                        [s * w, -c * w, z],
                        [x + s * w, y - c * w, z],
                        [x - s * w, y + c * w, z],
                        [-s * w, c * w, z]
                    ];
                    band(passage(0, 0.72), passage(1.26, 0.56), 0x94bfc3);
                }
            }
            if (rank >= 2 && realm === 'cave') {
                for (const k of [-1, 1]) box(k * 1.6, distance, 0, 1.22, 2.44, 3.34, rock);
                box(0, distance, 3.31, 5.16, 2.75, 0.79, copper);
            }
            // Seats use a single beacon, capitals a pair, independent of population.
            if (office) {
                for (const k of office === 'capital' ? [-1, 1] : [1]) {
                    const x = k * radius * 0.68,
                        y = radius * 0.83;
                    round(x, y, 0, 0.48, height + 1.35, realm === 'cave' ? rock : 0x375469, 0.39, 5);
                    round(x, y, height + 1.35, 0.63, 1.25, crest, 0.16, 5);
                }
            }
        }
        // At atlas scale a sight must read by silhouette, even when the label is culled.
        // Keep the same model units as the city walls so both share depth and shadow maps.
        function monumentFootprint(id: string) {
            // Use the same low remains as the close view. Large landmarks need
            // their ground plan here, not the crown projected onto the ground.
            const special: Record<string, string> = {
                'tomb-pyramid': 'pyramid', 'sanc-ziggurat': 'pyramid', 'palace-hanging': 'terraceStack',
                'sanc-tree': 'treeRaw', 'magic-tree': 'treeRaw', 'magic-spire': 'tower',
                'sanc-dome': 'dome', 'tomb-dome': 'dome', 'sanc-henge': 'stoneCircle',
                'monu-arch': 'archGate', 'magic-gate': 'grandGate', 'magic-rainbow': 'bridgeSpan',
                'city-aqueduct': 'bridgeSpan', 'harbor-lighthouse': 'tower', 'fort-star': 'starBastionRing'
            };
            const family: Record<string, string> = {
                tower:'tower', harbor:'roundHarbor', market:'bazaarGrid', tomb:'mound', bridge:'bridgeSpan',
                arena:'amphitheater', monu:'monolith', acad:'colonnade', garden:'terrace',
                fort:'starBastionRing', city:'bazaarGrid'
            };
            const role = special[id] ?? family[id.split('-')[0]] ?? 'hall';
            const form=town.formSeed??0;
            return LandmarkBuildings.mesh({
                kind:'vestige',role,form,culture:t,variant:v,x:0,y:0,angle:0,
                w:18,d:role==='bridgeSpan'?6:15, h:1.84,
            },fine,'lost');
        }
        function monument(id: string) {
            const { count, jitter, phase } = LandmarkKits.variation(town.formSeed ?? 0);
            const relief = jitter(1),
                wings = count(2, 2, 4);
            const magic = id.startsWith('magic-');
            const stone = magic ? 0x575377 : 0xe3c899,
                trim = magic ? 0x80e1da : gold;
            const blue = 0x358387,
                leaf = 0x527b46,
                ice = 0xa5dcde;
            const pair = [-1, 1];
            function needle(x: number, y: number, z: number, h: number, r: number, ink: number) {
                round(x, y, z, r, h * 0.67, ink, r * 0.65, 5);
                round(x, y, z + h * 0.67, r * 0.65, h * 0.33, trim, 0, 5);
            }
            function arcade(z: number, y: number, bays: number) {
                const count = bays + wings - 3;
                for (let i = 0; i < count; i++)
                    box(((i - (count - 1) / 2) * 12) / (count - 1), y, z, 1.25, 1.8, 4.8, stone);
                box(0, y, z + 4.8, 14, 2.3, 1.1, trim);
            }
            function court(z: number, width: number, depth: number) {
                box(0, 0, z, width, depth, 1.2, stone, 0.96);
                box(0, 0, z + 1.2, width - 0.4, depth - 0.4, 0.48, trim);
            }
            function oval(x: number, y: number, z: number, r: number, h: number, ink: number, stretch = 1) {
                const n = fine ? 20 : 12;
                const rim = (a: number, b: number) =>
                    ring(x, y, a, b, n).map(([u, v, w]): Point => [u, y + (v - y) * stretch, w]);
                const outer = rim(z + h, r),
                    inner = rim(z + h, r - 1.85);
                band(rim(z, r), outer, ink, false);
                band(outer, inner, trim, false);
                band(inner, rim(z, r - 1.85), ink, false);
            }
            function idol(x: number, y: number, h: number) {
                box(x, y, 0, 4.3, 4.2, h * 0.22, stone, 0.87);
                box(x, y, h * 0.22, 2.55, 2.62, h * 0.5, 0x947654, 1.38);
                box(x, y, h * 0.72, 2.77, 3, h * 0.28, stone, 0.89);
                box(x, y + 1.57, h * 0.75, 0.79, 0.62, 1.24, stone);
            }
            function spires(ink: number) {
                for (const k of pair)
                    for (const j of pair) needle(k * 5.1, j * 4.3, 0, 8.1 + 2 * relief + j * jitter(6), 1.46, ink);
            }
            function grove(z: number) {
                for (const k of pair)
                    for (let i = 0; i < wings; i++) {
                        const x = k * 4.65,
                            y = (8.2 * i) / (wings - 1) - 4.1,
                            h = 2.24 + 0.76 * jitter(10 + i + 4 * k);
                        round(x, y, z, 0.45, h, beam);
                        dome(x, y, z + h - 0.2, 1.88, leaf);
                    }
            }
            switch (id) {
                case 'city-canal':
                case 'city-lake':
                case 'city-reef':
                    round(0, 0, 0, 8.8, 1, blue);
                    for (const k of pair) {
                        box(4 * k, 0, 0, 5.35, 12, 2.2, stone);
                        hall(4 * k, -2, 2.2, 3.35, 4, 3.74 + relief + k * 0.67 * jitter(3), roof);
                        if (id === 'city-reef') tower(k * 4, 3, 2.2, 1.6, 3.5, roof);
                    }
                    box(0, 2, 2.15, 4, 2, 0.8, trim);
                    if (wings > 2) box(0, -4, 2.15, 4, 1.4, 0.68, stone);
                    if (id === 'city-lake') pagoda(0, 2, 2.95, 4, 3);
                    break;
                case 'city-aqueduct':
                    arcade(0, 3, 5);
                    arcade(5.9, 3, 5);
                    for (const k of pair) hall(k * 3, -3, 0, 4.5, 4, 4.29 + 1.17 * relief, roof);
                    break;
                case 'city-peak':
                case 'city-cliff':
                case 'palace-peak':
                case 'palace-rock':
                case 'sanc-grotto':
                case 'sanc-cliff':
                case 'tomb-rockcut':
                case 'monu-relief':
                    round(0, -2, 0, 8, 10, 0x907760, 5.53 + 0.89 * relief, 6 + wings);
                    if (id === 'monu-relief') idol(0, 4.6, 9);
                    else if (id === 'tomb-rockcut') arcade(0, 4, 4);
                    else if (id === 'sanc-grotto') {
                        for (const x of [-3, 0, 3]) round(x, 4, 0, 1.32, 4, dark, 0.43);
                    } else {
                        hall(0, -2, 10, 6.5, 4, 3.35, trim);
                        if (id === 'palace-rock') arcade(0, 4.6, 5);
                        if (id === 'sanc-cliff') pagoda(0, 4.5, 0, 5, 3);
                        if (id === 'city-cliff') for (const k of pair) hall(k * 3, 4, 0, 4.5, 3, 3, roof);
                        if (id === 'city-peak') for (const k of pair) tower(k * 5, 3, 0, 1.6, 4, roof);
                        if (id === 'palace-peak') for (const k of pair) needle(k * 3.5, 1, 10, 4, 0.84, trim);
                    }
                    break;
                case 'city-under':
                    deepTown('cave');
                    for (const k of pair) needle(k * 6.1, -3, 0, 6.37 + 2.1 * jitter(k + 4), 1.3, stone);
                    break;
                case 'city-round':
                    oval(0, 0, 0, 8.6, 3.5, stone);
                    tower(0, 0, 0, 3.1, 6.3 + 1.9 * relief, roof, false);
                    for (const k of pair) tower(4 * k, 2, 0, 1.5, 4, roof);
                    break;
                case 'city-floating':
                    // A suspended citadel, with two smaller, offset islands and thin falls.
                    round(0, 0, 1.5, 0.44, 4.7, beam, 5.9);
                    oval(0, 0, 6.2, 6.3, 0.8, trim);
                    oval(0, 0, 7, 5.9, 0.6, leaf);
                    tower(0, -1, 7.6, 2.1, 4.7, roof);
                    for (const k of pair) {
                        const z = 6 + 1.95 * k * relief;
                        round(k * 7.3, 3, z - 3, 0.12, 3, stone, 2.3);
                        round(k * 7.3, 3, z, 2.45, 0.45, trim);
                        needle(k * 7.3, 3, z + 0.45, 4.36 + 1.25 * jitter(k + 4), 1.1, roof);
                        box(k * 3.2, 5, 1.2, 0.78, 0.4, 6.25, 0x7bd9d6);
                        if (fine) tower(k * 3.4, 1.4, 7.6, 1.07, 2.8, trim);
                    }
                    break;
                case 'city-temples':
                case 'sanc-complex':
                    pagoda(0, 0, 0, 7 + relief, wings + 2);
                    for (const k of pair) pagoda(k * 5.2, 3, 0, 4, id === 'city-temples' ? 3 : 2);
                    if (id === 'city-temples') for (const k of pair) pagoda(k * 5, -4, 0, 3.6, 3);
                    break;
                case 'city-mudtower':
                    for (const k of [-1, 0, 1])
                        for (const j of pair) {
                            const h = 10.3 - 2.78 * k * relief + j * 2.16 * jitter(8 + k);
                            box(k * 4.65, j * 2.42, 0, 4, 4, h, 0xbc7647, 0.76);
                            box(k * 4.65, j * 2.42, h, 3.3, 3.3, 0.72, wall);
                        }
                    break;
                case 'city-planned':
                case 'city-gleam':
                    perimeter();
                    landmark();
                    if (id === 'city-gleam') for (const k of pair) needle(k * 5.5, 0, 0, 11, 1.5, gold);
                    for (const k of pair)
                        for (const j of pair)
                            tower(5 * k, 5 * j, 0, 1.68, 4.31 + 1.18 * relief, id === 'city-gleam' ? gold : roof, false);
                    break;
                case 'palace-grand':
                case 'palace-summer':
                case 'palace-water':
                    if (id === 'palace-water') round(0, 0, 0, 9, 0.8, blue);
                    court(0, 13 + relief, 10);
                    if (wings >= 3) for (const k of pair) tower(5.36 * k, 3.1, 1.68, 1.26, 2.77 + relief, roof);
                    if (east) {
                        hall(0, -1, 1.68, 10, 5, 3.5, roof);
                        hall(0, -1, 6, 7, 3, 3.2, trim);
                    } else {
                        box(0, 0, 1.68, 10, 7, 4, wall);
                        dome(0, 0, 5.68, 3.45, trim, desert);
                    }
                    if (id === 'palace-grand') spires(roof);
                    else if (id === 'palace-summer') grove(1.68);
                    break;
                case 'palace-ice':
                case 'magic-frost':
                case 'magic-spire':
                    spires(ice);
                    needle(0, 0, 0, 13.81 + 1.93 * relief, 3.8, id === 'magic-spire' ? stone : ice);
                    if (id === 'magic-spire') oval(0, 0, 7, 5.4, 0.81, trim);
                    if (id === 'magic-frost') for (const k of pair) needle(k * 3.4, 1, 0, 11, 1.5, ice);
                    break;
                case 'palace-hanging':
                case 'magic-garden':
                case 'sanc-ziggurat':
                    for (let i = 0; i < 4; i++) {
                        const w = 14 - (2.57 + 0.39 * relief) * i,
                            z = i * 2.6;
                        box(0, 0, z, w, w, 2.2, stone, 0.9);
                        box(0, 0, z + 2.2, w, w, 0.4, id === 'sanc-ziggurat' ? 0xb15a35 : leaf);
                    }
                    if (id !== 'sanc-ziggurat') grove(5.2);
                    if (id === 'magic-garden') needle(0, 0, 10.4, 5, 1.5, trim);
                    else hall(0, 0, 10.4, 3.6, 3, 2.1, blue);
                    break;
                case 'palace-pillars':
                case 'sanc-pantheon':
                case 'sanc-oracle':
                case 'acad-library':
                case 'acad-university':
                case 'magic-library':
                case 'magic-academy':
                    court(0, 15, 11 + 1.21 * relief);
                    for (const k of pair) arcade(1.68, k * 3.62, id === 'palace-pillars' ? 7 : 5);
                    if (id === 'sanc-pantheon') dome(0, 0, 7.58, 5, blue);
                    else peak(0, 0, 7.58, 15, 11, 3.5, magic ? trim : roof, east);
                    if (id === 'magic-academy' || id === 'acad-university') spires(stone);
                    if (id === 'magic-academy') needle(0, 0, 10, 5.3, 1.7, trim);
                    if (id === 'magic-library' || id === 'acad-library') box(0, 0, 1.68, 10, 5, 5, beam);
                    if (id === 'magic-library') oval(0, 0, 10.5, 5, 0.76, trim);
                    if (id === 'sanc-oracle') needle(0, 0, 9, 5, 1.55, gold);
                    break;
                case 'sanc-dome':
                case 'tomb-dome':
                case 'arena-baths':
                case 'magic-fire':
                case 'magic-tide':
                    court(0, 14, 11);
                    round(0, 0, 1.68, 5 + 0.48 * relief, 4, stone);
                    dome(0, 0, 5.68, 5 + 0.48 * relief, id === 'magic-fire' ? 0xe67932 : blue, id === 'tomb-dome');
                    if (id === 'sanc-dome' || id === 'tomb-dome') spires(stone);
                    else if (id === 'arena-baths') for (const k of pair) dome(k * 5, 2, 1.68, 2.7, roof);
                    else if (id === 'magic-fire') needle(0, 0, 9, 6, 1.5, 0xe67a30);
                    else oval(0, 0, 0, 8, 2.4, trim);
                    break;
                case 'sanc-altar':
                case 'sanc-henge':
                case 'acad-observatory':
                case 'magic-well':
                case 'magic-stars':
                case 'monu-geoglyph':
                    round(0, 0, 0, 8.26 + 0.74 * relief, 1.8, stone);
                    if (id === 'sanc-henge') {
                        for (const [x, y] of ring(0, 0, 0, 6, 2 * wings + 3)) box(x, y, 1.8, 2, 2, 6, 0x8e8068);
                        oval(0, 0, 7.8, 7, 1.1, stone);
                    } else if (id === 'acad-observatory' || id === 'magic-stars') {
                        round(0, 0, 1.8, 4.6, 4, stone);
                        dome(0, 0, 5.8, 4.6, blue);
                        oval(0, 0, 8.4, 6, 0.7, trim);
                        needle(0, 0, 9, 5, 1.3, gold);
                        if (id === 'magic-stars') spires(stone);
                    } else {
                        oval(0, 0, 1.8, 6, 1.8, trim);
                        round(0, 0, 1.8, 3.6, id === 'sanc-altar' ? 3 : 0.47, id === 'magic-well' ? blue : beam);
                        if (id === 'monu-geoglyph') for (const k of pair) box(0, k * 2, 2.27, 7, 0.91, 0.5, trim);
                        if (id === 'magic-well') spires(stone);
                    }
                    break;
                case 'sanc-tree':
                case 'magic-tree':
                    round(0, 0, 0, 1.5, 9, beam, 1);
                    for (const [x, y] of ring(0, 0, 0, 3.22 + 0.84 * relief, 2 * wings + 1))
                        dome(x, y, 6, 4, magic ? blue : leaf);
                    dome(0, 0, 9, 4.8 + 0.76 * relief, magic ? trim : 0x859844);
                    if (magic) oval(0, 0, 5.3, 6.6, 0.9, trim);
                    oval(0, 0, 0, 7.6, 1.7, stone);
                    break;
                case 'sanc-sea':
                case 'tomb-island':
                case 'garden-myriad':
                case 'garden-floating':
                case 'garden-menagerie':
                    round(0, 0, 0, 8.7, 1, blue);
                    round(0, 0, 1, 6.9, 0.6, stone);
                    grove(1.6);
                    if (id === 'sanc-sea') pagoda(0, 0, 1.6, 6, 3);
                    if (id === 'tomb-island') box(0, 0, 1.6, 7, 7, 8, stone, 0.04);
                    if (id === 'garden-myriad') dome(0, 0, 1.6, 3, leaf);
                    if (id === 'garden-floating') hall(0, 0, 1.6, 5, 4, 3, blue);
                    if (id === 'garden-menagerie') oval(0, 0, 1.6, 4.2, 2, beam);
                    break;
                case 'tomb-pyramid': {
                    const courses = count(3, 5, 9),
                        rise = 10.34 + 2.13 * relief,
                        step = 12 / courses;
                    box(0, 0, 0, 16, 16, 1.1, 0xb58a58, 0.94);
                    for (let i = 0; i < courses; i++) {
                        const side = 14 - i * step;
                        const color = i === courses - 1 ? 0xf5dead : i % 2 ? 0xd8af70 : 0xe9c58a;
                        box(0, 0, 1 + (i * rise) / courses, side, side, rise / courses, color, 1 - (0.83 * step) / side);
                    }
                    box(0, 0, 1 + rise, 2.3, 2.3, 1.9, 0xe6ad43, 0.01);
                    for (const x of pair) box(x * 2.45, 6.95, 1, 2.3, 2, 3.25, 0xcda064, 0.72);
                    box(0, 7, 3.2, 4.45, 1.84, 0.68, 0x527482);
                    box(0, 7, 1, 2.2, 0.58, 2.22, 0x694d3b);
                    if (fine) {
                        box(0, 8.3, 0.14, 3.2, 2.8, 0.86, 0xe7cd94);
                        for (const k of pair) {
                            if (wings > 2) box(k * 6.5, 6.9, 1, 2.85, 2.85, 2.67, 0xefc789, 0.04);
                            needle(k * 3.38, 8.3, 0, 3.38, 0.54, 0xa05e3b);
                        }
                    }
                    break;
                }
                case 'tomb-terracotta':
                case 'magic-dragon':
                    box(0, 0, 0, 14, 14, 10, stone, 0.29 + 0.07 * relief);
                    box(0, 0, 10, 4.06 + 0.98 * relief, 4.06 + 0.98 * relief, 3, trim, 0.01);
                    if (id === 'tomb-terracotta') for (const x of [-5, -2.5, 0, 2.5, 5]) box(x, 7, 0, 1.4, 1.8, 3, beam);
                    if (id === 'magic-dragon') spires(stone);
                    break;
                case 'tomb-kurgan':
                    dome(0, -1, 0, 6.3, leaf);
                    for (const k of pair) dome(k * 4, 4, 0, 3.29 + 1.04 * relief, leaf);
                    needle(0, -1, 6, 3.5, 0.95, stone);
                    break;
                case 'tomb-dolmen':
                case 'monu-arch':
                case 'bridge-gate':
                case 'magic-seal':
                case 'magic-gate':
                    for (const k of pair) box(k * (4.59 + 0.48 * relief), 0, 0, 3.5, 4, 9, stone, 0.82);
                    box(0, 0, 9, 14, 5, 2.2, trim);
                    if (id === 'bridge-gate') peak(0, 0, 11.2, 16, 6, 3, roof, east);
                    if (id === 'monu-arch') box(0, 0, 11.2, 8, 3, 1.76, stone);
                    if (id === 'magic-seal') box(0, 0, 0, 6, 1.2, 9, blue);
                    if (id === 'tomb-dolmen') for (const k of pair) box(k * 3, -3, 0, 3, 3, 6, stone);
                    if (id === 'magic-gate') needle(0, 0, 2, 6, 1.9, trim);
                    break;
                case 'tower-highest':
                case 'tower-clock':
                case 'tower-leaning':
                case 'tower-spiral':
                case 'harbor-lighthouse':
                    if (id === 'tower-highest' && east) pagoda(0, 0, 0, 8.7 + relief, 3 + wings);
                    else {
                        const lean = id === 'tower-leaning' ? 1 : 0;
                        for (let i = 0; i < 4; i++) {
                            const x = lean * (i - 1.5),
                                r = 4 + 0.54 * relief - i * 0.53;
                            band(
                                ring(x, 0, i * 3, r, 8),
                                ring(x + lean, 0, i * 3 + 3, r - 0.42, 8),
                                i % 2 && id === 'harbor-lighthouse' ? 0xbb5536 : stone
                            );
                            round(x + lean, 0, i * 3 + 2.73, r + 0.08, 0.42, beam);
                            if (id === 'tower-spiral')
                                box(
                                    Math.cos(phase + i * 1.57) * r,
                                    Math.sin(phase + i * 1.57) * r,
                                    3 * i + 1,
                                    3,
                                    3,
                                    2,
                                    trim
                                );
                        }
                        if (id === 'tower-clock') {
                            box(0, 2.9, 6.4, 2.4, 0.5, 2.4, dark);
                            peak(0, 0, 12.15, 5.4, 5.4, 3.6, roof);
                        }
                        round(lean * 2.5, 0, 12.15, 2.3, 3.2, id === 'harbor-lighthouse' ? gold : roof, 0);
                    }
                    break;
                case 'monu-colossus':
                case 'monu-moai':
                case 'monu-buddha':
                    idol(0, 0, 13.68 + 2.09 * relief);
                    if (id === 'monu-moai') for (const k of pair) idol(k * 5, 2, 9);
                    if (id === 'monu-buddha') round(0, -3, 0, 6.5, 11, 0xa97e56, 4);
                    if (id === 'monu-colossus') for (const k of pair) box(k * 2.5, 0, 5, 1.7, 2, 5, stone);
                    break;
                case 'harbor-cothon':
                case 'harbor-arsenal':
                    round(0, 0, 0, 8.8, 1, blue);
                    if (id === 'harbor-cothon') oval(0, 0, 1, 8, 3, stone);
                    else for (const k of pair) hall(k * 4, 0, 1, 3, 9, 3.5, roof);
                    tower(0, -3, 1, 2, 6.76 + 1.87 * relief, trim, false);
                    break;
                case 'market-bazaar':
                case 'market-caravan':
                case 'market-emporium':
                case 'magic-forge':
                    for (const k of pair)
                        for (let j = 0; j < wings; j++) {
                            const x = (j - (wings - 1) * 0.5) * 3.46;
                            stall(x, k * (4.3 + 0.57 * relief), x === 0 ? trim : roof);
                            if (id === 'market-bazaar') dome(x, k * (4.3 + 0.57 * relief), 2, 1.9, blue);
                        }
                    if (id === 'magic-forge') {
                        round(0, 0, 0, 3.1, 9, stone, 2);
                        needle(0, 0, 9, 4, 1.4, 0xeb6920);
                    }
                    if (id === 'market-emporium') hall(0, 0, 0, 11, 3, 5, trim);
                    if (id === 'market-caravan') oval(0, 0, 0, 8.6, 2.2, stone);
                    break;
                case 'arena-colosseum':
                case 'arena-ballcourt':
                    if (id === 'arena-ballcourt')
                        for (const k of pair) box(0, k * 4.6, 0, 15, 4.2, 4.91 + relief, stone, 0.72);
                    else {
                        oval(0, 0, 0, 9, 6, stone, 0.77 + 0.11 * relief);
                        oval(0, 0, 6, 9.4, 1, trim, 0.77 + 0.11 * relief);
                        if (fine)
                            for (const [x, y] of ring(0, 0, 0, 8.8, 16))
                                box(x, y * (0.77 + 0.11 * relief), 0, 1, 1, 4, dark);
                    }
                    break;
                case 'fort-cliff':
                case 'fort-sea':
                case 'fort-star':
                case 'magic-guard':
                    if (id === 'fort-sea') round(0, 0, 0, 9.2, 1.3, blue);
                    if (id === 'fort-cliff') round(0, 0, 0, 8, 5, 0xa58a6f, 6);
                    for (const [x, y] of ring(0, 0, 0, 6.56 + 0.66 * relief, id === 'fort-star' ? wings + 3 : 4)) {
                        if (id === 'magic-guard') idol(x, y, 9);
                        else tower(x, y, 0, 2.14, 6, roof, false);
                    }
                    box(0, 0, 0, 8, 8, 9, stone, 0.84);
                    box(0, 0, 9, 7.8, 7.8, 1.4, trim);
                    break;
                case 'bridge-grand':
                case 'bridge-covered':
                case 'magic-rainbow':
                    for (let i = -3; i <= 3; i++) {
                        const h = 7 - i * i * 0.5 + relief * (4 - i * i) * 0.19;
                        box(i * 2.46, 0, h, 2.53, 4, 1.68, trim);
                        if (i % 2) box(i * 2.46, 0, 0, 1.66, 3.5, h, stone);
                    }
                    if (id === 'bridge-covered') {
                        for (const k of pair) for (const j of pair) box(4.92 * k, j * 1.65, 6.66, 0.7, 0.7, 3.34, beam);
                        peak(0, 0, 10, 14, 5, 2.8, roof, true);
                    }
                    if (id === 'magic-rainbow') for (const k of pair) needle(k * 7, 0, 4, 7, 1, stone);
                    break;
            }
        }
        if (mods && !damaged) {
            const custom = mods.pieces(mods.iconKey(town), span(town) / 10);
            if (custom) {
                for (const p of custom) {
                    if (p.round) {
                        const ellipse = (w:number,d:number,z:number) => ring(0,0,z,.5,fine?12:7)
                            .map(([u,v]):Point=>[p.x+u*w,p.y+v*d,z]);
                        band(ellipse(p.w,p.d,p.z),ellipse(p.topW,p.topD,p.z+p.h),p.color);
                    } else band(rect(p.x,p.y,p.z,p.w,p.d),rect(p.x,p.y,p.z+p.h,p.topW,p.topD),p.color);
                }
                return new Float32Array(data);
            }
        }
        const motif = landform || wonder;
        const faces = wonder && age==='lost' && !LandmarkDistricts.has(wonder)
            ? monumentFootprint(wonder)
            : motif && LandmarkKits.model(motif, fine, town.formSeed, false, age, town.survey);
        if (faces) {
            for (const [ink, a, b, c] of faces) {
                if (a.alpha !== undefined || b.alpha !== undefined || c.alpha !== undefined) continue;
                const x = b[0] - a[0],
                    y = b[1] - a[1],
                    z = b[2] - a[2],
                    u = c[0] - a[0],
                    v = c[1] - a[1],
                    w = c[2] - a[2];
                const nx = y * w - z * v,
                    ny = z * u - x * w,
                    nz = x * v - y * u;
                const sun = (nx * sunX + ny * sunY + nz * 0.683) / (Math.hypot(nx, ny, nz) || 1);
                const lum = 0.87 + 0.36 * sun;
                for (const p of [a, b, c]) vertex(p, p.tint ?? ink, p[2] <= 0 ? lum * 0.72 : lum);
            }
            return new Float32Array(data);
        }
        if (landform) {
            if (landform !== 'magic-worldtree') return new Float32Array();
            const { count, jitter, phase } = LandmarkKits.variation(town.formSeed ?? 0);
            // Successive rings can be offset in both axes to form a bent column.
            function sweep(path: [number, number, number, number][], ink: number, n = 6) {
                let last = ring(...path[0], n);
                for (let i = 1; i < path.length; i++) {
                    const next = ring(...path[i], n);
                    band(last, next, ink, i === path.length - 1);
                    last = next;
                }
            }
            // Folded sprays have a dark underside and a smaller, sunlit crest.
            function spray(x: number, y: number, z: number, r: number, shade: number, light: number) {
                const section = (w: number, lift: number) =>
                    ring(x, y, z + r * lift, w * r, fine ? 9 : 6).map(([u, v, h], i): Point => [
                        u - lift * r * 0.3,
                        y + (v - y) * 0.83,
                        h + r * (0.095 * Math.sin(i * 3.6 + x) - (0.08 * (u - x)) / r)
                    ]);
                const edge = section(1, 0),
                    lip = section(0.72, 0.32);
                band(section(0.21, -0.46), edge, 0x144944, false);
                band(edge, lip, shade, false);
                band(lip, section(0.29, 0.53), light);
            }
            function motherTree() {
                const crown = LandmarkKits.treeCrown(town.formSeed ?? 0),
                    lean = 1.33 * jitter(2);
                const bark = 0x704028,
                    honey = 0xc18647,
                    jade = 0x198371,
                    spring = 0x77bc75;
                sweep(
                    [
                        [0, 0, 0, 3.2],
                        [0.4, 0, 3.3, 1.8],
                        [-0.36, 0, 6.2, 1.4],
                        [0.35, 0, 8.2, 1.85],
                        [0, 0, 11.6, 0.86]
                    ],
                    bark,
                    10
                );
                const { ridges, grove } = LandmarkKits.treeRoots(town.formSeed ?? 0);
                // Raise a round-backed fin above two buried toes along each root.
                // A horizontal sweep would leave the underside open on a falling slope.
                for (const ridge of ridges) {
                    const sections = ridge.map(([x, y, h, w], i) => {
                        const before = ridge[Math.max(0, i - 1)], after = ridge[Math.min(i + 1, ridge.length - 1)];
                        const dx = after[0] - before[0], dy = after[1] - before[1];
                        const scale = w / Math.hypot(dx, dy);
                        const across = (t: number, z: number): Point => [x - dy * scale * t, y + dx * scale * t, z];
                        return [across(-1, 0), across(-0.39, h * 0.89), across(0, h), across(0.58, h * 0.72), across(1, 0)];
                    });
                    for (let i = 1; i < sections.length; i++) {
                        const a = sections[i - 1], b = sections[i];
                        for (let j = 0; j < 4; j++)
                            side(a[j], b[j], b[j + 1], a[j + 1], j === 1 ? honey : j === 2 ? 0x955e32 : bark);
                    }
                }
                if (fine) {
                    for (const [x, y, r] of grove) {
                        round(x, y, 0, 0.19 * r, r, 0x544630, 0.1 * r, 5);
                        spray(x, y, r, r, 0x2b684d, r > 0.72 ? 0x8ca748 : 0x659852);
                    }
                }
                const boughs = count(4, 10, 14);
                for (let i = 0; i < boughs; i++) {
                    const a = phase + i * 2.4,
                        u = Math.cos(a),
                        v = Math.sin(a);
                    const tier = i / (boughs - 1);
                    const r = (i < 6 ? 6.15 : 3.75) * (crown === 'spire' ? 0.74 : 1) + 0.48 * jitter(8 + i);
                    const h = 8.51 + tier * (crown === 'broad' ? 2.61 : 4.23) + Math.sin(i * 2.2 + phase) * 0.86;
                    const x = u * r + lean * tier,
                        y = v * r,
                        reach = 2.97 + 0.48 * Math.cos(a * 4);
                    sweep(
                        [
                            [0, 0, 4.35 + i * 0.38, 0.92],
                            [x * 0.43 - v * 0.61, y * 0.43 + u * 0.61, h - 2.68, 0.75],
                            [x * 0.93, y * 0.93, h - 1.32, 0.47],
                            [x, y, h, 0.21]
                        ],
                        i % 2 ? bark : honey
                    );
                    spray(x, y, h, reach, i < 6 ? 0x126858 : jade, i < 6 ? 0x469d70 : spring);
                    if (!fine) continue;
                    for (const k of [-1, 1]) {
                        const sx = x - k * v * 1.55,
                            sy = y + k * u * 1.55;
                        sweep(
                            [
                                [x * 0.74, y * 0.74, h - 1.88, 0.32],
                                [sx, sy, h + 0.5, 0.12]
                            ],
                            bark,
                            4
                        );
                        spray(sx, sy, h + 0.5, 1.59, jade, i % 4 === 0 && k === 1 ? 0xe9b951 : 0x92c96d);
                        if (i > 5) continue;
                        const tx = sx + u,
                            ty = sy + v,
                            end = h - 2.9 - k * 0.73 + 0.8 * jitter(32 + i);
                        sweep(
                            [
                                [tx - 0.24, ty, end, 0.055],
                                [tx, ty, h + 0.42, 0.135]
                            ],
                            0x4ba78c,
                            4
                        );
                        round(tx - 0.24, ty, end - 0.43, 0.16, 0.54, 0xffcd61, 0.04, 4);
                    }
                }
                const high = crown === 'broad' ? 11.82 : 13.46;
                if (crown === 'fork') {
                    for (const k of [-1, 1]) {
                        const x = lean + 3.1 * k;
                        sweep(
                            [
                                [0, 0, 9.8, 0.93],
                                [x, 0, high, 0.47]
                            ],
                            bark
                        );
                        spray(x, 0, high, 2.74, jade, 0x94c95f);
                        if (fine) spray(x - 0.48, 0.73, high + 0.95, 1.76, spring, 0xffce65);
                    }
                } else {
                    spray(lean, 0, high, crown === 'broad' ? 4.32 : 3.52, jade, 0x94c95f);
                    if (fine) {
                        spray(lean + 0.77, 0.8, high + 0.94, 1.65, 0x76b45f, 0xffce65);
                        spray(lean - 1.3, 0, high + 0.75, 1.86, spring, 0xb9d96e);
                    }
                }
            }
            motherTree();
            return new Float32Array(data);
        }
        if (wonder) {
            monument(wonder);
            if (office && !damaged) flag(-6, -4, 8.4, 0);
            return new Float32Array(data);
        }
        if (deep) {
            deepTown(deep);
            return new Float32Array(data);
        }
        if (fort) {
            pass(fort === 'ruin');
            return new Float32Array(data);
        }
        // Keep open space between the cottages. At village scale the trees and a
        // pair of low roofs form the skyline, even for an administrative seat.
        function hamlet() {
            const facing = v === 1 ? -1 : 1;
            home(-1.8 * facing, -0.8, 1.56, 1);
            home(2.56 * facing, v === 2 ? -1.7 : 1.25, 1.03, 3);
            tree(-4.75 * facing, 1.72, 1.51);
            if (fine) {
                tree(-3.2 * facing, 2.53, 0.93);
                if (!tents) {
                    for (const x of [-2.77, -1.24, 0.3]) box(x * facing, 3.62, 0, 0.25, 0.25, 1, beam);
                    box(-1.22 * facing, 3.62, 0.39, 3.46, 0.18, 0.34, beam);
                    box(-2.77 * facing, 3.07, 0.39, 0.18, 1.3, 0.34, beam);
                }
            }
        }
        // Low awning with separate posts. A repeated, open arcade reads differently
        // from a wall or a palace when viewed obliquely.
        function stall(x: number, y: number, ink: number) {
            for (const k of [-1, 1]) box(x + k * 1.32, y, 0, 0.23, 1.16, 1.51, beam);
            box(x, y, 0, 2.66, 0.94, 0.65, wall);
            peak(x, y, 1.48, 3.44, 2, 0.79, ink);
        }
        function market() {
            if (tents) home(0, -1.5, 2.22, 1);
            else if (east) hall(0, -1.3, 0, 5.21, 3.63, 2.77, roof);
            else if (desert) {
                box(0, -1.15, 0, 5.24, 4.45, 3.22, wall);
                box(0, -1.15, 3.19, 5.54, 4.85, 0.38, roof);
                dome(-0.61, -1.25, 3.55, 1.49, accent);
            } else {
                home(0, -1.47, 1.82, 1);
                if (t === 'west' || t === 'mediterranean') tower(-2.5, -0.82, 0, 0.93, 4.72, accent, false);
            }
            home(-5.1, v === 2 ? 1.3 : -1.65, 1.12, 2);
            home(4.9, v === 1 ? -3.2 : 0.83, 1.16, 1);
            stall(-2.35, 3.62, roof);
            stall(1.29, 3.62, tents ? beam : accent);
            tree(4.4, 3.8, 1.21);
        }
        function townGate() {
            const stone = east ? 0xbda987 : wall;
            for (const k of [-1, 1]) {
                box(k * 4.55, 6.58, 0, 5.56, 0.93, 1.75, stone, 0.9);
                box(k * 7.06, 4.71, 0, 0.87, 4.41, 1.74, stone);
                box(k * 7.06, 4.71, 1.72, 0.95, 4.54, 0.33, beam);
                box(k * 4.55, 6.58, 1.74, 5.69, 1.03, 0.34, beam);
                box(k * 1.6, 6.58, 0, 1.35, 2.29, 2.95, stone);
                if (fine) for (let i = 0; i < 4; i++) box(k * (3.15 + i * 1.21), 6.58, 2.06, 0.63, 0.93, 0.38, stone);
            }
            box(0, 6.58, 2.55, 4.86, 2.44, 0.68, stone);
            if (east) peak(0, 6.58, 3.12, 5.57, 3, 1.51, roof, true);
            else box(0, 6.58, 3.19, 5.05, 2.6, 0.42, roof);
        }
        function landmarkWing(x: number, y: number) {
            if (east) pagoda(x, y, 0, 3.81, t === 'japanese' ? 3 : 4);
            else if (desert || t === 'southasian' || t === 'slavic') {
                round(x, y, 0, 1.66, 5.64, wall);
                round(x, y, 5.46, 1.87, 0.52, roof);
                dome(x, y, 5.93, 1.66, accent, t === 'slavic');
            } else if (tents) home(x, y, 1.55, 1);
            else if (t === 'sylvan') tree(x, y, 3.32);
            else tower(x, y, 0, 1.79, 7.6, accent);
        }
        function waterfront() {
            const quay = rank === 0 ? 3.38 : rank === 1 ? 4.75 : 6.7;
            const y = rank < 2 ? 5.08 : 7.12;
            box(0, y, 0, quay * 2, 1.18, 0.72, 0x907453);
            const count = rank < 2 ? 1 : rank === 2 ? 2 : 3;
            for (let i = 0; i < count; i++) {
                const x = (i - (count - 1) * 0.5) * 3.41;
                box(x, y + 1.66, 0, 0.92, 3.55, 0.5, beam);
                if (fine) for (const k of [-1, 1]) box(x + k * 0.42, y + 3.21, 0, 0.21, 0.21, 0.99, beam);
            }
            if (rank >= 2) tower(-6.28, 5.62, 0, 1.16, rank === 2 ? 3.96 : 6.27, wall, false);
            if (rank >= 3) {
                box(6.36, 5.34, 0, 2.3, 3.72, 2.57, wall);
                peak(6.36, 5.34, 2.55, 2.9, 4.2, 1.64, roof);
            }
            const vessels = rank >= 3 && fine ? 2 : 1;
            for (let i=0; i<vessels; i++) {
                const r = (rank >= 3 ? 1 : 0.68) * (1 - 0.28 * i);
                const x = (rank === 2 ? -0.28 : -1.74) + 3.32 * i;
                const v = y + 2.15;
                box(x, v, 0, 1.21*r, 3.38*r, .82*r, beam, 1.14);
                box(x, v, .8*r, .2, .2, 4.61*r, beam);
                const sail = i ? 0xc66738 : 0xffefc8;
                if (east) {
                    for(let k=0;k<3;k++)side(
                        [x-r,v,(1+k)*r],[x+r,v-.28,(1+k)*r],[x+.61*r,v-.28,(1.9+k)*r],[x-.89*r,v,(1.9+k)*r],sail);
                } else {
                    side([x-r,v,1.2*r],[x+r,v-.27,1.03*r],[x+.88*r,v-.27,4.57*r],[x+.5*r,v,4.77*r],sail);
                }
            }
        }
        const open = tents || ['sylvan', 'archipelago', 'fjord', 'boreal', 'jiangnan'].includes(t);
        if (rank === 0) hamlet();
        else if (rank === 1) market();
        else {
            landmark();
            // The larger two tiers grow beyond the civic centre. Keep a gap for
            // the main gate, forecourt and the secondary skyline of the metropolis.
            const plots = [
                [-5.32, 1.5],
                [5.41, -2.51],
                [3.38, 4.86],
                [-3.86, 4.62],
                [-5.15, -4.67],
                [5.56, 1.32],
                [1.08, -5.36],
                [-2.06, -5.28]
            ];
            const count = rank === 2 ? 4 : rank === 3 ? 6 : 8;
            for (let i = 0; i < count; i++) {
                if (i === 4 && (palace || t === 'jiangnan' || (east && v === 2))) continue;
                const [x, y] = plots[i];
                home(x, y, i < 2 ? 1.16 : i < 4 ? 1.04 : 0.94, i);
            }
            if (rank === 2) {
                if (!open && !port) townGate();
                else {
                    stall(-1.58, 4.6, roof);
                    if (tents) flag(-5.4, -3.63, 1.83, 0);
                    if (t === 'boreal' && !port) {
                        // A timber gateway on the open edge of the market.
                        for (const k of [-1, 1]) box(k * 1.74, 7.1, 0, 0.52, 0.67, 3.06, beam);
                        box(0, 7.1, 2.69, 4.6, 0.68, 0.56, wall);
                        peak(0, 7.1, 3.24, 4.99, 2.21, 1.31, roof);
                    }
                }
            } else {
                if (!open && !port) perimeter();
                else {
                    for (const k of [-1, 1]) {
                        home(k * 8.52, 0, 1.19, 1);
                        home(k * 7.86, -4.16, 1.28, 2);
                        if (!port) home(k * 5.41, 7.54, 1.05, 2);
                    }
                    stall(-2.18, -7.76, roof);
                    stall(1.33, -7.76, accent);
                }
                if (palace) {
                    landmarkWing(-5.14, -4.19);
                    // Outer wards, a second centre of worship and a formal approach.
                    for (const k of [-1, 1]) {
                        for (let i = 0; i < 3; i++) home(k * 11.23, (i - 1) * 3.11, 1.02, i);
                        if (!port) {
                            stall(4.37 * k, 10.55, roof);
                            box(k * 1.8, 11.11, 0, 0.32, 0.32, 3.32, beam);
                            box(k * 1.8, 11.11, 2.4, 0.76, 0.78, 0.91, accent);
                        }
                    }
                    if (!tents) {
                        home(-2.2, -10.56, 1.21, 3);
                        home(2.2, -10.56, 1.22, 1);
                    }
                }
            }
            if (!tents && fine) tree(-6.12, 3.72, 1.13);
        }
        if (port) waterfront();
        // Office and standard encode political status independently of population.
        if (office) {
            const x = rank === 0 ? 1.64 : rank < 3 ? 4.58 : 6.02;
            const y = rank === 0 ? -3.53 : rank < 3 ? -4.96 : -5.62;
            if (office === 'capital') {
                if (tents) yurt(x, y, 0.88);
                else if (east) hall(x, y, 0, 2.83, 1.99, 2.7, accent);
                else {
                    box(x, y, 0, 2.7, 2.22, 3.5, wall);
                    peak(x, y, 3.48, 3.11, 2.7, 1.51, accent);
                }
                flag(x, y, rank < 2 ? 5.07 : 7.58, 1.2);
            } else {
                box(x, y, 0, 1.32, 1.32, 1.7, wall);
                flag(x, y, 2.98, 1.69);
            }
        }
        return new Float32Array(data);
    }
    // Keep the overview compact. Allow a little more detail at regional and local scales.
    function iconRadius(design: ReliefTown, zoom: number) {
        const k =
            0.72 +
            0.28 * Math.min(1, Math.max(0, Math.log2(zoom) / Math.log2(24))) +
            0.54 * Math.min(1, Math.max(0, (zoom - 24) / 120));
        if (design.landform?.startsWith('cave-') || design.landform?.startsWith('sea-'))
            return Math.min(168, 13 + 3.1 * zoom);
        const diameter = design.fort
            ? design.fort === 'pass'
                ? 18
                : 12
            : [11, 14, 18, 22, 25][design.rank] + (design.office === 'capital' ? 2 : 0);
        return k * diameter * 0.5;
    }
    function span({ rank, fort, landform, wonder, survey }: ReliefTown) {
        if (wonder) return survey ? LandmarkDistricts.plotSpan / 2 : 11;
        if (landform) return landform === 'magic-worldtree' ? 10 : 9.6;
        return fort ? 11 : [6.3,7.6,8.5,11.2,13.7][rank];
    }
    return { build, colors, iconRadius, span };
})();
