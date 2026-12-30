    function deepLayer(kind: string) {
        if (!['cave','seabed'].includes(kind) || !world?.cfg.magic?.enabled || !world.cfg.magic[kind])
            throw Error('这个世界未开启该层文明');
        if (!deepLayers.has(kind)) deepLayers.set(kind,GWor.DeepAtlas.build(world,kind));
        return deepLayers.get(kind);
    }
    function addMagic(w: { cfg: { magic?: { enabled?: boolean } }; M?: unknown }, progress: (stage: string, f: number) => void) {
        const { magic } = w.cfg;
        if (!magic?.enabled) return;
        progress('地理 · 推演魔法之风与灵脉', 0.861);
        w.M = GWor.MagicField.build(w, magic, magicSeed(w.cfg));
    }
    // 先用自然水系选址。程序地形只塑形一次，手绘河流在最终地形上汇流。
    function naturalWorld(P: GeoInput['P'], cfg: StageConfigWor, progress: (stage: string, fraction: number) => void,
        earthReference: { geo: Parameters<typeof applyEarthRivers>[2] } | null, procedural: boolean) {
        const climate = stageConfig(cfg,'c'), hydro = stageConfig(cfg,'t');
        const sculpt = procedural && cfg.magic?.enabled && cfg.magic.terrain;
        const K = GWor.Climate.simulate(P, climate, progress);
        const Cl = GWor.Climate.derive(P, K, climate, progress);
        const Hy = GWor.Hydro.simulate(P, Cl, sculpt && hydro.riverEdits?.length ? { ...hydro, riverEdits: null } : hydro, progress);
        const riverNames = earthReference && applyEarthRivers(P, Hy, earthReference.geo, cfg.radius);
        const fields: any = { P, K, Cl, Hy, cfg };
        addMagic(fields, progress);
        if (sculpt && fields.M?.surface) {
            progress('地理 · 塑造魔法地貌与海底', .862);
            GWor.MagicRelief.sculpt(P,fields.M);
            // 塑形后山脊、海岸、雨影与热输送都要重新求解。局地魔法偏差只施加一次。
            fields.K = GWor.Climate.simulate(P, climate, (s: string, f: number) => progress(s, .862 + (f - .55) * .01));
            GWor.MagicRelief.climate(fields.M,fields.K);
            fields.M.shaped = true;
            fields.Cl = GWor.Climate.derive(P,fields.K,climate, (s: string, f: number)=>progress(s,.864+(f-.76)*.025));
            fields.Hy = GWor.Hydro.simulate(P,fields.Cl,hydro, (s: string, f: number)=>progress(s,.865+(f-.8)*.025));
            GWor.MagicField.reconcile(fields.M,fields);
            GWor.MagicRelief.vegetation(fields.M,fields.Cl);
        }
        return { fields, riverNames };
    }
    // 编辑副本只裁剪受新水陆边界影响的地貌，不能在已塑形的山脊上二次选址。
    function editedMagic(fields: any, M: any) {
        if (!M?.surface) {
            fields.M = M;
            return;
        }
        const copy = { ...M, sites: structuredClone(M.sites), regions: M.regions.slice(),
            surface: { zone: M.surface.zone.slice(), strength: M.surface.strength.slice() } };
        fields.M = GWor.MagicField.reconcile(copy,fields);
        if (copy.shaped) GWor.MagicRelief.vegetation(copy,fields.Cl);
    }
    // 没有选到地表居民时仍生成真实地形、河网和自然胜景。深层各自在首次查看时建城。
    function emptySurface(P: GeoInput['P'], Hy: { lake: ArrayLike<number> }, cfg: { worldName?: string }) {
        const {W,H}=P, absent=new Int16Array(W*H).fill(-1);
        const land = Uint8Array.from(P.elev, (z: number, i: number): number => +(z > 0 && !Hy.lake[i]));
        const layers=Object.fromEntries(['country','province','language','religion','culture'].map(k=>[k,absent]));
        return {name:cfg.worldName||'无居民地表',human:{W,H,land,layers},countries:[],provinces:[],cultures:[],
            languages:[],religions:[],cities:[],roads:[],waterways:[]};
    }
    // 程序世界的 P 包含最终地貌，魔法塑形还必须带齐编辑所需的原始高程和对应的魔法场。
    function snapshotPlanet(cached: GenerateCheckpointBase, cfg: StageConfigWor & { W: number; H: number }): Record<string, unknown> | undefined {
        const value = cached['P'];
        if (!value || typeof value !== 'object') return;
        const p = value as Record<string, unknown>;
        const { W, H, cW, cH, elev, coreOf, plate, F, C } = p;
        if (p['terrainImport'] || W !== cfg.W || H !== cfg.H || typeof cW !== 'number' || typeof cH !== 'number' ||
            !(elev instanceof Float32Array) || elev.length !== W * H ||
            !(plate instanceof Uint8Array) || plate.length !== cW * cH ||
            !(coreOf instanceof Uint8Array) || coreOf.length !== cW * cH) return;
        if (cfg.magic?.enabled && cfg.magic.terrain) {
            const magic = cached.M;
            const base = p['magicBase'] as { elev?: unknown } | undefined;
            if (!(base?.elev instanceof Float32Array) || base.elev.length !== W * H || base.elev === elev ||
                !magic?.shaped || magic.seed !== magicSeed(cfg) || magic.W !== W || magic.H !== H ||
                magic.cW !== cW || magic.cH !== cH || !Array.isArray(magic.sites) ||
                !(magic.regions instanceof Uint8Array) || magic.regions.length !== cW * cH ||
                !(magic.surface?.zone instanceof Uint8Array) || magic.surface.zone.length !== W * H ||
                !(magic.surface.strength instanceof Uint8Array) || magic.surface.strength.length !== W * H) return;
        }
        const grid = (v: unknown, w: number, h: number) => {
            if (!v || typeof v !== 'object') return false;
            const g = v as Record<string, unknown>;
            return g['W'] === w && g['H'] === h && g['N'] === w * h &&
                ['lat', 'cosLat', 'sinLat'].every(k => g[k] instanceof Float32Array && g[k].length === h) &&
                ['sinLon', 'cosLon'].every(k => g[k] instanceof Float32Array && g[k].length === w);
        };
        if (grid(F, W, H) && grid(C, cW, cH)) return p;
        return;
    }
    interface GenerateCheckpointBase {
        M?: {
            W: number; H: number; cW: number; cH: number; seed: number; shaped?: boolean;
            sites: unknown[]; regions: Uint8Array; surface?: { zone: Uint8Array; strength: Uint8Array };
        };
        Cv: {
            hist: { W: number; gdist?: unknown; civLib?: unknown };
            wonders?: unknown;
            naturals?: unknown;
            works?: unknown;
            [key: string]: unknown;
        };
        historyCv?: { hist?: { W: number; gdist?: unknown }; [key: string]: unknown };
        Hc: {
            Pol?: unknown;
            R: { Heap?: unknown; [key: string]: unknown };
            D: { titlesOf?: unknown; stageNamesOf?: unknown; civType?: unknown; [key: string]: unknown };
            [key: string]: unknown;
        };
        Hy: {
            lakeSoft?: unknown;
            lakeView?: unknown;
            dispElev?: unknown;
            lakeRel?: unknown;
            [key: string]: unknown;
        };
        [key: string]: unknown;
    }
    interface GenerateCheckpoint {
        key: string;
        base: GenerateCheckpointBase | null;
        epoch?: number;
        snapshot?: boolean;
    }
    function generateWor(cfg: any, post: PostWor, terrainRaster: GenerationFieldsWor['terrainRaster'], creation: any, current: unknown, creationFull: any, earthReference: any, checkpoint?: GenerateCheckpoint | null) {
        const t0 = Date.now();
        const geoEdits = editorGeoWor(creation, cfg);
        if (geoEdits) cfg = { ...cfg, geoEditRev: geoEdits.geoEditMeta.rev };
        const prevCoastV = GWor.Noise.coastVersionOf ? GWor.Noise.coastVersionOf() : undefined;
        const targetCoastV = earthReference || cfg.terrainInput ? 1 : cfg.terrainV;
        let published = false;
        GWor.Noise.setCoastVersion(targetCoastV); // 海岸规则随世界版本：模拟（河口、港口、城址）与显示共用；作者画定的海岸不加扭曲
        try {
        editorNature = null;
        boundNature = null;
        abortStripJobs(); // 新世界作废所有在途条带
        // Stage codes also serve single-stage editor tools. Weight them for a complete world here.
        const milestones = [[0, 0], [0.865, 0.15], [0.955, 0.26], [0.968, 0.36], [0.971, 0.85], [0.972, 0.88], [0.976, 0.96], [1, 1]];
        const saveStart = .78;
        const progress = (stage: string, f: number) => {
            let i = 1;
            while (i < milestones.length - 1 && f > milestones[i][0])
                i++;
            const [begin, a] = milestones[i - 1], [end, b] = milestones[i];
            const fraction = a + (b - a) * (f - begin) / (end - begin);
            // 读到的快照若未通过地理校验，也会走完整推演和写盘流程。
            const saving = checkpoint && f <= .985;
            post({ type: 'progress', stage, f: saving ? Math.min(saveStart, fraction * .8) : fraction });
        };
        // 专题图单独重摇：各推演阶段可用独立的种子偏移（rolls），上游阶段不变，下游随之重算
        const cfgAt = (k: string) => stageConfig(cfg, k);
        const authored = !earthReference && creation?.buildMode === 'authored';
        const vacant=!authored&&!GWor.HumanRules.species(cfg).length;
        if (authored || vacant) {
            checkpoint = null;
            cfg = { ...cfg, authoredPresent: true };
        }
        const cached = checkpoint?.base;
        const storedPlanet = checkpoint?.snapshot && !terrainRaster && cached && snapshotPlanet(cached, cfg);
        let P = storedPlanet || (earthReference ? GWor.TerrainImport.build(cfgAt('t'), { ...earthReference, surveyed: true }, progress)
            : GWor.Planet.build(cfgAt('t'), progress, terrainRaster));
        const fixedPlates = earthReference && applyEarthPlates(P, earthReference.plate);
        // 魔法历史对应塑形后的 P，不能把未塑形的随机地形拼给它。
        const missingRelief = checkpoint?.snapshot && cfg.magic?.enabled && cfg.magic.terrain && !storedPlanet;
        if (!missingRelief && cached?.Cv?.hist && cached.Hc?.R && cached.Hc.D && cached.Hc.Pol && GWor.GeoSubstrate.validateSnapshotGeo({ ...cached, P, cfg })) {
            if (storedPlanet) rebindPlanetObject(storedPlanet);
            const h = cached.Cv.hist;
            h.gdist = GWor.Society.gridDistance(h.W);
            if (cached.historyCv?.hist) cached.historyCv.hist.gdist = h.gdist;
            cached.Hc.R.Heap = GWor.HistoryRegions.Heap;
            cached.Hc.D.titlesOf = GWor.HistoryDawn.titlesOf;
            cached.Hc.D.stageNamesOf = GWor.HistoryDawn.stageNamesFor(cached.Hc.D.civType, h.civLib);
            for (const field of [cached.Hy.lakeSoft, cached.Hy.lakeView, cached.Hy.dispElev])
                if (field) GWor.Noise.bindTerrain(field, P.terrainImport);
            if (cached.Hy.lakeRel) GWor.Hydro.bindLakeGeometry(cached.Hy.lakeRel);
            const merged = { ...cached, P, cfg: { ...cfg, soloRolls: {} }, fromEarthCache: !checkpoint?.snapshot, fromSnapshot: !!checkpoint?.snapshot };
            // 完整快照已保存奇观、工程和编年。仅在 finish 中按实际重摇次数更新奇观。
            if (!creation && GWor.HistoryApply && (!merged.Cv.wonders || !merged.Cv.naturals || !merged.Cv.works))
                GWor.HistoryApply.buildPoiLayers(merged, merged.Hc, 0);
            merged.cfg = cfg;
            finish(merged);
            published = true;
            return;
        }
        // 地理或历史不完整时，整次重算须从干净的程序地形出发。
        if (storedPlanet) P = GWor.Planet.build(cfgAt('t'), progress, terrainRaster);
        let terrainBase: Pick<GeoInput, 'P' | 'K' | 'Hy' | 'M'> | null = null;
        if (authored) {
            const mask = creationFull?.human?.land, lakes = P.terrainImport?.lakes;
            if (!lakes || mask?.length !== P.elev.length)
                throw Error('按当前编辑生成需要完整的地形和水陆底稿');
            // A saved mountain lake can have a positive bed elevation.
            for (let i = 0; i < lakes.length; i++)
                if (P.elev[i] > 0 && !mask[i])
                    lakes[i] = 1;
        }
        // 地球实测底图和只读导入图保留海岸。空白创作与世界编辑采用同一套塑形。
        const sculptable = !earthReference && (!terrainRaster || cfg.creationTerrain);
        if (sculptable) prepareMagicTerrain(P,cfg);
        if (creation) {
            // 预览只取已完成的地形，不携带上一版的河流、人文或标注。
            const w = Math.min(1024, P.W), h = Math.round(w * P.H / P.W), pixels = new Uint8ClampedArray(w * h * 4);
            for (let y = 0; y < h; y++)
                for (let x = 0; x < w; x++) {
                    const px = Math.floor((x + 0.5) * P.W / w), py = Math.floor((y + 0.5) * P.H / h), i = py * P.W + px;
                    const e = P.elev[i], dx = P.elev[py * P.W + (px + 1) % P.W] - P.elev[py * P.W + (px + P.W - 1) % P.W];
                    const dy = P.elev[Math.min(P.H - 1, py + 1) * P.W + px] - P.elev[Math.max(0, py - 1) * P.W + px];
                    const shade = Math.max(-22, Math.min(22, (-dx - dy) / 90));
                    let c: number[];
                    if (e <= 0) {
                        const t = Math.min(1, -e / 6000);
                        c = [161 - 75 * t, 205 - 80 * t, 223 - 61 * t];
                    }
                    else if (e < 1200) {
                        const t = e / 1200;
                        c = [177 + 35 * t, 205 - 25 * t, 133 - 27 * t];
                    }
                    else if (e < 3500) {
                        const t = (e - 1200) / 2300;
                        c = [212 - 64 * t, 180 - 76 * t, 106 - 45 * t];
                    }
                    else {
                        const t = Math.min(1, (e - 3500) / 2500);
                        c = [148 + 94 * t, 104 + 136 * t, 61 + 172 * t];
                    }
                    const o = (y * w + x) * 4;
                    pixels[o] = c[0] + shade;
                    pixels[o + 1] = c[1] + shade;
                    pixels[o + 2] = c[2] + shade;
                    pixels[o + 3] = 255;
                }
            post({ type: 'terrainPreview', width: w, height: h, pixels }, [pixels.buffer]);
        }
        let { fields: nextWorld, riverNames } = naturalWorld(P,cfg,progress,earthReference,sculptable);
        // 编辑稿只覆盖物理高程，纯人文草稿不影响原生地形。
        if (!earthReference && !authored && creation?.overlayTerrain && creationFull?.currentElevation) {
            progress('地形 · 载入编辑后的地势', 0.9);
            terrainBase = { P, K: nextWorld.K, Hy: nextWorld.Hy, M: nextWorld.M };
            nextWorld = editorNatureFields({ cfg, geoEdits, physicalElev: creationFull.currentElevation, outlineLakes: creationFull.outlineLakes,
                baseWorld: terrainBase }, progress);
            P = nextWorld.P;
        }
        let { Cl, Hy } = nextWorld, provincePlan: any;
        // 工程选址与导航必须使用和地图完全相同的河段编号、顶点序列。
        Hy.riversView = earthReference ? Hy.rivers : riversForView(P, Hy);
        progress('地理 · 岩层、海洋、水文节律与自然风险', .868);
        if (geoEdits) nextWorld.geoEdits = geoEdits;
        nextWorld.Geo ??= GWor.GeoSubstrate.buildWorldGeo(nextWorld, cfg);
        if (terrainBase)
            nextWorld.terrainBase = terrainBase;
        if (authored || vacant) {
            progress(vacant?'地图 · 记录无人地表':'地图 · 载入当前编辑', 0.976);
            const geography = GWor.Society.run(P, Cl, Hy, cfgAt('s'), progress, { M: nextWorld.M, K: nextWorld.K, Geo: nextWorld.Geo, geographyOnly: true, authored: true });
            if (authored && P.magicBase) {
                const { land, layers } = creationFull.human;
                for (let i = 0; i < land.length; i++) {
                    land[i] = +(P.elev[i] > 0 && !Hy.lake[i]);
                    if (!land[i]) for (const key of GWor.Creation.LABELS) layers[key][i] = -1;
                }
                // 魔法地貌可能下沉成海/成湖，自动将淹没城市迁至最近岸线或无陆地时清理，避免 authored 崩溃。
                if (Array.isArray(creationFull.cities) && creationFull.cities.length) {
                    const hasAnyLand = land.some(Boolean);
                    const nearest = hasAnyLand ? GWor.Creation.nearestCellFinder(P.W, P.H, land) : null;
                    const removedCities = new Set<number>();
                    for (const city of creationFull.cities) {
                        const fx = ((Math.floor(city.x * 2) % P.W) + P.W) % P.W;
                        const fy = Math.max(0, Math.min(P.H - 1, Math.floor(city.y * 2)));
                        if (land[fy * P.W + fx]) continue;
                        if (nearest) {
                            const best = nearest(city.x * 2 - 0.5, city.y * 2 - 0.5);
                            if (best >= 0) {
                                city.x = (best % P.W + 0.5) / 2;
                                city.y = (Math.floor(best / P.W) + 0.5) / 2;
                                continue;
                            }
                        }
                        removedCities.add(city.id);
                    }
                    if (removedCities.size) {
                        creationFull.cities = creationFull.cities.filter((c: { id: number }) => !removedCities.has(c.id));
                        for (const p of creationFull.provinces || []) {
                            if (removedCities.has(p.seat)) p.seat = null;
                            if (removedCities.has(p.autoSeat)) p.autoSeat = null;
                        }
                        for (const key of ['roads', 'waterways']) {
                            for (const r of creationFull[key] || []) {
                                if (removedCities.has(r.a)) r.a = null;
                                if (removedCities.has(r.b)) r.b = null;
                            }
                        }
                    }
                }
            }
            nextWorld = GWor.CreationCurrent.fromDraft(nextWorld, vacant?emptySurface(P,Hy,cfg):creationFull, geography);
            if (vacant && earthReference)Object.assign(nextWorld.Cv,{plates:fixedPlates,labels:labelEarthTerrain(P,earthReference.geo),riverNames});
            refreshAuthored(nextWorld);
        }
        else {
            const { Cv, Hc, generatedProvinces } = simulateHumanHistory(P, Cl, Hy, cfg, progress, creation, nextWorld.M, nextWorld);
            if (!creation || (!Object.keys(creation.layers || {}).length && !creation.cities && !creation.cityAnchors && !creation.roads && !creation.waterways)) {
                generatedSocieties.set(P, { Cl, Hy, rev: nextWorld.Geo.rev, key: humanConfigKey(cfg), Cv });
            }
            if (earthReference) {
                Cv.plates = fixedPlates;
                Cv.labels = labelEarthTerrain(P, earthReference.geo);
                Cv.riverNames = riverNames;
            }
            populationDensityScale(Cv);
            nextWorld = { ...nextWorld, Cv, Hc };
            provincePlan = generatedProvinces;
        }
        Cl.Ts = null;
        Cl.Ps = null; // 释放全分辨率四季场
        nextWorld.generationMs = Date.now() - t0;
        if (!authored && !vacant && creation && creationFull)
            nextWorld = GWor.CreationFinalize.apply(nextWorld, creation, creationFull, !!creation.recomputeAutoHuman, provincePlan);
        if (checkpoint) {
            const myEpoch = checkpoint.epoch;
            const stage = checkpoint.snapshot ? '世界 · 保存本机快照' : '地球 · 保存本机推演结果';
            progress(stage, 0.985);
            const onProgress = (done: number, total: number) => {
                if (myEpoch !== undefined && myEpoch !== genEpoch) return;
                post({ type: 'progress', stage: done === total ? '正在确认本机存档' : stage + '（' + done + ' / ' + total + '）',
                    f: saveStart + (.98 - saveStart) * done / total });
            };
            // 异步写快照期间先恢复旧世界的 coastVersion，避免覆盖旧世界正在响应的 render/probe/覆盖层；真正切入 finish 前再切换。
            if (prevCoastV !== undefined)
                GWor.Noise.setCoastVersion(prevCoastV);
            published = true;
            // 单独导入的高度图按原始像素重建 P。创作底稿仍需保存地理编辑等附加字段。
            const saving = checkpoint.snapshot
                ? GWor.WorldSnapshot.save(checkpoint.key, nextWorld, onProgress, { creating: true, includeTerrain: !terrainRaster || !!creation })
                : GWor.EarthCache.save(checkpoint.key, nextWorld, onProgress);
            return saving.then(() => undefined, (error: unknown) => {
                nextWorld.cacheWarning = error instanceof Error ? error.message : String(error);
            }).then(() => {
                if (myEpoch !== undefined && myEpoch !== genEpoch)
                    return;
                GWor.Noise.setCoastVersion(targetCoastV);
                try {
                    finish(nextWorld);
                } catch (err: unknown) {
                    if (prevCoastV !== undefined)
                        GWor.Noise.setCoastVersion(prevCoastV);
                    throw err;
                }
            });
        }
        finish(nextWorld);
        published = true;
        function finish(nextWorld: any) {
            if (current)
                nextWorld = prepareCurrentWorld(nextWorld, current, progress);
            else if (!authored && !vacant && creation && creationFull)
                refreshCurrentTopics(nextWorld);
            applySoloRolls(nextWorld, progress);
            if (nextWorld.fromSnapshot || nextWorld.fromEarthCache)
                post({ type: 'progress', stage: '地图 · 准备地形与水系', f: .46 });
            else progress('地图 · 准备图层与渲染', 0.99);
            publishWorld(nextWorld, post, 'ready');
        }
        } finally {
            if (!published && prevCoastV !== undefined)
                GWor.Noise.setCoastVersion(prevCoastV);
        }
    }
    // ---------- 仅重摇本图：只换这一张图自己的随机，其余专题图、国家、城市与标注原样保留；可回到上一版 ----------
    // 只开放给能单独成立的图：板块、气候类各图、人口/种族/文明/语言/宗教分布、省份划分。
    // 地形与水系是整颗星球的底座；国家疆域、实际治理、行政制度、法理疆域与遗迹是同一部列国历史的结果——它们只能连同相关图一起重摇。
    const SOLO_ORDER = ['plates', 'geology', 'hazard', 'koppen', 'biome', 'veg', 'soil', 'agri', 'habit', 'sprecip', 'stemp', 'smonsoon', 'scurrent', 'pop', 'species', 'culture', 'language', 'religion', 'province', 'poi'];
    function soloSeedFor(seed: number, topic: string, count: number) {
        let h = ((seed | 0) ^ Math.imul(count | 0, 0x9e3779b1) ^ 0x517cc1b7) | 0;
        for (let i = 0; i < topic.length; i++)
            h = Math.imul(h ^ topic.charCodeAt(i), 0x27d4eb2d) | 0;
        return (h ^ (h >>> 15)) | 0;
    }
    function soloFields(w: any, topic: string) {
        const { K, Cl, Cv } = w;
        switch (topic) {

            case 'koppen': return [[Cl, ['koppen']]];
            case 'biome': return [[Cl, ['biome']]];
            case 'veg': return [[Cl, ['veg']]];
            case 'soil': return [[w, ['soloSoil']]];
            case 'agri': return [[Cv, ['agri']]];
            case 'habit': return [[Cv, ['hab']]];
            case 'sprecip': return [[K, ['Ps']]];
            case 'stemp': return [[K, ['T0']]];
            case 'smonsoon': return [[K, ['monsoon', 'U', 'V']]];
            case 'scurrent': return [[K, ['anomaly', 'coastalAnomaly', 'curU', 'curV']]];
            case 'pop': return [[Cv, ['popDensity', 'populationDensitySmoothed']], [Cv.stats, ['populationDensityMean', 'populationDensityUniform', 'populationDensityBreaks', 'populationDensityHigh']]];
            case 'species': return [[Cv, ['species', 'speciesF']]];
            case 'culture':
            case 'language':
            case 'religion': return [[w, [topic + 'Theme']]];
            case 'province': return [[Cv, ['province', 'provinceF', 'provinces', 'cities', 'gov', 'govDays', 'recalculatedProvinces']], [Cv.stats, ['provinces']]];
            case 'poi':
            case 'heritage': return [[Cv, ['wonders', 'wonderLists', 'wonderEvents', 'works', 'heritage']]];
        }
        throw Error('「' + topic + '」不能单独重摇');
    }
    // 第一次单独重摇某张图时记下原图（推演出的初始版），之后每一版都从原图出发，回到初始版就是放回原图
    function saveSoloBackup(w: any, topic: string) {
        const backup = w._soloBackup || (w._soloBackup = {});
        if (!backup[topic])
            backup[topic] = soloFields(w, topic).map(([o, keys]: any) => keys.map((k: any) => o[k]));
    }
    function restoreSoloBackup(w: any, topic: string) {
        const b = w._soloBackup && w._soloBackup[topic];
        if (b)
            soloFields(w, topic).forEach(([o, keys]: any, i: number) => keys.forEach((k: any, j: number) => { o[k] = b[i][j]; }));
    }
    function applySoloTopic(w: any, topic: string, count: number, progress: (stage: string, f: number) => void) {
        if (w.cfg.earthReference && topic === 'plates') throw Error('地球板块来自固定的实测底图');
        if (topic === 'plates' || topic === 'geology' || topic === 'hazard') {
            const { cfg, P } = w;
            const rolls = { ...cfg.soloRolls, [topic]: count };
            if (!rolls.plates && !rolls.geology && !rolls.hazard) {
                delete w._soloGeoOverlay;
                return;
            }
            let plateNames, visualP = P;
            if (rolls.plates) {
                const count = rolls.plates;
                const sSeed = soloSeedFor(cfg.seed, 'plates', count);
                const rnd = GWor.Noise.mulberry32(sSeed);
                const tec = GWor.Planet.hypotheticalTectonics({ ...cfg, seed: sSeed }, P.elev,
                    (stage: string | number, f: number) => progress?.('板块 · 重摇本图', typeof stage === 'number' ? stage : f));
                visualP = { ...P, ...tec, cores: [] };
                const libs = GWor.NameGen ? GWor.NameGen.libraries(cfg) : (GWor.CULTURE_LIBRARIES || []);
                const used = new Set();
                const drawName = GWor.NameGen?.drawer ? GWor.NameGen.drawer(used, rnd) : null;
                plateNames = tec.plates.map((p: { id: number; lon: number; lat: number; ve: number; vn: number; speed: number; continental: boolean; area: number }) => {
                    const x = (p.lon + 180) / 360 * P.W, y = (90 - p.lat) / 180 * P.H;
                    const lib = libs.length ? libs[Math.abs((p.id + count * 7) % libs.length)] : null;
                    const base = drawName && lib ? drawName(lib, 'regions') : `第${p.id + 1}`;
                    const desc = !p.continental ? (p.area > 0.06 * 4 * Math.PI ? '大洋' : '海') : '陆';
                    return { name: String(base).replace(/(地区|平原|高原)$/, '') + desc + '板块', x, y, ve: p.ve, vn: p.vn, speed: p.speed, continental: p.continental, area: p.area };
                });
            }
            // 覆盖只在完整构造成功后替换，不让重摇或取消改写模拟真源。
            const seed = rolls.geology ? soloSeedFor(cfg.seed, 'geology', rolls.geology) : cfg.seed;
            const hazardSeed = rolls.hazard ? soloSeedFor(cfg.seed, 'hazard', rolls.hazard) : cfg.seed;
            const overlay = GWor.GeoSubstrate.overlay({ ...w, P: visualP }, seed, hazardSeed, !!(rolls.geology || rolls.plates), !!rolls.plates);
            w._soloGeoOverlay = { ...overlay, P: visualP, plateNames };
            return;
        }
        saveSoloBackup(w, topic);
        restoreSoloBackup(w, topic);
        // 回到初始版本同样换了一批事件。下次打开时与当前地图一起重新整理编年。
        if (topic === 'poi' || topic === 'heritage') {
            w.history = null;
            if (w.historySource) w.historySource.history = null;
        }
        if (!(count > 0))
            return;
        const { P, K, Cl, Hy, Cv, cfg } = w;
        const sSeed = soloSeedFor(cfg.seed, topic, count);
        const rnd = GWor.Noise.mulberry32(sSeed);
        const landMask = () => Uint8Array.from(P.elev, (z: number, i: number) => +(z > 0 && !Hy.lake[i]));
        const report = (s: string, f: number) => progress && progress(s, f);
        const phase = (title: string) => (stage: string | number, fraction: number) => report(title, typeof stage === 'number' ? stage : fraction);
        if (['koppen', 'biome', 'veg', 'soil', 'agri', 'habit', 'sprecip', 'stemp', 'smonsoon', 'scurrent'].includes(topic)) {
            const r = GWor.Noise.mulberry32(sSeed ^ 0x7f4a7c15);
            const cCfg = { ...cfg, seed: sSeed, tempBias: cfg.tempBias + (r() * 2 - 1) * 1.6, moisture: cfg.moisture * (0.86 + 0.28 * r()) }; // 与「气候」整组重摇同样的幅度
            const K2 = GWor.Climate.simulate(P, cCfg, phase('气候 · 重摇本图'));
            if (w.M?.shaped) GWor.MagicRelief.climate(w.M,K2);
            const Cl2 = GWor.Climate.derive(P, K2, cCfg, phase('气候 · 重摇本图'));
            if (w.M?.shaped) GWor.MagicRelief.vegetation(w.M,Cl2);
            if (topic === 'koppen')
                Cl.koppen = Cl2.koppen;
            else if (topic === 'biome')
                Cl.biome = Cl2.biome;
            else if (topic === 'veg')
                Cl.veg = Cl2.veg;
            else if (topic === 'soil')
                w.soloSoil = GWor.Soil.of({ P, Cl: Cl2, Hy, cfg: cCfg, Geo: w.Geo });
            else if (topic === 'agri') {
                const g2 = GWor.Society.run(P, Cl2, Hy, cCfg, phase('农业 · 重摇本图'), { M: w.M, K: K2, Geo: w.Geo, geographyOnly: true });
                Cv.agri = g2.agri;
            }
            else if (topic === 'habit') {
                const g2 = GWor.Society.run(P, Cl2, Hy, cCfg, phase('宜居度 · 重摇本图'), { M: w.M, K: K2, Geo: w.Geo, geographyOnly: true });
                Cv.hab = g2.hab;
            }
            else if (topic === 'sprecip')
                K.Ps = K2.Ps;
            else if (topic === 'stemp')
                K.T0 = K2.T0;
            else if (topic === 'smonsoon') {
                K.monsoon = K2.monsoon;
                K.U = K2.U;
                K.V = K2.V;
            }
            else if (topic === 'scurrent') {
                K.anomaly = K2.anomaly;
                K.coastalAnomaly = K2.coastalAnomaly;
                K.curU = K2.curU;
                K.curV = K2.curV;
            }
            return;
        }
        if (topic === 'culture' || topic === 'language' || topic === 'religion') {
            const res = GWor.Society.run(P, Cl, Hy, { ...cfg, seed: sSeed }, phase('人文 · 重摇本图'), { M: w.M, K, Geo: w.Geo, theme: topic });
            const proj = GWor.Borders.projectLayers(res, landMask(), P.W, [topic]);
            // 单图假设只供地图消费。城市、国家及历史记录继续引用本世界的字典。
            const theme = w[topic + 'Theme'] = { [topic]: res[topic], [topic + 'F']: proj[topic], [topic + 's']: res[topic + 's'] };
            if (topic === 'culture') theme['civInf'] = null;
            if (topic === 'language') theme['langInf'] = null;
            return;
        }
        if (topic === 'species') {
            delete Cv.speciesF;
            const libs = Cv.speciesLibraries || [];
            const W = Cv.W, H = Cv.H, N = W * H;
            const out = new Int16Array(N).fill(-1);
            if (libs.length <= 1) {
                for (let i = 0; i < N; i++)
                    if (Cv.species[i] >= 0)
                        out[i] = 0;
                Cv.species = out;
                return;
            }
            const n2 = GWor.Noise.simplex2(sSeed ^ 0x41c64e6d);
            const seeds: { s: number; x: number; y: number; w: number }[] = [];
            const validCells: number[] = [];
            for (let i = 0; i < N; i++)
                if (Cv.species[i] >= 0)
                    validCells.push(i);
            const perSp = Math.max(2, Math.min(6, Math.round(14 / libs.length)));
            for (let s = 0; s < libs.length; s++) {
                for (let k = 0; k < perSp && validCells.length; k++) {
                    const pick = validCells[Math.floor(rnd() * validCells.length)];
                    const y = (pick / W) | 0, x = pick - y * W;
                    seeds.push({ s, x, y, w: 0.7 + 0.6 * rnd() });
                }
            }
            const Tann = Cl.Tann, FW = P.W;
            for (let i = 0; i < N; i++) {
                if (Cv.species[i] < 0)
                    continue;
                const y = (i / W) | 0, x = i - y * W;
                const t = Tann[(y * 2) * FW + (x * 2)];
                let bestS = 0, bestScore = -Infinity;
                for (const sd of seeds) {
                    let dx = Math.abs(x - sd.x);
                    dx = Math.min(dx, W - dx);
                    const d = Math.hypot(dx * Math.max(0.2, Math.cos((90 - (y + 0.5) / H * 180) * Math.PI / 180)), y - sd.y);
                    const fit = GWor.HumanAnchors ? GWor.HumanAnchors.temperatureFit(libs[sd.s], t) : 1;
                    const sc = fit * sd.w / (1 + d / (W * 0.08)) + 0.08 * n2(x * 0.05 + sd.s * 7, y * 0.05);
                    if (sc > bestScore) {
                        bestScore = sc;
                        bestS = sd.s;
                    }
                }
                out[i] = bestS;
            }
            Cv.species = out;
            return;
        }
        if (topic === 'pop') {
            const base = Cv.popDensity; // 已先放回原图：每一版都从推演出的原始人口分布出发
            const W = Cv.W, H = Cv.H, N = base.length;
            const nA = GWor.Noise.simplex2(sSeed), nB = GWor.Noise.simplex2(sSeed ^ 0x2c9277);
            const next = new Float32Array(N);
            let sumOld = 0, sumNew = 0;
            for (let y = 0; y < H; y++) {
                const latA = Math.sin(Math.PI * (y + 0.5) / H);
                for (let x = 0; x < W; x++) {
                    const i = y * W + x, v = base[i];
                    if (!(v > 0))
                        continue;
                    const ang = (x / W) * Math.PI * 2;
                    const m = Math.exp(1.05 * nA(Math.cos(ang) * 2.4, Math.sin(ang) * 2.4 + (y / H) * 4.2) + 0.55 * nB(x * 0.06, y * 0.06));
                    next[i] = v * m;
                    sumOld += v * latA;
                    sumNew += next[i] * latA;
                }
            }
            const scale = sumNew > 0 ? sumOld / sumNew : 1; // 只改变人口在各地的疏密，总人口与各国人口统计不变
            for (let i = 0; i < N; i++)
                if (next[i] > 0)
                    next[i] *= scale;
            Cv.popDensity = next;
            populationDensityScale(Cv);
            return;
        }
        if (topic === 'province') {
            // 1.6.5.2：只重划省份也按各国的政体来（封建一城一堡一封、行政统筹犬牙交错……）
            if ((cfg.histV | 0) >= 3 && GWor.RegimeProvinces && Cv.hist && !(Cv.creation && Cv.creation.provinceCells)) {
                const h = Cv.hist, state = Cv.country;
                const rp = GWor.RegimeProvinces.partition({ h, state, countryF: Cv.countryF, countries: Cv.countries, pop: GWor.RegimeProvinces.cellPopulation({ ...Cv, popDensity: w._soloBackup.pop?.[0][0] || Cv.popDensity }, h), cities: Cv.cities,
                    capital: Cv.countries.map((c: { capital?: unknown }) => Number.isInteger(c.capital) ? Number(c.capital) : -1), seed: sSeed, classOf: GWor.AdminSys && GWor.AdminSys.classOfCountry });
                if (rp) {
                    Cv.province = rp.province;
                    Cv.provinces = rp.provinces;
                    Cv.stats.provinces = rp.provinces.length;
                    const budget = (w.Hc && w.Hc.Pol && w.Hc.Pol.end && w.Hc.Pol.end.adminBudget) || 80;
                    Cv.govDays = Float32Array.from(rp.days);
                    Cv.gov = Uint8Array.from(rp.days, (d: number) => GWor.HistoryAdministration.control(d, budget));
                    Cv.provinceF = GWor.Borders.provinceBoundaries(P, Hy, Cv.countryF, rp.province, rp.provinces,
                        Cv.cities, sSeed, new Int16Array(Cv.countryF.length));
                    Cv.cities = Cv.cities.map((c: Record<string, unknown>) => {
                        const cx = ((Math.floor(Number(c['x'])) % P.W) + P.W) % P.W;
                        const cy = Math.max(0, Math.min(P.H - 1, Math.floor(Number(c['y']))));
                        const city: Record<string, unknown> = { ...c, prov: Cv.provinceF[cy * P.W + cx] };
                        delete city['seat'];
                        return city;
                    });
                    GWor.HistoryApply.bindProvinceSeats(Cv,P,rp.provinces,true);
                    const anchors = GWor.Borders.anchors(Cv.provinceF, P.W, rp.provinces.length);
                    rp.provinces.forEach((p: Record<string, unknown>, i: number) => {
                        const a = anchors[i];
                        if (a) Object.assign(p, { lx: a.x, ly: a.y, lsize: a.size });
                    });
                    Cv.recalculatedProvinces = new Set(rp.provinces.map((_: unknown, i: number) => i));
                }
            }
            else {
                const mask = landMask();
                const draft = {
                    land: mask,
                    country: Cv.countryF,
                    countries: Cv.countries.map((c: { name: string }, i: number) => ({ name: c.name, creation: i })),
                    cities: (Cv.cities || []).filter((c: { tier?: string }) => c.tier !== 'site').map((c: { x: number; y: number; capital?: number }) => ({ x: c.x / 2, y: c.y / 2, capital: c.capital !== undefined })),
                    cultures: (Cv.cultures || []).map((c: { library?: unknown; libraryId?: unknown; species?: unknown; subsistence?: unknown }, i: number) => ({ id: i, library: c.library, libraryId: c.libraryId, species: c.species, subsistence: c.subsistence })),
                    languages: (Cv.languages || []).map((l: { culture?: unknown }, i: number) => ({ id: i, culture: l.culture })),
                    culture: Cv.culture,
                    language: Cv.language,
                    roads: [],
                    usedNames: []
                };
                const plan = GWor.Society.run(P, Cl, Hy, { ...cfg, seed: sSeed }, phase('省份 · 仅重划本图'), { provinceDraft: draft, K, Geo: w.Geo });
                Cv.province = plan.province;
                Cv.provinceF = plan.human.layers.province;
                Cv.provinces = plan.provinces;
                Cv.stats.provinces = plan.provinces.length;
                Cv.cities = (Cv.cities || []).map((c: Record<string, unknown>) => {
                    const cx = ((Math.floor(Number(c['x'])) % P.W) + P.W) % P.W;
                    const cy = Math.max(0, Math.min(P.H - 1, Math.floor(Number(c['y']))));
                    const city: Record<string, unknown> = { ...c, prov: Cv.provinceF[cy * P.W + cx] };
                    delete city['seat'];
                    return city;
                });
                const seatScores: ArrayLike<number> | undefined = plan.seatScores;
                plan.provinces.forEach((pv: { country: number; cell?: number; seat?: number }, i: number) => {
                    if (Number.isInteger(pv.seat) && (pv.seat as number) >= 0)
                        return;
                    let bestIdx = -1, bestRank = -Infinity;
                    for (let ci = 0; ci < Cv.cities.length; ci++) {
                        const c = Cv.cities[ci] as Record<string, unknown>;
                        if (!c || c['tier'] === 'site' || c['country'] !== pv.country || c['prov'] !== i)
                            continue;
                        const cx = ((Math.floor(Number(c['x'])) % P.W) + P.W) % P.W;
                        const cy = Math.max(0, Math.min(P.H - 1, Math.floor(Number(c['y']))));
                        if (Cv.countryF[cy * P.W + cx] !== pv.country)
                            continue;
                        const coarseCell = (cy >> 1) * Cv.W + (cx >> 1);
                        const rank = (c['capital'] === pv.country ? 1e15 : 0)
                            + (coarseCell === pv.cell ? 1e12 : 0)
                            + (Number(seatScores?.[coarseCell]) || 0) * 1e6
                            + (Number(c['pop']) || 0);
                        if (rank > bestRank) {
                            bestRank = rank;
                            bestIdx = ci;
                        }
                    }
                    pv.seat = bestIdx;
                });
                if (GWor.HistoryApply?.bindProvinceSeats)
                    GWor.HistoryApply.bindProvinceSeats(Cv, P, plan.provinces, true);
                if (GWor.Borders?.anchors) {
                    const anchors = GWor.Borders.anchors(Cv.provinceF, P.W, plan.provinces.length);
                    plan.provinces.forEach((p: Record<string, unknown>, i: number) => {
                        const a = anchors[i];
                        if (a) Object.assign(p, { lx: a.x, ly: a.y, lsize: a.size });
                    });
                }
                Cv.recalculatedProvinces = new Set(plan.provinces.map((_: unknown, i: number) => i));
            }
            return;
        }
        if (topic === 'poi' || topic === 'heritage') {
            report('兴趣点 · 仅重摇世界奇观', 0.6);
            // 复制 heritage 与 works 避免污染原备份，仅按新种子重摇奇观
            Cv.heritage = (Cv.heritage || []).map((x: Record<string, unknown>) => Object.assign({}, x));
            Cv.works = (Cv.works || []).slice();
            if (GWor.HistoryApply && w.Hc) GWor.HistoryApply.rebuildWondersOnly(w, w.Hc, count);
            return;
        }
        throw Error('「' + topic + '」不能单独重摇');
    }
    function applySoloRolls(w: { cfg?: { soloRolls?: Record<string, number> }; Cv?: object }, progress: (stage: string, f: number) => void) {
        const sr = w.cfg && w.cfg.soloRolls;
        if (!sr || !w.Cv)
            return;
        for (const topic of SOLO_ORDER) {
            if (topic === 'geology' && sr['plates'] || topic === 'hazard' && (sr['plates'] || sr['geology'])) continue;
            const count = sr[topic];
            if (count > 0)
                applySoloTopic(w, topic, count, progress);
        }
    }
    function climateLegend(P: any, Cl: any, Hy: any) {
      const koppenShare = Array(GWor.Climate.KOPPEN.length).fill(0);
      const biomeShare = Array(GWor.Climate.BIOMES.length).fill(0);
      let area = 0;
      for (let y = 0, i = 0; y < P.H; y++) {
        const weight = Math.sin(Math.PI * (y + 0.5) / P.H);
        for (let x = 0; x < P.W; x++, i++) {
          if (Cl.koppen[i] === 255 || Cl.biome[i] === 255 || Hy.lake[i]) continue;
          koppenShare[Cl.koppen[i]] += weight;
          biomeShare[Cl.biome[i]] += weight;
          area += weight;
        }
      }
      if (area) {
        for (let i = 0; i < koppenShare.length; i++) koppenShare[i] /= area;
        for (let i = 0; i < biomeShare.length; i++) biomeShare[i] /= area;
      }
      return { koppenShare, biomeShare, basins: Hy.basinOutlets };
    }
    function mapSociety(w: any) {
        if (!w.cultureTheme && !w.languageTheme && !w.religionTheme) return w.Cv;
        const cv = { ...w.Cv, ...w.cultureTheme, ...w.languageTheme, ...w.religionTheme };
        cv.stats = { ...cv.stats, cultures: cv.cultures.length, languages: cv.languages.length, religions: cv.religions.length };
        return cv;
    }
    // 专题定位取该类别最长连续行段的内部格，细小手绘区域也能搜到。经度两侧都以实际着色的像素为准。
    function topicAnchors(Cv: any) {
        const anchors: Record<string, { x: number; y: number }[]> = {};
        for (const key of ['species', 'culture', 'language', 'religion', 'province']) {
            const fine = Cv[key + 'F'], raster = fine || Cv[key], width = fine ? 2 * Cv.W : Cv.W;
            const scale = fine ? 1 : 2, points: any = anchors[key] = [], lengths: any[] = [];
            for (let row = 0; row < raster.length; row += width) {
                for (let x = 0; x < width;) {
                    const start = x, id = raster[row + x++];
                    while (x < width && raster[row + x] === id) x++;
                    if (id < 0 || x - start <= (lengths[id] || 0)) continue;
                    lengths[id] = x - start;
                    points[id] = { x: (Math.floor((start + x) / 2) + .5) * scale, y: (row / width + .5) * scale };
                }
            }
        }
        return anchors;
    }
    function publishWorld(nextWorld: any, post: any, type: string, id?: any, renderer?: any, reuseGeography: boolean = false) {
        const { K, Cl, Hy, cfg } = nextWorld, Cv = mapSociety(nextWorld);
        const overlay = nextWorld._soloGeoOverlay, P = overlay?.P || nextWorld.P;
        const nextRenderer = renderer || GWor.Render.create({ ...nextWorld, Cv });
        // 35 层等高线（档界按平方递增，低地加密；每 6 层一条计曲线，与原 23 层的计曲线同位）+ 海深线的档位
        const landLevels = GWor.Render.contourLevels(P.maxE || 6000);
        const pal: Record<string, number[]> = {};
        for (const k in nextRenderer.pal)
            pal[k] = Array.from(nextRenderer.pal[k]);
        // 板块边界：格边连成折线并平滑（buildPaths 无守卫，随 ready 一起发）
        const plateLines = reuseGeography ? null : P.bSegs.map((a: Float32Array) => {
            const key = (x: number, y: number) => Math.round((x % P.W) * 4) * 100000 + Math.round(y * 4);
            const adj: Map<any, any> = new Map(), segs: any[] = [];
            for (let k = 0; k < a.length; k += 4) {
                const s = segs.length;
                segs.push([a[k], a[k + 1], a[k + 2], a[k + 3]]);
                for (const kk of [key(a[k], a[k + 1]), key(a[k + 2], a[k + 3])]) {
                    if (!adj.has(kk))
                        adj.set(kk, []);
                    adj.get(kk).push(s);
                }
            }
            const used = new Uint8Array(segs.length), out: Float32Array[] = [];
            for (let s0 = 0; s0 < segs.length; s0++) {
                if (used[s0])
                    continue;
                used[s0] = 1;
                const walk = (x: number, y: number) => { const pts: any[] = []; for (;;) {
                    const l = adj.get(key(x, y));
                    let nx = -1;
                    for (const s of l)
                        if (!used[s]) {
                            nx = s;
                            break;
                        }
                    if (nx < 0)
                        break;
                    used[nx] = 1;
                    const g = segs[nx];
                    if (key(g[0], g[1]) === key(x, y)) {
                        x = g[2];
                        y = g[3];
                    }
                    else {
                        x = g[0];
                        y = g[1];
                    }
                    pts.push([x, y]);
                } return pts; };
                const g = segs[s0];
                let pts: any = walk(g[0], g[1]).reverse().concat([[g[0], g[1]], [g[2], g[3]]], walk(g[2], g[3]));
                for (let i = 1; i < pts.length; i++) {
                    const dx = pts[i][0] - pts[i - 1][0];
                    if (Math.abs(dx) > P.W / 2)
                        pts[i][0] -= Math.round(dx / P.W) * P.W;
                }
                if (pts.length > 6)
                    pts = pts.filter((_p: any, k: number) => k % 3 === 0 || k === pts.length - 1);
                for (let it = 0; it < 3; it++) {
                    const np = [pts[0]];
                    for (let k = 0; k < pts.length - 1; k++) {
                        const p = pts[k], q = pts[k + 1];
                        np.push([p[0] * 0.75 + q[0] * 0.25, p[1] * 0.75 + q[1] * 0.25], [p[0] * 0.25 + q[0] * 0.75, p[1] * 0.25 + q[1] * 0.75]);
                    }
                    np.push(pts[pts.length - 1]);
                    pts = np;
                }
                out.push(Float32Array.from(pts.flat()));
            }
            return out;
        });
        const info = {
            fromEarthCache: !!nextWorld.fromEarthCache, fromSnapshot: !!nextWorld.fromSnapshot, fromWorldPack: !!nextWorld.fromWorldPack, cacheWarning: nextWorld.cacheWarning,
            ms: nextWorld.generationMs, maxE: P.maxE, minE: P.minE, polar: P.polar, newWorld: P.newWorld,
            hE: K.hE, fE: K.fE, plates: P.plates.length,
            terrain: cfg.terrainInput && P.terrainImport ? { sourceHash: P.terrainImport.sourceHash, intervention: P.terrainImport.intervention, elevationSource: P.terrainImport.elevationSource } : null,
            hasHistory: !!nextWorld.Hc, terrainEdited: !!(nextWorld.historySource || nextWorld.terrainBase),
            ancientSelection:P.ancientSelection, ancientTarget:P.ancientTarget, geologyStatus: P.terrainImport?.geology || 'generated', lakeLandShare: Hy.lakeLandShare
        };
        const restoring = type === 'ready' && (info.fromSnapshot || info.fromEarthCache || info.fromWorldPack);
        if (restoring) post({ type: 'progress', stage: '地图 · 定位城镇与港口', f: info.fromWorldPack ? .94 : .56 });
        const display = reuseGeography ? GWor.CityInput.projectSites(nextWorld, world, atlas)
            : GWor.CityInput.projectSites(nextWorld);
        if (restoring) post({ type: 'progress', stage: '地图 · 整理道路与航线', f: info.fromWorldPack ? .96 : .70 });
        const view = display.Cv;
        nextRenderer.setLakePorts(view.cities);
        const laneViews = riverLaneViews(Hy, view.roads.river);
        const showLane = (line: Parameters<typeof laneViews.get>[0]) => laneViews.get(line) || line;
        const roads = laneViews.size ? { ...view.roads, river: view.roads.river.map(showLane), riverTrunk: view.roads.riverTrunk.map(showLane) } : view.roads;
        // 海运航线的季风与洋流属性：只覆盖当前地图实际保留下来的航段，并生成沿线航向标记
        const seaFlow = (() => {
            const active: Map<any, any> = new Map((Cv.roads.sea || []).map((line: any, i: number)=>[line,roads.sea[i]]));
            const monsoon: any[] = [], gyre: any[] = [], arrows: number[] = [];
            const seen = new Set<object>();
            for (const ln of Cv.hist?.seaLanes || []) {
                const flow = ln.flow || 'coastal';
                const imp = ln.imp === 'trunk' ? 0 : 1;
                for (const source of ln.lines || []) {
                    const line = active.get(source);
                    if (!line || seen.has(line))
                        continue;
                    seen.add(line);
                    if (flow === 'monsoon')
                        monsoon.push(line);
                    else if (flow === 'gyre' || flow === 'current')
                        gyre.push(line);
                    if (!ln.oneWay && flow !== 'monsoon')
                        continue;
                    // 沿线按弧长均匀布置航向箭头（避开首尾港口附近）
                    let total = 0;
                    const cum = [0];
                    for (let i = 2; i < line.length; i += 2) {
                        total += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]);
                        cum.push(total);
                    }
                    const resScale = Math.max(0.5, P.W / 2176);
                    if (total < 24 * resScale)
                        continue;
                    const spacing = (imp === 0 ? 88 : 112) * resScale;
                    const count = Math.max(1, Math.min(8, Math.floor(total / spacing)));
                    const kind = ln.oneWay ? 1 : 2;
                    let seg = 0;
                    for (let k = 1; k <= count; k++) {
                        const target = total * k / (count + 1);
                        while (seg < cum.length - 2 && cum[seg + 1] < target)
                            seg++;
                        const span = Math.max(1e-6, cum[seg + 1] - cum[seg]);
                        const t = (target - cum[seg]) / span;
                        const x0 = line[seg * 2], y0 = line[seg * 2 + 1], x1 = line[seg * 2 + 2], y1 = line[seg * 2 + 3];
                        const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
                        const ang = Math.atan2(y1 - y0, x1 - x0);
                        arrows.push(x, y, ang, kind, imp);
                    }
                }
            }
            return { monsoon, gyre, arrows: Float32Array.from(arrows) };
        })();
        const roadLayers = nextWorld.authoredGeography || Cv.creation?.layers.includes('roads') ? [] : GWor.roadDisplay(display);
        if (restoring) post({ type: 'progress', stage: '地图 · 绘制专题底图', f: info.fromWorldPack ? .98 : .89 });
        const myWorldGen = ++worldGen;
        // 地图先就绪：栅格瓦片不依赖覆盖层，越早发 ready 越早开始渲染
        post({
            type, id, worldGen: myWorldGen, W: P.W, H: P.H, info, modVisuals: cfg.modVisuals, stats: Cv.stats, pal, topicAnchors: topicAnchors(Cv),
            geo: GWor.GeoSubstrate.display(nextWorld),
            magic: nextWorld.M ? magicView(nextWorld, view.naturals) : null,
            species: Cv.speciesLibraries.map((s: any) => ({ ...s, name: s.label })), forts: Cv.forts,
            ...(reuseGeography ? { reuseGeography: true } : {
                rivers: Hy.riversView || Hy.rivers, plateSegs: plateLines, plateMarks: P.bMarks,
                smallLakes: P.surveyedLake ? [] : Hy.smallLakes,
                deltas: Hy.deltas.map((dl: any) => ({ x: dl.x, y: dl.y, size: dl.size, q: dl.q })),
                ...weatherVectors(K, P, Hy), ...climateLegend(P, Cl, Hy)
            }),
            qth: Hy.qth, basinCount: Hy.basinCount, contourLevels: landLevels, plates: overlay?.plateNames || Cv.plates,
            cities: view.cities, countries: Cv.countries, provinces: Cv.provinces, cultures: nextWorld.Cv.cultures, languages: nextWorld.Cv.languages, religions: nextWorld.Cv.religions,
            mapTables: { cultures: Cv.cultures, languages: Cv.languages, religions: Cv.religions }, heritage: Cv.heritage || [], naturals: view.naturals, works: Cv.works || [], wonders: Cv.wonders || [], wonderLists: Cv.wonderLists || [], dejure: Cv.dejureTitles || [], dejureKings: Cv.dejureKing ? Cv.dejureKing.names : [],
            tribes: Cv.tribes, jimis: Cv.jimis, riverNames: Cv.riverNames, bridges: view.bridges,
            labels: Cv.labels, symbols: Cv.symbols, roads, seaFlow,
            roadLayers,
            travel: GWor.Navigation.travelProfile(Cv.era, cfg, Cv),
            koppenTypes: GWor.Climate.KOPPEN, biomeTypes: GWor.Climate.BIOMES,
            soilShare: Array.from(GWor.Soil.of(nextWorld).used), soilV: cfg.soilV || 0, climateV: cfg.climateV || 1,
            decl: K.decl
        });
        // 所有准备及消息复制成功后才切换世界；失败时页面和线程仍指向旧世界。
        world = nextWorld;
        // 上一世界未完成的人文两阶段提交与历史批次随世界切换一并作废：
        // 残留的 rollbackCurrent 会拦住新世界的覆盖层渲染并锁死后续人文提交，historyJobs 还会强引用旧世界。
        // creationCommitCurrent 在本函数返回后才重新设置 rollbackCurrent，不受影响。
        rollbackCurrent = null;
        preparedCurrent = null;
        for (const hid of waitingHistory)
            post({ type: 'aborted', requestType: 'history', id: hid });
        waitingHistory.clear();
        for (const hid of historyJobs.keys())
            post({ type: 'aborted', requestType: 'history', id: hid });
        historyJobs.clear();
        brushLakes = null;
        atlas = display;
        deepLayers.clear();
        RWor = nextRenderer;
        roadNet = null;
        editorNature = null;
        boundNature = null;
        terrainPreviews.clear();
        abortStripJobs();
        if (packSnapshotTimer !== null) {
            clearTimeout(packSnapshotTimer.id);
            packSnapshotTimer = null;
        }
        OVERLAY_TASKS.length = 0;
        OVERLAY_DATA = null;
        overlayPost = null;
        // —— 覆盖层后台补算：等高线、气象场、国界省界、专题注记，分块推进 ——
        const D: any = OVERLAY_DATA = {};
        OVERLAY_GEN = myWorldGen;
        overlayPost = post;
        if (!reuseGeography) schedulePhysicalOverlays(P, Hy, K, D, nextRenderer);
        scheduleHumanOverlays(nextWorld, Cv, D);
        scheduleOverlays();
        // 全精度 35 层等高线已改由栅格按设色地表逐像素描出（render.js），不再补算矢量线
        if (!reuseGeography)
            setTimeout(() => {
                if (RWor !== nextRenderer || typeof nextRenderer.warmCoastElev !== 'function')
                    return;
                try { nextRenderer.warmCoastElev(P.elev, P.W, P.H, 1, P.H / 2); } catch (_e) { }
            }, 0);
    }
    function schedulePhysicalOverlays(P: any, Hy: any, K: any, D: any, renderer?: any) {
        // 等高线（半分辨率，逐两层分块；湖面取湖水位，湖内不画等高线）
        const eC = Float32Array.from(P.elev);
        for (let i = 0; i < eC.length; i++)
            if (Hy.lake[i])
                eC[i] = Math.max(1, Hy.filled[i]);
        const eH = P.downsample(eC, P.W, P.H, P.W / 2, P.H / 2);
        // Only bathymetry is stroked as vectors. Land contours are already
        // sampled by render.js at the target resolution.
        const allLv = [-5000, -3000, -1000, -200];
        D.contours = [];
        const marine = renderer?.marineField || P.elev;
        const runInCoast = (fn: any) => renderer && typeof renderer.withCoastContext === 'function' ? renderer.withCoastContext(fn) : fn();
        for (let i = 0; i < allLv.length; i += 2) {
            const lv = allLv.slice(i, i + 2);
            OVERLAY_TASKS.push(() => {
                const cs = contours(eH, P.W / 2, P.H / 2, lv, 2).map((c: any) => ({ level: c.level, pts: c.pts, k: 0 }));
                D.contours.push(...runInCoast(() => clipCoast(cs, marine, P.W, P.H, 0.3))); // 全图级只用半分辨率线，粗步长足够
            });
        }
        pressureOverlays(K, P.W, D, (fn: any) => OVERLAY_TASKS.push(fn));
    }
    function scheduleHumanOverlays(nextWorld: any, Cv: any, D: any) {
        const { P, Cl, Hy } = nextWorld;
        // 国界与省界（逐类）
        const cw = Cv.W, chh = Cv.H, st = Cv.country, nm = Cv.nominal;
        const cF = Cv.countryF, pF = Cv.provinceF, FW2 = P.W, iceAt = (f: number) => { const y = (f / FW2) | 0, x = f - y * FW2; return Cv.ice[(y >> 1) * cw + (x >> 1)]; };
        D.borders = {};
        // 国界、边疆线、省界：取自政区填色同一组界线曲线（edges.js，与历史时间线同一套算法），线与填色严丝合缝
        OVERLAY_TASKS.push(() => {
            const POL = RWor?.political && RWor.political();
            const countries: readonly {
                liege?: number; confederation?: boolean; vassalKind?: string | null; protectorate?: unknown;
            }[] = Cv.countries;
            // 宗主关系决定属国虚线，邦联资格另算。两种边界共用同一份逐国判定。
            const realms = Int32Array.from({ length: countries.length }, (_, k) => {
                let x = k;
                for (let step = 0; step < 8; step++) {
                    const L = countries[x]?.liege;
                    if (L === undefined || L < 0 || !countries[L] || L === x) break;
                    x = L;
                }
                return x;
            });
            const sameRealm = (a: number, b: number) => a >= 0 && b >= 0 && a !== b && realms[a] === realms[b];
            // 共主及至少四个合资格的诸侯才绘制邦联外框和内部实线。
            const confedMemberCounts = new Int32Array(countries.length);
            const confedRoots = new Int32Array(countries.length).fill(-1);
            for (let ci = 0; ci < countries.length; ci++) {
                const c = countries[ci], r = realms[ci];
                if (!c || !countries[r]?.confederation || !GWor.AdminSys.canJoinConfederation(c)) continue;
                confedRoots[ci] = r;
                confedMemberCounts[r]++;
            }
            const confedRootOf = (ci: number): number => {
                const r = confedRoots[ci];
                return r >= 0 && confedMemberCounts[r] >= 5 ? r : -1;
            };
            const sameConfedInternal = (a: number, b: number) => {
                const ra = confedRootOf(a), rb = confedRootOf(b);
                return ra >= 0 && ra === rb;
            };
            if (!POL) {
                D.borders.country = boundaryLines(cF, P.W, P.H, (a: number, b: number) => a !== b && a >= 0 && b >= 0 && (!sameRealm(a, b) || sameConfedInternal(a, b)), 1, true);
                D.borders.vassal = boundaryLines(cF, P.W, P.H, (a: number, b: number) => sameRealm(a, b) && !sameConfedInternal(a, b), 1, true);
                // 仅在纯陆地国界（a>=0 && b>=0）描绘共主邦联外框，绝不沿海岸线/湖岸乱描邦联外框
                D.borders.confederation = boundaryLines(cF, P.W, P.H, (a: number, b: number) => {
                    if (a < 0 || b < 0) return false;
                    const ra = confedRootOf(a), rb = confedRootOf(b);
                    return (ra >= 0 || rb >= 0) && ra !== rb;
                }, 1, true);
                D.borders.frontier = boundaryLines(cF, P.W, P.H, (a: number, b: number, i: number, j: number) => a !== b && (a >= 0) !== (b >= 0) && a > -2 && b > -2 && !iceAt(i) && !iceAt(j), 1, true);
                D.borders.province = boundaryLines(pF, P.W, P.H, (a: number, b: number, i: number, j: number) => a !== b && a >= 0 && b >= 0 && cF[i] === cF[j], 1, true);
                D.borders.provinceFief = [];
                D.borders.provinceSpecial = [];
                return;
            }
            const C = POL.C, cOf = (m: number) => m >= 0 ? POL.topicOf(m) : -1, country: Float32Array[] = [], vassal: Float32Array[] = [], confederation: Float32Array[] = [], frontier: Float32Array[] = [], province: Float32Array[] = [], provinceFief: Float32Array[] = [], provinceSpecial: Float32Array[] = [];
            const soft = (k: number) => k >= 0 && Cv.countries[k] && Cv.countries[k].gradKm > 0; // 疆界松散的国家：与历史时间线一样，彼此之间、与部族之地之间不画硬线
            const isFiefProv = (m: number) => {
                if (m < 1000000 || m >= 2000000) return false;
                const pv = Cv.provinces[m - 1000000];
                return pv?.tier === 'fief' || pv?.tier === 'march' || pv?.tier === 'minor' || pv?.visualGroup === 'fief';
            };
            const isSpecialProv = (m: number) => {
                if (m < 1000000 || m >= 2000000) return false;
                const pv = Cv.provinces[m - 1000000];
                return pv?.tier === 'diocese' || pv?.tier === 'arcane' || pv?.tier === 'port' || pv?.visualGroup === 'diocese' || pv?.visualGroup === 'arcane';
            };
            for (let k = 0; k < C.A.length; k++) {
                const a = C.A[k], b = C.B[k], ca = cOf(a), cb = cOf(b), o0 = C.off[k], o1 = C.off[k + 1];
                const ra = confedRootOf(ca), rb = confedRootOf(cb);
                const confEdge = ca >= 0 && cb >= 0 && ra !== rb && (ra >= 0 || rb >= 0);
                if (confEdge && a !== -2 && b !== -2 && a !== -4 && b !== -4) {
                    confederation.push(C.pts.slice(o0, o1));
                }
                if (ca >= 0 && cb >= 0) {
                    if (ca !== cb) {
                        if (!(soft(ca) && soft(cb))) {
                            if (sameRealm(ca, cb) && !(ra >= 0 && ra === rb))
                                vassal.push(C.pts.slice(o0, o1));
                            else
                                country.push(C.pts.slice(o0, o1));
                        }
                    }
                    else if (a < 2000000 && b < 2000000) {
                        if (isFiefProv(a) || isFiefProv(b))
                            provinceFief.push(C.pts.slice(o0, o1));
                        else if (isSpecialProv(a) || isSpecialProv(b))
                            provinceSpecial.push(C.pts.slice(o0, o1));
                        else
                            province.push(C.pts.slice(o0, o1));
                    }
                    continue;
                }
                if ((ca >= 0) === (cb >= 0) || a === -4 || b === -4 || soft(ca) || soft(cb))
                    continue;
                const m = o0 + (((o1 - o0) >> 2) << 1), x = Math.floor(C.pts[m]), y = Math.min(P.H - 1, Math.max(0, Math.floor(C.pts[m + 1])));
                if (!iceAt(y * FW2 + ((x % FW2) + FW2) % FW2))
                    frontier.push(C.pts.slice(o0, o1));
            }
            Object.assign(D.borders, { country, vassal, confederation, frontier, province, provinceFief, provinceSpecial });
        });
        if (Cv.dejureF)
            OVERLAY_TASKS.push(() => {
                const dF = Cv.dejureF; // 法理疆界：头衔之间实线，法理与无法理之地之间虚线
                D.borders.dejure = boundaryLines(dF, P.W, P.H, (a: number, b: number) => a !== b && a >= 0 && b >= 0, 1, true);
                D.borders.dejureEdge = boundaryLines(dF, P.W, P.H, (a: number, b: number, i: number, j: number) => a !== b && (a >= 0) !== (b >= 0) && a > -2 && b > -2 && !iceAt(i) && !iceAt(j), 1, true);
            });
        if (Cv.dejureRootF)
            OVERLAY_TASKS.push(() => { D.borders.dejureRoot = boundaryLines(Cv.dejureRootF, P.W, P.H, (a: number, b: number) => a !== b && a >= 0 && b >= 0, 1, true); });
        OVERLAY_TASKS.push(() => { D.borders.claim = boundaryLines(nm, cw, chh, (a: number, b: number, i: number, j: number) => a !== b && Cv.land[i] && Cv.land[j] && (st[i] < 0 || st[j] < 0) && (a >= 0 || b >= 0), 2); });
        // 专题注记（逐类）
        const Z: ZoneLabelsWor = D.zones = {};
        topicZones(P, Cl, Hy, Cv, Cv.riverNames, Z, fn => OVERLAY_TASKS.push(fn), false, nextWorld.cfg, nextWorld.soloSoil, nextWorld.Geo);
    }
    interface WorldPackEstimate {
        W: number;
        H: number;
        rawArrayBytes: number;
        arrayCount: number;
        hasHistory: boolean;
        campaignCount: number;
        estimatedSnapshotBytes: number;
    }
    function estimateWorldPackSummary(w: Record<string, unknown>): WorldPackEstimate {
        const seen = new WeakSet<object>();
        let rawArrayBytes = 0;
        let arrayCount = 0;
        const visit = (val: unknown): void => {
            if (!val || typeof val !== 'object') return;
            if (seen.has(val)) return;
            seen.add(val);
            if (ArrayBuffer.isView(val)) {
                if (val.byteLength >= 32768) {
                    rawArrayBytes += val.byteLength;
                    arrayCount++;
                }
                return;
            }
            if (val instanceof ArrayBuffer || val instanceof Blob) return;
            if (val instanceof Set) { for (const item of val) visit(item); return; }
            if (val instanceof Map) { for (const [k, v] of val) { visit(k); visit(v); } return; }
            if (Array.isArray(val)) {
                for (let i = 0; i < val.length; i++) visit(val[i]);
                return;
            }
            const obj = val as Record<string, unknown>;
            for (const key of Object.keys(obj)) {
                if (key === 'campaigns' || key === 'effects' || key === 'armies') continue;
                visit(obj[key]);
            }
        };
        for (const rootKey of ['P', 'K', 'Cl', 'Hy', 'Geo', 'geoEdits', 'Cv', 'historyCv', 'Hc', 'M', 'authoredGeography', 'potential', 'soloSoil', 'cultureTheme', 'languageTheme', 'religionTheme', 'terrainBase', '_soloBackup', '_soloGeoOverlay'] as const) {
            visit(w[rootKey]);
        }
        const P = w['P'] as { W?: number; H?: number } | undefined;
        const Hc = w['Hc'] as { Pol?: { military?: { summary?: { campaigns?: number }; campaigns?: unknown[]; effects?: unknown[]; armies?: unknown[] } } } | undefined;
        const mil = Hc?.Pol?.military;
        const lazyStats = typeof GWor.WorldSnapshot?.archiveStats === 'function' ? GWor.WorldSnapshot.archiveStats(mil) : null;
        // 压缩块长度因存储端而异，未展开时从推演汇总取实际场次。
        const campaignCount = mil?.campaigns?.length || mil?.summary?.campaigns || 0;
        const logCount = campaignCount + (mil?.effects?.length || 0) + (mil?.armies?.length || 0);
        // 实测大数组 gzip 后约 30%；懒加载态直接加上军事归档真实字节数
        const logBytes = lazyStats ? lazyStats.bytes : logCount * 680;
        const estimatedSnapshotBytes = Math.round(rawArrayBytes * 0.30 + logBytes + 600 * 1024);
        return {
            W: Number(P?.W) || 0,
            H: Number(P?.H) || 0,
            rawArrayBytes,
            arrayCount,
            hasHistory: Boolean(Hc),
            campaignCount,
            estimatedSnapshotBytes,
        };
    }
    function rebindPlanetObject(planetObj: Record<string, unknown>): void {
        planetObj['upsample'] = GWor.Planet.upsample;
        planetObj['downsample'] = GWor.Planet.downsample;
        if (planetObj['terrainImport'] && GWor.TerrainImport?.bind) {
            GWor.TerrainImport.bind(planetObj);
        }
    }
    function hydrateWorldPack(
        packedWorld: Record<string, unknown>,
        cfg: StageConfigWor & Record<string, unknown>,
        earthReference?: Record<string, unknown>,
        terrainRaster?: Record<string, unknown>,
    ): Record<string, unknown> {
        let P = packedWorld['P'] as Record<string, unknown> | undefined;
        if (cfg['earthReference'] && earthReference) {
            const earthP = GWor.TerrainImport.build(stageConfig(cfg, 't'), { ...earthReference, surveyed: true }, () => {}) as Record<string, unknown>;
            applyEarthPlates(earthP, earthReference['plate']);
            if (P && P['W'] === earthP['W'] && P['H'] === earthP['H']) {
                rebindPlanetObject(P);
                for (const fnKey of ['surveyedShore', 'surveyedLake', 'surveyedRelief', 'surveyedAnchor', 'shoreCells'] as const) {
                    if (earthP[fnKey] !== undefined) P[fnKey] = earthP[fnKey];
                }
            } else {
                P = earthP;
            }
        } else if (P && typeof P === 'object') {
            rebindPlanetObject(P);
        } else {
            P = GWor.Planet.build(stageConfig(cfg, 't'), () => {}, terrainRaster) as Record<string, unknown>;
        }
        const overlay = packedWorld['_soloGeoOverlay'] as { P?: Record<string, unknown> } | undefined;
        if (overlay?.P && overlay.P !== P) {
            rebindPlanetObject(overlay.P);
        }
        const terrainBase = packedWorld['terrainBase'] as { P?: Record<string, unknown> } | undefined;
        if (terrainBase?.P && typeof terrainBase.P === 'object') {
            rebindPlanetObject(terrainBase.P);
        }
        const Cv = packedWorld['Cv'] as { hist?: { W: number; gdist?: unknown; civLib?: unknown } } | undefined;
        const historyCv = packedWorld['historyCv'] as { hist?: { W: number; gdist?: unknown } } | undefined;
        const h = Cv?.hist;
        if (h) {
            h.gdist = GWor.Society.gridDistance(h.W);
            if (historyCv?.hist) historyCv.hist.gdist = h.gdist;
        } else if (historyCv?.hist) {
            historyCv.hist.gdist = GWor.Society.gridDistance(historyCv.hist.W);
        }
        const Hc = packedWorld['Hc'] as { R?: { Heap?: unknown }; D?: { titlesOf?: unknown; stageNamesOf?: unknown; civType?: unknown } } | undefined;
        if (Hc?.R) Hc.R.Heap = GWor.HistoryRegions.Heap;
        if (Hc?.D) {
            Hc.D.titlesOf = GWor.HistoryDawn.titlesOf;
            const civLib = h?.civLib ?? (historyCv?.hist as { civLib?: unknown } | undefined)?.civLib;
            if (civLib) Hc.D.stageNamesOf = GWor.HistoryDawn.stageNamesFor(Hc.D.civType, civLib);
        }
        const Hy = packedWorld['Hy'] as { lakeSoft?: unknown; lakeView?: unknown; dispElev?: unknown; lakeRel?: unknown } | undefined;
        if (Hy) {
            for (const field of [Hy.lakeSoft, Hy.lakeView, Hy.dispElev]) {
                if (field) GWor.Noise.bindTerrain(field, P['terrainImport']);
            }
            if (Hy.lakeRel) GWor.Hydro.bindLakeGeometry(Hy.lakeRel);
        }
        const nextWorld = { ...packedWorld, P, cfg, fromWorldPack: true };
        // 与快照命中校验同一套地理身份和列宽。完整包不允许用重新推演覆盖作者的历史。
        if (!GWor.GeoSubstrate.validateSnapshotGeo(nextWorld))
            throw Error('完整数据包的地理数据与世界设定不匹配，无法直接载入');
        return nextWorld;
    }
    // ---------- 球体自然地表：反照率 / 液态水遮罩 / 地形法线（供用户版球体着色器） ----------
    // 综合地图的符号场：每格高程、起伏（5×5 窗口内高差）、群系、植被覆盖、到水边的距离与标记位，主线程据此摆放山、林、草、沙符号
