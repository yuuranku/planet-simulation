    const FLAG_T = 1, FLAG_COAST = 32, FLAG_PRECISE = 64;
    function reliefBounds(box: any, coast = false) {
        if (!box || !(coast || doc().sculptOrigin))
            return box;
        const pad = C.coastReach + 1;
        return [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad];
    }
    function flagsArr() { const N = doc().W * doc().H; if (!S.flags || S.flags.length !== N) {
        S.flags = new Uint8Array(N);
        S.D = new Float32Array(N);
    } return S.flags; }
    function prepTerrain() {
        const d = doc(), T = d.terrain, B = terrainBase().T, F = flagsArr(), D = S.D, box = S.dirtyBox;
        const generated = d.generatedElevation, originalFull = S.full?.full || C.oceanBase(d).full;
        const partial = box && S.terrainFlags === F && S.terrainArray === T && S.terrainBase === B && Number.isInteger(S.terrainChanged);
        let rawGenerated = !!generated && !d.preciseOutline && !d.fineOutline && (!partial || S.rawGenerated);
        let count = partial ? S.terrainChanged : 0;
        const bounds = partial && S.terrainBounds ? S.terrainBounds : [d.W, d.H, -1, -1];
        const update = (i: any) => {
            const wasChanged = partial && (F[i] & (FLAG_T | FLAG_PRECISE));
            const precise = d.preciseOutline?.[i] || 0, original = S.baseDoc?.preciseOutline?.[i] || 0;
            const flip = (T[i] > 0) !== (B[i] > 0);
            let flags = F[i] & FLAG_COAST, delta = T[i] - B[i];
            if (fineMaskChanged(d, S.baseDoc, i) || precise !== original ||
                (precise && (delta !== 0 || (d.preciseHeight?.[i] || 0) !== (S.baseDoc?.preciseHeight?.[i] || 0) ||
                    (d.preciseOrigin?.[i] || 0) !== (S.baseDoc?.preciseOrigin?.[i] || 0))))
                flags |= FLAG_PRECISE;
            if (precise && precise !== 3 && flip)
                delta = 0;
            if (delta !== 0) {
                flags |= FLAG_T;
                rawGenerated = false;
            }
            if (generated) {
                const fw = d.W * 2, f = Math.floor(i / d.W) * 2 * fw + (i % d.W) * 2;
                if (generated[f] !== originalFull[f] || generated[f + 1] !== originalFull[f + 1] ||
                    generated[f + fw] !== originalFull[f + fw] || generated[f + fw + 1] !== originalFull[f + fw + 1])
                    flags |= FLAG_T;
            }
            if (wasChanged)
                count--;
            if (flags & (FLAG_T | FLAG_PRECISE)) {
                count++;
                const x = i % d.W, y = Math.floor(i / d.W);
                bounds[0] = Math.min(bounds[0], x);
                bounds[1] = Math.min(bounds[1], y);
                bounds[2] = Math.max(bounds[2], x);
                bounds[3] = Math.max(bounds[3], y);
            }
            D[i] = delta;
            F[i] = flags;
        };
        if (partial) {
            const x0 = Math.floor(box[0]) - 2, x1 = Math.ceil(box[2]) + 2, y0 = Math.max(0, Math.floor(box[1]) - 2), y1 = Math.min(d.H - 1, Math.ceil(box[3]) + 2), width = Math.min(d.W, x1 - x0 + 1);
            for (let y = y0; y <= y1; y++)
                for (let x = 0; x < width; x++)
                    update(y * d.W + (((x0 + x) % d.W) + d.W) % d.W);
        }
        else
            for (let i = 0; i < T.length; i++)
                update(i);
        S.terrainBounds = count ? bounds : null;
        S.rawGenerated = rawGenerated;
        S.terrainFlags = F;
        S.terrainArray = T;
        S.terrainBase = B;
        S.terrainChanged = count;
        S.anyChange = count > 0;
        S.baseDirty = false;
        S.rev = (S.rev || 0) + 1;
    }
    const editingTerritory = () => ['country', 'province'].includes(S.step);
    const TERRITORY_ALPHA = 126;
    function prepLabels() {
        if (S.busy && terrainNeedsRebuild() && !GEO_STEPS.includes(S.step))
            return;
        const layer = !S.ro && C.LABELS.includes(curLayer()) ? curLayer() : null;
        const previewLayer = layer;
        if (previewLayer)
            updateHumanLand();
        const wasLive = S.liveHuman, previous = S.humanPreview;
        S.liveHuman = !!(layer && S.stroke?.kind === 'label');
        if (S.liveHuman) {
            S.labelDirty = false;
            // 空白创作的人文色块已有单独画布，涂抹不改变地形缓存。
            if (follow()) S.rev = (S.rev || 0) + 1;
            return;
        }
        const preview = previewLayer ? G.CreationHumanPreview.build(doc(), previewLayer, layer ? S.sel[layer] : null, follow() && !editingTerritory() ? S.baseDoc : null, S.humanRevision || 0, S.previewChanges, !!S.terrainPreview) : null;
        S.humanPreview = layer ? preview : null;
        const cultureId = layer === 'language' ? S.sel.culture : null;
        const h = doc().human, outline = S.cultureOutline;
        if (cultureId == null)
            S.cultureOutline = null;
        else if (outline?.id !== cultureId || outline.field !== h.layers.culture || outline.land !== h.land) {
            S.cultureOutline = { id: cultureId, field: h.layers.culture, land: h.land, path: G.CreationHumanPreview.cultureOutline(h, cultureId) };
        }
        S.cityCountryPath = preview?.paths?.find((v: any) => v.kind === 'country')?.path;
        S.cityProvincePath = preview?.paths?.find((v: any) => v.kind === 'province')?.path;
        S.cityFrontierPath = preview?.frontierPath;
        S.previewChanges = [];
        S.politicalPaths = S.humanPreview?.paths || null;
        S.politicalLabels = S.humanPreview?.labels || [];
        S.selPath = S.humanPreview?.selPath || null;
        S.labelDirty = false;
        if (follow() && (wasLive || previous?.sample !== S.humanPreview?.sample))
            S.rev = (S.rev || 0) + 1;
    }
    // 国省归属以半透明色覆盖真实地形。颜色和边界取自同一组细网格曲线。
    function renderHumanScreen(box?: any) {
        const d = doc(), h = d.human, p = vp(), rq = editingTerritory() ? dpr : Math.min(dpr, 1.5), overlay = S.humanPreview;
        const w = Math.max(8, Math.round((S.vw || 800) * rq)), height = Math.max(8, Math.round((S.vh || 600) * rq));
        if (!scr) {
            scr = document.createElement('canvas');
            scrCtx = scr.getContext('2d');
        }
        if (scr.width !== w || scr.height !== height) {
            scr.width = w;
            scr.height = height;
        }
        if (!overlay)
            return;
        const territory = editingTerritory();
        const live = S.liveHuman && S.stroke, viewKey = [w, height, p.s, p.x0, p.y0, curLayer(), app.aux?.elev, app.aux?.relief, S.terrainPreview?.key].join(':');
        if (!S.humanCanvas)
            S.humanCanvas = document.createElement('canvas');
        const raw = S.humanCanvas, rawCtx = raw.getContext('2d');
        if (raw.width !== w || raw.height !== height) {
            raw.width = w;
            raw.height = height;
            S.humanImg = null;
        }
        if (!S.humanImg) {
            S.humanImg = rawCtx.createImageData(w, height);
            box = null;
        }
        if (viewKey !== S.humanScreenKey)
            box = null;
        const compose = () => {
            scrCtx.setTransform(1, 0, 0, 1, 0, 0);
            scrCtx.clearRect(0, 0, w, height);
            scrCtx.drawImage(raw, 0, 0);
            scrCtx.globalCompositeOperation = 'destination-in';
            if (!app.map.drawSurfaceMask(scrCtx, w, height))
                scrCtx.clearRect(0, 0, w, height);
            scrCtx.globalCompositeOperation = 'source-over';
        };
        if (viewKey === S.humanScreenKey && S.humanScreenRev === S.rev) {
            compose();
            return;
        }
        if (S.territoryFrame) {
            cancelAnimationFrame(S.territoryFrame);
            S.territoryFrame = 0;
            // A preview is not an exact base for a partial brush update.
            box = null;
        }
        S.humanScreenKey = viewKey;
        S.humanScreenRev = S.rev;
        const img = S.humanImg, out = img.data, full = S.terrainPreview?.elev || S.full?.display || S.full?.full, FW = h.W, FH = h.H;
        if (!overlay.hasChanges && !live) {
            out.fill(0);
            rawCtx.clearRect(0, 0, w, height);
            compose();
            return;
        }
        let X0 = 0, Y0 = 0, X1 = w, Y1 = height;
        if (box) {
            const region = screenBox(box, p, rq, w, height, d.W);
            if (!region) {
                compose();
                return;
            }
            [X0, Y0, X1, Y1] = region;
        }
        for (let y = Y0; y < Y1; y++)
            out.fill(0, (y * w + X0) * 4, (y * w + X1) * 4);
        const liveSample: any = live ? liveLabelSampler(h, curLayer(), live) : null;
        const elevation = (x: any, y: any) => { if (!full)
            return 0; x = ((x % FW) + FW) % FW; y = clampStudio(y, 0, FH - 1.001); const ix = Math.floor(x), iy = Math.floor(y), tx = x - ix, ty = y - iy, j = iy * FW, k = Math.min(FH - 1, iy + 1) * FW, nx = (ix + 1) % FW; return (full[j + ix] * (1 - tx) + full[j + nx] * tx) * (1 - ty) + (full[k + ix] * (1 - tx) + full[k + nx] * tx) * ty; };
        const sMap = 2 / (p.s * rq), cellKm = 2 * Math.PI * (d.radius || 6400) / FW, Z = 12 * Math.pow(Math.min(1, Math.max(.04, sMap)), .6) * ((app.aux && app.aux.relief) || 1);
        function sampleRow(y: any, out: any, stride: any, rowWidth: any) {
            const gy = ((y + .5) * stride / rq - p.y0) / p.s;
            if (gy < 0 || gy >= d.H)
                return;
            const kmY = sMap * cellKm * 1000, kmX = kmY * Math.max(.05, Math.cos((90 - gy / d.H * 180) * Math.PI / 180));
            for (let x = X0; x < Math.min(X1, rowWidth); x++) {
                const gx = ((((x + .5) * stride / rq - p.x0) / p.s) % d.W + d.W) % d.W;
                const liveId = live ? liveSample(gx, gy) : undefined;
                if (liveId === undefined && !overlay.changed(gx, gy))
                    continue;
                const id = liveId === undefined ? overlay.sample(gx, gy) : liveId;
                if (id === -2)
                    continue;
                const color = overlay.colors.get(id);
                if (territory && !color)
                    continue;
                const ink = color || [243, 239, 230];
                let shade = 1;
                if (!territory && full && app.aux?.elev !== false) {
                    const fx = gx * 2 - .5, fy = gy * 2 - .5, dx = (Math.max(0, elevation(fx + sMap, fy)) - Math.max(0, elevation(fx - sMap, fy))) / (2 * kmX) * Z, dy = (Math.max(0, elevation(fx, fy + sMap)) - Math.max(0, elevation(fx, fy - sMap))) / (2 * kmY) * Z;
                    shade = clampStudio(1 + (((dx * .5 + dy * .5 + .7071) / Math.sqrt(dx * dx + dy * dy + 1) / .7071) - 1) * .4, .55, 1.2);
                }
                const i = (y * rowWidth + x) * 4;
                out[i] = ink[0] * shade;
                out[i + 1] = ink[1] * shade;
                out[i + 2] = ink[2] * shade;
                out[i + 3] = territory ? TERRITORY_ALPHA : 255;
            }
        }
        if (!live && !box && w * height > 100000) {
            // Bound the preview cost during zoom, then replace the whole layer at once.
            const stride = Math.ceil(Math.sqrt(w * height / 24000));
            const preview = S.territoryPreview ||= document.createElement('canvas');
            const pw = Math.ceil(w / stride), ph = Math.ceil(height / stride);
            if (preview.width !== pw || preview.height !== ph) {
                preview.width = pw;
                preview.height = ph;
            }
            const small = preview.getContext('2d');
            const draft = small.createImageData(pw, ph);
            for (let y = 0; y < ph; y++) sampleRow(y, draft.data, stride, pw);
            small.putImageData(draft, 0, 0);
            rawCtx.clearRect(0, 0, w, height);
            rawCtx.drawImage(preview, 0, 0, pw * stride, ph * stride);
            compose();

            const refined = G.PlayTrace?.begin(territory ? 'studio.refineTerritory' : 'studio.refineHuman');
            const state = S, revision = S.rev;
            let row = 0;
            function refine() {
                if (!on || S !== state || S.rev !== revision || S.humanImg !== img || S.compare || S.ro) {
                    state.territoryFrame = 0;
                    return;
                }
                const deadline = performance.now() + 6;
                do {
                    sampleRow(row++, out, 1, w);
                } while (row < height && performance.now() < deadline);
                if (row < height) {
                    state.territoryFrame = requestAnimationFrame(refine);
                    return;
                }
                state.territoryFrame = 0;
                rawCtx.putImageData(img, 0, 0);
                compose();
                refined?.();
                draw();
            }
            S.territoryFrame = requestAnimationFrame(refine);
            return;
        }
        for (let y = Y0; y < Y1; y++) sampleRow(y, out, 1, w);
        rawCtx.putImageData(img, 0, 0, X0, Y0, X1 - X0, Y1 - Y0);
        compose();
    }
    const draftContours = G.Render.contourLevels();
    function rampOf() {
        const { STYLES, RAMPS, hex } = G.Render, style = STYLES[app.aux?.style] || STYLES.default;
        return { land: !style.political && style.land || RAMPS.land, sea: style.sea || RAMPS.sea,
            lake: style.lake ? hex(style.lake) : [135, 187, 215], lakeRamp: style.lakeDepth?.out,
            seaBands: style.post === 'bands', coast: style.coast ? hex(style.coast) : [61, 90, 115],
            coastAlpha: style.coastA ?? .9, contour: style.contour ? hex(style.contour) : [118, 105, 79],
            contourAlpha: style.contourA ?? 1, shade: style.shade ?? .62 };
    }
    // Physical samples are independent of camera position and zoom. Invalidate
    // only the changed part of the fine grid, including its interpolation halo.
    function invalidateSamples(values: any, w: any, h: any, box: any) {
        if (!box) {
            values.fill(NaN);
            return;
        }
        const left = Math.floor(box[0] * 2) - 4, right = Math.ceil(box[2] * 2) + 5;
        const first = ((left % w) + w) % w, count = Math.min(w, right - left);
        const n = Math.min(count, w - first), endY = Math.min(h, Math.ceil(box[3] * 2) + 5);
        for (let y = Math.max(0, Math.floor(box[1] * 2) - 4); y < endY; y++) {
            values.fill(NaN, y * w + first, y * w + first + n);
            if (count > n)
                values.fill(NaN, y * w, y * w + count - n);
        }
    }
    const mixFour = (a: number, b: number, c: number, d: number, tx: number, ty: number) => (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
    function fineMaskChanged(d: any, baseline: any, i: any) {
        const a = d.fineOutline, b = baseline?.fineOutline;
        if (!a && !b)
            return false;
        const width = d.W * 2, start = Math.floor(i / d.W) * 2 * width + (i % d.W) * 2;
        for (let y = 0; y < 2; y++)
            for (let x = 0; x < 2; x++) {
                const k = start + y * width + x;
                if ((a?.[k] || 0) !== (b?.[k] || 0))
                    return true;
            }
        return false;
    }
    function editedElevation() {
        const raster = blankRaster(S);
        if (raster) return (x: any, y: any) => raster.elev[y * raster.W + x];
        const base = terrainBase();
        if (S.sampleBase !== base || S.sampleRev !== S.rev || S.sampleCoast !== S.coast) {
            if (S.anyChange && !S.rawGenerated) {
                const w = base.fullW, h = base.fullH;
                if (!S.heights || S.heights.length !== w * h)
                    S.heights = new Float32Array(w * h).fill(NaN);
                else
                    invalidateSamples(S.heights, w, h, S.sampleBase === base ? reliefBounds(S.dirtyBox) : null);
                const heights = S.heights, sample = C.compositeSampler(doc(), base, { delta: S.D, any: true,
                    mask: S.coast?.M || null, cs: S.coast?.cs, coastDoc: S.coast?.source || doc(), stroke: S.stroke?.lockCoast ? S.stroke : null });
                S.sample = (x: any, y: any) => { const i = y * w + x, v = heights[i]; return Number.isNaN(v) ? (heights[i] = sample(x, y)) : v; };
            }
            else {
                S.heights = null;
                S.sample = (x: any, y: any) => base.full[y * base.fullW + x];
            }
            S.sampleBase = base;
            S.sampleRev = S.rev;
            S.sampleCoast = S.coast;
        }
        return S.sample;
    }
    function terrainColumns(w: any, p: any, rq: any, W: any, FW: any) {
        const key = [w, p.x0, p.s, rq, W, FW].join(':');
        let cols = S.screenColumns;
        if (cols?.key === key)
            return cols;
        if (!cols || cols.coarse.length !== w) {
            cols = S.screenColumns = { coarse: new Int32Array(w), coarseWeight: new Float32Array(w),
                fine: new Int32Array(w), weight: new Float64Array(w) };
        }
        for (let px = 0; px < w; px++) {
            const gx = ((((px + .5) / rq - p.x0) / p.s) % W + W) % W;
            const sx = (gx - .5 + W) % W;
            let fx = gx * 2 - .5;
            if (fx < 0)
                fx += FW;
            cols.coarse[px] = Math.floor(sx);
            cols.coarseWeight[px] = sx - cols.coarse[px];
            cols.fine[px] = Math.floor(fx);
            cols.weight[px] = fx - cols.fine[px];
        }
        cols.key = key;
        return cols;
    }
    function drawFollowTerrain(p: any, cv: any, waterBounds: any) {
        const st = S, d = st.doc;
        if (!st.anyChange || !st.terrainBounds) {
            st.brushFrame = null;
            return;
        }
        const scale = p.s * dpr / 2, g = app.map.tileGeom(app.map.tileZoom()).g, W = d.W * 2, H = d.H * 2;
        const style = JSON.stringify([app.topic(), app.season, app.auxObj()]);
        let frame = st.brushFrame;
        if (!frame || frame.style !== style)
            frame = st.brushFrame = { style, rev: -1, heights: st.full.full.slice(), display: st.full.display?.slice(), tiles: new Map() };
        const projection = st.lakePreview, waterChanged = frame.projection !== projection;
        const lakeInk = !!(st.liveLakeCells || projection?.bounds || waterChanged && frame.projection?.bounds);
        // Keep lake edits on the same screen-resolution surface for the whole
        // viewport. Terrain tiles can refine independently elsewhere.
        frame.native = !lakeInk;
        frame.projection = projection;
        frame.bounds = unionBounds(frame.bounds, standaloneBounds());
        const lakeBounds = S.lakePreview?.bounds;
        if (lakeBounds)
            frame.bounds = unionBounds(frame.bounds, lakeBounds);
        const [l, t, r, b] = frame.bounds, vx = -p.x0 * dpr / scale, vy = -p.y0 * dpr / scale;
        const vr = vx + cv.width / scale, vb = vy + cv.height / scale, k0 = Math.ceil((vx - 2 * r) / W), k1 = Math.floor((vr - 2 * l) / W);
        if (k1 < k0 || b * 2 <= vy || t * 2 >= vb) {
            frame.visible = null;
            frame.tiles.clear();
            return;
        }
        const visible = [Math.max(vx, 2 * l + k0 * W), Math.max(0, vy, 2 * t), Math.min(vr, 2 * r + k1 * W), Math.min(H, vb, 2 * b)];
        const x = 256 * Math.floor(visible[0] / (256 * g)), y = 256 * Math.floor(visible[1] / (256 * g));
        const right = 256 * Math.ceil(visible[2] / (256 * g)), bottom = Math.min(Math.ceil(H / g), 256 * Math.ceil(visible[3] / (256 * g)));
        let surface = frame.surface;
        const moved = !surface || surface.scale !== scale || surface.x !== x || surface.y !== y || surface.right !== right || surface.bottom !== bottom || surface.g !== g;
        const old = frame.visible, camera = !old || old.some((v: any, i: any) => Math.abs(v - visible[i]) > 1e-6);
        frame.visible = visible;
        if (moved) {
            const canvas = document.createElement('canvas'), fast = document.createElement('canvas');
            canvas.width = right - x;
            canvas.height = bottom - y;
            fast.width = Math.ceil((right - x) * g * scale);
            fast.height = Math.ceil((bottom - y) * g * scale);
            const graphics: any = canvas.getContext('2d'), ink: any = fast.getContext('2d');
            if (surface) {
                const ox = surface.x * surface.g - x * g, oy = surface.y * surface.g - y * g;
                graphics.drawImage(surface.canvas, ox / g, oy / g, surface.canvas.width * surface.g / g, surface.canvas.height * surface.g / g);
                const source = surface.refined ? surface.canvas : surface.fast;
                ink.drawImage(source, ox * scale, oy * scale, (surface.right - surface.x) * surface.g * scale, (surface.bottom - surface.y) * surface.g * scale);
                if (surface.g !== g)
                    frame.tiles.clear();
            }
            surface = frame.surface = { canvas, graphics, fast, ink, x, y, right, bottom, g, scale, refined: false };
        }
        if (moved || camera || frame.rev !== st.rev || waterChanged) {
            const sameGrid = old && frame.previousG === g;
            const exposed = !old || !sameGrid ? [visible] : newlyVisible(old, visible);
            // Pending native work has its own queue. Physical feedback uses the fine
            // height field immediately in this animation frame, even during a long drag.
            const dirty = st.dirtyBox;
            let bounds = dirty && frame.rev !== st.rev ? reliefBounds(dirty, true) : null;
            if (exposed.length || waterChanged || !bounds && frame.rev !== st.rev)
                bounds = frame.bounds;
            if (waterChanged) {
                exposed.push(visible);
                surface.refined = false;
            }
            if (waterBounds) {
                bounds = unionBounds(bounds, waterBounds);
                exposed.push(waterBounds.map((v: any) => 2 * v));
            }
            frame.sample = editedElevation();
            frame.rev = st.rev;
            frame.previousG = g;
            if (bounds)
                updateBrushInk(st, frame, surface, bounds, exposed);
            frame.refineAfter = frame.native ? 0 : performance.now() + (st.stroke ? 120 : 70);
        }
        if (frame.native && !st.brushRequest && frame.tiles.size) {
            const delay = frame.refineAfter - performance.now();
            if (delay <= 0)
                refineBrushTile(st, frame);
            else if (!frame.timer)
                frame.timer = setTimeout(() => { frame.timer = null; if (on && S === st && st.brushFrame === frame)
                    draw(); }, delay + 1);
        }
        if (frame.native && !frame.tiles.size && !st.brushRequest)
            surface.refined = true;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        const dx = p.x0 * dpr + x * g * scale, dy = p.y0 * dpr + y * g * scale;
        if (frame.native)
            ctx.drawImage(surface.canvas, dx, dy, (right - x) * g * scale, (bottom - y) * g * scale);
        else
            ctx.drawImage(surface.fast, dx, dy);
    }
    function newlyVisible(old: any, next: any) {
        const [l, t, r, b] = next, a = Math.max(l, old[0]), c = Math.min(r, old[2]), u = Math.max(t, old[1]), v = Math.min(b, old[3]);
        if (c <= a || v <= u)
            return [next];
        return [[l, t, r, u], [l, v, r, b], [l, u, a, v], [c, u, r, v]].filter(q => q[2] > q[0] && q[3] > q[1]);
    }
    function updateBrushInk(st: any, frame: any, surface: any, bounds: any, exposed: any) {
        const W = st.doc.W * 2, H = st.doc.H * 2, { g, scale } = surface, visible = frame.visible;
        const left = bounds[0] * 2, right = bounds[2] * 2;
        const k0 = Math.ceil((visible[0] - 8 - right) / W), k1 = Math.floor((visible[2] + 8 - left) / W);
        const x0 = Math.max(Math.floor(visible[0]) - 8, Math.floor(left + k0 * W)), x1 = Math.min(Math.ceil(visible[2]) + 8, Math.ceil(right + k1 * W) + 1);
        const y0 = Math.max(0, Math.floor(bounds[1] * 2), Math.floor(visible[1]) - 8), y1 = Math.min(H, Math.ceil(bounds[3] * 2) + 1, Math.ceil(visible[3]) + 8);
        if (k1 < k0 || x1 <= x0 || y1 <= y0)
            return;
        const raw = frame.heights, base = st.full.full, sample = frame.sample, lakes = st.lakePreview;
        const settled = !st.stroke && st.lakePreviewRev === st.doc.terrainRev;
        const halo = (frame.native ? 4 : 14) + Math.ceil(2 * g);
        let l = x1, r = x0, t = y1, b = y0;
        for (let yy = y0; yy < y1; yy++) {
            let start = -Infinity;
            for (let xx = x0; xx <= x1; xx++) {
                let changed = false;
                if (xx < x1) {
                    const col = (xx % W + W) % W, i = yy * W + col, value = sample(col, yy);
                    const wet = lakes && !!lakes.lake[i] && (settled || stillLake(st.full, i, value));
                    const waterChange = lakes && (wet !== !!st.full.lakes[i] || wet && lakes.surface[i] !== st.full.display?.[i]);
                    changed = value !== raw[i] || exposed.length > 0 && (value !== base[i] || waterChange || st.lakePaintCells?.has(i) || st.liveLakeCells?.depth.has(i)) && exposed.some((q: any) => xx >= q[0] - halo && xx <= q[2] + halo && yy >= q[1] - halo && yy <= q[3] + halo);
                    if (frame.display && (raw[i] !== value || waterChange)) {
                        const old = base[i], surface = st.full.display[i], wasLake = !!st.full.lakes[i];
                        frame.display[i] = wet ? lakes.surface[i] : lakes && wasLake ? value : G.TerrainImport.editedDisplay(old, value, surface, wasLake, G.TerrainImport.retainsLake(old, value, wasLake, surface));
                    }
                    raw[i] = value;
                }
                if (changed && !Number.isFinite(start))
                    start = xx;
                if (!changed && Number.isFinite(start)) {
                    l = Math.min(l, start);
                    r = Math.max(r, xx);
                    t = Math.min(t, yy);
                    b = Math.max(b, yy + 1);
                    if (frame.native) queueBrushArea(frame, surface, start - halo, yy - halo, xx + halo, yy + 1 + halo);
                    start = -Infinity;
                }
            }
        }
        if (r <= l || b <= t || frame.native)
            return;
        if (surface.refined) {
            surface.ink.clearRect(0, 0, surface.fast.width, surface.fast.height);
            surface.ink.drawImage(surface.canvas, 0, 0, surface.fast.width, surface.fast.height);
            surface.refined = false;
        }
        const ox = surface.x * g, oy = surface.y * g;
        const area = [Math.max(0, Math.floor((Math.max(l - halo, visible[0]) - ox) * scale)), Math.max(0, Math.floor((Math.max(t - halo, visible[1]) - oy) * scale)),
            Math.min(surface.fast.width, Math.ceil((Math.min(r + halo, visible[2]) - ox) * scale)), Math.min(surface.fast.height, Math.ceil((Math.min(b + halo, visible[3]) - oy) * scale))];
        paintBrushInk(st, surface, frame, area);
    }
    function paintBrushInk(st: any, surface: any, frame: any, area: any) {
        const [l, t, r, b] = area, w = r - l, h = b - t;
        if (w <= 0 || h <= 0)
            return;
        const { g, scale, ink } = surface, W = st.doc.W * 2, H = st.doc.H * 2, base = st.full.full, raw = frame.heights, display = frame.display || raw;
        const ramp = rampOf(), land = ramp.land.out, sea = ramp.sea.out, aux = app.aux, water = st.lakePreview;
        const image = ink.createImageData(w, h), out = image.data, stride = w + 2, cols = new Int32Array(stride), tx = new Float64Array(stride);
        const ox = surface.x * g, oy = surface.y * g, cellKm = 2 * Math.PI * (st.doc.radius || 6400) / W;
        const relief = 12 * Math.pow(Math.max(.04, Math.min(1, 1 / scale)), .6) * (aux.relief || 1) / (1000 * cellKm);
        const levels = app.data?.contourLevels || draftContours, drawLines = aux.coast !== false && aux.style !== 'political';
        for (let i = 0; i < stride; i++) {
            const gx = ox + (l + i - .5) / scale - .5, ix = Math.floor(gx);
            cols[i] = (ix % W + W) % W;
            tx[i] = gx - ix;
        }
        const lakeAt = aux.lakes !== false && lakeSampler(water, W, H, frame.sample);
        const precise = scale > 1, shaded: any = precise || lakeAt ? new Float32Array(stride * (h + 2)) : null;
        const sampled: any = shaded ? new Float32Array(shaded.length) : null, lakeInk: any = lakeAt && new Int16Array(shaded.length);
        const bankPixels = lakeAt && !precise && new Uint8Array(shaded.length), live = st.liveLakeCells;
        const heightAt = live ? (x: any, y: any) => live.level.get(y * W + x) ?? display[y * W + x] : (x: any, y: any) => display[y * W + x];
        const coverage = new Map();
        function cover(x: any, y: any) {
            if (coverage.has(y * W + x)) return coverage.get(y * W + x);
            let nearest = 5;
            for (let row = Math.max(0, y - 4); row <= Math.min(H - 1, y + 4) && nearest; row++) {
                for (let col = -4; col <= 4; col++) {
                    const k = row * W + (x + col + W) % W;
                    const distance = Math.max(Math.abs(row - y), Math.abs(col));
                    if (distance >= nearest) continue;
                    if (raw[k] !== base[k] || st.lakePaintCells?.has(k) || live?.depth.has(k) || water &&
                        (!!water.lake[k] !== !!st.full.lakes[k] || water.lake[k] && water.surface[k] !== st.full.display?.[k]))
                        nearest = distance;
                }
            }
            const amount = clampStudio((5 - nearest) / 2, 0, 1);
            coverage.set(y * W + x, amount);
            return amount;
        }
        if (shaded) {
            const at = precise && G.Noise.reliefHeightSampler(W, H, heightAt);
            for (let j = 0; j < h + 2; j++) {
                const y = clampStudio(oy + (t + j - .5) / scale - .5, 0, H - 1), iy = Math.floor(y);
                for (let i = 0; i < stride; i++) {
                    const x = cols[i], fx = tx[i], fy = y - iy, idx = j * stride + i;
                    let z;
                    if (at)
                        z = at(x, iy, fx, fy);
                    else {
                        const xn = (x + 1) % W, yn = Math.min(iy + 1, H - 1);
                        z = mixFour(heightAt(x, iy), heightAt(xn, iy), heightAt(x, yn), heightAt(xn, yn), fx, fy);
                    }
                    const normal = at ? at.normalHeight(fx, z) : z;
                    if (lakeAt)
                        lakeInk[idx] = lakeAt(x, iy, fx, fy);
                    const bank = lakeAt && lakeAt.shore < 1;
                    if (bankPixels)
                        bankPixels[idx] = +bank;
                    sampled[idx] = bank ? G.Noise.drawnBankHeight(z, lakeAt.level, lakeAt.shore) : z;
                    shaded[idx] = bank ? G.Noise.drawnBankHeight(normal, lakeAt.level, lakeAt.shore) : normal;
                }
            }
        }
        for (let j = 0; j < h; j++) {
            const gy = clampStudio(oy + (t + j + .5) / scale - .5, 0, H - 1), iy = Math.floor(gy), ty = gy - iy, row = iy * W, next = Math.min(iy + 1, H - 1) * W;
            const slopeX = relief / Math.max(.05, Math.cos((gy / H - .5) * Math.PI));
            let last = -1, a0 = 0, a1 = 0;
            for (let i = 0; i < w; i++) {
                const x = cols[i + 1], xn = x + 1 === W ? 0 : x + 1, fx = tx[i + 1];
                if (last !== x) {
                    last = x;
                    const yn = Math.min(H - 1, iy + 1);
                    a0 = cover(x, iy) * (1 - ty) + cover(x, yn) * ty;
                    a1 = cover(xn, iy) * (1 - ty) + cover(xn, yn) * ty;
                }
                const alpha = 255 * (a0 + (a1 - a0) * fx);
                if (alpha < 1) continue;
                const center = (j + 1) * stride + i + 1, lake = lakeInk && lakeInk[center];
                if (lake) {
                    if (lake > 0) {
                        const ink = ramp.lakeRamp || ramp.lake, k = ramp.lakeRamp ? (lake - 1) * 3 : 0, o = (j * w + i) * 4;
                        out[o] = ink[k];
                        out[o + 1] = ink[k + 1];
                        out[o + 2] = ink[k + 2];
                        out[o + 3] = alpha;
                    }
                    continue;
                }
                let e, dx, dy;
                const reconstructed = precise || bankPixels && (bankPixels[center] || bankPixels[center - 1] || bankPixels[center + 1] || bankPixels[center - stride] || bankPixels[center + stride]);
                if (reconstructed) {
                    e = sampled[center];
                    dx = (shaded[center + 1] - shaded[center - 1]) * scale * .5;
                    dy = (shaded[center + stride] - shaded[center - stride]) * scale * .5;
                }
                else {
                    const a = display[row + x], v = display[row + xn], c = display[next + x], d = display[next + xn];
                    dx = (v - a) * (1 - ty) + (d - c) * ty;
                    dy = (c - a) * (1 - fx) + (d - v) * fx;
                    e = a + (c - a) * ty + dx * fx;
                }
                let rr, gg, bb;
                if (e > 0) {
                    const k = Math.min(255, Math.floor(e / 6000 * 255)) * 3, sx = dx * slopeX, sy = dy * relief;
                    const light = clampStudio(1 + ((.5 * sx + .5 * sy + .7071) / (.7071 * Math.sqrt(1 + sx * sx + sy * sy)) - 1) * ramp.shade, .55, 1.2);
                    const sh = aux.elev === false ? 1 : G.Render.reliefLight(light, Math.max(land[k], land[k + 1], land[k + 2]), e);
                    rr = (aux.elev === false ? 233 : land[k]) * sh;
                    gg = (aux.elev === false ? 228 : land[k + 1]) * sh;
                    bb = (aux.elev === false ? 210 : land[k + 2]) * sh;
                    if (drawLines && e > levels[0] * .3) {
                        const slope = reconstructed ? .5 * Math.hypot(sampled[center + 1] - sampled[center - 1], sampled[center + stride] - sampled[center - stride]) : Math.hypot(dx, dy) / scale;
                        if (slope > .01) {
                            let lo = 0, hi = levels.length;
                            while (lo < hi) {
                                const mid = (lo + hi) >> 1;
                                if (levels[mid] < e)
                                    lo = mid + 1;
                                else
                                    hi = mid;
                            }
                            if (lo === levels.length || lo && e - levels[lo - 1] < levels[lo] - e)
                                lo--;
                            const major = (lo + 1) % G.Render.CONTOUR_MAJOR === 0, cov = clampStudio((major ? 1.2 : .92) - Math.abs(e - levels[lo]) / slope, 0, 1);
                            const f = cov * (major ? .46 : .3) * ramp.contourAlpha;
                            rr += (ramp.contour[0] - rr) * f;
                            gg += (ramp.contour[1] - gg) * f;
                            bb += (ramp.contour[2] - bb) * f;
                        }
                    }
                }
                else {
                    const k = G.Render.seaRampIndex(e, ramp.seaBands);
                    rr = aux.depth === false ? 185 : sea[k];
                    gg = aux.depth === false ? 220 : sea[k + 1];
                    bb = aux.depth === false ? 236 : sea[k + 2];
                }
                const index = (j * w + i) * 4;
                out[index] = rr;
                out[index + 1] = gg;
                out[index + 2] = bb;
                out[index + 3] = alpha;
            }
        }
        ink.putImageData(image, l, t);
    }
    function queueBrushArea(frame: any, surface: any, l: any, t: any, r: any, b: any) {
        const g = surface.g, v = frame.visible;
        const x0 = Math.floor(Math.max(v[0], l) / g), y0 = Math.floor(Math.max(v[1], t) / g);
        const x1 = Math.ceil(Math.min(v[2], r) / g), y1 = Math.ceil(Math.min(v[3], b) / g);
        if (x1 <= x0 || y1 <= y0)
            return;
        const tile = 192;
        for (let yy = Math.floor(y0 / tile); yy < Math.ceil(y1 / tile); yy++)
            for (let xx = Math.floor(x0 / tile); xx < Math.ceil(x1 / tile); xx++) {
                const key = xx + '/' + yy, a = Math.max(x0, xx * tile), b = Math.max(y0, yy * tile), c = Math.min(x1, (xx + 1) * tile), d = Math.min(y1, (yy + 1) * tile);
                const old = frame.tiles.get(key);
                if (old) {
                    old[0] = Math.min(old[0], a);
                    old[1] = Math.min(old[1], b);
                    old[2] = Math.max(old[2], c);
                    old[3] = Math.max(old[3], d);
                }
                else
                    frame.tiles.set(key, [a, b, c, d]);
            }
    }
    function refineBrushTile(st: any, frame: any) {
        if (!frame.visible || st.compare || st.ro || st.liveLakeCells || !GEO_STEPS.includes(st.step))
            return;
        const surface = frame.surface, { g } = surface, W = st.doc.W * 2, H = st.doc.H * 2, v = frame.visible;
        let bounds;
        while (frame.tiles.size) {
            const [key, box] = frame.tiles.entries().next().value;
            frame.tiles.delete(key);
            const l = Math.max(Math.floor(v[0] / g), box[0]), t = Math.max(Math.floor(v[1] / g), box[1]), r = Math.min(Math.ceil(v[2] / g), box[2]), b = Math.min(Math.ceil(v[3] / g), box[3]);
            if (r > l && b > t) {
                bounds = [l, t, r, b];
                break;
            }
        }
        if (!bounds)
            return;
        const [l, t, r, b] = bounds, w = r - l, h = b - t;
        const lat = Math.max(Math.abs(t * g / H - .5), Math.abs(b * g / H - .5)) * Math.PI;
        const halo = Math.ceil(C.coastReach / Math.max(.15, Math.cos(lat)) + 2 * g);
        const x = Math.floor(l * g) - halo, y = Math.max(0, Math.floor(t * g) - halo);
        const fw = Math.ceil(r * g) + halo - x, fh = Math.min(H, Math.ceil(b * g) + halo) - y, values = new Float32Array(fw * fh);
        const projection = st.lakePreview;
        const check = projection && waterShapeMayChange(st), base = check && terrainBase();
        let useProjection = !!projection;
        for (let j = 0; j < fh; j++)
            for (let i = 0; i < fw; i++) {
                const gx = ((x + i) % W + W) % W, gy = y + j, k = gy * W + gx, z = frame.sample(gx, gy);
                values[j * fw + i] = z;
                if (check && projection.lake[k] && !stillLake(base, k, z))
                    useProjection = false;
            }
        const req = { w, h, x0: l * g, y0: t * g, s: g, pad: 1, topic: app.topic(), season: app.season, aux: app.auxObj() };
        const reqRev = frame.rev;
        const job = app.call('creationRenderBrush', { req, lakeKey: useProjection ? projection.key : null, patch: { x, y, w: fw, h: fh, values } });
        st.brushRequest = job;
        job.then((result: { data?: (Uint8ClampedArray<ArrayBuffer> & { empty?: boolean }) | { empty: true } }) => {
            if (!on || S !== st || st.brushFrame !== frame || frame.rev !== reqRev || frame.surface.g !== g || !result.data)
                return;
            frame.refineFails = 0;
            const target = frame.surface;
            if ('empty' in result.data && result.data.empty)
                target.graphics.clearRect(l - target.x, t - target.y, w, h);
            else if (result.data instanceof Uint8ClampedArray)
                target.graphics.putImageData(new ImageData(result.data, w, h), l - target.x, t - target.y);
        }, (error: unknown) => {
            if (!on || S !== st || st.brushFrame !== frame || !frame.visible || frame.surface.g !== g)
                return;
            console.warn('地形笔画预览失败', error);
            frame.refineFails = (frame.refineFails || 0) + 1;
            // 最多自动重试 3 次，避免非临时性异常引发 500ms 永久重试死循环。
            if (frame.refineFails <= 3) {
                queueBrushArea(frame, surface, l * g, t * g, r * g, b * g);
                frame.refineAfter = performance.now() + 500 * frame.refineFails;
            }
        }).finally(() => {
            if (st.brushRequest === job)
                st.brushRequest = null;
            if (on && S === st) {
                draw();
            }
        });
    }
    function renderScreen(box?: any, pixels?: any) {
        if (S.follow && S.humanPreview) {
            renderHumanScreen(box);
            return;
        }
        const d = doc(), W = d.W, H = d.H, F = S.flags || flagsArr(), p = vp(), rq = dpr;
        const w = Math.max(8, Math.round((S.vw || 800) * rq)), h = Math.max(8, Math.round((S.vh || 600) * rq));
        if (!scr) {
            scr = document.createElement('canvas');
            scrCtx = scr.getContext('2d');
        }
        const g = scrCtx;
        if (scr.width !== w || scr.height !== h) {
            scr.width = w;
            scr.height = h;
            S.scrImg = null;
            box = null;
        }
        if (!S.scrImg || S.scrImg.width !== w || S.scrImg.height !== h) {
            S.scrImg = g.createImageData(w, h);
            S.eb = new Float32Array(w * h);
            S.waterIndex = new Uint8Array(w * h);
            box = null;
        }
        const img = S.scrImg, out = img.data, eb = S.eb;
        if (!pixels && !box && S.terrainBounds) {
            g.clearRect(0, 0, w, h);
            box = standaloneBounds();
        }
        if (box) {
            box = screenBox(box, p, rq, w, h, W);
            if (!box)
                return;
        }
        if (pixels)
            box = pixels;
        const X0 = box ? box[0] : 0, Y0 = box ? box[1] : 0, X1 = box ? box[2] : w, Y1 = box ? box[3] : h;
        if (box)
            for (let y = Y0; y < Y1; y++)
                out.fill(0, (y * w + X0) * 4, (y * w + X1) * 4);
        else
            out.fill(0);
        const full = terrainBase(), FW = full.fullW;
        const aux = app.aux || {}, R = rampOf();
        const fine = blankRaster(S), quick = !S.follow && !fine && !S.rawGenerated;
        const raw = quick ? (x: any, y: any) => {
            const i = (y >> 1) * W + (x >> 1), z = d.terrain[i];
            return d.fineOutline?.[y * FW + x] ? C.fineValue(d, x, y, z) : z;
        } : editedElevation();
        const flatDraft = quick && !d.generatedElevation && !d.fineOutline;
        const projection = flatDraft ? null : S.lakePreview, live = S.liveLakeCells;
        if (S.displayRaw !== raw || S.displayProjection !== projection || S.displayWater !== live) {
            S.displayRaw = raw;
            S.displayProjection = projection;
            S.displayWater = live;
            S.displayAt = projection || live ? (x: any, y: any) => {
                const i = y * FW + x, z = raw(x, y);
                if (live?.depth.has(i))
                    return live.level.get(i) ?? z;
                return projection?.lake[i] && stillLake(full, i, z) ? projection.surface[i] : z;
            } : raw;
        }
        const current = S.displayAt;
        const cols = terrainColumns(w, p, rq, W, FW);
        if (S.depthInput !== current) {
            S.depthInput = current;
            S.depthAt = G.Render.seaDepthSampler(current, FW, full.fullH);
        }
        const depthAt = S.depthAt, waterIndex = S.waterIndex, colorWater = aux.depth !== false && R.sea;
        const backgroundElevation = C.oceanBase(d).full[0];
        const oceanIndex = G.Render.seaRampIndex(backgroundElevation, R.seaBands) / 3;
        const sMap = 2 / (p.s * rq);
        const reliefAt = !quick && sMap < 1 ? G.Noise.reliefHeightSampler(FW, full.fullH, current) : null;
        if (reliefAt && S.lightHeights?.length !== eb.length)
            S.lightHeights = new Float32Array(eb.length);
        const lightHeights = reliefAt ? S.lightHeights : eb;
        const lakeAt = aux.lakes !== false && lakeSampler(projection, FW, full.fullH, raw);
        if (lakeAt && S.lakePixels?.length !== eb.length)
            S.lakePixels = new Uint16Array(eb.length);
        const lakePixels = lakeAt && S.lakePixels;
        const lakeInk = R.lake, lakeRamp = R.lakeRamp;
        // 1) 逐像素：改动量、地表高程、图层归属
        for (let py = Y0; py < Y1; py++) {
            const gy = ((py + 0.5) / rq - p.y0) / p.s, rowO = py * w;
            if (gy < 0 || gy >= H) {
                eb.fill(NaN, rowO + X0, rowO + X1);
                if (reliefAt)
                    lightHeights.fill(NaN, rowO + X0, rowO + X1);
                continue;
            }
            const sy = clampStudio(gy - .5, 0, H - 1), y0 = Math.floor(sy), r0 = y0 * W, r1 = Math.min(H - 1, y0 + 1) * W;
            const fy = gy * 2, fsy = clampStudio(fy - .5, 0, full.fullH - 1), fy0 = Math.floor(fsy), fty = fsy - fy0;
            const fy1 = Math.min(full.fullH - 1, fy0 + 1);
            for (let px = X0; px < X1; px++) {
                const o = rowO + px, x0 = cols.coarse[px], x1 = x0 + 1 === W ? 0 : x0 + 1;
                const i00 = r0 + x0, i01 = r0 + x1, i10 = r1 + x0, i11 = r1 + x1;
                if (flatDraft) {
                    // 深海与浅陆直接混合会吃掉细长的沿岸笔迹，预览沿用最近格的海陆符号。
                    const T = d.terrain, tx = cols.coarseWeight[px], ty = sy - y0;
                    const level = T[(ty < .5 ? r0 : r1) + (tx < .5 ? x0 : x1)];
                    const z = mixFour(T[i00], T[i01], T[i10], T[i11], tx, ty);
                    const e = eb[o] = (level > 0) === (z > 0) ? z : level;
                    if (e <= 0 && colorWater) waterIndex[o] = G.Render.seaRampIndex(e, R.seaBands) / 3;
                    continue;
                }
                const flags = F[i00] | F[i01] | F[i10] | F[i11];
                const modified = flags & (FLAG_T | FLAG_PRECISE | FLAG_COAST);
                const fx0 = cols.fine[px], fx1 = fx0 + 1 === FW ? 0 : fx0 + 1, ftx = cols.weight[px];
                const lake = lakeAt && lakeAt(fx0, fy0, ftx, fty);
                if (lakePixels)
                    lakePixels[o] = lake;
                // Closing a coastline turns untouched ocean bed into a lake. Its water
                // surface and shore must be sampled even where the bed has no edit flags.
                if (!fine && !modified && !d.sculptOrigin && !lake && !(lakeAt && lakeAt.shore < 1)) {
                    lightHeights[o] = eb[o] = backgroundElevation;
                    waterIndex[o] = oceanIndex;
                    continue;
                }
                const z = reliefAt ? reliefAt(fx0, fy0, ftx, fty) :
                    mixFour(current(fx0, fy0), current(fx1, fy0), current(fx0, fy1), current(fx1, fy1), ftx, fty);
                const bank = lakeAt && lakeAt.shore < 1;
                const e = eb[o] = bank ? G.Noise.drawnBankHeight(z, lakeAt.level, lakeAt.shore) : z;
                if (reliefAt) {
                    const normal = reliefAt.normalHeight(ftx, z);
                    lightHeights[o] = bank ? G.Noise.drawnBankHeight(normal, lakeAt.level, lakeAt.shore) : normal;
                }
                if (e <= 0 && colorWater) {
                    let depth = e;
                    if (!quick && !R.seaBands && e > -2500) {
                        const soft = mixFour(depthAt(fx0, fy0), depthAt(fx1, fy0), depthAt(fx0, fy1), depthAt(fx1, fy1), ftx, fty);
                        depth += (soft - depth) * Math.min(1, (e + 2500) / 900);
                    }
                    waterIndex[o] = G.Render.seaRampIndex(depth, R.seaBands) / 3;
                }
            }
        }
        // 2) 用连续地表的梯度计算岸线覆盖率与等高线，避免一格宽的硬边。
        const LANDR = R.land, SEAR = R.sea, SHK = R.shade, lx = -0.5, ly = -0.5, lz = 0.7071, Z = 12 * Math.pow(Math.min(1, Math.max(0.04, sMap)), 0.6) * (aux.relief || 1), cellKm = 2 * Math.PI * (d.radius || 6400) / FW;
        const flatLand = [233, 228, 210], flatSea = [185, 220, 236], CO = R.coast, CC = R.contour;
        const levels = draftContours;
        const detailLand = LANDR && aux.elev !== false, detailSea = SEAR && aux.depth !== false;
        const shoreLand = detailLand ? LANDR.out : flatLand, shoreSea = detailSea ? SEAR.out.subarray(765, 768) : flatSea;
        const drawCoast = aux.coast !== false, contour = !flatDraft && drawCoast && aux.style !== 'political' && levels?.length;
        const overview = FW / (sMap * 1400) < 2.5;
        for (let py = Y0; py < Y1; py++) {
            const gy = ((py + 0.5) / rq - p.y0) / p.s;
            if (gy < 0 || gy >= H)
                continue;
            const cl = Math.max(0.05, Math.cos((90 - gy / H * 180) * Math.PI / 180)), pxKmX = sMap * cellKm * cl, pxKmY = sMap * cellKm;
            for (let px = X0; px < X1; px++) {
                const o = py * w + px, e = eb[o];
                if (Number.isNaN(e))
                    continue;
                const oo = o * 4, land = e > 0;
                if (lakePixels?.[o]) {
                    const ink = lakeRamp || lakeInk, k = lakeRamp ? (lakePixels[o] - 1) * 3 : 0;
                    out[oo] = ink[k];
                    out[oo + 1] = ink[k + 1];
                    out[oo + 2] = ink[k + 2];
                    out[oo + 3] = 255;
                    continue;
                }
                const xl = px > 0 && Number.isFinite(eb[o - 1]) ? eb[o - 1] : e;
                const xr = px < w - 1 && Number.isFinite(eb[o + 1]) ? eb[o + 1] : e;
                const yu = py > 0 && Number.isFinite(eb[o - w]) ? eb[o - w] : e;
                const yd = py < h - 1 && Number.isFinite(eb[o + w]) ? eb[o + w] : e;
                let r, g, b;
                if (land && detailLand) {
                    const k = Math.max(0, Math.min(255, (e / 6000 * 255) | 0)) * 3;
                    const left = px > 0 ? lightHeights[o - 1] : e, right = px < w - 1 ? lightHeights[o + 1] : e;
                    const top = py > 0 && Number.isFinite(lightHeights[o - w]) ? lightHeights[o - w] : e, bottom = py < h - 1 && Number.isFinite(lightHeights[o + w]) ? lightHeights[o + w] : e;
                    const dzx = (Math.max(0, right) - Math.max(0, left)) / (2 * pxKmX * 1000) * Z, dzy = (Math.max(0, bottom) - Math.max(0, top)) / (2 * pxKmY * 1000) * Z;
                    const light = ((-dzx) * lx + (-dzy) * ly + lz) / Math.sqrt(dzx * dzx + dzy * dzy + 1) / lz;
                    const shade = G.Render.reliefLight(Math.min(1.2, Math.max(0.55, 1 + (light - 1) * SHK)), Math.max(LANDR.out[k], LANDR.out[k + 1], LANDR.out[k + 2]), e);
                    r = LANDR.out[k] * shade;
                    g = LANDR.out[k + 1] * shade;
                    b = LANDR.out[k + 2] * shade;
                }
                else if (!land && detailSea) {
                    const k = waterIndex[o] * 3;
                    r = SEAR.out[k];
                    g = SEAR.out[k + 1];
                    b = SEAR.out[k + 2];
                }
                else {
                    const flat = land ? flatLand : flatSea;
                    r = flat[0];
                    g = flat[1];
                    b = flat[2];
                }
                const crossesShore = (xl > 0) !== land || (xr > 0) !== land || (yu > 0) !== land || (yd > 0) !== land;
                if (crossesShore || (contour && e > levels[0] * 0.3)) {
                    const slope = Math.hypot(xr - xl, yd - yu) * 0.5;
                    if (crossesShore && slope > 1e-6) {
                        const distance = Math.abs(e) / slope, edge = Math.max(0, 0.5 - distance);
                        if (edge > 0) {
                            const other = land ? shoreSea : shoreLand;
                            r += (other[0] - r) * edge;
                            g += (other[1] - g) * edge;
                            b += (other[2] - b) * edge;
                        }
                        if (drawCoast && distance < 1.1) {
                            const alpha = R.coastAlpha * (1.1 - distance) / 1.1;
                            r += (CO[0] - r) * alpha;
                            g += (CO[1] - g) * alpha;
                            b += (CO[2] - b) * alpha;
                        }
                    }
                    if (contour && e > levels[0] * 0.3 && slope > 1e-4) {
                        let k = 0;
                        while (k < levels.length && levels[k] <= e)
                            k++;
                        if (k > 0 && (k === levels.length || e - levels[k - 1] < levels[k] - e))
                            k--;
                        const distance = Math.abs(e - levels[k]) / slope, major = (k + 1) % G.Render.CONTOUR_MAJOR === 0;
                        const coverage = Math.min(1, (major ? 1.2 : 0.92) - distance);
                        if (coverage > 0) {
                            const alpha = coverage * R.contourAlpha * (overview ? (major ? 0.32 : 0.2) : (major ? 0.46 : 0.3));
                            r += (CC[0] - r) * alpha;
                            g += (CC[1] - g) * alpha;
                            b += (CC[2] - b) * alpha;
                        }
                    }
                }
                out[oo] = r;
                out[oo + 1] = g;
                out[oo + 2] = b;
                out[oo + 3] = 255;
            }
        }
        if (box)
            g.putImageData(img, 0, 0, X0, Y0, X1 - X0, Y1 - Y0);
        else
            g.putImageData(img, 0, 0);
    }
    // 预览算出的湖泊（水量平衡成湖、尾闾湖）：河流的终点要看得见，不然河像是断在平地上
    let lakeCv: any = null;
    function paintNatLakes() {
        const n = S.nat, { W, H } = n;
        const projection = S.lakePreview, drawn = doc().generatedLakes;
        if (S.lakePainted === n && S.lakePaintedProjection === projection && lakeCv)
            return lakeCv;
        if (!lakeCv)
            lakeCv = document.createElement('canvas');
        if (lakeCv.width !== W || lakeCv.height !== H) {
            lakeCv.width = W;
            lakeCv.height = H;
        }
        const g = lakeCv.getContext('2d'), img = g.createImageData(W, H), px = img.data;
        for (let i = 0; i < W * H; i++)
            if (n.lake[i] && !projection?.lake[i] && !drawn?.[i] && n.biome[i] !== 255) {
                const o = i * 4;
                px[o] = 118;
                px[o + 1] = 172;
                px[o + 2] = 204;
                px[o + 3] = 235;
            }
        g.putImageData(img, 0, 0);
        S.lakePainted = n;
        S.lakePaintedProjection = projection;
        return lakeCv;
    }
    // 当前缩放对应的河流级别（与世界地图相同：全图 0 级干流 → 区域 1 → 地方 2 → 细部 3）
    function riverLevel() {
        let zr;
        if (follow() && app.map.zoomRel)
            zr = app.map.zoomRel();
        else {
            const d = doc(), fit = Math.min((S.vw || 800) / d.W, (S.vh || 600) / d.H) * 0.96;
            zr = S.view.scale / fit;
        }
        return zr < 2.5 ? 0 : zr < 7 ? 1 : zr < 18 ? 2 : 3;
    }
    function drawCity(c: any, px: any, selected: any, showName: any, isSeat = false) {
        const r = (selected ? 5 : c.capital ? 4 : c.size === 'metropolis' ? 3.4 : c.size === 'city' ? 2.8 : editingCities() ? 2.4 : 1.9) * px;
        ctx.fillStyle = selected ? '#d0342c' : c.capital ? '#7a1f12' : '#2c241a';
        ctx.strokeStyle = '#fbf6ea';
        ctx.lineWidth = 1.4 * px;
        ctx.beginPath();
        if (c.capital)
            ctx.rect(c.x - r, c.y - r, 2 * r, 2 * r);
        else
            ctx.arc(c.x, c.y, r, 0, 2 * Math.PI);
        ctx.fill();
        ctx.stroke();
        if (showName) {
            const label = isSeat ? c.name + ' · 治所' : c.name;
            ctx.lineWidth = 3 * px;
            ctx.strokeStyle = 'rgba(251,246,234,.9)';
            ctx.strokeText(label, c.x + r + 2 * px, c.y);
            ctx.fillStyle = selected ? '#b0231c' : '#2c241a';
            ctx.fillText(label, c.x + r + 2 * px, c.y);
        }
    }
    function editingCities() {
        return S.step === 'province' && ['citySelect', 'placeCity', 'placeSeat'].includes(S.tool);
    }
    // ---------- 手绘河流：面板、笔迹、绘制 ----------
    // 1.6.4 曲线河：像画路线一样按节点画（或徒手画后自动抽成节点），河道是穿过节点的平滑曲线；节点之间为一段，每段可单独定宽度
    function riverSection(d: any) {
        const list = d.rivers || [], drawn = list.filter((r: any) => r.k === 'draw').length, cuts = list.length - drawn;
        const cutting = S.tool === 'riverCut';
        let h = sec('手绘河流', `<p class="st-p">点源头和下游位置就能画河。节点之间自动形成河曲，平原弯得更开，狭谷收窄。加节点可指定必经位置，也可按住拖动徒手画。靠近海岸、湖岸或已有河道时，末节点会吸附到河口或汇流处并收笔。也可双击、按回车或点“完成”。从现有河道起笔可改道，“截断河流”可让水在截断处渗入地下。</p>
        ${cutting ? `<div class="st-seg" role="group" aria-label="截断宽度">${CUT_SIZE.map(([v, t]) => `<button class="${String(S.riverSize) === v ? 'on' : ''}" data-river-size="${v}">${t}</button>`).join('')}</div>` : S.tool === 'riverDraw' ? riverWidthField('source', S.riverWidth, false) : ''}
        <p class="st-note">${cutting ? '截断宽度：笔迹两侧各 1–3 格。' : '起点河宽用米填写。下游各段默认随流量变化，画好后可逐段改宽。'}河道两旁会淤出冲积土，农业潜力随之变化。</p>
        <p class="st-p">已画 ${drawn} 条河道 · ${cuts} 处截断${list.length ? ` <button class="st-link" data-act="riverClear">全部清除</button>` : ''}</p>`, list.length ? chip('manual') : chip('empty'));
        const dr = S.tool === 'riverDraw' && S.riverDraft;
        if (dr) {
            const n = dr.knots.length / 2;
            h += sec('正在画河流', `<p class="st-p">已点 ${n} 个节点。继续点下一个转折点，靠近海岸、湖岸或已有河道时自动汇入。</p>
        <div class="st-row"><button class="btn primary" data-act="riverFinish" ${n < 2 ? 'disabled' : ''}>完成</button><button class="btn ghost" data-act="riverUndoPt">撤回一点</button><button class="btn ghost" data-act="riverCancel">取消</button></div>`);
        }
        const sel = S.tool === 'riverEdit' && selRiver();
        if (sel) {
            const { v, seg, node } = sel, N = v.w.length, n = v.knots.length / 2;
            const segLabel = (i: any) => v.w[i] ? v.w[i] + ' 米' : '随流量自动';
            const chips = N <= 30 ? `<p class="st-p st-segs">${v.w.map((x: any, i: any) => `<button class="st-link${i === seg ? ' on' : ''}" data-river-seg="${i}"${i === seg ? ' style="font-weight:700"' : ''}>${i + 1}·${x ? x + ' m' : '自动'}</button>`).join(' ')}</p>` : '';
            h += sec('选中的河流', `<div class="st-subhead">第 ${seg + 1} 段 / 共 ${N} 段 · <span data-river-segment-width>${esc(segLabel(seg))}</span></div>
        ${riverWidthField('segment', v.w[seg], seg > 0 || !!sel.r.channel, seg)}
        <div class="st-row"><button class="btn ghost" data-act="riverSegPrev" ${seg ? '' : 'disabled'}>‹ 上游一段</button><button class="btn ghost" data-act="riverSegNext" ${seg < N - 1 ? '' : 'disabled'}>下游一段 ›</button></div>
        ${chips}
        ${(() => { const P = riverPaths(v); return P.wet != null && v.j[seg] >= P.wet ? '<p class="st-note"><b>这一段在河流入海（入湖）之后，不成河道。</b>可以删掉后面的节点，或把它们拖回陆地。</p>' : ''; })()}
        <p class="st-note">输入米数时地图实时预览。按回车或点到别处保存这一段的宽度。</p>
        <div class="st-subhead">节点（${n}）</div>
        <p class="st-note">拖动节点调弯；在线上按住拖动即加一个节点。${v.legacy ? '这条河是徒手画的旧笔迹，拖动节点后会变成平滑曲线。' : ''}</p>
        <div class="st-row"><button class="btn ghost" data-act="riverAddNode">本段中点加节点</button><button class="btn ghost" data-act="riverDelNode" ${node != null && n > 2 ? '' : 'disabled'}>删除节点</button></div>
        <div class="st-row"><button class="btn ghost" data-act="riverNaturalize">按地形重塑河曲</button><button class="btn ghost" data-act="riverDelete">删除这条河</button></div>`);
        }
        else if (S.tool === 'riverEdit')
            h += sec('编辑河流', '<p class="st-p">点选地图上可见的天然河段或手绘河道，再拖节点调弯，或选择某一段设宽度。天然河段在第一次修改后加入草稿。</p>');
        return h;
    }
    // 画笔窗里的快捷按钮（右侧面板收起时用）
    function riverActionsHtml() {
        if (S.panelOpen)
            return '';
        if (S.tool === 'riverDraw' && S.riverDraft)
            return `<div data-road-actions><button class="btn primary" data-act="riverFinish" ${S.riverDraft.knots.length < 4 ? 'disabled' : ''}>完成</button><button class="btn ghost" data-act="riverUndoPt">撤回</button><button class="btn ghost" data-act="riverCancel">取消</button></div>`;
        if (S.tool === 'riverDraw') return `<div data-road-actions>${riverWidthField('source', S.riverWidth, false)}</div>`;
        const sel = S.tool === 'riverEdit' && selRiver();
        if (!sel)
            return '';
        return `<div data-road-actions>${riverWidthField('segment', sel.v.w[sel.seg], sel.seg > 0 || !!sel.r.channel, sel.seg)}<button class="btn ghost" data-act="riverDelNode" ${sel.node != null && sel.v.knots.length > 4 ? '' : 'disabled'}>删节点</button></div>`;
    }
    function riverHint() {
        if (S.tool === 'riverDraw')
            hint(S.riverDraft ? `已点 ${S.riverDraft.knots.length / 2} 个节点：继续点转折点，接近海岸、湖岸或已有河道即吸附完成，也可双击或回车；Esc 取消` : '点源头和下游位置画出自然河曲；可加必经节点，也可按住拖动徒手画');
        else if (S.tool === 'riverEdit')
            { const sel = selRiver(), outlet = sel?.r.outlet;
              const name = outlet?.kind === 'sea' ? '海岸' : outlet?.kind === 'lake' ? '湖岸' : outlet?.river ? '手绘主河' : '生成河道';
              hint(sel ? (outlet ? '河口已接入' + name + '。' : '') + '拖动末节点可改接下游，拖其他节点可调弯。' : '点选一段天然河或手绘河，编辑节点或逐段设宽度'); }
    }
    // 屏幕上 9 像素以内的手绘河流（笔迹按全图比例存，东西向环绕）
    function riverAt(d: any, x: any, y: any, kind?: any) {
        const p = vp(), tol = Math.max(0.6, 9 / p.s), W = d.W, H = d.H;
        let best = null, bd = tol;
        for (const r of d.rivers || []) {
            if (kind && r.k !== kind)
                continue;
            for (let k = 0; k + 3 < r.p.length; k += 2) {
                const ax = r.p[k] * W, ay = r.p[k + 1] * H;
                let bx = r.p[k + 2] * W - ax;
                if (bx > W / 2)
                    bx -= W;
                else if (bx < -W / 2)
                    bx += W;
                const by = r.p[k + 3] * H - ay;
                let px = x - ax;
                px -= Math.round(px / W) * W;
                const py = y - ay, L = bx * bx + by * by, t = L ? clampStudio((px * bx + py * by) / L, 0, 1) : 0;
                const dd = Math.hypot(px - bx * t, py - by * t);
                if (dd < bd) {
                    bd = dd;
                    best = r;
                }
            }
        }
        return best;
    }
    function setRivers(d: any, next: any, message: any) {
        const before = C.snapshotState(d, ['rivers']);
        const connected = reattachTributaries(G.Hydro.uniqueRiverEdits(next));
        if (!connected) { hint('这次移动会使已连接的支流绕回上游，请缩小移动距离'); return false; }
        d.rivers = connected;
        push({ type: 'state', before, after: C.snapshotState(d, ['rivers']) });
        changed('objects');
        if (message)
            hint(message);
        return true;
    }
    // 折线抽稀（点序号，含首尾）
    function simplifyIdx(pts: any, tol: any) {
        const n = pts.length / 2, keep = new Uint8Array(n);
        keep[0] = keep[n - 1] = 1;
        const stack: any = [[0, n - 1]];
        while (stack.length) {
            const [a, b] = stack.pop();
            let far = -1, fd = tol;
            const ax = pts[a * 2], ay = pts[a * 2 + 1], dx = pts[b * 2] - ax, dy = pts[b * 2 + 1] - ay, L = Math.hypot(dx, dy);
            for (let k = a + 1; k < b; k++) {
                const dd = L ? Math.abs((pts[k * 2] - ax) * dy - (pts[k * 2 + 1] - ay) * dx) / L : Math.hypot(pts[k * 2] - ax, pts[k * 2 + 1] - ay);
                if (dd > fd) {
                    fd = dd;
                    far = k;
                }
            }
            if (far >= 0) {
                keep[far] = 1;
                stack.push([a, far], [far, b]);
            }
        }
        const out = [];
        for (let k = 0; k < n; k++)
            if (keep[k])
                out.push(k);
        return out;
    }
    // 河的节点视图：坐标展开成连续的格坐标（跨日界线不折返）；旧版徒手河从笔迹抽出节点，改动节点后才换成曲线
    const riverViews = new WeakMap();
    function riverView(r: any) {
        const d = doc(), W = d.W, H = d.H;
        let v = riverViews.get(r);
        if (v && v.W === W && v.H === H)
            return v;
        const pts = new Array(r.p.length);
        for (let k = 0, px = null; k < r.p.length; k += 2) {
            let x = r.p[k] * W;
            if (px != null)
                x += Math.round((px - x) / W) * W;
            pts[k] = x;
            pts[k + 1] = r.p[k + 1] * H;
            px = x;
        }
        const legacy = !(Array.isArray(r.j) && Array.isArray(r.w) && r.w.length === r.j.length - 1);
        const j = legacy ? simplifyIdx(pts, 0.5) : r.j.slice();
        const w = legacy ? j.slice(1).map((_: any, k: any) => k ? 0 : r.s) : r.w.slice();
        const knots = [];
        for (const i of j)
            knots.push(pts[i * 2], pts[i * 2 + 1]);
        v = { r, W, H, pts, j, w, knots, legacy, paths: null };
        riverViews.set(r, v);
        return v;
    }
  // 节点限定河道走向，距离按河长计算。弯幅在节点和陡岸收窄。
  function naturalRiverTrace(knots: any, d: any, ground: any) {
    const spans = [], count = knots.length / 2;
    let total = 0;
    for (let i = 0; i < count - 1; i++) {
      const line = C.roadCurve(knots, d.H, i, i + 1);
      const distances: any[] = [0];
      for (let j = 2; j < line.length; j += 2) {
        distances.push(distances.at(-1) + Math.hypot(line[j] - line[j - 2], line[j + 1] - line[j - 1]));
      }
      const length = distances.at(-1);
      total += length;
      spans.push({ line, distances, length });
    }
    const points = knots.slice(0, 2), guide = points.slice(), indices = [0];
    // 从每段分配额外样点，始终为全部节点留位，最多保存 2,000 个点。
    const spacing = Math.max(0.42, total / (2000 - count));
    for (const { line, distances, length } of spans) {
      const steps = 1 + Math.floor(length / spacing);
      const cx = line.at(-2) - line[0], cy = line.at(-1) - line[1], chord2 = cx * cx + cy * cy;
      const phase = G.Hydro.bendPhase(d.seed, ((line[0] % d.W) + d.W) % d.W, line[1]);
      const scale = Math.max(0.85, Math.min(2.4, length / 18));
      let j = 0, previousHeight = ground(line[0], line[1]);
      const interval = length / steps;
      for (let k = 1; k < steps; k++) {
        const distance = length * k / steps;
        while (j < distances.length - 2 && distances[j + 1] <= distance) j++;
        const span = distances[j + 1] - distances[j];
        if (span < 1e-8) continue;
        const dx = line[j * 2 + 2] - line[j * 2], dy = line[j * 2 + 3] - line[j * 2 + 1];
        const t = (distance - distances[j]) / span;
        const x = line[j * 2] + t * dx, y = line[j * 2 + 1] + t * dy;
        const envelope = Math.min(1, distance / (2.4 * scale), (length - distance) / (2.4 * scale));
        let offset = G.Hydro.riverBend(distance / scale, phase) * scale * envelope * envelope;
        const nx = -dy / span, ny = dx / span, height = ground(x, y);
        if (height > 0) {
          const bank = ground(x + nx * offset, y + ny * offset);
          const grade = Math.abs(height - previousHeight) / Math.max(0.1, interval);
          if (bank <= 0) offset = 0;
          else offset /= 1 + Math.max(Math.abs(bank - height) / 24, grade / 45);
        } else {
          offset = 0;
        }
        previousHeight = height;
        const along = chord2 ? clampStudio(((x - line[0]) * cx + (y - line[1]) * cy) / chord2, 0, 1) : 0;
        guide.push(line[0] + cx * along, line[1] + cy * along);
        points.push(x + nx * offset, clampStudio(y + ny * offset, 0, d.H - 0.001));
      }
      points.push(line.at(-2), line.at(-1));
      guide.push(line.at(-2), line.at(-1));
      indices.push(points.length / 2 - 1);
    }
    G.Hydro.constrainRiverBends(points, guide, [0, points.length / 2], 2, d.W);
    return { points, indices };
  }

  function validRiverKnots(knots: any) {
    if (G.Hydro.simpleRiverGuide(knots, doc().W)) return true;
    hint('这条河会绕回上游。请移开交叉节点，或撤回最后一点再画。');
    return false;
  }

  function riverFromKnots(id: any, knots: any, w: any, outlet: any = undefined) {
    const before = doc().rivers?.find((r: any) => r.id === id) || (S.generatedSelection?.id === id && S.generatedSelection);
    if (outlet === undefined) outlet = before?.outlet;
    const channel = before?.channel && { ...before.channel, reshaped: true };
    const d = doc(), { points, indices } = naturalRiverTrace(knots, d, riverGround());
    const p = points.map((v: any, i: any) => {
      const unit = i % 2 ? v / d.H : ((v % d.W) + d.W) % d.W / d.W;
      return Math.min(0.999999, Math.max(0, Math.round(unit * 1e6) / 1e6));
    });
    const widths = w.slice();
    if (!widths[0] && !channel) widths[0] = S.riverWidth;
    return { id, k: 'draw', s: 1, p, j: indices, w: widths, ...(channel && { channel }), ...(outlet && { outlet }) };
  }
    // 每段实际宽度：“自动”段沿用上游最近一段设过的宽度（预览水系前的示意）
    function riverLevels(w: any, channel: any) {
        const out = [];
        let last = w[0] || 1;
        for (const x of w) {
            if (x)
                last = x;
            out.push(channel ? x : last);
        }
        return out;
    }
    function selRiver() {
        const sel = S.riverSel;
        if (!sel)
            return null;
        const r = (doc().rivers || []).find((x: any) => x.id === sel.id && x.k === 'draw') || (S.generatedSelection?.id === sel.id && S.generatedSelection);
        if (!r)
            return null;
        const v = riverView(r), N = v.w.length, n = v.knots.length / 2;
        const seg = clampStudio(sel.seg ?? 0, 0, N - 1), node = sel.node != null && sel.node < n ? sel.node : null;
        return { r, v, seg, node };
    }
    function segOfPoint(v: any, pi: any) {
        let s = 0;
        while (s < v.w.length - 1 && v.j[s + 1] <= pi)
            s++;
        return s;
    }
    function projectRiver(v: any, x: any, y: any, limit: any) {
        const W = doc().W, P = v.pts;
        let best: any = null, bd = limit;
        for (let i = 1; i < P.length / 2; i++) {
            const ax = P[i * 2 - 2], ay = P[i * 2 - 1], bx = P[i * 2], by = P[i * 2 + 1];
            if (y < Math.min(ay, by) - limit || y > Math.max(ay, by) + limit)
                continue;
            const shift = Math.round((x - (ax + bx) / 2) / W) * W;
            const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = L ? clampStudio(((x - shift - ax) * dx + (y - ay) * dy) / L, 0, 1) : 0;
            const qx = ax + dx * t, qy = ay + dy * t, dist = Math.hypot(qx + shift - x, qy - y);
            if (dist <= bd) {
                bd = dist;
                best = { i, t, x: qx, y: qy, dist, shift };
            }
        }
        if (best)
            best.seg = segOfPoint(v, best.i - 1);
        return best;
    }
    function nearKnot(v: any, x: any, y: any, radius: any) {
        const W = doc().W, k = v.knots;
        let best = null, bd = radius;
        for (let i = 0; i < k.length / 2; i++) {
            const dx = k[i * 2] - x, dd = Math.hypot(dx - Math.round(dx / W) * W, k[i * 2 + 1] - y);
            if (dd <= bd) {
                bd = dd;
                best = i;
            }
        }
        return best;
    }
    const riverRadius = (pointerType: any) => (pointerType === 'touch' ? 12 : 9) / vp().s;
  function riverGround() {
    const d = doc(), sample = editedElevation(), width = d.W * 2;
    const lakes = S.A?.lake, nativeLakes = S.natRev === d.terrainRev && S.nat?.lake;
    return (x: any, y: any) => {
      if (y < 0 || y >= d.H) return 0;
      const fx = Math.floor(wrapX(x) * 2), fy = Math.floor(y * 2);
      if (lakes?.[(fy >> 1) * d.W + (fx >> 1)] || nativeLakes?.[fy * width + fx]) return 0;
      return sample(fx, fy);
    };
  }

  function waterAt(x: any, y: any) {
    return y >= 0 && y < doc().H && riverGround()(x, y) <= 0;
  }
    const snapIndexes = new WeakMap();
    function nearbyGenerated(d: any, x: any, y: any, limit: any, exclude?: any) {
        const layer = riverPreview(), r = layer?.field;
        if (!r?.cells) return null;
        let index = snapIndexes.get(r);
        const side = 12, cols = Math.ceil(d.W / side);
        if (!index) {
            index = new Map();
            for (let reach = 0; reach < r.offs.length - 1; reach++) {
                for (let i = r.offs[reach] + 1; i < r.offs[reach + 1]; i++) {
                    const j = i * 7, ax = r.pts[j - 7] / 2, ay = r.pts[j - 6] / 2;
                    let bx = r.pts[j] / 2; bx += Math.round((ax - bx) / d.W) * d.W;
                    const by = r.pts[j + 1] / 2, seg = { i, reach, ax, ay, dx: bx - ax, dy: by - ay };
                    for (let by0 = Math.floor(Math.min(ay, by) / side); by0 <= Math.floor(Math.max(ay, by) / side); by0++)
                        for (let bx0 = Math.floor(Math.min(ax, bx) / side); bx0 <= Math.floor(Math.max(ax, bx) / side); bx0++) {
                            const key = by0 * cols + (bx0 % cols + cols) % cols;
                            if (!index.has(key)) index.set(key, []);
                            index.get(key).push(seg);
                        }
                }
            }
            snapIndexes.set(r, index);
        }
        let best = null, dist = limit;
        const maxTier = riverLevel(), W = d.W * 2, H = d.H * 2;
        for (const sx of [wrapX(x) - d.W, wrapX(x), wrapX(x) + d.W]) {
            for (let by = Math.floor((y - limit) / side); by <= Math.floor((y + limit) / side); by++)
                for (let bx = Math.floor((sx - limit) / side); bx <= Math.floor((sx + limit) / side); bx++) {
                    if (bx < 0 || bx >= cols) continue;
                    for (const seg of index.get(by * cols + bx) || []) {
                        if (r.tiers?.[seg.reach] > maxTier || hiddenRiverEdge(layer, seg.reach, seg.i)) continue;
                        const { i, ax, ay, dx, dy } = seg, px = x - ax - Math.round((x - ax) / d.W) * d.W;
                        const t = clampStudio((px * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
                        const ex = x - px + t * dx, ey = ay + t * dy, dd = Math.hypot(ex - x, ey - y);
                        if (dd >= dist || (exclude && projectRiver(riverView(exclude), ex, ey, .6))) continue;
                        const cell = r.cells[t < .5 ? i - 1 : i];
                        dist = dd;
                        best = { x: ex, y: ey, dist, cell, point: i, reach: seg.reach, field: r, outlet: { kind: 'river', cell: [(cell % W + .5) / W, (Math.floor(cell / W) + .5) / H] } };
                    }
                }
        }
        return best;
    }
    function selectGenerated(hit: any, d: any) {
        const r = hit.field, lo = r.offs[hit.reach], hi = r.offs[hit.reach + 1], W = d.W * 2, H = d.H * 2;
        const owner = r.editIds?.[(r.owners?.[hit.point - 1] || 0) - 1];
        const existing = d.rivers?.find((edit: any) => edit.id === owner || edit.channel?.width === W && edit.channel.start === r.cells[lo]);
        if (existing) return existing;
        if (hi - lo < 2) return null;
        const pts: any[] = [], p = [], cells = [], stride = Math.ceil((hi - lo - 1) / 1999);
        for (let i = lo; ; i = Math.min(hi - 1, i + stride)) {
            let x = r.pts[i*7]/2, y = r.pts[i*7+1]/2;
            if (pts.length) x += Math.round((pts.at(-2)-x)/d.W)*d.W;
            pts.push(x,y); p.push(wrapX(x)/d.W,clampStudio(y/d.H,0,.999999)); cells.push(r.cells[i]);
            if (i === hi - 1) break;
        }
        const j = simplifyIdx(pts,.32);
        if (j.length > 400) {
            const sparse = j.filter((_v,i) => i === j.length-1 || i % Math.ceil(j.length/399) === 0);
            j.splice(0,j.length,...sparse);
        }
        const end = r.outlets[hit.reach], kind = r.ends[hit.reach];
        const cell = kind ? end : cells.at(-1);
        return { id: C.newId(), k: 'draw', s: 1, p, j, w: j.slice(1).map(() => 0),
            channel: { width: W, start: cells[0], cells },
            outlet: { kind: kind === 1 ? 'sea' : kind === 2 ? 'lake' : 'river', cell: [(cell % W+.5)/W,(Math.floor(cell/W)+.5)/H] } };
    }
    function arcOf(v: any) {
        if (v.arc) return v.arc;
        const arc = new Float64Array(v.pts.length / 2);
        for (let i = 1; i < arc.length; i++)
            arc[i] = arc[i - 1] + Math.hypot(v.pts[i * 2] - v.pts[i * 2 - 2], v.pts[i * 2 + 1] - v.pts[i * 2 - 1]);
        return v.arc = arc;
    }
    function atRiverFraction(v: any, fraction: any) {
        const arc = arcOf(v), d = fraction * arc.at(-1);
        let i = 1;
        while (i < arc.length - 1 && arc[i] < d) i++;
        const t = clampStudio((d - arc[i - 1]) / (arc[i] - arc[i - 1] || 1), 0, 1);
        return [v.pts[2*i-2] + (v.pts[2*i] - v.pts[2*i-2])*t, v.pts[2*i-1] + (v.pts[2*i+1] - v.pts[2*i-1])*t, i, t];
    }
    function unitCell(d: any, x: any, y: any) {
        const W = d.W * 2, H = d.H * 2;
        return [(Math.floor(wrapX(x) * 2) + .5) / W, (clampStudio(Math.floor(y * 2), 0, H - 1) + .5) / H];
    }
    function receiverCell(d: any, v: any, i: any, t: any, x: any, y: any) {
        const n = v.r.channel;
        if (n?.cells && !n.reshaped && n.width === d.W * 2) {
            const c = n.cells[t < .5 ? i-1 : i];
            return [(c % n.width + .5)/n.width,(Math.floor(c/n.width)+.5)/(d.H*2)];
        }
        return unitCell(d,x,y);
    }
    function outletWater(d: any) {
        const ground = editedElevation(), base = terrainBase(), fresh = (S.natRev === d.terrainRev && S.nat?.lake) ||
            (S.lakePreviewRev === d.terrainRev && S.lakePreview?.lake);
        return (x: any,y: any) => {
            if (y < 0 || y >= d.H) return '';
            const fx = Math.floor(wrapX(x) * 2), fy = Math.floor(y * 2), i = fy * d.W * 2 + fx, h = ground(fx, fy);
            if (fresh?.[i] || base.lakes?.[i] && stillLake(base, i, h) || S.A?.lake[(fy >> 1) * d.W + (fx >> 1)]) return 'lake';
            return h <= 0 ? 'sea' : '';
        };
    }
    function waterConnection(d: any,x: any,y: any,up: any,limit: any) {
        const wet = outletWater(d);
        let wx=x, wy=y, ax=x, ay=y, kind=wet(x,y);
        const direct = !!kind;
        if (kind && up) {
            ax=up[0]; ay=up[1];
            const dx=x-ax, dy=y-ay, n=Math.max(1,Math.ceil(Math.hypot(dx,dy)*4));
            for (let i=1;i<=n;i++) {
                const px=ax+dx*i/n, py=ay+dy*i/n, w=wet(px,py);
                if (w) { wx=px; wy=py; kind=w; ax+=dx*(i-1)/n; ay+=dy*(i-1)/n; break; }
            }
        } else if (!kind) {
            let nearest=limit;
            const fx=Math.floor(x*2), fy=Math.floor(y*2), radius=Math.ceil(limit*2);
            for(let iy=Math.max(0,fy-radius);iy<=Math.min(d.H*2-1,fy+radius);iy++)
                for(let ix=fx-radius;ix<=fx+radius;ix++){
                    const tx=(ix+.5)/2, ty=(iy+.5)/2, dist=Math.hypot(tx-x,ty-y);
                    if(dist>nearest)continue;
                    const w=wet(tx,ty);
                    if(w){nearest=dist;wx=tx;wy=ty;kind=w;}
                }
            if(!kind)return null;
        }
        // Store the first wet physical cell while displaying the shore crossing.
        for(let n=0;n<12;n++){
            const mx=(ax+wx)/2,my=(ay+wy)/2;
            if(wet(mx,my)===kind){wx=mx;wy=my;}else{ax=mx;ay=my;}
        }
        return {x:wx,y:wy,direct,dist:Math.hypot(wx-x,wy-y),outlet:{kind,cell:unitCell(d,wx,wy)}};
    }
    function riverConnection(x: any,y: any,pointerType: any,exclude: any,up: any) {
        const d=doc(), radius=Math.min(6,riverRadius(pointerType));
        const water=waterConnection(d,x,y,up,radius);
        if (water?.direct) return water;
        let best: any=water, dist=water ? Math.min(radius,water.dist) : radius;
        const list=d.rivers||[], byId=new Map(list.map((r: any)=>[r.id,r]));
        for(const r of list){
            if(r.k!=='draw'||r===exclude)continue;
            let parent=r;const seen=new Set();
            while(parent && parent!==exclude && !seen.has(parent)){seen.add(parent);parent=byId.get(parent.outlet?.river);}
            if(exclude && parent===exclude)continue;
            const v=riverView(r),hit=projectRiver(v,x,y,dist);
            if(!hit)continue;
            const arc=arcOf(v),at=(arc[hit.i-1]+hit.t*(arc[hit.i]-arc[hit.i-1]))/(arc.at(-1)||1);
            dist=hit.dist;best={x:hit.x+hit.shift,y:hit.y,dist,outlet:{kind:'river',river:r.id,at,cell:receiverCell(d,v,hit.i,hit.t,hit.x,hit.y)}};
        }
        // A saved hand-drawn line overrides its old generated preview in the same cell.
        return nearbyGenerated(d,x,y,Math.max(0,dist-(best?.outlet.river?.length ? .65 : 0)),exclude) || best;
    }
    function reattachTributaries(list: any) {
        const d=doc(), byId=new Map(list.map((r: any)=>[r.id,r])), resolved=new Map();
        let invalid = false;
        function resolve(r: any) {
            if(resolved.has(r.id))return resolved.get(r.id);
            resolved.set(r.id,r);
            if(!r.outlet?.river)return r;
            const recipient=byId.get(r.outlet.river);
            if(!recipient){const {outlet,...rest}=r;resolved.set(r.id,rest);return rest;}
            const receivingView = riverView(resolve(recipient));
            const [x,y,i,t]=atRiverFraction(receivingView,r.outlet.at);
            const tip=r.p.length-2,ex=r.p[tip]*d.W,ey=r.p[tip+1]*d.H;
            const nx=x+Math.round((ex-x)/d.W)*d.W;
            if(Math.hypot(nx-ex,y-ey)<Math.max(d.W,d.H)*1.1e-6)return r;
            const v=riverView(r),knots=v.knots.slice();
            knots[knots.length-2]=nx+Math.round((knots.at(-2)-nx)/d.W)*d.W;knots[knots.length-1]=y;
            if (!G.Hydro.simpleRiverGuide(knots,d.W)) { invalid = true; return r; }
            const next=riverFromKnots(r.id,knots,v.w,{...r.outlet,cell:receiverCell(d,receivingView,i,t,x,y)});
            resolved.set(r.id,next);return next;
        }
        const result = list.map(resolve);
        return invalid ? null : result;
    }
    function riverUi() {
        renderTools();
        renderPanel();
        if (S.panelOpen) {
            const field = ui.panel.querySelector('[data-river-width], [data-river-size], [data-act="riverFinish"]');
            if (field) field.scrollIntoView({ block: 'nearest' });
        }
        draw();
    }
    function addRiver(item: any, message: any) {
        const d = doc();
        if ((d.rivers || []).length >= 400) {
            toast('手绘河流最多 400 条，请先删除一些');
            return false;
        }
        return setRivers(d, [...(d.rivers || []), item], message);
    }
    function replaceRiver(old: any, item: any, message: any) {
        const d = doc();
        if ((d.rivers || []).includes(old)) setRivers(d, d.rivers.map((r: any) => r === old ? item : r), message);
        else if (addRiver(item, message)) S.generatedSelection = null;
    }
    function riverDraftLength(k: any) {
        let len = 0;
        for (let i = 2; i < k.length; i += 2)
            len += Math.hypot(k[i] - k[i - 2], k[i + 1] - k[i - 1]);
        return len;
    }
    function finishRiverDraft(hit?: any) {
        const dr = S.riverDraft;
        if (!dr)
            return;
        const k = dr.knots;
        if (k.length < 4 || riverDraftLength(k) < 1.5) {
            hint('至少再点一个节点：河要从源头一路通到海边或湖边');
            return;
        }
        const w = new Array(k.length / 2 - 1).fill(0);
        w[0] = dr.size;
        const snapped = hit || riverConnection(k.at(-2), k.at(-1), dr.pointerType, null, k.slice(-4,-2));
        if (snapped) { k[k.length-2] = snapped.x; k[k.length-1] = snapped.y; }
        if (!validRiverKnots(k)) return;
        const item = riverFromKnots(C.newId(), k, w, snapped?.outlet);
        S.riverDraft = null;
        if (!addRiver(item, '已画好一条河：拖节点调弯，点某一段改它的宽度；点右侧“预览水系与气候”看它汇入哪里'))
            return;
        S.tool = 'riverEdit';
        S.riverSel = { id: item.id, node: null, seg: 0 };
        riverUi();
        riverHint();
    }
    // 画河：点一下加一个节点；同一处再点一下（双击）即完成
    function riverDraftTap(x: any, y: any, pointerType: any) {
        const d = doc();
        y = clampStudio(y, 0, d.H - 0.001);
        const dr = S.riverDraft;
        if (!dr) {
            if (outletWater(d)(x,y)) { hint('请从陆地或现有河道开始，再向下游绘制'); return; }
            S.riverDraft = { knots: [x, y], size: S.riverWidth, pointerType };
            riverUi();
            riverHint();
            return;
        }
        const k = dr.knots, lx = k[k.length - 2], ly = k[k.length - 1];
        x += Math.round((lx - x) / d.W) * d.W;
        if (Math.hypot(x - lx, y - ly) <= riverRadius(pointerType)) {
            finishRiverDraft();
            return;
        }
        if (k.length >= 800) {
            toast('一条河最多 400 个节点');
            return;
        }
        const hit = riverConnection(x, y, pointerType, null, [lx, ly]);
        k.push(hit?.x ?? x, hit?.y ?? y);
        if (hit && riverDraftLength(k) >= 1.5) {
            finishRiverDraft(hit);
            return;
        }
        riverUi();
        riverHint();
    }
    // 徒手笔迹（画河）→ 节点：误差 0.8 格抽稀。没有在画的河时一笔即一条河；正在画时接到后面
