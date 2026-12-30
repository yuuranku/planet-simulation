    function refreshMagicSites(world: any) {
        if (!world.M) return;
        const cv = world.Cv;
        const fixed = (cv.naturals || []).filter((n: any) => n.cat !== 'magic');
        const sites = GWor.NaturalWonders.build(world).filter((n: any) => n.cat === 'magic');
        for (const site of sites)
            if (site.metrics.ancient) GWor.NaturalWonders.linkAncientCities(site, cv.cities);
        cv.naturals = fixed.concat(sites);
        GWor.MagicCivil.cities(world, GWor.MagicCivil.region(world), cv.wonders || []);
    }
    function refreshAuthored(world: any) {
        const cv = world.Cv, geo = world.potential, metrics = world.authoredGeography;
        for (const key of ['agri', 'hab', 'land', 'ice', 'oceanCoast'])
            cv[key] = geo[key];
        cv.popDensity = new Float32Array(metrics.N);
        let population = 0, landArea = 0, freeLand = 0, inhabited = 0, independent = 0;
        cv.countries.forEach((c: any) => { c.pop = 0; c.area = 0; });
        const settled = new Set<any>();
        for (const city of cv.cities) {
            const n = city.pop || 0, i = currentCell(cv, city);
            if (n) {
                settled.add(i);
                cv.popDensity[i] += n / metrics.area[Math.floor(i / cv.W)];
                population += n;
            }
            if (city.country >= 0)
                cv.countries[city.country].pop += n;
        }
        const { P, Hy } = world;
        for (let y = 0; y < P.H; y++) {
            const area = 2 * Math.PI * metrics.R ** 2 / P.W * (Math.sin((.5 - y / P.H) * Math.PI) - Math.sin((.5 - (y + 1) / P.H) * Math.PI));
            let dry = 0, free = 0;
            for (let x = 0; x < P.W; x++) {
                const i = y * P.W + x;
                if (P.elev[i] > 0 && !Hy.lake[i]) {
                    dry++;
                    if (cv.countryF[i] < 0)
                        free++;
                    else cv.countries[cv.countryF[i]].area += area;
                }
            }
            landArea += area * dry;
            freeLand += area * free;
        }
        cv.countries.forEach((c: any) => c.area = Math.round(c.area));
        for (const i of settled) {
            const area = metrics.area[Math.floor(i / cv.W)];
            inhabited += area;
            if (cv.country[i] < 0)
                independent += area;
        }
        for (const [field, rows] of [[cv.countryF, cv.countries], [cv.provinceF, cv.provinces]]) {
            if (!rows.length)
                continue;
            GWor.Borders.anchors(field, world.P.W, rows.length).forEach((a: any, i: any) => {
                if (a) {
                    rows[i].lx = a.x;
                    rows[i].ly = a.y;
                    rows[i].lsize = a.size;
                }
                else {
                    delete rows[i].lx;
                    delete rows[i].ly;
                    delete rows[i].lsize;
                }
            });
        }
        Object.assign(cv.stats, { population, popRange: [population, population], supportRange: geo.supportRange, landArea: Math.round(landArea),
            tribalShare: freeLand / Math.max(1, landArea), independentInhabitedShare: independent / Math.max(1, inhabited),
            cultures: cv.cultures.length, languages: cv.languages.length, religions: cv.religions.length,
            roads: cv.roads.trunk.length + cv.roads.regional.length + cv.roads.local.length, seaRoutes: cv.roads.sea.length });
        populationDensityScale(cv, settled, metrics.area);
        (refreshAdministration as any)(world, cv, geo, new Set(cv.provinces.keys()));
        refreshMagicSites(world);
    }
    function refreshCurrentTopics(world: any) {
        const cv = world.Cv, base = world.historyCv;
        if (!base)
            return;
        const geography = world.potential, h = base.hist;
        if (geography)
            for (const k of ['agri', 'hab', 'land', 'ice', 'oceanCoast'])
                cv[k] = geography[k];
        const populationChanged = currentPopulation(world, base, geography);
        const affected = new Set(), changedCells = new Uint8Array(h.N);
        const currentIndices = (rows: any, size: any) => {
            const indices = new Int32Array(size).fill(-1);
            rows.forEach((row: any, i: any) => { const k = row.baseIndex; if (Number.isInteger(k) && k >= 0 && indices[k] === -1)
                indices[k] = i; });
            return indices;
        };
        const oldToCountry = currentIndices(cv.countries, base.countries.length), oldToProvince = currentIndices(cv.provinces, base.provinces.length);
        let countriesChanged = cv.countries.length !== base.countries.length;
        const hasBaseCountryF = !!base.countryF, hasBaseProvinceF = !!base.provinceF;
        for (let i = 0; i < cv.countryF.length; i++) {
            const y = Math.floor(i / world.P.W), x = i - y * world.P.W;
            const ci = (y >> 1) * cv.W + (x >> 1);
            const a = cv.countryF[i];
            const b = hasBaseCountryF ? base.countryF[i] : (base.land && !base.land[ci] ? -2 : (base.country ? base.country[ci] : -2));
            const p = cv.provinceF[i];
            const q = hasBaseProvinceF ? base.provinceF[i] : (base.land && !base.land[ci] ? -2 : (base.province ? base.province[ci] : -2));
            const moved = b >= 0 ? oldToCountry[b] < 0 || oldToCountry[b] !== a : a !== b;
            const provinceMoved = q >= 0 ? oldToProvince[q] < 0 || oldToProvince[q] !== p : p !== q;
            if (moved)
                countriesChanged = true;
            if (moved || provinceMoved) {
                changedCells[ci] |= moved ? 2 : 1;
                if (p >= 0)
                    affected.add(p);
                if (q >= 0 && oldToProvince[q] >= 0)
                    affected.add(oldToProvince[q]);
            }
        }
        // Preserve recorded claims and coarse administration away from edited
        // fine pixels. A new majority projection can differ along the old border.
        for (let i = 0; i < h.N; i++) {
            if (!changedCells[i]) {
                const k = base.country[i], p = base.province[i];
                cv.country[i] = k < 0 ? k : oldToCountry[k];
                cv.province[i] = p < 0 ? p : oldToProvince[p];
            }
            if (!(changedCells[i] & 2)) {
                const k = base.nominal[i];
                cv.nominal[i] = k < 0 ? k : oldToCountry[k];
            }
        }
        const roadsChanged = ['local', 'regional', 'trunk', 'sea'].some(k => cv.roads[k].length !== base.roads[k].length || cv.roads[k].some((line: any, i: any) => !equalRaster(line, base.roads[k][i])));
        function movedPort(id: number) {
            const city = cv.cities[id], previous = city && base.cities[city.baseIndex];
            return city && (!previous || previous.x !== city.x || previous.y !== city.y);
        }
        const portsChanged = cv.roadSources?.sea?.some((s: any) => s.needsRebuild || movedPort(s.cityA) || movedPort(s.cityB));
        const realms = new Set();
        cv.countries.forEach((c: any,k: any) => {
            const old = base.countries[c.baseIndex];
            const seat = cv.cities[c.capital], previous = base.cities[old?.capital];
            const moved = seat ? !previous || seat.baseIndex!==old.capital || currentCell(cv,seat)!==currentCell(base,previous) : !!previous;
            if (!old || c.regimeOverride || old.regimeOverride || moved || (c.gradKm && !(c.gradCell>=0)))
                realms.add(k);
        });
        const presentCities = new Map<any, any>(cv.cities.map((c: any) => [c.baseIndex, c]));
        cv.provinces.forEach((p: any, i: any) => {
            const s = cv.cities[p.seat], old = base.provinces[p.baseIndex], before = base.cities[old?.seat];
            // The historical engine can anchor a district at a site that isn't an
            // editable city. Preserve its recorded governance on an untouched import.
            const origin = presentCities.get(old?.seat);
            const recordedOnly = !s && origin?.tier === 'site' && before && origin.x === before.x && origin.y === before.y;
            const seatChanged = !recordedOnly && (s?.baseIndex !== (before ? old.seat : undefined) || s && before && currentCell(cv, s) !== currentCell(base, before));
            if (geography || roadsChanged || portsChanged || !old || seatChanged || realms.has(p.country))
                affected.add(i);
        });
        cv.recalculatedProvinces = affected.size ? affected : null;
        if (affected.size || realms.size || countriesChanged || geography || roadsChanged)
            refreshAdministration(world, base, geography, affected, changedCells, realms);
        else {
            cv.directCountries = base.directCountries;
            cv.govDays = base.govDays;
            cv.gov = base.gov;
            cv.roadTier = base.roadTier;
        }
        GWor.CreationCurrent.reconcile(world, base, geography, countriesChanged);
        if (!roadsChanged && !geography)
            cv.bridges = base.bridges;
        const domain = geography?.domain || h.domain, recount = countriesChanged || geography || populationChanged;
        let claim = 0, tribal = 0, inhabited = 0, independent = 0;
        if (recount)
            for (let i = 0; i < h.N; i++)
                if (domain[i]) {
                    const a = h.area[Math.floor(i / h.W)], free = cv.country[i] < 0;
                    claim += a;
                    if (free)
                        tribal += a;
                    if (cv.popDensity[i] > 0) {
                        inhabited += a;
                        if (free)
                            independent += a;
                    }
                }
        for (const key of ['cultures', 'languages', 'religions'])
            cv.stats[key] = cv[key].length === base[key].length ? base.stats[key] : cv[key].length;
        Object.assign(cv.stats, {
            roads: roadsChanged ? cv.roads.trunk.length + cv.roads.regional.length + cv.roads.local.length : base.stats.roads,
            seaRoutes: roadsChanged ? cv.roads.sea.length : base.stats.seaRoutes, bridges: cv.bridges.length,
            landArea: geography ? Math.round(claim) : base.stats.landArea, tribalShare: recount ? tribal / Math.max(1, claim) : base.stats.tribalShare,
            independentInhabitedShare: recount ? independent / Math.max(1, inhabited) : base.stats.independentInhabitedShare
        });
    }
    // A stem's numerical index belongs to one drainage network. Keep historical names
    // at surviving outlets instead of assigning them to unrelated newly indexed rivers.
    function updatedRiverNames(original: any, Hy: any) {
        const old = original.Hy.rivers, rv = Hy.rivers, W = original.P.W;
        const outlet = (network: any, stem: any) => {
            const k = (network.offs[stem.r[0] + 1] - 1) * 7;
            return [network.pts[k], network.pts[k + 1]];
        };
        const cells = new Map(), taken = new Set(), span = 4, nx = Math.ceil(W / span);
        const key = (x: any, y: any) => y * nx + (x % nx + nx) % nx;
        for (const [i, st] of rv.stems.entries()) {
            const [x, y] = outlet(rv, st), k = key(Math.floor(x / span), Math.floor(y / span));
            if (!cells.has(k))
                cells.set(k, []);
            cells.get(k).push({ i, x, y });
        }
        return original.Cv.riverNames.map((rn: any) => {
            const prior = old.stems[rn.stem], [x, y] = prior ? outlet(old, prior) : [rn.x, rn.y];
            let target = -1, best = span * span;
            const cx = Math.floor(x / span), cy = Math.floor(y / span);
            for (let yy = cy - 1; yy <= cy + 1; yy++)
                for (let xx = cx - 1; xx <= cx + 1; xx++) {
                    for (const p of cells.get(key(xx, yy)) || []) {
                        if (taken.has(p.i) || rv.stems[p.i].mouth !== (prior?.mouth || 'ocean'))
                            continue;
                        let dx = p.x - x;
                        dx -= Math.round(dx / W) * W;
                        const dist = dx * dx + (p.y - y) * (p.y - y);
                        if (dist < best) {
                            best = dist;
                            target = p.i;
                        }
                    }
                }
            if (target < 0)
                return { ...rn, offRiver: true, stem: undefined };
            taken.add(target);
            const st = rv.stems[target];
            let [ax, ay] = outlet(rv, st);
            if (rn.minor) {
                let mid = Math.floor(st.r.reduce((n: any, r: any) => n + rv.offs[r + 1] - rv.offs[r], 0) / 2);
                for (let j = st.r.length - 1; j >= 0; j--) {
                    const r = st.r[j], n = rv.offs[r + 1] - rv.offs[r];
                    if (mid < n) {
                        const k = (rv.offs[r] + mid) * 7;
                        ax = rv.pts[k];
                        ay = rv.pts[k + 1];
                        break;
                    }
                    mid -= n;
                }
            }
            return { ...rn, stem: target, x: ax, y: ay, tier: st.tier, km: st.km };
        });
    }
    function editorGeoWor(input: GeoDocSim | undefined, cfg: { geoV?: number; W: number; H: number }): CreationGeoBlock | undefined {
        if (!input?.geoEditMeta || cfg.geoV !== 2) return;
        const C = GWor.Creation;
        return input.geoEditMeta.W === cfg.W && input.geoEditMeta.H === cfg.H ? C.geoInput(input)
            : C.resampleGeo(input, cfg.W, cfg.H);
    }
    function riverFields(ground: any, cfg: StageConfigWor, progress: (stage: string, f: number) => void, geoEdits?: CreationGeoBlock) {
        const { P,K,M } = ground;
        const Cl = GWor.Climate.derive(P,K,stageConfig(cfg,'c'),progress);
        const Hy = GWor.Hydro.simulate(P,Cl,stageConfig(cfg,'t'),progress);
        const fields = { P,K,Cl,Hy,cfg,geoEdits };
        editedMagic(fields,M);
        const Geo = GWor.GeoSubstrate.buildWorldGeo(fields, cfg);
        Cl.Ts = Cl.Ps = null;
        return { ...fields, Geo };
    }
    function prepareCurrentWorld(base: any, input: any, progress: any = () => { }) {
        const elev = base.cfg.earthReference ? null : input.currentElevation;
        let physical = base;
        if (elev && (!(elev instanceof Float32Array) || elev.length !== base.P.W * base.P.H || input.W * 2 !== base.P.W || input.H * 2 !== base.P.H || input.seed !== base.cfg.seed))
            throw Error('当前地图与地形草稿不一致');
        // 手绘河流（1.6.3）：草稿带来的河流与当前世界不同，也要重算水系
        const rivers = base.cfg.earthReference ? null : input.riverEdits !== undefined ? (input.riverEdits.length ? input.riverEdits : null) : (base.cfg.riverEdits || null);
        const riversChanged = JSON.stringify(rivers) !== JSON.stringify(base.cfg.riverEdits || null);
        const geoEdits = editorGeoWor(input, base.cfg) ?? base.geoEdits;
        const geoEditRev = geoEdits?.geoEditMeta.rev ?? base.Geo.rev;
        const geoChanged = geoEditRev !== base.Geo.rev || !GWor.Creation.sameGeo(geoEdits || {}, base.geoEdits || {});
        const cfg = riversChanged || geoChanged ? { ...base.cfg, geoEditRev } : base.cfg;
        if (riversChanged) {
            if (rivers)
                cfg.riverEdits = rivers;
            else
                delete cfg.riverEdits;
        }
        const original = base.historySource || base, ground = base.terrainBase || original; // terrainBase：重摇过的编辑世界，地势改动始终相对程序原图
        if (riversChanged && (!elev || equalRaster(elev, ground.P.elev)) && (!input.outlineLakes || equalRaster(input.outlineLakes, ground.P.outlineLakes || ground.Hy.lake))) {
            // 只改了河流、地形仍是程序原图：与重新打开这颗星球时一样，在原图上按新河流重算气候与水系
            const fields = riverFields(ground,cfg,progress,geoEdits);
            fields.Hy.riversView ||= riversForView(fields.P, fields.Hy);
            const potential = geographicFields(fields, cfg, progress);
            physical = { ...base, ...fields, potential, historySource: original };
        }
        else if (riversChanged || elev && (!equalRaster(elev, base.P.elev) || input.outlineLakes && !equalRaster(input.outlineLakes, base.P.outlineLakes || base.Hy.lake))) {
            // Replay against the original hydrology, including lake edits, exactly as when first applied.
            const fields = editorNatureFields({ cfg, geoEdits, physicalElev: elev || base.P.elev, outlineLakes: input.outlineLakes || base.P.outlineLakes, baseWorld: ground }, progress);
            fields.Hy.riversView ||= riversForView(fields.P, fields.Hy);
            const potential = geographicFields(fields, cfg, progress);
            physical = { ...base, ...fields, potential, historySource: original };
        }
        if (geoChanged && physical === base) {
            physical = { ...base, cfg, geoEdits, historySource: original };
            physical.Geo = GWor.GeoSubstrate.buildWorldGeo(physical, cfg, base.Geo);
            physical.potential = geographicFields(physical, cfg, progress);
        }
        if (physical !== base && cfg.geoV >= 2 && base.Hc?.R && original.Cv?.hist) {
            const { summary, transport } = GWor.GeoSubstrate.summarizeForRegions({ ...physical, Cv: original.Cv }, base.Hc.R);
            physical.Geo = { ...physical.Geo, regionSummary: summary, transport, dynamic: base.Geo.dynamic, pulse: base.Geo.pulse };
        }
        if (physical !== base && physical._soloGeoOverlay) {
            if (geoEdits?.geoRockVal.some(Boolean) || geoEdits?.geoOreGrade.some(Boolean)) {
                cfg.soloRolls = { ...cfg.soloRolls };
                delete cfg.soloRolls.geology;
            }
            applySoloTopic(physical, 'geology', cfg.soloRolls?.geology || 0, progress);
        }
        const land = Uint8Array.from(physical.P.elev, (z: number, i: number) => +(z > 0 && !physical.Hy.lake[i]));
        const next = GWor.CreationCurrent.prepare(physical, { ...input, human: { ...input.human, land } });
        next.history = null; // 终年政权、宗主关系等以刚提交的版本为准。
        if (physical !== base)
            next.Cv.riverNames = updatedRiverNames(physical.historySource, physical.Hy);
        if (next.authoredGeography)
            refreshAuthored(next);
        else {
            refreshCurrentTopics(next);
            if (physical !== base) refreshMagicSites(next);
        }
        return next;
    }
    function creationLakePreview(m: any, post: any) {
        const C = GWor.Creation, source = m.base && world, W = m.doc.W * 2, H = m.doc.H * 2;
        if (m.base && (!source || source.P.W !== W || source.P.H !== H || m.doc.seed !== source.cfg.seed))
            throw Error('当前地图与湖泊草稿不一致');
        const base = source && { ...m.base, full: source.P.elev, fullW: W, fullH: H, lakes: source.Hy.lake, display: source.Hy.dispElev };
        const { elev } = base ? C.composite(m.doc, base) : C.fullRaster(m.doc);
        const outline = !!(m.hasLakeOutline || m.doc.generatedLakes);
        const marked = outline ? C.outlineLakes(m.doc, elev, base) : base ? GWor.TerrainImport.editedLakes(elev, W, H, base.full, base.lakes) : GWor.TerrainImport.inlandLakes(elev, W, H);
        brushLakes = null;
        // 空白创作的精细高程同时用于预览和换层，不在主线程重复合成同一张图。
        const raster = base ? null : { W, H, elev, outlineLakes: outline ? marked : undefined };
        if (!marked.some(Boolean) && !base?.lakes.some(Boolean)) {
            post({ type: m.type, id: m.id, data: null, raster }, base ? [] : [elev.buffer]);
            return;
        }
        const origin = base && { before: base.full, lake: base.lakes, surface: base.display || base.full, bedShift: source.Hy.lakeBedShift };
        const projection = GWor.Hydro.authoredLakePreview(elev, W, H, marked, origin, outline);
        const { lake, surface, lakeRel, lakeNear, lakeLv } = projection;
        if (base) GWor.Hydro.bindLakeGeometry(lakeRel);
        // Drawn lakes use the full depth ramp at every scale, as in the published map.
        const depth = GWor.Render.lakeDepth(lake, source?.Hy.lakeSize, W, H, marked);
        let bounds = null, affectedLakes;
        if (base) {
            let left = W, top = H, right = -1, bottom = -1;
            const reached = new Set(), queue: any[] = [];
            const enqueue = (i: any) => {
                if ((lake[i] || base.lakes[i]) && !reached.has(i)) {
                    reached.add(i);
                    queue.push(i);
                }
            };
            const baseSurface = base.display || base.full;
            for (let i = 0; i < lake.length; i++)
                if (lake[i] !== base.lakes[i] || lake[i] && surface[i] !== baseSurface[i] || (elev[i] > 0) !== (base.full[i] > 0)) {
                    const x = i % W, y = (i / W) | 0;
                    left = Math.min(left, x);
                    right = Math.max(right, x);
                    top = Math.min(top, y);
                    bottom = Math.max(bottom, y);
                    enqueue(i);
                }
            // Repaint the entire affected water body. Otherwise its unchanged
            // half can show the published lake ink through the preview patch.
            for (let at = 0; at < queue.length; at++) {
                const i = queue[at], x = i % W, y = Math.floor(i / W), row = y * W;
                left = Math.min(left, x);
                right = Math.max(right, x);
                top = Math.min(top, y);
                bottom = Math.max(bottom, y);
                enqueue(row + (x + W - 1) % W);
                enqueue(row + (x + 1) % W);
                if (y > 0) enqueue(i - W);
                if (y + 1 < H) enqueue(i + W);
            }
            if (right >= left)
                bounds = [(left - 5) / 2, (top - 5) / 2, (right + 6) / 2, (bottom + 6) / 2];
            affectedLakes = Int32Array.from(queue);
            brushLakes = { base: world, key: m.id, lake, surface, rel: lakeRel, lakeNear, lakeLv, depth, outlineLakes: outline ? marked : null };
        }
        const data = { key: m.id, lake, surface, lakeRel, lakeNear, lakeLv, depth, bounds, affectedLakes };
        post({ type: m.type, id: m.id, data, raster }, base ? [] : [...new Set([elev.buffer, lake.buffer, surface.buffer, lakeRel.buffer, lakeNear.buffer, lakeLv.buffer, depth.buffer])]);
    }
    function creationRebuildTerrain(m: any, post: any) {
        const d = m.doc, C = GWor.Creation;
        if (!m.base) {
            const { elev } = C.fullRaster(d), lakes = d.generatedLakes && C.outlineLakes(d, elev);
            const land = lakes ? Uint8Array.from(elev, (z: number, i: number) => +(z > 0 && !lakes[i])) : Uint8Array.from(elev, (z: number) => +(z > 0));
            post({ type: m.type, id: m.id, data: { elev, land } }, [elev.buffer, land.buffer]);
            return;
        }
        const old = world?.P;
        if (!old || old.W !== d.W * 2 || old.H !== d.H * 2 || m.base.T.length !== d.terrain.length || d.seed !== world.cfg.seed)
            throw new Error('当前地图与地形草稿不一致，请重新打开编辑器。');
        const { W, H } = old;
        const cached = terrainPreviews.get(m.key);
        const original = world.historySource || world, ground = world.terrainBase || original;
        const progress = (stage: any, f: any) => post({ type: 'creationProgress', id: m.id, stage, f });
        // 草稿里的手绘河流（1.6.3）替换当前世界的河流设定
        const rivers = Array.isArray(m.riverEdits) ? (m.riverEdits.length ? m.riverEdits : null) : (world.cfg.riverEdits || null);
        const geoEdits = editorGeoWor(d, world.cfg);
        const cfg = { ...world.cfg, geoEditRev: geoEdits?.geoEditMeta.rev || 0 };
        if (rivers)
            cfg.riverEdits = rivers;
        else
            delete cfg.riverEdits;
        let fields = cached?.base === world && cached.fields.Geo.rev === cfg.geoEditRev && JSON.stringify(cached.fields.cfg?.riverEdits || null) === JSON.stringify(rivers) ? cached.fields : null;
        if (!fields && m.geoOnly)
            fields = editorNatureFields({ cfg, geoEdits, useCurrentNature: true, referenceElev: old.elev }, progress);
        if (!fields) {
            const base = { ...m.base, full: old.elev, fullW: W, fullH: H, lakes: world.Hy.lake, display: world.Hy.dispElev };
            const physicalElev = C.composite(d, base).elev;
            const outlineLakes = (m.hasLakeOutline || d.generatedLakes) ? C.outlineLakes(d, physicalElev, base) : undefined;
            fields = editorNatureFields({ cfg, geoEdits, physicalElev, outlineLakes, baseWorld: ground }, progress);
        }
        const { P: { elev }, Hy } = fields;
        const land = Uint8Array.from(elev, (e: any, i: any) => +(e > 0 && !Hy.lake[i]));
        if (m.forApply) {
            // Applying uses the computed surface directly. Preview keys are for drawing.
            const data = { elev, land, outlineLakes: fields.P.outlineLakes, display: Hy.dispElev, lakes: Hy.lake };
            post({ type: m.type, id: m.id, data }, [land.buffer]);
            return;
        }
        Hy.riversView ||= riversForView(fields.P, Hy);
        const riverNames = updatedRiverNames(original, Hy);
        const baseCountryF = world.Cv.countryF;
        const previewCountryF = new Int32Array(land.length);
        if (baseCountryF && baseCountryF.length === land.length) {
            for (let i = 0; i < land.length; i++) {
                const id = baseCountryF[i];
                previewCountryF[i] = land[i] ? (id === -2 ? -3 : id) : -2;
            }
        } else {
            const cw = world.Cv.W || (W >> 1);
            const baseCountry = world.Cv.country;
            for (let i = 0; i < land.length; i++) {
                if (!land[i]) { previewCountryF[i] = -2; continue; }
                const y = Math.floor(i / W), x = i - y * W;
                const id = baseCountry ? baseCountry[(y >> 1) * cw + (x >> 1)] : -1;
                previewCountryF[i] = id === -2 ? -3 : id;
            }
        }
        const Cv = { ...world.Cv, ...geographicFields(fields, world.cfg, progress), riverNames, countryF: previewCountryF };
        const previewWorld = { ...world, ...fields, Cv }, renderer = GWor.Render.create(previewWorld);
        const sea = clipCoast(contours(half(elev, W, H), W / 2, H / 2, [-5000, -3000, -1000, -200], 2), elev, W, H, 0.3).map(c => c.pts);
        const overlays = { zones: {} };
        pressureOverlays(fields.K, W, overlays, (fn: any) => fn());
        topicZones(fields.P, fields.Cl, Hy, Cv, riverNames, overlays.zones, fn => fn(), true, world.cfg, undefined, fields.Geo);
        terrainPreviews.set(m.id, { renderer, base: world, fields, previewWorld });
        post({ type: m.type, id: m.id, data: { key: m.id, elev: Hy.dispElev || elev, land, sea, smallLakes: Hy.smallLakes,
                rivers: Hy.riversView, qth: Hy.qth, riverNames, basinCount: Hy.basinCount, basinPalette: renderer.pal.basin, ...weatherVectors(fields.K, fields.P, Hy), ...climateLegend(fields.P, fields.Cl, Hy), soilShare: Array.from(GWor.Soil.of({ P: fields.P, Cl: fields.Cl, Hy, cfg: world.cfg, Geo: fields.Geo }).used), ...overlays } }, [land.buffer]);
    }
    // 保留生成或导入的原始物理格，编辑用的粗格从该高程派生。
    function creationTerrain(m: any, post: any) {
        const progress = (stage: any, f: any) => post({ type: 'creationProgress', id: m.id, stage, f });
        const P = GWor.Planet.build(stageConfig(m.cfg, 't'), progress, m.terrainRaster);
        const data: any = { full: P.elev, fullW: P.W, fullH: P.H };
        const buffers = [data.full.buffer];
        if (P.terrainImport?.lakes) {
            data.lakes = P.terrainImport.lakes;
            buffers.push(data.lakes.buffer);
        }
        post({ type: m.type, id: m.id, data }, buffers);
    }
    // 自然预演：按玩家的地形跑真实的气候与水文——河流、湖泊、年均温、年降水、生态群系都由计算得出
    function creationNature(m: any, post: any) {
        const progress = (stage: any, f: any) => post({ type: 'creationProgress', id: m.id, stage, f });
        const preview = terrainPreviews.get(m.previewKey);
        if (m.previewKey && (preview?.base !== world || natureConfigKey(m.cfg) !== natureConfigKey(preview.fields.cfg)))
            throw Error('地形预览已更新');
        if (preview && JSON.stringify(preview.fields.cfg?.riverEdits || null) !== JSON.stringify(m.cfg.riverEdits || null))
            throw Error('河流已改动，请重新预览');
        const fields = requestedNature(m, progress, preview?.fields), { P, Cl, Hy } = fields;
        const { W, H } = P, rv = Hy.riversView ||= riversForView(P, Hy);
        const land = Uint8Array.from(P.elev, (z: number, i: number) => +(z > 0 && !Hy.lake[i]));
        const potential = geographicFields(fields, m.cfg, progress);
        const data = { W, H, land, rivers: { ...rv, qth: Hy.qth }, rejectedRiverEdits: Hy.rejectedRiverEdits,
            tann: Cl.Tann, pann: Cl.Pann, biome: Cl.biome, lake: Hy.lake, lakeSurface: Hy.dispElev,
            seatScores: GWor.Society.provinceSeatScores({ ...potential, pot: potential.agri }) };
        post({ type: 'creationNature', id: m.id, data });
    }
    // 把当前世界导入创作台：地形与人文结果作为“自动生成”的底稿，玩家可以继续修改
    function editorMagicSites({P,M}: any) {
        return (M?.sites || []).map(({proto,x,y,metrics}: any)=>{
            // 宏观地貌的题签可能偏离实际塑形中心。
            const shape=metrics.ancient && P.ancient?.[GWor.DataNaturals.ancientKinds.find((k: any)=>proto==='magic-'+GWor.DataNaturals.ancientKeys[k])];
            return {kind:proto.slice(6),x:shape && shape.centerX!=null?shape.centerX+.5:x,
                y:shape && shape.centerY!=null?shape.centerY+.5:y,radius:metrics.radius};
        });
    }
    function creationExport(m: any, post: any) {
        if (!world) {
            post({ type: 'creationExport', id: m.id, data: null });
            return;
        }
        const data: any = m.elevOnly ? { W: world.P.W >> 1, H: world.P.H >> 1, seed: world.cfg.seed, radius: world.cfg.radius } : exportHuman(world.P, world.Cv, world.cfg, world.Hy);
        // 编辑时的底图细节：整幅原分辨率高程。改动按“原高程 + 改动量”叠加，没改的地方与地图逐格一致，改过的地方保留原有起伏细节
        data.full = Float32Array.from(world.P.elev);
        if(!m.elevOnly && world.P.magicBase) data.magicBase=world.P.magicBase;
        if(!m.elevOnly && world.M) data.magicSites=editorMagicSites(world);
        data.fullW = world.P.W;
        data.fullH = world.P.H;
        const buffers = [data.full.buffer];
        if (!m.elevOnly) {
            data.lakes = world.Hy.lake.slice();
            buffers.push(data.lakes.buffer);
        }
        if (!m.elevOnly) {
            data.elev = half(world.P.elev, world.P.W, world.P.H);
            buffers.push(data.elev.buffer, ...humanExportBuffers(data));
        }
        if (!m.elevOnly && world.Hy.dispElev && world.Hy.dispElev !== world.P.elev) {
            data.display = Float32Array.from(world.Hy.dispElev);
            buffers.push(data.display.buffer);
        }
        post({ type: 'creationExport', id: m.id, data }, buffers);
    }
    // 按轮廓生成地形：用世界生成器的地形引擎（受约束的假想板块 + 水力侵蚀），海岸线、岛屿、湖泊受保护，只重塑陆地起伏与海底
    function creationRelief(m: any, post: any) {
        const progress = (stage: any, f: any) => post({ type: 'creationProgress', id: m.id, stage, f });
        const P = GWor.Planet.buildFromOutline(stageConfig(m.cfg, 't'), m.heightmap, progress);
        post({ type: m.type, id: m.id, data: { full: P.elev, lakes: P.lakeSeed, fullW: P.W, fullH: P.H } }, [P.elev.buffer, P.lakeSeed.buffer]);
    }
    // 编辑器的自然阶段读取当前世界，或在草稿的物理高程上运行世界生成器。
    function editorNatureFields(m: any, progress: (stage: string, f: number) => void) {
        const cfg = m.cfg, geoEdits = m.geoEdits;
        const matchingWorld = world && natureConfigKey({ ...cfg, geoEditRev: world.cfg.geoEditRev }) === natureConfigKey(world.cfg);
        if (m.useCurrentNature) {
            if (!matchingWorld)
                throw Error('当前世界与编辑底稿的生成参数不一致，请重新打开编辑器');
            if (!equalRaster(m.referenceElev, world.P.elev))
                throw Error('当前世界地形已变化，请重新打开编辑器');
            const fields = { P: world.P, K: world.K, Cl: world.Cl, Hy: world.Hy, M: world.M, Geo: world.Geo, cfg, geoEdits };
            if (geoEdits && (world.Geo.rev !== cfg.geoEditRev || !GWor.Creation.sameGeo(geoEdits, world.geoEdits || {})))
                fields.Geo = GWor.GeoSubstrate.buildWorldGeo(fields, cfg, world.Geo);
            return fields;
        }
        const hm = m.heightmap, source = m.baseWorld || world?.terrainBase || world?.historySource || world;
        const base = m.physicalElev ? source?.P : null;
        const srcHy = m.physicalElev ? source?.Hy : null;
        if (m.physicalElev && (!base || !srcHy || cfg.W !== base.W || cfg.H !== base.H ||
            !m.baseWorld && (!matchingWorld || !equalRaster(m.referenceElev, world.P.elev)))) {
            throw Error('原始地图与地形草稿不一致，请重新打开编辑器');
        }
        const elev = m.physicalElev || hm?.elev, outlineLakes = m.outlineLakes || hm?.outlineLakes;
        if (!(elev instanceof Float32Array) || elev.length !== cfg.W * cfg.H)
            throw Error('缺少完整物理高程');
        const naturalCfg = base ? (m.baseWorld ? cfg : world.cfg) : { ...cfg, creationTerrain: true,
            terrainInput: GWor.Creation.heightmapManifest(hm, { hash: '0'.repeat(64), name: 'creation.png', mime: 'image/png', byteLength: 64 }) };
        // 手绘河流总跟着这次请求的设定（编辑器里的草稿），不沿用原世界的
        const rivers = cfg.riverEdits?.length ? cfg.riverEdits : null;
        const key = JSON.stringify([natureConfigKey(naturalCfg), GWor.Noise.coastVersionOf(), cfg.geoEditRev || 0, cfg.geoV, naturalCfg.creationTerrain, naturalCfg.terrainInput, rivers]);
        if (editorNature && editorNature.base === base && editorNature.srcHy === srcHy && editorNature.key === key &&
            GWor.Creation.sameGeo(editorNature.fields.geoEdits || {}, geoEdits || {}) &&
            equalRaster(editorNature.elev, elev) && equalRaster(editorNature.lakes, outlineLakes)) {
            return { ...editorNature.fields, cfg };
        }
        editorNature = null;
        // 河流预览和提交使用同一份季节场，防止以加过热的火原为底再推一次气候。
        if (base && source.M?.shaped && equalRaster(elev, base.elev) &&
            (!outlineLakes || equalRaster(outlineLakes, base.outlineLakes || srcHy.lake))) {
            const fields=riverFields(source,cfg,progress,geoEdits);
            editorNature={base,srcHy,key,elev,lakes:outlineLakes,fields};
            return fields;
        }
        let P;
        if (base) {
            let minE = Infinity, maxE = -Infinity;
            for (const z of elev) {
                if (!Number.isFinite(z))
                    throw Error('地形包含无效高程');
                minE = Math.min(minE, z);
                maxE = Math.max(maxE, z);
            }
            P = { ...base, elev, minE, maxE, outlineLakes, editedLakes: outlineLakes || GWor.TerrainImport.editedLakes(elev, base.W, base.H, base.elev, srcHy.lake) };
            GWor.TerrainImport.bind(P);
        }
        else {
            P = GWor.Planet.build(stageConfig(naturalCfg, 't'), progress, hm);
            if(naturalCfg.magic?.enabled && naturalCfg.magic.terrain) {
                prepareMagicTerrain(P,naturalCfg);
                const {fields}=naturalWorld(P,naturalCfg,progress,null,true);
                fields.geoEdits = geoEdits;
                fields.Geo = GWor.GeoSubstrate.buildWorldGeo(fields, cfg);
                fields.Cl.Ts=null;
                fields.Cl.Ps=null;
                editorNature={base,srcHy,key,elev:P.magicBase.elev,lakes:outlineLakes,fields};
                return {...fields,cfg};
            }
        }
        const climate = stageConfig(naturalCfg, 'c'), K = GWor.Climate.simulate(P, climate, progress);
        const baseMagic = base && source.M;
        if (baseMagic?.shaped) GWor.MagicRelief.climate(baseMagic,K);
        const Cl = GWor.Climate.derive(P, K, climate, progress);
        const preserveRelief = !!(base && rivers && equalRaster(elev, base.elev) &&
            (!outlineLakes || equalRaster(outlineLakes, base.outlineLakes || srcHy.lake)));
        const lakeSource = base && { before: base.elev, lake: srcHy.lake, surface: srcHy.dispElev || base.elev,
            down: srcHy.down, bedShift: srcHy.lakeBedShift, preserveRelief };
        const hydroCfg = { ...stageConfig(naturalCfg, 't') };
        if (rivers)
            hydroCfg.riverEdits = rivers;
        else
            delete hydroCfg.riverEdits;
        const Hy = GWor.Hydro.simulate(P, Cl, hydroCfg, progress, { lakeSource });
        if (preserveRelief) Hy.terrainChannels = GWor.Hydro.riverTerrain(srcHy);
        const fields = { P, K, Cl, Hy, cfg, geoEdits };
        if (baseMagic) editedMagic(fields,baseMagic);
        else addMagic(fields,progress);
        Object.assign(fields, { Geo: GWor.GeoSubstrate.buildWorldGeo(fields, cfg) });
        Cl.Ts = Cl.Ps = null;
        editorNature = { base, srcHy, key, elev, lakes: outlineLakes, fields };
        return { ...fields, cfg };
    }
    function requestedNature(m: { id: number; cfg: WorkerConfigWor; natureKey?: string; bindNature?: boolean },
        progress: (stage: string, f: number) => void, prepared?: any) {
        if (m.natureKey != null) {
            if (!boundNature) throw Error('地理底稿已失效');
            return { ...boundNature.fields, cfg: m.cfg };
        }
        const fields = prepared || editorNatureFields(m, progress);
        if (m.bindNature) {
            const key = m.id + '/' + ++natureSequence, current = !!world && fields.P === world.P;
            boundNature = { key, current, fields, world, config: natureConfigKey(m.cfg), coastVersion: GWor.Noise.coastVersionOf() };
        }
        return fields;
    }
    function savedThemeHasGaps(cv: any, layer: any, P: any, Hy: any) {
        const fine = cv[layer + 'F'], domain = world.potential?.domain || cv.hist?.domain;
        // Hand-authored layers may have been applied with empty habitable regions.
        // Those blanks require this theme's spread even when the terrain is identical.
        if (!fine || !domain || !cv[GWor.Creation.TABLE[layer]].some((r: any) => Number.isInteger(r.creation)))
            return false;
        for (let y = 0; y < P.H; y++)
            for (let x = 0; x < P.W; x++) {
                const i = y * P.W + x;
                if (fine[i] !== -1 || P.elev[i] <= 0 || Hy.lake[i])
                    continue;
                const parent = (y >> 1) * cv.W + (x >> 1);
                if (domain[parent])
                    return true;
                if (!cv.land[parent] && (fine[y * P.W + (x + 1) % P.W] >= 0 || fine[y * P.W + (x + P.W - 1) % P.W] >= 0 ||
                    (y > 0 && fine[i - P.W] >= 0) || (y + 1 < P.H && fine[i + P.W] >= 0)))
                    return true;
            }
        return false;
    }
    function creationTheme(m: any, post: any) {
        const layer = m.layer, table = GWor.Creation.TABLE[layer];
        if (!['country', 'culture', 'language', 'religion'].includes(layer))
            throw Error('未知的人文专题');
        const progress = (stage: any, f: any) => post({ type: 'creationProgress', id: m.id, stage, f });
        const { P, K, Cl, Hy, cfg, M, Geo } = requestedNature(m, progress);
        if (layer === 'country' && m.countryOwners) {
            progress('按已有国界划入无主陆地', 0.5);
            const field = GWor.Borders.claimUnowned(P, Hy, Cl, m.countryOwners, stageConfig(cfg, 's').seed);
            post({ type: m.type, id: m.id, data: { field } }, [field.buffer]);
            return;
        }
        const draftCultures = m.draftCultures, languageIds = m.languageCultures;
        const languageScope = languageIds && new Set(languageIds);
        if (languageScope && (layer !== 'language' || m.fineCultures?.length !== P.W * P.H || !draftCultures ||
            languageIds.some((id: any) => !draftCultures.cultures.some((c: any) => c.id === id))))
            throw Error('生成语言前请先选择地图上的文明');
        const fromCurrent = !languageScope && m.readCurrent && m.useCurrentNature && Geo === world.Geo && world?.Cv[table].length && !savedThemeHasGaps(world.Cv, layer, P, Hy);
        let cv;
        if (fromCurrent) {
            progress('读取当前世界的' + GWor.Creation.LAYER_NAME[layer] + '分布', 1);
            cv = world.Cv;
        }
        else {
            const labels: Record<string, string> = { '人文 · 自然地理': '读取地形与气候', '人文 · 承载人口': '计算聚居条件', '人文 · 自然分隔': '计算地形阻力',
                '人文 · 山口与沿岸选址': '定位山口与沿岸通道' };
            const report = (stage: string, f: number) => progress(GWor.Creation.LAYER_NAME[layer] + ' · ' + (labels[stage] || stage.replace(/^人文 · /, '')), f);
            cv = GWor.Society.run(P, Cl, Hy, stageConfig(cfg, 's'), report, { M, K, Geo, theme: layer, draftCultures, languageScope, fineCultures: m.fineCultures, languageCount: m.languageCount, transportCities: m.transportCities,
                languageUsedNames: m.languageUsedNames, siteCulture: m.siteCulture, countryRoads: m.countryRoads, siteRegions: m.siteRegions });
        }
        const land = Uint8Array.from(P.elev, (z: number, i: number) => +(z > 0 && !Hy.lake[i]));
        const keys = layer === 'language' ? ['language', 'culture'] : layer === 'country' ? ['country', 'religion'] : [layer];
        const layers = GWor.Borders.projectLayers(cv, land, P.W, keys);
        const data: any = { human: { W: P.W, H: P.H, land, layers } };
        for (const k of keys) {
            const fine = cv[k + 'F'], rows = cv[GWor.Creation.TABLE[k]];
            const colors = fromCurrent && RWor ? RWor.pal[k] : k === 'country' ? GWor.Render.countryPalette(cv).country : GWor.Render.themePalette(k, rows, !!fine);
            data[GWor.Creation.TABLE[k]] = rows.map((r: any, index: number) => ({ name: r.name, creation: r.creation,
                color: Array.from(colors.subarray(index * 3, index * 3 + 3)), culture: r.culture, type: r.type, subsistence: r.subsistence, library: r.library,
                ...(k === 'culture' && { libraryId:r.libraryId, species:r.species }),
                ...(k === 'religion' && { lib:r.lib }),
                ...(k === 'country' && { ...GWor.Creation.exportCountry(r) }) }));
        }
        post({ type: m.type, id: m.id, data }, [land.buffer, ...Object.values(layers).map((field: unknown) => (field as ArrayBufferView).buffer)]);
    }
    function creationHuman(m: any, post: any) {
        const progress = (stage: string, f: number) => post({ type: 'creationProgress', id: m.id, stage, f });
        const fields = requestedNature(m, progress), { P, Cl, Hy, cfg } = fields;
        if (m.type === 'creationTransport') {
            if (m.routeCulture != null && m.fineCultures?.length !== P.W * P.H)
                throw Error('缺少当前文明的完整范围');
            const routes = GWor.Society.run(P, Cl, Hy, stageConfig(cfg, 's'), progress, {
                M: fields.M, K: fields.K, Geo: fields.Geo, transportKinds: m.kinds, transportCities: m.transportCities, draftCultures: m.draftCultures,
                routeCulture: m.routeCulture, fineCultures: m.fineCultures
            });
            post({ type: m.type, id: m.id, data: { roads: exportRoads(routes) } });
            return;
        }
        if (m.type === 'creationSeatScores') {
            const potential = geographicFields(fields, cfg, progress);
            const seatScores = GWor.Society.provinceSeatScores({ ...potential, pot: potential.agri });
            post({ type: m.type, id: m.id, data: { seatScores } }, [seatScores.buffer]);
            return;
        }
        if (m.type === 'creationCities' || m.type === 'creationSuitability' || m.type === 'creationProvinces') {
            const sites = GWor.Society.run(P, Cl, Hy, stageConfig(cfg, 's'), progress, {
                M: fields.M, K: fields.K, Geo: fields.Geo, citiesOnly: m.type === 'creationCities', suitabilityOnly: m.type === 'creationSuitability',
                provinceDraft: m.provinceDraft, preserveCities: m.preserveCities,
                siteCulture: m.siteCulture, draftCultures: m.draftCultures, siteRegions: m.siteRegions
            });
            post({ type: m.type, id: m.id, data: sites });
            return;
        }
        const publish = (Cv: ReturnType<typeof simulateHumanHistory>['Cv']) => {
            const data = exportHuman(P, Cv, cfg, Hy);
            post({ type: 'creationHuman', id: m.id, data }, humanExportBuffers(data));
        };
        const recorded = generatedSocieties.get(P);
        if (recorded && recorded.Cl === Cl && recorded.Hy === Hy && recorded.rev === fields.Geo?.rev && recorded.key === humanConfigKey(cfg)) {
            progress('读取已推演的疆域与城市', 0.98);
            publish(recorded.Cv);
            return;
        }
        // 启动子线程会交还事件循环。此时可能已切换底稿，且请求外层已经恢复了海岸版本。
        const epoch = genEpoch, generation = worldGen, binding = boundNature;
        const coast = GWor.Noise.coastVersionOf();
        return withHistoryWorkers(cfg, () => {
            if (epoch !== genEpoch || generation !== worldGen || binding !== boundNature)
                throw Error('人文推演的地理底稿已切换，请按当前地图重新操作');
            const previous = GWor.Noise.coastVersionOf();
            GWor.Noise.setCoastVersion(coast);
            try {
                publish(simulateHumanHistory(P, Cl, Hy, cfg, progress, null, fields.M, fields).Cv);
            } finally {
                GWor.Noise.setCoastVersion(previous);
            }
        });
    }
    function humanExportBuffers(data: any) {
        // exportHuman owns these arrays; the simulation's layers remain in the Worker.
        const keys = Object.keys(data.human.layers);
        return [data.human.land.buffer, data.seatScores.buffer, ...keys.map(k => data.human.layers[k].buffer), ...keys.map(k => data[k].buffer)];
    }
    function exportRoads(Cv: any) {
        const exportedCityIndex = new Map();
        let cityIndex = 0;
        (Cv.cities || []).forEach((city: any, i: any) => { if (city.tier !== 'site')
            exportedCityIndex.set(i, cityIndex++); });
        return GWor.CreationCurrent.exportRoads(Cv, exportedCityIndex, world && world.Cv === Cv && world.historyCv ? 'unknown' : 'auto');
    }
    function exportHuman(P: any, Cv: any, cfg: any, Hy: any) {
        const history = (world?.P === P && world.historySource) || { P, Hy };
        const historicalLand = (c: { x: number; y: number }) => {
            const x = ((Math.floor(c.x) % P.W) + P.W) % P.W, i = Math.floor(c.y) * P.W + x;
            return history.P.elev[i] > 0 && !history.Hy?.lake?.[i];
        };
        const land = Uint8Array.from(P.elev, (e: any, i: any) => e > 0 && !(Hy && Hy.lake[i]) ? 1 : 0);
        const layers = GWor.Borders.projectLayers(Cv, land, P.W, GWor.Creation.LABELS, Int32Array);
        const coarse = { country: new Int16Array(Cv.W * Cv.H), province: new Int16Array(Cv.W * Cv.H) };
        GWor.Creation.syncHumanCoarse({ W: Cv.W, H: Cv.H, layers: coarse, human: { W: P.W, H: P.H, land, layers },
            provinces: Cv.provinces.map((p: any, id: any) => ({ id, country: p.country })) }, 'country');
        const displayPal = world?.Cv === Cv && RWor ? RWor.pal : GWor.Render.humanPalette(Cv);
        const displayColor = (k: string, i: number) => Array.from(displayPal[k].subarray(i * 3, i * 3 + 3));
        // 只有本世界及其原始历史表有来源身份。重新推演的行号只在本次结果内有效。
        const original = Cv === (world?.historyCv ?? world?.Cv), current = Cv === world?.Cv;
        type Origin = { creation?: number; baseIndex?: number | null };
        const origin = (row: Origin, i: number) => ({
            sourceIndex: original ? i : current ? row.baseIndex ?? null : null,
            creation: original || current ? row.creation : undefined
        });
        type Named = Origin & { name: string };
        type Settlement = Named & { x: number; y: number; tier: string; pop: number; type: string;
            capital?: number; country: number; prov: number; seat?: number };
        const cities = [];
        for (const [i, c] of (Cv.cities as Settlement[]).entries()) {
            if (c.tier === 'site') continue;
            cities.push({ ...origin(c, i), name: c.name, x: c.x / 2, y: c.y / 2,
                size: c.tier === 'metropolis' ? 'metropolis' : c.tier === 'town' ? 'town' : 'city',
                pop: c.pop, type: c.type, capital: c.capital !== undefined, country: c.country, province: c.prov,
                historicalLand: historicalLand(c), seatProvince: c.seat ?? null });
        }
        const data = { human: { W: P.W, H: P.H, land, layers }, W: Cv.W, H: Cv.H, country: coarse.country, province: coarse.province, culture: Int16Array.from(Cv.culture), language: Int16Array.from(Cv.language), religion: Int16Array.from(Cv.religion),
            countries: Cv.countries.map((c: Named & Record<string, unknown>, i: number) => ({
                name: c.name, ...GWor.Creation.exportCountry(c), color: displayColor('country', i), ...origin(c, i) })),
            provinces: Cv.provinces.map((p: Named & { country: number }, i: number) => ({
                name: p.name, country: p.country, color: displayColor('province', i), ...origin(p, i) })),
            cultures: Cv.cultures.map((c: Named & { library: string; libraryId: string; species: number; subsistence?: string }, i: number) => ({
                name: c.name, library: c.library, libraryId: c.libraryId, species: c.species, subsistence: c.subsistence || null,
                color: displayColor('culture', i), ...origin(c, i) })),
            languages: Cv.languages.map((l: Named & { culture?: number }, i: number) => ({
                name: l.name, culture: l.culture ?? null, color: displayColor('language', i), ...origin(l, i) })),
            religions: Cv.religions.map((r: Named & { lib: string; type: string }, i: number) => ({
                name: r.name, lib: r.lib, type: r.type, color: displayColor('religion', i), ...origin(r, i) })),
            cities,
            roads: exportRoads(Cv),
            seatScores: GWor.Society.provinceSeatScores(world?.Cv === Cv && world.potential ? { ...world.potential, pot: world.potential.agri } : Cv.hist),
            seed: cfg.seed, radius: cfg.radius };
        return data;
    }
