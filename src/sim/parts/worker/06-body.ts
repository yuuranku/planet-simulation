    function handle(m: any, post: any) {
        if (m.importTask !== undefined) {
            const send = post;
            post = (message:Record<string,unknown>, transfers?:Transferable[]) => send({...message,importTask:m.importTask},transfers);
        }
        let prevCoastVersion: number | undefined;
        try {
            if (m.natureKey != null && (!boundNature || boundNature.key !== m.natureKey || boundNature.world !== world ||
                boundNature.current !== !!m.useCurrentNature || boundNature.config !== natureConfigKey(m.cfg))) {
                post({ type: m.type, id: m.id, needsTerrain: true });
                return;
            }
            if (m.bindNature) {
                const send = post;
                post = (message: any, buffers: any) => {
                    if (message.type === m.type && boundNature)
                        message.natureRef = { key: boundNature.key, current: boundNature.current };
                    send(message, buffers);
                };
            }
            // 编辑器的地形、湖泊、自然与人文预览都是作者画定的海岸（应用后按 terrainInput 渲染）：海岸不加 v2 扭曲，预览与应用一致
            if (/^creation(Terrain|LakePreview|RebuildTerrain|Nature|Relief|MagicPreview|Theme|Human|Transport|Cities|Suitability|Provinces|SeatScores)$/.test(m.type)) {
                // 预览用 v1 海岸，处理完（同步分支或抛错）恢复进入时的版本，避免污染在跑的 v2 后台任务
                prevCoastVersion = GWor.Noise.coastVersionOf ? GWor.Noise.coastVersionOf() : undefined;
                GWor.Noise.setCoastVersion(1);
            }
            if (m.type === 'generate' && m.earthReference && m.earthCacheKey) {
                const myEpoch = ++genEpoch;
                const key = '1703r9:' + m.earthCacheKey + ':' + m.earthReference.identity;
                const run = async () => {
                    if (myEpoch !== genEpoch)
                        return;
                    post({ type: 'progress', stage: '地球 · 读取本机存档', f: 0 });
                    const base = await GWor.EarthCache.read(key).catch(() => null);
                    if (myEpoch !== genEpoch)
                        return;
                    await generateWor(m.cfg, post, m.terrainRaster, m.creation, m.current, m.creationFull, m.earthReference, { key, base, epoch: myEpoch });
                };
                const task = GWor.navigator?.locks ? GWor.navigator.locks.request('planet-earth-generation', run) : run();
                task.catch((error: unknown) => {
                    if (myEpoch !== genEpoch)
                        return;
                    post({ type: 'error', id: m.id, requestType: 'generate', message: error instanceof Error ? error.message : String(error), stack: error instanceof Error ? String(error.stack || error.message) : String(error) });
                });
            }
            else if (m.type === 'generate') {
                // 普通世界完整快照：带创作底稿/手绘/当前编辑/魔法地形塑形的世界不走快照
                // （快照不保存 P，魔法地形塑形会改动 P.elev 且 reconcile 会原地裁剪 M），
                // 命中走 checkpoint.base 复用路径，未命中照常推演并在收尾存快照；读失败静默回退重算。
                const magicTerrain = !!(m.cfg?.magic?.enabled && m.cfg.magic.terrain);
                const snapshotUsable = m.snapshotSignature && !magicTerrain && !m.earthReference && !m.creation && !m.creationFull && !m.current && !m.terrainRaster && GWor.WorldSnapshot?.read;
                if (snapshotUsable) {
                    const myEpoch = ++genEpoch;
                    const run = async () => {
                        if (myEpoch !== genEpoch)
                            return;
                        post({ type: 'progress', stage: '世界 · 读取本机快照', f: 0 });
                        const base = await GWor.WorldSnapshot.read(m.snapshotSignature).catch(() => null);
                        if (myEpoch !== genEpoch)
                            return;
                        await generateWor(m.cfg, post, m.terrainRaster, m.creation, m.current, m.creationFull, m.earthReference, { key: m.snapshotSignature, base, epoch: myEpoch, snapshot: true });
                    };
                    run().catch((error: unknown) => {
                        if (myEpoch !== genEpoch)
                            return;
                        post({ type: 'error', id: m.id, requestType: 'generate', message: error instanceof Error ? error.message : String(error), stack: error instanceof Error ? String(error.stack || error.message) : String(error) });
                    });
                }
                else {
                    ++genEpoch;
                    generateWor(m.cfg, post, m.terrainRaster, m.creation, m.current, m.creationFull, m.earthReference);
                }
            }
            else if (m.type === 'soloReroll') {
                if (!world)
                    throw Error('当前没有打开的世界');
                const t0 = Date.now();
                const progress = (stage: string, f: number) => post({ type: 'progress', stage, f });
                const prevCfg = world.cfg, prevCount = prevCfg?.soloRolls?.[m.topic] | 0;
                try {
                    world.cfg = m.cfg;
                    applySoloTopic(world, m.topic, m.count | 0, progress);
                }
                catch (err: any) {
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
                const next = prepareCurrentWorld(world, m.input), renderer = GWor.Render.create(next);
                renderer.political();
                preparedCurrent = { base: world, next, renderer };
                post({ type: m.type, id: m.id });
            }
            else if (m.type === 'creationCommitCurrent') {
                if (!preparedCurrent || preparedCurrent.base !== world)
                    throw Error('人文修改已过期');
                const prior = world, next = preparedCurrent.next, renderer = preparedCurrent.renderer;
                preparedCurrent = null;
                // Both sides must have the same complete physical layers. A river
                // or terrain edit creates new field objects and forces a full publish.
                const reuse = m.hasGeography && next.P === prior.P && next.Hy === prior.Hy &&
                    next.K === prior.K && next.Cl === prior.Cl;
                publishWorld(next, post, m.type, m.id, renderer, reuse);
                rollbackCurrent = prior;
            }
            else if (m.type === 'creationConfirmCurrent') {
                rollbackCurrent = null;
                scheduleOverlays();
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
                if (!RWor)
                    throw Error('请先打开要编辑的地图');
                const water = brushLakes?.base === world && brushLakes?.key === m.lakeKey ? brushLakes : null;
                const pixels = RWor.renderTerrainPatch(m.req, m.patch, water);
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
                if (!RWor)
                    throw Error('当前没有打开的世界');
                const renderer = m.req.terrainKey ? terrainPreviews.get(m.req.terrainKey)?.renderer : RWor;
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
                if (!RWor)
                    throw new Error('当前没有打开的世界');
                const f = RWor.render(Object.assign({}, m.req, { field: 'height' }));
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
                const renderer = m.topic === 'pop' ? (preview?.renderer || RWor) : null;
                post({ type: 'probe', id: m.id, data: fields ? probe(m.gx, m.gy, m.season || 0, fields, m.wantBasin, renderer) : null });
            }
            else if (m.type === 'deepAtlas') {
                post({type:m.type,id:m.id,data:deepLayer(m.layerKind)});
            }
            else if (m.type === 'deepCityInput') {
                const input=GWor.CityInput.buildDeep(world,deepLayer(m.layerKind),m.idx,m.worldKey);
                post({type:m.type,id:m.id,data:input},input?GWor.CityInput.transfers(input):[]);
            }
            else if (m.type === 'regionInput') {
                const input = world ? GWor.CityInput.buildRegion(atlas, RWor, m.x, m.y, m.half) : null;
                post({ type: m.type, id: m.id, data: input }, input ? GWor.CityInput.transfers(input) : []);
            }
            else if (m.type === 'cityInput') {
                const input = world ? GWor.CityInput.build(atlas, RWor, m.idx, m.worldKey) : null;
                post({ type: 'cityInput', id: m.id, data: input }, input ? GWor.CityInput.transfers(input) : []);
            }
            else if (m.type === 'fortInput') {
                const input = world ? GWor.CityInput.buildFort(Number.isFinite(m.year) ? world : atlas, RWor, m.fortId, m.year, m.worldKey) : null;
                post({ type: 'fortInput', id: m.id, data: input }, input ? GWor.CityInput.transfers(input) : []);
            }
            else if (m.type === 'wonderInput') {
                const input = world ? GWor.CityInput.buildWonder(Number.isFinite(m.year) ? world : atlas, RWor, m.wonderId, m.year, m.worldKey) : null;
                post({ type: 'wonderInput', id: m.id, data: input }, input ? GWor.CityInput.transfers(input) : []);
            }
            else if (m.type === 'workInput') {
                const input = world ? GWor.CityInput.buildWork(Number.isFinite(m.year) ? world : atlas, RWor, m.workId, m.segIndex, m.year, m.worldKey) : null;
                post({ type: 'workInput', id: m.id, data: input }, input ? GWor.CityInput.transfers(input) : []);
            }
            else if (m.type === 'heritageInput') {
                const input = world ? GWor.CityInput.buildHeritage(atlas, RWor, m.heritageId, m.worldKey) : null;
                post({ type: 'heritageInput', id: m.id, data: input }, input ? GWor.CityInput.transfers(input) : []);
            }
            else if (m.type === 'naturalInput') {
                const input = world ? GWor.CityInput.buildNatural(atlas, RWor, m.naturalId, m.worldKey) : null;
                post({ type: 'naturalInput', id: m.id, data: input }, input ? GWor.CityInput.transfers(input) : []);
            }
            else if (m.type === 'fortSite')
                post({ type: 'fortSite', id: m.id, data: world ? GWor.CitySite.fortPayload(world, m.fortId, m.year) : null });
            else if (m.type === 'history') { // 历史时间线：按需推演一次，结果缓存在本世界上
                const source = world?.historySource || world;
                const pending = GWor.EarthCache?.history(source?.Hc?.Pol?.military);
                if (pending) {
                    waitingHistory.add(m.id);
                    pending.then(() => {
                        if (!waitingHistory.delete(m.id)) return;
                        if ((world?.historySource || world) === source) handle(m, post);
                        else post({ type: 'aborted', requestType: 'history', id: m.id });
                    }, (error: any) => {
                        if (waitingHistory.delete(m.id))
                            post({ type: 'error', requestType: 'history', id: m.id, message: String(error && error.message || error) });
                    });
                    return;
                }
                if (!world?.Hc)
                    post({ type: 'history', id: m.id, data: null });
                else {
                    if (!world.history) {
                        const past = source.historyCv ? { ...source, Cv: source.historyCv } : source;
                        world.history = GWor.History.run(past, (stage: any, f: any) => post({ type: 'histProgress', stage, f }), world.Cv);
                    }
                    if (world.historySource)
                        world.historySource.history = world.history;
                    const military = world.history.military;
                    if (!historyIds.has(world.history)) historyIds.set(world.history, m.id);
                    historyJobs.set(m.id, { military, fields: ['campaigns', 'armies'], field: 0, offset: 0 });
                    const historyWorld = world.historySource || world, lanes = world.history.lanes;
                    const views = riverLaneViews(historyWorld.Hy, lanes.filter((l: any) => l.kind === 'river').flatMap((l: any) => l.lines));
                    const visibleLanes = views.size ? lanes.map((l: any) => l.kind === 'river' ? { ...l, lines: l.lines.map((line: any) => views.get(line) || line) } : l) : lanes;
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
            else if (m.type === 'historyCancel') {
                waitingHistory.delete(m.id);
                historyJobs.delete(m.id);
            }
            else if (m.type === 'route')
                post({ type: 'route', id: m.id, data: world ? roadRoute(m.points, m.mode || 'walk', m.year) : null });
            else if (m.type === 'estimateWorldPack') {
                post({ type: 'estimateWorldPack', id: m.id, data: world ? estimateWorldPackSummary(world as Record<string, unknown>) : null });
            }
            else if (m.type === 'exportWorldPack') {
                if (!world) throw Error('当前没有打开的世界');
                if (!GWor.WorldPackage?.encodeFull || !GWor.WorldSnapshot) throw Error('完整世界数据包核心未加载');
                const reqId = m.id;
                const activeWorld = world as Record<string, unknown>;
                const meta = {
                    ...(m.meta as Record<string, unknown>),
                    includeTerrain: true,
                    onProgress: (stage: string, f: number) => post({ type: 'packProgress', id: reqId, stage, f }),
                };
                Promise.resolve(GWor.WorldPackage.encodeFull(activeWorld, meta, Array.isArray(m.cityLayouts) ? m.cityLayouts : [], GWor.WorldSnapshot, m.overlays))
                    .then((blob: Blob) => {
                        post({ type: 'exportWorldPack', id: reqId, blob });
                    }, (error: unknown) => {
                        post({
                            type: 'error', id: reqId, requestType: 'exportWorldPack',
                            message: error instanceof Error ? error.message : String(error),
                            stack: error instanceof Error ? String(error.stack || error.message) : String(error),
                        });
                    });
            }
            else if (m.type === 'decodeWorldPack') {
                if (!GWor.WorldPackage?.decodeFull || !GWor.WorldSnapshot) throw Error('完整世界数据包核心未加载');
                const reqId = m.id;
                if (!Number.isSafeInteger(reqId) || reqId < 1) throw Error('解码请求号无效');
                if (activeDecodeId !== null && !stagedPack) {
                    post({ type: 'error', id: activeDecodeId, requestType: 'decodeWorldPack', message: '解码已被新请求取代' });
                }
                stagedPack = null;
                activeDecodeId = reqId;
                Promise.resolve(GWor.WorldPackage.decodeFull(m.file, GWor.WorldSnapshot, {
                    engineVersion: typeof m.engineVersion === 'string' ? m.engineVersion : undefined,
                    rulesVersion: typeof m.rulesVersion === 'string' ? m.rulesVersion : undefined,
                    onProgress: (stage: string, f: number) => { if (reqId === activeDecodeId) post({ type: 'packProgress', id: reqId, stage, f }); },
                })).then((decoded: {
                    world: Record<string, unknown>;
                    cityLayouts: unknown[];
                    overlays: unknown;
                    manifest: unknown;
                    state: unknown;
                    assets: unknown[];
                    record: unknown;
                }) => {
                    if (activeDecodeId !== reqId) return;
                    const token = reqId;
                    const state = decoded.state as { codeMount?: { codeKey?: unknown } } | null;
                    stagedPack = { token, world: decoded.world, codeKey: state?.codeMount?.codeKey };
                    post({
                        type: 'decodeWorldPack',
                        id: reqId,
                        token,
                        manifest: decoded.manifest,
                        state: decoded.state,
                        record: decoded.record,
                        cityLayouts: decoded.cityLayouts,
                        overlays: decoded.overlays,
                        assets: decoded.assets,
                    });
                }, (error: unknown) => {
                    if (activeDecodeId !== reqId) return;
                    activeDecodeId = null;
                    post({
                        type: 'error', id: reqId, requestType: 'decodeWorldPack',
                        message: error instanceof Error ? error.message : String(error),
                        stack: error instanceof Error ? String(error.stack || error.message) : String(error),
                    });
                });
            }
            else if (m.type === 'commitWorldPack') {
                if (!stagedPack || activeDecodeId !== m.token || stagedPack.token !== m.token || stagedPack.codeKey !== m.cfg?.codeKey) throw Error('待装载的世界数据包已过期，请重新导入');
                activeDecodeId = null;
                const packedWorld = stagedPack.world;
                stagedPack = null;
                const cfg = m.cfg as Record<string, unknown>;
                const earthReference = m.earthReference as Record<string, unknown> | undefined;
                const terrainRaster = m.terrainRaster as Record<string, unknown> | undefined;
                const prevPackCoastV = GWor.Noise.coastVersionOf ? GWor.Noise.coastVersionOf() : undefined;
                const targetCoastV = earthReference || cfg['terrainInput'] ? 1 : cfg['terrainV'];
                let packPublished = false;
                try {
                    ++genEpoch;
                    editorNature = null;
                    boundNature = null;
                    abortStripJobs();
                    GWor.Noise.setCoastVersion(targetCoastV);
                    post({ type: 'progress', stage: '数据包 · 绑定图层与准备渲染', f: 0.92 });
                    const nextWorld = hydrateWorldPack(packedWorld, cfg, earthReference, terrainRaster);
                    publishWorld(nextWorld, post, 'ready');
                    packPublished = true;
                    post({ type: 'commitWorldPack', id: m.id });
                    // 等待首帧瓦片与覆盖层补算空闲后再异步写入本机快照库，避免抢占首帧出图
                    const snapshotSignature = typeof m.snapshotSignature === 'string' ? m.snapshotSignature : '';
                    const earthCacheKey = typeof m.earthCacheKey === 'string' ? m.earthCacheKey : '';
                    let pendingSave: (() => Promise<unknown>) | null = null;
                    if (earthReference && earthCacheKey && GWor.EarthCache?.save) {
                        const earthIdentity = String((earthReference as { identity?: unknown }).identity || '');
                        if (earthIdentity) {
                            const key = '1703r9:' + earthCacheKey + ':' + earthIdentity;
                            pendingSave = () => GWor.EarthCache.save(key, nextWorld);
                        }
                    } else if (snapshotSignature && GWor.WorldSnapshot?.save) {
                        const magicCfg = cfg['magic'] as { enabled?: boolean; terrain?: boolean } | undefined;
                        if (!(magicCfg?.enabled && magicCfg.terrain) && !cfg['terrainInput'] && !cfg['creation'] && !cfg['humanEdit']) {
                            pendingSave = () => GWor.WorldSnapshot.save(snapshotSignature, nextWorld);
                        }
                    }
                    if (pendingSave) {
                        const runSave = pendingSave;
                        const scheduleSnapshotSave = (delayMs: number): void => {
                            packSnapshotTimer = setTimeout(() => {
                                packSnapshotTimer = null;
                                if (world !== nextWorld) return;
                                if (STRIP_JOBS.size > 0 || OVERLAY_TASKS.length > 0) {
                                    scheduleSnapshotSave(1000);
                                    return;
                                }
                                runSave().catch(() => {});
                            }, delayMs);
                        };
                        pendingPackCache = {token:m.token,publish:()=>scheduleSnapshotSave(2000)};
                    }
                } finally {
                    if (!packPublished && prevPackCoastV !== undefined) {
                        GWor.Noise.setCoastVersion(prevPackCoastV);
                    }
                }
            }
            else if (m.type === 'confirmWorldPack') {
                if (pendingPackCache && pendingPackCache.token === m.token) {
                    pendingPackCache.publish();
                    pendingPackCache = null;
                }
            }
            else if (m.type === 'discardWorldPack') {
                if (pendingPackCache?.token === m.token) pendingPackCache = null;
                if (activeDecodeId !== null && m.token === activeDecodeId) {
                    if (!stagedPack) post({ type: 'error', id: activeDecodeId, requestType: 'decodeWorldPack', message: '解码已取消' });
                    activeDecodeId = null;
                    stagedPack = null;
                }
                post({ type: 'discardWorldPack', id: m.id });
            }
            else if (m.type === 'personGenerate') {
                if (!world || !world.history)
                    throw Error('请先载入该世界已有历史。');
                const person = GWor.Life.generate(world.history, world.cfg, m.request, GWor.Navigation.historyRouter(world.historySource || world));
                GWor.Life.validateRecord(person, m.request.worldKey);
                post({ type: 'personGenerate', id: m.id, data: person });
            }
            else throw Error('未知推演请求：' + m.type);
            if (prevCoastVersion !== undefined)
                GWor.Noise.setCoastVersion(prevCoastVersion);
        }
        catch (err) {
            if (prevCoastVersion !== undefined)
                GWor.Noise.setCoastVersion(prevCoastVersion);
            if (m.type === 'history' || m.type === 'historyNext')
                historyJobs.delete(m.id);
            const failure: Record<string, unknown> = { type: 'error', id: m.id, requestType: m.type === 'historyNext' ? 'history' : m.type, message: err instanceof Error ? err.message : String(err && (err as { message?: unknown }).message || err), stack: err instanceof Error ? String(err.stack || err.message) : String(err && (err as { stack?: unknown }).stack || err) };
            if (typeof err === 'object' && err && 'provinceSeat' in err && err.provinceSeat)
                failure['provinceSeat'] = err.provinceSeat;
            post(failure);
        }
    }
