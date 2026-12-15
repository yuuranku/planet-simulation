        // Brush previews call the same renderer as published map tiles. The worker
        // reuses immutable climate fields and two scratch elevation rasters; no
        // brush operation or exception can mutate the displayed world's terrain.
        const baseDepth = depthSoft;
        let scratch;
        function renderTerrainPatch(req, patch, projection) {
            return G.Noise.withCoastContext(coastCtx, () => renderTerrainPatchBody(req, patch, projection));
        }
        function renderTerrainPatchBody(req, patch, projection) {
            G.Noise.setCoastVersion(coastV);
            const { x, y, w, h, values } = patch;
            if (!scratch) {
                scratch = { physical: elev.slice(), marine: liftedBeds ? marineElev.slice() : null, display: elevD.slice(), sea: depthSoft.slice(), buffers: Object.create(null) };
                if (faithful)
                    for (const field of [scratch.physical, scratch.display])
                        G.Noise.bindTerrain(field, P.terrainImport);
            }
            if (projection && !scratch.marine)
                scratch.marine = marineElev.slice();
            const modified = new Uint8Array(w * h);
            const water = scratch.water = { outlineLakes: projection?.outlineLakes }, restored = [];
            let hasWater = false, changed = false;
            function project(name, field, k, value) {
                if (!field || field[k] === value)
                    return;
                if (!water[name]) {
                    water[name] = scratch.buffers[name] || (scratch.buffers[name] = field.slice());
                    restored.push([water[name], field]);
                }
                water[name][k] = value;
            }
            function visit(fn) {
                for (let j = 0; j < h; j++)
                    for (let i = 0; i < w; i++)
                        fn((y + j) * W + ((x + i) % W + W) % W, j * w + i);
            }
            try {
                visit((k, i) => {
                    const z = values[i], before = elev[k];
                    const projectedWet = projection && !!projection.lake[k];
                    const shifted = projection && (projectedWet !== !!Hy.lake[k] || projectedWet && projection.surface[k] !== elevD[k]);
                    if (z === before && !shifted)
                        return;
                    changed = true;
                    modified[i] = 1;
                    scratch.physical[k] = z;
                    const wet = !!Hy.lake[k], surface = Hy.lakeLv?.[k] ?? elevD[k];
                    const keepLake = projection ? projectedWet : wet && (z <= 0 || G.TerrainImport.retainsLake(before, z, wet, surface));
                    scratch.display[k] = projectedWet ? projection.surface[k] : wet && !keepLake ? z : G.TerrainImport.editedDisplay(before, z, elevD[k], wet, keepLake);
                    if (scratch.marine)
                        scratch.marine[k] = z <= 0 && keepLake ? Math.max(.5, projection ? projection.surface[k] : surface) : z;
                    if (!projection && keepLake !== wet) {
                        project('lake', Hy.lake, k, +keepLake);
                        project('lakeView', LAKE_VIEW, k, 0);
                        project('lakeRel', LREL, k, 300);
                        project('lakeNear', LNR, k, 255);
                        project('lakeLv', LLV, k, 0);
                        project('lakeSize', Hy.lakeSize, k, 0);
                    }
                    project('inputLakes', inputLakes, k, +(z <= 0 && keepLake));
                    if ((before > 0) !== (z > 0)) {
                        project('wetSoft', Hy.wetSoft, k, 0);
                        project('deltaSoft', Hy.deltaSoft, k, 0);
                    }
                    if (z <= 0 || before <= 0)
                        hasWater = true;
                });
                if (!changed)
                    return null;
                if (hasWater) {
                    const at = seaDepthSampler((xx, yy) => scratch.physical[yy * W + xx], W, H);
                    visit((k) => { scratch.sea[k] = at(k % W, Math.floor(k / W)); });
                }
                const style = STYLES[req.aux?.style] || STYLES.default;
                const openWater = hasWater && (style.seaSmooth || req.topic === 'compo') && req.aux?.depth !== false;
                scratch.open = null;
                if (openWater) {
                    scratch.open = scratch.openBuffer || (scratch.openBuffer = new Float32Array(W * H));
                    refreshOpenDepth(scratch.sea, scratch.open, W, H, req);
                }
                const compoMargin = req.topic === 'compo' && req.aux?.coast !== false ? Math.ceil(19 * Math.min(3, Math.max(1, req.aux?.dpr || 1))) + 2 : 0;
                const pad = (compoMargin + (req.pad || 0)) * req.s + 4;
                const left = Math.floor(req.x0 - pad), top = Math.max(0, Math.floor(req.y0 - pad));
                const width = Math.min(W, Math.ceil(req.x0 + req.w * req.s + pad) - left), height = Math.min(H, Math.ceil(req.y0 + req.h * req.s + pad)) - top;
                if ((water.lake || water.lakeRel) && req.aux?.lakes !== false) {
                    const zr = W / (req.s * 1400), minLake = zr < 2.5 ? 40 : zr < 7 ? 8 : 0;
                    const lakes = water.lake || Hy.lake, size = water.lakeSize || Hy.lakeSize, view = water.lakeView || LAKE_VIEW;
                    water.view = view;
                    if (!LREL && minLake && size) {
                        const field = scratch.buffers.filteredView || (scratch.buffers.filteredView = new Float32Array(W * H));
                        for (let j = top; j < top + height; j++)
                            for (let i = left; i < left + width; i++) {
                                const k = j * W + ((i % W) + W) % W;
                                field[k] = visibleLake(k, minLake, lakes, size, view);
                            }
                        water.view = field;
                    }
                    if (water.lakeRel) {
                        water.rel = water.lakeRel;
                        if (minLake && size) {
                            const key = 'filteredRel' + minLake;
                            const base = lakeRels[minLake] || (lakeRels[minLake] = hideRel(minLake));
                            water.rel = scratch.buffers[key] || (scratch.buffers[key] = base.slice());
                            restored.push([water.rel, base]);
                            visit(k => { water.rel[k] = lakes[k] && size[k] < minLake ? 300 : water.lakeRel[k]; });
                        }
                        else
                            G.Hydro.bindLakeGeometry(water.rel);
                    }
                    if (style.lakeDepth && water.lake) {
                        water.depth = scratch.buffers.depth || (scratch.buffers.depth = new Float32Array(W * H));
                        patchLakeDepth(water.depth, lakes, size, left, top, width, height);
                    }
                }
                if (!faithful && !req.preview && req.s < .9) {
                    G.Noise.prepareCoastPatch(scratch.marine || scratch.physical, W, H, left, top, width, height);
                    if (water.rel)
                        G.Noise.prepareCoastPatch(water.rel, W, H, left, top, width, height);
                }
                if (projection) {
                    Object.assign(water, { lake: projection.lake, rel: projection.rel, lakeNear: projection.lakeNear, lakeLv: projection.lakeLv });
                    if (style.lakeDepth)
                        water.depth = projection.depth;
                }
                const pixels = render(req, scratch);
                // Leave untouched vectors and labels on the original map. Where the
                // physical sampling stencil changed, the native raster replaces it.
                const prefix = new Uint32Array((w + 1) * (h + 1)), stride = w + 1;
                for (let j = 0; j < h; j++) {
                    let sum = 0;
                    for (let i = 0; i < w; i++) {
                        sum += modified[j * w + i];
                        prefix[(j + 1) * stride + i + 1] = prefix[j * stride + i + 1] + sum;
                    }
                }
                const radius = Math.ceil((openWater || water.lake ? 12 : 3) + req.s);
                for (let j = 0; j < req.h; j++) {
                    const gy = Math.floor(req.y0 + (j + .5) * req.s) - y, top = Math.max(0, gy - radius), bottom = Math.min(h, gy + radius + 1);
                    for (let i = 0; i < req.w; i++) {
                        const gx = Math.floor(req.x0 + (i + .5) * req.s) - x, left = Math.max(0, gx - radius), right = Math.min(w, gx + radius + 1);
                        if (bottom <= top || right <= left || prefix[bottom * stride + right] - prefix[top * stride + right] - prefix[bottom * stride + left] + prefix[top * stride + left] === 0)
                            pixels[(j * req.w + i) * 4 + 3] = 0;
                    }
                }
                return pixels;
            }
            finally {
                visit((k) => { scratch.physical[k] = elev[k]; if (scratch.marine)
                    scratch.marine[k] = marineElev[k]; scratch.display[k] = elevD[k]; if (hasWater)
                    scratch.sea[k] = depthSoft[k]; for (const [local, base] of restored)
                    local[k] = base[k]; });
            }
        }
        // 与 render 相同的带细节起伏的地表高程（城市图等高线用，保证与晕渲一致）
        function sampleElev(gx, gy, s, detail) {
            return G.Noise.withCoastContext(coastCtx, () => sampleElevBody(gx, gy, s, detail));
        }
        function sampleElevBody(gx, gy, s, detail) {
            G.Noise.setCoastVersion(coastV);
            if (P.surveyedRelief) return P.surveyedRelief(gx, gy);
            if (faithful)
                return G.Noise.terrainSurface(elevD, W, H, gx, gy);
            let cv = G.Noise.coastSurface(marineElev, W, H, gx, gy, true);
            const q = lakeAt(inputLakeAt(inputLakes, gx, gy) ? null : LREL, gx, gy, true), lkv = q[0], Lp = q[1], nearLk = q[2] === 1;
            if (nearLk && lkv <= 0 && (q[4] || !oceanCell(gx, gy)))
                return Lp;
            const wq = G.Noise.elevPos(marineElev, W, H, gx, gy);
            let e = G.Noise.coastElev(wq ? G.Noise.surfaceRaw(elevD, W, H, wq[0], wq[1]) : G.Noise.surfaceRaw(elevD, W, H, gx, gy), cv, marineElev, W, H, gx, gy);
            const octs = Math.min(5, Math.ceil(Math.log2(1 / s)) + 1);
            const aboveL = nearLk && cv > 0 && e > Lp - 0.5, lkFloor = Lp + 0.5 - (1 - q[3]) * 60, aw = nearLk && cv > 0 ? lakeLiftW(e, Lp) : 0;
            if (q[4] && cv > 0)
                e = G.Noise.drawnBankHeight(e, Lp, lkv / 100);
            else {
                if (aboveL)
                    e = Lp + G.Noise.coastLimit(e - Lp, lkv, LREL, W, H, gx, gy);
                if (aw > 0 && lkv > 0 && e < lkFloor)
                    e += (lkFloor - e) * aw;
            }
            const amp = (e > 0 ? 16 + Math.min(200, e * 0.04) : Math.min(60, 16 + (-e) * 0.02)) * (e > 0 ? (detail || 1) : 1);
            const d = wrappedReliefNoise(gx, gy, octs, amp);
            if (LREL) {
                if (cv > 0 && e > 0) {
                    const E0 = amp * 2.2, e1 = lowDetail(e, d, E0);
                    const lw = q[3] * aw;
                    e = lw > 0 ? e1 + (Lp + lowDetail(e - Lp, d, E0) - e1) * lw : e1;
                }
                else
                    e += d * Math.min(1, Math.abs(e) / (amp * 2.2));
                if (aw > 0 && lkv > 0 && e < lkFloor)
                    e += (lkFloor - e) * aw;
                return e;
            }
            return e + d * Math.min(1, Math.abs(e) / (amp * 2.2)) * (1 - Math.min(1, G.Noise.surfaceRaw(LAKE_VIEW, W, H, gx, gy) * 3));
        }
        return { render, renderTerrainPatch, pal, sampleElev, samplePopulation, political, setLakePorts };
