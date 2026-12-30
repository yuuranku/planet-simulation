interface CityBuildingParts {
    parts: Float32Array;
    partAxis: Uint8Array;
    partRoof: Uint8Array;
    partH: Uint8Array;
    partTone: Uint8Array;
    shopFronts?: readonly number[];
    doors: Float32Array;
}

interface CityBuildingLayout {
    city?: { regime?: string } | null;
    params: {
        seed: number;
        wonderCityForm?: string;
        axes: { culture: string; material: string };
        palette: readonly string[] | null;
        tradition: string;
    };
    landscape: { zone: string; cover: string; deep?: string };
    deep?: { cave: boolean; sealed: boolean; shells: readonly { x: number; y: number; r: number }[] };
    blocks: readonly {
        terrace?: TerraceWard;
        kind: number;
        role?: string;
        wonderQuarter?: string;
        courtFrame?: WonderFrame;
        civicAssembly?: { parts: { id: string; u: number; v: number; width: number; depth: number }[] };
    }[];
    cityDetails: readonly (CityBuildingParts & { stalls: Float32Array; trees: Float32Array })[];
}

interface CityBuildingBatch extends TerrainRect {
    vao: WebGLVertexArrayObject;
    elements: number;
    count: number;
}

// Shared instanced profiles. A building's use determines its silhouette.
const cityRoofProfile = {
    pagoda: 7,
    bellTower: 8,
    minaret: 9,
    townhouse: 10,
    gallery: 11,
    stepped: 12,
    machiya: 13,
    hanok: 14,
    custom: -1
} as const;

// Town parts are quadrilaterals, including skewed lots on bends in the street.
// Each instance keeps all four corners, with the ridge along the first edge.
class CityBuildings {
    private readonly gl: WebGL2RenderingContext;
    private readonly program: WebGLProgram;
    private readonly shadow: WebGLUniformLocation | null;
    private readonly buffers: WebGLBuffer[] = [];
    private readonly batches: CityBuildingBatch[] = [];

    constructor(
        gl: WebGL2RenderingContext,
        program: CityProgram,
        sk: CityBuildingLayout,
        reserved?: ReadonlyMap<number, number>,
        arch?: SceneArchitecture,
        ground?: (x: number, y: number) => number
    ) {
        this.gl = gl;
        this.program = program(CityBuildings.vertex(), CityBuildings.fragment);
        this.shadow = gl.getUniformLocation(this.program, 'castShadow');
        const { axes, tradition, wonderCityForm: form } = sk.params;
        const gleam = form === 'city-gleam', under = form === 'city-under';
        const camp = !sk.deep && (tradition === 'steppe' || sk.city?.regime === 'primitive');
        const [lime, slate, beam, accent] = TerrainArchitecture.colors[tradition] ?? TerrainArchitecture.colors.east;
        const { zone, cover } = sk.landscape;
        const frost = zone === 'tundra' || zone === 'boreal' || cover === 'alpine' || cover === 'ice';
        const humid = zone === 'rainforest' || zone === 'monsoon';
        const northern = ['fjord', 'boreal', 'arctic', 'slavic'].includes(tradition);
        const pitch = frost
            ? 0.64
            : humid
              ? 0.5
              : zone === 'desert'
                ? 0.18
                : northern
                  ? 0.56
                  : tradition === 'mediterranean'
                    ? 0.23
                    : tradition === 'archipelago'
                      ? 0.48
                      : tradition === 'japanese'
                        ? 0.37
                        : axes.culture === 'west'
                          ? 0.37
                          : 0.27;
        const tint = (a: number, b: number, t: number) => {
            let rgb = 0;
            for (const bit of [0, 8, 16])
                rgb |= Math.round(((a >> bit) & 255) * (1 - t) + ((b >> bit) & 255) * t) << bit;
            return rgb;
        };
        const east = axes.culture === 'east',
            west = axes.culture === 'west',
            wood = axes.material === 'wood';
        const roofColors =
            sk.params.palette?.length === 6
                ? sk.params.palette.map((color) => parseInt(color.slice(1), 16))
                : east
                  ? wood
                      ? [0x5e6367, 0x6f6b63, 0x50555a, 0x7b7369, 0x8a5a44, 0x676c6f]
                      : [0x6f757a, 0x60676d, 0x7c8287, 0x666c71, 0x565d63, 0x858b90]
                  : west
                    ? wood
                        ? [0x9b7c56, 0x8b6b49, 0xa98b60, 0x7e6348, 0xb6745a, 0xa2593f]
                        : [0xb4573e, 0xa64b36, 0xbf664b, 0x9a4b3b, 0xb96d4f, 0x8e4b3d]
                    : wood
                      ? [0xcfb68e, 0xc5a87d, 0xd9c39d, 0xba9c73, 0xddc9a7, 0xc9ae86]
                      : [0xe2d5b6, 0xdacaa6, 0xe7dbc0, 0xd2c19d, 0xeee3ca, 0xcbb994];
        roofColors.push(
            0x8a7a64,
            0xc9a46a,
            0xd1a13a,
            0x4f7d62,
            0x7c858e,
            0x6ea596,
            0xece3cc,
            0xa8483a,
            0x4b82a8,
            0x6c655d
        );
        // Share the relief icon's materials while retaining the six locally generated roof tones.
        for (let i = 0; i < 6; i++) {
            const regional = tint(roofColors[i], slate, sk.params.palette?.length ? 0.29 : 0.48);
            roofColors[i] = east
                ? tint(regional, [0x35475b, 0x293e51, 0x3a6168, 0x304e65, 0x844736, 0x607487][i], 0.74)
                : west
                  ? tint(regional, [0x774233, 0xb65433, 0x455769, 0x77382d, 0xac6f44, 0x71584c][i], 0.47)
                  : regional;
        }
        const wallColor = tint(
            east ? 0xffefd3 : wood ? 0xd59c64 : west ? 0xe0c49e : 0xe6d3aa,
            lime,
            east ? 0.38 : wood ? 0.47 : 0.7
        );
        const plaster = [wallColor, tint(wallColor, lime, 0.5), tint(wallColor, beam, 0.13)];
        const housing = CityRegional.housing(sk);
        const groups = new Map<string, { shape: number; data: number[] }>();
        const add = (
            q: Float32Array,
            i: number,
            axis: number,
            roof: number,
            levels: number,
            tone: number,
            publicHall = false,
            role?: string,
            shop = false,
            moduleCell = false,
            doors?: Float32Array,
            dwelling?: { shape: number; roof: number; wall: number }
        ) => {
            if (camp && roof !== 6) levels = 1;
            const a = i + axis * 2,
                b = a + 2,
                c = a + 4,
                d = axis ? i : i + 6;
            const ex = q[b] - q[a],
                ey = q[b + 1] - q[a + 1],
                fx = q[d] - q[a],
                fy = q[d + 1] - q[a + 1];
            const length = Math.sqrt(ex * ex + ey * ey),
                width = Math.sqrt(fx * fx + fy * fy);
            if (length < 0.1 || width < 0.1) return;
            // Long deep lots carry a single ribbed span over the measured frontage.
            // ROOF values from the town worker. The dome and tent use radial profiles.
            const pagoda = east && publicHall && roof === 4 && (role === 'buddhist' || levels >= 6);
            const belfry =
                west &&
                publicHall &&
                (role === 'church' || role === 'cathedral') &&
                (roof === 4 || (levels >= 4 && roof === 1));
            const minaret =
                !east &&
                !west &&
                publicHall &&
                roof === 4 &&
                (role === 'jami' || role === 'masjid' || role === 'madrasa');
            const imperial = role === 'palace' || role === 'palace-wing';
            const wing =
                east &&
                publicHall &&
                !pagoda &&
                roof < 6 &&
                (imperial
                    ? roof === 0 || roof === 5 || levels < 3 || (role === 'palace-wing' && width < 8.5 && roof !== 4)
                    : roof === 0 && role !== 'granary' && role !== 'barracks');
            const hall = east && publicHall && !wing && levels >= 2 && (roof === 1 || roof === 4);
            const regional =
                (!east || ['shancheng', 'archipelago', 'sylvan', 'astral', 'dwarven'].includes(tradition)) &&
                !hall &&
                !belfry &&
                !minaret
                    ? CityRegional.select(tradition, roof, levels)
                    : -1;
            const townhouse = east && (roof === 0 || roof === 1) && width > 2.4 && length > 2.4;
            const bulb =
                roof === 3 && (tradition === 'southasian' || tradition === 'iranian' || tradition === 'slavic');
            const home =
                tradition === 'jiangnan'
                    ? cityRoofProfile.stepped
                    : tradition === 'japanese'
                      ? cityRoofProfile.machiya
                      : tradition === 'korean'
                        ? cityRoofProfile.hanok
                        : cityRoofProfile.townhouse;
            const deep = roof !== 6 ? sk.deep : undefined;
            const customHome = Boolean(arch?.home && !publicHall && !shop && roof !== 6);
            // Round domes and onion domes must remain circular in plan. On oblong
            // plots, place a rectangular flat-roofed hall base beneath a centred
            // square dome drum so the dome never stretches into a flat oval or
            // clips into adjacent buildings.
            if (!moduleCell && roof === 3 && !customHome && !camp && !under && !deep && !wing) {
                const uVecX = ((q[b] - q[a]) + (q[c] - q[d])) * 0.5;
                const uVecY = ((q[b + 1] - q[a + 1]) + (q[c + 1] - q[d + 1])) * 0.5;
                const vVecX = ((q[d] - q[a]) + (q[c] - q[b])) * 0.5;
                const vVecY = ((q[d + 1] - q[a + 1]) + (q[c + 1] - q[b + 1])) * 0.5;
                const lu = Math.hypot(uVecX, uVecY);
                const lv = Math.hypot(vVecX, vVecY);
                const shortSide = Math.min(lu, lv);
                const longSide = Math.max(lu, lv);
                if (shortSide > 0.1 && longSide / shortSide > 1.02) {
                    const cx = (q[a] + q[b] + q[c] + q[d]) * 0.25;
                    const cy = (q[a + 1] + q[b + 1] + q[c + 1] + q[d + 1]) * 0.25;
                    const ux = lu >= lv ? uVecX / lu : vVecX / lv;
                    const uy = lu >= lv ? uVecY / lu : vVecY / lv;
                    const cross = uVecX * vVecY - uVecY * vVecX;
                    const sign = cross >= 0 ? 1 : -1;
                    const vx = -uy * sign;
                    const vy = ux * sign;
                    const oblong = longSide / shortSide > 1.16;
                    if (oblong) {
                        add(q, i, axis, 2, Math.max(1, levels - 1), tone, publicHall, role, shop, true);
                    }
                    const hs = shortSide * (oblong ? 0.47 : 0.5);
                    const square = Float32Array.of(
                        cx - ux * hs - vx * hs,
                        cy - uy * hs - vy * hs,
                        cx + ux * hs - vx * hs,
                        cy + uy * hs - vy * hs,
                        cx + ux * hs + vx * hs,
                        cy + uy * hs + vy * hs,
                        cx - ux * hs + vx * hs,
                        cy - uy * hs + vy * hs
                    );
                    add(square, 0, 0, 3, levels, tone, publicHall, role, false, true);
                    return;
                }
            }
            let shape: number;
            if (customHome) shape = cityRoofProfile.custom;
            else if (camp && roof !== 6) shape = tradition === 'steppe' ? CityRegional.yurt : CityRegional.hut;
            else if (under && roof !== 6) shape = CityRegional.under(publicHall, levels);
            else if (dwelling) shape = dwelling.shape;
            else if (wing) shape = cityRoofProfile.gallery;
            else if (regional >= 20) shape = regional;
            else if (pagoda) shape = cityRoofProfile.pagoda;
            else if (belfry) shape = cityRoofProfile.bellTower;
            else if (minaret) shape = cityRoofProfile.minaret;
            else if (hall) shape = 4;
            else if (townhouse) shape = home;
            else if (bulb) shape = 5;
            else if (roof === 3) shape = 3;
            else if (roof >= 7) shape = 2;
            else if (roof === 2 && publicHall) shape = 6;
            else shape = roof === 2 || roof === 5 ? 1 : 0;
            const key = Math.floor(q[a] / 384) + ',' + Math.floor(q[a + 1] / 384) + ',' + shape;
            let group = groups.get(key);
            if (!group) {
                group = { shape, data: [] };
                groups.set(key, group);
            }
            const data = group.data;
            const offset = data.length;
            if (ex * fy > ey * fx) data.push(q[a], q[a + 1], q[b], q[b + 1], q[c], q[c + 1], q[d], q[d + 1]);
            else data.push(q[d], q[d + 1], q[c], q[c + 1], q[b], q[b + 1], q[a], q[a + 1]);
            const floors = Math.max(1, levels);
            const height = camp ? (tradition === 'steppe' ? 2.2 : 1.32) : deep || under
                ? floors * (deep?.cave || under ? 2.8 : 2.55)
                : wing
                  ? Math.min(5.3, 3.28 + 0.54 * levels)
                  : roof === 6
                    ? 2.1
                    : roof >= 7
                      ? 1.85
                      : floors * (hall ? 3.65 : wood ? 2.9 : 3.15);
            const rise = camp ? Math.min(4.6, Math.max(1.6, Math.min(length, width) * (tradition === 'steppe' ? .27 : .63))) : deep || under
                ? Math.min(8, Math.max(1.4, Math.min(width, length) * 0.36))
                : wing
                  ? Math.min(4.8, width * 0.31)
                  : regional >= 20 && roof === 2
                    ? 1.8
                    : pagoda || minaret
                      ? Math.min(width, length) * 0.68
                      : belfry
                        ? Math.min(9, Math.min(width, length) * 1.1)
                        : shape === 6
                          ? 0.72
                          : hall
                            ? Math.min(7.5, width * 0.33)
                            : roof === 2
                              ? 0
                              : roof === 3
                                ? Math.min(length, width) * (bulb ? 0.72 : 0.48)
                                : roof === 4
                                  ? Math.min(10, width * (west ? 0.92 : 0.55))
                                  : roof === 5
                                    ? Math.min(1.6, width * 0.21)
                                    : roof === 6
                                      ? 0.55
                                      : roof >= 7
                                        ? width * (roof === 7 ? 0.22 : 0.47)
                                        : Math.min(8, width * pitch);
            // Deep profiles have their own roof geometry. Store the upper grade
            // in the free hip-run component, measured once on the rendered DEM.
            const inset =
                dwelling && ground
                    ? CityBuildings.grade(data, offset, ground)
                    : roof === 4
                      ? 0.5
                      : roof === 1
                        ? Math.min(0.45, (0.5 * width) / length)
                        : 0;
            const color =
                arch?.roof ??
                (camp
                    ? tradition === 'steppe'
                        ? [0xf2e4c6, 0xe7d7bc, 0xd9bd91][tone % 3]
                        : [0x967149, 0xbd9151, 0xd8b06e][tone % 3]
                    : gleam
                      ? [0xe4b650, 0xc58d32, 0xe0bc60, 0xf0d389, 0xd5a03b, 0xe9cc87][tone % 6]
                      : under
                        ? [0x6d637c, 0x437386, 0x806955, 0x446363][tone % 4]
                        : dwelling
                          ? dwelling.roof
                          : wing
                            ? imperial
                                ? 0x37505b
                                : 0x3b5c62
                            : hall
                              ? imperial && (role === 'palace' || levels >= 4)
                                  ? tint(0xcf8232, accent, 0.18)
                                  : role === 'temple' || role === 'buddhist' || role === 'daoist'
                                    ? 0x325c60
                                    : tint(slate, 0x243d53, 0.53)
                              : minaret
                                ? 0x24838a
                                : roof === 3
                                  ? tint(0x217e8d, slate, 0.38)
                                  : roof === 4 && west
                                    ? tint(slate, beam, 0.35)
                                    : roofColors[tone]);
            const wall =
                arch?.wall ??
                dwelling?.wall ??
                (gleam
                    ? 0xfff4d9
                    : camp
                      ? tradition === 'steppe'
                          ? 0xf3e5ca
                          : 0xb08854
                      : roof === 7
                        ? 0xeadcc2
                        : publicHall
                          ? lime
                          : plaster[(tone + Math.floor(Math.abs(q[a]))) % 3]);
            const eave = height * (arch?.height ?? 1),
                cap = rise * (arch?.pitch ?? 1);
            let scale = 1;
            if (deep?.sealed && deep.shells?.length) {
                // The chamber is a .56-aspect dome. Use the most generous
                // roof which covers all four corners, leaving room for grade.
                let headroom = 0;
                for (const { x, y, r } of deep.shells) {
                    let outer = 0;
                    for (let n = offset; n < offset + 8; n += 2)
                        outer = Math.max(outer, (data[n] - x) ** 2 + (data[n + 1] - y) ** 2);
                    if (outer < r * r) headroom = Math.max(headroom, 0.52 * Math.sqrt(r * r - outer));
                }
                if (headroom) scale = Math.min(1, headroom / (eave + 1.54 * cap));
            }
            data.push(
                floors,
                eave * scale,
                cap * scale,
                inset,
                (color >> 16) / 255,
                ((color >> 8) & 255) / 255,
                (color & 255) / 255,
                roof,
                (wall >> 16) / 255,
                ((wall >> 8) & 255) / 255,
                (wall & 255) / 255,
                dwelling && deep
                    ? (deep.cave ? 6 : deep.sealed ? 7 : 8) + (shop ? 3 : 0)
                    : hall
                      ? 4
                      : shop
                        ? 5
                        : east
                          ? 1
                          : wood
                            ? 2
                            : west
                              ? 0
                              : 3,
                ...CityBuildings.frontage(data, offset, doors)
            );
        };
        for (const [id, parts] of sk.cityDetails.entries()) {
            const block = sk.blocks[id];
            if (block.terrace) continue;
            const hall = block.kind === 2;
            const tones = parts.partTone;
            for (let k = 0; k < tones.length; k++) {
                if (reserved?.get(id) === k) continue;
                const dwelling = parts.partRoof[k] !== 6 ? housing?.part(id, parts, k) : undefined;
                add(
                    parts.parts,
                    k * 8,
                    dwelling?.axis ?? parts.partAxis[k],
                    parts.partRoof[k],
                    parts.partH[k],
                    tones[k],
                    hall,
                    sk.blocks[id].role,
                    parts.shopFronts?.includes(k),
                    false,
                    block.kind === 0 || block.kind === 3 || block.kind === 5 ? parts.doors : undefined,
                    dwelling
                );
            }
            const stalls = parts.stalls;
            for (let i = 0; i < stalls.length; i += 8) add(stalls, i, 0, 6, 1, (i / 8) % 3 === 1 ? 13 : 7);
        }
        const stride = 23; // four corners, dimensions, roof, wall and doorway UV + half-width
        const profiles = new Map<number, { buffer: WebGLBuffer; index: WebGLBuffer; elements: number }>();
        for (const { shape, data } of groups.values()) {
            let mesh = profiles.get(shape);
            if (!mesh) {
                const profile = CityBuildings.profile(shape, arch?.home);
                // Upload the shared index buffer outside the previous batch's VAO.
                gl.bindVertexArray(null);
                mesh = {
                    buffer: this.upload(new Float32Array(profile.vertices)),
                    index: this.upload(new Uint16Array(profile.indices)),
                    elements: profile.indices.length
                };
                profiles.set(shape, mesh);
            }
            const vao = gl.createVertexArray();
            gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.index);
            gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
            gl.enableVertexAttribArray(0);
            gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0);
            this.upload(new Float32Array(data));
            for (let i = 1; i <= 6; i++) {
                gl.enableVertexAttribArray(i);
                gl.vertexAttribPointer(i, i === 6 ? 3 : 4, gl.FLOAT, false, stride * 4, (i - 1) * 16);
                gl.vertexAttribDivisor(i, 1);
            }
            let left = Infinity,
                top = Infinity,
                right = -Infinity,
                bottom = -Infinity;
            for (let i = 0; i < data.length; i += stride) {
                const margin = data[i + 9] + data[i + 10];
                for (let j = i; j < i + 8; j += 2) {
                    left = Math.min(left, data[j] - margin);
                    top = Math.min(top, data[j + 1] - margin);
                    right = Math.max(right, data[j] + margin);
                    bottom = Math.max(bottom, data[j + 1] + margin);
                }
            }
            this.batches.push({ left, top, right, bottom, vao, count: data.length / stride, elements: mesh.elements });
        }
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    }

    private static grade(q: number[], offset: number, ground: (x: number, y: number) => number): number {
        const cx = (q[offset] + q[offset + 2] + q[offset + 4] + q[offset + 6]) * 0.25;
        const cy = (q[offset + 1] + q[offset + 3] + q[offset + 5] + q[offset + 7]) * 0.25;
        const centre = ground(cx, cy);
        let high = centre;
        for (let j = 0; j < 8; j += 2) {
            const i = offset + j,
                k = offset + ((j + 2) % 8);
            high = Math.max(high, ground(q[i], q[i + 1]), ground((q[i] + q[k]) * 0.5, (q[i + 1] + q[k + 1]) * 0.5));
        }
        return high - centre;
    }

    // Resolve the surveyed threshold after roof-axis rotation and winding correction.
    // A detached wing without a threshold gets windows only. Civic modules use their own facade.
    private static frontage(q: number[], offset: number, doors?: Float32Array): [number, number, number] {
        if (!doors) return [0.5, 0.5, -1];
        for (let edge = 0; edge < 4; edge++) {
            const a = offset + edge * 2, b = offset + ((edge + 1) % 4) * 2;
            const dx = q[b] - q[a], dy = q[b + 1] - q[a + 1], length = Math.hypot(dx, dy);
            if (length < 0.1) continue;
            for (let j = 0; j < doors.length; j += 4) {
                const x = doors[j] - q[a], y = doors[j + 1] - q[a + 1];
                if (Math.abs(dx * y - dy * x) > 0.04 * length) continue;
                const t = (dx * x + dy * y) / (length * length);
                if (t <= 0 || t >= 1) continue;
                const r = Math.min(t, 1 - t, doors[j + 3] / (2 * length));
                if (edge === 0) return [t, 0, r];
                if (edge === 1) return [1, t, r];
                if (edge === 2) return [1 - t, 1, r];
                return [0, 1 - t, r];
            }
        }
        return [0, 0, 0];
    }

    private upload(data: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>): WebGLBuffer {
        const gl = this.gl,
            buffer = gl.createBuffer();
        const target = data instanceof Uint16Array ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER;
        gl.bindBuffer(target, buffer);
        gl.bufferData(target, data, gl.STATIC_DRAW);
        this.buffers.push(buffer);
        return buffer;
    }

    // XY are normalized across the parcel. Z is -1 for the foundation, 0 for
    // the eave, 1 for the ridge. Face IDs distinguish walls and roof materials.
    private static profile(shape: number, home?:SceneArchitecture['home']): { vertices: number[]; indices: number[] } {
        const vertices: number[] = [],
            indices: number[] = [],
            lookup = new Map<string, number>();
        const index = (id: number, p: number[]) => {
            const key = id + ',' + p;
            let i = lookup.get(key);
            if (i === undefined) {
                i = vertices.length / 4;
                vertices.push(...p, id);
                lookup.set(key, i);
            }
            return i;
        };
        const face = (id: number, a: number[], b: number[], c: number[], d?: number[]) => {
            const start = index(id, a),
                end = index(id, c);
            indices.push(start, index(id, b), end);
            if (d) indices.push(start, end, index(id, d));
        };
        const { pagoda, bellTower, minaret, townhouse, gallery, stepped, machiya, hanok } = cityRoofProfile;
        if (shape === cityRoofProfile.custom && home) {
            // Models use 0..10 for the storeys and 10..20 for the roof. The
            // original four corners still fit each instance to its own lot.
            for (const part of home) {
                const n = part.round ? 8 : 4;
                const loop = (w:number,d:number,z:number) => Array.from({length:n},(_,i)=>{
                    const a = 2 * Math.PI * i / n;
                    const u = part.round ? Math.cos(a) : i === 0 || i === 3 ? -1 : 1;
                    const v = part.round ? Math.sin(a) : i < 2 ? -1 : 1;
                    return [.5 + part.x + u*w/2, .5 + part.y + v*d/2, z*2-1];
                });
                const low = loop(part.w,part.d,part.z);
                const top = loop(part.topW,part.topD,part.z+part.h);
                // Negative IDs encode exact RGB24 in the existing highp float attribute.
                const material = -1 - part.color;
                for(let i=0;i<n;i++){
                    const j=(i+1)%n;
                    face(material,low[i],low[j],top[j],top[i]);
                    if(i>=2) face(material,top[0],top[i-1],top[i]);
                }
            }
        } else if (shape >= 20) {
            CityRegional.profile(shape, face);
        } else if (shape === gallery) {
            // The wings of a palace are low covered galleries. A stone plinth,
            // recessed screen and full-depth colonnades replace storey windows.
            const ring = (z: number, x: number, y: number, X = 1 - x, Y = 1 - y) => [
                [x, y, z],
                [X, y, z],
                [X, Y, z],
                [x, Y, z]
            ];
            const connect = (id: number, low: number[][], high: number[][]) => {
                for (let i = 0; i < 4; i++) {
                    const j = (i + 1) % 4;
                    face(id, low[i], low[j], high[j], high[i]);
                }
            };
            const cap = (id: number, r: number[][]) => face(id, r[0], r[1], r[2], r[3]);
            const plinth = ring(-0.85, 0, 0);
            connect(13, ring(-1, 0, 0), plinth);
            cap(31, plinth);
            connect(16, ring(-0.85, 0.043, 0.2), ring(-0.084, 0.043, 0.2));
            for (let k = 0; k <= 6; k++)
                for (const y of [0.066, 0.934]) {
                    const x = 0.048 + (k * 0.904) / 6;
                    const post = (z: number) => ring(z, x - 0.012, y - 0.022, x + 0.012, y + 0.022);
                    connect(17, post(-0.85), post(-0.064));
                }
            connect(18, ring(-0.136, 0.014, 0.01), ring(-0.064, 0.014, 0.01));
            connect(10, ring(-0.064, 0.012, 0.008), ring(-0.044, 0.012, 0.008));
            const eaves = ring(0, -0.035, -0.138);
            connect(9, ring(-0.044, 0.012, 0.008), eaves);
            const slope = ring(0.227, 0.03, 0.1);
            connect(11, eaves, slope);
            connect(11, slope, ring(1, 0.108, 0.482));
            const ridge = ring(1.108, 0.092, 0.478);
            connect(19, ring(0.966, 0.092, 0.478), ridge);
            cap(19, ridge);
        } else if (shape === townhouse || shape === stepped || shape === machiya || shape === hanok) {
            // A shallow flared skirt and a steep main slope, with a separate
            // raised ridge cap. The vertex shader varies the hip with each lot.
            for (let side = 0; side < 2; side++) {
                const x = side,
                    X = 1 - x;
                face(0, [x, side, -1], [X, side, -1], [X, side, 0], [x, side, 0]);
                face(1, [X, side, -1], [X, 1 - side, -1], [X, 1 - side, 0], [X, side, 0]);
                face(3, [X, side, 0], [X, 1 - side, 0], [X, 0.5, 1]);
                if (shape === stepped) {
                    // White stepped firewalls rise above the ends of Jiangnan terraces.
                    for (const [v, V, z] of [
                        [0, 0.25, 0.58],
                        [0.25, 0.75, 1.14],
                        [0.75, 1, 0.58]
                    ]) {
                        const a = side ? V : v,
                            b = side ? v : V;
                        face(30, [X, a, 0], [X, b, 0], [X, b, z], [X, a, z]);
                        face(
                            29,
                            [X, a, z],
                            [X, b, z],
                            [X + (side ? 0.035 : -0.035), b, z],
                            [X + (side ? 0.035 : -0.035), a, z]
                        );
                        face(
                            30,
                            [X + (side ? 0.035 : -0.035), a, z],
                            [X + (side ? 0.035 : -0.035), b, z],
                            [X + (side ? 0.035 : -0.035), b, 0],
                            [X + (side ? 0.035 : -0.035), a, 0]
                        );
                    }
                }
                if (shape === machiya) {
                    const outY = side + (side ? 0.12 : -0.12);
                    face(
                        29,
                        [x, outY, -0.57],
                        [X, outY, -0.57],
                        [X, side, -0.51],
                        [x, side, -0.51]
                    );
                }
                const lip = side ? 1.075 : -0.075,
                    knee = side ? 0.91 : 0.09;
                const r = side ? 0.53 : 0.47;
                face(14, [x, lip, 0], [X, lip, 0], [X, knee, 0.216], [x, knee, 0.216]);
                face(14, [x, knee, 0.216], [X, knee, 0.216], [X, 0.5, 1], [x, 0.5, 1]);
                if (shape === hanok) {
                    const y = side ? 1.006 : -0.006;
                    face(13, [x, y, -1], [X, y, -1], [X, y, -0.859], [x, y, -0.859]);
                    face(18, [x, y, -0.116], [X, y, -0.116], [X, y, -0.047], [x, y, -0.047]);
                }
                face(15, [x, r, 0.934], [X, r, 0.934], [X, 0.5, 1.11], [x, 0.5, 1.11]);
            }
        } else if (shape === pagoda || shape === bellTower || shape === minaret) {
            // z<0 spans the storeys. The spire occupies the roof height above z=0.
            const sides = shape === minaret ? 10 : 4;
            const ring = (r: number, z: number) =>
                Array.from({ length: sides }, (_, i) => {
                    const a = ((2 * i + 1) * Math.PI) / sides;
                    const k = sides === 4 ? 1.41421356 : 1;
                    return [0.5 + k * r * Math.cos(a), 0.5 + k * r * Math.sin(a), z];
                });
            const band = (id: number, r: number, h: number, R: number, H: number) => {
                const low = ring(r, h),
                    high = ring(R, H);
                for (let j = 0; j < sides; j++) {
                    const next = (j + 1) % sides;
                    if (!R) face(id, low[j], low[next], high[j]);
                    else face(id, low[j], low[next], high[next], high[j]);
                }
            };
            band(13, 0.48, -1, 0.456, -0.91);
            band(13, 0.485, -0.91, 0, -0.9);
            if (shape === pagoda) {
                for (let i = 0; i < 5; i++) {
                    const r = 0.39 - i * 0.039,
                        z = -0.9 + i * 0.18;
                    band(8, r, z, r, z + 0.109);
                    band(9, r, z + 0.105, r + 0.132, z + 0.105);
                    band(10, r + 0.132, z + 0.105, r + 0.13, z + 0.119);
                    band(11, r + 0.13, z + 0.119, r + 0.036, z + 0.139);
                    band(11, r + 0.036, z + 0.139, i === 4 ? 0 : r - 0.044, z + 0.18);
                }
                band(11, 0.25, -0.046, 0.06, 0.48);
                band(10, 0.034, 0.44, 0.018, 0.94);
                for (const z of [0.53, 0.65, 0.77]) band(10, 0.061, z, 0.025, z + 0.066);
                band(10, 0.04, 0.89, 0, 1.12);
            } else if (shape === minaret) {
                band(35, 0.38, -0.91, 0.265, -0.34);
                band(11, 0.27, -0.37, 0.46, -0.31);
                band(10, 0.46, -0.31, 0.46, -0.268);
                band(13, 0.46, -0.268, 0.211, -0.261);
                band(8, 0.205, -0.27, 0.205, -0.055);
                band(10, 0.213, -0.055, 0.257, -0.035);
                band(11, 0.257, -0.035, 0.28, 0.2);
                band(11, 0.28, 0.2, 0, 0.79);
                band(10, 0.026, 0.64, 0, 1.16);
            } else {
                band(35, 0.456, -0.91, 0.441, -0.44);
                band(11, 0.5, -0.45, 0.275, -0.34);
                band(8, 0.286, -0.35, 0.286, -0.07);
                band(9, 0.286, -0.07, 0.385, -0.064);
                band(11, 0.385, -0.064, 0.24, 0.083);
                band(11, 0.24, 0.083, 0, 1);
                band(10, 0.023, 0.909, 0.015, 1.133);
                band(10, 0.052, 1.11, 0, 1.19);
            }
        } else if (shape === 4 || shape === 6) {
            // Tiered timber halls and walled roof terraces both have a recessed upper storey.
            const ring = (width: number, depth: number, z: number) => [
                [0.5 - width, 0.5 - depth, z],
                [0.5 + width, 0.5 - depth, z],
                [0.5 + width, 0.5 + depth, z],
                [0.5 - width, 0.5 + depth, z]
            ];
            const join = (a: number[][], b: number[][], kind: number) => {
                for (let i = 0; i < 4; i++) {
                    const j = (i + 1) % 4;
                    face(kind === 0 ? i % 2 : kind, a[i], a[j], b[j], b[i]);
                }
            };
            const base = ring(0.5, 0.5, -1);
            if (shape === 4) {
                const lintel = ring(0.5, 0.5, -0.34),
                    lower = ring(0.57, 0.6, -0.34),
                    upper = ring(0.345, 0.33, -0.14);
                join(base, lintel, 0);
                // Divide the eaves at mid-span. Raised corners and a shallow first
                // pitch give a curved silhouette even when the tiles are sub-pixel.
                const sweep = (soffit: number[][], eaves: number[][], peak: number[][]) => {
                    const midpoint = (a: number[], b: number[]) => a.map((v, i) => (v + b[i]) * 0.5);
                    const lift = ([x, y, z]: number[]) => [x, y, z + (z < 0 ? 0.043 : 0.12)];
                    for (let i = 0; i < 4; i++) {
                        const j = (i + 1) % 4;
                        const a = midpoint(soffit[i], soffit[j]),
                            b = midpoint(eaves[i], eaves[j]),
                            c = midpoint(peak[i], peak[j]);
                        const knee = (p: number[], q: number[]) => [
                            p[0] * 0.65 + q[0] * 0.35,
                            p[1] * 0.65 + q[1] * 0.35,
                            p[2] * 0.79 + q[2] * 0.21
                        ];
                        const l = lift(eaves[i]),
                            r = lift(eaves[j]),
                            k = knee(b, c),
                            u = knee(l, peak[i]),
                            v = knee(r, peak[j]);
                        face(7, soffit[i], a, b, l);
                        face(7, a, soffit[j], r, b);
                        face(6, l, b, k, u);
                        face(6, b, r, v, k);
                        face(6, u, k, c, peak[i]);
                        face(6, k, v, peak[j], c);
                    }
                };
                sweep(lintel, lower, upper);
                const railing = ring(0.345, 0.33, 0.05),
                    tile = ring(0.42, 0.425, 0.05);
                join(upper, railing, 7);
                sweep(railing, tile, ring(0.22, 0.009, 1));
                const crest = ring(0.23, 0.012, 1.06);
                join(ring(0.23, 0.012, 0.95), crest, 7);
                face(7, crest[0], crest[1], crest[2], crest[3]);
            } else {
                const outer = ring(0.5, 0.5, 1),
                    lip = ring(0.46, 0.46, 1),
                    deck = ring(0.46, 0.46, 0);
                join(base, ring(0.5, 0.5, 0), 0);
                join(ring(0.5, 0.5, 0), outer, 7);
                join(outer, lip, 6);
                join(lip, deck, 7);
                face(2, deck[0], deck[1], deck[2], deck[3]);
            }
        } else if (shape >= 2) {
            const sides = shape === 2 ? 8 : 12;
            const point = (i: number, r: number, z: number) => {
                const angle = ((i % sides) * Math.PI * 2) / sides;
                return [0.5 + 0.5 * r * Math.cos(angle), 0.5 + 0.5 * r * Math.sin(angle), z];
            };
            for (let i = 0; i < sides; i++) {
                const j = i + 1;
                if (shape === 2) face(4, point(i, 1, -1), point(j, 1, -1), point(j, 1, 0), point(i, 1, 0));
                else {
                    const band = (material: number, r: number, z: number, R: number, Z: number) =>
                        face(material, point(i, r, z), point(j, r, z), point(j, R, Z), point(i, R, Z));
                    band(13, 0.94, -1, 0.94, -0.87);
                    band(35, 0.94, -0.87, 0.925, -0.37);
                    band(10, 0.925, -0.37, 0.925, -0.34);
                    band(13, 0.925, -0.34, 0.91, -0.29);
                    band(11, 0.91, -0.29, 0.885, -0.22);
                    band(8, 0.885, -0.22, 0.885, -0.047);
                    band(10, 0.885, -0.047, 0.875, 0);
                }
                if (shape === 5) {
                    face(5, point(i, 0.875, 0), point(j, 0.875, 0), point(j, 0.985, 0.3), point(i, 0.985, 0.3));
                    face(5, point(i, 0.985, 0.3), point(j, 0.985, 0.3), point(j, 0.76, 0.6), point(i, 0.76, 0.6));
                    face(5, point(i, 0.76, 0.6), point(j, 0.76, 0.6), point(j, 0.24, 0.86), point(i, 0.24, 0.86));
                    face(5, point(i, 0.24, 0.86), point(j, 0.24, 0.86), [0.5, 0.5, 1.08]);
                } else if (shape === 3) {
                    face(5, point(i, 0.875, 0), point(j, 0.875, 0), point(j, 0.77, 0.45), point(i, 0.77, 0.45));
                    face(5, point(i, 0.77, 0.45), point(j, 0.77, 0.45), point(j, 0.48, 0.82), point(i, 0.48, 0.82));
                    face(5, point(i, 0.48, 0.82), point(j, 0.48, 0.82), [0.5, 0.5, 1]);
                } else face(5, point(i, 1, 0), point(j, 1, 0), [0.5, 0.5, 1]);
            }
        } else {
            const ring = [
                [0, 0, 0],
                [1, 0, 0],
                [1, 1, shape],
                [0, 1, shape]
            ];
            for (let i = 0; i < 4; i++) {
                const a = ring[i],
                    b = ring[(i + 1) % 4];
                face(i % 2, [a[0], a[1], -1], [b[0], b[1], -1], b, a);
            }
            if (shape === 1) face(2, ring[0], ring[1], ring[2], ring[3]);
            else {
                const l = [0, 0.5, 1],
                    r = [1, 0.5, 1];
                face(2, ring[0], ring[1], r, l);
                face(3, ring[1], ring[2], r);
                face(2, ring[2], ring[3], l, r);
                face(3, ring[3], ring[0], l);
            }
        }
        return { vertices, indices };
    }

    private static vertex(): string {
        return `#version 300 es
precision highp float;
${cityProjectionGLSL}
layout(location=0) in vec4 local;
layout(location=1) in vec4 ab;
layout(location=2) in vec4 cd;
layout(location=3) in vec4 dimensions;
layout(location=4) in vec4 roof;
layout(location=5) in vec4 wall;
layout(location=6) in vec3 threshold;
uniform bool castShadow;
out vec3 world;
out vec3 panel;
flat out vec4 tiles;
flat out vec4 plaster;
flat out vec4 shape;
flat out vec3 doorway;
flat out float hipRun;
void main() {
    vec2 uv=local.xy;
    float h=local.z<=-1. ? -.04 : local.z<0. ? (1.+local.z)*dimensions.y : dimensions.y+local.z*dimensions.z;
    if(local.w==14. || local.w==15.){
        float level=local.z;
        float inset=roof.w==1.?min(.43,dimensions.w):0.;
        float extension=min(.083,.43/max(.1,length(ab.xy-ab.zw)));
        float taper=level==0. ? -extension : level<.4 ? .16*inset-extension*.82 : inset-.38*extension;
        uv.x=mix(taper,1.-taper,uv.x);
        h=dimensions.y+dimensions.z*(level==0.?-.106:level<.4?.136:level);
    } else if(local.w>=0. && local.w<6. && local.z>0. && (roof.w==1. || roof.w==4.)) {
        uv.x=mix(dimensions.w,1.-dimensions.w,uv.x);
    } else if(local.w>=0. && local.w<6. && local.z==0. && ((local.w==2. && roof.w==0.) ||
              (local.w>=2. && (roof.w==1. || roof.w==4.)))) {
        // Continue the pitch past the walls to form a projecting eave.
        float lip=min(.065,(wall.w==1. ? .42 : .25)/max(length(ab.xy-cd.zw),.1));
        uv+=(uv*2.-1.)*vec2(2.*dimensions.w,1.)*lip;
        h-=2.*lip*dimensions.z;
    }
    vec2 xy=mix(mix(ab.xy,ab.zw,uv.x),mix(cd.zw,cd.xy,uv.x),uv.y);
    // Extend only the battered walls on steep lots; the feet stay on the terrain.
    float plinth=wall.w>=6. && local.z>-1. ? max(0.,dimensions.w*cityLift+1.6-dimensions.y) : 0.;
    if(castShadow) {
        xy+=vec2(.72,.52)*max(0.,h+plinth);
        gl_Position=cityProject(vec3(xy,cityGround(xy)+.04));
        return;
    }
    vec2 centre=(ab.xy+ab.zw+cd.xy+cd.zw)*.25;
    // Each foot follows its parcel grade while the roof stays level.
    world=vec3(xy,cityGround(local.z<=-1. ? xy : centre)+h+plinth);
    gl_Position=cityProject(world);
    panel=vec3(local.z==0. ? local.xy : uv,h/dimensions.y*dimensions.x);
    tiles=roof;
    plaster=wall;
    doorway=threshold;
    shape=vec4(local.w,dimensions.x,length(ab.zw-ab.xy),length(cd.zw-ab.xy));
    hipRun=dimensions.w*shape.z;
}`;
    }

    private static readonly fragment = `#version 300 es
precision highp float;
uniform bool castShadow;
in vec3 world;
in vec3 panel;
flat in vec4 tiles;
flat in vec4 plaster;
flat in vec4 shape;
flat in vec3 doorway;
flat in float hipRun;
out vec4 color;
${terrainInkGLSL}
// Filter the edges at the projected bay size. Thin joinery disappears first.
vec3 casement(vec3 wall,float col,float level,float aa,bool arched) {
    float x=abs(fract(col)-.5), y=fract(level);
    float cut=arched ? length(vec2(x,max(y-.61,0.))) : x;
    float box=max(cut-.148,abs(y-.555)-.206);
    float blur=max(.002,.52*aa);
    float glass=1.-smoothstep(-blur,blur,box);
    float trim=1.-smoothstep(.025-blur,.025+blur,box);
    float sill=1.-smoothstep(.024-blur,.024+blur,max(abs(y-.315),x-.161));
    float choice=fract(floor(col)*.618+floor(level)*.383);
    vec3 pane=mix(vec3(.355,.418,.437),vec3(.588,.688,.708),smoothstep(.34,.8,y));
    pane=mix(pane,vec3(.817,.659,.45),.54*smoothstep(.77,.98,choice));
    float joinery=(1.-smoothstep(.01,.017+blur,min(x,abs(y-.59))))*(1.-smoothstep(.022,.089,aa));
    vec3 stone=mix(wall,vec3(1.,.9,.735),.64);
    vec3 paint=mix(wall,wall*.8,trim);
    paint=mix(paint,mix(pane,stone,joinery),glass);
    return mix(paint,stone,sill*(1.-smoothstep(.06,.21,aa)));
}
// Redistribute ground-floor windows across the wall left on either side of the door.
float facade(vec2 uv,bool side,float bays,float span,out bool front,out bool entrance) {
    float u=side ? uv.y : uv.x;
    bool measured=doorway.z>=0.;
    front=measured ? doorway.z>0. && abs(side ? uv.x-doorway.x : uv.y-doorway.y)<.001 : !side;
    float at=side ? doorway.y : doorway.x;
    float radius=measured ? doorway.z : .206/bays;
    entrance=front && panel.z<.78 && abs(u-at)<radius;
    if(!measured || !front || panel.z>=1.)return u*bays;
    float run=u<at ? at-radius : 1.-at-radius;
    float metres=run*(side ? shape.w : shape.z);
    if(abs(u-at)<=radius || metres<1.7)return 0.;
    return (u<at ? u : 1.-u)/max(.001,run)*max(1.,floor(metres/span+.5));
}
void main() {
    if(castShadow) {
        color=vec4(.335,0.,0.,1.);
        return;
    }
    // World Y increases southward. The camera reverses Y at projection.
    vec3 n=normalize(cross(dFdy(world),dFdx(world)));
    float sun=max(0.,dot(n,normalize(vec3(-.72,-.52,1.))));
    vec2 uv=panel.xy;
    float face=shape.x, floors=shape.y, type=tiles.w;
    vec2 px=fwidth(uv);
    float detail=1.-smoothstep(.11,.44,max(px.x,px.y));
    vec3 paint;
    bool hall=plaster.w==4.;
    bool east=plaster.w==1. || hall;
    vec3 timber=hall ? vec3(.615,.194,.103) : vec3(.416,.278,.176);
    if(face<0.){
        highp int ink=int(-face-1.);
        paint=vec3(ink>>16,(ink>>8)&255,ink&255)/255.;
        paint*=vec3(.692,.727,.815)+sun*vec3(.62,.553,.425);
    } else if(face>=40. && plaster.w>=6.){
        // Local masonry, pressure seams and shell ribs stay in parcel space.
        // Windows, the surveyed street door and the shopfront share one bay grid.
        float family=mod(plaster.w,3.);
        bool cave=family==0., sealedRoom=family==1., shop=plaster.w>=9.;
        vec3 metal=mix(vec3(.421,.273,.159),vec3(.879,.677,.391),sun);
        vec3 lip=mix(plaster.rgb,vec3(1.,.93,.76),.64);
        vec3 glass=mix(vec3(.129,.216,.22),vec3(.456,.738,.684),sun);
        if(face<=41. || face==46.) {
            bool radial=face==46., side=face==41.;
            vec2 dir=uv-.5;
            float u=radial ? atan(dir.y,dir.x)/6.2831853 : side?uv.y:uv.x;
            float lengthM=radial?1.5*(shape.z+shape.w):side?shape.w:shape.z;
            float bay=shop?3.8:cave?2.85:sealedRoom?3.15:4.07;
            float count=max(1.,floor(lengthM/bay+.5));
            float aa=max(fwidth(u)*count,fwidth(panel.z));
            float visible=1.-smoothstep(.12,.52,aa);
            bool front,entry;
            float column;
            if(radial) {
                column=u*count;
                front=doorway.z>0. && length(normalize(dir)-normalize(doorway.xy-.5))<2.*doorway.z;
                entry=front && panel.z<.77;
            } else {
                vec2 edge=side?vec2(step(.5,uv.x),uv.y):vec2(uv.x,step(.5,uv.y));
                column=facade(edge,side,count,bay,front,entry);
            }
            float x=abs(fract(column)-.5), y=fract(panel.z);
            float sill=min(y,1.-y);
            paint=plaster.rgb*(.71+.29*smoothstep(0.,.34,panel.z));
            if(cave){
                float course=panel.z*5.;
                float mortar=min(abs(fract(course)-.5),abs(fract(u*lengthM*.84+.5*mod(floor(course),2.))-.5));
                paint*=1.-.26*(1.-smoothstep(.015,.06,mortar))*(1.-smoothstep(.022,.15,aa));
                float beam=max(1.-smoothstep(.049,.094,sill),1.-smoothstep(.033,.064,.5-x));
                paint=mix(paint,vec3(.235,.161,.121),beam*.76*visible);
            } else if(sealedRoom) {
                float clampBand=1.-smoothstep(.032,.082,min(sill,.5-x));
                paint=mix(paint,metal,.83*clampBand*visible);
            } else {
                // Woven galleries and narrow, sheltered openings follow the current.
                float scallop=y-.824+.67*x*x;
                float braid=1.-smoothstep(.018,.051,abs(scallop));
                paint=mix(paint,lip,.68*braid*visible);
                float panelEdge=1.-smoothstep(.024,.061,.5-x);
                paint=mix(paint,tiles.rgb*.6,panelEdge*visible*.67);
            }
            float arch=length(vec2(x,max(0.,y-.57)));
            float aperture=cave?max(arch-.139,.282-y):sealedRoom?length(vec2(x,y-.53))-.141:
                max(abs(y-.49+.48*x*x)-.088+.16*x*x,x-.303);
            if(shop && panel.z<1.) aperture=max(x-.34,abs(y-.48)-.211);
            float lit=fract(floor(column)*.619+floor(panel.z)*.381+tiles.r*11.);
            vec3 pane=mix(glass*.52,vec3(1.,.795,.459),smoothstep(cave?.37:.61,.79,lit));
            float border=1.-smoothstep(.026,.066+aa*.32,aperture);
            float opening=1.-smoothstep(-.025,.019+aa*.27,aperture);
            vec3 trim=cave?metal*.52:sealedRoom?lip:mix(lip,tiles.rgb,.55);
            paint=mix(paint,mix(trim,pane,opening),visible*border);
            if(!sealedRoom && (!cave || floors>1. && y>.43))
                paint*=1.-.48*(1.-smoothstep(.013,.032+aa*.18,x))*visible*opening;
            if(entry)paint=mix(paint,mix(vec3(.153,.105,.078),metal,.39*step(.64,panel.z)),visible);
            paint*=1.-.16*(1.-smoothstep(.023,.1,sill))*visible;
        } else if(face==42. || face==47. || face==54.) {
            float joint=cave ? uv.x*max(3.,round(shape.z/1.13)) : sealedRoom ?
                uv.x*max(2.,round(shape.z/2.3)) : atan(uv.y-.5,uv.x-.5)*2.54648;
            float gap=abs(fract(joint)-.5), edge=1.-smoothstep(.011,.032+fwidth(joint),gap);
            paint=tiles.rgb*(face==54.?.76:1.);
            float seam=edge*(1.-smoothstep(.06,.45,fwidth(joint)));
            if(cave)paint*=1.-.21*seam;
            else if(sealedRoom)paint=mix(paint,metal,.89*seam);
            else paint=mix(paint,lip,.43*seam);
            if(!cave)paint+=lip*.083*pow(sun,5.);
        } else if(face==55. || face==56.) {
            // Flutes converge at the hinge. Growth bands follow the sweep of the shell.
            vec2 delta=uv-(face==55.?vec2(.69,.58):vec2(.22,.51));
            float a=atan(delta.y,delta.x), r=length(delta);
            float flute=a*2.54648+.68*r;
            float band=r*14.-.31*sin(flute*6.28318);
            float ridge=abs(fract(flute)-.5);
            float ribs=(1.-smoothstep(.015,.103+fwidth(flute),ridge))*(1.-smoothstep(.18,.46,fwidth(flute)));
            float growth=cos(band*6.28318)*(1.-smoothstep(.23,.5,fwidth(band)));
            paint=mix(tiles.rgb,lip,.47*ribs+.29*(1.-smoothstep(.04,.23,r)));
            paint*=.966+.061*growth+.074*cos(flute*6.28318)*detail;
        } else if(face==43.)paint=metal;
        else if(face==45.)paint=vec3(.924,.551,.219);
        else if(face==48.)paint=sealedRoom?lip:mix(lip,tiles.rgb,.45);
        else if(face==49.)paint=vec3(.846,.358,.226);
        else if(face==51.)paint=plaster.rgb*(panel.z<.44?.57:.78);
        else if(face==53.)paint=metal*.46;
        else if(face==52.){
            float lattice=abs(fract(uv.x*max(shape.z*.82,3.))-.5);
            paint=mix(cave?vec3(.847,.531,.247):glass,metal*.52,1.-smoothstep(.03,.113,lattice));
        } else paint=glass;
        paint*=vec3(.69,.744,.814)+sun*vec3(.555,.502,.389);
    } else if(face>=40.){
        // Stone vents and illuminated portholes follow their faceted walls.
        float window=0.;
        if(face<=41. || face==46.) {
            bool roundWall=face==46.;
            float u=roundWall ? atan(uv.y-.5,uv.x-.5)/6.2831853 : face==40. ? uv.x : uv.y;
            float bays=max(2.,round((roundWall?1.55*(shape.z+shape.w):face==40.?shape.z:shape.w)/3.1));
            vec2 p=fract(vec2(u*bays,panel.z))-.5;
            float r=roundWall ? length(p) : max(abs(p.x),abs(p.y)*.76);
            float visible=1.-smoothstep(.19,.6,max(fwidth(panel.z),fwidth(u)*bays));
            window=(1.-smoothstep(.129,.184,r))*visible;
            paint=roundWall ? vec3(.391,.649,.669) : vec3(.38,.284,.272);
            paint*=1.-.34*visible*(1.-smoothstep(.16,.24,r));
            paint*=.7+.3*smoothstep(.0,.32,panel.z);
            if(abs(p.y)>.425) paint=mix(paint,roundWall?vec3(.78,.865,.8):vec3(.638,.378,.207),.67*visible);
        } else if(face==42.||face==47.)paint=tiles.rgb;
        else if(face==43.)paint=vec3(.867,.489,.216);
        else if(face==44.)paint=vec3(.274,.83,.872);
        else if(face==45.)paint=vec3(.73,.434,.212);
        else if(face==48.)paint=vec3(.855,.94,.863);
        else if(face==49.)paint=vec3(.978,.402,.285);
        else paint=vec3(.334,.741,.76);
        paint*=vec3(.626,.68,.787)+sun*vec3(.599,.523,.456);
        if(face==44.||face==50.)paint+=vec3(.061,.121,.113);
        if(face==45.)paint+=vec3(.072,.038,.01);
        float lit=fract(dot(floor(world.xy*.19),vec2(.376,.728)));
        paint=mix(paint,face==46.?vec3(.625,.995,.968):vec3(1.,.711,.31),window*(.37+.62*smoothstep(.02,.47,lit)));
    } else if(face>=20.){
        paint=plaster.rgb;
        if(face<28.){
            bool shortSide=mod(face,2.)>0.;
            float u=shortSide ? uv.y : uv.x;
            float bays=max(1.,floor((shortSide?shape.w:shape.z)/4.1+.38));
            bool front,entry;
            float column=facade(uv,shortSide,bays,4.1,front,entry);
            float x=fract(column)-.5,z=fract(panel.z);
            float aa=max(fwidth(u)*bays,fwidth(panel.z));
            float visible=1.-smoothstep(.18,.62,aa);
            float jamb=abs(x);
            if(face<22.){
                // Subpixel half-timbering turns into a dark grid at city scale.
                float post=1.-smoothstep(.03,.03+aa,.5-jamb);
                float rail=1.-smoothstep(.026,.026+aa,min(z,1.-z));
                float frame=max(post,rail)*(1.-smoothstep(.043,.19,aa));
                float brace=abs(jamb-abs(z-.5));
                float diagonal=panel.z>1.? (1.-smoothstep(.023,.023+aa,brace))*(1.-smoothstep(.027,.116,aa)):0.;
                paint=mix(paint,timber,max(.70*frame,.57*diagonal));
            } else if(face<24.){
                paint=mix(plaster.rgb,vec3(.55,.297,.158),.46);
                paint*=1.-.099*smoothstep(.63,.94,fract(panel.z*7.))*(1.-smoothstep(.012,.069,aa));
                if(u<.044||u>.956)paint*=.73;
            } else if(face<26.){
                if(jamb<.266&&abs(z-.54)<.197)paint=mix(paint,vec3(.152,.392,.359),visible);
                if(jamb<.235&&abs(z-.312)<.026)paint*=1.+.19*visible;
            } else {
                if(z>.89)paint*=.91;
            }
            if(panel.z<floors){
                vec3 inset=entry ? timber : casement(paint,column,panel.z,aa,face>=26.);
                paint=mix(paint,inset,visible);
            }
            paint*=.75+.25*smoothstep(0.,.38,panel.z);
            paint*=1.-.18*smoothstep(floors-.24,floors,panel.z);
        } else if(face==28.) {
            paint=tiles.rgb*(.91+.176*smoothstep(0.,.45,min(uv.y,1.-uv.y)));
            float tilesAcross=uv.x*shape.z*2.5;
            paint*=1.+.068*cos(tilesAcross*6.283)*(1.-smoothstep(.24,.49,fwidth(tilesAcross)));
        } else if(face==29.)paint=timber;
        else if(face==31.)paint=mix(paint,vec3(1.,.915,.733),.69);
        else if(face==32.)paint=vec3(.23,.182,.138);
        else if(face==33.)paint=tiles.rgb*.89;
        else if(face==34.)paint=mix(tiles.rgb,vec3(.783,.331,.15),.48);
        else if(face==35.) {
            vec2 st=uv-.5;
            float arc=atan(st.y,st.x)*1.90986;
            float jamb=abs(fract(arc+.5)-.5);
            float level=panel.z/floors;
            paint=mix(plaster.rgb,vec3(.89,.779,.634),.42);
            float pointed=length(vec2(jamb,max(0.,level-.349)*3.9));
            if(level>.155 && pointed<.298)paint=mix(paint,vec3(.172,.215,.244),.86);
            if(level>.165 && pointed<.081)paint+=vec3(.447,.338,.189)*detail;
            if(level>.444)paint=mix(paint,tiles.rgb,.46);
            paint*=.81+.19*smoothstep(.05,.2,level);
        }
        paint*=vec3(.723,.754,.811)+sun*vec3(.568,.51,.413);
    } else if(face>=16.){
        if(face==16.) {
            float screen=step(.785,fract(uv.x*49.))*(1.-smoothstep(.004,.013,fwidth(uv.x)));
            paint=mix(vec3(.227,.145,.103),vec3(.72,.398,.15),screen);
        } else if(face==17.)paint=vec3(.737,.20,.091);
        else if(face==18.)paint=vec3(.097,.35,.311);
        else paint=mix(tiles.rgb,vec3(.94,.603,.264),.48);
        paint*=.76+.51*sun;
    } else if(face>=8. && face<=13.){
        paint=tiles.rgb;
        if(face==8.) {
            vec2 pos=abs(uv-.5);
            float span=max(pos.x,pos.y);
            float across=min(pos.x,pos.y)/max(span,.001);
            float pier=1.-smoothstep(.07,.17,abs(fract(across*1.5+.5)-.5));
            paint=mix(vec3(.142,.181,.194),hall ? timber : plaster.rgb,max(pier,smoothstep(.73,.87,across)));
        }
        if(face==9.)paint=timber*.69;
        if(face==10.)paint=vec3(.99,.702,.253);
        if(face==13.)paint=mix(plaster.rgb,vec3(.649,.559,.43),.25);
        paint*=vec3(.715,.747,.82)+sun*vec3(.598,.506,.388);
    } else if(face==0. || face==1. || face==4. || (face==3. && (type==0. || type==6.))) {
        bool side=face==1. || face==3.;
        float u=side ? uv.y : uv.x;
        bool glazed=!east && plaster.w!=5. && type!=6.;
        float span=glazed ? (floors>=5. ? 4.85 : 4.1) : 3.1;
        float bays=max(1.,floor((side ? shape.w : shape.z)/span+.45));
        float post=abs(fract(u*bays)-.5);
        float y=fract(panel.z);
        float clarity=1.-smoothstep(.14,.58,max(fwidth(panel.z),fwidth(u)*bays));
        if(type==6. && post<.42 && panel.z>.25) discard;
        paint=plaster.rgb;
        if(face==4. && type>=7.) {
            if(uv.y>.92 && abs(uv.x-.5)<.1 && panel.z<.82) paint*=.43;
        } else if(hall) {
            // A high raised stone podium and one gallery of vermilion columns.
            // A hall keeps its own tall bays instead of stacking house windows.
            float level=panel.z/(floors*.66);
            float col=1.-smoothstep(.055,.107+fwidth(post)*.32,.5-post);
            float glazing=smoothstep(.12,.22,level)*(1.-smoothstep(.76,.85,level));
            vec3 screen=mix(vec3(.235,.166,.123),vec3(.435,.253,.123),glazing);
            float grille=step(.70,fract(u*bays*5.))*(1.-smoothstep(.045,.16,fwidth(u)*bays));
            if(level>.38 && level<.75)screen+=vec3(.38,.29,.133)*grille;
            paint=mix(screen,timber*1.16,col);
            if(level<.16)paint=level<.12?vec3(.78,.695,.55):vec3(.98,.846,.637);
            if(level>.803)paint=level>.865?vec3(.215,.382,.35):vec3(.906,.556,.201);
            if(level>.935)paint=vec3(.35,.157,.112);
        } else if(panel.z>0. && panel.z<floors) {
            bool front,entrance;
            float column=facade(uv,side,bays,span,front,entrance);
            post=abs(fract(column)-.5);
            float thickness=max(fwidth(u)*bays,fwidth(panel.z));
            float sharp=1.-smoothstep(.035,.19,thickness);
            float crown=floors;
            bool shop=plaster.w==5. && front && panel.z<1.;
            bool pane=post<(shop?.408:east?.346:.182) && abs(y-.55)<(east?.225:.188);
            if(east && side && !front)pane=pane && y>.51 && post<.132;
            vec3 coat=plaster.rgb;
            if(east && (post>.45 || y>.84))coat=mix(timber,plaster.rgb,.22);
            if(glazed && !entrance){
                if(plaster.w==2.){
                    float rail=1.-smoothstep(.028,.028+thickness,min(y,1.-y));
                    float beam=1.-smoothstep(.022,.022+thickness,.5-post);
                    coat=mix(coat,timber,max(rail,beam)*.57*sharp);
                }
                coat=casement(coat,column,panel.z,thickness,plaster.w==3.);
            } else if(pane || entrance){
                float x=entrance ? abs(u-(side ? doorway.y : doorway.x))*bays : post;
                vec3 inset=entrance ? timber*.69 : vec3(.226,.251,.255);
                float light=smoothstep(.05,.48,.77-y);
                inset+=light*vec3(.174,.115,.066);
                if(!entrance && (x<.022 || abs(y-.518)<.025))inset=mix(inset,vec3(.86,.643,.414),sharp*.77);
                if(east && !entrance && (!side || front)) {
                    inset=mix(vec3(.315,.222,.161),vec3(.91,.772,.517),.48+sharp*.27);
                    if(post<.027 || abs(y-.531)<.023 || abs(post-.18)<.015)inset=timber*.71;
                }
                if(!entrance && y<.39)inset+=sharp*vec3(.28,.196,.137);
                if(entrance && x<.025)inset*=1.-.37*sharp;
                coat=inset;
            }
            if(panel.z<.126 && !entrance)coat=mix(coat,vec3(.45,.414,.36),.82);
            if(shop && y>.725)coat=mix(vec3(.745,.227,.086),vec3(.964,.74,.355),step(.78,fract(u*bays*2.)));
            paint=mix(plaster.rgb,coat,clarity);
            paint*=1.-.19*smoothstep(crown-.39,crown,panel.z);
        }
        paint*=.76+.24*smoothstep(0.,.32,panel.z);
        paint*=vec3(.733,.751,.792)+sun*vec3(.51,.457,.35);
    } else {
        paint=tiles.rgb;
        vec2 edge=min(uv,1.-uv);
        float rim=min(edge.x,edge.y);
        if(face==14. || face==15.) {
            float eave=min(uv.y,1.-uv.y);
            paint*=mix(.89,1.14,smoothstep(-.075,.46,eave));
            if(face==15.)paint=mix(tiles.rgb,vec3(.87,.75,.56),.27);
            if(face==14. && eave<.09)paint*=.86;
        } else if(face==7.) {
            paint=mix(plaster.rgb,tiles.rgb,.21)*.64;
            if(hall) paint=panel.z>floors+.01 ? mix(tiles.rgb,vec3(.76,.60,.34),.36) :
                mix(timber,vec3(.34,.17,.115),step(.28,fract((uv.x+uv.y)*15.))*detail);
        } else if(face==6.) {
            if(hall){
                float crest=length(vec2(max(abs(uv.x-.5)-.22,0.),uv.y-.5));
                paint*=1.+detail*(.25*(1.-smoothstep(.012,.035,crest))-.16*(1.-smoothstep(0.,.056,rim+.076)));
            }
        } else if(type==2.) {
            paint*=1.+detail*(rim<.045 ? .13 : rim<.085 ? -.2 : 0.);
        } else if(face==5.) {
            float r=length(uv-.5);
            if(type==7. && r<.09) paint*=.48;
            if(type==3. && r<.065) paint=vec3(.88,.68,.32);
            paint*=1.-detail*.18*smoothstep(.43,.5,r);
        } else {
            if(type==6.) paint*=mix(.75,1.11,step(.5,fract(uv.x*6.)));
            vec2 metres=edge*shape.zw;
            float crest=type==5. ? metres.y : (.5-edge.y)*shape.w;
            if(type==1. || type==4.) {
                // Follow the actual diagonal from eave to ridge, even on short, wide roofs.
                vec2 hip=vec2(hipRun,.5*shape.w);
                float seam=abs(dot(metres,vec2(hip.y,-hip.x)))/max(.001,length(hip));
                crest=face==3. ? seam : min(crest,seam);
            }
            float aa=max(.04,fwidth(crest));
            float ridge=1.-smoothstep(.085,.16+.46*aa,crest);
            float eave=1.-smoothstep(.065,.28,min(metres.x,metres.y));
            paint=mix(paint,vec3(.92,.823,.616),ridge*detail*(east?.33:.24));
            paint*=1.-detail*.28*eave;
        }
        if(face==6. || face==14. || ((face==2. || face==3.) && type<6. && type!=2.)) {
            bool lateral=face==3. || (face==6. && abs(n.x)>abs(n.y));
            vec2 tile=(lateral ? uv.yx*shape.wz : uv*shape.zw)*vec2(east?3.6:2.7,2.1);
            vec2 visible=1.-smoothstep(vec2(.19),vec2(.55),fwidth(tile));
            float drag=wash(tile*vec2(.48,.109));
            float crack=1.-smoothstep(.01,.12,abs(fract(tile.x+.09*drag)-.5));
            paint*=1.+dot(visible*vec2(.11,.057),cos(tile*6.2831853));
            paint+=detail*vec3(.120,.137,.102)*drag-.16*visible.x*crack;
        }
        paint*=vec3(.692,.727,.815)+sun*vec3(.62,.553,.425);
    }
    // Draw the key line in screen pixels. Local eave coordinates preserve
    // the overhang of curved roofs, including the projecting ends of townhouses.
    // The general print wash maps most warm pigments to vermilion. Preserve
    // mineral greens, old copper and pink nacre on deep settlement surfaces.
    vec3 printColor=printedMasonry(paint,world);
    paint=plaster.w>=6. ? mix(paint,printColor,.29) : printColor;
    bool roof=face==2. || (face==3. && type!=0. && type!=6.) || face==14.;
    bool wall=face==0. || face==1. || (face>=20. && face<=27.);
    vec2 margin=min(uv,1.-uv);
    if(face==14.) margin.y+=.075;
    margin/=max(px,vec2(.0001));
    float vertical=panel.z/max(fwidth(panel.z),.001);
    float dry=wash((world.xy+world.z*.42)*1.32);
    if(wall || roof) {
        float rim=roof ? min(margin.x,margin.y) : min(mod(face,2.)==0. ? margin.x : margin.y,vertical);
        float nib=1.-smoothstep(.21,1.55+.84*dry,abs(rim));
        if(wall) {
            float plasterLight=smoothstep(.35,.87,dot(paint,vec3(.30,.55,.15)));
            vec3 wallTint=mix(vec3(.298,.434,.456),vec3(.999,.893,.640),smoothstep(.01,.43,sun));
            paint=mix(paint,wallTint,plasterLight*(.225+.085*dry));
        } else {
            float crest=abs(uv.y-.5)/max(.0001,px.y);
            float ridge=(1.-smoothstep(.17,1.12,crest))*detail;
            if(face==14. || type==0.) paint=mix(paint,vec3(.901,.811,.590),ridge*.52);
        }
        paint=mix(paint,vec3(.079,.122,.116),nib*detail*(.78+.23*dry));
    }
    color=vec4(paint,1.);
}`;

    draw(frame: CitySceneFrame, shadow = false): void {
        const { gl, bounds } = frame;
        frame.bind(this.program);

        gl.enable(gl.CULL_FACE);
        gl.frontFace(gl.CW);
        gl.cullFace(gl.BACK);

        gl.uniform1i(this.shadow, Number(shadow));
        for (const batch of this.batches) {
            if (
                batch.right < bounds.left ||
                batch.left > bounds.right ||
                batch.top > bounds.bottom ||
                batch.bottom < bounds.top
            )
                continue;
            gl.bindVertexArray(batch.vao);
            gl.drawElementsInstanced(gl.TRIANGLES, batch.elements, gl.UNSIGNED_SHORT, 0, batch.count);
        }

        gl.bindVertexArray(null);
        gl.disable(gl.CULL_FACE);
        gl.frontFace(gl.CCW);
    }

    dispose(): void {
        for (const batch of this.batches) this.gl.deleteVertexArray(batch.vao);
        for (const buffer of this.buffers) this.gl.deleteBuffer(buffer);
        this.gl.deleteProgram(this.program);
    }
}
