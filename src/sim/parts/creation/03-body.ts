    function restoredFineBed(base: any, x: number, y: number, i: number) {
        const W = base.fullW, H = base.fullH, mask = base.fineOutline;
        const origin = base.preciseOutline?.[i] === 3 && base.preciseOrigin ? base.preciseOrigin[i] : base.T[i];
        let weighted = 0, total = 0, count = 0;
        for (let radius = 1; radius <= 7 && count < 4; radius++) {
            for (let dy = -radius; dy <= radius; dy++) {
                if (y + dy < 0 || y + dy >= H)
                    continue;
                for (let dx = -radius; dx <= radius; dx++) {
                    if (Math.abs(dx) !== radius && Math.abs(dy) !== radius)
                        continue;
                    const j = (y + dy) * W + (x + dx + W) % W, v = base.full[j];
                    if (mask[j] || (v > 0) !== (origin > 0))
                        continue;
                    const weight = 1 / (dx * dx + dy * dy);
                    weighted += v * weight;
                    total += weight;
                    count++;
                }
            }
        }
        return total ? weighted / total : origin;
    }
    const originalCoastDistances = new WeakMap();
    const nativeLakeMasks = new WeakMap(), sculptLakeMasks = new WeakMap();
    function substrateSampler(doc: any, base: any, prepared: any): any {
        base = CSim.generatedBase(doc) || base;
        const { W, H, terrain: T } = doc, B = base.T, FW = base.fullW, FH = base.fullH, F = base.full, D = prepared.delta || new Float32Array(W * H);
        let any = !!prepared.any;
        if (!prepared.delta)
            for (let i = 0; i < D.length; i++) {
                const d = T[i] - B[i];
                if (doc.preciseOutline && doc.preciseOutline[i] && doc.preciseOutline[i] !== 3 && (T[i] > 0) !== (B[i] > 0)) {
                    continue;
                }
                if (d !== 0) {
                    D[i] = d;
                    any = true;
                }
            }
        // 相同的精细岸坡已经固化在原图的物理高程中，再叠加会在每次保存时改变水深。
        const underlying = (x: number, y: number) => {
            const o = y * FW + x;
            return base.fineOutline?.[o] && !doc.fineOutline?.[o]
                ? restoredFineBed(base, x, y, Math.floor(y / 2) * W + Math.floor(x / 2)) : F[o];
        };
        const finish = (x: number, y: number, v: number) => {
            const i = Math.min(H - 1, Math.floor((y + 0.5) * H / FH)) * W + Math.min(W - 1, Math.floor((x + 0.5) * W / FW)), o = y * FW + x;
            v = Math.fround(v === F[o] ? v : clampSim(v, -11000, 9500));
            if (doc.preciseOutline?.[i] && doc.preciseOutline[i] !== base.preciseOutline?.[i])
                v = Math.fround(CSim.preciseValue(doc, i, v, B));
            const fine = doc.fineOutline?.[o];
            if (fine) {
                if (fine !== base.fineOutline?.[o])
                    v = CSim.fineValue(doc, x, y, v);
                else if (T[i] === B[i])
                    v = F[o]; // keep an already-baked fine shore outside the stroke
            }
            return Math.fround(v);
        };
        if (!any)
            return (x: number, y: number) => finish(x, y, underlying(x, y));
        const kx = W / FW, ky = H / FH, flip = (i: number) => D[i] !== 0 && (T[i] > 0) !== (B[i] > 0) ? 1 : 0;
        const M = Object.hasOwn(prepared, "mask") ? prepared.mask : CSim.flipMask(doc, B), coastDoc = prepared.coastDoc || (M ? CSim.coastSource(doc, B) : doc);
        const cs: any = M ? (prepared.cs || CSim.coastSampler(coastDoc, FW, 1, prepared.field)) : null;
        // Compare against the saved contour in the search halo. The natural coast
        // sampler also returns heights along pre-existing, unrelated shores there.
        let oldSdf: any = null;
        if (cs) {
            oldSdf = originalCoastDistances.get(B);
            if (!oldSdf) {
                oldSdf = CSim.coastField({ W, H, terrain: B }).sdf;
                originalCoastDistances.set(B, oldSdf);
            }
        }
        const sampleMask = (mask: any, i00: number, i01: number, i10: number, i11: number, tx: number, ty: number) => mask ? (mask[i00] * (1 - tx) + mask[i01] * tx) * (1 - ty) + (mask[i10] * (1 - tx) + mask[i11] * tx) * ty : 0;
        return (x: number, y: number) => {
            const sy = clampSim((y + 0.5) * ky - 0.5, 0, H - 1), y0 = Math.floor(sy), y1 = Math.min(H - 1, y0 + 1), ty = sy - y0;
            let sx = (x + 0.5) * kx - 0.5;
            sx = ((sx % W) + W) % W;
            const x0 = Math.floor(sx), x1 = (x0 + 1) % W, tx = sx - x0, o = y * FW + x;
            const a = D[y0 * W + x0], b = D[y0 * W + x1], c = D[y1 * W + x0], d = D[y1 * W + x1];
            const edited = sampleMask(M, y0 * W + x0, y0 * W + x1, y1 * W + x0, y1 * W + x1, tx, ty);
            const m = edited;
            if (m > 0) {
                const i00 = y0 * W + x0, i01 = y0 * W + x1, i10 = y1 * W + x0, i11 = y1 * W + x1;
                const w00 = (1 - tx) * (1 - ty), w01 = tx * (1 - ty), w10 = (1 - tx) * ty, w11 = tx * ty;
                const nc = cs(x, y), CT = coastDoc.terrain;
                // 搜索范围还覆盖笔迹旁的深海和内陆，直接使用这些位置的原始物理高程。
                if (Number.isNaN(nc) && a === 0 && b === 0 && c === 0 && d === 0)
                    return finish(x, y, underlying(x, y));
                const drawn = (CT[i00] * (1 - tx) + CT[i01] * tx) * (1 - ty) + (CT[i10] * (1 - tx) + CT[i11] * tx) * ty;
                if (oldSdf && !a && !b && !c && !d) {
                    const field = cs.sdf;
                    const sameCoast = field[i00] === oldSdf[i00] && field[i01] === oldSdf[i01] &&
                        field[i10] === oldSdf[i10] && field[i11] === oldSdf[i11];
                    // Beyond the new shore's slope the sampler returns the unchanged
                    // coarse height. Keep the original physical detail in that cell.
                    if (sameCoast || Math.fround(nc) === Math.fround(drawn))
                        return finish(x, y, underlying(x, y));
                }
                // 海岸改动的中心替换原地形，外围逐渐混回底图，避免沿权重边缘产生断层。
                const strength = CSim.weightAt(doc.reliefStrength, y0 * W + x0, y0 * W + x1, y1 * W + x0, y1 * W + x1, (1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty);
                const target = newSurface(Number.isNaN(nc) ? drawn : nc, strength, x, y, FW, doc.seed);
                const ww = Math.min(1, m * 1.6), baseValue = underlying(x, y) + ((a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty);
                return finish(x, y, baseValue + (target - baseValue) * ww);
            }
            if (a === 0 && b === 0 && c === 0 && d === 0)
                return finish(x, y, underlying(x, y));
            const i00 = y0 * W + x0, i01 = y0 * W + x1, i10 = y1 * W + x0, i11 = y1 * W + x1, w00 = (1 - tx) * (1 - ty), w01 = tx * (1 - ty), w10 = (1 - tx) * ty, w11 = tx * ty;
            const dl = a * w00 + b * w01 + c * w10 + d * w11, fl = flip(i00) * w00 + flip(i01) * w01 + flip(i10) * w10 + flip(i11) * w11;
            // 海陆翻转处（新画的陆地、淹掉的陆地）直接用新画的高程，不让原来的海底或山地起伏透出来
            let v = underlying(x, y) + dl;
            if (fl > 0)
                v = v * (1 - fl) + (T[i00] * w00 + T[i01] * w01 + T[i10] * w10 + T[i11] * w11) * fl;
            const rw = CSim.weightAt(doc.reliefStrength, i00, i01, i10, i11, w00, w01, w10, w11);
            return finish(x, y, v + rw * (CSim.landTexture(v, dl, x, y, FW, doc.seed | 0) - v));
        };
    }
    function sculptSubstrate(doc: any, base: any, prepared: any): any {
        const { terrain, sculptOrigin: origins } = doc, FW = base.fullW;
        const formed = Float32Array.from(terrain), strength = Uint8Array.from(doc.reliefStrength);
        const delta = new Float32Array(terrain.length);
        let any = false;
        for (let i = 0; i < formed.length; i++) {
            if (origins[i]) {
                formed[i] = origins[i];
                strength[i] = doc.substrateStrength?.[i] ?? doc.coastStrength[i];
            }
            const precise = doc.preciseOutline?.[i];
            if (precise && precise !== 3 && (formed[i] > 0) !== (base.T[i] > 0))
                continue;
            delta[i] = formed[i] - base.T[i];
            if (delta[i])
                any = true;
        }
        const bed = { ...doc, terrain: formed, reliefStrength: strength, sculptOrigin: null };
        const opts = { ...prepared, delta, any };
        if (opts.cs) {
            opts.coastDoc = CSim.coastSource(bed, base.T);
            opts.cs = CSim.coastSampler(opts.coastDoc, FW, 1, { sdf: opts.cs.sdf, hard: opts.cs.hard });
        }
        else
            delete opts.coastDoc;
        const substrate = substrateSampler(bed, base, opts);
        const tiles: any[] = [], shoreTiles: any[] = [], tileColumns = Math.ceil(FW / 32), FH = base.fullH;
        function ground(x: number, y: number) {
            const key = (y >> 5) * tileColumns + (x >> 5), index = (y & 31) * 32 + (x & 31);
            const tile = tiles[key] || (tiles[key] = new Float32Array(32 * 32).fill(NaN));
            return Number.isNaN(tile[index]) ? (tile[index] = substrate(x, y)) : tile[index];
        }
        let water: any;
        function lakeMask(): any {
            if (water)
                return water;
            let source = base.lakes || nativeLakeMasks.get(base.full);
            if (!source) {
                source = G.TerrainImport.inlandLakes(base.full, FW, FH);
                nativeLakeMasks.set(base.full, source);
            }
            const fine = doc.fineOutline, precise = doc.preciseOutline;
            const coarseFlip = formed.some((v, i) => (v > 0) !== (base.T[i] > 0));
            const fineEdit = fine?.some((v: any, i: number) => v !== (base.fineOutline?.[i] || 0)) || precise?.some((v: any, i: number) => v !== (base.preciseOutline?.[i] || 0));
            if (!coarseFlip && !fineEdit)
                return water = source;
            // A locked stroke changes displacement, never the substrate used to
            // classify the water. Reuse that classification between brush strokes.
            const prev = sculptLakeMasks.get(doc);
            const same = (a: any, b: any) => a?.length === b?.length && (!a || a.every((v: any, i: number) => v === b[i]));
            if (prev && prev.base === base.full && same(formed, prev.formed) && same(strength, prev.strength) &&
                prev.seed === doc.seed && same(doc.coastStrength, prev.coast) && same(fine, prev.fine) && same(precise, prev.precise) &&
                same(doc.preciseOrigin, prev.origin) && same(doc.preciseHeight, prev.height))
                return water = prev.mask;
            const native = base.full.slice(), influence = opts.mask || CSim.flipMask(bed, base.T);
            for (let y = 0; y < FH; y++)
                for (let x = 0; x < FW; x++) {
                    const j = y * FW + x, i = (y >> 1) * doc.W + (x >> 1);
                    const nx = ((x >> 1) + (x % 2 ? 1 : -1) + doc.W) % doc.W, ny = clampSim((y >> 1) + (y % 2 ? 1 : -1), 0, doc.H - 1);
                    if (influence?.[i] || delta[i] || delta[(y >> 1) * doc.W + nx] || delta[ny * doc.W + (x >> 1)] || delta[ny * doc.W + nx] ||
                        precise?.[i] || base.preciseOutline?.[i] || fine?.[j] || base.fineOutline?.[j])
                        native[j] = substrate(x, y);
                }
            water = G.TerrainImport.editedLakes(native, FW, FH, base.full, source);
            for (let i = 0; i < water.length; i++)
                if (source[i] && base.full[i] > 0 && native[i] === base.full[i])
                    water[i] = 1;
            sculptLakeMasks.set(doc, { base: base.full, formed, strength, seed: doc.seed, coast: doc.coastStrength?.slice(), fine: fine?.slice(), precise: precise?.slice(),
                origin: doc.preciseOrigin?.slice(), height: doc.preciseHeight?.slice(), mask: water });
            return water;
        }
        function isLake(i: number, z: number) {
            if (z > 0)
                return G.TerrainImport.retainsLake(base.full[i], z, base.lakes?.[i], base.display?.[i] ?? base.full[i]);
            const known = prepared.stroke?.knownLakes;
            return known === undefined ? !!lakeMask()[i] : !!known?.[i];
        }
        function crossing(i: number, j: number, a: number, b: number) {
            if ((a > 0) === (b > 0) || isLake(a <= 0 ? i : j, Math.min(a, b)))
                return NaN;
            return a / (a - b);
        }
        // Distance is measured to the zero crossing between native height samples.
        // Compute only tiles touched by relief, including crossings in neighbouring
        // tiles. This field is independent of the strength and direction of a stroke.
        const reach = 7;
        function shoreDistance(x: number, y: number) {
            const ox = x & ~31, oy = y & ~31, key = (y >> 5) * tileColumns + (x >> 5);
            let tile = shoreTiles[key];
            if (!tile) {
                tile = shoreTiles[key] = new Float32Array(32 * 32).fill(reach * reach);
                const right = Math.min(ox + 31, FW - 1), bottom = Math.min(oy + 31, FH - 1);
                const mark = (px: number, py: number) => {
                    const x0 = Math.max(ox, Math.ceil(px - reach)), x1 = Math.min(right, Math.floor(px + reach));
                    for (let yy = Math.max(oy, Math.ceil(py - reach)); yy <= Math.min(bottom, Math.floor(py + reach)); yy++) {
                        const dy = yy - py, row = (yy - oy) * 32;
                        for (let xx = x0; xx <= x1; xx++) {
                            const dx = xx - px, d2 = dx * dx + dy * dy, i = row + xx - ox;
                            if (d2 < tile[i])
                                tile[i] = d2;
                        }
                    }
                };
                for (let yy = Math.max(0, oy - reach); yy <= Math.min(FH - 1, bottom + reach); yy++) {
                    for (let xx = ox - reach; xx <= right + reach; xx++) {
                        const gx = ((xx % FW) + FW) % FW, east = (gx + 1) % FW, i = yy * FW + gx, v = ground(gx, yy);
                        const horizontal = crossing(i, yy * FW + east, v, ground(east, yy));
                        if (!Number.isNaN(horizontal))
                            mark(xx + horizontal, yy);
                        if (yy + 1 < FH) {
                            const vertical = crossing(i, i + FW, v, ground(gx, yy + 1));
                            if (!Number.isNaN(vertical))
                                mark(xx, yy + vertical);
                        }
                    }
                }
            }
            return Math.sqrt(tile[(y - oy) * 32 + x - ox]);
        }
        return { raw: substrate, ground, shoreDistance, isLake };
    }
    CSim.compositeSampler = (doc: any, base: any, prepared: any = {}) => {
        const origins = doc.sculptOrigin;
        if (!origins)
            return substrateSampler(doc, base, prepared);
        base = CSim.generatedBase(doc) || base;
        if (!prepared.delta && doc.currentElevation && base.T.every((z: any, i: number) => z === doc.terrain[i])) {
            return substrateSampler(doc, base, { delta: [], any: false });
        }
        const { W, H, terrain } = doc, FW = base.fullW, FH = base.fullH;
        // A locked drag only changes displacement. Reuse its immutable initial
        // surface and native samples as new pointer events extend the footprint.
        const stroke = prepared.stroke;
        let bed = stroke?.physicalBed;
        if (!bed || bed.mask !== prepared.mask) {
            bed = sculptSubstrate(doc, base, prepared);
            bed.mask = prepared.mask;
            if (stroke)
                stroke.physicalBed = bed;
        }
        const { raw: substrate, ground, shoreDistance, isLake } = bed;
        // The natural shore can place dry physical samples beyond the wet side of
        // the sculpt grid (and conversely). Continue the displacement of the same
        // material to those grid nodes before interpolating on the physical grid.
        // Only mismatched nodes need a neighbourhood lookup. A single foreign
        // node always requests the opposite of its own sign, so one cache suffices.
        const continued = new Map();
        const positive = (i: number) => (origins[i] || terrain[i]) > 0;
        function contribution(i: number, h: number) {
            const origin = origins[i];
            if (!origin)
                return 0;
            const delta = terrain[i] - origin;
            return delta * origin < 0 ? delta / origin * h : delta;
        }
        function displacement(i: number, land: boolean, h: number) {
            if (positive(i) === land)
                return contribution(i, h);
            if (!continued.has(i)) {
                const x = i % W, y = Math.floor(i / W);
                let fixed = 0, relative = 0, sum = 0;
                for (let r = 1; r <= CSim.coastReach && !sum; r++) {
                    for (let oy = -r; oy <= r; oy++) {
                        const yy = y + oy;
                        if (yy < 0 || yy >= H)
                            continue;
                        for (let ox = -r; ox <= r; ox++) {
                            if (Math.abs(ox) !== r && Math.abs(oy) !== r)
                                continue;
                            const j = yy * W + (x + ox + W) % W;
                            if (positive(j) !== land)
                                continue;
                            const w = 1 / (ox * ox + oy * oy), origin = origins[j];
                            sum += w;
                            if (!origin)
                                continue;
                            const delta = terrain[j] - origin;
                            if (delta * origin < 0)
                                relative += w * delta / origin;
                            else
                                fixed += w * delta;
                        }
                    }
                }
                continued.set(i, (fixed || relative) ? [fixed / sum, relative / sum] : null);
            }
            const pair = continued.get(i);
            return pair ? pair[0] + pair[1] * h : 0;
        }
        return (x: number, y: number) => {
            const sx = (x + 0.5) * W / FW - 0.5, sy = clampSim((y + 0.5) * H / FH - 0.5, 0, H - 1);
            const ix = Math.floor(sx), iy = Math.floor(sy), x0 = (ix + W) % W, x1 = (x0 + 1) % W, y1 = Math.min(iy + 1, H - 1);
            const i00 = iy * W + x0, i01 = iy * W + x1, i10 = y1 * W + x0, i11 = y1 * W + x1, tx = sx - ix, ty = sy - iy;
            const local = origins[i00] || origins[i01] || origins[i10] || origins[i11];
            const h = local ? ground(x, y) : substrate(x, y);
            if ((local || base.lakes?.[y * FW + x]) && isLake(y * FW + x, h))
                return h;
            // When a brush lowers material almost to sea level, its own physical
            // subpixel relief must be able to approach sea level as well.
            const land = h > 0;
            if (!local && positive(i00) === land && positive(i01) === land && positive(i10) === land && positive(i11) === land)
                return h;
            const w00 = (1 - tx) * (1 - ty), w01 = tx * (1 - ty), w10 = (1 - tx) * ty, w11 = tx * ty;
            let dl = displacement(i00, land, h) * w00 + displacement(i01, land, h) * w01 +
                displacement(i10, land, h) * w10 + displacement(i11, land, h) * w11;
            if (!dl)
                return h;
            const distance = shoreDistance(x, y);
            // Preserve both samples bracketing zero so the interpolated coast stays
            // exactly in place. Grade growing ridges into that line. Lowering needs
            // only a short foot so an earlier high ridge can still be removed.
            if (distance <= 1)
                return h;
            const width = dl * h > 0 ? clampSim(.09 * Math.sqrt(Math.abs(dl)), 2, 6) : 1;
            if (distance < 1 + width)
                dl *= smooth((distance - 1) / width);
            const z = land ? Math.max(0.01, h + dl) : Math.min(-0.01, h + dl);
            const weight = CSim.weightAt(doc.reliefStrength, i00, i01, i10, i11, (1 - tx) * (1 - ty), tx * (1 - ty), (1 - tx) * ty, tx * ty);
            return Math.fround(clampSim(z + weight * (CSim.landTexture(z, dl, x, y, FW, doc.seed | 0) - z), -11000, 9500));
        };
    };
    // 整图写盘与编辑器的局部预览共用物理格采样。
    CSim.composite = (doc: any, base: any) => {
        const W = base.fullW, H = base.fullH, elev = new Float32Array(W * H);
        const sample = CSim.compositeSampler(doc, base);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++)
                elev[y * W + x] = sample(x, y);
        return { elev, W, H };
    };
    // A generated mountain lake is an absolute bed plus a water footprint. The
    // sign of an elevation only distinguishes the ocean when no footprint exists.
    CSim.outlineLakes = (doc: any, elev: any, base: any) => {
        const source = CSim.generatedBase(doc) || base, W = doc.W * 2, H = doc.H * 2;
        if (!source?.lakes)
            return G.TerrainImport.inlandLakes(elev, W, H);
        const lakes = G.TerrainImport.editedLakes(elev, W, H, source.full, source.lakes);
        for (let i = 0; i < lakes.length; i++)
            if (source.lakes[i] && source.full[i] > 0 && elev[i] > 0) {
                const cell = ((i / W | 0) >> 1) * doc.W + ((i % W) >> 1);
                if (doc.preciseOutline?.[cell] === 1 && source.preciseOutline?.[cell] !== 1 ||
                    doc.fineOutline?.[i] > 0 && doc.fineOutline[i] !== source.fineOutline?.[i])
                    continue;
                if (G.TerrainImport.retainsLake(source.full[i], elev[i], true, source.display?.[i] ?? source.full[i]))
                    lakes[i] = 1;
            }
        return lakes;
    };
    CSim.heightmap = (doc: any, base: any, withLakes: boolean = !!(doc.generatedLakes || base?.explicitLakeOutline), beforeMagic: boolean = false) => {
        if (base && (base.fullW !== doc.W * 2 || base.fullH !== doc.H * 2 || base.T?.length !== doc.terrain.length || base.full?.length !== base.fullW * base.fullH))
            throw new Error('地图原始高程与编辑网格不一致');
        const f = base ? CSim.composite(doc, base) : CSim.fullRaster(doc), e = f.elev;
        const original=beforeMagic && base?.magicBase;
        let outlineLakes: any;
        if(original) {
            // 用户手绘过的高程优先，未改动处还原到塑形前。
            for(let i=0;i<e.length;i++)
                if(e[i]===base.full[i]) e[i]=original.elev[i];
            if(original.lakes) {
                outlineLakes=G.TerrainImport.editedLakes(e,f.W,f.H,original.elev,original.lakes);
                for(let i=0;i<e.length;i++) if(original.lakes[i] && e[i]===original.elev[i]) outlineLakes[i]=1;
            }
        } else if(withLakes) outlineLakes=CSim.outlineLakes(doc,e,base);
        return CSim.rasterHeightmap(f, outlineLakes);
    };
    CSim.rasterHeightmap = (f: any, outlineLakes: any) => {
        const e = f.elev;
        let mn = -1, mx = 1;
        for (const v of e) {
            if (v < mn)
                mn = v;
            if (v > mx)
                mx = v;
        }
        mn = Math.min(-10, Math.floor(mn));
        mx = Math.max(10, Math.ceil(mx));
        const MAX = 65535, sea = clampSim(Math.round(MAX * (-mn) / (mx - mn)), 1, MAX - 1), gray = new Uint16Array(e.length);
        for (let i = 0; i < e.length; i++) {
            const v = e[i];
            gray[i] = v > 0 ? clampSim(sea + Math.max(1, Math.round((MAX - sea) * v / mx)), sea + 1, MAX) : clampSim(Math.round(sea * (1 - v / mn)), 0, sea - 1);
        }
        return { width: f.W, height: f.H, elev: e, outlineLakes, gray, seaGray: sea, minElevation: mn, maxElevation: mx };
    };
    CSim.heightmapManifest = (hm: any, asset: any) => ({ version: 1, kind: 'heightmap-png', bitDepth: 16, asset, width: hm.width, height: hm.height, projection: 'equirectangular', seaGray: hm.seaGray, minElevation: hm.minElevation, maxElevation: hm.maxElevation, invert: false, intervention: 0, protectCoast: true, protectIslands: true, protectLakes: true, regions: [] });
    // ---------- 城市 ----------
    CSim.CITY_POPULATION = { metropolis: 160000, city: 36000, town: 7000 };
    CSim.cellOf = (doc: any, x: number, y: number) => clampSim(Math.floor(y), 0, doc.H - 1) * doc.W + (((Math.floor(x) % doc.W) + doc.W) % doc.W);
    // 原城市的历史归属可能与其落点所在格不一致。保存当前世界的精细归属基准，
    // 仅在城市和对应边界都未变时沿用；此引用属于当前编辑会话，不写入存档。
    CSim.matchWorldEntries = (entries: any, published: any) => {
        const byCreation = new Map(), byIndex = new Map();
        for (const entry of entries) {
            byCreation.set(entry.sourceCreation ?? entry.id, entry);
            if (Number.isInteger(entry.sourceIndex))
                byIndex.set(entry.sourceIndex, byIndex.has(entry.sourceIndex) ? null : entry);
        }
        // A historical rerun may reorder every table. Only original, untagged
        // entities use their source index. Published edits carry a stable ID.
        return published.map((e: any) => e.creation != null ? byCreation.get(e.creation) : byIndex.get(e.sourceIndex));
    };
    CSim.bindCityAffiliations = (doc: any, world: any) => {
        const layer = world?.human?.layers?.country, wh = world?.human;
        if (!layer || wh.W !== doc.W * 2 || wh.H !== doc.H * 2) {
            delete doc._cityAffiliations;
            return;
        }
        const countries = CSim.matchWorldEntries(doc.countries, world.countries || []).map((e: any) => e?.id ?? -1);
        const provinces = CSim.matchWorldEntries(doc.provinces, world.provinces || []).map((e: any) => e?.id ?? -1);
        const cities = world.cities || [], matched = CSim.matchWorldEntries(doc.cities, cities), origins = new Map();
        for (let i = 0; i < cities.length; i++) {
            const c = cities[i], entry = matched[i];
            if (entry && Number.isFinite(c.x) && Number.isFinite(c.y))
                origins.set(entry.id, {
                    x: c.x, y: c.y, pop: c.pop, type: c.type, country: countries[c.country] ?? -1,
                    province: Number.isInteger(c.province) ? (provinces[c.province] ?? -1) : null,
                    historicalLand: c.historicalLand
                });
        }
        doc._cityAffiliations = { country: layer, province: wh.layers.province, countries, provinces, origins };
    };
    CSim.cityAffiliation = (doc: any, c: any) => {
        const h = CSim.humanView(doc), cell = CSim.cellOf(h, c.x * 2, c.y * 2);
        const at = (i: number) => ({ country: h.land[i] ? h.layers.country[i] : -1, province: h.land[i] ? h.layers.province[i] : -1 });
        const ref = doc._cityAffiliations, origin = ref?.origins.get(c.id);
        if (!origin)
            return at(cell);
        const dx = Math.abs(c.x - origin.x) % doc.W;
        if (Math.min(dx, doc.W - dx) >= 0.0055 || Math.abs(c.y - origin.y) >= 0.0055)
            return at(cell);
        let f = cell;
        if (!h.land[f]) {
            f = -1;
            if (!origin.historicalLand) {
                const fx = cell % h.W, fy = Math.floor(cell / h.W);
                let bestD = Infinity, preferred = false;
                for (let dy = -4; dy <= 4; dy++)
                    for (let dx = -4; dx <= 4; dx++) {
                        const y = fy + dy;
                        if (y < 0 || y >= h.H)
                            continue;
                        const x = ((fx + dx) % h.W + h.W) % h.W, j = y * h.W + x, dist = dx * dx + dy * dy;
                        if (!h.land[j] || dist > bestD)
                            continue;
                        const sameCountry = (ref.countries[ref.country[j]] ?? -1) === origin.country;
                        if (dist < bestD || sameCountry && !preferred) {
                            f = j;
                            bestD = dist;
                            preferred = sameCountry;
                        }
                    }
            }
        }
        if (f < 0)
            return { country: origin.country, province: origin.province ?? -1 };
        const current = at(f);
        const country = current.country === (ref.countries[ref.country[f]] ?? -1) ? origin.country : current.country;
        let province = current.province;
        if (origin.province != null && province === (ref.provinces[ref.province[f]] ?? -1))
            province = origin.province;
        if (country !== origin.country && province >= 0 && CSim.entity(doc, 'province', province)?.country !== country)
            province = CSim.entity(doc, 'province', current.province)?.country === country ? current.province : -1;
        return { country, province };
    };
    CSim.cityInfo = (doc: any, c: any) => {
        const i = CSim.cellOf(doc, c.x, c.y), h = CSim.humanView(doc), hi = CSim.cellOf(h, c.x * 2, c.y * 2), get = (k: string) => { const v = h.layers[k][hi]; return h.land[hi] && v >= 0 ? CSim.entity(doc, k, v) : null; };
        const a = CSim.cityAffiliation(doc, c), origin = doc._cityAffiliations?.origins.get(c.id);
        return { cell: i, land: !!h.land[hi], country: CSim.entity(doc, 'country', a.country), province: CSim.entity(doc, 'province', a.province), culture: get('culture'), religion: get('religion'), language: get('language'), pop: c.pop ?? origin?.pop, type: c.type ?? origin?.type };
    };
    CSim.isCoastal = (doc: any, i: number, A: any) => { for (let k = 0; k < 8; k++) {
        const j = nbr(doc.W, doc.H, i, k);
        if (j >= 0 && doc.terrain[j] <= 0 && (!A || !A.lake[j]))
            return true;
    } return false; };
    // Resolve only provinces touched by this edit. Use the fine political grid even
    // for an island smaller than one settlement-simulation cell.
    CSim.ensureProvinceSeats = (doc: any, ids: any, scores: any = doc._seatScores, beforeChange: any) => {
        const wanted = new Set(ids), pending: any = new Map(), h = CSim.humanView(doc);
        for (const p of doc.provinces)
            if (wanted.has(p.id))
                pending.set(p.id, { p, bestCity: null, rank: -Infinity, cell: -1, score: -Infinity });
        if (!pending.size)
            return false;
        const scoreAt = (x: number, y: number) => scores[CSim.cellOf(doc, x, y)];
        for (const c of doc.cities) {
            const a = CSim.cityAffiliation(doc, c), entry = pending.get(a.province);
            const pixel = CSim.cellOf(h, c.x * 2, c.y * 2);
            if (!entry || a.country !== entry.p.country || !h.land[pixel] || h.layers.province[pixel] !== a.province || h.layers.country[pixel] !== a.country)
                continue;
            if ((entry.p.seat ?? entry.p.autoSeat) === c.id) {
                pending.delete(a.province);
                continue;
            }
            // Existing cities are reused before founding a new settlement.
            const rank = scoreAt(c.x, c.y);
            if (rank > entry.rank || rank === entry.rank && (c.pop || 0) > (entry.bestCity?.pop || 0)) {
                entry.bestCity = c;
                entry.rank = rank;
            }
        }
        if (!pending.size)
            return false;
        const L = h.layers.province, countries = h.layers.country;
        const needsSite = [...pending.values()].some(entry => !entry.bestCity);
        for (let i = 0; needsSite && i < L.length; i++) {
            const entry = pending.get(L[i]);
            if (!entry || entry.bestCity || !h.land[i] || countries[i] !== entry.p.country)
                continue;
            const x = i % h.W, y = Math.floor(i / h.W), score = scores[(y >> 1) * doc.W + (x >> 1)];
            // On equal scores favour a pixel surrounded by its own province.
            if (score < entry.score)
                continue;
            const near = [y > 0 ? i - h.W : -1, i + h.W, i - x + (x + h.W - 1) % h.W, i - x + (x + 1) % h.W];
            const interior = near.reduce((n: number, j: number) => n + (L[j] === entry.p.id ? 1 : 0), 0);
            if (score > entry.score || interior > entry.interior) {
                entry.cell = i;
                entry.score = score;
                entry.interior = interior;
            }
        }
        let changed = false, added = false, lostManualSeat = false, name: any;
        const recordChange = () => { if (!changed)
            beforeChange?.(); changed = true; };
        for (const entry of pending.values()) {
            const p = entry.p;
            let c = entry.bestCity;
            if (!c && entry.cell >= 0) {
                recordChange();
                const x = (entry.cell % h.W + 0.5) / 2, y = (Math.floor(entry.cell / h.W) + 0.5) / 2;
                name ||= CSim.placeNamer(doc);
                const coastal = CSim.isCoastal(doc, CSim.cellOf(doc, x, y)), id = CSim.nextId(doc);
                c = { id, name: name(coastal ? 'port' : 'city', x, y), x, y, size: 'town', pop: CSim.CITY_POPULATION.town,
                    type: coastal ? 'port' : 'market', capital: false, src: p.src === 'auto' ? 'auto' : 'manual' };
                doc.cities.push(c);
                added = true;
            }
            if (p.seat != null || (p.autoSeat ?? null) !== (c?.id ?? null)) {
                recordChange();
                if (p.seat != null)
                    lostManualSeat = true;
                p.seat = null;
                p.autoSeat = c?.id ?? null;
            }
        }
        if (added) {
            CSim.assignCapitals(doc, scores);
            if (doc.cities.every((c: any) => c.src === 'auto'))
                doc.modes.cities = 'auto';
            else
                CSim.touch(doc, 'cities');
        }
        if (lostManualSeat)
            CSim.touch(doc, 'province');
        return changed;
    };
    // Merge settlement sites returned by Society.run into the editing draft.
    // The simulation chooses locations; this step only preserves editor identities and references.
    CSim.mergeGeneratedCities = (doc: any, generated: any, mode: string = 'fill', target: number = Infinity) => {
        if (!Array.isArray(generated))
            throw Error('人文推演没有返回城市结果');
        const old = doc.cities, keep = mode === 'all' ? old.filter((c: any) => c.src !== 'auto') : old.slice();
        const oldAuto = mode === 'all' ? old.filter((c: any) => c.src === 'auto') : [];
        // cfg.towns is the same settlement target used by Society.run; retained cities count toward it.
        const available = Math.max(0, target - keep.length);
        const retainedCapitals = new Set(keep.filter((c: any) => c.capital).map((c: any) => CSim.cityInfo(doc, c).country?.id ?? -1));
        const cell = (c: any) => CSim.cellOf(doc, c.x, c.y), occupied = new Set(keep.map(cell));
        const reusable = new Map();
        for (const c of oldAuto) {
            const i = cell(c);
            if (!reusable.has(i))
                reusable.set(i, c);
        }
        const added = [];
        let validSites = 0;
        for (const candidate of generated) {
            if (!Number.isFinite(candidate.x) || !Number.isFinite(candidate.y) || candidate.y < 0 || candidate.y >= doc.H)
                continue;
            const h = CSim.humanView(doc), hi = CSim.cellOf(h, candidate.x * 2, candidate.y * 2), i = cell(candidate);
            if (!h.land[hi])
                continue;
            validSites++;
            if (occupied.has(i) || added.length >= available)
                continue;
            occupied.add(i);
            const prior = reusable.get(i);
            const sameSite = prior && prior.x === candidate.x && prior.y === candidate.y;
            const c = { ...(sameSite ? prior : { id: CSim.nextId(doc) }), name: candidate.name, x: candidate.x, y: candidate.y,
                size: candidate.size, pop: candidate.pop, type: candidate.type, capital: !!candidate.capital, src: 'auto',
                generated: { pop: candidate.pop, type: candidate.type, size: candidate.size } };
            keep.push(c);
            added.push(c);
        }
        if (available > 0 && !validSites)
            throw Error('世界生成器没有返回陆地上的城市，原有城市未改变');
        const ids = new Set(keep.map((c: any) => c.id)), removed = new Set(old.filter((c: any) => !ids.has(c.id)).map((c: any) => c.id));
        if (!added.length && !removed.size)
            return { added: 0, removed: 0 };
        if (removed.size) {
            for (const p of doc.provinces) {
                if (removed.has(p.seat))
                    p.seat = null;
                if (removed.has(p.autoSeat))
                    p.autoSeat = null;
            }
            for (const r of doc.roads) {
                let changed = false;
                if (removed.has(r.a)) {
                    r.a = null;
                    changed = true;
                }
                if (removed.has(r.b)) {
                    r.b = null;
                    changed = true;
                }
                if (changed && r.src === 'auto')
                    r.needsRebuild = true;
            }
            CSim.touch(doc, 'province');
            CSim.touch(doc, 'roads');
            CSim.touch(doc, 'waterways');
        }
        for (const c of added)
            if (!old.some((existing: any) => existing.id === c.id) && retainedCapitals.has(CSim.cityInfo(doc, c).country?.id ?? -1))
                c.capital = false;
        doc.cities = keep;
        CSim.assignCapitals(doc);
        if (added.length || removed.size) {
            doc.modes.cities = keep.some((c: any) => c.src !== 'auto') ? 'edited' : 'auto';
            doc.updated = Date.now();
        }
        return { added: added.length, removed: removed.size };
    };
    // 每国一座都城：保留玩家指定的；没有的选该国最大、最适宜的城市
    CSim.assignCapitals = (doc: any, suit: any) => {
        let changed = false;
        const byC = new Map();
        for (const c of doc.cities) {
            const info = CSim.cityInfo(doc, c), k = info.country ? info.country.id : -1;
            if (k < 0) {
                if (c.capital)
                    changed = true;
                c.capital = false;
                continue;
            }
            (byC.get(k) || byC.set(k, []).get(k)).push(c);
        }
        const rank: any = { metropolis: 3, city: 2, town: 1 };
        for (const [, list] of byC) {
            const caps = list.filter((c: any) => c.capital);
            if (caps.length === 1)
                continue;
            changed = true;
            for (const c of list)
                c.capital = false;
            const pick = (caps.length ? caps : list).slice().sort((a: any, b: any) => (rank[b.size] || 0) - (rank[a.size] || 0) || (suit ? suit[CSim.cellOf(doc, b.x, b.y)] - suit[CSim.cellOf(doc, a.x, a.y)] : 0))[0];
            pick.capital = true;
            if (pick.size === 'town')
                pick.size = 'city';
        }
        return changed;
    };
    // ---------- 道路与水路 ----------
    const copyRoad = (road: any) => ({ ...road, pts: road.pts.slice(), ...(road.knots && { knots: road.knots.slice() }) });
    CSim.snapshotRoadEdit = (doc: any, ids: any, layer: any) => {
        const roads: any[] = [];
        doc.roads.forEach((road: any, index: number) => {
            if (ids.has(road.id))
                roads.push({ index, road: copyRoad(road) });
        });
        return { roads, mode: doc.modes[layer] };
    };
    CSim.roadClass = (A: any, B: any) => { const r: any = { metropolis: 3, city: 2, town: 1 }; const a = (A.capital ? 3 : r[A.size] || 1), b = (B.capital ? 3 : r[B.size] || 1); return Math.min(a, b) >= 3 ? 'trunk' : Math.min(a, b) >= 2 ? 'regional' : 'local'; };
    CSim.roadKnots = (road: any) => road.knots || road.pts;
    // Interpolate through each knot. Chord-length tangents limit overshoot when one
    // span is much shorter than its neighbours. Points always use continuous longitude.
    CSim.roadCurve = (knots: number[], height: number, start: number = 0, end: number = knots.length / 2 - 1) => {
        if (knots.length <= 4)
            return knots.slice();
        const direction = (i: number) => {
            const dx = knots[i + 2] - knots[i], dy = knots[i + 3] - knots[i + 1], length = Math.hypot(dx, dy);
            return { x: length ? dx / length : 0, y: length ? dy / length : 0, length };
        };
        const out = knots.slice(start * 2, start * 2 + 2), maxY = height - 0.001;
        // Error bound in editor cells, independent of zoom and the input device.
        const tolerance = 1 / 64;
        function sample(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number, depth: number) {
            const vx = dx - ax, vy = dy - ay, length = Math.hypot(vx, vy);
            const bDist = Math.abs(vx * (by - ay) - vy * (bx - ax));
            const cDist = Math.abs(vx * (cy - ay) - vy * (cx - ax));
            if (!length || depth === 12 || Math.max(bDist, cDist) <= tolerance * length) {
                out.push(dx, dy);
                return;
            }
            const abx = (ax + bx) / 2, aby = (ay + by) / 2, bcx = (bx + cx) / 2, bcy = (by + cy) / 2;
            const cdx = (cx + dx) / 2, cdy = (cy + dy) / 2;
            const leftX = (abx + bcx) / 2, leftY = (aby + bcy) / 2;
            const rightX = (bcx + cdx) / 2, rightY = (bcy + cdy) / 2;
            const mx = (leftX + rightX) / 2, my = (leftY + rightY) / 2;
            sample(ax, ay, abx, aby, leftX, leftY, mx, my, depth + 1);
            sample(mx, my, rightX, rightY, cdx, cdy, dx, dy, depth + 1);
        }
        let span = direction(start * 2), previous = start ? direction(start * 2 - 2) : span;
        for (let i = start * 2; i < end * 2; i += 2) {
            const next = i + 4 < knots.length ? direction(i + 2) : span;
            const arm = span.length / 6, ax = knots[i], ay = knots[i + 1], dx = knots[i + 2], dy = knots[i + 3];
            sample(ax, ay, ax + (previous.x + span.x) * arm, clampSim(ay + (previous.y + span.y) * arm, 0, maxY), dx - (span.x + next.x) * arm, clampSim(dy - (span.y + next.y) * arm, 0, maxY), dx, dy, 0);
            previous = span;
            span = next;
        }
        return out;
    };
    const roadEpsilon = 0.0005; // Published points have Float32 precision.
    // Pick handles on the existing trace. Branches and endpoints partition the
    // simplification, so even a straight through-road keeps its junction handles.
    CSim.roadEditView = (doc: any, road: any) => {
        if (road.knots || road.src === 'manual' || road.pts.length < 4)
            return road;
        const crossings: any[] = [];
        for (const other of doc.roads) {
            if (other.id === road.id || other.kind !== road.kind)
                continue;
            for (const end of [0, other.pts.length - 2]) {
                const x = other.pts[end], y = other.pts[end + 1];
                const hit = roadProjection(road, x, y, doc.W, roadEpsilon);
                if (hit)
                    crossings.push(hit);
            }
        }
        crossings.sort((a: any, b: any) => a.segment - b.segment || a.t - b.t);
        let pts = road.pts;
        const anchors = new Set([0]);
        if (crossings.length) {
            pts = [road.pts[0], road.pts[1]];
            let n = 0;
            for (let i = 2; i < road.pts.length; i += 2) {
                let endIsJunction = false;
                while (n < crossings.length && crossings[n].segment === i) {
                    const hit = crossings[n++], x = hit.x - hit.shift;
                    if (Math.hypot(x - road.pts[i], hit.y - road.pts[i + 1]) <= roadEpsilon)
                        endIsJunction = true;
                    else {
                        if (Math.hypot(x - pts.at(-2), hit.y - pts.at(-1)) > roadEpsilon)
                            pts.push(x, hit.y);
                        anchors.add(pts.length - 2);
                    }
                }
                pts.push(road.pts[i], road.pts[i + 1]);
                if (endIsJunction)
                    anchors.add(pts.length - 2);
            }
        }
        anchors.add(pts.length - 2);
        const required = Array.from(anchors), stack: any[] = [];
        for (let i = 1; i < required.length; i++)
            stack.push([required[i - 1], required[i]]);
        const tolerance = Math.max(.75, doc.W / 400);
        while (stack.length) {
            const [a, b] = stack.pop(), dx = pts[b] - pts[a], dy = pts[b + 1] - pts[a + 1], norm = dx * dx + dy * dy;
            let split = -1, maxError = tolerance * tolerance;
            for (let i = a + 2; i < b; i += 2) {
                const x = pts[i] - pts[a], y = pts[i + 1] - pts[a + 1];
                const t = norm ? clampSim((x * dx + y * dy) / norm, 0, 1) : 0;
                const error = (x - t * dx) ** 2 + (y - t * dy) ** 2;
                if (error > maxError) {
                    split = i;
                    maxError = error;
                }
            }
            if (split >= 0) {
                anchors.add(split);
                stack.push([a, split], [split, b]);
            }
        }
        const knots = [];
        for (const i of Array.from(anchors).sort((a, b) => a - b))
            knots.push(pts[i], pts[i + 1]);
        return { ...road, pts, knots };
    };
    // A sample offset is the x coordinate's index in the flat, continuous polyline.
    // Each control point occurs in order in that polyline, including junctions.
