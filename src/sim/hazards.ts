/* 地理推演只读自然场。核算危险与场地条件，历史损失由历史层决定。 */
(function (
    G: typeof globalThis & {
        MagicCivil?: { trendAt(year: number, end: number, era: number): number };
        Soil?: {
            of(world: Pick<RegionalWorld, 'P' | 'Cl' | 'Hy' | 'Geo' | 'cfg'>): { fert: Uint8Array };
            cropResponse(fertility: number): number;
        };
    }
) {
    'use strict';
    const hazards = ['quake', 'tsunami', 'volcano', 'cyclone', 'flood', 'drought', 'blizzard', 'arcane'] as const;
    const eras: MaritimeEraKey[] = ['bronze', 'classical', 'medieval', 'sail', 'steam'];
    const unit = (x: number) => Math.max(0, Math.min(1, x));
    const byte = (x: number) => Math.round(255 * unit(x));
    const wrap = (x: number, w: number) => ((x % w) + w) % w;
    const latitude = (y: number, h: number) => Math.PI * (0.5 - (y + 0.5) / h);
    function channels<Key extends string, T>(keys: readonly Key[], create: () => T): Record<Key, T> {
        return Object.fromEntries(keys.map((k) => [k, create()])) as Record<Key, T>;
    }
    function grid(P: GeoInput['P'], radius: number) {
        const { W, H, cW, cH } = P;
        const km = (2 * Math.PI * radius) / W;
        const coarse = (i: number) => Math.floor((Math.floor(i / W) * cH) / H) * cW + Math.floor(((i % W) * cW) / W);
        const fine = (j: number) =>
            Math.floor(((Math.floor(j / cW) + 0.5) * H) / cH) * W + Math.floor((((j % cW) + 0.5) * W) / cW);
        const cell = (x: number, y: number) => Math.max(0, Math.min(H - 1, Math.floor(y))) * W + wrap(Math.floor(x), W);
        const dx = (a: number, b: number) => wrap((b % W) - (a % W) + W / 2, W) - W / 2;
        const distance = (a: number, b: number) => {
            const u = latitude(Math.floor(a / W), H),
                v = latitude(Math.floor(b / W), H);
            return (
                2 *
                radius *
                Math.asin(
                    Math.sqrt(
                        unit(
                            Math.sin((v - u) / 2) ** 2 +
                                Math.cos(u) * Math.cos(v) * Math.sin((dx(a, b) * Math.PI) / W) ** 2
                        )
                    )
                )
            );
        };
        return { coarse, fine, cell, km, dx, distance };
    }
    function endYear(cfg: GeoConfig) {
        return cfg.endYear || [3900, 4500, 5000][cfg.era || 0];
    }
    // 节点为第 0 年、每整十年及真实末年。按折线积分消除背景漂移。
    function climatePulse(cfg: GeoConfig, era: number): ClimatePulseSeries {
        const end = endYear(cfg),
            n = Math.ceil(end / 10) + 1;
        const rnd = G.NoiseCore.mulberry32(cfg.seed ^ 0x1d283fc);
        const series = () => {
            const out = new Float32Array(n);
            for (const period of [1250, 530, 175, 75]) {
                const phase = 2 * Math.PI * rnd(),
                    scale = period * (0.78 + 0.45 * rnd());
                for (let i = 0; i < n; i++)
                    out[i] += (period / 1250) ** 0.55 * Math.sin(phase + (2 * Math.PI * Math.min(end, i * 10)) / scale);
            }
            let sum = 0;
            for (let i = 1; i < n; i++) sum += (out[i] + out[i - 1]) * 0.5 * Math.min(10, end - (i - 1) * 10);
            return out.map((v) => v - sum / end);
        };
        const magicTrend = Float32Array.from({ length: n }, (_, i) =>
            cfg.magic?.enabled ? (G.MagicCivil?.trendAt(Math.min(i * 10, end), end, era) ?? 1) : 0
        );
        // 火山冬是历史冲击，静态阶段不虚构已发生的事件。
        return { endYear: end, dT: series(), dMoisture: series(), magicTrend, volcanicShock: new Float32Array(n) };
    }
    function pulseAt(p: ClimatePulseSeries, year: number) {
        const y = Math.max(0, Math.min(p.endYear, year)),
            i = Math.min(p.dT.length - 2, Math.floor(y / 10));
        const t = (y - i * 10) / Math.min(10, p.endYear - i * 10);
        const at = (a: Float32Array) => a[i] + (a[i + 1] - a[i]) * t;
        return {
            dT: at(p.dT),
            dMoisture: at(p.dMoisture),
            volcanicShock: at(p.volcanicShock),
            magicTrend: at(p.magicTrend)
        };
    }
    // 先对四季独立计算灰羽，再平均落灰量。反向季风不能彼此抵消成静风。
    function ashFall(
        K: GeoInput['K'],
        j: number,
        x: number,
        y: number,
        strength: number,
        cellKm: number,
        cW: number,
        cH: number,
        field: Uint8Array
    ) {
        const range = Math.min(12, Math.ceil(560 / cellKm));
        const winds = [];
        for (let k = 0; k < 4; k++) {
            const east = K.U?.[k][j] || 0,
                north = K.V?.[k][j] || 0;
            const speed = Math.hypot(east, north);
            winds.push({ u: east / (speed || 1), v: north / (speed || 1), speed });
        }
        for (let dy = -range; dy <= range; dy++) {
            if (y + dy < 0 || y + dy >= cH) continue;
            const cos = Math.cos(latitude(y + dy * 0.5, cH));
            const width = Math.min(Math.floor(cW / 2), 2 * range, Math.ceil(range / cos));
            for (let dx = -width; dx <= width; dx++) {
                const east = dx * cos * cellKm,
                    north = -dy * cellKm;
                const r2 = east * east + north * north;
                if (r2 > 560 ** 2) continue;
                let ash = 0;
                for (const { u, v, speed } of winds) {
                    const along = east * u + north * v,
                        cross = east * v - north * u;
                    const reach = along < 0 ? 85 : Math.min(290, 110 + 22 * speed);
                    const decay = speed < 0.5 ? r2 / 110 ** 2 : (along / reach) ** 2 + (cross / 100) ** 2;
                    ash += Math.exp(-decay);
                }
                const t = (y + dy) * cW + wrap(x + dx, cW);
                field[t] = Math.max(field[t], byte((strength * ash) / 4));
            }
        }
    }

    // 风场正向为东、北。弱风时保留向西（逆转星球向东）和向极漂移。
    function steering(K: GeoInput['K'], j: number, season: number, north: boolean, retro: boolean) {
        const u = K.U?.[season]?.[j] || 0,
            v = K.V?.[season]?.[j] || 0;
        const drift = Math.max(0, 1 - Math.hypot(u, v) / 3);
        return [u + drift * (retro ? 2 : -2), v + (north ? 1 : -1) * 0.7];
    }
    function cycloneTracks(
        w: GeoInput,
        cfg: GeoConfig,
        s: GeoWorldData['surface'],
        cellKm: number,
        low: Uint8Array,
        warm: Uint8Array,
        field: Uint8Array
    ) {
        const { P, K } = w,
            { cW, cH, elev } = P,
            C = cW * cH;
        const { fine } = grid(P, cfg.radius);
        const visited = new Uint32Array(C);
        const steps = Math.min(64, cW, Math.ceil(3400 / cellKm));
        const water = (x: number, y: number) => s.marineClass[fine(y * cW + wrap(x, cW))] !== 0;
        for (let source = 0; source < warm.length; source++) {
            if (!warm[source]) continue;
            const season = Math.floor(source / C),
                j = source % C;
            let x = j % cW,
                y = Math.floor(j / cW),
                power = 0,
                landfall = false;
            const start = (Math.abs(latitude(y, cH)) * 180) / Math.PI;
            if (start < 5 || start > 28) continue;
            for (let k = 0; k < steps; k++) {
                const row = Math.round(y),
                    col = Math.round(x);
                if (row < 0 || row >= cH) break;
                const lat = latitude(row, cH);
                if (Math.abs(lat) > Math.PI / 3) break;
                const t = row * cW + wrap(col, cW);
                if (visited[t] === source + 1) break;
                visited[t] = source + 1;
                const [east, north] = steering(K, t, season, lat > 0, !!cfg.retro);
                const u = east / Math.cos(lat),
                    scale = Math.max(Math.abs(u), Math.abs(north));
                if (scale < 0.01) break;
                const km = (cellKm * Math.hypot(east, north)) / scale;
                const i = fine(t);
                if (s.marineClass[i]) {
                    // 沿实际路径积累暖海距离，冷海衰减，越陆后不带着原有强度重新生成。
                    const heat = landfall ? 0 : warm[season * C + t] / 255;
                    power = Math.min(1, power * Math.exp((-km * (1 - heat)) / 370) + (heat * km) / 1350);
                } else {
                    landfall = true;
                    power *= Math.exp(-km / 310 - 1.9 * unit(elev[i] / 1500));
                }
                field[t] = Math.max(field[t], byte(power * (0.9 + low[t] / 1500)));
                if (power < 0.025 && landfall) break;
                x += u / scale;
                y -= north / scale;
                const nextX = Math.round(x),
                    nextY = Math.round(y);
                if (nextY < 0 || nextY >= cH) break;
                // 两侧都是陆地时，气旋不能借对角水格穿越狭窄地峡。
                if (
                    s.marineClass[i] &&
                    col !== nextX &&
                    row !== nextY &&
                    water(nextX, nextY) &&
                    !water(nextX, row) &&
                    !water(col, nextY)
                )
                    break;
            }
        }
    }

    function connected(Hy: GeoInput['Hy'], marine: Uint8Array, a: number, b: number) {
        if (b < 0 || b >= marine.length || a === b || marine[b] || Hy.lake?.[b]) return false;
        const from = Hy.basinId?.[a],
            to = Hy.basinId?.[b];
        return !from || !to || from === to;
    }
    function floodplains(
        w: GeoInput,
        cfg: GeoConfig,
        s: GeoWorldData['surface'],
        seasonal: Float32Array,
        field: Uint8Array
    ) {
        const { P, Hy } = w,
            { elev, W } = P,
            { flood, marineClass } = s;
        const { coarse, km, dx } = grid(P, cfg.radius);
        const { rivers, down } = Hy;
        const channel = new Uint8Array(elev.length);
        for (let i = 0; i < elev.length; i++) {
            if (flood[i]) channel[i] = byte((flood[i] / 255) * seasonal[coarse(i)]);
        }
        if (rivers) {
            const { cells, pts } = rivers;
            for (let k = 0; k < cells.length; k++) {
                const i = cells[k],
                    q = pts[k * 7 + 2];
                if (i < 0 || !(elev[i] > 0) || marineClass[i] || Hy.lake?.[i] || !(q > 0)) continue;
                let peak = q;
                if (!Hy.annualOnly) for (let a = 3; a < 7; a++) peak = Math.max(peak, pts[k * 7 + a]);
                const size = Math.log1p(q / Math.max(0.1, Hy.qth || 1)) / 5;
                const surge = 0.75 + 0.28 * (peak / q - 1);
                channel[i] = Math.max(channel[i], byte(size * surge));
            }
        }
        // 静态洪泛带只沿汇流方向寻找最近河床。跨越的最高地面控制漫溢，低洼地不可隔堤借水。
        // 只读河道源，避免把已漫溢格再次视作河床，结果与遍历顺序无关。
        const steps = Math.min(6, Math.max(1, Math.ceil(65 / km)));
        for (let i = 0; i < elev.length; i++) {
            if (!(elev[i] > 0) || marineClass[i] || Hy.lake?.[i]) continue;
            let strength = channel[i];
            if (down && strength < 255) {
                let a = i,
                    high = elev[i],
                    distance = 0;
                for (let k = 0; k < steps; k++) {
                    const b = down[a];
                    if (!connected(Hy, marineClass, a, b)) break;
                    const y = Math.floor(a / W);
                    distance += km * Math.hypot(dx(a, b) * Math.cos(latitude(y, P.H)), Math.floor(b / W) - y);
                    if (channel[b]) {
                        const rise = Math.max(0, high - elev[b]);
                        const bank = 5 + (24 * channel[b]) / 255;
                        const spill = unit(1 - rise / bank) * Math.exp(-distance / (14 + (30 * channel[b]) / 255));
                        strength = Math.max(strength, Math.round(channel[b] * spill));
                        break;
                    }
                    high = Math.max(high, elev[b]);
                    a = b;
                }
            }
            flood[i] = strength;
            if (strength) {
                const j = coarse(i);
                field[j] = Math.max(field[j], strength);
            }
        }
    }
    function danger(w: GeoInput, cfg: GeoConfig, s: GeoWorldData['surface'], tect: GeoTectonics, gw: Uint8Array) {
        const { P, K, Cl, Hy, M } = w,
            { cW, cH, elev } = P,
            C = cW * cH;
        const { coarse, fine } = grid(P, cfg.radius);
        const h = channels(hazards, () => new Uint8Array(C));
        const low = new Uint8Array(C),
            warm = new Uint8Array(C * 4),
            seasonality = new Float32Array(C);
        const rnd = G.NoiseCore.mulberry32(cfg.seed ^ 0x64f8a1);
        // 保留小岛、海岸低地和支流的局部极大值。海盆传播只通过水格。
        for (let i = 0; i < elev.length; i++) {
            const j = coarse(i);
            if (s.marineClass[i] || Hy.lake?.[i] || !(elev[i] > 0)) continue;
            if (elev[i] < 25) low[j] = Math.max(low[j], byte(1 - elev[i] / 30));
            const q = (Hy.q?.[i] || 0) / Math.max(0.1, Hy.qth || 1);
            if (q > 0.2) {
                s.flood[i] = byte((Math.log1p(q) / 5) * (0.6 + 0.4 * unit(Cl.Pann[i] / 1500)));
                h.flood[j] = Math.max(h.flood[j], s.flood[i]);
            }
        }
        const cellKm = K.cellKm || (2 * Math.PI * cfg.radius) / cW;
        for (let j = 0; j < C; j++) {
            const i = fine(j),
                x = j % cW,
                y = Math.floor(j / cW);
            let wind = 0,
                minT = Infinity,
                maxRain = 0,
                moist = 0;
            for (let k = 0; k < 4; k++) {
                const a = K.U?.[k][j] || 0,
                    b = K.V?.[k][j] || 0;
                const temp = K.T0?.[k][j] ?? Cl.Tann[i];
                const p = K.Ps?.[k][j] ?? Cl.Pann[i] / 4;
                wind = Math.max(wind, Math.hypot(a, b));
                minT = Math.min(minT, temp - 0.0065 * Math.max(0, elev[i]));
                if (s.marineClass[i]) warm[k * C + j] = byte((temp + (K.anomaly?.[j] || 0) * 0.2 - 24) / 4);
                moist += p;
                maxRain = Math.max(maxRain, p);
            }
            const shake = (tect.strength[j] / 255) * [0, 1, 0.38, 0.78][tect.boundary[j]];
            const variation = 0.83 + 0.34 * rnd();
            h.quake[j] = byte((0.018 + 0.93 * shake) * variation);
            const deficit = unit(1 - moist / Math.max(220, 520 + Cl.Tann[i] * 38));
            const seasonal = unit((maxRain / Math.max(1, moist) - 0.25) * 1.6);
            const storage = s.regolithAndConfidence[i] & 1 ? 0.24 : (s.rockDisplay[i] & 15) === 6 ? 0.04 : 0.13;
            const buffer = Math.min(0.85, storage + (0.44 * gw[j]) / 255 + (0.23 * h.flood[j]) / 255);
            h.drought[j] = byte((deficit + 0.44 * seasonal) * (1 - buffer) * variation);
            seasonality[j] = (0.87 + seasonal * 0.5) * variation;
            const winter = unit((-minT - 2) / 25);
            h.blizzard[j] = byte(
                winter *
                    (0.4 + 0.6 * unit(wind / 12)) *
                    (0.4 + 0.6 * unit((Cl.snow?.[i] || 0) / 120 + moist / 850)) *
                    variation
            );
            if (cfg.magic?.enabled && M) {
                const zone = M.surface?.zone[i] || M.regions?.[j] || 0;
                h.arcane[j] = byte(((M.mana?.[j] || 0) * 0.004 + ([3, 6, 7].includes(zone) ? 0.56 : 0)) * variation);
            }
            const activity = tect.volcanic[j] / 255;
            if (activity > 0) ashFall(K, j, x, y, activity * variation, cellKm, cW, cH, h.volcano);
        }
        for (let j = 0; j < C; j++) {
            const i = fine(j),
                x = j % cW,
                y = Math.floor(j / cW);
            if (tect.boundary[j] === 1 && tect.polarity[j] !== 3 && tect.strength[j] > 120 && s.marineClass[i]) {
                // 射线在首个陆障终止。对大洋彼岸按传播距离和近岸陆架衰减。
                for (let d = 0; d < 24; d++) {
                    const a = (d * Math.PI) / 12;
                    for (let r = 1; r <= Math.min(160, 10000 / cellKm); r++) {
                        const yy = y + Math.round(r * Math.sin(a));
                        if (yy < 0 || yy >= cH) break;
                        const t = yy * cW + wrap(x + Math.round(r * Math.cos(a)), cW);
                        if (low[t])
                            h.tsunami[t] = Math.max(
                                h.tsunami[t],
                                Math.round(
                                    (tect.strength[j] * (0.7 + 0.3 * unit(1 + elev[fine(t)] / 1500))) /
                                        (1 + (r * cellKm) / 4500)
                                )
                            );
                        if (!s.marineClass[fine(t)]) break;
                    }
                }
            }
        }
        cycloneTracks(w, cfg, s, cellKm, low, warm, h.cyclone);
        floodplains(w, cfg, s, seasonality, h.flood.fill(0));
        const risk = cfg.geoMods?.['geo.hazard'] ?? 1;
        if (risk !== 1) {
            for (const field of [s.flood, ...hazards.map((k) => h[k])]) {
                for (let j = 0; j < field.length; j++) field[j] = Math.min(255, Math.round(field[j] * risk));
            }
        }
        return h;
    }

    // 从任意四邻接陆块的首格编号。队列使用扫描线区间，不再常驻另一张索引图。
    function labelLand(P: GeoInput['P'], Hy: GeoInput['Hy']) {
        const { W, H, elev } = P,
            labels = new Int32Array(W * H);
        const land = (i: number) => elev[i] > 0 && !Hy.lake?.[i] && !P.terrainImport?.lakes?.[i] && !P.editedLakes?.[i];
        const stack: number[] = [];
        let id = 0;
        for (let i = 0; i < labels.length; i++) {
            if (labels[i] || !land(i)) continue;
            id++;
            stack.push(i);
            while (stack.length) {
                const a = stack.pop()!;
                if (labels[a]) continue;
                const base = a - (a % W);
                let x = a % W;
                for (let k = 1; k < W; k++) {
                    const prev = base + wrap(x - 1, W);
                    if (labels[prev] || !land(prev)) break;
                    x = prev % W;
                }
                let above = false,
                    below = false;
                for (let k = 0; k < W; k++) {
                    const j = base + ((x + k) % W);
                    if (labels[j] || !land(j)) break;
                    labels[j] = id;
                    const up = j >= W && !labels[j - W] && land(j - W),
                        down = j + W < W * H && !labels[j + W] && land(j + W);
                    if (up && !above) stack.push(j - W);
                    if (down && !below) stack.push(j + W);
                    above = up;
                    below = down;
                }
            }
        }
        return labels;
    }
    type Passage = { a: number; b: number; km: number; depth: number; cost: number; bridge: number };
    type Cut = { a: number; b: number; saddle: number; rise: number; length: number; kind: number; saving: number };
    function barriers(w: GeoInput, cfg: GeoConfig, marine: Uint8Array) {
        const { P, Hy } = w,
            { W, H, elev } = P,
            { distance, km } = grid(P, cfg.radius);
        const labels = labelLand(P, Hy);
        const best = new Map<number, Passage>();
        const cuts: Cut[] = [];
        // 海峡宽度取最短岸间距。海槛取可选穿越剖面中最浅的一条的最深点。
        function scan(start: number, dx: number, dy: number, n: number) {
            let prior = -1,
                depth = 0,
                water = -1,
                rise = 0,
                saddle = -1,
                basin = -1,
                pass = -1,
                high = -Infinity;
            const x = start % W,
                y = Math.floor(start / W);
            for (let k = 0; k < n; k++) {
                const i = (y + dy * k) * W + wrap(x + k * dx, W);
                const land = labels[i];
                if (land) {
                    if (prior >= 0 && labels[prior] !== land) {
                        const a = Math.min(labels[prior], land),
                            b = Math.max(labels[prior], land),
                            key = a * labels.length + b;
                        const width = distance(i, prior),
                            prev = best.get(key);
                        const bridge = unit((160 + depth) / 90);
                        const cost =
                            width * (1 - 0.9 * bridge) +
                            Math.min(900, -depth * 0.36) +
                            Math.abs(w.Cl.Tann[prior] - w.Cl.Tann[i]) * 3;
                        if (!prev) best.set(key, { a, b, km: width, depth, cost, bridge });
                        else {
                            prev.km = Math.min(prev.km, width);
                            prev.cost = Math.min(prev.cost, cost);
                            if ((width < 450 || width <= prev.km) && depth > prev.depth) {
                                prev.depth = depth;
                                prev.bridge = bridge;
                            }
                        }
                    }
                    prior = i;
                    depth = 0;
                    if (elev[i] > rise) {
                        rise = elev[i];
                        saddle = i;
                    }
                    if (elev[i] > high) {
                        high = elev[i];
                        pass = i;
                    }
                    if ((Hy.q?.[i] || 0) >= (Hy.qth || 1)) {
                        if (
                            basin >= 0 &&
                            Hy.basinId?.[i] &&
                            Hy.basinId[basin] &&
                            Hy.basinId[basin] !== Hy.basinId[i] &&
                            pass !== i &&
                            pass !== basin
                        ) {
                            const length = distance(i, basin),
                                dh = high - Math.min(elev[i], elev[basin]);
                            if (length <= 240 && dh < 220)
                                cuts.push({ a: basin, b: i, saddle: pass, rise: dh, length, kind: 1, saving: 0 });
                        }
                        basin = i;
                        pass = i;
                        high = elev[i];
                    }
                } else {
                    if (!marine[i]) {
                        prior = -1;
                        water = -1;
                    } else {
                        depth = Math.min(depth, elev[i]);
                        if (water >= 0 && saddle >= 0 && rise <= 160) {
                            const length = distance(i, water);
                            if (length <= 260) cuts.push({ a: water, b: i, saddle, rise, length, kind: 0, saving: 0 });
                        }
                        water = i;
                    }
                    basin = -1;
                    high = -Infinity;
                    rise = 0;
                    saddle = -1;
                }
            }
        }
        for (let y = 0; y < H; y++) {
            // 经向扫描从海岸前一格开始再绕回岸上，以免漏掉第一个地峡或跨接缝海峡。
            let x = 0;
            while (x < W && (!labels[y * W + x] || labels[y * W + wrap(x - 1, W)])) x++;
            if (x < W) scan(y * W + wrap(x - 1, W), 1, 0, W + 2);
            else if (labels[y * W]) scan(y * W, 1, 0, W + 1);
        }
        for (let x = 0; x < W; x++) {
            scan(x, 0, 1, H);
            scan(x, 1, 1, H);
            scan(x, -1, 1, H);
        }
        // 每陆块保留最小扩散阻力的四条通道，兼顾孤岛和大陆近邻。
        const degree = new Map<number, number>();
        const edges = [...best.values()]
            .sort((a, b) => a.cost - b.cost)
            .filter((e) => {
                const a = degree.get(e.a) || 0,
                    b = degree.get(e.b) || 0;
                if (a >= 4 && b >= 4) return false;
                degree.set(e.a, a + 1);
                degree.set(e.b, b + 1);
                return true;
            });
        const isolation: BiogeographyIsolationEdges = {
            fromLandmass: Uint32Array.from(edges, (e) => e.a),
            toLandmass: Uint32Array.from(edges, (e) => e.b),
            straitWidthKm: Float32Array.from(edges, (e) => e.km),
            sillDepthM: Float32Array.from(edges, (e) => e.depth),
            landBridgePotential: Float32Array.from(edges, (e) => e.bridge),
            isolationCost: Float32Array.from(edges, (e) => e.cost)
        };
        const selected: Cut[] = [];
        const visited = new Map<number, number>();
        const usable = (i: number, kind: number) =>
            kind ? (Hy.q?.[i] || 0) >= (Hy.qth || 1) || !!marine[i] : !!marine[i];
        // 沿可用水道做局地绕行搜索。超出搜索半径的收益只记已搜索的下界。
        function detour(c: Cut) {
            visited.clear();
            visited.set(c.a, 0);
            const queue = [c.a];
            for (let k = 0; k < queue.length && k < 8000; k++) {
                const i = queue[k],
                    x = i % W,
                    y = Math.floor(i / W);
                const d = visited.get(i) ?? 0;
                if (i === c.b || d >= 1600) return d;
                for (let j = 0; j < 4; j++) {
                    const b = j < 2 ? i - x + wrap(x + (j ? 1 : -1), W) : i + (j === 2 ? -W : W);
                    if (b < 0 || b >= W * H || visited.has(b) || !usable(b, c.kind)) continue;
                    visited.set(b, d + km * (j < 2 ? Math.cos(latitude(y, H)) : 1));
                    queue.push(b);
                }
            }
            return queue.length > 8000 ? (visited.get(queue[7999]) ?? 0) : 1600;
        }
        for (const c of cuts.sort((a, b) => a.length * (10 + a.rise) - b.length * (10 + b.rise))) {
            if (selected.some((v) => distance(c.saddle, v.saddle) < Math.max(100, 2 * km))) continue;
            c.saving = Math.max(0, detour(c) - c.length);
            if (c.saving > c.length * 0.3) selected.push(c);
            if (selected.length === 128) break;
        }
        const canals: CanalCandidateTable = {
            count: selected.length,
            fromCell: Int32Array.from(selected, (c) => c.a),
            toCell: Int32Array.from(selected, (c) => c.b),
            saddleCell: Int32Array.from(selected, (c) => c.saddle),
            riseM: Float32Array.from(selected, (c) => c.rise),
            cutKm: Float32Array.from(selected, (c) => c.length),
            savedKm: Float32Array.from(selected, (c) => c.saving),
            kind: Uint8Array.from(selected, (c) => c.kind),
            earthworkClass: Uint8Array.from(selected, (c) =>
                Math.min(5, 1 + Math.floor(Math.log2(1 + (c.rise * c.length) / 500)))
            )
        };
        return { isolation, canals };
    }
    function buildWorldGeo(w: GeoInput, cfg: GeoConfig, unchanged?: GeoWorldData): GeoWorldData {
        const { W, H, cW, cH } = w.P;
        const { rockDisplay, regolithAndConfidence, res, belts, deposits, tectonics, tectonicMode } = G.Geology.build(
            w,
            cfg
        );
        // 仅改语义时，四季温度数组已释放。复用海冰与港池，含水层独立复制以便回滚。
        const { marineClass, coastAndAquifer, ports, iceMonthMask, upwSeason } = unchanged
            ? {
                  marineClass: unchanged.surface.marineClass,
                  coastAndAquifer: unchanged.surface.coastAndAquifer.slice(),
                  ports: unchanged.ports,
                  iceMonthMask: unchanged.coarse.iceMonthMask,
                  upwSeason: unchanged.coarse.upwSeason
              }
            : G.Ocean.build(w, cfg, tectonics);
        const surface = {
            rockDisplay,
            regolithAndConfidence,
            marineClass,
            coastAndAquifer,
            flood: new Uint8Array(W * H)
        };
        const { rivers, springs, gwRecharge, gwSalinity, gwDepthClass } = G.HydroRegime.build(w, surface, cfg.geoMods);
        if (
            unchanged &&
            unchanged.rivers.topologyHash === rivers.topologyHash &&
            unchanged.rivers.iceMonthMask.length === rivers.iceMonthMask.length &&
            unchanged.rivers.auxMask.length === rivers.auxMask.length
        ) {
            rivers.iceMonthMask.set(unchanged.rivers.iceMonthMask);
            for (let r = 0; r < rivers.count; r++)
                rivers.auxMask[r] = (rivers.auxMask[r] & ~4) | (unchanged.rivers.auxMask[r] & 4);
        }
        const hazard = danger(w, cfg, surface, tectonics, gwRecharge);
        const pulse = unchanged?.pulse ?? climatePulse(cfg, w.M?.settings?.era || 0);
        return {
            schemaVersion: 4,
            geoV: cfg.geoV === 2 ? 2 : 1,
            rev: cfg.geoEditRev || 0,
            identity: {
                W,
                H,
                cW,
                cH,
                radius: cfg.radius,
                seed: cfg.seed,
                endYear: pulse.endYear,
                magicEnabled: !!cfg.magic?.enabled,
                magicTerrain: !!cfg.magic?.terrain,
                ...(cfg.geoMods ? { geoMods: JSON.stringify(cfg.geoMods) } : {}),
                tectonicMode
            },
            surface,
            coarse: { res, hazard, iceMonthMask, upwSeason, gwRecharge, gwSalinity, gwDepthClass },
            belts,
            deposits,
            ports,
            rivers,
            springs,
            pulse,
            ...(unchanged
                ? { isolation: unchanged.isolation, canals: unchanged.canals }
                : barriers(w, cfg, marineClass)),
            regionSummary: null,
            transport: null,
            dynamic: null
        };
    }
    function overlay(w: RegionalWorld, seed: number, hazardSeed: number, soloGeology: boolean, soloPlates = false) {
        const geo = w.Geo;
        const g = soloGeology ? G.Geology.build(w, { ...w.cfg, seed }) : null;
        let surface = g
            ? { ...geo.surface, rockDisplay: g.rockDisplay, regolithAndConfidence: g.regolithAndConfidence }
            : geo.surface;
        // D3 的独立种子只扰动风险估计，不动地质或历史。板块重摇则按新构造重建危险源。
        let hazard = geo.coarse.hazard;
        if (g && soloPlates) {
            surface = { ...surface, flood: new Uint8Array(w.P.W * w.P.H) };
            hazard = danger(w, { ...w.cfg, seed: hazardSeed }, surface, g.tectonics, geo.coarse.gwRecharge);
        } else if (hazardSeed !== w.cfg.seed) {
            const noise = G.NoiseCore.simplex3(hazardSeed),
                { cW, cH } = w.P;
            hazard = channels(hazards, () => new Uint8Array(cW * cH));
            for (let i = 0; i < cW * cH; i++) {
                const lat = latitude(Math.floor(i / cW), cH),
                    lon = (((i % cW) + 0.5) * Math.PI * 2) / cW;
                const x = Math.cos(lat) * Math.cos(lon) * 14,
                    y = Math.cos(lat) * Math.sin(lon) * 14,
                    z = Math.sin(lat) * 14;
                let offset = 0;
                for (const k of hazards)
                    hazard[k][i] = byte((geo.coarse.hazard[k][i] / 255) * (1 + 0.48 * noise(x, y, z + (offset += 17))));
            }
            const { coarse } = grid(w.P, w.cfg.radius);
            const flood = geo.surface.flood.map((v, i) => {
                if (!v) return 0;
                const j = coarse(i);
                return Math.round((v * hazard.flood[j]) / geo.coarse.hazard.flood[j]);
            });
            surface = { ...surface, flood };
        }
        return {
            ...geo,
            surface,
            coarse: { ...geo.coarse, hazard }
        };
    }

    function topology(R: GeoRegions) {
        let hash = 2166136261;
        const feed = (v: number) => {
            hash = Math.imul(hash ^ v, 16777619);
        };
        feed(R.nR);
        for (const id of R.regionOf) feed(id);
        for (const center of R.center) feed(center);
        for (const e of R.edges) {
            feed(e.a);
            feed(e.b);
            feed(Math.round(e.km * 100));
            feed(e.sea);
        }
        return (hash >>> 0).toString(36);
    }
    function emptySummary(R: GeoRegions): GeoRegionSummary {
        const n = R.nR + 1,
            f = () => new Float32Array(n),
            u = () => new Uint8Array(n),
            v = () => new Uint16Array(n);
        return {
            regionCount: R.nR,
            topologyHash: topology(R),
            dominantRock: u(),
            secondaryRock: u(),
            resPotential: channels(G.Geology.resources, f),
            shallowResShare: channels(G.Geology.resources, f),
            saltConcentration: f(),
            nearestAltSaltKm: f().fill(Infinity),
            riverRegime: u(),
            riverWetMask: v(),
            riverAuxMask: u(),
            meltShare: f(),
            sedimentRisk: f(),
            sustainableGwYield: f(),
            gwWellAccess: f(),
            irrigationRel: f(),
            floodplainShare: f(),
            arableSlopeShare: f(),
            gddBase5: v(),
            frostFreeMonths: u(),
            coldestMonthT: f(),
            growingSeasonMask: v(),
            wetSeasonMask: v(),
            seasonalWaterBalance: f(),
            landmassId: new Uint32Array(n),
            bioregionId: v(),
            endemicityPotential: f(),
            pasturePotential: f(),
            winterForage: f(),
            waterSpacingKm: f(),
            openTerrainShare: f(),
            primevalForest: f(),
            shipTimberPotential: f(),
            charcoalPotential: f(),
            forestRegenRate: f(),
            vectorHabitatPotential: f(),
            livestockDiseaseBarrier: f(),
            marineFishPotential: f(),
            bestPortId: new Int32Array(n).fill(-1),
            portCount: u(),
            iceMonthMask: v(),
            climateSens: f(),
            hazardFreq: channels(hazards, f),
            hazardExposure: channels(hazards, f)
        };
    }
    function regionGrid(w: RegionalWorld, R: GeoRegions) {
        const { W, H } = w.P,
            { W: sw, H: sh } = w.Cv.hist;
        const region = (i: number) =>
            R.regionOf[Math.floor((Math.floor(i / W) * sh) / H) * sw + Math.floor(((i % W) * sw) / W)] || 0;
        const center = (i: number) =>
            Math.floor(((Math.floor(i / sw) + 0.5) * H) / sh) * W + Math.floor((((i % sw) + 0.5) * W) / sw);
        return { region, center };
    }
    // 每次重推先在 History.core 重建地区，再立刻将取水口交给历史。只缓存推演所需的断面。
    const intakes = new WeakMap<GeoRegionSummary, GeoIntakes>();
    function summarizeForRegions(w: RegionalWorld, R: GeoRegions) {
        const { Geo: g, P, Cl, K, Hy } = w,
            { coarse: c, surface: s, ports, deposits: d, rivers: rv } = g;
        const { W, H, elev } = P,
            { region, center } = regionGrid(w, R),
            { coarse, distance, km } = grid(P, w.cfg.radius);
        // 复用农业潜力已生成的土壤图，在本次陆地遍历中汇总，避免再建一张人文网格。
        const soil = (w.cfg.soilV ?? 0) >= 1 ? G.Soil : undefined;
        const fertility = soil?.of({ P, Cl, Hy, Geo: g, cfg: w.cfg }).fert;
        const n = R.nR + 1,
            out = {
                ...emptySummary(R),
                drinkingAccess: new Float32Array(n),
                drinkingFlow: new Float32Array(n),
                ...(soil && { cropSoilFactor: new Float32Array(n) }),
                growingTemp: new Float32Array(n),
                latitude: new Float32Array(n),
                elevation: new Float32Array(n)
            },
            area = new Float64Array(n),
            rock = new Float32Array(n * 9);
        const t = new Float64Array(n * 4),
            p = new Float64Array(n * 4),
            water = new Float64Array(n);
        const cellAt = new Int32Array(n).fill(-1),
            channel = new Int32Array(n).fill(-1),
            wetland = new Float32Array(n),
            delta = new Float32Array(n);
        const supply = G.HydroRegime.waterAccess(g, Hy, K);
        const labels = labelLand(P, Hy);
        const masses = new Map<number, number>();
        const isolation = new Map<number, number>();
        for (let i = 0; i < g.isolation.fromLandmass.length; i++) {
            for (const id of [g.isolation.fromLandmass[i], g.isolation.toLandmass[i]])
                isolation.set(id, Math.min(isolation.get(id) ?? Infinity, g.isolation.isolationCost[i]));
        }
        for (let y = 0; y < H; y++) {
            const lat = latitude(y, H),
                weight = km * km * Math.cos(lat);
            for (let x = 0; x < W; x++) {
                const i = y * W + x,
                    r = region(i);
                if (!r) continue;
                if (s.marineClass[i]) {
                    out.marineFishPotential[r] = Math.max(out.marineFishPotential[r], (s.marineClass[i] >> 4) / 15);
                    continue;
                }
                if (!labels[i]) continue;
                const j = coarse(i);
                const z = elev[i],
                    rockId = s.rockDisplay[i] & 15;
                const slope =
                    Math.max(
                        Math.abs(elev[i - x + ((x + 1) % W)] - z),
                        Math.abs(elev[Math.min(i + W, W * H - 1)] - z)
                    ) /
                    (km * 1000);
                area[r] += weight;
                wetland[r] += weight * (Hy.wetland?.[i] ?? 0);
                delta[r] += weight * (Hy.deltaSoft?.[i] ?? 0);
                if (fertility && out.cropSoilFactor) out.cropSoilFactor[r] += weight * fertility[i];
                out.latitude[r] += weight * ((lat * 180) / Math.PI);
                out.elevation[r] += weight * z;
                rock[9 * r + rockId] += weight;
                const key = labels[i] * n + r;
                masses.set(key, (masses.get(key) || 0) + weight);
                const plain = !!(s.regolithAndConfidence[i] & 1);
                const well = supply.well(i),
                    spring = supply.spring(i),
                    drySupply = Math.max(well, spring);
                out.sustainableGwYield[r] += weight * supply.annualYield(i);
                if (well >= 0.12) out.gwWellAccess[r] += weight;
                const stream = unit((Hy.q?.[i] || 0) / Math.max(0.01, Hy.qth || 1));
                out.irrigationRel[r] += weight * supply.localWater(i);
                // 小河也能输沙。取陆上流量最大的断面，独立于通航门槛。
                if (Hy.q && Hy.q[i] > (Hy.q[channel[r]] ?? 0)) channel[r] = i;
                if (supply.refill(i)) water[r]++;
                if (supply.shore(i) & 4) out.riverAuxMask[r] |= 128;
                if (slope < 0.035 && z < 3500) {
                    out.arableSlopeShare[r] += weight;
                    if (s.flood[i] >= 16) out.floodplainShare[r] += weight;
                }
                const climate = unit((Cl.Tann[i] + 5) / 18),
                    wet = unit((Cl.Pann[i] - 175) / 1000);
                const forest = climate * wet * unit((4100 - z) / 1200);
                const grass = unit((Cl.Pann[i] - 90) / 370) * unit((Cl.Tann[i] + 12) / 16) * (1 - 0.83 * forest);
                out.pasturePotential[r] += weight * grass;
                out.openTerrainShare[r] += weight * (slope < 0.04 ? grass : 0);
                out.primevalForest[r] += weight * forest;
                out.shipTimberPotential[r] += weight * forest * unit((Cl.Pann[i] - 550) / 1000) * unit(1 - slope * 6);
                out.charcoalPotential[r] += weight * forest * (0.45 + 0.55 * climate);
                out.forestRegenRate[r] += weight * forest * (0.008 + 0.045 * climate);
                for (let k = 0; k < 4; k++) {
                    const temp = Cl.Ts?.[k][i] ?? K.T0?.[k][j];
                    t[4 * r + k] += weight * (temp == null ? Cl.Tann[i] : temp - 0.0065 * z);
                    p[4 * r + k] += weight * (Cl.Ps?.[k][i] ?? K.Ps?.[k][j] ?? Cl.Pann[i] / 4);
                }
                for (const k of hazards) {
                    const freq = (k === 'flood' ? s.flood[i] : c.hazard[k][j]) / 255;
                    const exposure =
                        k === 'quake'
                            ? plain
                                ? 1
                                : 0.44
                            : k === 'tsunami'
                              ? unit(1 - z / 25)
                              : k === 'volcano'
                                ? unit(0.45 + freq)
                                : k === 'cyclone'
                                  ? 0.34 + 0.66 * unit(1 - z / 80)
                                  : k === 'flood'
                                    ? freq
                                        ? unit((plain ? 0.68 : 0.33) + stream * 0.4 + 0.3 * freq - slope * 2)
                                        : 0
                                    : k === 'drought'
                                      ? 1 - drySupply
                                      : k === 'blizzard'
                                        ? unit(grass + 0.33)
                                        : g.identity.magicEnabled
                                          ? unit(freq + 0.2)
                                          : 0;
                    out.hazardFreq[k][r] += weight * freq;
                    out.hazardExposure[k][r] += weight * exposure;
                }
            }
        }
        // 聚落可从紧邻的岸边取水，散居人口只计本格。多个地点沿同一水系只计最大断面。
        function collect(r: number, site: number, reach: number) {
            const cell = center(site);
            const x = cell % W,
                y = Math.floor(cell / W);
            let access = 0;
            for (let dy = -1 - reach; dy <= reach; dy++) {
                const ny = y + dy;
                if (ny < 0 || ny >= H) continue;
                for (let dx = -1 - reach; dx <= reach; dx++) {
                    const j = ny * W + wrap(x + dx, W);
                    if (!labels[j] || s.marineClass[j]) continue;
                    const adjacent = dy < -1 || dy > 0 || dx < -1 || dx > 0;
                    if (adjacent && (km > 30 || Math.abs(elev[cell] - elev[j]) > 300)) continue;
                    const local = supply.drinking(j);
                    if (adjacent && !local.flow) continue;
                    access = Math.max(access, local.access * (adjacent ? 0.75 : 1));
                    if (local.flow > out.drinkingFlow[r]) {
                        out.drinkingFlow[r] = local.flow;
                        cellAt[r] = local.cell;
                    }
                }
            }
            return access;
        }
        const sites = new Uint32Array(n);
        for (const { cell } of w.Cv.hist.settlements) {
            const r = R.regionOf[cell];
            if (!r) continue;
            out.drinkingAccess[r] += collect(r, cell, 1);
            sites[r]++;
        }
        // 历史人口按 weight 落格，地区中心不靠水也可能有沿河居民。只按实际覆盖比例取水。
        const households = w.Cv.hist.weight,
            residents = new Float64Array(n),
            served = new Float64Array(n);
        if (households) {
            for (let cell = 0; cell < households.length; cell++) {
                const r = R.regionOf[cell];
                if (!r || !(households[cell] > 0)) continue;
                residents[r] += households[cell];
                served[r] += households[cell] * collect(r, cell, 0);
            }
        }
        const largest = new Float64Array(n);
        for (const [key, size] of masses) {
            const r = key % n;
            if (size > largest[r]) {
                largest[r] = size;
                out.landmassId[r] = Math.floor(key / n);
            }
        }
        const means = [
            wetland,
            delta,
            out.irrigationRel,
            out.gwWellAccess,
            out.floodplainShare,
            out.arableSlopeShare,
            out.openTerrainShare,
            out.pasturePotential,
            out.primevalForest,
            out.shipTimberPotential,
            out.charcoalPotential,
            out.forestRegenRate,
            ...Object.values(out.hazardFreq),
            ...Object.values(out.hazardExposure)
        ];
        const barriers = new Uint8Array(n);
        // 区中心兜底取水也会更新主取水口。先收齐地表径流，再与泉井合并静态额度。
        const flow = new Float32Array(n);
        const fishingArea = G.Ocean.fishingArea(g, w.cfg.era ?? 0, n, region);
        const iceMargin = new Map<number, Float32Array>();
        intakes.set(out, { cell: cellAt, flow, channel, wetland, delta, fishingArea, iceMargin });
        for (let r = 1; r < n; r++) {
            const a = area[r] || 1;
            if (soil && out.cropSoilFactor)
                out.cropSoilFactor[r] = soil.cropResponse(out.cropSoilFactor[r] / (255 * a));
            out.latitude[r] /= a;
            out.elevation[r] /= a;
            for (const arr of means) arr[r] = unit(arr[r] / a);
            const central = sites[r] ? out.drinkingAccess[r] / sites[r] : collect(r, R.center[r], 1);
            out.drinkingAccess[r] = Math.max(out.gwWellAccess[r], central, residents[r] ? served[r] / residents[r] : 0);
            // 地下水按可持续补给 400 mm/年归一，面积为 km²，换算与地表汇流一致。
            // 河湖可能由同一含水层补给，和泉井取较大值。
            flow[r] = out.drinkingFlow[r];
            out.drinkingFlow[r] = Math.max(out.drinkingFlow[r], out.sustainableGwYield[r] * 400 * 3.17e-5);
            for (let j = 1; j <= 8; j++) {
                if (rock[r * 9 + j] > rock[r * 9 + out.dominantRock[r]]) {
                    out.secondaryRock[r] = out.dominantRock[r];
                    out.dominantRock[r] = j;
                } else if (rock[r * 9 + j] > rock[r * 9 + out.secondaryRock[r]]) out.secondaryRock[r] = j;
            }
            let cold = Infinity,
                growingMonths = 0,
                growingHeat = 0,
                heat = 0,
                overlap = 0,
                wetHot = 0;
            for (let m = 0; m < 12; m++) {
                const season = wrap(m - 2, 12) / 3,
                    k = Math.floor(season),
                    f = season - k;
                const sample = (arr: Float64Array) => (arr[r * 4 + k] * (1 - f) + arr[r * 4 + ((k + 1) % 4)] * f) / a;
                const temp = sample(t),
                    rain = sample(p) / 3,
                    need = Math.max(12, 32 + 3 * temp);
                cold = Math.min(cold, temp);
                heat += (Math.max(0, temp - 5) * 365.2425) / 12;
                if (temp > 2) out.frostFreeMonths[r]++;
                if (rain >= need * 0.65) out.wetSeasonMask[r] |= 1 << m;
                if (temp > 5 && temp < 42) {
                    growingMonths++;
                    growingHeat += temp;
                    out.growingSeasonMask[r] |= 1 << m;
                    out.seasonalWaterBalance[r] += rain - need;
                    if (rain >= need * 0.65) overlap++;
                }
                if (temp > 18 && rain > 65) wetHot++;
            }
            out.gddBase5[r] = Math.min(65535, Math.round(heat));
            if (growingMonths) out.growingTemp[r] = growingHeat / growingMonths;
            out.coldestMonthT[r] = cold;
            out.winterForage[r] =
                out.pasturePotential[r] *
                (0.13 + 0.87 * unit((cold + 20) / 24)) *
                (1 - 0.65 * out.hazardFreq.blizzard[r]);
            if (water[r] > 0) out.riverAuxMask[r] |= 64; // 区内有枯季补水点，含河道外的湖岸、泉井
            out.waterSpacingKm[r] = Math.sqrt(a / (water[r] + 0.25));
            out.vectorHabitatPotential[r] = (wetHot / 12) * (0.58 + 0.42 * out.irrigationRel[r]);
            out.livestockDiseaseBarrier[r] =
                (wetHot / 12) * unit(0.33 + 2 * Math.min(out.pasturePotential[r], out.primevalForest[r]));
            const id = out.landmassId[r],
                barrier =
                    (cold < -18 ? 1 : 0) |
                    (out.hazardFreq.drought[r] > 0.63 ? 2 : 0) |
                    (elev[center(R.center[r])] > 2600 ? 4 : 0);
            barriers[r] = barrier;
            out.endemicityPotential[r] = unit((isolation.get(id) ?? 600) / 1250 + barrier / 20);
            out.climateSens[r] = unit(0.55 * (1 - overlap / 12) + 0.45 * (1 - out.irrigationRel[r]));
        }
        // 同一大陆上被沙漠、冰原或高山隔断的两片低地也要独立编号。
        const parent = Uint32Array.from({ length: n }, (_, i) => i);
        function root(r: number): number {
            while (parent[r] !== r) {
                parent[r] = parent[parent[r]];
                r = parent[r];
            }
            return r;
        }
        for (const { a, b, sea } of R.edges) {
            if (sea || out.landmassId[a] !== out.landmassId[b] || barriers[a] !== barriers[b]) continue;
            const left = root(a),
                right = root(b);
            parent[Math.max(left, right)] = Math.min(left, right);
        }
        let bio = 0;
        for (let r = 1; r < n; r++) {
            const first = root(r);
            out.bioregionId[r] = first === r ? ++bio : out.bioregionId[first];
        }
        const salt: number[] = [],
            total = new Float32Array(n);
        for (let i = 0; i < d.count; i++) {
            const r = (d.regionId[i] = region(d.headCell[i]));
            if (!r) continue;
            const k = G.Geology.resources[d.resource[i]],
                v = (d.grade[i] / 255) * d.reserveClass[i];
            out.resPotential[k][r] += v;
            if (d.depthClass[i] <= 1) out.shallowResShare[k][r] += v;
            if (k === 'salt') {
                salt.push(i);
                total[r] += v;
                out.saltConcentration[r] += v * v;
            }
        }
        for (let r = 1; r < n; r++) {
            for (const k of G.Geology.resources)
                if (out.resPotential[k][r]) out.shallowResShare[k][r] /= out.resPotential[k][r];
            if (total[r]) out.saltConcentration[r] /= total[r] ** 2;
            for (const i of salt)
                if (d.regionId[i] !== r)
                    out.nearestAltSaltKm[r] = Math.min(
                        out.nearestAltSaltKm[r],
                        distance(center(R.center[r]), d.headCell[i])
                    );
        }
        for (let i = 0; i < ports.count; i++) {
            const r = region(ports.cell[i]);
            if (!r) continue;
            out.portCount[r] = Math.min(255, out.portCount[r] + 1);
            out.marineFishPotential[r] = Math.max(
                out.marineFishPotential[r],
                (s.marineClass[ports.waterCell[i]] >> 4) / 15
            );
            if (out.bestPortId[r] < 0 || ports.score[out.bestPortId[r]] < ports.score[i]) {
                out.bestPortId[r] = i;
                out.iceMonthMask[r] = ports.iceMonthMask[i];
            }
        }
        const q = new Float32Array(n),
            channels = Hy.rivers;
        if (channels)
            for (let i = 0; i < rv.count; i++)
                for (let k = channels.offs[i]; k < channels.offs[i + 1]; k++) {
                    const r = region(channels.cells[k]);
                    if (!r) continue;
                    out.riverAuxMask[r] |= rv.auxMask[i];
                    if (channels.pts[k * 7 + 2] >= q[r]) {
                        q[r] = channels.pts[k * 7 + 2];
                        out.riverRegime[r] = rv.regime[i];
                        out.riverWetMask[r] = rv.wetMonthMask[i];
                        out.meltShare[r] = rv.meltShare[i];
                        out.sedimentRisk[r] = rv.sedimentLoad[i] / 255;
                    }
                }
        return { summary: out, transport: transport(w, R, out, supply, iceMargin) };
    }

    type Arc = {
        a: number;
        b: number;
        mode: number;
        path: number[];
        mask: number;
        depth: number;
        km: number;
        from: number;
        to: number;
        lake: boolean;
    };
    function transport(
        w: RegionalWorld,
        R: GeoRegions,
        summary: GeoRegionSummary,
        supply: GeoWaterAccess,
        iceMargin: Map<number, Float32Array>
    ): GeoTransportData {
        const { P, Hy, K, Geo: g } = w,
            { W, H, elev } = P,
            h = w.Cv.hist,
            { region, center } = regionGrid(w, R);
        const { cell, coarse, distance, dx } = grid(P, w.cfg.radius);
        // 道路线过人文格中心，泉眼可能在同格的另一侧。显式泉源按季判定，地表绿洲城保留常年储水。
        const refill = new Map<number, number>();
        const socialCell = (i: number) =>
            Math.floor((Math.floor(i / W) * h.H) / H) * h.W + Math.floor(((i % W) * h.W) / W);
        if (g.geoV >= 2) {
            for (const site of h.oasisSites ?? []) if (site.water == null) refill.set(site.cell, 15);
            for (let p = 0; p < g.springs.count; p++) {
                const i = g.springs.cell[p],
                    cell = socialCell(i);
                let mask = refill.get(cell) ?? 0;
                for (let s = 0; s < 4; s++) if (supply.spring(i, s) >= 0.08) mask |= 1 << s;
                refill.set(cell, mask);
            }
        }
        const edges = new Map<number, number>(),
            arcs: Arc[] = [];
        const key = (a: number, b: number) => Math.min(a, b) * (R.nR + 1) + Math.max(a, b);
        R.edges.forEach((e, i) => edges.set(key(e.a, e.b), i));
        function add(
            a: number,
            b: number,
            mode: number,
            path: number[],
            mask = 4095,
            depth = 0,
            km = 0,
            oneWay = false,
            lake = false
        ) {
            if (!a || !b || a === b || path.length < 2) return;
            const from = mode >= 4 && !lake ? summary.bestPortId[a] : -1,
                to = mode >= 4 && !lake ? summary.bestPortId[b] : -1;
            arcs.push({ a, b, mode, path, mask, depth, km, from, to, lake });
            if (!oneWay)
                arcs.push({
                    a: b,
                    b: a,
                    mode: mode === 2 ? 3 : mode,
                    path: path.slice().reverse(),
                    mask,
                    depth,
                    km,
                    from: to,
                    to: from,
                    lake
                });
        }
        // 沿社会网格已有陆路几何，按区块间实际通道去重，不把政治邻接距离当航程。
        const roads = new Map<number, number[]>();
        for (const road of h.roads || []) {
            let a = 0,
                start = 0;
            for (let k = 0; k < road.cells.length; k++) {
                const b = R.regionOf[road.cells[k]];
                if (a && b && a !== b) {
                    const id = key(a, b),
                        path = Array.from(road.cells.slice(start, k + 1), center);
                    if (!roads.has(id) || path.length < (roads.get(id)?.length || 0)) roads.set(id, path);
                }
                if (a !== b) start = k;
                a = b;
            }
        }
        for (const e of R.edges) {
            if (e.sea) continue;
            let path = roads.get(key(e.a, e.b));
            if (path && region(path[0]) !== e.a) path.reverse();
            const a = center(R.center[e.a]),
                b = center(R.center[e.b]);
            if (!path) {
                // 无道路时沿两中心测自然通行剖面，陆海隔断处不造陆桥。
                const x = dx(a, b),
                    y = Math.floor(b / W) - Math.floor(a / W),
                    m = Math.max(1, Math.abs(x), Math.abs(y));
                path = Array.from({ length: m + 1 }, (_, k) =>
                    cell((a % W) + 0.5 + (x * k) / m, Math.floor(a / W) + 0.5 + (y * k) / m)
                );
                if (path.some((i) => g.surface.marineClass[i] || Hy.lake?.[i])) continue;
            }
            const desert = path.some((i) => g.coarse.hazard.drought[coarse(i)] >= 160);
            add(e.a, e.b, desert ? 1 : 0, path);
        }
        const rv = Hy.rivers;
        if (rv)
            for (let s = 0; s < g.rivers.count; s++) {
                let start = rv.offs[s],
                    a = region(rv.cells[start]);
                for (let k = start + 1; k < rv.offs[s + 1]; k++) {
                    const b = region(rv.cells[k]);
                    if (!b || a === b) continue;
                    const depth = 0.25 * Math.pow(Math.max(0, rv.pts[start * 7 + 2]), 0.36);
                    if (a && depth > 0.35)
                        add(
                            a,
                            b,
                            2,
                            Array.from(rv.cells.subarray(start, k + 1)),
                            g.rivers.wetMonthMask[s] & ~g.rivers.iceMonthMask[s],
                            depth
                        );
                    start = k;
                    a = b;
                }
            }
        // seaLanes 已经保留去返双轨。按每条航线有向发布，不用 R.edges 去重。
        const temperatures = G.Ocean.iceMargins(w);
        for (const lane of h.seaLanes || []) {
            const a = R.regionOf[h.settlements[lane.sa]?.cell],
                b = R.regionOf[h.settlements[lane.sb]?.cell];
            const path: number[] = [];
            for (const line of lane.lines)
                for (let k = 0; k + 1 < line.length; k += 2) {
                    const i = cell(line[k], line[k + 1]);
                    if (path[path.length - 1] !== i) path.push(i);
                }
            if (!path.length || !a || !b) continue;
            // 湖航不借用同区块海港的冰期、潮汐水深与大洋风流。
            if (g.geoV >= 2 && lane.flow === 'lake') {
                add(a, b, 4, path, 4095, 1, lane.km, lane.oneWay, true);
                continue;
            }
            let mask = 4095,
                depth = Infinity;
            const margin = new Float32Array(12).fill(Infinity);
            // 每月取全线最冷断面。港池以外的引航水道若标明封冻，缺少对应测点时仍保留原限制。
            function observe(i: number) {
                const local = temperatures(coarse(i));
                for (let m = 0; m < 12; m++) margin[m] = Math.min(margin[m], local[m]);
            }
            for (const port of [summary.bestPortId[a], summary.bestPortId[b]])
                if (port >= 0) {
                    const sea = g.ports.waterCell[port];
                    observe(sea);
                    const approach = g.ports.iceMonthMask[port] & ~g.coarse.iceMonthMask[coarse(sea)];
                    for (let m = 0; m < 12; m++) if (approach & (1 << m)) margin[m] = -Infinity;
                    mask &= ~g.ports.iceMonthMask[port];
                    depth = Math.min(depth, g.ports.channelDepthM[port]);
                }
            for (const i of path)
                if (g.surface.marineClass[i] || Hy.lake?.[i]) {
                    if (g.surface.marineClass[i]) observe(i);
                    mask &= ~g.coarse.iceMonthMask[coarse(i)];
                    if (elev[i] < 0) depth = Math.min(depth, -elev[i]);
                }
            const start = arcs.length;
            add(a, b, lane.sheltered ? 4 : 5, path, mask, Number.isFinite(depth) ? depth : 1, lane.km, lane.oneWay);
            // 单向和双向航时可不同，结冰窗口共用。额外的人工禁航月份不受升温影响。
            for (let m = 0; m < 12; m++) {
                const open = !!(mask & (1 << m)),
                    predicted = margin[m] >= 0;
                if (open !== predicted) margin[m] = open ? Infinity : -Infinity;
            }
            for (let id = start; id < arcs.length; id++) iceMargin.set(id, margin);
        }
        const n = arcs.length,
            f = () => new Float32Array(n);
        const result: GeoTransportData = {
            arcCount: n,
            fromRegion: Uint32Array.from(arcs, (e) => e.a),
            toRegion: Uint32Array.from(arcs, (e) => e.b),
            fromPort: Int32Array.from(arcs, (e) => e.from),
            toPort: Int32Array.from(arcs, (e) => e.to),
            regionEdgeIdx: Int32Array.from(arcs, (e) => edges.get(key(e.a, e.b)) ?? -1),
            mode: Uint8Array.from(arcs, (e) => e.mode),
            distanceKm: f(),
            climbM: f(),
            maxWaterGapKm: f(),
            minChannelDepthM: Float32Array.from(arcs, (e) => e.depth),
            transshipCost: f(),
            openMonthMask: Uint16Array.from(arcs, (e) => e.mask),
            daysByEraSeason: new Float32Array(n * 20),
            hazardLossRate: new Float32Array(n * 4),
            pathOffsets: new Uint32Array(n + 1),
            pathCells: new Int32Array(arcs.reduce((total, e) => total + e.path.length, 0))
        };
        arcs.forEach((e, i) => {
            result.pathCells.set(e.path, result.pathOffsets[i]);
            result.pathOffsets[i + 1] = result.pathOffsets[i] + e.path.length;
            const sea = e.mode >= 4,
                river = e.mode === 2 || e.mode === 3;
            let length = 0;
            const gap = [0, 0, 0, 0],
                longest = [0, 0, 0, 0];
            const drive = [0, 0, 0, 0],
                risk = [0, 0, 0, 0];
            for (let k = 1; k < e.path.length; k++) {
                const a = e.path[k - 1],
                    b = e.path[k],
                    d = distance(a, b),
                    c = coarse(b);
                length += d;
                if (e.lake) continue;
                if (!sea) result.climbM[i] += Math.max(0, elev[b] - elev[a]);
                if (!sea && !river) {
                    const springs = refill.get(socialCell(b)) || 0;
                    for (let s = 0; s < 4; s++) {
                        gap[s] += d;
                        longest[s] = Math.max(longest[s], gap[s]);
                        if (springs & (1 << s) || supply.refill(b, s)) gap[s] = 0;
                    }
                }
                const east = dx(a, b) * Math.cos(latitude(Math.floor(a / W), H)),
                    north = Math.floor(a / W) - Math.floor(b / W);
                const norm = Math.hypot(east, north) || 1;
                for (let s = 0; s < 4; s++) {
                    const u = K.U?.[s][c] || 0,
                        v = K.V?.[s][c] || 0;
                    if (sea)
                        drive[s] +=
                            (d * ((u + 4 * (K.curU?.[c] || 0)) * east + (v + 4 * (K.curV?.[c] || 0)) * north)) / norm;
                    const storm = g.coarse.hazard.cyclone[c] / 255,
                        winter = b / W < H / 2 ? 3 : 1;
                    risk[s] +=
                        d *
                        (sea
                            ? storm * (s === winter ? 0.35 : 1) + unit(1 - Math.hypot(u, v) / 3) * 0.45
                            : river
                              ? g.surface.flood[b] / 255
                              : g.coarse.hazard[s === winter ? 'blizzard' : 'drought'][c] / 255);
                }
            }
            result.maxWaterGapKm[i] = Math.max(...longest);
            const km = (result.distanceKm[i] = e.km || Math.max(0.01, length));
            result.transshipCost[i] = sea
                ? [e.from, e.to].reduce((sum, id) => sum + (id < 0 ? 1 : 1 - g.ports.transfer[id] / 255), 0)
                : river
                  ? unit(result.climbM[i] / Math.max(1, km * 2))
                  : 0;
            for (let s = 0; s < 4; s++) {
                // 超过约三日的驮水距离后要额外替牲畜携水。军需按最坏季准备，商旅只付当季的负担。
                const carry = 0.4 * unit((longest[s] - 75) / 240);
                const loss = (result.hazardLossRate[4 * i + s] = unit(((risk[s] / Math.max(1, length)) * km) / 45000));
                for (let age = 0; age < 5; age++) {
                    const wind = Math.max(-0.55, Math.min(0.7, drive[s] / Math.max(1, length) / 22));
                    const speed = sea
                        ? [65, 90, 120, 165, 310][age] * (1 + wind * (age === 4 ? 0.12 : 1))
                        : river
                          ? e.mode === 2
                              ? 80
                              : 32
                          : e.mode === 1
                            ? 22
                            : 30;
                    const blocked =
                        sea &&
                        (km > [900, 2400, 4350, 8450, Infinity][age] ||
                            (!e.lake && e.depth < [0.35, 0.7, 1.2, 2, 3][age]));
                    result.daysByEraSeason[i * 20 + age * 4 + s] =
                        blocked || !e.mask
                            ? Infinity
                            : (km / speed) * (1 + loss + carry) +
                              (sea ? 0 : result.climbM[i] / (river ? 300 : 850)) +
                              result.transshipCost[i];
                }
            }
        });
        return result;
    }
    function travelDays(t: GeoTransportData, id: number, era: MaritimeEraKey, month: number) {
        const age = eras.indexOf(era);
        if (
            !Number.isInteger(id) ||
            id < 0 ||
            id >= t.arcCount ||
            age < 0 ||
            !Number.isInteger(month) ||
            month < 1 ||
            month > 12
        )
            return Infinity;
        if (!(t.openMonthMask[id] & (1 << (month - 1)))) return Infinity;
        const season = Math.floor(wrap(month - 2, 12) / 3);
        return t.daysByEraSeason[20 * id + age * 4 + season];
    }

    /** 频度代理按实际陆地面积积分。累计表只决定灾源，不把人口、工事、救济引回自然率。 */
    function disasterSampler(
        g: GeoWorldData,
        R: DisasterRegions,
        terrain: Pick<GeoInput, 'K' | 'Hy' | 'cfg'>,
        seed: number
    ) {
        const summary = g.regionSummary;
        if (g.geoV < 2 || !summary) return () => [];
        const { W, H, cW, cH, endYear, magicEnabled } = g.identity;
        const { hazardFreq: freq, hazardExposure: exposure } = summary;
        const { K, Hy } = terrain;
        const water = Hy.rivers;
        const region = (i: number) => R.regionOf[Math.floor(i / W / 2) * (W / 2) + Math.floor((i % W) / 2)];
        // 同一区块可横跨不同流域。为每区记录洪峰最大的河道格，事件从该处沿真实水路逐格前进。
        const floodSource = new Int32Array(R.nR + 1).fill(-1),
            peak = new Float32Array(R.nR + 1);
        const floodSeason = new Int8Array(R.nR + 1).fill(-1);
        const links = new Map<number, number>();
        if (water) {
            const { cells, offs, pts } = water;
            for (let i = 0; i < g.rivers.count; i++) {
                for (let v = offs[i]; v < offs[i + 1]; v++) {
                    const cell = cells[v];
                    if (cell < 0 || g.surface.marineClass[cell] || Hy.lake?.[cell]) continue;
                    if (!Hy.down && v + 1 < offs[i + 1]) links.set(cell, cells[v + 1]);
                    const a = region(cell);
                    if (!a) continue;
                    let max = pts[v * 7 + 2],
                        season = -1;
                    if (!Hy.annualOnly)
                        for (let k = 0; k < 4; k++) {
                            const flow = pts[v * 7 + 3 + k];
                            if (flow > max) {
                                max = flow;
                                season = k;
                            }
                        }
                    if (floodSource[a] === -1 || max > peak[a]) {
                        floodSource[a] = cell;
                        peak[a] = max;
                        floodSeason[a] = season;
                    }
                }
            }
        }
        const totalArea = Math.max(
            1,
            R.area.reduce((a, b) => a + b, 0)
        );
        // 各通道的标度为单位全陆域危险度每年的大灾次数。相同条件下 λ 加倍，期望次数亦加倍。
        const rate: Record<HazardKey, number> = {
            quake: 0.16,
            tsunami: 0.23,
            volcano: 0.22,
            cyclone: 0.22,
            flood: 0.18,
            drought: 0.06,
            blizzard: 0.07,
            arcane: 0.045
        };
        const sources = channels(hazards, () => new Float64Array(R.nR + 1));
        for (const dk of hazards) {
            for (let r = 1; r <= R.nR; r++) {
                const eligible =
                    dk === 'tsunami'
                        ? R.coast[r] && exposure.tsunami[r] > 0
                        : dk === 'cyclone'
                          ? R.coast[r]
                          : dk !== 'arcane' || magicEnabled;
                sources[dk][r] = sources[dk][r - 1] + (eligible ? (freq[dk][r] * R.area[r]) / totalArea : 0);
            }
        }

        function propagate(
            dk: HazardKey,
            origin: number,
            severity: number,
            season: number,
            floodBuffer?: Float32Array
        ) {
            const affectedRegions = [origin],
                regionalSeverity = [severity];
            const x = R.cx[origin],
                y = R.cy[origin];
            const j = Math.min(cH - 1, Math.floor((y * cH) / H)) * cW + wrap(Math.floor((x * cW) / W), cW);
            const u = K.U?.[season]?.[j] || 0,
                v = K.V?.[season]?.[j] || 0;
            const cos = Math.cos(latitude(y, H));
            const east = (b: number) => (wrap(R.cx[b] - x + W / 2, W) - W / 2) * cos;
            const north = (b: number) => y - R.cy[b];
            // 区块尺度以邻区最大震度脊线近似断层走向。沿线衰减慢，横向衰减快。
            let axis = origin;
            if (dk === 'quake') {
                for (let k = R.off[origin]; k < R.off[origin + 1]; k++) {
                    const b = R.nbr[k];
                    if (axis === origin || freq.quake[b] > freq.quake[axis]) axis = b;
                }
            }
            const limit = 2 + Math.ceil(9 * severity);
            if (dk === 'flood') {
                const seen = new Set<number>();
                let cell = floodSource[origin],
                    a = origin;
                while (cell >= 0 && !seen.has(cell) && affectedRegions.length < limit) {
                    seen.add(cell);
                    const next = Hy.down?.[cell] ?? links.get(cell) ?? -1;
                    if (!connected(Hy, g.surface.marineClass, cell, next)) break;
                    cell = next;
                    const b = region(cell);
                    if (!b || !(freq.flood[b] > 0)) break;
                    if (b === a) continue;
                    let km = Infinity;
                    for (let k = R.off[a]; k < R.off[a + 1]; k++) if (R.nbr[k] === b) km = R.edges[R.eid[k]].km;
                    if (!Number.isFinite(km)) {
                        // D8 对角入河可跨越没有政区公共边的两格。
                        const dx = (wrap(R.cx[b] - R.cx[a] + W / 2, W) - W / 2) * Math.cos(latitude(R.cy[a], H));
                        km = (Math.hypot(dx, R.cy[b] - R.cy[a]) * 2 * Math.PI * g.identity.radius) / W;
                    }
                    severity *= (0.68 + 0.18 * unit(exposure.flood[b])) * Math.exp(-km / 950);
                    if (!(severity >= 0.12)) break;
                    a = b;
                    if (affectedRegions.includes(b)) continue;
                    affectedRegions.push(b);
                    severity *= 1 - unit(floodBuffer?.[b] ?? 0);
                    regionalSeverity.push(severity);
                }
                return { affectedRegions, regionalSeverity };
            }
            if (dk === 'cyclone') {
                let a = origin,
                    inland = false;
                while (affectedRegions.length < limit) {
                    const lat = latitude(R.cy[a], H);
                    const cell =
                        Math.min(cH - 1, Math.floor((R.cy[a] * cH) / H)) * cW +
                        wrap(Math.floor((R.cx[a] * cW) / W), cW);
                    const [east, north] = steering(K, cell, season, lat > 0, !!terrain.cfg?.retro);
                    let best = 0,
                        strongest = 0;
                    for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                        const b = R.nbr[k],
                            edge = R.edges[R.eid[k]];
                        if (affectedRegions.includes(b) || !(freq.cyclone[b] > 0)) continue;
                        if (edge.sea && (inland || !R.coast[b])) continue;
                        const dx = (wrap(R.cx[b] - R.cx[a] + W / 2, W) - W / 2) * Math.cos(lat),
                            dy = R.cy[a] - R.cy[b];
                        const cos =
                            (east * dx + north * dy) / Math.max(1e-6, Math.hypot(east, north) * Math.hypot(dx, dy));
                        if (cos < 0.35) continue;
                        const land = inland || !R.coast[b];
                        const shelter = unit(freq.cyclone[b] / freq.cyclone[a]);
                        const power =
                            severity *
                            cos *
                            (land ? 0.62 : 0.88) *
                            (0.6 + 0.4 * shelter) *
                            Math.exp(-edge.km / (land ? 450 : 1100));
                        if (power > strongest) {
                            strongest = power;
                            best = b;
                        }
                    }
                    if (strongest < 0.12) break;
                    affectedRegions.push(best);
                    regionalSeverity.push(strongest);
                    a = best;
                    severity = strongest;
                    if (!R.coast[a]) inland = true;
                }
                return { affectedRegions, regionalSeverity };
            }

            for (let i = 0; i < affectedRegions.length && affectedRegions.length < limit; i++) {
                const a = affectedRegions[i];
                for (let k = R.off[a]; k < R.off[a + 1] && affectedRegions.length < limit; k++) {
                    const b = R.nbr[k],
                        edge = R.edges[R.eid[k]];
                    if (affectedRegions.includes(b) || !(freq[dk][b] > 0)) continue;
                    if (edge.sea && dk !== 'volcano' && dk !== 'quake' && dk !== 'tsunami') continue;
                    let factor = 0.78;
                    let reach = 950;
                    if (dk === 'tsunami') {
                        if (!R.coast[b] || !exposure.tsunami[b]) continue;
                        reach = 2200;
                    } else if (dk === 'volcano' && Math.hypot(u, v) < 0.5) {
                        reach = 110;
                    } else if (dk === 'volcano' || dk === 'quake') {
                        if (dk === 'volcano') reach = Math.min(290, 110 + 22 * Math.hypot(u, v));
                        const ax = dk === 'volcano' ? u : east(axis),
                            ay = dk === 'volcano' ? v : north(axis);
                        const dx = east(b),
                            dy = north(b);
                        const cosine = (ax * dx + ay * dy) / Math.max(1e-6, Math.hypot(ax, ay) * Math.hypot(dx, dy));
                        if (dk === 'volcano' && cosine < 0.6) continue;
                        factor *= dk === 'volcano' ? cosine : 0.42 + 0.58 * Math.abs(cosine);
                    } else if (freq[dk][b] < 0.35 * freq[dk][origin]) continue;
                    const intensity = regionalSeverity[i] * factor * Math.exp(-edge.km / reach);
                    if (intensity < 0.12) continue;
                    affectedRegions.push(b);
                    regionalSeverity.push(intensity);
                }
            }
            return { affectedRegions, regionalSeverity };
        }

        const local = new Float64Array(R.nR + 1);
        return (
            year: number,
            years: number,
            silt?: Float32Array,
            moisture?: Float32Array,
            floodBuffer?: Float32Array
        ): DisasterFact[] => {
            const facts: DisasterFact[] = [];
            const pulse = pulseAt(g.pulse, year);
            for (let i = 0; i < hazards.length; i++) {
                const dk = hazards[i],
                    base = sources[dk],
                    total = base[R.nR];
                if (!(total > 0)) continue;
                // 全球脉冲只修正灾害总频次。地区干湿只重分配灾源，不再增加全球灾次数。
                let cdf = base;
                if (moisture && (dk === 'flood' || dk === 'drought')) {
                    const sign = dk === 'flood' ? 1 : -1;
                    for (let r = 1; r <= R.nR; r++) {
                        const weight = base[r] - base[r - 1];
                        local[r] = local[r - 1] + weight * Math.exp(2 * sign * (moisture[r] - 1));
                    }
                    cdf = local;
                }
                const rnd = G.NoiseCore.mulberry32(seed ^ Math.imul(year, 1327217885) ^ Math.imul(i + 1, 0x74bc093));
                const factor =
                    dk === 'arcane'
                        ? pulse.magicTrend
                        : dk === 'drought'
                          ? Math.exp(-0.22 * pulse.dMoisture)
                          : dk === 'flood'
                            ? Math.exp(0.2 * pulse.dMoisture)
                            : dk === 'blizzard'
                              ? Math.exp(-0.28 * pulse.dT)
                              : 1;
                const lambda = rate[dk] * total * years * factor;
                // 泊松过程的到达间隔，允许同一轮有多次独立灾源。
                let ordinal = 0;
                for (let arrival = -Math.log(1 - rnd()); arrival < lambda; arrival -= Math.log(1 - rnd())) {
                    const pick = rnd() * cdf[R.nR];
                    let lo = 1,
                        hi = R.nR;
                    while (lo < hi) {
                        const mid = (lo + hi) >>> 1;
                        if (cdf[mid] <= pick) lo = mid + 1;
                        else hi = mid;
                    }
                    const r = lo;
                    const southern = R.cy[r] > H / 2 ? 6 : 0;
                    const month =
                        dk === 'flood' && floodSeason[r] >= 0
                            ? (1 + 3 * floodSeason[r] + Math.floor(3 * rnd())) % 12
                            : dk === 'blizzard'
                              ? (11 + southern + Math.floor(3 * rnd())) % 12
                              : dk === 'cyclone'
                                ? (6 + southern + Math.floor(4 * rnd())) % 12
                                : Math.floor(rnd() * 12);
                    const occurredAt = Math.min(endYear, (year * 12 + month) / 12);
                    const surge = dk === 'flood' ? 0.14 * summary.sedimentRisk[r] + (silt?.[r] ?? 0) : 0;
                    const buffer = dk === 'flood' ? unit(floodBuffer?.[r] ?? 0) : 0;
                    const severity = unit(0.32 + 0.56 * rnd() + 0.12 * freq[dk][r] + surge) * (1 - buffer);
                    facts.push({
                        eventId: 'd_' + year + '_' + dk + '_' + ordinal++,
                        dk,
                        sourceRegion: r,
                        severity,
                        occurredAt,
                        ...propagate(dk, r, severity, Math.floor(wrap(month - 1, 12) / 3), floodBuffer),
                        ...(dk === 'volcano' && severity >= 0.78 ? { volcanicWinter: true } : {})
                    });
                }
            }
            return facts.sort((a, b) => a.occurredAt - b.occurredAt);
        };
    }

    function display(w: Pick<RegionalWorld, 'Geo' | '_soloGeoOverlay'>) {
        const geo = w._soloGeoOverlay || w.Geo;
        const { geoV, rev, rivers, springs, ports } = geo;
        const { deposits } = w.Geo;
        const { belts, ...mines } = DistributionAtlas.mines(w);
        const pulse = w.Geo.pulse;
        return {
            geoV,
            rev,
            belts,
            rivers: { regime: rivers.regime, count: rivers.count },
            springs,
            ports: {
                count: ports.count,
                cell: ports.cell,
                waterCell: ports.waterCell,
                score: ports.score,
                iceMonthMask: ports.iceMonthMask
            },
            deposits: {
                ...mines,
                count: deposits.count,
                resource: deposits.resource,
                headCell: deposits.headCell,
                grade: deposits.grade
            },
            pulse
        };
    }
    function probe(
        w: RegionalWorld,
        i: number,
        topic: string,
        generation: number,
        season: number,
        land: boolean,
        lake: boolean,
        view: DistributionView = {}
    ): GeoProbe {
        const geo = (['plates', 'geology', 'hazard'].includes(topic) && w._soloGeoOverlay) || w.Geo;
        const { coarse: c, surface: s, rivers: r, deposits: d } = geo,
            { coarse } = grid(w.P, w.cfg.radius),
            j = coarse(i),
            C = w.P.cW * w.P.cH;
        const rock = s.rockDisplay[i] & 15,
            cover = s.regolithAndConfidence[i],
            o = land || lake ? 0 : s.marineClass[i];
        const hazard = channels(hazards, () => 0);
        for (const k of hazards) hazard[k] = c.hazard[k][j];
        hazard.flood = land && !lake ? s.flood[i] : 0;
        if (!land) hazard.drought = hazard.blizzard = 0;
        if (lake || w.P.elev[i] >= 25) hazard.tsunami = 0;
        const resources: GeoProbe['resources'] = [];
        const mines = land && topic === 'resources' && !view.balanceLayer ? DistributionAtlas.mines(w) : null;
        if (mines)
            for (let k = 0; k < d.count; k++) {
                const a = d.headCell[k];
                if (
                    coarse(a) !== j ||
                    (s.rockDisplay[a] & 15) !== rock ||
                    !DistributionAtlas.hasDeposit(mines, k, view)
                )
                    continue;
                const W = w.P.W;
                let x = a % W,
                    y = Math.floor(a / W),
                    ok = true;
                while (x !== i % W || y !== Math.floor(i / W)) {
                    if (x !== i % W) x += Math.sign((i % W) - x);
                    else y += Math.sign(Math.floor(i / W) - y);
                    const b = y * W + x;
                    if (w.P.elev[b] <= 0 || w.Hy.lake?.[b] || (s.rockDisplay[b] & 15) !== rock) {
                        ok = false;
                        break;
                    }
                }
                if (ok)
                    resources.push({
                        key: G.Geology.resources[d.resource[k]],
                        grade: d.grade[k],
                        reserveClass: d.reserveClass[k],
                        depthClass: d.depthClass[k],
                        manual: d.origin[k] === 3,
                        unassigned: !d.regionId[k]
                    });
            }
        const rv = w.Hy.rivers;
        let reach = -1;
        if (rv) {
            const pos = rv.cells.indexOf(i);
            if (pos >= 0) reach = rv.offs.findIndex((v) => v > pos) - 1;
        }
        const port = land ? geo.ports.cell.indexOf(i) : -1;
        return {
            geoV: geo.geoV,
            rev: geo.rev,
            generation,
            season,
            rock,
            regolith: cover & 15,
            arcaneAlt: s.rockDisplay[i] >> 4,
            manualRock: cover >> 4 === 15,
            tectonicMode: geo.identity.tectonicMode,
            resources,
            marineClass: o & 15,
            productivity: o >> 4,
            iceMonthMask:
                port >= 0 ? geo.ports.iceMonthMask[port] : o || s.coastAndAquifer[i] >> 4 ? c.iceMonthMask[j] : 0,
            upwSeason: [0, 1, 2, 3].map((k) => (o ? c.upwSeason[k * C + j] : 0)),
            portScore: port >= 0 ? geo.ports.score[port] : (s.coastAndAquifer[i] >> 4) * 17,
            aquiferClass: s.coastAndAquifer[i] & 15,
            gwRecharge: land ? c.gwRecharge[j] : 0,
            gwDepthClass: land ? c.gwDepthClass[j] : 0,
            gwSalinity: land ? c.gwSalinity[j] : 0,
            regime: r.regime[reach] || 0,
            meltShare: r.meltShare[reach] || 0,
            sedimentLoad: r.sedimentLoad[reach] || 0,
            openMonthMask: r.wetMonthMask[reach] || 0,
            riverIceMask: r.iceMonthMask[reach] || 0,
            hazard
        };
    }
    // 快照对象图已经解码。再次验证列宽、网格和引用关系，任一失配按缓存未命中处理。
    function validateSnapshotGeo(value: unknown): boolean {
        if (!value || typeof value !== 'object' || !('Geo' in value) || !('P' in value) || !('cfg' in value))
            return false;
        try {
            const w = value as RegionalWorld;
            const { Geo: g, P, K, Hy, cfg } = w;
            const { W, H, cW, cH } = P,
                N = W * H,
                C = cW * cH;
            const {
                identity: id,
                surface: s,
                coarse: c,
                rivers: r,
                springs,
                ports,
                deposits: d,
                pulse,
                canals,
                isolation
            } = g;
            if (
                g.schemaVersion !== 4 ||
                ![W, H, cW, cH].every((v) => Number.isSafeInteger(v) && v > 0) ||
                !['procedural', 'surveyed', 'hypothetical', 'geomorphic', 'minimal'].includes(id.tectonicMode) ||
                g.geoV !== (cfg.geoV === 2 ? 2 : 1) ||
                g.rev !== (cfg.geoEditRev || 0) ||
                id.geoMods !== (cfg.geoMods ? JSON.stringify(cfg.geoMods) : undefined) ||
                id.seed !== cfg.seed ||
                id.radius !== cfg.radius ||
                id.endYear !== endYear(cfg) ||
                pulse.endYear !== id.endYear ||
                id.magicEnabled !== !!cfg.magic?.enabled ||
                id.magicTerrain !== !!cfg.magic?.terrain ||
                id.W !== W ||
                id.H !== H ||
                id.cW !== cW ||
                id.cH !== cH ||
                K.cW !== cW ||
                K.cH !== cH ||
                N !== P.elev.length ||
                !Number.isSafeInteger(C) ||
                C < 1 ||
                N < 1
            )
                return false;
            const valid = (i: number) => Number.isInteger(i) && i >= 0 && i < N;
            const type = (
                ctor:
                    | Uint8ArrayConstructor
                    | Uint16ArrayConstructor
                    | Int32ArrayConstructor
                    | Uint32ArrayConstructor
                    | Float32ArrayConstructor,
                n: number,
                ...cols: unknown[]
            ) => cols.every((a) => a instanceof ctor && a.length === n);
            if (
                !type(
                    Uint8Array,
                    N,
                    s.rockDisplay,
                    s.regolithAndConfidence,
                    s.marineClass,
                    s.coastAndAquifer,
                    s.flood
                ) ||
                !type(
                    Uint8Array,
                    C,
                    c.gwDepthClass,
                    c.gwRecharge,
                    c.gwSalinity,
                    ...hazards.map((k) => c.hazard[k]),
                    ...G.Geology.resources.map((k) => c.res[k])
                ) ||
                !type(Uint16Array, C, c.iceMonthMask) ||
                !type(Uint8Array, 4 * C, c.upwSeason) ||
                !type(
                    Float32Array,
                    Math.ceil(id.endYear / 10) + 1,
                    pulse.dT,
                    pulse.dMoisture,
                    pulse.volcanicShock,
                    pulse.magicTrend
                ) ||
                c.iceMonthMask.some((mask) => mask > 4095)
            )
                return false;
            if (
                !type(Int32Array, d.count, d.headCell) ||
                !type(Uint32Array, d.count, d.regionId) ||
                !type(
                    Uint8Array,
                    d.count,
                    d.resource,
                    d.grade,
                    d.reserveClass,
                    d.depthClass,
                    d.fuelNeed,
                    d.waterNeed,
                    d.origin,
                    d.materialKind,
                    d.extractionRisk
                ) ||
                !d.headCell.every(valid) ||
                d.resource.some((k) => k >= G.Geology.resources.length) ||
                d.depthClass.some((n) => n > 3) ||
                !Array.isArray(g.belts) ||
                g.belts.length > 30 ||
                g.belts.some((b) => !valid(b.cell) || !/^m_[a-z0-9]{6}$/.test(b.id))
            )
                return false;
            if (
                !type(Int32Array, ports.count, ports.cell, ports.waterCell) ||
                !ports.cell.every(valid) ||
                !ports.waterCell.every(valid) ||
                ports.waterCell.some((i) => !s.marineClass[i]) ||
                !type(
                    Uint8Array,
                    ports.count,
                    ports.score,
                    ports.shelter,
                    ports.sediment,
                    ports.transfer,
                    ports.hinterland,
                    ports.risk
                ) ||
                !type(Uint16Array, ports.count, ports.depthM, ports.channelDepthM, ports.iceMonthMask) ||
                ports.iceMonthMask.some((mask) => mask > 4095) ||
                !type(Int32Array, springs.count, springs.cell) ||
                !springs.cell.every(valid) ||
                !type(Uint8Array, springs.count, springs.kind, springs.flow)
            )
                return false;
            if (
                !type(Int32Array, canals.count, canals.fromCell, canals.toCell, canals.saddleCell) ||
                ![canals.fromCell, canals.toCell, canals.saddleCell].every((col) => col.every(valid)) ||
                !type(Float32Array, canals.count, canals.cutKm, canals.riseM, canals.savedKm) ||
                !type(Uint8Array, canals.count, canals.earthworkClass, canals.kind)
            )
                return false;
            const l = isolation.fromLandmass.length;
            if (
                !type(Uint32Array, l, isolation.fromLandmass, isolation.toLandmass) ||
                !type(
                    Float32Array,
                    l,
                    isolation.straitWidthKm,
                    isolation.sillDepthM,
                    isolation.landBridgePotential,
                    isolation.isolationCost
                )
            )
                return false;
            const rv = Hy.rivers;
            if (
                !rv ||
                !type(Int32Array, r.count + 1, rv.offs) ||
                rv.offs[0] !== 0 ||
                rv.offs.some((v, i) => i > 0 && v - rv.offs[i - 1] < 2) ||
                !type(Int32Array, rv.offs[r.count], rv.cells) ||
                !rv.cells.every(valid) ||
                !type(Float32Array, rv.cells.length * 7, rv.pts) ||
                !type(Int32Array, r.count, rv.outlets) ||
                !type(Uint8Array, r.count, rv.tiers, rv.ends, r.regime, r.auxMask, r.peakSeason, r.sedimentLoad) ||
                !type(Float32Array, r.count, r.minFlow, r.floodRatio, r.meltShare) ||
                !type(Uint16Array, r.count, r.wetMonthMask, r.iceMonthMask) ||
                r.regime.some((v) => v > 6) ||
                r.iceMonthMask.some((mask) => mask > 4095) ||
                r.wetMonthMask.some((mask) => mask > 4095) ||
                !r.meltShare.every((v) => v >= 0 && v <= 1) ||
                r.topologyHash !== G.HydroRegime.topologyHash(rv) ||
                rv.stems.some((st) => st.r.some((k) => !Number.isInteger(k) || k < 0 || k >= r.count))
            )
                return false;
            const R = w.Hc?.R,
                t = g.transport,
                summary = g.regionSummary;
            if (!R) return g.dynamic === null && !t && !summary && !w.Cv?.hist;
            if (g.geoV >= 2 && w.Hc?.Pol) {
                const state = g.dynamic;
                if (
                    !state ||
                    state.year !== pulse.endYear ||
                    !type(Float32Array, R.nR + 1, state.erosion, state.salinization) ||
                    ![state.erosion, state.salinization].every((a) => a.every((x) => x >= 0 && x <= Math.fround(0.2)))
                )
                    return false;
            } else if (g.dynamic !== null) return false;
            const n = R.nR,
                h = w.Cv.hist;
            if (
                !t ||
                !summary ||
                !Number.isInteger(n) ||
                n < 0 ||
                n > N ||
                h.W * 2 !== W ||
                h.H * 2 !== H ||
                !type(Int32Array, h.W * h.H, R.regionOf) ||
                !type(Int32Array, n + 1, R.center) ||
                R.regionOf.some((v) => v < 0 || v > n) ||
                summary.regionCount !== n ||
                summary.topologyHash !== topology(R) ||
                d.regionId.some((i) => i > n) ||
                !validLayout(summary, emptySummary(R)) ||
                [
                    summary.latitude,
                    summary.elevation,
                    summary.growingTemp,
                    summary.cropSoilFactor,
                    summary.drinkingAccess,
                    summary.drinkingFlow
                ].some((v) => v !== undefined && !type(Float32Array, n + 1, v)) ||
                !!summary.drinkingFlow !== !!summary.drinkingAccess ||
                summary.drinkingAccess?.some((v) => !(v >= 0 && v <= 1)) ||
                summary.drinkingFlow?.some((v) => !Number.isFinite(v) || v < 0) ||
                summary.bestPortId.some((port) => port < -1 || port >= ports.count) ||
                summary.iceMonthMask.some((mask) => mask > 4095) ||
                summary.riverWetMask.some((mask) => mask > 4095)
            )
                return false;
            const m = t.arcCount;
            if (
                !type(Uint32Array, m, t.fromRegion, t.toRegion) ||
                !type(Int32Array, m, t.fromPort, t.toPort, t.regionEdgeIdx) ||
                !type(Uint8Array, m, t.mode) ||
                !type(Float32Array, m, t.distanceKm, t.climbM, t.maxWaterGapKm, t.minChannelDepthM, t.transshipCost) ||
                !type(Uint16Array, m, t.openMonthMask) ||
                !type(Float32Array, m * 20, t.daysByEraSeason) ||
                !type(Float32Array, m * 4, t.hazardLossRate) ||
                !type(Uint32Array, m + 1, t.pathOffsets) ||
                t.pathOffsets[0] !== 0 ||
                !type(Int32Array, t.pathOffsets[m], t.pathCells) ||
                !t.pathCells.every(valid) ||
                !t.daysByEraSeason.every((days) => days >= 0) ||
                !t.hazardLossRate.every((rate) => rate >= 0 && rate <= 1)
            )
                return false;
            for (let i = 0; i < m; i++) {
                const a = t.fromRegion[i],
                    b = t.toRegion[i],
                    e = t.regionEdgeIdx[i];
                if (
                    !a ||
                    !b ||
                    a === b ||
                    a > n ||
                    b > n ||
                    t.mode[i] > 5 ||
                    e < -1 ||
                    e >= R.edges.length ||
                    t.openMonthMask[i] > 4095 ||
                    t.pathOffsets[i + 1] < t.pathOffsets[i] + 2 ||
                    t.fromPort[i] < -1 ||
                    t.toPort[i] < -1 ||
                    t.fromPort[i] >= ports.count ||
                    t.toPort[i] >= ports.count
                )
                    return false;
                if (
                    e >= 0 &&
                    !((R.edges[e].a === a && R.edges[e].b === b) || (R.edges[e].a === b && R.edges[e].b === a))
                )
                    return false;
            }
            return true;
        } catch {
            return false;
        }
    }
    function validLayout(value: unknown, layout: unknown): boolean {
        if (ArrayBuffer.isView(layout))
            return (
                ArrayBuffer.isView(value) &&
                value.constructor === layout.constructor &&
                value.byteLength === layout.byteLength
            );
        if (!layout || typeof layout !== 'object') return value === layout;
        if (!value || typeof value !== 'object') return false;
        return Object.entries(layout).every(([key, child]) => validLayout(Reflect.get(value, key), child));
    }
    G.GeoSubstrate = {
        intakes: (summary) => intakes.get(summary),
        disasterSampler,
        buildWorldGeo,
        summarizeForRegions,
        validateSnapshotGeo,
        pulseAt,
        travelDays,
        overlay,
        display,
        probe
    };
})(globalThis);
