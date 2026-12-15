    function deepLayer(kind) {
        if (!['cave','seabed'].includes(kind) || !world?.cfg.magic?.enabled || !world.cfg.magic[kind])
            throw Error('这个世界未开启该层文明');
        if (!G.DeepAtlas) importScripts('deep-atlas.js?build='+RESOURCE_BUILD);
        if (!deepLayers.has(kind)) deepLayers.set(kind,G.DeepAtlas.build(world,kind));
        return deepLayers.get(kind);
    }
    function addMagic(w, progress) {
        const { magic } = w.cfg;
        if (!magic?.enabled) return;
        progress('地理 · 推演魔法之风与灵脉', 0.861);
        w.M = G.MagicField.build(w, magic, magicSeed(w.cfg));
    }
    // 先用自然水系选址。程序地形只塑形一次，手绘河流在最终地形上汇流。
    function naturalWorld(P, cfg, progress, earthReference, procedural) {
        const climate = stageConfig(cfg,'c'), hydro = stageConfig(cfg,'t');
        const sculpt = procedural && cfg.magic?.enabled && cfg.magic.terrain;
        const K = G.Climate.simulate(P, climate, progress);
        const Cl = G.Climate.derive(P, K, climate, progress);
        const Hy = G.Hydro.simulate(P, Cl, sculpt && hydro.riverEdits?.length ? { ...hydro, riverEdits: null } : hydro, progress);
        const riverNames = earthReference && applyEarthRivers(P, Hy, earthReference.geo, cfg.radius);
        const fields = { P, K, Cl, Hy, cfg };
        addMagic(fields, progress);
        if (sculpt && fields.M?.surface) {
            progress('地理 · 塑造魔法地貌与海底', .862);
            G.MagicRelief.sculpt(P,fields.M);
            // 塑形后山脊、海岸、雨影与热输送都要重新求解。局地魔法偏差只施加一次。
            fields.K = G.Climate.simulate(P, climate, (s, f) => progress(s, .862 + (f - .55) * .01));
            G.MagicRelief.climate(fields.M,fields.K);
            fields.M.shaped = true;
            fields.Cl = G.Climate.derive(P,fields.K,climate, (s,f)=>progress(s,.864+(f-.76)*.025));
            fields.Hy = G.Hydro.simulate(P,fields.Cl,hydro, (s,f)=>progress(s,.865+(f-.8)*.025));
            G.MagicField.reconcile(fields.M,fields);
            G.MagicRelief.vegetation(fields.M,fields.Cl);
        }
        return { fields, riverNames };
    }
    // 编辑副本只裁剪受新水陆边界影响的地貌，不能在已塑形的山脊上二次选址。
    function editedMagic(fields, M) {
        if (!M?.surface) {
            fields.M = M;
            return;
        }
        const copy = { ...M, sites: structuredClone(M.sites), regions: M.regions.slice(),
            surface: { zone: M.surface.zone.slice(), strength: M.surface.strength.slice() } };
        fields.M = G.MagicField.reconcile(copy,fields);
        if (copy.shaped) G.MagicRelief.vegetation(copy,fields.Cl);
    }
    // 没有选到地表居民时仍生成真实地形、河网和自然胜景。深层各自在首次查看时建城。
    function emptySurface(P,Hy,cfg) {
        const {W,H}=P, absent=new Int16Array(W*H).fill(-1);
        const land=Uint8Array.from(P.elev,(z,i)=>z>0&&!Hy.lake[i]);
        const layers=Object.fromEntries(['country','province','language','religion','culture'].map(k=>[k,absent]));
        return {name:cfg.worldName||'无居民地表',human:{W,H,land,layers},countries:[],provinces:[],cultures:[],
            languages:[],religions:[],cities:[],roads:[],waterways:[]};
    }
    function generate(cfg, post, terrainRaster, creation, current, creationFull, earthReference, checkpoint) {
        const t0 = Date.now();
        G.Noise.setCoastVersion(earthReference || cfg.terrainInput ? 1 : cfg.terrainV); // 海岸规则随世界版本：模拟（河口、港口、城址）与显示共用；作者画定的海岸不加扭曲
        editorNature = null;
        boundNature = null;
        STRIP_JOBS.clear(); // 新世界作废所有在途条带
        // Stage codes also serve single-stage editor tools. Weight them for a complete world here.
        const milestones = [[0, 0], [0.865, 0.15], [0.955, 0.26], [0.968, 0.36], [0.971, 0.85], [0.972, 0.88], [0.976, 0.96], [1, 1]];
        const progress = (stage, f) => {
            let i = 1;
            while (i < milestones.length - 1 && f > milestones[i][0])
                i++;
            const [begin, a] = milestones[i - 1], [end, b] = milestones[i];
            post({ type: 'progress', stage, f: a + (b - a) * (f - begin) / (end - begin) });
        };
        // 专题图单独重摇：各推演阶段可用独立的种子偏移（rolls），上游阶段不变，下游随之重算
        const cfgAt = k => stageConfig(cfg, k);
        const authored = !earthReference && creation?.buildMode === 'authored';
        const vacant=!authored&&!G.HumanRules.species(cfg).length;
        if(vacant)checkpoint=null;
        if (authored || vacant)
            cfg = { ...cfg, authoredPresent: true };
        let P = earthReference ? G.TerrainImport.build(cfgAt('t'), { ...earthReference, surveyed: true }, progress)
            : G.Planet.build(cfgAt('t'), progress, terrainRaster);
        const fixedPlates = earthReference && applyEarthPlates(P, earthReference.plate);
        const cached = checkpoint?.base;
        if (cached) {
            const h = cached.Cv.hist;
            h.gdist = G.Society.gridDistance(h.W);
            if (cached.historyCv?.hist) cached.historyCv.hist.gdist = h.gdist;
            cached.Hc.R.Heap = G.HistoryRegions.Heap;
            cached.Hc.D.titlesOf = G.HistoryDawn.titlesOf;
            cached.Hc.D.stageNamesOf = G.HistoryDawn.stageNamesFor(cached.Hc.D.civType, h.civLib);
            for (const field of [cached.Hy.lakeSoft, cached.Hy.lakeView, cached.Hy.dispElev])
                if (field) G.Noise.bindTerrain(field, P.terrainImport);
            if (cached.Hy.lakeRel) G.Hydro.bindLakeGeometry(cached.Hy.lakeRel);
            const merged = { ...cached, P, cfg: { ...cfg, soloRolls: {} }, fromEarthCache: true };
            // 地球缓存命中后补算自然胜景、重大工程或按当前奇观参数重算奇观
            if (G.HistoryApply && merged.Hc && (!merged.Cv.wonders || !merged.Cv.naturals || !merged.Cv.works)) {
                G.HistoryApply.buildPoiLayers(merged, merged.Hc, 0);
            } else if (G.HistoryApply && merged.Hc) {
                G.HistoryApply.rebuildWondersOnly(merged, merged.Hc, 0);
            }
            merged.cfg = cfg;
            finish(merged);
            return;
        }
        let terrainBase = null;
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
                    let c;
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
            nextWorld = editorNatureFields({ cfg, physicalElev: creationFull.currentElevation, outlineLakes: creationFull.outlineLakes,
                baseWorld: terrainBase }, progress);
            P = nextWorld.P;
        }
        let { K, Cl, Hy } = nextWorld, provincePlan;
        // 工程选址与导航必须使用和地图完全相同的河段编号、顶点序列。
        Hy.riversView = earthReference ? Hy.rivers : riversForView(P, Hy);
        if (terrainBase)
            nextWorld.terrainBase = terrainBase;
        if (authored || vacant) {
            progress(vacant?'地图 · 记录无人地表':'地图 · 载入当前编辑', 0.976);
            const geography = G.Society.run(P, Cl, Hy, cfgAt('s'), progress, { M: nextWorld.M, geographyOnly: true, authored: true });
            if (authored && P.magicBase) {
                const {land,layers}=creationFull.human;
                for(let i=0;i<land.length;i++) {
                    land[i]=+(P.elev[i]>0 && !Hy.lake[i]);
                    if(!land[i]) for(const key of G.Creation.LABELS) layers[key][i]=-1;
                }
            }
            nextWorld = G.CreationCurrent.fromDraft(nextWorld, vacant?emptySurface(P,Hy,cfg):creationFull, geography);
            if (vacant && earthReference)Object.assign(nextWorld.Cv,{plates:fixedPlates,labels:labelEarthTerrain(P,earthReference.geo),riverNames});
            refreshAuthored(nextWorld);
        }
        else {
            const { Cv, Hc, generatedProvinces } = simulateHumanHistory(P, Cl, Hy, cfg, progress, creation, nextWorld.M);
            if (!creation || (!Object.keys(creation.layers || {}).length && !creation.cities && !creation.cityAnchors && !creation.roads && !creation.waterways)) {
                generatedSocieties.set(P, { Cl, Hy, key: humanConfigKey(cfg), Cv });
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
            nextWorld = G.CreationFinalize.apply(nextWorld, creation, creationFull, !!creation.recomputeAutoHuman, provincePlan);
        if (checkpoint) {
            progress('地球 · 保存本机推演结果', 0.985);
            return G.EarthCache.save(checkpoint.key, nextWorld).then(() => finish(nextWorld), error => {
                nextWorld.cacheWarning = error.message || String(error);
                finish(nextWorld);
            });
        }
        finish(nextWorld);
        function finish(nextWorld) {
            if (current)
                nextWorld = prepareCurrentWorld(nextWorld, current, progress);
            else if (!authored && !vacant && creation && creationFull)
                refreshCurrentTopics(nextWorld);
            applySoloRolls(nextWorld, progress);
            progress('地图 · 准备图层与渲染', 0.99);
            publishWorld(nextWorld, post, 'ready');
        }
    }
    // ---------- 仅重摇本图：只换这一张图自己的随机，其余专题图、国家、城市与标注原样保留；可回到上一版 ----------
    // 只开放给能单独成立的图：板块、气候类各图、人口/种族/文明/语言/宗教分布、省份划分。
    // 地形与水系是整颗星球的底座；国家疆域、实际治理、行政制度、法理疆域与遗迹是同一部列国历史的结果——它们只能连同相关图一起重摇。
    const SOLO_ORDER = ['plates', 'koppen', 'biome', 'veg', 'soil', 'agri', 'habit', 'sprecip', 'stemp', 'smonsoon', 'scurrent', 'pop', 'species', 'culture', 'language', 'religion', 'province', 'poi'];
    function soloSeedFor(seed, topic, count) {
        let h = ((seed | 0) ^ Math.imul(count | 0, 0x9e3779b1) ^ 0x517cc1b7) | 0;
        for (let i = 0; i < topic.length; i++)
            h = Math.imul(h ^ topic.charCodeAt(i), 0x27d4eb2d) | 0;
        return (h ^ (h >>> 15)) | 0;
    }
    function soloFields(w, topic) {
        const { P, K, Cl, Cv } = w;
        switch (topic) {
            case 'plates': return [[P, ['plate', 'crust', 'plates', 'bSegs', 'bMarks']], [Cv, ['plates']]];
            case 'koppen': return [[Cl, ['koppen']]];
            case 'biome': return [[Cl, ['biome']]];
            case 'veg': return [[Cl, ['veg']]];
            case 'soil': return [[w, ['soloSoil']]];
            case 'agri': return [[Cv, ['agri']]];
            case 'habit': return [[Cv, ['hab']]];
            case 'sprecip': return [[K, ['Ps']]];
            case 'stemp': return [[K, ['T0']]];
            case 'smonsoon': return [[K, ['monsoon', 'U', 'V']]];
            case 'scurrent': return [[K, ['coastalAnomaly', 'curU', 'curV']]];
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
    function saveSoloBackup(w, topic) {
        const backup = w._soloBackup || (w._soloBackup = {});
        if (!backup[topic])
            backup[topic] = soloFields(w, topic).map(([o, keys]) => keys.map(k => o[k]));
    }
    function restoreSoloBackup(w, topic) {
        const b = w._soloBackup && w._soloBackup[topic];
        if (b)
            soloFields(w, topic).forEach(([o, keys], i) => keys.forEach((k, j) => { o[k] = b[i][j]; }));
    }
    function applySoloTopic(w, topic, count, progress) {
        if (w.cfg.earthReference && topic === 'plates') throw Error('地球板块来自固定的实测底图');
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
        const rnd = G.Noise.mulberry32(sSeed);
        const landMask = () => Uint8Array.from(P.elev, (z, i) => +(z > 0 && !Hy.lake[i]));
        const report = (s, f) => progress && progress(s, f);
        const phase = title => (stage, fraction) => report(title, typeof stage === 'number' ? stage : fraction);
        if (topic === 'plates') {
            const tec = G.Planet.hypotheticalTectonics({ ...cfg, seed: sSeed }, P.elev, phase('板块 · 重摇本图'));
            P.plate = tec.plate;
            P.crust = tec.crust;
            P.plates = tec.plates;
            P.bSegs = tec.bSegs;
            P.bMarks = tec.bMarks;
            const libs = G.NameGen ? G.NameGen.libraries(cfg) : (G.CULTURE_LIBRARIES || []);
            const used = new Set();
            const drawName = G.NameGen?.drawer ? G.NameGen.drawer(used, rnd) : null;
            Cv.plates = tec.plates.map(p => {
                const x = (p.lon + 180) / 360 * P.W, y = (90 - p.lat) / 180 * P.H;
                const lib = libs.length ? libs[Math.abs((p.id + count * 7) % libs.length)] : null;
                const base = drawName && lib ? drawName(lib, 'regions') : `第${p.id + 1}`;
                const desc = !p.continental ? (p.area > 0.06 * 4 * Math.PI ? '大洋' : '海') : '陆';
                return { name: String(base).replace(/(地区|平原|高原)$/, '') + desc + '板块', x, y, ve: p.ve, vn: p.vn, speed: p.speed, continental: p.continental, area: p.area };
            });
            return;
        }
        if (['koppen', 'biome', 'veg', 'soil', 'agri', 'habit', 'sprecip', 'stemp', 'smonsoon', 'scurrent'].includes(topic)) {
            const r = G.Noise.mulberry32(sSeed ^ 0x7f4a7c15);
            const cCfg = { ...cfg, seed: sSeed, tempBias: cfg.tempBias + (r() * 2 - 1) * 1.6, moisture: cfg.moisture * (0.86 + 0.28 * r()) }; // 与「气候」整组重摇同样的幅度
            const K2 = G.Climate.simulate(P, cCfg, phase('气候 · 重摇本图'));
            if (w.M?.shaped) G.MagicRelief.climate(w.M,K2);
            const Cl2 = G.Climate.derive(P, K2, cCfg, phase('气候 · 重摇本图'));
            if (w.M?.shaped) G.MagicRelief.vegetation(w.M,Cl2);
            if (topic === 'koppen')
                Cl.koppen = Cl2.koppen;
            else if (topic === 'biome')
                Cl.biome = Cl2.biome;
            else if (topic === 'veg')
                Cl.veg = Cl2.veg;
            else if (topic === 'soil')
                w.soloSoil = G.Soil.of({ P, Cl: Cl2, Hy, cfg: cCfg });
            else if (topic === 'agri') {
                const g2 = G.Society.run(P, Cl2, Hy, cCfg, phase('农业 · 重摇本图'), { M: w.M, geographyOnly: true });
                Cv.agri = g2.agri;
            }
            else if (topic === 'habit') {
                const g2 = G.Society.run(P, Cl2, Hy, cCfg, phase('宜居度 · 重摇本图'), { M: w.M, geographyOnly: true });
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
                K.coastalAnomaly = K2.coastalAnomaly;
                K.curU = K2.curU;
                K.curV = K2.curV;
            }
            return;
        }
        if (topic === 'culture' || topic === 'language' || topic === 'religion') {
            const res = G.Society.run(P, Cl, Hy, { ...cfg, seed: sSeed }, phase('人文 · 重摇本图'), { M:w.M, theme: topic });
            const proj = G.Borders.projectLayers(res, landMask(), P.W, [topic]);
            // 单图假设只供地图消费。城市、国家及历史记录继续引用本世界的字典。
            const theme = w[topic + 'Theme'] = { [topic]: res[topic], [topic + 'F']: proj[topic], [topic + 's']: res[topic + 's'] };
            if (topic === 'culture') theme.civInf = null;
            if (topic === 'language') theme.langInf = null;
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
            const n2 = G.Noise.simplex2(sSeed ^ 0x41c64e6d);
            const seeds = [];
            const validCells = [];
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
                    const fit = G.HumanAnchors ? G.HumanAnchors.temperatureFit(libs[sd.s], t) : 1;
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
            const nA = G.Noise.simplex2(sSeed), nB = G.Noise.simplex2(sSeed ^ 0x2c9277);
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
            if ((cfg.histV | 0) >= 3 && G.RegimeProvinces && Cv.hist && !(Cv.creation && Cv.creation.provinceCells)) {
                const h = Cv.hist, W = h.W, H = h.H, state = Cv.country;
                const rp = G.RegimeProvinces.partition({ h, state, countryF: Cv.countryF, countries: Cv.countries, pop: G.RegimeProvinces.cellPopulation({ ...Cv, popDensity: w._soloBackup.pop?.[0][0] || Cv.popDensity }, h), cities: Cv.cities,
                    capital: Cv.countries.map(c => c.capital | 0), seed: sSeed, classOf: G.AdminSys && G.AdminSys.classOfCountry });
                if (rp) {
                    Cv.province = rp.province;
                    Cv.provinces = rp.provinces;
                    Cv.stats.provinces = rp.provinces.length;
                    const budget = (w.Hc && w.Hc.Pol && w.Hc.Pol.end && w.Hc.Pol.end.adminBudget) || 80;
                    Cv.govDays = Float32Array.from(rp.days);
                    Cv.gov = Uint8Array.from(rp.days, d => G.HistoryAdministration.control(d, budget));
                    Cv.provinceF = G.Borders.provinceBoundaries(P, Hy, Cv.countryF, rp.province, rp.provinces,
                        Cv.cities, sSeed, new Int16Array(Cv.countryF.length));
                    Cv.cities = Cv.cities.map(c => {
                        const city = { ...c, prov: Cv.provinceF[Math.floor(c.y) * P.W + Math.floor(c.x)] };
                        delete city.seat;
                        return city;
                    });
                    G.HistoryApply.bindProvinceSeats(Cv,P,rp.provinces,true);
                    const anchors = G.Borders.anchors(Cv.provinceF, P.W, rp.provinces.length);
                    rp.provinces.forEach((p, i) => {
                        const a = anchors[i];
                        if (a) Object.assign(p, { lx: a.x, ly: a.y, lsize: a.size });
                    });
                    Cv.recalculatedProvinces = new Set(rp.provinces.map((_, i) => i));
                }
            }
            else {
                const mask = landMask();
                const draft = {
                    land: mask,
                    country: Cv.countryF,
                    countries: Cv.countries.map((c, i) => ({ name: c.name, creation: i })),
                    cities: (Cv.cities || []).filter(c => c.tier !== 'site').map(c => ({ x: c.x / 2, y: c.y / 2, capital: c.capital !== undefined })),
                    cultures: (Cv.cultures || []).map((c, i) => ({ id: i, library: c.library, libraryId: c.libraryId, species: c.species, subsistence: c.subsistence })),
                    languages: (Cv.languages || []).map((l, i) => ({ id: i, culture: l.culture })),
                    culture: Cv.culture,
                    language: Cv.language,
                    roads: [],
                    usedNames: []
                };
                const plan = G.Society.run(P, Cl, Hy, { ...cfg, seed: sSeed }, phase('省份 · 仅重划本图'), { provinceDraft: draft });
                Cv.province = plan.province;
                Cv.provinceF = plan.human.layers.province;
                Cv.provinces = plan.provinces;
                Cv.stats.provinces = plan.provinces.length;
            }
            return;
        }
        if (topic === 'poi' || topic === 'heritage') {
            report('兴趣点 · 仅重摇世界奇观', 0.6);
            // 复制 heritage 与 works 避免污染原备份，仅按新种子重摇奇观
            Cv.heritage = (Cv.heritage || []).map(x => Object.assign({}, x));
            Cv.works = (Cv.works || []).slice();
            if (G.HistoryApply && w.Hc) G.HistoryApply.rebuildWondersOnly(w, w.Hc, count);
            return;
        }
        throw Error('「' + topic + '」不能单独重摇');
    }
    function applySoloRolls(w, progress) {
        const sr = w.cfg && w.cfg.soloRolls;
        if (!sr || !w.Cv)
            return;
        for (const topic of SOLO_ORDER) {
            const count = sr[topic];
            if (count > 0)
                applySoloTopic(w, topic, count, progress);
        }
    }
    function climateLegend(P, Cl, Hy) {
      const koppenShare = Array(G.Climate.KOPPEN.length).fill(0);
      const biomeShare = Array(G.Climate.BIOMES.length).fill(0);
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
    function mapSociety(w) {
        if (!w.cultureTheme && !w.languageTheme && !w.religionTheme) return w.Cv;
        const cv = { ...w.Cv, ...w.cultureTheme, ...w.languageTheme, ...w.religionTheme };
        cv.stats = { ...cv.stats, cultures: cv.cultures.length, languages: cv.languages.length, religions: cv.religions.length };
        return cv;
    }
    // 专题定位取该类别最长连续行段的内部格，细小手绘区域也能搜到。经度两侧都以实际着色的像素为准。
    function topicAnchors(Cv) {
        const anchors = {};
        for (const key of ['species', 'culture', 'language', 'religion', 'province']) {
            const fine = Cv[key + 'F'], raster = fine || Cv[key], width = fine ? 2 * Cv.W : Cv.W;
            const scale = fine ? 1 : 2, points = anchors[key] = [], lengths = [];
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
    function publishWorld(nextWorld, post, type, id, renderer) {
        const { P, K, Cl, Hy, cfg } = nextWorld, Cv = mapSociety(nextWorld);
        const nextRenderer = renderer || G.Render.create({ ...nextWorld, Cv });
        // 35 层等高线（档界按平方递增，低地加密；每 6 层一条计曲线，与原 23 层的计曲线同位）+ 海深线的档位
        const landLevels = G.Render.contourLevels(P.maxE || 6000);
        const pal = {};
        for (const k in nextRenderer.pal)
            pal[k] = Array.from(nextRenderer.pal[k]);
        // 板块边界：格边连成折线并平滑（buildPaths 无守卫，随 ready 一起发）
        const plateLines = P.bSegs.map(a => {
            const key = (x, y) => Math.round((x % P.W) * 4) * 100000 + Math.round(y * 4);
            const adj = new Map(), segs = [];
            for (let k = 0; k < a.length; k += 4) {
                const s = segs.length;
                segs.push([a[k], a[k + 1], a[k + 2], a[k + 3]]);
                for (const kk of [key(a[k], a[k + 1]), key(a[k + 2], a[k + 3])]) {
                    if (!adj.has(kk))
                        adj.set(kk, []);
                    adj.get(kk).push(s);
                }
            }
            const used = new Uint8Array(segs.length), out = [];
            for (let s0 = 0; s0 < segs.length; s0++) {
                if (used[s0])
                    continue;
                used[s0] = 1;
                const walk = (x, y) => { const pts = []; for (;;) {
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
                let pts = walk(g[0], g[1]).reverse().concat([[g[0], g[1]], [g[2], g[3]]], walk(g[2], g[3]));
                for (let i = 1; i < pts.length; i++) {
                    const dx = pts[i][0] - pts[i - 1][0];
                    if (Math.abs(dx) > P.W / 2)
                        pts[i][0] -= Math.round(dx / P.W) * P.W;
                }
                if (pts.length > 6)
                    pts = pts.filter((p, k) => k % 3 === 0 || k === pts.length - 1);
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
            fromEarthCache: !!nextWorld.fromEarthCache, cacheWarning: nextWorld.cacheWarning,
            ms: nextWorld.generationMs, maxE: P.maxE, minE: P.minE, polar: P.polar, newWorld: P.newWorld,
            hE: K.hE, fE: K.fE, plates: P.plates.length,
            terrain: cfg.terrainInput && P.terrainImport ? { sourceHash: P.terrainImport.sourceHash, intervention: P.terrainImport.intervention, elevationSource: P.terrainImport.elevationSource } : null,
            hasHistory: !!nextWorld.Hc, terrainEdited: !!(nextWorld.historySource || nextWorld.terrainBase),
            ancientSelection:P.ancientSelection, ancientTarget:P.ancientTarget, geologyStatus: P.terrainImport?.geology || 'generated', lakeLandShare: Hy.lakeLandShare
        };
        const display = G.CityInput.projectSites(nextWorld), view = display.Cv;
        nextRenderer.setLakePorts(view.cities);
        const laneViews = riverLaneViews(Hy, view.roads.river);
        const showLane = line => laneViews.get(line) || line;
        const roads = laneViews.size ? { ...view.roads, river: view.roads.river.map(showLane), riverTrunk: view.roads.riverTrunk.map(showLane) } : view.roads;
        // 海运航线的季风与洋流属性：只覆盖当前地图实际保留下来的航段，并生成沿线航向标记
        const seaFlow = (() => {
            const active = new Map((Cv.roads.sea || []).map((line,i)=>[line,roads.sea[i]]));
            const monsoon = [], gyre = [], arrows = [];
            const seen = new Set();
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
        // 地图先就绪：栅格瓦片不依赖覆盖层，越早发 ready 越早开始渲染
        post({
            type, id, W: P.W, H: P.H, info, stats: Cv.stats, pal, topicAnchors: topicAnchors(Cv),
            magic: nextWorld.M ? magicView(nextWorld.M) : null,
            species: Cv.speciesLibraries.map(s => ({ ...s, name: s.label })), forts: Cv.forts,
            rivers: Hy.riversView || Hy.rivers, qth: Hy.qth, basinCount: Hy.basinCount, contourLevels: landLevels,
            plateSegs: plateLines, plateMarks: P.bMarks, plates: Cv.plates,
            cities: view.cities, countries: Cv.countries, provinces: Cv.provinces, cultures: nextWorld.Cv.cultures, languages: nextWorld.Cv.languages, religions: nextWorld.Cv.religions,
            mapTables: { cultures: Cv.cultures, languages: Cv.languages, religions: Cv.religions }, heritage: Cv.heritage || [], naturals: view.naturals, works: Cv.works || [], wonders: Cv.wonders || [], wonderLists: Cv.wonderLists || [], dejure: Cv.dejureTitles || [], dejureKings: Cv.dejureKing ? Cv.dejureKing.names : [],
            tribes: Cv.tribes, jimis: Cv.jimis, riverNames: Cv.riverNames, bridges: view.bridges,
            smallLakes: P.surveyedLake ? [] : Hy.smallLakes,
            deltas: Hy.deltas.map(dl => ({ x: dl.x, y: dl.y, size: dl.size, q: dl.q })),
            labels: Cv.labels, symbols: Cv.symbols, roads, seaFlow,
            roadLayers: nextWorld.authoredGeography || Cv.creation?.layers.includes('roads') ? [] : G.roadDisplay(display),
            travel: G.Navigation.travelProfile(Cv.era, cfg, Cv),
            koppenTypes: G.Climate.KOPPEN, biomeTypes: G.Climate.BIOMES,
            ...weatherVectors(K, P, Hy), ...climateLegend(P, Cl, Hy), soilShare: Array.from(G.Soil.of(nextWorld).used), soilV: cfg.soilV || 0, climateV: cfg.climateV || 1,
            decl: K.decl
        });
        // 所有准备及消息复制成功后才切换世界；失败时页面和线程仍指向旧世界。
        world = nextWorld;
        atlas = display;
        deepLayers.clear();
        R = nextRenderer;
        roadNet = null;
        editorNature = null;
        boundNature = null;
        terrainPreviews.clear();
        STRIP_JOBS.clear();
        OVERLAY_TASKS.length = 0;
        OVERLAY_DATA = null;
        overlayPost = null;
        // —— 覆盖层后台补算：等高线、气象场、国界省界、专题注记，分块推进 ——
        const D = OVERLAY_DATA = {};
        overlayPost = post;
        // 等高线（半分辨率，逐两层分块；湖面取湖水位，湖内不画等高线）
        const eC = Float32Array.from(P.elev);
        for (let i = 0; i < eC.length; i++)
            if (Hy.lake[i])
                eC[i] = Math.max(1, Hy.filled[i]);
        const eH = P.downsample(eC, P.W, P.H, P.W / 2, P.H / 2);
        const allLv = [-5000, -3000, -1000, -200].concat(landLevels);
        D.contours = [];
        for (let i = 0; i < allLv.length; i += 2) {
            const lv = allLv.slice(i, i + 2);
            OVERLAY_TASKS.push(() => {
                const cs = contours(eH, P.W / 2, P.H / 2, lv, 2).map(c => ({ level: c.level, pts: c.pts, k: landLevels.indexOf(c.level) + 1 }));
                D.contours.push(...clipCoast(cs, P.elev, P.W, P.H, 0.3)); // 全图级只用半分辨率线，粗步长足够
            });
        }
        pressureOverlays(K, P.W, D, fn => OVERLAY_TASKS.push(fn));
        // 国界与省界（逐类）
        const cw = Cv.W, chh = Cv.H, st = Cv.country, pv = Cv.province, nm = Cv.nominal;
        const cF = Cv.countryF, pF = Cv.provinceF, FW2 = P.W, iceAt = f => { const y = (f / FW2) | 0, x = f - y * FW2; return Cv.ice[(y >> 1) * cw + (x >> 1)]; };
        D.borders = {};
        // 国界、边疆线、省界：取自政区填色同一组界线曲线（edges.js，与历史时间线同一套算法），线与填色严丝合缝
        OVERLAY_TASKS.push(() => {
            const POL = R.political && R.political();
            if (!POL) {
                D.borders.country = boundaryLines(cF, P.W, P.H, (a, b) => a !== b && a >= 0 && b >= 0, 1, true);
                D.borders.frontier = boundaryLines(cF, P.W, P.H, (a, b, i, j) => a !== b && (a >= 0) !== (b >= 0) && a > -2 && b > -2 && !iceAt(i) && !iceAt(j), 1, true);
                D.borders.province = boundaryLines(pF, P.W, P.H, (a, b, i, j) => a !== b && a >= 0 && b >= 0 && cF[i] === cF[j], 1, true);
                return;
            }
            const C = POL.C, cOf = m => m >= 0 ? POL.topicOf(m) : -1, country = [], frontier = [], province = [];
            const soft = k => k >= 0 && Cv.countries[k] && Cv.countries[k].gradKm > 0; // 疆界松散的国家：与历史时间线一样，彼此之间、与部族之地之间不画硬线
            for (let k = 0; k < C.A.length; k++) {
                const a = C.A[k], b = C.B[k], ca = cOf(a), cb = cOf(b), o0 = C.off[k], o1 = C.off[k + 1];
                if (ca >= 0 && cb >= 0) {
                    if (ca !== cb) {
                        if (!(soft(ca) && soft(cb)))
                            country.push(C.pts.slice(o0, o1));
                    }
                    else if (a < 2000000 && b < 2000000)
                        province.push(C.pts.slice(o0, o1));
                    continue;
                }
                if ((ca >= 0) === (cb >= 0) || a === -4 || b === -4 || soft(ca) || soft(cb))
                    continue;
                const m = o0 + (((o1 - o0) >> 2) << 1), x = Math.floor(C.pts[m]), y = Math.min(P.H - 1, Math.max(0, Math.floor(C.pts[m + 1])));
                if (!iceAt(y * FW2 + ((x % FW2) + FW2) % FW2))
                    frontier.push(C.pts.slice(o0, o1));
            }
            Object.assign(D.borders, { country, frontier, province });
        });
        if (Cv.dejureF)
            OVERLAY_TASKS.push(() => {
                const dF = Cv.dejureF; // 法理疆界：头衔之间实线，法理与无法理之地之间虚线
                D.borders.dejure = boundaryLines(dF, P.W, P.H, (a, b) => a !== b && a >= 0 && b >= 0, 1, true);
                D.borders.dejureEdge = boundaryLines(dF, P.W, P.H, (a, b, i, j) => a !== b && (a >= 0) !== (b >= 0) && a > -2 && b > -2 && !iceAt(i) && !iceAt(j), 1, true);
            });
        if (Cv.dejureRootF)
            OVERLAY_TASKS.push(() => { D.borders.dejureRoot = boundaryLines(Cv.dejureRootF, P.W, P.H, (a, b) => a !== b && a >= 0 && b >= 0, 1, true); });
        OVERLAY_TASKS.push(() => { D.borders.claim = boundaryLines(nm, cw, chh, (a, b, i, j) => a !== b && Cv.land[i] && Cv.land[j] && (st[i] < 0 || st[j] < 0) && (a >= 0 || b >= 0), 2); });
        // 专题注记（逐类）
        const Z = D.zones = {};
        topicZones(P, Cl, Hy, Cv, Cv.riverNames, Z, fn => OVERLAY_TASKS.push(fn), false, nextWorld.cfg, nextWorld.soloSoil);
        scheduleOverlays();
        // 全精度 35 层等高线已改由栅格按设色地表逐像素描出（render.js），不再补算矢量线
        setTimeout(() => G.Noise.coastElev(1, 50, P.elev, P.W, P.H, 1, P.H / 2), 0); // 预热海岸距离场
    }
    // ---------- 球体自然地表：反照率 / 液态水遮罩 / 地形法线（供用户版球体着色器） ----------
    // 综合地图的符号场：每格高程、起伏（5×5 窗口内高差）、群系、植被覆盖、到水边的距离与标记位，主线程据此摆放山、林、草、沙符号
