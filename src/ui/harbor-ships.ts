// Same six floats and berth envelope as town/harbor-fleet. Length runs from stern to bow.
const HarborShips = (() => {
    const SKIFF = 0,
        FERRY = 1,
        FISHING = 2,
        LIGHTER = 3,
        COASTER = 4;
    type Rig = 'batten' | 'lateen' | 'square';

    function hull(mesh: HarborMesh, kind: number, rig: Rig, l: number, b: number, deck: number, timber: number): void {
        const flat = kind === LIGHTER || kind === FERRY;
        const stern = kind === SKIFF ? 0.09 : rig === 'batten' ? 0.66 : rig === 'lateen' ? 0.32 : 0.46;
        // Longitudinal station, fraction of half-beam, rise of the sheer above the waist.
        const stations = flat
            ? [
                  [-0.5, 0.62, 0.06],
                  [-0.32, 1, 0],
                  [0.3, 1, 0],
                  [0.5, 0.62, 0.06]
              ]
            : [
                  [-0.5, stern, 0.15],
                  [-0.34, 0.84, 0.04],
                  [-0.08, 1, 0],
                  [0.19, 0.89, 0.02],
                  [0.37, 0.57, 0.09],
                  [0.5, 0.04, rig === 'lateen' ? 0.25 : 0.18]
              ];
        const outline = [
            ...stations,
            ...stations
                .slice()
                .reverse()
                .map(([x, y, z]) => [x, -y, z])
        ];
        const sections = outline.map(([u, v, h]): HarborPoint[] => {
            const x = u * l,
                y = v * b * 0.5,
                z = deck + b * (0.105 + h);
            return [
                [x * 0.92, y * 0.75, -0.88],
                [x, y, z - b * 0.065],
                [x, y, z],
                [x * 0.945, y * 0.875, z],
                [x * 0.945, y * 0.875, deck]
            ];
        });
        const paint = [timber, 0x513a2a, 0xc59a62, 0x735337];
        for (let j = 0; j < sections.length; j++) {
            const a = sections[j],
                c = sections[(j + 1) % sections.length];
            for (let k = 0; k < paint.length; k++) mesh.face(paint[k], a[k], c[k], c[k + 1], a[k + 1]);
        }
        for (let j = 1; j < stations.length; j++) {
            const k = sections.length - j;
            mesh.face(
                kind === SKIFF ? 0x856042 : 0xb89160,
                sections[j - 1][4],
                sections[j][4],
                sections[k - 1][4],
                sections[k][4]
            );
        }
    }

    // Open passenger shelters and enclosed stern cabins share a cambered roof.
    function shelter(
        mesh: HarborMesh,
        x: number,
        l: number,
        b: number,
        deck: number,
        roof: number,
        cabin: boolean
    ): void {
        const h = Math.min(2.1, b * 0.56),
            z = deck + h;
        if (cabin) {
            mesh.box(0x946846, x, 0, deck, l * 0.93, b * 0.88, h * 0.72);
            mesh.box(0x4d3a2b, x, 0, deck + h * 0.72, l * 0.85, b * 0.83, h * 0.28 + b * 0.024);
        }
        for (const s of [-1, 1]) {
            if (cabin) {
                const g = x + s * l * 0.425;
                mesh.face(
                    0x946846,
                    [g, -b * 0.415, z + b * 0.024],
                    [g, b * 0.415, z + b * 0.024],
                    [g, 0, z + b * 0.14]
                );
            } else {
                for (const end of [-1, 1])
                    mesh.box(0x684630, x + end * l * 0.41, s * b * 0.39, deck, 0.15, 0.15, h + b * 0.031);
            }
            const rim = s * b * 0.5;
            mesh.face(
                roof,
                [x - l / 2, rim, z],
                [x + l / 2, rim, z],
                [x + l / 2, 0, z + b * 0.14],
                [x - l / 2, 0, z + b * 0.14]
            );
        }
    }

    function sail(
        mesh: HarborMesh,
        rig: Rig,
        l: number,
        b: number,
        deck: number,
        cloth: number,
        spread: boolean
    ): void {
        const x = l * 0.115,
            h = l * 0.52,
            top: HarborPoint = [x, 0, deck + h];
        const spar = 0x67452d,
            line = 0x5e503d;
        mesh.beam(spar, [x, 0, deck], top, Math.max(0.13, b * 0.032));
        mesh.beam(line, top, [l * 0.48, 0, deck + b * 0.28], 0.045);
        mesh.beam(line, top, [-l * 0.48, 0, deck + b * 0.25], 0.045);
        // The clews are gathered at the yard on moored ships. Leave some canvas out to dry.
        if (rig === 'lateen') {
            const peak: HarborPoint = [-0.32 * l, -0.13 * b, deck + h * 1.06];
            const tack: HarborPoint = [0.34 * l, 0.08 * b, deck + h * 0.28];
            const clew: HarborPoint = [-0.24 * l, -0.03 * b, deck + h * (spread ? 0.36 : 0.84)];
            const fold: HarborPoint = [-0.11 * l, 0.06 * b, deck + h * (spread ? 0.52 : 0.75)];
            mesh.beam(spar, peak, tack, 0.095);
            mesh.face(cloth, peak, tack, fold);
            mesh.face(cloth, peak, fold, clew);
            mesh.face(cloth, tack, clew, fold);
            mesh.beam(line, clew, [-l * 0.48, 0, deck + b * 0.25], 0.04);
            return;
        }
        const square = rig === 'square';
        const rise = spread ? 0.51 : 0.075;
        const foot = square ? 0.86 - rise : 0.27;
        // Narrow strips between the panels are battens. Keep them in the cloth mesh to avoid flicker.
        const rows = !square && spread ? [0.23, 0.25, 0.48, 0.5, 0.73, 0.75, 1] : [1];
        function panel(t: number, edge: number): HarborPoint {
            const arc = 1 - edge * edge;
            const z = deck + h * (foot + t * rise);
            return square
                ? [
                      x + edge * l * 0.062 + arc * b * 0.09 * (1 - t),
                      edge * b * (0.39 + t * 0.08),
                      z - arc * b * 0.06 * (1 - t)
                  ]
                : [
                      x + l * (-0.115 + 0.19 * edge - 0.06 * t),
                      b * ((edge - 1) * 0.095 + arc * 0.06),
                      z - h * 0.18 * rise * t * edge
                  ];
        }
        let prev = [-1, 0, 1].map((edge) => panel(0, edge));
        for (let i = 0; i < rows.length; i++) {
            const row = [-1, 0, 1].map((edge) => panel(rows[i], edge));
            for (let j = 0; j < 2; j++) {
                mesh.face(i % 2 ? 0x967045 : cloth, prev[j], prev[j + 1], row[j + 1], row[j]);
                if (rows[i] === 1) mesh.beam(spar, row[j], row[j + 1], 0.092);
            }
            prev = row;
        }
    }

    function build(mesh: HarborMesh, sk: HarborLayout): void {
        const { boats, params } = sk;
        const rig: Rig =
            params.axes.culture === 'mideast' || ['mediterranean', 'archipelago'].includes(params.tradition)
                ? 'lateen'
                : params.axes.culture === 'east' && params.tradition !== 'japanese'
                  ? 'batten'
                  : 'square';
        let sails = 0;
        for (let i = 0; i < boats.length; i += 6) {
            const l = boats[i + 3],
                b = boats[i + 4],
                kind = boats[i + 5];
            const deck = -0.65 + b * (kind === COASTER ? 0.26 : kind === LIGHTER ? 0.165 : 0.195);
            const variant = ((params.seed >>> 0) + i / 6) % 3;
            mesh.at(boats[i], boats[i + 1], boats[i + 2]);
            hull(mesh, kind, rig, l, b, deck, [0x835338, 0x724b35, 0x956442][variant]);
            if (kind === LIGHTER || kind === COASTER) {
                // Lashed canvas hatch covers and exposed cargo in the forward hold.
                const cover = kind === LIGHTER ? 0xc6aa77 : 0xd9c69c;
                mesh.box(0x644832, -0.07 * l, 0, deck, 0.315 * l, 0.65 * b, 0.15 * b);
                mesh.box(cover, -0.07 * l, 0, deck + 0.15 * b, 0.3 * l, 0.61 * b, 0.08 * b);
                for (const u of [-0.14, 0]) mesh.box(0x775637, u * l, 0, deck + 0.23 * b, 0.16, 0.62 * b, 0.06);
                for (const s of [-1, 1])
                    mesh.box(
                        s < 0 ? 0x9f6d41 : 0xb5844c,
                        0.225 * l,
                        s * b * 0.12,
                        deck,
                        0.135 * l,
                        0.22 * b,
                        s < 0 ? 0.21 * b : 0.28 * b
                    );
                if (kind === COASTER)
                    shelter(mesh, -0.33 * l, 0.18 * l, 0.6 * b, deck, rig === 'batten' ? 0x4c625e : 0x705341, true);
                else mesh.box(0x6c4c38, -0.34 * l, 0, deck, 0.095 * l, 0.6 * b, 0.16 * b);
            } else {
                for (const u of [-0.23, 0.21])
                    mesh.box(kind === SKIFF ? 0xc79e63 : 0x725037, u * l, 0, deck, 0.055 * l, 0.72 * b, 0.085 * b);
                if (kind === SKIFF) {
                    const z = deck + b * 0.085 + 0.055;
                    mesh.beam(0x583b28, [-0.3 * l, 0.18 * b, z], [0.3 * l, -0.18 * b, z], 0.055);
                }
                if (kind === FERRY)
                    shelter(mesh, 0, l * 0.38, b * 0.78, deck, variant === 1 ? 0x686952 : 0xc69f64, false);
                if (kind === FISHING) mesh.box(0x75816b, -0.32 * l, 0, deck, 0.12 * l, 0.51 * b, 0.19 * b);
            }
            if (kind === COASTER || kind === FISHING) {
                const spread = sails++ % 2 === 0;
                sail(mesh, rig, l, b, deck, variant === 1 ? 0xc78458 : 0xffebbf, spread);
            }
        }
    }

    return { build };
})();
