        // Brush previews call the same renderer as published map tiles. The worker
        // reuses immutable climate fields and two scratch elevation rasters; no
        // brush operation or exception can mutate the displayed world's terrain.
        const baseDepth = depthSoftRen;
        let scratch: any;
        function renderTerrainPatch(req: any, patch: any, projection: any) {
            return G.Noise.withCoastContext(coastCtx, () => renderTerrainPatchBody(req, patch, projection));
        }
        function renderTerrainPatchBody(req: any, patch: any, projection: any) {
            G.Noise.setCoastVersion(coastV);
            const { x, y, w, h, values } = patch;
            if (!scratch) {
                scratch = { physical: elevRen.slice(), marine: liftedBeds ? marineElev.slice() : null, display: elevDRen.slice(), sea: depthSoftRen.slice(), buffers: Object.create(null) };
                if (faithful) {
                    for (const field of [scratch.physical, scratch.display, scratch.marine])
                        if (field) G.Noise.bindTerrain(field, PRen.terrainImport);
                    if (surveyedRen && scratch.marine)
                        G.Noise.bindSurveyedShore(scratch.marine, PRen.surveyedShore);
                }
            }
            if (projection && !scratch.marine) {
                scratch.marine = marineElev.slice();
                if (faithful) {
                    G.Noise.bindTerrain(scratch.marine, PRen.terrainImport);
                    if (surveyedRen) G.Noise.bindSurveyedShore(scratch.marine, PRen.surveyedShore);
                }
            }
            const modified = new Uint8Array(w * h);
            const water: any = scratch.water = { outlineLakes: projection?.outlineLakes }, restored: any[] = [];
            let hasWater = false, changed = false;
            function project(name: string, field: { [index: number]: number; slice(): ArrayLike<number> } | null | undefined, k: number, value: number): void {
                if (!field || field[k] === value)
                    return;
                if (!water[name]) {
                    water[name] = scratch.buffers[name] || (scratch.buffers[name] = field.slice());
                    restored.push([water[name], field]);
                }
                water[name][k] = value;
            }
            function visit(fn: (k: number, i: number) => void) {
                for (let j = 0; j < h; j++)
                    for (let i = 0; i < w; i++)
                        fn((y + j) * WRen + ((x + i) % WRen + WRen) % WRen, j * w + i);
            }
            try {
                visit((k: number, i: number) => {
                    const z = values[i], before = elevRen[k];
                    const projectedWet = projection && !!projection.lake[k];
                    const shifted = projection && (projectedWet !== !!HyRen.lake[k] || projectedWet && projection.surface[k] !== elevDRen[k]);
                    if (z === before && !shifted)
                        return;
                    changed = true;
                    modified[i] = 1;
                    scratch.physical[k] = z;
                    const wet = !!HyRen.lake[k], surface = HyRen.lakeLv?.[k] ?? elevDRen[k];
                    const keepLake = projection ? projectedWet : wet && (z <= 0 || G.TerrainImport.retainsLake(before, z, wet, surface));
                    scratch.display[k] = projectedWet ? projection.surface[k] : wet && !keepLake ? z : G.TerrainImport.editedDisplay(before, z, elevDRen[k], wet, keepLake);
                    if (scratch.marine)
                        scratch.marine[k] = z <= 0 && keepLake ? Math.max(.5, projection ? projection.surface[k] : surface) : z;
                    if (!projection && keepLake !== wet) {
                        project('lake', HyRen.lake, k, +keepLake);
                        project('lakeView', LAKE_VIEW, k, 0);
                        project('lakeRel', LREL, k, 300);
                        project('lakeNear', LNR, k, 255);
                        project('lakeLv', LLV, k, 0);
                        project('lakeSize', HyRen.lakeSize, k, 0);
                    }
                    project('inputLakes', inputLakesRen, k, +(z <= 0 && keepLake));
                    if ((before > 0) !== (z > 0)) {
                        project('wetSoft', HyRen.wetSoft, k, 0);
                        project('deltaSoft', HyRen.deltaSoft, k, 0);
                    }
                    if (z <= 0 || before <= 0)
                        hasWater = true;
                });
                if (!changed)
                    return null;
                if (hasWater) {
                    const at = seaDepthSampler((xx: number, yy: number) => scratch.physical[yy * WRen + xx], WRen, HRen);
                    visit((k: number) => { scratch.sea[k] = at(k % WRen, Math.floor(k / WRen)); });
                }
                const style = (STYLES as any)[req.aux?.style] || STYLES.default;
                const openWater = hasWater && (style.seaSmooth || req.topic === 'compo') && req.aux?.depth !== false;
                scratch.open = null;
                if (openWater) {
                    scratch.open = scratch.openBuffer || (scratch.openBuffer = new Float32Array(WRen * HRen));
                    refreshOpenDepth(scratch.sea, scratch.open, WRen, HRen, req);
                }
                const compoMargin = req.topic === 'compo' && req.aux?.coast !== false ? Math.ceil(19 * Math.min(3, Math.max(1, req.aux?.dpr || 1))) + 2 : 0;
                const pad = (compoMargin + (req.pad || 0)) * req.s + 4;
                const left = Math.floor(req.x0 - pad), top = Math.max(0, Math.floor(req.y0 - pad));
                const width = Math.min(WRen, Math.ceil(req.x0 + req.w * req.s + pad) - left), height = Math.min(HRen, Math.ceil(req.y0 + req.h * req.s + pad)) - top;
                if ((water.lake || water.lakeRel) && req.aux?.lakes !== false) {
                    const zr = WRen / (req.s * 1400), minLake = zr < 2.5 ? 40 : zr < 7 ? 8 : 0;
                    const lakes = water.lake || HyRen.lake, size = water.lakeSize || HyRen.lakeSize, view = water.lakeView || LAKE_VIEW;
                    water.view = view;
                    if (!LREL && minLake && size) {
                        const field = scratch.buffers.filteredView || (scratch.buffers.filteredView = new Float32Array(WRen * HRen));
                        for (let j = top; j < top + height; j++)
                            for (let i = left; i < left + width; i++) {
                                const k = j * WRen + ((i % WRen) + WRen) % WRen;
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
                            visit((k: number) => { water.rel[k] = lakes[k] && size[k] < minLake ? 300 : water.lakeRel[k]; });
                            G.Hydro.bindLakeGeometry(water.rel);
                        }
                        else
                            G.Hydro.bindLakeGeometry(water.rel);
                    }
                    if (style.lakeDepth && water.lake) {
                        water.depth = scratch.buffers.depth || (scratch.buffers.depth = new Float32Array(WRen * HRen));
                        patchLakeDepth(water.depth, lakes, size, left, top, width, height);
                    }
                }
                if (projection) {
                    Object.assign(water, { lake: projection.lake, rel: projection.rel, lakeNear: projection.lakeNear, lakeLv: projection.lakeLv });
                    if (style.lakeDepth)
                        water.depth = projection.depth;
                    // 预览的湖岸几何在渲染器私有 coastCtx 下也要登记，否则采样不到 LAKE_WARP 扭曲（工人侧在默认上下文的绑定不适用）。
                    if (projection.rel)
                        G.Hydro.bindLakeGeometry(projection.rel);
                }
                if (!faithful && !req.preview && req.s < .9) {
                    // 写入范围要覆盖 buildCoastDT 分块采样范围（16 格块 + 2.5 边距 + 双线性模板约 20.5 格），
                    // 首次建缓存从基准派生场拷贝而非零填充，避免块边界外出现伪岸线；高纬经向随 1/lowCos 放大。
                    const coastPadY = 24;
                    const yLo = Math.max(0, top - coastPadY), yHi = Math.min(HRen, top + height + coastPadY);
                    const lowCos = Math.max(.15, Math.min(Math.sin((yLo + .5) * Math.PI / HRen), Math.sin((yHi - .5) * Math.PI / HRen)));
                    const coastPadX = Math.min(WRen >> 1, Math.ceil(coastPadY / lowCos));
                    G.Noise.prepareCoastPatch(scratch.marine || scratch.physical, WRen, HRen, left - coastPadX, top - coastPadY, width + coastPadX * 2, height + coastPadY * 2, scratch.marine ? marineElev : elevRen);
                    if (water.rel)
                        G.Noise.prepareCoastPatch(water.rel, WRen, HRen, left - coastPadX, top - coastPadY, width + coastPadX * 2, height + coastPadY * 2, LREL);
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
                const rectSum = (top: number, bottom: number, left: number, right: number) =>
                    right <= left ? 0 : prefix[bottom * stride + right] - prefix[top * stride + right] - prefix[bottom * stride + left] + prefix[top * stride + left];
                for (let j = 0; j < req.h; j++) {
                    const gy = Math.floor(req.y0 + (j + .5) * req.s) - y, top = Math.max(0, gy - radius), bottom = Math.min(h, gy + radius + 1);
                    for (let i = 0; i < req.w; i++) {
                        let gx = ((Math.floor(req.x0 + (i + .5) * req.s) - x) % WRen + WRen) % WRen;
                        let hit = 0;
                        if (bottom > top) {
                            if (w >= WRen) {
                                const lo = gx - radius, hi = gx + radius + 1;
                                if (lo < 0) hit = rectSum(top, bottom, 0, Math.min(w, hi)) + rectSum(top, bottom, Math.max(0, WRen + lo), WRen);
                                else if (hi > WRen) hit = rectSum(top, bottom, Math.max(0, lo), WRen) + rectSum(top, bottom, 0, Math.min(w, hi - WRen));
                                else hit = rectSum(top, bottom, lo, hi);
                            } else {
                                if (gx >= WRen - radius) gx -= WRen;
                                hit = rectSum(top, bottom, Math.max(0, gx - radius), Math.min(w, gx + radius + 1));
                            }
                        }
                        if (hit === 0)
                            pixels[(j * req.w + i) * 4 + 3] = 0;
                    }
                }
                return pixels;
            }
            finally {
                visit((k: number) => { scratch.physical[k] = elevRen[k]; if (scratch.marine)
                    scratch.marine[k] = marineElev[k]; scratch.display[k] = elevDRen[k]; if (hasWater)
                    scratch.sea[k] = depthSoftRen[k]; for (const [local, base] of restored)
                    local[k] = base[k]; });
                // 还原 scratch 后清理 coastCtx 中以复用数组为键的局部派生缓存，避免后续远景/preview/撤销命中脏缓存。
                if (G.Noise.clearCoastCache) {
                    G.Noise.clearCoastCache(scratch.physical);
                    if (scratch.marine) G.Noise.clearCoastCache(scratch.marine);
                    if (water.rel) G.Noise.clearCoastCache(water.rel);
                }
            }
        }
        // 与 render 相同的带细节起伏的地表高程（城市图等高线用，保证与晕渲一致）
        function sampleElev(gx: number, gy: number, s: number, detail: number) {
            return G.Noise.withCoastContext(coastCtx, () => sampleElevBody(gx, gy, s, detail));
        }
        function sampleElevBody(gx: number, gy: number, s: number, detail: number) {
            G.Noise.setCoastVersion(coastV);
            if (PRen.surveyedRelief) return PRen.surveyedRelief(gx, gy);
            if (faithful)
                return G.Noise.terrainSurface(elevDRen, WRen, HRen, gx, gy);
            let cv = G.Noise.coastSurface(marineElev, WRen, HRen, gx, gy, true);
            const q = lakeAt(inputLakeAt(inputLakesRen, gx, gy) ? null : LREL, gx, gy, true), lkv = q[0], Lp = q[1], nearLk = q[2] === 1;
            if (nearLk && lkv <= 0 && (q[4] || !oceanCell(gx, gy)))
                return Lp;
            const wq = G.Noise.elevPos(marineElev, WRen, HRen, gx, gy);
            let e = G.Noise.coastElev(wq ? G.Noise.surfaceRaw(elevDRen, WRen, HRen, wq[0], wq[1]) : G.Noise.surfaceRaw(elevDRen, WRen, HRen, gx, gy), cv, marineElev, WRen, HRen, gx, gy);
            const octs = Math.min(5, Math.ceil(Math.log2(1 / s)) + 1);
            const aboveL = nearLk && cv > 0 && e > Lp - 0.5, lkFloor = Lp + 0.5 - (1 - q[3]) * 60, aw = nearLk && cv > 0 ? lakeLiftW(e, Lp) : 0;
            if (q[4] && cv > 0)
                e = G.Noise.drawnBankHeight(e, Lp, lkv / 100);
            else {
                if (aboveL)
                    e = Lp + G.Noise.coastLimit(e - Lp, lkv, LREL, WRen, HRen, gx, gy);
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
            return e + d * Math.min(1, Math.abs(e) / (amp * 2.2)) * (1 - Math.min(1, G.Noise.surfaceRaw(LAKE_VIEW, WRen, HRen, gx, gy) * 3));
        }
        // @ts-ignore 段内 return 在拼装后回到函数内，单独成段时是顶层 return
        return { render, renderTerrainPatch, pal, sampleElev, samplePopulation, political, setLakePorts, marineField: marineElev };
