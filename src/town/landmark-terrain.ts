// The site is cut into the town survey before the water, cover, shaded
// relief and 3D height textures are sampled. No detached pedestal is needed.
interface WonderSurvey {
    nf: number;
    cf: number;
    dem: Float32Array;
    depth: Float32Array;
    kind: Uint8Array;
    wd: Float32Array;
}
interface WonderOutcrop {
    type:
        | 'spire'
        | 'splinter'
        | 'chimney'
        | 'amber'
        | 'sapling'
        | 'serac'
        | 'floe'
        | 'mangrove'
        | 'blooms'
        | 'sedge'
        | 'scrub'
        | 'isletGrove'
        | 'snow'
        | 'talus'
        | 'shale'
        | 'tumbled'
        | 'sporeBed'
        | 'karst'
        | 'karstArch'
        | 'karstRim'
        | 'halite'
        | 'flowstone'
        | 'calciteRose'
        | 'pendant'
        | 'fumarole'
        | 'rootArch'
        | 'ammonite'
        | 'gorgonian'
        | 'reefMat'
        | 'pumice'
        | 'hatchling'
        | 'nautilus'
        | 'shoal'
        | 'nightShoal'
        | 'smoker'
        | 'sulphide'
        | 'reefTower'
        | 'flakes'
        | 'lipFall'
        | 'brineFall'
        | 'brineCrust'
        | 'froth';
    x: number;
    y: number;
    size: number;
    angle: number;
    key: number;
}
interface WonderTopography {
    unit: number;
    heading: number;
    form: number;
    features: WonderOutcrop[];
}
interface WonderStrata {
    id: string;
    weight: Float32Array;
    tint: Float32Array;
    site: WonderTopography;
}
const LandmarkTerrain = (() => {
    const { min, max, sin, cos, PI, hypot, abs, exp, pow } = Math;
    // 世界地图和近景共用的模型坐标到实地米数的换算。
    const metresPerUnit = (siteHalf: number) => siteHalf * 0.055;
    // 母树个体的外缘由最长的一级枝与叶簇共同决定。根系覆盖区另由世界地形生成。
    const branchReach = (spire: boolean, tier: number, spread: number) =>
        (1250 + 255 * spread - tier * 148) * (spire ? 0.86 : 1);
    const leafRadius = (spread: number) => 313 + spread * 111;
    const crownRadius = (spire: boolean) => branchReach(spire, 0, 1) * 1.08 + leafRadius(1);
    const step = (a: number, b: number, v: number) => {
        const t = min(1, max(0, (v - a) / (b - a)));
        return t * t * (3 - 2 * t);
    };
    const bell = (t: number) => exp(-t * t);
    type Etching = (index: number, u: number, v: number, grain: number, edge: number) => void;
    interface Setting {
        id: string;
        form: number;
        half: number;
        siteHalf: number;
        heading: number;
        seaHeading: number;
    }
    // Keep the local tilt and watersheds, removing small pre-existing ripples before
    // laying down windblown sand, alluvium or a scoured basin. No averaging across shores.
    function bed(grid: WonderSurvey, span: number) {
        const { nf: n, dem, kind } = grid;
        const radius = Math.max(1, Math.round(span / grid.cf));
        const out = dem.slice(),
            temp = new Float32Array(out.length);
        function sweep(src: Float32Array, dst: Float32Array, stride: number) {
            for (let j = 0; j < n; j++) {
                const start = stride === 1 ? j * n : j;
                let first = 0;
                while (first < n) {
                    let last = first + 1;
                    const layer = kind[start + first * stride];
                    while (last < n && kind[start + last * stride] === layer) last++;
                    let a = first,
                        b = first,
                        total = 0;
                    for (let i = first; i < last; i++) {
                        while (b < last && b <= i + radius) total += src[start + stride * b++];
                        while (a < i - radius) total -= src[start + stride * a++];
                        dst[start + stride * i] = total / (b - a);
                    }
                    first = last;
                }
            }
        }
        for (let pass = 0; pass < 2; pass++) {
            sweep(out, temp, 1);
            sweep(temp, out, n);
        }
        return out;
    }
    // Follow the local fall line, accumulating catchments without sorting the
    // height field. Cut the greatest relief on steep, converging slopes.
    function incise(grid: WonderSurvey, strata: WonderStrata) {
        const { nf: n, cf: cell, dem, kind } = grid;
        const {
            weight,
            tint,
            site: { unit }
        } = strata;
        if (cell > unit * 0.251) return;
        const links = new Int32Array(dem.length),
            feeding = new Uint8Array(dem.length);
        const area = new Float32Array(dem.length),
            order = new Int32Array(dem.length);
        const adjacent = [1, -1, n, -n, 1 + n, -1 + n, 1 - n, -1 - n];
        const cellArea = (cell / unit) ** 2;
        let count = 0;
        for (let j = 1; j < n - 1; j++)
            for (let i = 1; i < n - 1; i++) {
                const k = j * n + i;
                if (kind[k] || weight[k] < 0.02) continue;
                let next = k,
                    slope = 0;
                for (let s = 0; s < 8; s++) {
                    const near = k + adjacent[s];
                    const descent = (dem[k] - dem[near]) * (s < 4 ? 1 : Math.SQRT1_2);
                    if (descent > slope) {
                        next = near;
                        slope = descent;
                    }
                }
                if (next === k || kind[next]) continue;
                links[k] = next;
                feeding[next]++;
                area[k] = cellArea;
            }
        for (let k = n; k < dem.length - n; k++) if (links[k] && !feeding[k]) order[count++] = k;
        for (let i = 0; i < count; i++) {
            const k = order[i],
                dest = links[k];
            area[dest] += area[k];
            if (!--feeding[dest] && links[dest]) order[count++] = dest;
        }
        // A channel needs contributing land. Spread part of its cut to the banks
        // so the eight possible routing directions don't imprint hairline ridges.
        for (let i = 0; i < count; i++) {
            const k = order[i];
            area[k] = min(0.258, 0.305 * Math.sqrt(max(0, area[k] - cellArea)));
        }
        // Downstream first. Stop above the receiving cell and the water table.
        for (let i = count - 1; i >= 0; i--) {
            const k = order[i],
                down = links[k],
                drop = dem[k] - dem[down],
                run = abs(k - down) === 1 || abs(k - down) === n ? cell : cell * Math.SQRT2;
            let bank = 0;
            for (let j = 0; j < 4; j++) {
                const neighbor = k + adjacent[j];
                if (links[neighbor]) bank += area[neighbor];
            }
            const impact = weight[k] * step(0.082, 0.91, drop / run) * (0.6 * area[k] + 0.1 * bank);
            const z = min(0.673 * drop, unit * impact);
            dem[k] -= z;
            tint[k] = max(0, tint[k] - (0.87 * z) / unit);
        }
    }

    function sculpt(grid: WonderSurvey, setting: Setting): WonderStrata {
        const { id, half, form } = setting;
        const { nf: n, cf: cell, dem, depth, wd, kind } = grid;
        const terrainNoise = NoiseCore.simplex2(form);
        const noise = (x: number, y: number) => terrainNoise(x * 0.436, y * 0.436);
        const { lobes, meander, phase } = LandmarkPlan.field(id, form);
        const { sample, jitter, facet } = LandmarkPlan.variation(form);
        const coastal = ['nat-icefjord', 'nat-arches', 'nat-mangrove', 'magic-tidemeadow'].includes(id);
        // A site has a regional apron beyond its own footprint. A standalone
        // relief stamp instead needs its outer edge to taper into the atlas.
        const openSurvey = (coastal || id === 'nat-smokers') && half > setting.siteHalf;
        const heading = (coastal ? setting.seaHeading : setting.heading) - PI / 2;
        const unit = metresPerUnit(setting.siteHalf),
            c = cos(heading),
            s = sin(heading);
        const features: WonderOutcrop[] = [];
        const weight = new Float32Array(dem.length),
            tint = new Float32Array(dem.length);
        const site = { unit, heading, features, form };
        const layer = { id, weight, tint, site };
        const local = (i: number, j: number) => {
            const x = (i * cell - half) / unit,
                y = (j * cell - half) / unit;
            return [c * x + s * y, c * y - s * x];
        };
        const index = (x: number, y: number) => {
            const ix = Math.max(0, Math.min(n - 1, Math.round((half + x) / cell)));
            const iy = Math.max(0, Math.min(n - 1, Math.round((half + y) / cell)));
            return iy * n + ix;
        };
        const center = index(0, 0);
        // A vent grows on the seafloor, even when its survey opens from
        // the surface map. The other shorelines use the local water level.
        const datum = dem[center] + (id === 'nat-smokers' ? 0 : max(0, depth[center]));
        const land = (k: number, z: number) => {
            dem[k] = z;
            depth[k] = -max(0.4, abs(z - datum) * 0.02);
            kind[k] = 0;
        };
        const shore = (k: number, z: number, level: number, water: number) => {
            dem[k] = z;
            depth[k] = level - z;
            kind[k] = depth[k] > 0 ? water : 0;
        };
        const paint = (k: number, w: number, t: number) => {
            weight[k] = max(0, min(1, w));
            tint[k] = max(0, min(1, t));
        };
        const survey = (fn: Etching) => {
            for (let j = 0; j < n; j++)
                for (let i = 0; i < n; i++) {
                    const [u, v] = local(i, j);
                    // Coastal inlets continue out into the regional sea. In an
                    // underwater view no ocean surface cuts across the seabed.
                    const edge = openSurvey
                        ? 1
                        : 1 - step(0.7, 1, Math.max(abs(i * cell - half), abs(j * cell - half)) / half);
                    if (!edge) continue;
                    const grain =
                        0.57 * noise(0.5 * u, 0.49 * v) +
                        0.28 * noise(1.45 * u + 7, 1.7 * v) +
                        0.15 * noise(4.8 * u + 22, 4 * v - 6);
                    fn(j * n + i, u, v, grain, edge);
                }
        };
        const feature = (
            type: WonderOutcrop['type'],
            u: number,
            v: number,
            scale: number,
            key: number,
            angle = 0,
            medium: 'land' | 'water' | 'either' = 'land'
        ) => {
            const x = (c * u - s * v) * unit,
                y = (s * u + c * v) * unit;
            if (max(abs(x), abs(y)) > half - cell * 2) return;
            const k = index(x, y);
            if ((medium === 'land' && kind[k]) || (medium === 'water' && !kind[k])) return;
            if (type === 'floe') {
                const radius = scale * unit * 1.28;
                if (max(abs(x), abs(y)) + radius > half - cell) return;
                for (let j = 0; j < 12; j++) {
                    const a = (j * PI) / 6;
                    if (!kind[index(x + radius * cos(a), y + radius * sin(a))]) return;
                }
            }
            // Shell impressions follow gently tilted beds, not near-vertical breaks.
            if (type === 'ammonite' && hypot(dem[k + 1] - dem[k - 1], dem[k + n] - dem[k - n]) > 3.44 * cell) return;
            if ((type === 'tumbled' || type === 'shale' || type === 'talus') && medium === 'land') {
                const slope = hypot(dem[k + 1] - dem[k - 1], dem[k + n] - dem[k - n]);
                if (wd[k] < scale * unit * 0.6 || slope > 1.36 * cell) return;
            }
            features.push({ type, x, y, size: scale * unit, key, angle: heading + angle });
        };
        const ridge = lobes.map((o) => ({ ...o, c: cos(o.angle), s: sin(o.angle) }));
        function nearest(u: number, v: number, power = 2) {
            let distance = Infinity,
                index = 0;
            for (let j = 0; j < ridge.length; j++) {
                const q = ridge[j],
                    dx = u - q.x,
                    dy = v - q.y;
                const a = abs((q.c * dx + q.s * dy) / q.rx),
                    b = abs((q.c * dy - q.s * dx) / q.ry);
                const r = power === 2 ? a * a + b * b : a * a * a * a + b * b * b * b;
                if (r < distance) {
                    distance = r;
                    index = j;
                }
            }
            return { r: pow(distance, 1 / power), q: ridge[index] };
        }

        if (Object.hasOwn(LandmarkSections, id)) {
            const shape: LandmarkSection['shape'] = (k, edge, h, tone, intensity, level) => {
                const z = dem[k] + edge * (datum + unit * h - dem[k]);
                if (level === undefined) land(k, z);
                else shore(k, z, datum + unit * level, 2);
                paint(k, intensity * edge, tone);
            };
            LandmarkSections[id]({ id, form, survey, noise, feature, shape });
        } else if (id === 'nat-travertine') {
            const first = lobes[0],
                n = lobes.length,
                grade = first.height / (9 - first.y);
            const course = (v: number) => meander(v) + 0.58 * sin(phase + 1.08 * v) + 0.23 * cos(1.83 * v - phase);
            const spill = max(0.19, (1.37 * cell) / unit);
            // Each spring feeds a central bowl, then narrower side cups
            // with their own depth, colour and position on the same shelf.
            const cups = lobes.map((q, i) => {
                const radius = max(0.79, q.rx * (0.31 + 0.4 * sample(94 + i)));
                const row = [{ x: q.x, rx: radius, y: q.y, ry: q.ry * 0.994, tone: 0.21 * jitter(217 + i) }];
                for (const side of [-1, 1]) {
                    let bank = radius;
                    for (let j = 0; j < 3 && q.rx - bank > 0.61; j++) {
                        const key = 1871 + 51 * i + 9 * (side + 1) + 5 * j;
                        const rx = min((q.rx - bank) * 0.562, 0.62 + 0.68 * sample(key));
                        const ry = q.ry * (0.574 + 0.39 * sample(key + 1));
                        const x = q.x + side * (bank + rx + 0.13 * jitter(key + 2));
                        const y = q.y + (q.ry - ry) * jitter(key + 3);
                        row.push({ x, y, rx, ry, tone: 0.29 * jitter(key + 4) });
                        bank += 2 * rx;
                    }
                }
                return row;
            });
            survey((k, u, v, grain, edge) => {
                if (abs(v) > 18 || abs(u) > 18) return;
                const bend = step(8.81, 9.65, v) * (0.46 * sin(2.12 * v + phase) + 0.19 * grain);
                const stream = abs(u - course(v) - bend);
                const bank = stream + 0.84 * grain;
                const apron = step(8.76, 10.62, v) * step(3.8, 0.81, stream);
                const tail = abs(v) + min(3, 0.23 * bank) + 0.88 * noise(0.57 * u, 0.23 * v) - 2.46 * apron;
                const w = edge * (1 - step(7.65, 14.5, bank)) * (1 - step(10.92, 16.98, tail));
                if (!w) return;
                // Scallops bow downstream round the thread of water. At its
                // centre the sills keep the exact order of the surveyed falls.
                const wave = 0.38 * sin(phase + 1.41 * u + 0.29 * v) + 0.19 * sin(3.28 * u - 0.41 * v);
                const arc = v + step(0.12, 2.09, stream) * (min(1.53, 0.067 * stream * stream) + wave + 0.53 * grain);
                let j = min(n - 1, max(0, Math.floor(((arc + 9) * n) / 18)));
                if (j && arc < lobes[j].y - lobes[j].ry) j--;
                else if (j + 1 < n && arc > lobes[j].y + lobes[j].ry) j++;
                const q = lobes[j],
                    t = arc - q.y;
                const rim = q.ry - abs(t);
                let bowl = -Infinity,
                    tone = 0;
                for (const cup of cups[j]) {
                    const dx = (u - cup.x + 0.29 * grain) / cup.rx,
                        dy = (arc - cup.y) / cup.ry;
                    const d = 0.57 * min(cup.rx, cup.ry) * (1.053 - dx * dx - dy * dy);
                    if (d > bowl) {
                        bowl = d;
                        tone = cup.tone;
                    }
                }
                // The last sill spills down a narrowing runnel. A shallow pool
                // at its foot soaks into the gravel beyond the calcite apron.
                const run = step(8.84, 11.56, v);
                const width = spill * (1.22 + 0.31 * sin(1.67 * v + phase) - 0.16 * run);
                const soak = 0.49 - hypot(0.9 * stream, 0.68 * (v - 11.61)) + 0.28 * grain;
                const channel = max(min(width - stream, 8.78 + v, 11.76 - v), soak);
                const cut = max(min(rim - 0.092, bowl - 0.032 + 0.094 * grain), channel);
                const adj = lobes[j + (t > 0 ? 1 : -1)];
                const level =
                    q.height +
                    (adj ? (adj.height - q.height) * 0.5 * step(0.122, 0, rim) : 0) -
                    (lobes[n - 1].height + 0.17) * run;
                let margin = Infinity;
                for (let r = max(0, j - 2); r <= min(n - 1, j + 2); r++) {
                    const o = lobes[r],
                        y = max(0, abs(arc - o.y) - o.ry),
                        x = max(0, abs(u - o.x) - o.rx);
                    margin = min(margin, x * x + y * y);
                }
                const chalk = 1 - step(0, 2.2, margin - 0.38 * grain);
                const falls = 0.067 * bell((cut + 0.102) * 8.2) + 0.023 * grain - 0.119 * step(-0.06, 0.42, cut);
                const knoll = bell((bank - 6.22) / 2.62) * (0.47 + 0.82 * noise(0.41 * u, 0.34 * v));
                const hillside = grade * (9 - min(10, max(-9, v))) + knoll + 0.42 * grain;
                const terrace = hillside + (level + falls - hillside) * step(0.06, 0.98, chalk);
                const gravel = level + 0.047 + 0.094 * stream + 0.084 * grain;
                const h = terrace + (gravel - terrace) * apron * step(14.67, 12.24, v);
                const z = dem[k] + (datum + h * unit - dem[k]) * w;
                if (cut > 0 && w > 0.99) {
                    shore(k, datum + (level - max(0.016, -falls)) * unit, datum + level * unit, channel > 0 ? 3 : 2);
                    const glow = 0.37 + 0.13 * sin(phase + 1.53 * j) + tone + 0.24 * grain + 0.39 * step(0.48, 0, cut);
                    paint(k, 1, glow - 0.27 * run);
                } else if (!kind[k]) {
                    land(k, z);
                    const oxide = step(0.08, 1.09, -cut);
                    const stain = 0.71 + 0.24 * grain + 0.25 * bell(7.3 * cut) - 0.29 * (1 - chalk) - 0.16 * oxide;
                    const gravelStain = apron * step(13.46, 10.17, v) * step(1.82, 0.28, stream);
                    paint(k, w * max(chalk, 0.75 * gravelStain) * (1 - 0.32 * oxide), stain);
                }
            });
            // A narrow lip can fall between two survey samples. Raise only
            // the dry neighbours to the higher pool, leaving each spill open.
            for (let k = grid.nf; k < dem.length - grid.nf; k++) {
                if (!kind[k] || weight[k] !== 1) continue;
                const lip = dem[k] + depth[k] + 0.012 * unit;
                for (const i of [k - 1, k + 1, k - grid.nf, k + grid.nf]) {
                    if (!kind[i] && dem[i] < lip) land(i, lip);
                }
            }
            for (let i = 0; i < 187; i++) {
                const v = jitter(i + 440) * 11;
                const u = course(v) + (i % 2 ? 1 : -1) * (4.44 + 3.8 * sample(980 + i));
                if (noise(u, v) > -0.16)
                    feature(i % 3 ? 'scrub' : 'tumbled', u, v, 0.13 + 0.27 * sample(i + 1312), i, phase + i);
            }
            for (let i = 1; i < n; i++) {
                const v = lobes[i].y - lobes[i].ry;
                for (let j = 0; j < 3; j++) {
                    const y = v + 0.09 * j;
                    feature('froth', course(y), y, spill * 1.1, i * 3 + j, 0.24 * jitter(i), 'water');
                }
            }
        } else if (id === 'nat-sinkholes') {
            const level = -1.08,
                water = datum + unit * level;
            const roofs = lobes.slice(1).map((q, i) => {
                const y = (lobes[i].y + lobes[i].ry + q.y - q.ry) / 2;
                const turn = Math.atan(meander(y - 0.5) - meander(y + 0.5));
                return { y, turn, width: 1.87 + 0.68 * sample(304 + i) };
            });
            survey((k, u, v, grain, edge) => {
                if (abs(v) > 17 || abs(u) > 16) return;
                const x = u - meander(v);
                const bank = abs(x) + 0.86 * grain;
                const w = edge * (1 - step(6.37, 13, bank)) * (1 - step(11.8, 17, abs(v)));
                if (!w) return;
                const { r, q } = nearest(u + 0.53 * grain, v + 0.53 * noise(u * 0.47, v * 0.42 + 14));
                const seam = 0.137 * grain + 0.04 * sin(2.37 * u + v + phase);
                const flow =
                    ((x + 0.24 * grain) / (1.16 + 0.22 * sin(v + phase))) ** 2 +
                    (max(0, abs(v - 0.31) - 9.14) / 1.56) ** 2;
                let lip = min(r + seam, flow + 0.42 * seam),
                    roof = 0;
                // The river runs under real rock spans. Narrow the cut into
                // abutments at the surviving roof, keeping the stream intact.
                for (const span of roofs) {
                    const d = abs(v - span.y);
                    if (d > 1.86) continue;
                    roof = max(roof, step(1.86, 0.21, d));
                    lip = max(lip, (bank - 0.67 * grain) / (0.574 * span.width + 1.26 * d * d));
                }
                // Continue the low shelf beyond the waterline. The first
                // triangles on the bank must clear the pool before the cliff rises.
                const ledge =
                    0.19 * step(0.857, 0.969, lip) + 0.71 * step(0.934, 1.138, lip) + 0.1 * step(0.85, 1.26, lip);
                const bluff = bell((bank - 4.3) * 0.33) * (0.59 + 0.91 * noise(0.48 * u, 0.37 * v));
                const flank = bluff + 0.49 * grain - 0.028 * v + 0.86 * roof * bell(bank / 2.92);
                const crown = max(level + 0.35, 0.39 * q.height * step(1.62, 1.04, lip) + flank);
                const floor =
                    level + 0.086 * (step(0.593, 0.784, lip) - 0.5) - (0.27 - 0.15 * grain) * step(0.58, 0.06, lip);
                const h = floor + (crown - floor) * ledge;
                const z = dem[k] + w * (datum + unit * h - dem[k]);
                if (lip < 0.88 && w > 0.99) shore(k, z, water, 3);
                else if (!kind[k]) land(k, z);
                if (kind[k]) {
                    paint(
                        k,
                        w,
                        0.39 + 0.42 * step(0.11, 0.66, lip) - 0.5 * roof + 0.38 * grain + 0.14 * sin(v + phase)
                    );
                } else {
                    const strata = 0.11 * sin(19 * h + 1.21 * grain) + 0.088 * sin(7.6 * h - 0.41 * u);
                    const gravel = (0.23 + 0.12 * grain) * step(0.66, 0.81, lip) * (1 - ledge);
                    const tint = 0.13 + 0.62 * ledge + 0.21 * grain + strata + gravel;
                    paint(k, w * (1 - step(1.06, 1.68, lip)), tint);
                }
            });
            roofs.forEach(({ y, turn, width }, i) => feature('karstArch', meander(y), y, width, i, turn, 'water'));
            // Seat broken overhangs on the actual exposed rock, avoiding
            // neighboring collapse voids and the surviving roof spans.
            lobes.forEach((q, j) => {
                for (let i = 0; i < 15; i++) {
                    const key = i + j * 17;
                    const a = phase + i * 2.4 + 0.21 * jitter(109 + key);
                    const u = q.x + cos(a) * q.rx,
                        v = q.y + sin(a) * q.ry;
                    if (abs(u - meander(v)) < 1.32 || roofs.some((span) => abs(span.y - v) < 0.87)) continue;
                    const k = index((c * u - s * v) * unit, (s * u + c * v) * unit);
                    if (weight[k] > 0.78 && dem[k] > water + 0.54 * unit && sample(364 + key) > 0.27)
                        feature('karstRim', u, v, 0.34 + 0.47 * sample(172 + key), key, a + PI / 2);
                }
            });
            for (let i = 0; i < 247; i++) {
                const v = 11.72 * jitter(i + 812),
                    u = meander(v) + 6.71 * jitter(i + 1297);
                if (noise(u, v) < -0.28 || abs(u - meander(v)) < 1.6) continue;
                const k = index((c * u - s * v) * unit, (s * u + c * v) * unit);
                if (dem[k] < water + 0.24 * unit) continue;
                if (hypot(dem[k + 1] - dem[k - 1], dem[k + n] - dem[k - n]) > 2.54 * cell) continue;
                feature('scrub', u, v, 0.16 + 0.52 * sample(2621 + i), i, phase + i);
            }
        } else if (id === 'nat-dunes') {
            const under = bed(grid, unit * 1.86);
            // Smooth stoss, a narrow sunlit brink and a steep avalanching lee.
            // Work in the same wind frame for superimposed waves and grains.
            survey((k, u, v, grain, edge) => {
                if (kind[k]) return;
                const amount = edge * step(0, unit * 2.65, wd[k]);
                if (!amount) return;
                const bend = 0.43 * noise(u * 0.15, v * 0.14) + 0.12 * noise(u * 0.38 + 8, v * 0.3);
                let high = 0,
                    lee = 0,
                    edgeLight = 0;
                for (const q of ridge) {
                    if (abs(v - q.y) > q.ry * 1.94) continue;
                    const dx = u - q.x,
                        dy = v - q.y;
                    const a = (dx * q.c + dy * q.s) / q.rx;
                    const hook = 2.67 * a + phase + q.y * 0.32;
                    const curve =
                        -0.241 * cos(hook) - 0.064 * cos(2.03 * hook - 0.46) + 0.052 * sin(u * 1.03 + q.y * 0.53);
                    const t = (q.c * dy - q.s * dx + bend) / q.ry - curve;
                    if (t < -0.858 || t > 0.432) continue;
                    const span = t < 0 ? 0.858 : 0.432;
                    const shoulder = abs(t) / span;
                    const slip = t > 0;
                    const wave = (1 - shoulder) * (1 - shoulder * (slip ? 0.39 : -0.22));
                    const shoulderHeight =
                        q.height * (0.816 + 0.208 * cos(hook + 0.66) + 0.072 * sin(4.01 * a - q.y * 0.51));
                    const h = shoulderHeight * wave;
                    if (h <= high) continue;
                    high = h;
                    lee = step(-0.012, 0.021, t) * (1 - step(0.05, 0.412, t)) * (0.98 - 0.29 * sin(hook + 0.4));
                    edgeLight = bell(t * 42);
                }
                const run =
                    v + 0.38 * sin(u * 1.253 + phase + v * 0.215) + bend * 1.68 + 0.1 * noise(u * 0.85, v * 0.29);
                const ripple = 0.5 + 0.5 * cos(3.23 * run + 0.57 * sin(2.94 * run + 0.31 * u));
                const small =
                    ripple * ripple * (1 - step(0.41, 2.16, high)) * (0.18 + 0.091 * noise(u * 0.51, v * 0.34));
                const z = under[k] + unit * (0.06 + high + small + 0.026 * grain);
                dem[k] += (z - dem[k]) * amount;
                paint(
                    k,
                    amount,
                    0.405 +
                        0.155 * high +
                        0.155 * edgeLight -
                        0.39 * lee +
                        0.11 * small +
                        0.061 * grain +
                        0.06 * sin(run * 1.24)
                );
            });
        } else if (id === 'magic-amber') {
            const base = bed(grid, unit * 1.19);
            const clearing = 0.502 + 1.36 * sample(113);
            const path = (v: number) => meander(v) + 0.106 * v + 0.23 * cos(0.664 * v);
            const canopy = (u: number, v: number) => {
                const grove = noise(0.254 * u, 0.263 * v) + 0.4 * noise(0.509 * u, 0.52 * v);
                const edge = hypot(0.052 * u, 0.057 * v) - 0.24 * grove;
                const d = abs(u - path(v) + 0.474 * grove);
                return (
                    step(clearing * 0.44, clearing + 1.05, d) *
                    (1 - step(0.54, 1.28, edge)) *
                    step(-0.575, 0.261, grove)
                );
            };
            survey((k, u, v, g, e) => {
                if (kind[k]) return;
                const w = e * step(0, unit * 1.3, wd[k]);
                const d = u - path(v);
                const stream = bell(d / (0.65 + 0.117 * sin(v * 0.79)));
                const hills = noise(0.172 * u, 0.17 * v);
                const z =
                    base[k] +
                    unit *
                        (hills * 0.71 -
                            0.515 * bell(d * 0.41) -
                            0.117 * stream +
                            0.069 * g +
                            0.081 * sin(0.76 * u + phase));
                dem[k] += (z - dem[k]) * w;
                const shade = canopy(u, v);
                const leafFall = 0.134 * noise(0.362 * u, 0.635 * v) + 0.089 * hills + 0.102 * g;
                paint(
                    k,
                    w * (1 - step(8.3, 25, hypot(u, v) + 4.2 * hills + 2.1 * g - 2.6 * shade)),
                    0.24 + 0.152 * shade + 0.154 * bell(d * 0.431) - 0.314 * stream + leafFall
                );
            });
            // Old trees crowd out saplings. A gap follows the valley floor
            // all the way through the wood instead of cutting it into plots.
            const trees: { u: number; v: number; r: number }[] = [];
            for (let i = 0; i < 3950; i++) {
                const u = jitter(161 + i) * 18.71,
                    v = jitter(4650 + i) * 17.92;
                const shade = canopy(u, v);
                if (shade < 0.027 || sample(7000 + i) > 0.22 + 0.737 * shade) continue;
                const r =
                    (i < 274 ? 2.06 : i < 1328 ? 1.289 : 0.669) * (0.62 + 0.413 * sample(i + 11539) + 0.388 * shade);
                if (trees.some((t) => (t.u - u) ** 2 + (t.v - v) ** 2 < (0.343 * (t.r + r)) ** 2)) continue;
                trees.push({ u, v, r });
                feature(r > 1.49 ? 'amber' : 'sapling', u, v, r, i, phase + 6.28 * sample(i + 9573));
            }
        } else if (id === 'nat-pinnacles' || id === 'magic-candles') {
            const rock = id === 'nat-pinnacles';
            const base = bed(grid, unit * 1.37);
            survey((k, u, v, grain, edge) => {
                if (kind[k]) return;
                const broad = noise(u * 0.157, v * 0.192),
                    joint = noise(0.73 * u, 0.28 * v);
                const reach = hypot(u * 0.86, v);
                const { r } = nearest(u + 0.284 * joint + 0.16 * grain, v + 0.33 * broad, 4);
                const d = r + 0.135 * grain + 0.074 * joint;
                const spine = 1 - step(0.244, 1.155, d);
                const skirt = 1 - step(0.516, 2.166, d);
                const bedrock = edge * step(0, unit * 1.67, wd[k]) * (1 - step(9, 18, reach - 0.763 * broad));
                const t = rock ? 0.093 * skirt + 0.268 * spine : 0.086 * skirt + 0.107 * spine;
                // A continuous shoulder shared across joints. Multiplying by
                // the nearest summit height cuts a wall into every saddle.
                const ground = t * (5.51 + 1.348 * broad + 0.617 * joint) + 0.141 * grain + 0.367 * broad;
                const apron = 1 - step(0.89, 1.94, d);
                const bench = rock ? 0.47 + 0.094 * broad - 0.103 * skirt : 0.363 + 0.121 * grain + 0.158 * skirt;
                const tone = bench + 0.262 * spine + 0.098 * grain + 0.059 * joint;
                const z = base[k] + unit * ground;
                dem[k] += (z - dem[k]) * bedrock;
                paint(k, bedrock * (0.408 + 0.592 * apron), tone);
            });
            lobes.forEach((q, i) => {
                const tier = rock ? 'spire' : 'chimney';
                const strength = rock ? 0.837 : 0.806;
                feature(tier, q.x, q.y, strength * q.height, i, q.angle);
                const n = rock ? 7 : 4;
                for (let j = 0; j < n; j++) {
                    const key = i * 17 + j + 163;
                    const a = j * 2.399 + phase + 0.359 * jitter(key);
                    const r = 0.631 + (rock ? 1.87 : 1.41) * sample(key + 711);
                    const x = q.x + cos(a) * q.rx * r,
                        y = q.y + sin(a) * q.ry * r;
                    const z = q.height * (0.145 + 0.345 * sample(key + 87)) * (1.236 - 0.274 * r);
                    feature(rock ? 'splinter' : tier, x, y, z, key, q.angle + 0.293 * jitter(79 + key));
                    if (rock && sample(391 + key) < 0.696)
                        feature(
                            'scrub',
                            x + 0.36 * cos(a),
                            y + 0.285 * sin(a),
                            0.29 + 0.562 * sample(71 + key),
                            key + 322,
                            a
                        );
                    const pebble = 0.184 + 0.65 * sample(79 + key);
                    const foot = (rock ? 0.21 : 0.27) * z + 0.43 * pebble;
                    feature('talus', x + foot * cos(a), y + foot * sin(a), pebble, key + 461, a);
                }
            });
            if (rock)
                for (let j = 0; j < 1246; j++) {
                    const u = jitter(j + 813) * 15.41,
                        v = jitter(j + 2976) * 13.767;
                    const rain = noise(0.312 * u, 0.231 * v) + 0.389 * noise(1.29 * u, 1.03 * v);
                    if (rain < 0.113 || nearest(u, v).r < 0.82) continue;
                    feature('scrub', u, v, 0.163 + 0.603 * sample(j + 159), 1931 + j, phase + j * 0.131);
                }
            // A neighbouring pinnacle may cover the foot of a smaller one.
            // Keep loose stones and low shrubs in the gaps between their bases.
            const pillars = features.filter((f) => f.type === 'spire' || f.type === 'splinter' || f.type === 'chimney');
            for (let i = features.length - 1; i >= 0; i--) {
                const f = features[i];
                if (f.type !== 'talus' && f.type !== 'scrub') continue;
                const k = index(f.x, f.y);
                const steep = hypot(dem[k + 1] - dem[k - 1], dem[k + n] - dem[k - n]) > 1.8 * cell;
                const covered = pillars.some(
                    (p) => (p.x - f.x) ** 2 + (p.y - f.y) ** 2 < ((rock ? 0.17 : 0.22) * p.size + 0.24 * f.size) ** 2
                );
                if (steep || covered) features.splice(i, 1);
            }
        } else if (coastal) {
            // The ice front, its broken lip and the drifting floes follow the same trough.
            const axis = (v: number) => 0.68 * meander(0.76 * v);
            const breadth = (v: number) => 4.64 + 0.116 * max(-3, v) + 0.48 * cos(0.37 * v + phase);
            const front = (u: number) =>
                -3.87 + 0.58 * cos(0.81 * u + phase) + 0.23 * sin(2.39 * u + phase) + 0.11 * sin(4.61 * u);
            const creekHead = -11.8 - 2.9 * sample(693);
            const swell = (u: number, v: number) => sin(1.47 * v + 0.37 * u + 0.72 * meander(u) + phase);
            survey((k, u, v, grain, edge) => {
                let z = 0;
                if (id === 'nat-arches') {
                    const { r, q } = nearest(u + 0.14 * grain, v + 0.23 * grain);
                    const weather = noise(0.31 * u + 0.1 * v, 0.247 * v);
                    const fold = noise(0.133 * u, 0.21 * v + 3.62);
                    const joint = facet(0.47 * u + 0.21 * v, 0.36 * v - 0.28 * u);
                    // One end remains part of the projecting cape. At the other
                    // piers only the wave-cut platforms rise above mean sea level.
                    const dx = lobes[0].x - u,
                        dy = lobes[0].y - v;
                    const cape = min(dx + 1.32 + 0.32 * dy, dy + 0.53 * dx + 0.95, 9 - dx + 0.47 * dy);
                    const bay = -8.19 - v + 1.12 * meander(u * 0.81) + 1.67 * fold;
                    const bluff = max(bay, cape) + 0.79 * weather + 0.31 * grain + 0.43 * joint;
                    const bench = step(-1.75, -0.14, bluff);
                    const bed = 0.42 * weather + 0.23 * grain + 0.32 * joint;
                    z =
                        0.97 * Math.tanh(bluff * 1.64) -
                        (1 - bench) * (0.82 + 0.037 * max(0, v)) +
                        step(-0.04, 0.81, bluff) * (1.64 + bed) +
                        step(0.24, 3.72, bluff) * (1.53 + 0.82 * fold + bed);
                    const stack = 1 - step(0.48, 1.73, r + 0.11 * weather);
                    if (stack > 0) z = max(z, -1.32 + stack * (1.49 + 0.137 * q.height) + 0.13 * grain);
                    // The inland buttress grows out of a tilted limestone spur.
                    const spine = abs(dy - 0.38 * dx + 0.49 * joint) + 0.17 * grain;
                    const neck = (1 - step(0.35, 2.86, spine)) * step(-1.71, 0.32, dx) * step(5.8, 2.3, dx);
                    if (neck > 0) z = max(z, -2.81 + neck * (6.42 + 0.62 * joint + 0.41 * weather));
                    // Waves cut a passage through the neck even where the first
                    // breach lies on a projecting spur of the headland.
                    const gap = (u - lobes[0].x) / (lobes[1].x - lobes[0].x);
                    const throat = v - lobes[0].y - gap * (lobes[1].y - lobes[0].y);
                    z = min(z, -0.61 + 19 * (gap - 0.5) ** 2 + 0.129 * throat ** 2 + 0.11 * weather);
                    // A submerged wave-cut platform supports the outlying stacks.
                    // Its apron retreats below the channels between the piers.
                    const tip = lobes[lobes.length - 1];
                    const reef = hypot((u - tip.x - 1.27) * 0.37, (v - tip.y - 3.18) * 0.51);
                    const foot = hypot((0.93 * (u - q.x)) / q.rx, (0.56 * (v - q.y)) / q.ry);
                    const shoal = min(reef, foot + 0.24 * weather + 0.28 * grain) + 0.13 * joint;
                    z = max(z, -0.022 - 0.007 * grain - 2.76 * step(0.93, 2.09, shoal));
                    const turf = step(2.63, 4.2, z + 0.74 * weather);
                    paint(
                        k,
                        edge * (1 - step(5.7, 13, bluff)),
                        z < 0
                            ? 0.14 + 0.43 * step(-1.65, 0, z) + 0.22 * grain + 0.12 * fold + 0.11 * joint
                            : 0.28 + 0.29 * step(0, 2.48, z) + 0.29 * turf + 0.12 * grain + 0.09 * weather
                    );
                } else if (id === 'nat-icefjord') {
                    const drift = u - axis(v);
                    const fold = noise(0.18 * u + 3.3, 0.261 * v);
                    const spur = noise(0.24 * u, 0.51 * v + 0.16 * u + 0.48 * fold);
                    const wall = abs(drift) - breadth(v) + 0.48 * fold + 0.32 * spur + 0.12 * grain;
                    // The polished bed sets the shoreline and the edge of the tongue.
                    const ravine = noise(0.29 * u + 0.11 * v, 0.53 * v - 0.14 * u);
                    const valley = bell((ravine + 0.27 * fold) / 0.25);
                    const high = 2.91 + 1.67 * fold + 1.07 * spur - 0.71 * valley;
                    const ridge =
                        2.41 * Math.tanh(0.57 * wall) +
                        step(0, 8.32, wall) * high +
                        step(0, 3.12, wall) * (0.47 * spur + 0.19 * grain + 0.34 * ravine);
                    const back = front(u) - v + 0.069 * grain;
                    // Longitudinal shear near the banks gives way to short
                    // transverse fractures as the tongue steepens at the lip.
                    const shear = drift + 0.34 * noise(0.71 * u, 0.34 * v);
                    const seam = noise(1.34 * shear, 0.34 * v);
                    const split = noise(0.59 * shear + 17, 1.72 * v + 0.44 * abs(drift));
                    const crack =
                        bell(seam / 0.143) * step(0.48, 4.1, abs(drift)) +
                        bell(split / 0.142) * (1 - step(0.47, 7.39, back + 1.27 * fold));
                    const tongue =
                        1.99 * Math.tanh(3.71 * back) +
                        step(0, 1.36, back) * (0.43 + 0.28 * fold + 0.13 * split + 0.13 * grain - 0.24 * crack) +
                        0.134 * max(0, back) -
                        1.18 * max(0, wall);
                    z = max(ridge, tongue);
                    const ice = step(-0.17, 0.38, tongue - ridge) * step(-0.1, 0.28, back);
                    let snow = step(2.91, 6.25, z + 0.93 * valley + 0.74 * grain);
                    let stone = 0.17 + 0.095 * grain + 0.078 * spur;
                    const exposed = step(0.05, 1.52, wall) * step(0.17, 1.31, ridge - tongue);
                    if (exposed > 0) {
                        // Hanging tributaries cut across the strike, leaving a sill above the fjord.
                        const side = drift > 0 ? 1 : -1;
                        const bend = facet(0.14 * v + 0.08 * u, 0.15 * u - 0.07 * v);
                        const cross = v + (side > 0 ? 0.39 : -0.24) * (abs(u) - 4) + 1.83 * bend;
                        const block = facet(0.32 * u - 0.18 * v, 0.29 * v + 0.19 * u + 0.28 * bend);
                        const fault = facet(0.137 * cross + 2.4 * side, 0.068 * u + 0.047 * v);
                        const trough = max(0, 1 - abs(fault + 0.11 * block) / (0.27 + 0.13 * bend));
                        const joint = facet(0.78 * u + 0.29 * v, 0.61 * v - 0.45 * u + 0.31 * bend);
                        const rib = 0.34 - abs(facet(0.37 * cross - 0.32 * block, 0.23 * u + 0.13 * v));
                        const lip = wall + 1.32 * bend + 0.83 * block - 1.57 * trough;
                        const scarp = min(1, max(0, (lip + 0.31 * joint - 0.32) / 1.13));
                        const shoulder = min(1, max(0, (lip + 1.26 * fault + 0.91 * rib - 1.61) / 1.72));
                        const crest = step(1.9, 8.6, wall + 1.36 * block + 0.57 * rib);
                        const upland = step(6, 12.5, wall - 1.67 * bend + 0.81 * block);
                        const peak = 2.27 + 0.87 * fold + 0.98 * block + 0.94 * bend - 1.66 * trough;
                        const rock =
                            0.54 * min(2.1, wall) +
                            1.21 * scarp +
                            shoulder * (1.25 + 0.71 * block + 0.46 * bend) +
                            crest * (peak + upland * (1.39 + 0.83 * fold - 0.79 * peak)) +
                            (0.26 + 0.74 * scarp - 0.42 * upland) * (0.96 * rib + 0.46 * joint + 0.13 * grain);
                        z += exposed * (max(0.26, tongue + 0.2, rock) - z);
                        // Snow lingers in the troughs and behind the lip, leaving the scarp bare.
                        const drifted = step(3.1, 5.9, z + 1.36 * trough - 1.08 * rib - 0.61 * joint + 0.73 * grain);
                        snow += exposed * (drifted - snow);
                        stone += exposed * (0.067 * block + 0.093 * joint + 0.081 * rib - 0.034);
                    }
                    const shale = min(0.499, stone + 0.29 * snow);
                    const blue = 0.68 + 0.21 * step(0, 1.87, back) - 0.143 * crack + 0.061 * grain;
                    paint(
                        k,
                        edge,
                        z < 0
                            ? 0.17 + 0.39 * step(-2.26, 0, z) + 0.29 * bell(back / 4.7) + 0.11 * grain
                            : shale + (blue - shale) * ice
                    );
                } else {
                    const tide = id === 'magic-tidemeadow';
                    const eddy = noise(0.48 * u, 0.56 * v + 2);
                    const flat = (tide ? 0.56 : 0.312) - v * 0.082 + 0.451 * grain;
                    if (tide) {
                        // Flood tide spreads sideways over low sills. A winding
                        // ebb channel drains the wider pools left behind it.
                        const ebb = u - 1.34 * meander(v) - 0.32 * v + 0.62 * eddy;
                        const sill = v + 0.43 * u - 0.67 * meander(u) + 0.71 * eddy - 1.44;
                        const pool = bell((ebb + 2.46) / 3.74) * bell((sill - 0.55) / 1.93);
                        z =
                            0.21 * (flat + 0.14 * swell(u, v) + 0.19 * eddy) -
                            0.23 * bell(ebb / (0.43 + 0.84 * step(-5, 8, v))) -
                            0.098 * pool -
                            0.17 * bell(sill / 0.67) * (1 - step(5.7, 13.4, abs(u)));
                    } else {
                        const channel = u - meander(v);
                        const axisOffset = channel + 0.38 * eddy;
                        const side = abs(channel) - 5.79 + 0.24 * v + grain * 0.87;
                        const width = 0.5 + 0.84 * step(-6, 9, v);
                        const reach = step(creekHead - 0.72, creekHead + 0.8, v);
                        const creek = max(reach * bell(axisOffset / width), bell(side / width));
                        z = 0.23 * (flat + 0.47 * bell(nearest(u, v).r)) - 0.33 * creek;
                        const fork = Math.abs(
                            Math.abs((u + 0.23 * meander(v)) * 0.561 + v * 0.849 + noise(0.34 * u, 0.22 * v) * 1.028) -
                                3.98
                        );
                        z -= 0.188 * bell(fork / 0.562) * step(-4, 1.1, v + abs(u));
                        z -= 0.052 * step(-7.3, 6, v);
                        // Silt can close a side creek, but the deepest part of
                        // the main channel must drain continuously into the bay.
                        const bed = 0.108 * (axisOffset / width) ** 2 - 0.064 - 0.119 * step(creekHead, 9, v);
                        z += reach * min(0, bed - z);
                    }
                    const silt = 0.23 * grain + 0.18 * eddy;
                    paint(
                        k,
                        edge * (1 - step(0.19, 0.51, abs(z))),
                        z < 0
                            ? 0.21 + 0.53 * step(-0.19, 0, z) + silt
                            : 0.23 + 0.49 * step(0, 0.17, z) + silt + (tide ? 0.13 * swell(u, v) : 0)
                    );
                }
                const incoming = kind[k] ? dem[k] : max(0, dem[k]);
                shore(k, incoming + (z * unit - incoming) * edge, 0, 1);
            });
            if (id === 'nat-mangrove' || id === 'magic-tidemeadow') {
                const tide = id === 'magic-tidemeadow';
                // Colonise exposed bars rather than laying a rectangular forest over channels.
                for (let i = 0; i < (tide ? 2950 : 2720); i++) {
                    const x = 13.6 * jitter(2 * i + 61),
                        y = 11.8 * jitter(2 * i + 62);
                    const k = index(unit * (c * x - s * y), unit * (s * x + c * y));
                    if (dem[k] < 0.154 || dem[k] > unit * (tide ? 0.19 : 0.224)) continue;
                    const cover = noise(x * 0.52, y * 0.52) + 0.27 * noise(x * 1.22, y * 1.24);
                    if (cover < -0.134 && dem[k] > unit * 0.055) continue;
                    // Silver sedges bow first at the water's edge, then in
                    // successive bands across the slightly higher tidal flats.
                    const surge = step(0.15, 0.013, dem[k] / unit) + 0.39 * swell(x, y);
                    const bent = min(5, max(0, Math.round(5 * surge)));
                    feature(
                        tide ? 'sedge' : 'mangrove',
                        x,
                        y,
                        (tide ? 0.492 : 0.36) * (0.612 + sample(i + 1300) + 0.49 * cover),
                        tide ? i * 6 + bent : i,
                        tide ? -PI / 2 + 0.41 * meander(y) + 0.39 * cover : phase + 0.86 * jitter(i + 640)
                    );
                }
            }
            if (id === 'nat-icefjord') {
                // Anchor the broken face at the waterline, not on top of the
                // sloping tongue. The back of each slab enters the same ridge.
                for (let i = 0; i < 11; i++) {
                    const u = axis(-4) + breadth(-4) * ((i - 5) / 5.7 + 0.071 * jitter(i + 61));
                    const v = front(u) + 0.19 + 0.16 * sample(218 + i);
                    const angle = Math.atan((front(u + 0.32) - front(u - 0.32)) / 0.64);
                    // Where the lip has already calved, the bare blue face
                    // shows between the surviving spurs above the debris.
                    if (sample(i + 737) > 0.32)
                        feature('serac', u, v, 1.18 + 1.26 * sample(i + 243), i, angle, 'water');
                    for (let j = 0; j < 5; j++) {
                        const k = 19 * i + j;
                        feature(
                            'floe',
                            u + 0.37 * jitter(371 + k),
                            v + 0.52 + 0.87 * sample(908 + k),
                            0.034 + 0.137 * sample(k + 614),
                            800 + k,
                            phase + k,
                            'water'
                        );
                    }
                }
                // Fragments travel in clusters, leaving open water between
                // them. Allow the largest fragments to break up down-current.
                for (let i = 0; i < 31; i++) {
                    const center = -2.43 + 19.7 * sample(716 + i) ** 2;
                    const offset = 0.76 * breadth(center) * jitter(341 + i);
                    const size = (0.38 + 0.53 * sample(i + 414)) * (1 - 0.71 * step(-2, 11, center));
                    for (let j = 0; j < 9; j++) {
                        const key = 19 * i + j;
                        const radial = j ? size * (1.11 + sample(key + 954)) : 0;
                        const a = phase + i + 2.398 * j;
                        const v = center + 1.43 * radial * sin(a);
                        const u = axis(v) + offset + radial * cos(a);
                        const scale = size * (j ? 0.067 + 0.27 * sample(key + 177) ** 2 : 1);
                        if (v < front(u) + 0.67 + scale || abs(u - axis(v)) + scale > breadth(v) - 0.33) continue;
                        feature('floe', u, v, scale, key, a + 0.36 * jitter(key + 482), 'water');
                    }
                }
            }
        } else if (id === 'magic-tortoise') {
            const { radius, surface, course, streamHalfWidth } = LandmarkPlan.carapace(form);
            survey((k, u, v, g, edge) => {
                if (!edge) return;
                const r = radius(u, v);
                if (r < 1.05) {
                    const { z, tone } = surface(u, v);
                    shore(k, z * unit, 0, 1);
                    paint(k, 1, z < 0 ? 0.912 : tone);
                    return;
                }
                if (kind[k] !== 1) return;
                const bow = hypot(u * 0.54, v - 8.56);
                const blade = hypot((abs(u) - 8.333) * 0.631, v - 3.811);
                const wake = bell((r - 1) * 4.82) + 0.56 * bell(bow * 0.451) + 0.581 * bell(blade * 0.418);
                const w = edge * (1 - step(1.34, 2.714, r));
                const z = -unit * (0.694 - 0.536 * wake + 0.091 * g);
                shore(k, min(-0.72, dem[k] + (z - dem[k]) * w), 0, 1);
                paint(k, w, 0.117 + 0.754 * wake + 0.18 * g + 0.069 * noise(u * 1.24, 0.81 * v));
            });
            // Check whole crowns against the winding stream. Testing roots
            // alone let a single grove hide the full width of the channel.
            const stream = Array.from({ length: 49 }, (_, i) => course(i / 48));
            for (let i = 0; i < 1610; i++) {
                const u = 7.82 * jitter(832 + i),
                    v = 7.67 * jitter(2736 + i);
                const r = radius(u, v);
                if (r > 0.993) continue;
                const { forest, z } = surface(u, v);
                const grove = noise(u * 0.641, v * 0.753) + 0.485 * noise(u * 1.422, v * 1.42);
                if (z > 1.843 && forest > 0.36 && grove > -0.23 && sample(5935 + i) < forest * 0.86) {
                    const size = 0.311 + 0.479 * sample(11450 + i) + 0.131 * grove;
                    const clear = streamHalfWidth + size * 0.83;
                    if (stream.some(({ x, y }) => (u - x) ** 2 + (v - y) ** 2 < clear * clear)) continue;
                    feature('isletGrove', u, v, size, i, phase + 6.283 * sample(7684 + i));
                }
            }
        } else if (id === 'magic-tidewall') {
            const { span, track, volume, reach, gyres } = LandmarkPlan.breaker(form);
            survey((k, u, v, g, e) => {
                if (kind[k] !== 1) return;
                const t = Math.max(0, Math.min(1, 0.5 * (u / span + 1)));
                const axis = track(t);
                const toe = v - axis - reach * volume(t);
                const dist = Math.max(0, abs(u) - span);
                const r = hypot((v - axis) * 0.741, dist);
                const foam = bell((toe + 0.367 * g) * 1.018) * bell(dist * 0.472);
                const lee = bell((v - axis + 2) * 0.442) * bell(dist * 0.343);
                const fold = noise(0.38 * u, 0.488 * v) + 0.58 * g;
                const sand = bell((r - 3.2) * 0.261);
                const w = e * (1 - step(5.31, 12.8, r));
                const z = -unit * max(0.081, 0.77 + 0.188 * g - 0.517 * foam + 0.36 * lee - 0.132 * sand);
                shore(k, dem[k] + (z - dem[k]) * w, 0, 1);
                let wakes = 0;
                for (const { cx, cy, radius, side } of gyres) {
                    const x = (u - cx) / radius;
                    const y = ((v - cy) / radius - 0.27 * x * side) / 0.85;
                    const d = hypot(x, y) + 0.046 * fold;
                    wakes += 0.51 * bell((d - 0.727) * 1.92) - 0.62 * bell(d * 2.69);
                }
                paint(k, w, 0.241 + 0.131 * fold + 0.19 * sand - 0.38 * lee + 0.72 * foam + wakes);
            });
        } else if (id === 'magic-saltglass') {
            // The six cleavage planes grow at unequal rates. Sample their
            // union, not just the closest centre: fractures can flood together.
            const pans = ridge.map((q, i) => ({
                ...q,
                size: min(q.rx, q.ry),
                a: 0.18 * jitter(i + 101),
                b: 0.24 * jitter(i + 117),
                d: 0.21 * jitter(i + 142)
            }));
            const level = datum - 0.051 * unit;
            survey((k, u, v, grain, edge) => {
                if (abs(u) > 17 || abs(v) > 16) return;
                const drift = noise(0.42 * u - 0.17 * v, 1.42 * v);
                const split = 0.133 * drift + 0.31 * grain + 0.046 * noise(8.36 * u, 4.08 * v);
                let dist = Infinity,
                    next = Infinity;
                for (const q of pans) {
                    const dx = u - q.x,
                        dy = v - q.y;
                    const x = (q.c * dx + q.s * dy) / q.rx,
                        y = (q.c * dy - q.s * dx) / q.ry;
                    const r = max(abs(x + q.a), abs(0.5 * x + 0.866 * y + q.b), abs(0.5 * x - 0.866 * y + q.d));
                    const d = (r - 0.871) * q.size;
                    if (d < dist) {
                        next = dist;
                        dist = d;
                    } else if (d < next) next = d;
                }
                const seam = step(0.29, 0, next - dist) * step(-0.63, 0.02, dist) * step(1.39, 0.16, dist);
                const margin = dist + split + 0.47 * seam;
                const w = edge * (1 - step(1.02, 4.69, dist + 0.61 * grain));
                if (!w) return;
                if (margin < 0 && w > 0.99) {
                    const shoal = step(-0.92, 0, margin);
                    const z = level - unit * (0.027 + (0.128 + 0.046 * grain) * (1 - shoal));
                    shore(k, z, level, 2);
                    const sky = 0.46 + 0.27 * sin(phase + 0.44 * v + 0.17 * u) + 0.26 * drift + 0.16 * grain;
                    paint(k, 1, sky + 0.21 * shoal);
                } else if (!kind[k]) {
                    const spall = bell(5.41 * (margin - 0.17)) * (0.118 + 0.159 * grain);
                    const crust = 0.055 + spall + 0.127 * seam + 0.09 * step(0, 0.72, margin);
                    const ridge = 0.46 * step(1.02, 3.4, dist) * (0.81 + grain + drift);
                    const z = level + unit * (crust + ridge + 0.094 * grain);
                    land(k, dem[k] + w * (z - dem[k]));
                    const tint = 0.67 + 0.27 * grain + 0.16 * drift + 0.21 * seam + 1.56 * spall;
                    paint(k, w * step(3.31, 0.41, dist + 0.95 * grain), tint);
                }
            });
            pans.forEach((q, j) => {
                const n = 6 + Math.floor(sample(419 + j) * 7);
                for (let i = 0; i < n; i++) {
                    const key = j * 21 + i,
                        a = phase + i * 2.401 + 0.22 * jitter(key);
                    const r = 1.07 + 0.32 * sample(117 + key);
                    const x = q.rx * r * cos(a),
                        y = q.ry * r * sin(a);
                    const size = i < 2 ? q.height * (0.61 + 0.58 * sample(key + 311)) : 0.14 + 0.48 * sample(key + 16);
                    feature('halite', q.x + q.c * x - q.s * y, q.y + q.s * x + q.c * y, size, key, q.angle + a * 0.29);
                }
            });
        } else if (id === 'magic-skywater') {
            const { basins, reach, course } = LandmarkPlan.aerialRiver(form);
            // Drain the basins through one gully. Tie its tail to the nearest
            // surveyed wet cell where one exists, otherwise leave an inland
            // lake. A low bank must not turn into an elevated ring of water.
            const valley = bed(grid, unit * 1.421);
            const points = basins.map(({ x, y }) => ({ x, y }));
            let level = datum;
            let outlet: { x: number; y: number } | undefined;
            let before = false,
                nearestWater = Infinity;
            for (let j = 0; j < n; j++)
                for (let i = 0; i < n; i++) {
                    const k = j * n + i;
                    if (!kind[k] || depth[k] <= 0) continue;
                    const [u, v] = local(i, j);
                    const first = points[0],
                        last = points[points.length - 1];
                    const r1 = hypot(first.x - u, first.y - v),
                        r2 = hypot(last.x - u, last.y - v);
                    if (min(r1, r2) >= min(8.3, nearestWater) || max(abs(u), abs(v)) > 13.8) continue;
                    nearestWater = min(r1, r2);
                    outlet = { x: u, y: v };
                    before = r1 < r2;
                    level = dem[k] + depth[k];
                }
            if (outlet) {
                if (before) points.unshift(outlet);
                else points.push(outlet);
            }
            const channel = points.slice(1).map((b, i) => {
                const a = points[i],
                    du = b.x - a.x,
                    dv = b.y - a.y,
                    r = max(0.01, hypot(du, dv));
                return { a, r, dx: du / r, dy: dv / r };
            });
            survey((k, u, v, grain, edge) => {
                if (kind[k]) return;
                let shoreDist = Infinity;
                for (const { x, y, radius } of basins) {
                    const du = u - x,
                        dv = v - y;
                    const a = Math.atan2(dv, du);
                    const scar = 0.22 * sin(a * 3.0 + phase) + 0.089 * cos(a * 5 + phase);
                    shoreDist = min(shoreDist, hypot(0.81 * du + 0.15 * dv, dv) - radius + scar);
                }
                for (const { a, r, dx, dy } of channel) {
                    const x = u - a.x,
                        y = v - a.y;
                    const l = x * dx + y * dy;
                    const t = min(1, max(0, l / r));
                    const bend = sin(t * PI) * (0.741 * sin(t * 5.892 + phase) + 0.34 * grain);
                    const cross = -dy * x + dx * y - bend;
                    shoreDist = min(shoreDist, hypot(cross, l - t * r) - 0.421 - 0.076 * sin(l * 3.142 + phase));
                }
                const sd = shoreDist + 0.315 * grain;
                const bank = edge * (1 - step(0.37, 2.17, sd));
                const t = min(1, max(0, 0.5 + (0.5 * u) / reach));
                // The divide below the hanging river is broken into dipping
                // spurs. The ground channel cuts through their toes, leaving
                // the two plunge pools at one level even on steep surveys.
                const bend = facet(0.15 * u, 0.12 * v);
                const across = v - 0.46 * course(t) - 1.34 * bend;
                const fold = facet(0.24 * u + 0.11 * v, 0.27 * v - 0.09 * u);
                const strike = u + 0.63 * fold;
                // Let the divide fork where two bedding planes cross. Cut
                // shorter, oblique gullies into their slopes, not the crest.
                const main = abs(0.28 * across - 0.41 * fold);
                const branch = abs(0.19 * strike + 0.23 * v + 0.57 * bend) + 0.21;
                const crest = max(0, 1 - min(main, branch));
                const split = facet(0.39 * strike - 0.24 * v, 0.46 * v + 0.25 * u);
                const seam = facet(0.74 * u + 0.46 * v, 0.83 * v - 0.39 * u);
                const w = edge * bell(u * 0.102) * bell(across * 0.168);
                const ridge = w * (0.73 + 1.25 * crest + 0.54 * fold + (0.76 - 0.42 * crest) * split + 0.21 * seam);
                const landZ = dem[k] + (valley[k] - dem[k]) * edge + unit * ridge;
                const target =
                    level +
                    unit * (0.464 * Math.tanh(sd * 0.89) + 0.031 * grain + 0.034 * sin(3 * sd) * step(0.11, 0.8, sd));
                if (sd < 0.035 && edge > 0.78) shore(k, target, level, 2);
                else if (bank > 0) land(k, max(level + 0.002 * unit, landZ + (target - landZ) * bank));
                else dem[k] = landZ;
                const rock = w * step(0.38, 1.18, crest);
                paint(k, max(bank, 0.43 * w + 0.54 * rock), 0.28 + 0.19 * grain + 0.38 * rock + 0.226 * bell(sd * 3.7));
            });
            for (let j = 0; j < 1700; j++) {
                const u = 16.66 * jitter(6613 + j),
                    v = 14.527 * jitter(8512 + j);
                const canopy = noise(0.238 * u + 0.016 * v, 0.244 * v + phase) + 0.37 * noise(0.67 * u, 0.61 * v);
                if (canopy < 0.331 || sample(11663 + j) < 0.22) continue;
                feature('scrub', u, v, 0.47 + 1.328 * sample(13870 + j), j, phase + 6.283 * sample(16223 + j));
            }
            // Broken rock collects where the divide runs down to the bank.
            for (let j = 0; j < 380; j++) {
                const u = 9.63 * jitter(17723 + j),
                    v = 6.87 * jitter(18901 + j);
                const k = index((c * u - s * v) * unit, (s * u + c * v) * unit);
                const slope = hypot(dem[k + n] - dem[k - n], dem[k + 1] - dem[k - 1]) / (2 * cell);
                if (slope < 0.43 || slope > 1.24 || dem[k] < level + unit * 0.27) continue;
                feature('talus', u, v, 0.27 + 0.56 * sample(19308 + j), j, phase + j);
            }
            for (let i = 0; i < basins.length; i++) {
                const basin = basins[i];
                for (let j = 0; j < 47; j++) {
                    const k = i * 53 + j,
                        a = j * 2.4 + phase;
                    const radius = basin.radius + 0.331 + sample(91 + k) * 1.302;
                    const u = basin.x + cos(a) * radius * 1.2,
                        v = basin.y + sin(a) * radius;
                    feature(
                        j % 4 === 1 ? 'tumbled' : j % 3 ? 'sedge' : 'blooms',
                        u,
                        v,
                        0.192 + 0.397 * sample(214 + k),
                        k,
                        a
                    );
                }
            }
        } else if (id === 'magic-mistflowers') {
            const base = bed(grid, unit * 1.27);
            const rise = 2.45 + 0.92 * sample(402),
                wind = 0.12 + 0.21 * jitter(732);
            const fork = 3.16 + 1.62 * jitter(96),
                mouth = 6.81 + 1.77 * jitter(236);
            // One broken divide, with a long lee slope and two tributaries
            // joining the valley at different elevations.
            survey((k, u, v, grain, edge) => {
                if (kind[k]) return;
                const drift = noise(0.19 * u, 0.214 * v);
                const patch = noise(0.283 * u + 9.18, 0.398 * v + drift) + 0.36 * grain;
                const radius = hypot(u, v * 1.13) + 1.72 * drift + 1.17 * patch;
                const w = step(0, unit * 1.35, wd[k]) * edge * (1 - step(9.67, 23.8, radius));
                if (!w) return;
                const spur = facet(0.357 * u + 0.134 * v, 0.218 * v - 0.077 * u);
                const crest = -4.6 - wind * u + 1.37 * sin(0.32 * u + phase) + 1.14 * drift + 0.41 * spur;
                const d = v - crest;
                const valley = u - meander(v * 0.84) - 0.11 * v + 0.68 * drift + 0.29 * grain;
                const left = v - fork + max(0, -valley) * 0.6 + 1.14 * drift + 0.91 * patch;
                const right = v - mouth + max(0, valley) * 0.85 - 0.66 * spur - 1.22 * drift + 0.47 * patch;
                const stream = min(abs(valley) * 0.89, abs(left) + max(0, valley), abs(right) + max(0, -valley));
                const hollow = bell(stream * 0.581);
                const pass = bell(valley * 0.347);
                const ridge = bell(d / (d < 0 ? 4.49 : 7.98)) * (1 - 0.42 * pass);
                const knoll = bell((u + 6.51 - 0.31 * v) * 0.24) * bell((d - 6.8) * 0.21);
                const scree = facet(0.618 * u - 0.38 * v, 0.313 * u + 0.7 * v);
                const relief =
                    ridge * (rise + 0.36 * spur + 0.51 * drift) +
                    1.31 * knoll +
                    0.41 * drift +
                    0.081 * grain +
                    0.103 * scree -
                    hollow * (0.43 + 0.117 * ridge) -
                    0.16 * pass;
                dem[k] += (base[k] + unit * relief - dem[k]) * w;

                // The exposed saddle sheds mist. It settles on tributary
                // shoulders, with a darker open runnel along the wettest floor.
                const lee = step(-6.37, 1.86, d) * (1 - step(9.61, 19.5, d));
                const shelter = 0.37 + 0.371 * lee + 0.18 * hollow + 0.084 * knoll - 0.18 * pass * (1 - lee);
                const fringe = 1 - step(11.38, 22.15, radius);
                const meadow = (shelter + 0.337 * patch + 0.161 * spur + 0.061 * scree) * fringe;
                const bloom = step(0.42, 0.951, meadow) * step(0.058, 0.937, stream + 0.413 * patch + 0.387 * grain);
                paint(k, w, 0.22 + 0.085 * drift + 0.095 * grain + 0.06 * lee + 0.661 * bloom);
            });
            // Measure the grade across the rooting zone at either survey resolution.
            const reach = max(1, Math.round((unit * 0.43) / cell));
            const gradeAt = (k: number) =>
                hypot(dem[k + reach] - dem[k - reach], dem[k + n * reach] - dem[k - n * reach]) / (2 * reach * cell);
            for (let j = reach; j < n - reach; j++)
                for (let i = reach; i < n - reach; i++) {
                    const k = j * n + i;
                    if (tint[k] <= 0.34) continue;
                    tint[k] -= (tint[k] - 0.28) * step(0.39, 0.9, gradeAt(k));
                }
            // Anchor the individual flowering stems in that same colour field.
            for (let j = 0; j < 5400; j++) {
                const u = 15.15 * jitter(j + 430),
                    v = 12.95 * jitter(j + 6890);
                const i = index((c * u - s * v) * unit, (s * u + c * v) * unit);
                const bloom = tint[i];
                if (bloom < 0.32 && weight[i] > 0.48 && sample(j + 9920) < 0.39) {
                    if (gradeAt(i) < 0.39 && noise(0.46 * u + 5.1, 0.58 * v - 9.7) > 0.14)
                        feature('sedge', u, v, 0.19 + 0.318 * sample(j + 18100), j, wind + 0.32 * jitter(j + 21206));
                    continue;
                }
                const chance = step(0.43, 0.77, bloom) * 0.91 * weight[i];
                if (!chance || sample(j + 12009) > chance) continue;
                const q = bloom > 0.87 ? 0 : bloom > 0.733 ? 1 : 2;
                const hue = sample(j + 17221) < 0.8 ? q : j % 3;
                const r = 0.244 + 0.397 * sample(18821 + j) ** 1.51;
                feature('blooms', u, v, r, j * 3 + hue, wind + 0.72 * jitter(j + 29218));
            }
        } else if (id === 'magic-skysteps') {
            const { fault, elevation, path, rx } = LandmarkPlan.quarry(form);
            const bench = bed(grid, unit * 2.08);
            const throat = (v: number) => 1.03 * sin(v * 0.187 + phase) + 0.351 * sin(v * 0.663 + phase * 0.76);
            const zero = throat(0);
            // Incise the escarpments along two intersecting sets of joints.
            // A tributary can undercut the upper bed without removing the lower
            // outcrop. The detached slabs still fit the slots in the main fault.
            const rake = 0.34 + 0.51 * sample(8117);
            const exposure = (x: number) => max(0, min(1, x));
            const shelf = (u: number, v: number) => {
                const d = fault(u, v);
                if (d < -7) return 0;
                const side = u > 0 ? 1 : -1;
                const bend = facet(0.138 * v + 0.042 * u, side * 4.6 + 0.161 * u);
                // A transverse fault interrupts the long dip of the strata.
                // Its footprint widens towards the valley, where debris fans out.
                const split = facet(0.184 * u + 0.123 * v, 0.16 * v - 0.26 * u);
                const strike = v + rake * d * side + 1.31 * bend;
                const dip = facet(0.134 * strike, 0.137 * d + 2.53 * side);
                const spur = 0.39 - abs(facet(0.231 * strike + 0.057 * d + 0.32 * split, 0.184 * d - 0.091 * v));
                const joint = facet(0.57 * v - 0.38 * u, 0.47 * u + 0.297 * v + 0.32 * bend);
                const cleft = exposure((0.06 - spur - 0.37 * split - 0.12 * joint) * 2.45);
                const lip = d + 1.12 * bend + 1.27 * spur - 1.08 * cleft;
                const talus = exposure((d + 5.16 + 0.78 * spur + 0.49 * bend - 0.6 * split) / 5.22);
                const lower = exposure((lip + 1.33 - 0.52 * dip + 0.26 * joint) / 1.02);
                const upper = exposure((lip - 0.19 + 1.12 * dip + 0.71 * joint + 0.84 * split) / 1.43);
                const peak = elevation(side > 0 ? 1 : 0);
                // Wind scours a broad saddle behind the high end of the gap.
                // Let it follow the exposed layer into the wall, past the lip.
                const socket = v - path(side * rx);
                const gap = bell(socket * 0.49);
                const saddle = bell((socket + 0.21 * d + 0.46 * bend) / (2.81 + 0.24 * peak));
                const crown = upper * (1 - 0.82 * cleft) * (1 - 0.76 * saddle);
                const shoulder = 0.306 * talus + lower * (0.294 + 0.079 * dip) + crown * (0.284 + 0.074 * bend);
                const retreat = step(2.6, 10.67, d - 1.3 * bend);
                const erosion = (peak - 3.45) * 0.154 * saddle * lower;
                const ledge = 0.34 - abs(facet(0.63 * u + 0.51 * v, 0.94 * v - 0.23 * u));
                const outcrop = 0.79 * spur + 0.91 * dip + 0.58 * ledge + 0.39 * joint + 0.79 * split;
                return (
                    (peak - 0.66) * shoulder * (1 - 0.37 * retreat) -
                    erosion +
                    talus * (0.441 * spur + 0.217 * joint) +
                    (0.21 * lower + 0.79 * crown) * outcrop -
                    0.56 * gap * step(-1.53, -0.345, lip) * step(2.46, 0.8, lip)
                );
            };
            const center = bench[index(0, 0)];
            survey((k, u, v, g, e) => {
                if (kind[k]) return;
                const reach = e * step(0, unit, wd[k]);
                const local = 1 - step(11.93, 22.41, hypot(u, 0.731 * v));
                const trace = abs(u - throat(v) + zero + 0.39 * g);
                const scree = 0.18 * noise(0.23 * u, 0.33 * v) + 0.061 * g;
                const dunes = 0.457 * (1 - bell(trace * 0.298)) + 0.81 * step(1.8, 10, trace);
                const head = shelf(u, v);
                const base = center + (bench[k] - center) * (1 - 0.942 * local);
                const divide = step(6, 17, abs(v)) * (0.779 * noise(0.146 * u, 0.23 * v) + 1.34);
                const z = base + unit * (head + dunes + scree + divide);
                const light =
                    0.21 +
                    0.245 * g +
                    0.094 * noise(0.338 * u, 0.15 * v) +
                    0.19 * bell(trace * 0.469) +
                    0.069 * head +
                    0.139 * terrainNoise(((z - center) / unit) * 2.16 + 0.21 * v + 0.33 * g, 0.152 * v);
                dem[k] += (z - dem[k]) * reach;
                paint(k, reach * (0.23 + 0.77 * local), light);
            });
            for (let i = 0; i < 1650; i++) {
                const v = jitter(171 + i) * 19.21;
                const u = jitter(3358 + i) * 18.41;
                const d = fault(u, v);
                const drift = abs(u - throat(v) + zero);
                const size = 0.124 + 0.866 * sample(509 + i) ** 2;
                // Fallen blocks accumulate in pockets at the base of each wall.
                if (d > -5.67 && d < -0.61 && noise(0.81 * u, 0.61 * v) > -0.18)
                    feature('tumbled', u, v, 0.82 * size, i, phase + i);
                else if (drift < 1.26 && noise(0.32 * u, 0.384 * v) > 0.14)
                    feature('scrub', u, v, size, i, 0.37 * jitter(3698 + i));
            }
        } else if (id === 'magic-veil') {
            // The folds cast soft pools of light into the same snow pass. Keep the
            // light field independent of the bed: rays do not emboss the ground.
            const base = bed(grid, unit * 1.86);
            const curtain = LandmarkPlan.curtain(form);
            survey((k, u, v, grain, edge) => {
                if (kind[k]) return;
                const q = v - curtain.path(u);
                const w = edge * step(0, unit * 1.81, wd[k]);
                if (!w) return;
                const drift = noise(0.197 * u, 0.208 * v);
                const trench = v - 0.956 * sin(u * 0.292 + phase) - 0.882 * drift;
                const wall = step(1.7, 11.42, abs(trench) + 1.63 * drift);
                const spur = u + 0.72 * sin(v * 0.517 + phase) + 0.94 * drift;
                const gullies = abs(noise(spur * 0.371, 0.165 * v));
                const crestLine = 0.94 - abs(noise(spur * 0.192 + 2, v * 0.119 - 0.4));
                const driftIce = bell((trench + 0.43 * drift) * 0.525);
                const crest = noise(0.291 * u + 0.214 * drift, 0.258 * v + 2);
                const ridge =
                    0.49 * crest +
                    0.323 * noise(0.726 * u, 0.661 * v + 0.31 * crest) +
                    0.194 * noise(1.376 * u, 1.11 * v + 3) +
                    0.052 * grain;
                const shoulder = wall * (1.16 + 1.12 * ridge + 1.566 * crestLine ** 2 - 0.81 * gullies);
                const z = base[k] + unit * (shoulder + 0.199 * drift + 0.075 * grain - 0.21 * bell(trench * 0.57));
                dem[k] += (z - dem[k]) * w;
                const driftLine = bell(trench / (1.65 + 0.6 * drift));
                const shadow = 0.31 * bell(q * 0.42) + 0.15 * bell((q + 3.8) * 0.686);
                const line =
                    0.2 * step(0.018, 0.126, abs(trench / 1.73 + drift * 0.37)) +
                    0.069 * sin(4.28 * trench + 2.41 * drift + grain);
                const light =
                    0.291 +
                    shadow * 0.58 +
                    0.22 * shoulder -
                    0.198 * driftLine +
                    0.102 * drift +
                    0.049 * grain +
                    0.15 * crestLine +
                    driftIce * line;
                paint(k, w, light);
            });
        } else if (id === 'magic-belfry') {
            const { arch, span, throat, abutment } = LandmarkPlan.chasm(form);
            const base = bed(grid, unit * 1.74);
            const flank = (u: number, v: number) => {
                const x = u - throat(v);
                const split = noise(u * 0.35, v * 0.391);
                const seam = noise(u * 0.58 + 0.31 * split, v * 0.32);
                // Tributaries bite into the rock beyond the abutments. Trace
                // their cuts obliquely so the two sides are not mirror images.
                const outer = step(1.83, 5.18, abs(v));
                const dip = facet(0.16 * u + 0.21 * v, 0.22 * u - 0.076 * v);
                const cutback = outer * (2.21 * dip + 0.72 * seam);
                const foot = abs(x) - span(v) + 0.372 * seam - cutback;
                return { x, foot, split, seam, outer, dip };
            };
            survey((k, u, v, grain, edge) => {
                if (kind[k]) return;
                const { x, foot, split, seam, outer, dip } = flank(u, v);
                const w = edge * step(0, unit * 1.26, wd[k]) * (1 - step(13, 23, hypot(u, v)));
                const archEnd = 1 - step(0.65, 5.7, abs(v));
                const shoulder = 1 - step(1.79, 8.89, foot);
                const ridge = 0.57 + 0.281 * split + 0.21 * noise(0.07 * u, 0.071 * v);
                // Broad inclined beds are split by oblique gullies that meet
                // the gorge on opposing banks at different intervals.
                const gully = abs(facet(0.207 * u + 0.191 * v, 0.414 * v - 0.217 * u));
                const block = facet(0.477 * u - 0.683 * v, 0.29 * u + 0.447 * v);
                const spur = 0.67 * abs(block) + 0.81 * gully;
                const gash = outer * step(0.13, 0.67, gully + 0.21 * dip);
                const cut = foot + 0.673 * spur + 0.083 * grain + 0.567 * block - 0.73 * gash;
                const rockFace = min(1, max(0, (cut + 1.583) * 0.554));
                const ledge =
                    step(-1.173, -0.719, cut - 0.236 * block) * 0.17 + step(-0.236, 0.317, cut + 0.441 * seam) * 0.19;
                const slope = 0.25 * step(-3.33, -1.14, cut) + rockFace * 0.389 + ledge;
                const horn = archEnd * max(0, 1 - abs(foot * 0.449));
                let crest =
                    shoulder * slope * (2.18 + 3.41 * ridge + 1.85 * spur + 0.578 * block) * (1 - 0.57 * gash) +
                    horn * (arch * 0.579 + 0.493 * split);
                if (abs(v) < 4.18 && abs(foot) < 4) {
                    const seat = abutment(Math.sign(x), v);
                    const joint = (1 - step(0.54, 2.7, abs(u - seat.x))) * (1 - step(1.54, 4.18, abs(v)));
                    crest += joint * (seat.z + 0.33 * block + 0.21 * split - crest);
                }
                // Resonance follows the gravel floor, breaking where the
                // walls of the gorge shed fans of angular scree.
                const r = hypot(u, v * 0.874) + 0.11 * split + 0.11 * grain;
                const pulse = (1 - step(3.33, 7.06, r)) * step(0.766, 1.42, r);
                const shells = Math.max(0, sin(r * 5.782 + 0.13 * seam)) ** 4 * pulse;
                const approach = 1 - step(0.41, 4.93, abs(foot));
                const apron = 1 - step(2.6, 6.23, abs(v));
                const natural = (base[k] - datum) / unit;
                const g = 0.167 + 0.774 * approach;
                const floor = 0.057 * shells + g * (0.154 * grain + 0.251 * split) + 0.086 * seam;
                const z = datum + unit * (natural * (1 - 0.917 * apron) + crest + floor);
                dem[k] += (z - dem[k]) * w;
                paint(
                    k,
                    w * (0.28 + 0.63 * approach + 0.09 * apron),
                    0.236 + 0.301 * ridge + 0.226 * horn + 0.131 * grain + 0.53 * shells
                );
            });
            for (let i = 0; i < 1698; i++) {
                const u = 16.521 * jitter(i + 33),
                    v = 15.103 * jitter(i + 2218);
                const r = flank(u, v).foot;
                const verge = noise(0.4 * u, 0.371 * v) + 0.31 * noise(0.961 * u, 0.891 * v);
                if (r > -0.371 && r < 4.126 && abs(v) > 2.06 && i % 8 === 1)
                    feature('splinter', u, v, 0.46 + 1.82 * sample(241 + i) ** 1.5, i, phase + 0.361 * jitter(i + 609));
                else if (r > -4.21 && r < -0.97 && verge < 0.14)
                    feature('talus', u, v, 0.129 + 0.698 * sample(91 + i), i, phase + i);
                else if (verge > 0.183 && hypot(u, v) > 4.071)
                    feature('scrub', u, v, 0.137 + 1.24 * sample(93 + i) ** 1.32, i, phase - i);
            }
        } else if (id === 'magic-risesnow') {
            // The same drifting gaps between buttresses carry the snow uphill.
            // Read their cross-section in ridge coordinates so snow lines never
            // cross the spurs when a valley fans out towards the foot.
            const base = bed(grid, unit * 1.751);
            const tracks = LandmarkPlan.variation(form).count(517, 4, 7);
            const crest = (x: number) => -4.36 + 0.845 * sin(x * 0.578 + phase) + 1.47 * sin(x * 0.297 + phase);
            const bend = (v: number) => 0.813 * sin(v * 0.371 + phase) + 0.451 * cos(v * 0.641 + phase);
            const spread = (v: number) => 1 + 0.023 * (v + 4);
            const gaps = Array.from({ length: tracks + 1 }, (_, i) => ({
                x: 16.3 * ((i + 0.276 * jitter(i + 74)) / tracks - 0.5),
                peak: 1.362 + 1.734 * sample(i + 981),
                drift: 0.28 + 0.843 * sample(i + 701)
            }));
            survey((k, u, v, grain, edge) => {
                if (kind[k]) return;
                const broad = noise(0.148 * u, 0.151 * v);
                const w =
                    edge * (1 - step(9.71, 21.31, hypot(u, v * 0.821) + 0.632 * broad)) * step(0, unit * 1.3, wd[k]);
                if (!w) return;
                const joint = facet(0.769 * u + 0.181 * v, 0.393 * v - 0.097 * u);
                const bevel = abs(facet(u * 0.648 - 0.221 * v, v * 0.204 + 0.051 * u));
                const x = (u - bend(v)) / spread(v) + 0.163 * joint + 0.103 * grain;
                const d = v - crest(x) + 0.32 * grain;
                const shoulder = step(-8.73, -0.151, d) * (1 - step(0, 15.328, d));
                const envelope = 1 - step(5.7, 13.66, abs(x) + 0.83 * broad);
                let spur = 0;
                for (const q of gaps) spur = max(spur, q.peak - 1.331 * abs(x - q.x));
                const headwall = 1 - step(0, 3.29, abs(d + 0.177 * joint));
                const shelf = facet(0.22 * u + 0.3 * v, 0.347 * u - 0.29 * v);
                const relief =
                    shoulder * (4.74 + 0.721 * broad + spur * (0.76 + 0.57 * headwall) + 0.614 * bevel + 0.476 * shelf);
                const apron = 0.143 * grain + 0.354 * broad + 0.061 * joint;
                const z = base[k] + unit * (envelope * relief + apron);
                dem[k] += (z - dem[k]) * w;
                const gully = 1 - step(0.16, 1.08, spur + 0.297 * joint);
                const powder = step(
                    0.129,
                    1.027,
                    0.971 * shoulder + 0.312 * grain + 0.345 * broad + 0.407 * gully - 0.393 * bevel
                );
                paint(k, w * (0.18 + 0.82 * envelope), 0.092 + 0.12 * headwall + 0.762 * powder + 0.07 * grain);
            });
            for (let j = 0; j < tracks; j++) {
                const q = gaps[j],
                    next = gaps[j + 1];
                const axis = (q.x + next.x) * 0.5 + (q.peak - next.peak) * 0.31;
                const foot = 6.28 + 3.07 * sample(381 + j),
                    head = crest(axis) - 0.37;
                const count = 14 + Math.floor(19 * q.drift);
                const course = (v: number) => axis * spread(v) + bend(v);
                for (let i = 0; i < count; i++) {
                    const key = 984 + j * 197 + i;
                    const t = (i + sample(key)) / count;
                    const v = foot + (head - foot) * t;
                    const gust = noise(axis * 0.39, v * 0.63);
                    if (gust < -0.39 && sample(key + 148) < 0.76) continue;
                    const width = (0.317 + 0.42 * (1 - t)) * q.drift;
                    const u = course(v) + width * jitter(key + 551);
                    const size = 0.292 + 0.51 * sample(key + 81) + 0.34 * t + 0.293 * gust;
                    feature('snow', u, v, size, key, Math.atan2(-0.48, course(v - 0.48) - course(v)));
                }
            }
            for (let i = 0; i < 1634; i++) {
                const u = jitter(18 + i) * 15.78,
                    v = 0.74 + 12.64 * jitter(3417 + i);
                const x = (u - bend(v)) / spread(v);
                const seam = noise(0.41 * u, 0.599 * v);
                if (v < crest(x) + 2.79 && seam < -0.138)
                    feature('shale', u, v, 0.167 + 0.723 * sample(i + 6517), i, phase + 0.383 * jitter(i + 3851));
                else if (v > 4.64 && seam > 0.257)
                    feature('scrub', u, v, 0.178 + 0.457 * sample(i + 718), i, phase - i);
            }
        }
        if (
            [
                'magic-skysteps',
                'magic-skywater',
                'magic-risesnow',
                'magic-veil',
                'magic-belfry',
                'nat-pinnacles'
            ].includes(id)
        )
            incise(grid, layer);
        return layer;
    }

    const palette: Record<string, number[]> = {
        'cave-cascades': [47, 41, 57, 166, 143, 117],
        'sea-brine': [32, 55, 87, 178, 213, 207],
        'cave-roses': [57, 52, 81, 216, 216, 203],
        'sea-bluehole': [12, 28, 57, 139, 211, 191],
        'sea-ribbons': [17, 56, 98, 39, 165, 180],
        'sea-whalefall': [32, 50, 78, 152, 157, 142],
        'sea-harp': [19, 44, 75, 93, 128, 125],
        'sea-mother': [8, 15, 40, 41, 107, 141],
        'sea-moons': [28, 35, 75, 99, 122, 154],
        'sea-snow': [31, 66, 98, 161, 202, 216],
        'sea-pumice': [26, 69, 89, 127, 165, 155],
        'cave-breath': [46, 39, 51, 154, 99, 79],
        'cave-curtains': [52, 41, 76, 143, 105, 151],
        'cave-pillars': [68, 57, 63, 175, 151, 114],
        'cave-fossils': [77, 55, 58, 173, 135, 112],
        'cave-hourglass': [94, 60, 48, 193, 142, 89],
        'cave-roots': [41, 52, 61, 104, 132, 91],
        'cave-sleeper': [40, 43, 56, 123, 101, 86],
        'cave-pearl': [40, 47, 75, 137, 142, 141],
        'nat-pinnacles': [66, 83, 65, 191, 189, 167],
        'nat-dunes': [143, 60, 41, 255, 207, 131],
        'magic-veil': [37, 68, 97, 182, 212, 222],
        'magic-skysteps': [104, 82, 72, 231, 185, 123],
        'magic-candles': [61, 48, 66, 129, 91, 78],
        'magic-belfry': [74, 76, 72, 197, 172, 136],
        'magic-risesnow': [72, 91, 111, 241, 248, 251],
        'magic-skywater': [89, 124, 111, 222, 215, 175]
    };
    const water: Record<string, number[]> = {
        'cave-cascades': [20, 91, 127, 149, 235, 231],
        'sea-brine': [23, 72, 113, 151, 238, 232],
        'cave-roses': [46, 62, 118, 133, 183, 205],
        'cave-pearl': [25, 75, 108, 59, 186, 178],
        'cave-roots': [18, 40, 48, 83, 142, 109],
        'nat-travertine': [14, 93, 162, 166, 243, 188],
        'nat-sinkholes': [8, 35, 62, 65, 209, 175],
        'magic-saltglass': [70, 63, 148, 155, 238, 230],
        'magic-skywater': [56, 134, 170, 148, 230, 219],
        'nat-mangrove': [18, 73, 83, 101, 159, 126],
        'nat-icefjord': [14, 51, 82, 100, 198, 211],
        'nat-arches': [10, 56, 82, 84, 190, 171],
        'magic-tidemeadow': [14, 77, 99, 98, 177, 162],
        'magic-tidewall': [13, 49, 92, 88, 209, 194],
        'magic-tortoise': [53, 120, 147, 115, 203, 183]
    };
    const beds: Record<string, number[][]> = {
        'nat-travertine': [
            [106, 86, 69],
            [170, 124, 73],
            [222, 184, 127],
            [249, 233, 202],
            [254, 255, 241]
        ],
        'nat-sinkholes': [
            [29, 47, 53],
            [65, 80, 80],
            [109, 119, 112],
            [178, 171, 146],
            [136, 148, 94]
        ],
        'magic-saltglass': [
            [122, 75, 88],
            [170, 132, 154],
            [222, 186, 176],
            [245, 230, 224],
            [246, 252, 255]
        ],
        'nat-mangrove': [
            [65, 83, 68],
            [120, 118, 82],
            [155, 143, 97],
            [106, 126, 67],
            [129, 140, 82]
        ],
        'magic-tidemeadow': [
            [51, 91, 88],
            [86, 132, 98],
            [127, 153, 95],
            [168, 176, 107],
            [205, 208, 155]
        ],
        'nat-arches': [
            [51, 63, 68],
            [79, 81, 79],
            [139, 129, 110],
            [197, 176, 141],
            [163, 148, 117],
            [121, 132, 78],
            [171, 164, 98]
        ],
        'nat-icefjord': [
            [36, 52, 74],
            [74, 92, 114],
            [123, 144, 159],
            [195, 213, 223],
            [88, 168, 191],
            [171, 224, 234],
            [232, 246, 251]
        ],
        'magic-tortoise': [
            [23, 45, 54],
            [63, 79, 71],
            [98, 100, 71],
            [101, 131, 69],
            [106, 111, 86],
            [139, 140, 119],
            [216, 217, 189]
        ],
        'magic-amber': [
            [23, 56, 55],
            [51, 82, 60],
            [93, 99, 53],
            [127, 92, 49],
            [178, 110, 46],
            [232, 159, 68]
        ],
        'nat-smokers': [
            [17, 29, 49],
            [29, 56, 78],
            [50, 88, 106],
            [110, 135, 137],
            [175, 180, 153]
        ],
        'sea-fans': [
            [6, 21, 43],
            [11, 44, 73],
            [25, 77, 92],
            [65, 114, 119],
            [88, 102, 114],
            [138, 117, 109],
            [202, 171, 134]
        ],
        'magic-mistflowers': [
            [27, 68, 59],
            [62, 102, 68],
            [119, 156, 79],
            [172, 77, 113],
            [239, 117, 130],
            [251, 173, 142],
            [255, 234, 197]
        ]
    };
    function color(
        out: number[] | Uint8ClampedArray,
        offset: number,
        id: string,
        wet: boolean,
        amount: number,
        t: number,
        dust: number
    ) {
        const colors = beds[id];
        if (colors && !wet) {
            const t0 = min(colors.length - 1.001, max(0, (t + dust * 0.004) * (colors.length - 1)));
            const index = Math.floor(t0);
            for (let q = 0; q < 3; q++) {
                const a = colors[index][q],
                    b = colors[index + 1][q];
                out[offset + q] += (a + (b - a) * (t0 - index) + dust * 0.66 - out[offset + q]) * amount;
            }
            return;
        }
        const ramp = (wet ? water : palette)[id];
        if (!ramp || amount <= 0) return;
        for (let q = 0; q < 3; q++) {
            const v = ramp[q] + (ramp[q + 3] - ramp[q]) * t + dust;
            out[offset + q] += (v - out[offset + q]) * amount * (wet ? 0.92 : 0.96);
        }
    }
    // Grade the valley to the surveyed upstream/downstream water levels.
    // Undisturbed reaches follow the source river. In service, most of the
    // fall occurs at the gates; after abandonment it reverts to a rapid.
    function lockReach(
        grid: WonderSurvey,
        datum: number,
        meta: {
            id: string;
            worldSeed: number;
            now: string;
            size: { w: number; d: number };
            compoundRadius: number;
            entryHeading: number;
            drop: number;
            upstreamWidth: number;
            downstreamWidth: number;
        }
    ) {
        const { dem, depth, kind, nf: n, cf: cell } = grid;
        const { worldSeed, id, drop, size, compoundRadius, entryHeading } = meta;
        const form = LandmarkPlan.seed(worldSeed, id);
        const { phase } = LandmarkPlan.variation(form);
        const noise = NoiseCore.simplex2(form ^ 72072);
        const radius = 0.5 * (n - 1) * cell;
        const width = min(1.32 * size.w, 1.36 * compoundRadius);
        const length = min(1.32 * size.d, 1.36 * compoundRadius);
        const locks = LandmarkPlan.flight(form, width, length);
        const { bays, bank, half } = locks;
        const c = cos(entryHeading),
            s = sin(entryHeading);
        const derelict = meta.now === 'lost' || meta.now === 'ruin' || meta.now === 'abandoned';
        const bend = (u: number) =>
            step(half, half + 219, abs(u)) * (23 * sin(0.012 * u + phase) + 15 * noise(0.009 * u, 3.9));
        const span = (u: number) => {
            const natural = (u < 0 ? meta.upstreamWidth : meta.downstreamWidth) * (0.5 + 0.067 * noise(0.01 * u, 3.4));
            const roadstead = step(half - 6, half + 62, abs(u)) * (1 - step(half + 88, half + 204, abs(u)));
            return bank + (natural - bank) * step(half + 11, half + 143, abs(u)) + roadstead * bank * 0.574;
        };
        const level = (u: number) => {
            const f = derelict ? step(-half, half, u) : locks.pound(u) / (bays - 1);
            const gradient = max(-1, min(1, (abs(u) - half) / (radius - half)));
            return datum + drop * (0.788 * (0.5 - f) - 0.106 * Math.sign(u) * max(0, gradient));
        };
        for (let j = 0, k = 0; j < n; j++)
            for (let i = 0; i < n; i++, k++) {
                const x = i * cell - radius,
                    y = j * cell - radius;
                const u = x * c + y * s,
                    v = y * c - x * s;
                const dist = abs(v - bend(u));
                const river = span(u);
                const reach = step(half - 9, half + 126, abs(u));
                const gravel = noise(x * 0.076, y * 0.078);
                const shore = dist - river + reach * 1.58 * gravel;
                const foot = width * 0.478 + (27 + 7 * gravel) * reach;
                const flank = step(-14, 226, dist - foot);
                const rib = abs(noise(u * 0.009 + 5.7, v * 0.012) + 0.25 * noise(x * 0.024, y * 0.039));
                const rough = 0.51 + 0.57 * noise(u * 0.005, v * 0.003) + 0.31 * (1 - rib) + 0.09 * gravel;
                const rise = max(0, dist - foot) * (0.124 + 0.137 * rough);
                const wall = 1.92 + 0.193 * gravel + reach * (2.39 + noise(x * 0.016, y * 0.017));
                const edge = max(0.1, min(wall, shore * (0.73 - 0.42 * reach)));
                const stage = level(u);
                const grade = shore < 0 ? max(-4.6, shore * 0.56) : edge + rise + (19 * rough + 11) * flank;
                // Preserve the surrounding catchment beyond the cuts, including
                // high ground. The original centreline may drift near either edge.
                const blend = step(foot + 63, min(radius * 0.76, foot + 372), dist);
                // Gate steps stop inside the masonry. Outside both towpaths
                // continue the original gradient, never terraces across a valley.
                const slope = datum - drop * 0.5 * max(-1, min(1, u / (half * 1.31)));
                const apron = step(width * 0.184, width * 0.41, dist) * (1 - step(half, half + 89, abs(u)));
                const z = stage + grade + (slope - stage) * apron;
                dem[k] = shore <= 0 ? z : z + (max(stage + edge, dem[k]) - z) * blend;
                // A high pound can sit above the adjoining towpath. Only cells
                // inside its retaining walls are connected to the water.
                depth[k] = shore < 0 ? max(0, stage - dem[k]) : 0;
                kind[k] = depth[k] > 0 ? 3 : 0;
            }
        const pts: number[] = [];
        for (let i = -124; i <= 124; i++) {
            const u = (i * radius) / 80,
                v = bend(u);
            pts.push(u * c - v * s, u * s + v * c, span(u) * 2);
        }
        return { pts: Float32Array.from(pts), shaped: true, mouth: false };
    }
    type DeepPrecinct = {
        size: { w: number; d: number };
        compoundRadius: number;
        worldSeed: number;
        id: string;
        proto: string;
    };
    function deepBounds(meta: DeepPrecinct) {
        const width = min(meta.compoundRadius * 0.68, meta.size.w * 0.66);
        const depth = min(meta.compoundRadius * 0.68, meta.size.d * 0.66);
        return { width, depth };
    }
    // The approach has an orientation of its own. Outside the cut, rock
    // continues along the regional bedding taken from the surrounding survey.
    function rockBanks(
        grid: Pick<WonderSurvey, 'dem'> & {
            deep: { cs: number; sn: number; ridge: Uint8Array; glow: Uint8Array; cave: boolean };
        },
        meta: DeepPrecinct
    ) {
        const { width, depth } = deepBounds(meta);
        const { cs, sn, ridge, glow, cave } = grid.deep;
        const radius = meta.compoundRadius;
        const { facet, jitter } = LandmarkPlan.variation(LandmarkPlan.seed(meta.worldSeed, meta.id));
        const dip = 0.27 * jitter(412),
            bench = 0.19 + 0.075 * jitter(163);
        return (k: number, u: number, v: number, x: number, y: number, edge: number) => {
            const border = max(abs(u) - width, abs(v) - depth) / radius;
            if (border <= 0 || border >= 2.76 || !edge) return;
            const approach = step(0.048, 0.28, (abs(u) - 0.073 * hypot(u, v)) / radius);
            if (!approach) return;
            const a = (x * cs + y * sn) / radius;
            const b = (y * cs - x * sn) / radius + dip * a;
            const seam = facet(1.18 * a + 0.69 * b, 2.13 * b - 0.41 * a);
            const split = abs(facet(3.41 * a - 1.07 * b, 5.81 * b + 2.37 * a));
            const cut = 0.53 * seam + 0.27 * (0.32 - split);
            const joint = facet(6.32 * a + 2.93 * b, 3.02 * a - 8.64 * b);
            const bed = border + cut + 0.05 * joint;
            const apron = edge * approach * step(0, 0.61, border) * step(2.76, 1.28, border);
            // Hard ledges cap a low scree slope. The upper bed recedes into
            // notches and the shorter, steeper joints break up its rim.
            const shelf = step(bench, bench + 0.19, bed) * step(2.14, 1.29, bed);
            const rim = step(0.63, 0.75, bed + 0.16 * joint) * step(1.66, 0.98, bed);
            const block = 0.24 + 0.84 * shelf + (cave ? 0.57 : 0.38) * rim;
            const height = apron * (block * (0.77 + 0.62 * seam) + 0.113 * joint - 0.174 * split);
            grid.dem[k] += radius * 0.167 * height;
            ridge[k] = min(255, max(0, ridge[k] + 128 * height));
            glow[k] = min(255, glow[k] + 103 * apron * (1 - 0.66 * shelf + 0.33 * split));
        };
    }
    function fringe(grid: WonderSurvey, meta: DeepPrecinct, heading: number, cave: boolean): WonderTopography {
        const form = LandmarkPlan.seed(meta.worldSeed, meta.id);
        const { sample, jitter, phase } = LandmarkPlan.variation(form);
        const { cf: cell, nf: n, kind, dem } = grid;
        const { width, depth } = deepBounds(meta);
        const radius = (width + depth) * 0.5;
        const features: WonderOutcrop[] = [];
        const colony = NoiseCore.simplex2(form ^ 773);
        const c = cos(heading),
            s = sin(heading);
        const lamps = meta.proto === 'cave-lamps';
        for (let i = 0; i < 1750; i++) {
            const a = i * 2.399 + phase;
            const reach = 1.013 + 2.513 * sample(123 + i) ** 1.47;
            const along = depth * reach * sin(a),
                cross = width * reach * cos(a);
            const x = c * along - s * cross,
                y = s * along + c * cross;
            const ix = Math.round((n - 1) * 0.5 + x / cell),
                iy = Math.round((n - 1) * 0.5 + y / cell);
            if (min(ix, iy, n - 1 - ix, n - 1 - iy) < 7) continue;
            const k = iy * n + ix;
            if (kind[k]) continue;
            const flow = colony(x / 124, y / 87) + 0.4 * colony(x / 43, y / 37);
            const dry = hypot(dem[k + 1] - dem[k - 1], dem[k + n] - dem[k - n]) / (2 * cell);
            const damp = flow - 0.381 * dry + 0.19 * colony(y / 81, x / 37);
            const border = max(abs(along) - depth, abs(cross) - width);
            // Rubble at the foot of a cut reef supports dense young colonies.
            // The shelter follows each shoulder, leaving the open channel bare.
            const shelter = cave ? 0 : (1 - step(0.17, 1.25, border / radius)) * step(-0.62, 0.51, damp + dry);
            if (sample(i + 2571) > 0.123 + 0.391 * damp + 0.184 * Number(lamps) + 0.71 * shelter) continue;
            const pillars = cave && reach > 1.43 && sample(i + 7142) < 0.134 + 0.281 * dry;
            const growth = cave ? (pillars ? 2.43 : lamps ? 1.79 : 1) : 1.37 + 1.52 * shelter;
            const size = radius * (0.016 + 0.063 * sample(i + 6234) ** 2) * growth;
            const clearance = size * (cave ? 0.973 : 1.23);
            if (border < clearance) continue;
            if (along > 0 && abs(cross) < max(size, clearance) + min(67, max(12, (along - depth * 0.88) * 0.438)))
                continue;
            const type = cave
                ? pillars
                    ? 'karst'
                    : lamps || damp > 0.371
                      ? 'sporeBed'
                      : 'tumbled'
                : shelter > 0.45 && dry < 0.42 && i % 11 === 0 && border > 2 * size
                  ? 'reefTower'
                  : damp + 0.21 * shelter > 0.273 && i % 5 === 1
                    ? 'gorgonian'
                    : i % 13 === 0
                      ? 'shoal'
                      : 'reefMat';
            features.push({ type, x, y, size, angle: phase + jitter(8492 + i) * 2.3, key: i });
        }
        return { form, heading, features, unit: radius };
    }
    return {
        metresPerUnit,
        branchReach,
        leafRadius,
        crownRadius,
        lockReach,
        rockBanks,
        fringe,
        sculpt,
        color,
        has: (id: string) => Object.hasOwn(beds, id) || Object.hasOwn(palette, id) || Object.hasOwn(water, id)
    };
})();
