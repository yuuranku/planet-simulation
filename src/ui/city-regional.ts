// Shared residential meshes. The parcel spans [0,1] on both axes. Negative Z
// uses storey height and positive Z uses the local roof rise.
const CityRegional = (() => {
    'use strict';
    type Face = (id: number, a: number[], b: number[], c: number[], d?: number[]) => void;
    const timber = 20,
        jettied = 21,
        log = 22,
        clipped = 23,
        villa = 24,
        tiled = 25,
        courtyard = 26,
        windTower = 27,
        pavilion = 28,
        coast = 29,
        snow = 30,
        chajja = 31,
        croft = 32,
        longhouse = 33,
        piles = 34,
        arbor = 35,
        hillside = 36,
        observatory = 37,
        yurt = 38,
        hut = 39,
        rockHouse = 40,
        crystalHall = 41,
        shellHouse = 42,
        reefHall = 43,
        pressureHouse = 44,
        pressureHall = 45,
        furnace = 46,
        anemone = 47,
        airlock = 48,
        stoneVault = 49,
        ventLoft = 50,
        ledgeHouse = 51,
        pressureLonghouse = 52,
        lockShop = 53,
        tideGallery = 54,
        rayHouse = 55,
        lanternHall = 56;

    function select(tradition: string, roof: number, levels: number): number {
        // Domes, towers, sheds, market stalls and round dwellings keep their own profiles.
        if (roof !== 0 && roof !== 1 && roof !== 2) return -1;
        switch (tradition) {
            case 'west':
                return levels > 1 ? jettied : timber;
            case 'celtic':
                return croft;
            case 'boreal':
                return log;
            case 'fjord':
                return longhouse;
            case 'archipelago':
                return piles;
            case 'sylvan':
                return arbor;
            case 'shancheng':
                return hillside;
            case 'astral':
                return observatory;
            case 'dwarven':
                return levels > 1 ? furnace : rockHouse;
            case 'steppe':
                return yurt;
            case 'slavic':
                return clipped;
            case 'arctic':
                return snow;
            case 'mediterranean':
                return levels > 1 ? tiled : villa;
            case 'iranian':
                return levels > 1 ? windTower : courtyard;
            case 'mideast':
                return courtyard;
            case 'southasian':
                return levels > 1 ? pavilion : chajja;
            case 'swahili':
                return coast;
            default:
                return -1;
        }
    }

    // The excavated surface wonder retains its own skyline.
    const under = (landmark: boolean, levels: number) => (landmark ? crystalHall : levels >= 3 ? furnace : rockHouse);

    // Both maps use the same surveyed lot, local stone and block workshop.
    // Tone is the worker's stable choice for this roof, also present in the overview.
    function housing(sk: Pick<CityBuildingLayout, 'deep' | 'params' | 'landscape' | 'blocks'>) {
        if (!sk.deep) return null;
        const { cave, sealed } = sk.deep;
        const ground = sk.landscape.deep;
        const hot = ground === '地热洞' || ground === '热泉';
        const farm = ground === '菌田' || ground === '海藻林';
        const mineral = ground === '晶矿脉' || ground === '深海平原';
        const roofs = cave
            ? [0xa7583e, 0x674d3d, 0x477363, 0x455060, 0xb4915e, 0x6d5369]
            : sealed
              ? [0x996748, 0xa89470, 0x5b8069, 0x386067, 0xd9c6a0, 0x735966]
              : [0xd8b299, 0xc47770, 0x7ca382, 0x5e9b99, 0xe0ca95, 0xa38ea9];
        const walls = cave
            ? [0x76503d, 0x464348, 0x495b55, 0x62616b, 0xb29870, 0x88715e]
            : sealed
              ? [0x916e57, 0x6d6355, 0x58787a, 0x40525c, 0xd3c19c, 0x846b5d]
              : [0xa87662, 0xb18c84, 0x536d5e, 0x538480, 0xc6ae8f, 0x706481];
        const seed = sk.params.seed;
        const ward = (id: number) => Math.imul(seed ^ Math.imul(id + 1, 0x85ebca6b), 0x9e3779b1) >>> 0;
        const local = farm ? 2 : mineral ? 3 : hot ? 1 : ground === '珊瑚礁' ? 4 : (seed >>> 0) % 6;
        const tone = (id: number, t: number) => {
            // Each block shares a workshop; local and imported finishes break up the rows.
            const w = ward(id);
            if (t === 0) return local;
            if (t <= 2) return (w >>> 12) % 6;
            return (t + (w >>> 5)) % 6;
        };
        function part(id: number, d: CityBuildingParts, k: number) {
            const q = d.parts,
                i = k * 8,
                b = sk.blocks[id],
                t = d.partTone[k],
                levels = d.partH[k];
            const edge = (a: number, c: number) => Math.hypot(q[i + c] - q[i + a], q[i + c + 1] - q[i + a + 1]);
            const u = edge(0, 2) + edge(6, 4),
                v = edge(0, 6) + edge(2, 4);
            const axis = u >= v ? 0 : 1,
                slim = Math.max(u, v) > Math.min(u, v) * 1.67;
            const civic = b.kind === 2 && (levels >= 3 || d.partRoof[k] === 3 || d.partRoof[k] === 4);
            const storage = b.kind === 3 || b.role === 'granary' || b.role === 'warehouse' || b.role === 'arsenal';
            const work = b.kind === 1 || storage || d.shopFronts?.includes(k);
            const w = ward(id),
                pick = (Math.imul(w ^ Math.round(q[i] * 23 + q[i + 1] * 37), 0x85ebca6b) >>> 0) % 12;
            let shape: number;
            if (cave) {
                if (civic && !storage) shape = lanternHall;
                else if (work) shape = hot && !slim ? furnace : ventLoft;
                else if (slim) shape = pick < (farm ? 7 : 3) ? ventLoft : stoneVault;
                else if (hot && pick < 2) shape = furnace;
                else if (levels >= 3 || pick < 4) shape = ledgeHouse;
                else shape = pick < (farm ? 10 : 7) ? ventLoft : stoneVault;
            } else if (sealed) {
                if (work || (slim && pick < 4)) shape = lockShop;
                else if (slim) shape = pressureLonghouse;
                else if (civic) shape = pressureHall;
                else if (levels >= 3 && pick < 8) shape = airlock;
                else shape = pick < 3 ? lockShop : pick < (mineral ? 9 : 5) ? pressureLonghouse : pressureHouse;
            } else {
                if (work || (slim && pick < 5)) shape = tideGallery;
                else if (civic && !slim) shape = reefHall;
                else if (slim) shape = rayHouse;
                else if (pick < (farm ? 4 : 2)) shape = tideGallery;
                else if (levels >= 3 && pick < 7) shape = anemone;
                else shape = pick < 8 ? rayHouse : shellHouse;
            }
            const material = (w >>> 19) % walls.length;
            return {
                axis,
                shape,
                roof: roofs[tone(id, t)],
                wall: walls[t < 4 ? material : (material + t) % walls.length]
            };
        }
        return { roofs, tone, part };
    }

    function deepProfile(id: number, face: Face, outline?: number[][]): void {
        const rock = 42,
            bronze = 43,
            crystal = 44,
            amber = 45,
            shell = 47,
            pearl = 48,
            coral = 49,
            glow = 50;
        const circle = (n: number, z: number, radius: number, x = 0.5, y = 0.5, fluting = 0) =>
            Array.from({ length: n }, (_, i) => {
                const a = (2 * Math.PI * i) / n,
                    r = radius * (i % 2 ? 1 - fluting : 1);
                return [x + r * Math.cos(a), y + r * Math.sin(a), z];
            });
        const band = (material: number, low: number[][], high: number[][]) => {
            for (let i = 0; i < low.length; i++) {
                const j = (i + 1) % low.length;
                face(material === 40 ? 40 + (i % 2) : material, low[i], low[j], high[j], high[i]);
            }
        };
        const cap = (material: number, low: number[][], tip: number[]) => {
            for (let i = 0; i < low.length; i++) face(material, low[i], low[(i + 1) % low.length], tip);
        };

        const ashlar = 51,
            sash = 52,
            reveal = 53,
            lap = 54;
        const slab = (z: number, x = 0, y = 0, X = 1 - x, Y = 1 - y) => [
            [x, y, z],
            [X, y, z],
            [X, Y, z],
            [x, Y, z]
        ];

        if (id === rayHouse || id === tideGallery) {
            // Oyster houses curl around a hinge. The open gallery stands on paired
            // piers; its upper canopy sweeps out over the wider working end.
            const gallery = id === tideGallery;
            const sail = gallery
                ? [
                      [0.03, 0.48],
                      [0.12, 0.14],
                      [0.57, 0.01],
                      [0.93, 0.09],
                      [0.99, 0.45],
                      [0.94, 0.85],
                      [0.54, 0.99],
                      [0.15, 0.83]
                  ]
                : [
                      [0.01, 0.5],
                      [0.14, 0.19],
                      [0.53, 0.015],
                      [0.82, 0.055],
                      [0.97, 0.15],
                      [0.91, 0.32],
                      [0.995, 0.47],
                      [0.916, 0.63],
                      [0.965, 0.82],
                      [0.73, 0.955],
                      [0.51, 0.99],
                      [0.13, 0.8]
                  ];
            const ring = (z: number, w: number, d: number, cx = 0.5) =>
                sail.map(([x, y]) => [cx + (x - 0.5) * w, 0.5 + (y - 0.5) * d, z]);
            const foot = ring(gallery ? -0.665 : -1, 0.87, 0.9);
            if (gallery) {
                for (const x of [0.204, 0.716])
                    for (const y of [0.27, 0.626])
                        band(
                            ashlar,
                            slab(-1, x, y, x + 0.101, y + 0.109),
                            slab(-0.665, x + 0.013, y + 0.012, x + 0.088, y + 0.097)
                        );
                cap(reveal, [...foot].reverse(), [0.5, 0.5, -0.665]);
            }
            const neck = ring(-0.1, 0.78, 0.69);
            const edge = sail.map(([x, y], i) => [x, y, 0.035 + 0.25 * x + (i % 2 ? 0.126 : 0)]);
            const shoulder = ring(0.7, 0.58, 0.55, gallery ? 0.58 : 0.38);
            outline?.push(...edge);
            band(46, foot, neck);
            band(pearl, neck, edge);
            for (let i = 0; i < sail.length; i++) {
                const [x, y] = sail[i];
                shoulder[i][2] += gallery ? 0.49 * x - 0.17 : (i % 2 ? 0.16 : -0.043) + 0.15 * (1 - x);
                if (!gallery) shoulder[i][1] = 0.47 + (y - 0.5) * 0.47;
            }
            for (let i = 0; i < edge.length; i++) {
                const j = (i + 1) % edge.length;
                const mat = gallery ? 55 : 56;
                face(mat, edge[i], edge[j], shoulder[j], shoulder[i]);
                face(mat, shoulder[i], shoulder[j], gallery ? [0.69, 0.58, 1.36] : [0.22, 0.51, 1.19]);
            }
            return;
        }

        if (id === pressureLonghouse || id === lockShop) {
            // An octagonal hull narrows at the ground and has a continuous
            // gasket. A glazed lock cabin leaves a sheltered service apron.
            const shop = id === lockShop;
            const hull = (z: number, w: number, d: number, x = 0.5) =>
                [
                    [-0.38, -0.5],
                    [0.38, -0.5],
                    [0.5, -0.29],
                    [0.5, 0.29],
                    [0.38, 0.5],
                    [-0.38, 0.5],
                    [-0.5, 0.29],
                    [-0.5, -0.29]
                ].map(([u, v]) => [x + u * w, 0.5 + v * d, z]);
            const foot = hull(-1, 0.895, 0.76),
                waist = hull(-0.16, 0.96, 0.955),
                edge = hull(0, 1, 1);
            outline?.push(...edge);
            band(46, foot, waist);
            band(bronze, waist, edge);
            const drum = hull(shop ? 0.27 : 0.52, 0.915, shop ? 0.78 : 0.677);
            band(shell, edge, drum);
            if (shop) {
                const sill = hull(0.36, 0.61, 0.56, 0.61),
                    light = hull(0.73, 0.55, 0.5, 0.61),
                    hood = hull(0.79, 0.627, 0.59, 0.61);
                band(lap, drum, sill);
                band(sash, sill, light);
                band(pearl, light, hood);
                cap(shell, hood, [0.61, 0.5, 1.08]);
            } else {
                const crown = hull(0.84, 0.765, 0.237);
                band(shell, drum, crown);
                cap(pearl, crown, [0.5, 0.5, 0.89]);
            }
            return;
        }

        if (id >= stoneVault) {
            // Battered stone footings and battered piers take the load of
            // the vault. The street side keeps an uninterrupted door opening.
            const eave = slab(0),
                plinth = slab(-0.81, 0.037, 0.069),
                top = slab(-0.073, 0.042, 0.087);
            outline?.push(...eave);
            band(ashlar, slab(-1), plinth);
            band(40, plinth, top);
            band(reveal, top, eave);
            if (id === ledgeHouse || id === lanternHall) {
                const hall = id === lanternHall;
                const step = slab(0.14, 0.042, 0.062);
                band(rock, eave, step);
                const lo = hall ? slab(0.14, 0.15, 0.217) : slab(0.14, 0.085, 0.12, 0.72, 0.77);
                band(lap, step, lo);
                const hi = hall ? slab(0.82, 0.18, 0.257) : slab(0.63, 0.1, 0.14, 0.705, 0.75);
                band(hall ? sash : ashlar, lo, hi);
                const hood = hall ? slab(0.92, 0.123, 0.182) : slab(0.7, 0.069, 0.105, 0.737, 0.79);
                band(bronze, hi, hood);
                const lid = hall ? slab(1.17, 0.235, 0.32) : slab(0.83, 0.135, 0.185, 0.67, 0.71);
                band(rock, hood, lid);
                if (hall) {
                    const shaft = slab(1.48, 0.288, 0.381);
                    band(reveal, lid, shaft);
                    cap(bronze, shaft, [0.5, 0.5, 1.65]);
                } else {
                    face(lap, lid[0], lid[1], lid[2], lid[3]);
                    const throat = slab(0.5, 0.79, 0.27, 0.92, 0.49);
                    band(reveal, slab(0.14, 0.79, 0.27, 0.92, 0.49), throat);
                    const lintel = slab(0.6, 0.769, 0.24, 0.941, 0.52);
                    band(bronze, throat, lintel);
                    face(ashlar, lintel[0], lintel[1], lintel[2], lintel[3]);
                }
                return;
            }
            const vault = id === stoneVault;
            const section = vault
                ? [
                      [0, 0],
                      [0.17, 0.38],
                      [0.36, 0.56],
                      [0.64, 0.56],
                      [0.83, 0.38],
                      [1, 0]
                  ]
                : [
                      [0, 0],
                      [0.32, 0.61],
                      [0.37, 0.56],
                      [0.42, 0.17],
                      [0.82, 0.83],
                      [0.89, 0.74],
                      [1, 0]
                  ];
            if (vault) {
                for (const x of [0.02, 0.89])
                    for (const side of [0, 1]) {
                        const y = (v: number) => (side ? 1 - v : v);
                        const post = (z: number, u: number, v: number) => [side ? x + 0.09 - u : x + u, y(v), z];
                        const a = post(-1, 0, 0.002),
                            b = post(-1, 0.09, 0.002),
                            c = post(-0.04, 0.079, 0.033),
                            d = post(-0.04, 0.011, 0.033);
                        face(ashlar, a, b, c, d);
                        face(ashlar, b, post(-1, 0.09, 0.1), post(-0.04, 0.079, 0.1), c);
                        face(ashlar, post(-1, 0, 0.1), a, d, post(-0.04, 0.011, 0.1));
                    }
            }
            const spans = vault ? [0, 0.107, 0.893, 1] : [0, 1];
            const cross = spans.map((x) => section.map(([y, z]) => [x, y, z * (x > 0 && x < 1 ? 1.064 : 1)]));
            for (let i = 1; i < section.length; i++) {
                for (let j = 1; j < spans.length; j++) {
                    const a = cross[j - 1],
                        b = cross[j];
                    const mat = vault
                        ? j === 2
                            ? rock
                            : bronze
                        : i === 3 || i === 6
                          ? sash
                          : i === 2 || i === 5
                            ? bronze
                            : rock;
                    face(mat, a[i - 1], b[i - 1], b[i], a[i]);
                }
                const a = cross[0],
                    b = cross[cross.length - 1];
                const y = vault ? 0.5 : 0.42;
                face(ashlar, [0, y, 0], a[i - 1], a[i]);
                face(ashlar, [1, y, 0], b[i], b[i - 1]);
            }
            return;
        }

        if (id === rockHouse || id === crystalHall || id === furnace) {
            // Broad battered plinth, carved wall and two inset ledges. A
            // clerestory fits into the narrower second step of a house.
            const base = slab(-0.83, 0.054),
                lintel = slab(-0.09, 0.092),
                ledge = slab(0, 0.036);
            outline?.push(...ledge);
            band(rock, slab(-1, 0), base);
            band(40, base, lintel);
            band(bronze, lintel, ledge);
            const step = slab(0.19, 0.107),
                upper = slab(0.19, 0.17, 0.205);
            band(rock, ledge, step);
            band(rock, step, upper);
            if (id === furnace) {
                // Paired exhaust shafts on the two shoulders of a tall workshop.
                cap(rock, upper, [0.5, 0.5, 0.52]);
                for (const x of [0.27, 0.73]) {
                    const foot = circle(6, 0.19, 0.132, x),
                        top = circle(6, 0.92, 0.099, x);
                    band(rock, foot, top);
                    const rim = circle(6, 1.04, 0.128, x);
                    band(bronze, top, rim);
                    cap(amber, rim, [x, 0.5, 0.95]);
                }
                return;
            }
            if (id === rockHouse) {
                const vent = slab(0.42, 0.208, 0.253),
                    cornice = slab(0.47, 0.239, 0.323);
                band(rock, upper, vent);
                band(amber, vent, cornice);
                cap(rock, cornice, [0.5, 0.5, 0.57]);
                return;
            }
            const vent = slab(0.42, 0.17, 0.205),
                crown = slab(0.5, 0.134, 0.158);
            band(amber, upper, vent);
            band(bronze, vent, crown);
            face(rock, crown[0], crown[1], crown[2], crown[3]);
            // Inclined shards grow from a single ventilated cap. Vary both
            // their direction and cut so the silhouette reads from either side.
            function shard(x: number, y: number, dx: number, dy: number, r: number, h: number) {
                const root = circle(5, 0.49, r, x, y),
                    shoulder = circle(5, h * 0.78, r * 0.83, x + dx, y + dy);
                band(crystal, root, shoulder);
                cap(crystal, shoulder, [x + 1.32 * dx, y + 1.32 * dy, h]);
            }
            shard(0.49, 0.51, 0.018, 0.036, 0.156, 1.85);
            shard(0.27, 0.54, -0.106, 0.026, 0.101, 1.22);
            shard(0.71, 0.43, 0.086, -0.11, 0.107, 1.47);
            shard(0.47, 0.28, -0.015, -0.095, 0.073, 1.03);
            return;
        }

        const sealed = id === pressureHouse || id === pressureHall || id === airlock;
        const publicHall = id === pressureHall || id === reefHall;
        // Sealed chambers use a smooth pressure collar. Reef houses grow
        // into fluted shells, with alternating convex ribs and recessed panels.
        const n = sealed ? 8 : publicHall ? 12 : 10;
        const rim = (z: number, r: number, fold = 0) => circle(n, z, r, 0.5, 0.5, sealed ? 0 : fold);
        const foot = rim(-1, sealed ? 0.448 : 0.48),
            neck = sealed ? rim(-0.17, 0.472) : rim(-0.21, 0.362, 0.09),
            lip = sealed ? rim(0, 0.486) : rim(0, 0.494, 0.19);
        const shoulder = sealed ? rim(0.483, 0.425) : rim(0.53, 0.395, 0.308);
        if (!sealed) {
            for (let i = 1; i < n; i += 2) {
                lip[i][2] = 0.163;
                shoulder[i][2] = 0.644;
            }
        }
        outline?.push(...lip);
        band(46, foot, neck);
        band(pearl, neck, lip);
        band(shell, lip, shoulder);
        if (id === anemone) {
            const funnel = rim(0.82, 0.182, 0.115),
                fan = rim(1.06, 0.284, 0.31);
            band(shell, shoulder, funnel);
            band(coral, funnel, fan);
            cap(pearl, fan, [0.5, 0.5, 0.903]);
            return;
        }
        if (id === airlock) {
            const base = rim(0.63, 0.383),
                collar = rim(0.655, 0.416),
                glass = rim(0.94, 0.346);
            band(shell, shoulder, base);
            band(pearl, base, collar);
            band(46, collar, glass);
            cap(shell, glass, [0.5, 0.5, 1.34]);
            return;
        }
        if (!publicHall) {
            if (sealed) {
                const light = rim(0.831, 0.205);
                band(shell, shoulder, light);
                cap(glow, light, [0.5, 0.5, 0.91]);
            } else cap(shell, shoulder, [0.57, 0.5, 1.06]);
            return;
        }
        const crown = rim(0.79, 0.224, 0.086);
        band(shell, shoulder, crown);
        if (sealed) {
            // Nested lock chambers with a raised observation lantern.
            const view = rim(1.05, 0.2),
                hood = rim(1.119, 0.269),
                tip = rim(1.47, 0.126);
            band(glow, crown, view);
            band(pearl, view, hood);
            band(shell, hood, tip);
            cap(pearl, tip, [0.5, 0.5, 1.54]);
        } else {
            // Three branching coral arms surround a luminous central pearl.
            const gem = rim(1.04, 0.178);
            band(pearl, crown, gem);
            cap(glow, gem, [0.5, 0.5, 1.28]);
            for (let i = 0; i < 3; i++) {
                const a = (i * Math.PI * 2) / 3,
                    dx = Math.cos(a),
                    dy = Math.sin(a);
                const arm = (z: number, r: number, u: number, v: number) =>
                    circle(5, z, r, 0.5 + dx * u - dy * v, 0.5 + dy * u + dx * v);
                const elbow = arm(0.98, 0.075, 0.34, 0.039);
                const point = arm(1.73 - i * 0.147, 0.043, 0.355, 0.123);
                band(coral, arm(0.27, 0.087, 0.246, 0), elbow);
                band(coral, elbow, point);
                cap(pearl, point, [0.5 + 0.36 * dx - 0.127 * dy, 0.5 + 0.36 * dy + 0.127 * dx, 1.83 - i * 0.147]);
                const fork = arm(1.29, 0.042, 0.438, -0.092);
                band(coral, arm(0.846, 0.056, 0.31, 0.032), fork);
                cap(pearl, fork, [0.5 + dx * 0.477 + dy * 0.122, 0.5 + dy * 0.477 - dx * 0.122, 1.397]);
            }
        }
    }

    function profile(id: number, face: Face): void {
        if (id >= rockHouse) return deepProfile(id, face);
        const roof = 28,
            wood = 29,
            wall = 30,
            coping = 31,
            opening = 32,
            terrace = 33,
            tile = 34;
        const ring = (z: number, x = 0, y = 0, X = 1 - x, Y = 1 - y) => [
            [x, y, z],
            [X, y, z],
            [X, Y, z],
            [x, Y, z]
        ];
        function band(material: number, low: number[][], high: number[][]) {
            for (let i = 0; i < 4; i++) {
                const j = (i + 1) % 4;
                // For windowed walls the odd face uses the short axis.
                face(material < roof ? material + (i % 2) : material, low[i], low[j], high[j], high[i]);
            }
        }
        function lid(material: number, r: number[][]) {
            face(material, r[0], r[1], r[2], r[3]);
        }
        function chimney(x: number, y: number, height: number) {
            const shaft = ring(height, x, y, x + 0.075, y + 0.117);
            band(wall, ring(0.27, x, y, x + 0.075, y + 0.117), shaft);
            lid(opening, shaft);
            band(coping, ring(height - 0.075, x - 0.018, y - 0.023, x + 0.093, y + 0.14), shaft);
        }
        if (id === piles || id === hillside || id === arbor || id === observatory) {
            // Separate footings follow the terrain. Leave the undercroft open
            // on wet shores and support the downhill gallery with taller posts.
            const deck = id === arbor ? -0.55 : id === piles ? -0.69 : -0.78;
            const sill = ring(deck);
            for (const x of [0.04, 0.874])
                for (const y of [0.054, 0.842]) {
                    band(
                        id === observatory ? wall : wood,
                        ring(-1, x, y, x + 0.086, y + 0.104),
                        ring(deck, x, y, x + 0.086, y + 0.104)
                    );
                }
            band(wood, sill, ring(deck + 0.056));
            lid(wood, ring(deck + 0.056));
            band(id === hillside ? 20 : 22, ring(deck + 0.056, 0.047, 0.098), ring(0, 0.047, 0.098));
            const lip = ring(0.01, -0.051, -0.087);
            band(wood, ring(0, 0.047, 0.098), lip);
            if (id === arbor || id === observatory) {
                const tier = ring(0.44, 0.158, 0.161),
                    brim = ring(0.454, 0.058, 0.065);
                band(roof, lip, tier);
                band(id === arbor ? wood : coping, tier, brim);
                for (let i = 0; i < 4; i++) face(roof, brim[i], brim[(i + 1) % 4], [0.5, 0.5, 1.29]);
                if (id === observatory) {
                    const tip = ring(1.52, 0.462, 0.462);
                    band(coping, ring(1.08, 0.462, 0.462), tip);
                    lid(opening, tip);
                }
            } else {
                const inset = id === hillside ? 0.072 : 0.288;
                const a = [inset, 0.5, 1],
                    b = [1 - inset, 0.5, 1];
                face(roof, lip[0], lip[1], b, a);
                face(roof, lip[2], lip[3], a, b);
                face(roof, lip[1], lip[2], b);
                face(roof, lip[3], lip[0], a);
                if (id === hillside) {
                    const rail = ring(deck + 0.187, -0.01, -0.035);
                    band(wood, ring(deck + 0.135, -0.01, -0.035), rail);
                }
            }
            return;
        }
        if (id === yurt || id === hut) {
            const felt = id === yurt;
            const rim = (j: number, r: number, h: number) => [
                .5 + r*Math.sin(j*Math.PI/8), .5 - r*Math.cos(j*Math.PI/8), h
            ];
            const course = (mat: number, r: number, z: number, next: number, height: number) => {
                for(let j=0;j<16;j++)
                    face(mat,rim(j,r,z),rim(j+1,r,z),rim(j+1,next,height),rim(j,next,height));
            };
            course(wall,.444,-1,.428,0);
            course(wood,.45,-.95,.45,-.87);
            course(felt ? tile : wood,.442,-.21,.442,-.08);
            course(wood,.487,-.045,.487,0);
            course(roof,.49,0,felt?.15:.061,1);
            course(wood,felt?.15:.061,1,.08,1.07);
            course(opening,.08,1.07,0,1.07);
            if (felt) {
                course(tile,.229,.775,.211,.831);
                course(tile,.49,0,.479,.04);
            } else {
                for(let j=0;j<16;j+=2) face(wood,rim(j,.495,0),rim(j+.21,.495,0),rim(j+8,.037,1.2));
            }
            const front=ring(-1,.401,.028,.599,.102), top=ring(-.13,.401,.028,.599,.102);
            band(wood,front,top);
            lid(coping,top);
            face(opening,[.436,.026,-1],[.564,.026,-1],[.564,.026,-.24],[.436,.026,-.24]);
            return;
        }
        if (id === croft || id === longhouse) {
            const thatch = id === croft;
            band(thatch ? 24 : 22, ring(-1), ring(0));
            const lip = ring(0.014, -0.04, -0.089);
            band(wood, ring(0), lip);
            const eaves = ring(thatch ? 0.41 : 0.23, thatch ? 0.012 : -0.015, thatch ? 0.024 : 0.039);
            band(roof, lip, eaves);
            const cut = thatch ? 0.187 : -0.045;
            const a = [cut, 0.5, 1.18],
                b = [1 - cut, 0.5, 1.18];
            face(roof, eaves[0], eaves[1], b, a);
            face(roof, eaves[2], eaves[3], a, b);
            face(roof, eaves[1], eaves[2], b);
            face(roof, eaves[3], eaves[0], a);
            if (thatch) chimney(0.62, 0.418, 1.41);
            if (id === longhouse) {
                for (const x of [-0.08, 0.993]) {
                    const top = ring(1.46, x, 0.466, x + 0.087, 0.534);
                    band(wood, ring(1.04, x, 0.466, x + 0.087, 0.534), top);
                    lid(coping, top);
                }
            }
            return;
        }
        const facade = id <= jettied ? 20 : id <= clipped || id === snow ? 22 : id <= tiled ? 24 : 26;
        if (id === jettied) {
            // Project the upper storey over a recessed ground floor on a dark sill beam.
            const sill = ring(-0.51, 0.042, 0.05);
            band(facade, ring(-1, 0.042, 0.05), sill);
            band(wood, sill, ring(-0.46));
            band(facade, ring(-0.46), ring(0));
        } else band(facade, ring(-1), ring(0));

        if (id <= tiled || id === snow) {
            const north = facade === 22,
                hip = facade === 24 || id === snow;
            const eaves = ring(0.052, north ? -0.055 : -0.028, north ? -0.102 : -0.057);
            const peak = hip ? 0.89 : north ? 1.14 : 1;
            const inset = hip ? 0.232 : id === clipped ? 0.132 : eaves[0][0];
            const left = [inset, 0.5, peak],
                right = [1 - inset, 0.5, peak];
            band(wood, ring(0), eaves);
            // Keep the lower rafters full length on a half-hipped roof. Both
            // slopes share the clipped corner vertices with the end gables.
            const upper = id === clipped ? ring(0.67, eaves[0][0], 0.24) : eaves;
            face(roof, upper[0], upper[1], right, left);
            face(roof, upper[2], upper[3], left, right);
            for (const i of [0, 2]) {
                const a = eaves[i + 1],
                    b = eaves[(i + 2) % 4],
                    tip = i ? left : right;
                if (id === clipped) {
                    face(roof, eaves[i], a, upper[i + 1], upper[i]);
                    const c = upper[i + 1],
                        d = upper[(i + 2) % 4];
                    face(facade + 1, a, b, d, c);
                    face(roof, c, d, tip);
                } else face(hip ? roof : facade + 1, a, b, tip);
            }
            if (facade === 20) chimney(0.17, 0.54, 1.34);
            if (id === tiled) chimney(0.69, 0.285, 1.19);
            return;
        }

        // A walkable roof enclosed by both the outer and inner faces of the parapet.
        if (id === chajja || id === pavilion) {
            const lip = ring(0.055, -0.052, -0.078);
            band(wood, ring(0), lip);
            band(tile, lip, ring(0.13));
        }
        const parapet = id === coast ? 0.24 : 0.39;
        const outside = ring(parapet),
            inside = ring(parapet, 0.038, 0.051);
        band(wall, ring(id === chajja || id === pavilion ? 0.13 : 0), outside);
        band(coping, outside, inside);
        band(wall, inside, ring(0, 0.038, 0.051));
        lid(terrace, ring(0, 0.038, 0.051));
        if (id === windTower) {
            // A capped wind catcher, with a recessed band of intake openings.
            const head = ring(1.44, 0.13, 0.18, 0.33, 0.43);
            band(wall, ring(0, 0.13, 0.18, 0.33, 0.43), head);
            band(opening, head, ring(1.94, 0.13, 0.18, 0.33, 0.43));
            const top = ring(2.04, 0.105, 0.15, 0.355, 0.46);
            band(coping, ring(1.94, 0.105, 0.15, 0.355, 0.46), top);
            lid(coping, top);
        } else if (id === pavilion) {
            // A sheltered rooftop chamber beneath a wide chajja and pyramidal cap.
            band(wall, ring(0, 0.12, 0.22, 0.5, 0.78), ring(1.04, 0.12, 0.22, 0.5, 0.78));
            const brim = ring(1.11, 0.068, 0.146, 0.552, 0.854);
            band(coping, ring(1.04, 0.12, 0.22, 0.5, 0.78), brim);
            for (let j = 0; j < 4; j++) face(tile, brim[j], brim[(j + 1) % 4], [0.31, 0.5, 1.93]);
        } else if (id === coast) {
            // A shallow palm roof shades the seaward end of the terrace.
            const eaves = ring(0.86, 0.064, 0.09, 0.56, 0.91);
            band(wood, ring(0, 0.13, 0.15, 0.495, 0.85), ring(0.81, 0.13, 0.15, 0.495, 0.85));
            band(wood, ring(0.81, 0.13, 0.15, 0.495, 0.85), eaves);
            const a = [0.31, 0.27, 1.48],
                b = [0.31, 0.73, 1.48];
            face(roof, eaves[0], eaves[1], a);
            face(roof, eaves[1], eaves[2], b, a);
            face(roof, eaves[2], eaves[3], b);
            face(roof, eaves[3], eaves[0], a, b);
        }
    }

    // A small cache of the upward-facing facets, in the same parcel UVs as
    // the instanced mesh. The flat map need not build a mesh for each address.
    type RoofPlan = {
        outline: number[][];
        facets: { points: number[][]; base: number; du: number; dv: number; ink: string | undefined }[];
    };
    const plans = new Map<number, RoofPlan>();
    function roofPlan(shape: number) {
        const ready = plans.get(shape);
        if (ready) return ready;
        const plan: RoofPlan = { outline: [], facets: [] };
        deepProfile(
            shape,
            (id, a, b, c, d) => {
                if (Math.min(a[2], b[2], c[2]) < 0) return;
                const x = b[0] - a[0],
                    y = b[1] - a[1],
                    z = b[2] - a[2],
                    u = c[0] - a[0],
                    v = c[1] - a[1],
                    w = c[2] - a[2];
                const nz = x * v - y * u;
                if (nz < 0.0001) return;
                const nx = y * w - z * v,
                    ny = z * u - x * w;
                const scale = 0.22 / Math.hypot(nx, ny, nz);
                const ink =
                    id === 43
                        ? '#b07843'
                        : id === 48
                          ? '#e7d6b4'
                          : id === 52 || id === 50
                            ? '#86ada0'
                            : id === 45
                              ? '#edac60'
                              : undefined;
                plan.facets.push({
                    points: d ? [a, b, c, d] : [a, b, c],
                    base: id === 54 ? 0.82 : 1,
                    du: nx * scale,
                    dv: ny * scale,
                    ink
                });
            },
            plan.outline
        );
        plans.set(shape, plan);
        return plan;
    }
    return { profile, select, under, housing, roofPlan, yurt, hut };
})();
