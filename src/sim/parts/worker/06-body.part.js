    function handle(m, post) {
        try {
            if (m.natureKey != null && (!boundNature || boundNature.key !== m.natureKey || boundNature.world !== world ||
                boundNature.current !== !!m.useCurrentNature || boundNature.config !== natureConfigKey(m.cfg))) {
                post({ type: m.type, id: m.id, needsTerrain: true });
                return;
            }
            if (m.bindNature) {
                const send = post;
                post = (message, buffers) => {
                    if (message.type === m.type && boundNature)
                        message.natureRef = { key: boundNature.key, current: boundNature.current };
                    send(message, buffers);
                };
            }
            // 编辑器的地形、湖泊与自然预览都是作者画定的海岸（应用后按 terrainInput 渲染）：海岸不加 v2 扭曲，预览与应用一致
            if (/^creation(Terrain|LakePreview|RebuildTerrain|Nature|Relief)$/.test(m.type))
                G.Noise.setCoastVersion(1);
            if (m.type === 'generate' && m.earthReference && m.earthCacheKey) {
                const key = RESOURCE_BUILD + ':' + m.earthCacheKey + ':' + m.earthReference.identity;
                const run = async () => {
                    post({ type: 'progress', stage: '地球 · 读取本机存档', f: 0 });
                    const base = await G.EarthCache.read(key).catch(() => null);
                    await generate(m.cfg, post, m.terrainRaster, m.creation, m.current, m.creationFull, m.earthReference, { key, base });
                };
                const task = G.navigator?.locks ? G.navigator.locks.request('planet-earth-generation', run) : run();
                task.catch(error => post({ type: 'error', requestType: 'generate', message: error.message, stack: error.stack }));
            }
            else if (m.type === 'generate')
                generate(m.cfg, post, m.terrainRaster, m.creation, m.current, m.creationFull, m.earthReference);
            else if (m.type === 'soloReroll') {
                if (!world)
                    throw Error('当前没有打开的世界');
                const t0 = Date.now();
                const progress = (stage, f) => post({ type: 'progress', stage, f });
                const prevCfg = world.cfg, prevCount = prevCfg?.soloRolls?.[m.topic] | 0;
                try {
                    world.cfg = m.cfg;
                    applySoloTopic(world, m.topic, m.count | 0, progress);
                }
                catch (err) {
                    // 没算完就放回这张图原来的那一版，世界保持原样
                    world.cfg = prevCfg;
                    restoreSoloBackup(world, m.topic);
                    if (prevCount > 0)
                        applySoloTopic(world, m.topic, prevCount, null);
                    throw err;
                }
                world.generationMs = Date.now() - t0;
                progress('地图 · 准备图层与渲染', 0.99);
                publishWorld(world, post, 'ready');
            }
            else if (m.type === 'creationPrepareCurrent') {
                if (!world)
                    throw Error('当前没有打开的世界');
                if (preparedCurrent || rollbackCurrent)
                    throw Error('已有待完成的修改');
                const next = prepareCurrentWorld(world, m.input), renderer = G.Render.create(next);
                renderer.political();
                preparedCurrent = { base: world, next, renderer };
                post({ type: m.type, id: m.id });
            }
            else if (m.type === 'creationCommitCurrent') {
                if (!preparedCurrent || preparedCurrent.base !== world)
                    throw Error('人文修改已过期');
                const prior = world, next = preparedCurrent.next, renderer = preparedCurrent.renderer;
                preparedCurrent = null;
                publishWorld(next, post, m.type, m.id, renderer);
                rollbackCurrent = prior;
            }
            else if (m.type === 'creationConfirmCurrent') {
                rollbackCurrent = null;
                preparedCurrent = null;
                post({ type: m.type, id: m.id });
            }
            else if (m.type === 'creationRollbackCurrent') {
                preparedCurrent = null;
                if (!rollbackCurrent)
                    throw Error('没有可撤回的人文提交');
                const prior = rollbackCurrent;
                rollbackCurrent = null;
                publishWorld(prior, post, m.type, m.id);
            }
            else if (m.type === 'creationCancelCurrent') {
                preparedCurrent = null;
                post({ type: m.type, id: m.id });
            }
            else if (m.type === 'creationTerrain')
                creationTerrain(m, post);
            else if (m.type === 'creationLakePreview')
                creationLakePreview(m, post);
            else if (m.type === 'creationRebuildTerrain')
                creationRebuildTerrain(m, post);
            else if (m.type === 'creationRenderBrush') {
                if (!R)
                    throw Error('请先打开要编辑的地图');
                const water = brushLakes?.base === world && brushLakes?.key === m.lakeKey ? brushLakes : null;
                const pixels = R.renderTerrainPatch(m.req, m.patch, water);
                post({ type: m.type, id: m.id, data: pixels || { empty: true } }, pixels ? [pixels.buffer] : []);
            }
            else if (m.type === 'creationClearTerrain') {
                terrainPreviews.delete(m.key);
                if (m.close) {
                    brushLakes = null;
                    editorNature = null;
                    boundNature = null;
                }
                post({ type: m.type, id: m.id });
            }
            else if (m.type === 'creationMagicPreview') {
                const {P,M,Hy}=editorNatureFields(m,()=>{});
                post({type:m.type,id:m.id,data:{elev:P.elev,lakes:Hy.lake,sites:editorMagicSites({P,M}),zone:M?.surface?.zone,
                    strength:M?.surface?.strength,
                    rivers:Hy.riversView ||= riversForView(P,Hy),selection:P.ancientSelection}});
            }
            else if (m.type === 'creationNature')
                creationNature(m, post);
            else if (m.type === 'creationExport')
                creationExport(m, post);
            else if (m.type === 'creationRelief')
                creationRelief(m, post);
            else if (m.type === 'creationTheme')
                creationTheme(m, post);
            else if (['creationHuman', 'creationTransport', 'creationCities', 'creationSuitability', 'creationProvinces', 'creationSeatScores'].includes(m.type))
                creationHuman(m, post);
            else if (m.type === 'render') {
                if (!R)
                    return;
                const renderer = m.req.terrainKey ? terrainPreviews.get(m.req.terrainKey)?.renderer : R;
                if (!renderer)
                    throw new Error('地形预览已更新');
                if (m.req.overview || (m.req.strips && m.req.s > 0 && m.req.s < 0.9)) {
                    STRIP_JOBS.set(m.id, { id: m.id, req: m.req, renderer, post, previewed: m.req.overview ? !m.req.firstFrame : !!m.req.nativeBands, row: 0 });
                    scheduleStrips();
                }
                else {
                    const buf = renderer.render(m.req);
                    const mask = buf.surfaceMask;
                    post({ type: 'frame', id: m.id, req: m.req, buf, mask }, mask ? [buf.buffer, mask.buffer] : [buf.buffer]);
                }
            }
            else if (m.type === 'exportHeight') { // 导出：按带取高程场（与地图同一张地表）
                if (!R)
                    throw new Error('当前没有打开的世界');
                const f = R.render(Object.assign({}, m.req, { field: 'height' }));
                post({ type: m.type, id: m.id, data: f }, [f.height.buffer, f.lake.buffer]);
            }
            else if (m.type === 'cancelRender') {
                const j = STRIP_JOBS.get(m.id);
                if (j) {
                    j.cancelled = true;
                    STRIP_JOBS.delete(m.id);
                }
            }
            else if (m.type === 'compoFields') {
                const fields = m.terrainKey ? terrainPreviews.get(m.terrainKey)?.previewWorld : world;
                const f = fields ? compoFields(fields) : null;
                post({ type: 'compoFields', id: m.id, data: f }, f ? [f.ev.buffer, f.rg.buffer, f.bi.buffer, f.vg.buffer, f.fl.buffer, f.sd.buffer, f.rd.buffer, ...(f.magicStrength ? [f.magicStrength.buffer] : [])] : []);
            }
            else if (m.type === 'globeAssets') {
                const a = globeAssets(m.w, m.h);
                post({ type: 'globeAssets', id: m.id, ...a }, [a.albedo.buffer, a.water.buffer, a.relief.buffer]);
            }
            else if (m.type === 'probe') {
                const preview = m.terrainKey ? terrainPreviews.get(m.terrainKey) : null;
                const fields = m.terrainKey ? preview?.previewWorld : world;
                const renderer = m.topic === 'pop' ? (preview?.renderer || R) : null;
                post({ type: 'probe', id: m.id, data: fields ? probe(m.gx, m.gy, m.season || 0, fields, m.wantBasin, renderer) : null });
            }
            else if (m.type === 'deepAtlas') {
                post({type:m.type,id:m.id,data:deepLayer(m.layerKind)});
            }
            else if (m.type === 'deepCityInput') {
                const input=G.CityInput.buildDeep(world,deepLayer(m.layerKind),m.idx,m.worldKey);
                post({type:m.type,id:m.id,data:input},input?G.CityInput.transfers(input):[]);
            }
            else if (m.type === 'regionInput') {
                const input = world ? G.CityInput.buildRegion(atlas, R, m.x, m.y, m.half) : null;
                post({ type: m.type, id: m.id, data: input }, input ? G.CityInput.transfers(input) : []);
            }
            else if (m.type === 'cityInput') {
                const input = world ? G.CityInput.build(atlas, R, m.idx, m.worldKey) : null;
                post({ type: 'cityInput', id: m.id, data: input }, input ? G.CityInput.transfers(input) : []);
            }
            else if (m.type === 'fortInput') {
                const input = world ? G.CityInput.buildFort(Number.isFinite(m.year) ? world : atlas, R, m.fortId, m.year, m.worldKey) : null;
                post({ type: 'fortInput', id: m.id, data: input }, input ? G.CityInput.transfers(input) : []);
            }
            else if (m.type === 'wonderInput') {
                const input = world ? G.CityInput.buildWonder(world, R, m.wonderId, m.year, m.worldKey) : null;
                post({ type: 'wonderInput', id: m.id, data: input }, input ? G.CityInput.transfers(input) : []);
            }
            else if (m.type === 'workInput') {
                const input = world ? G.CityInput.buildWork(world, R, m.workId, m.segIndex, m.year, m.worldKey) : null;
                post({ type: 'workInput', id: m.id, data: input }, input ? G.CityInput.transfers(input) : []);
            }
            else if (m.type === 'heritageInput') {
                const input = world ? G.CityInput.buildHeritage(atlas, R, m.heritageId, m.worldKey) : null;
                post({ type: 'heritageInput', id: m.id, data: input }, input ? G.CityInput.transfers(input) : []);
            }
            else if (m.type === 'naturalInput') {
                const input = world ? G.CityInput.buildNatural(atlas, R, m.naturalId, m.worldKey) : null;
                post({ type: 'naturalInput', id: m.id, data: input }, input ? G.CityInput.transfers(input) : []);
            }
            else if (m.type === 'fortSite')
                post({ type: 'fortSite', id: m.id, data: world ? G.CitySite.fortPayload(world, m.fortId, m.year) : null });
            else if (m.type === 'history') { // 历史时间线：按需推演一次，结果缓存在本世界上
                const source = world?.historySource || world;
                const pending = G.EarthCache?.history(source?.Hc?.Pol?.military);
                if (pending) {
                    pending.then(() => {
                        if ((world?.historySource || world) === source) handle(m, post);
                    }, error => post({ type: 'error', requestType: 'history', id: m.id, message: error.message }));
                    return;
                }
                if (!world?.Hc)
                    post({ type: 'history', id: m.id, data: null });
                else {
                    if (!world.history) {
                        const past = source.historyCv ? { ...source, Cv: source.historyCv } : source;
                        world.history = G.History.run(past, (stage, f) => post({ type: 'histProgress', stage, f }), world.Cv);
                    }
                    if (world.historySource)
                        world.historySource.history = world.history;
                    const military = world.history.military;
                    if (!historyIds.has(world.history)) historyIds.set(world.history, m.id);
                    historyJobs.set(m.id, { military, fields: ['campaigns', 'armies'], field: 0, offset: 0 });
                    const historyWorld = world.historySource || world, lanes = world.history.lanes;
                    const views = riverLaneViews(historyWorld.Hy, lanes.filter(l => l.kind === 'river').flatMap(l => l.lines));
                    const visibleLanes = views.size ? lanes.map(l => l.kind === 'river' ? { ...l, lines: l.lines.map(line => views.get(line) || line) } : l) : lanes;
                    post({ type: 'historyStart', id: m.id, data: { ...world.history, lanes: visibleLanes, military: { ...military, historyId: historyIds.get(world.history), campaigns: [], effects: undefined, armies: [] } } });
                }
            }
            else if (m.type === 'historyCampaign') {
                const H = world?.history;
                if (!H || !historyIds.has(H) || historyIds.get(H) !== m.historyId)
                    throw Error('世界已切换，请重新打开历史。');
                const report = H.military.campaigns[Number(m.campaignId.slice(9))];
                if (!report || report.id !== m.campaignId) throw Error('未找到这场战役。');
                post({ type: 'historyCampaign', id: m.id, data: report });
            }
            else if (m.type === 'historyNext')
                sendHistoryBatch(m.id, post);
            else if (m.type === 'historyCancel')
                historyJobs.delete(m.id);
            else if (m.type === 'route')
                post({ type: 'route', id: m.id, data: world ? roadRoute(m.points, m.mode || 'walk', m.year) : null });
            else if (m.type === 'personGenerate') {
                if (!world || !world.history)
                    throw Error('请先载入该世界已有历史。');
                const person = G.Life.generate(world.history, world.cfg, m.request, G.Navigation.historyRouter(world.historySource || world));
                G.Life.validateRecord(person, m.request.worldKey);
                post({ type: 'personGenerate', id: m.id, data: person });
            }
        }
        catch (err) {
            if (m.type === 'history' || m.type === 'historyNext')
                historyJobs.delete(m.id);
            const failure = { type: 'error', id: m.id, requestType: m.type === 'historyNext' ? 'history' : m.type, message: String(err && err.message || err), stack: String(err && err.stack || err) };
            if (err?.provinceSeat)
                failure.provinceSeat = err.provinceSeat;
            post(failure);
        }
    }
