    // 主线程与单线程 shim 共用的请求。按 type 区分载荷，扩展专题时不借用其他专题的参数。
    type WorkerConfigWor = StageConfigWor & Record<string, unknown> & {codeKey?: string};
    type GenerationFieldsWor = {
        cfg: WorkerConfigWor; snapshotSignature?: string; earthSignature?: string;
        earthReference?: Record<string, unknown> & {identity: string};
        terrainRaster?: Record<string, unknown>; creation?: unknown; current?: unknown; creationFull?: unknown;
    };
    type RequestWor = { id: number; importTask?: unknown; bindNature?: boolean; natureKey?: string;
        useCurrentNature?: boolean; cfg?: WorkerConfigWor; base?: object; physicalElev?: Float32Array; previewKey?: number } & (
        | { type:'snapshotPort'; port:unknown }
        | { type:'snapshotDirectory'; directory:string | null; layoutV2:boolean }
        | { type:'snapshotReadOnly'; readOnly:boolean }
        | ({ type:'generate' } & GenerationFieldsWor)
        | { type:'soloReroll'; topic:string; count:number; cfg:WorkerConfigWor }
        | { type:'copySoloHistory'; worldGen:number; fromSignature:string; signature:string; keepSource:boolean }
        | { type:'creationPrepareCurrent'; input:unknown }
        | { type:'creationCommitCurrent'; hasGeography?:boolean }
        | { type:'creationConfirmCurrent'; fromSignature?:string; signature?:string }
        | { type:'creationRollbackCurrent'|'creationCancelCurrent'|'creationTerrain'|
            'creationLakePreview'|'creationRebuildTerrain'|'creationMagicPreview'|'creationNature'|'creationExport'|
            'creationRelief'|'creationTheme'|'creationHuman'|'creationTransport'|'creationCities'|
            'creationSuitability'|'creationProvinces'|'creationSeatScores' }
        | { type:'creationRenderBrush'; lakeKey:unknown; patch:unknown; req:StripRenderReq }
        | { type:'creationClearTerrain'; key:string; close?:boolean }
        | { type:'render'|'exportHeight'; req:StripRenderReq & {terrainKey?:string; strips?:boolean} }
        | { type:'cancelRender'|'history'|'historyNext'|'historyCancel'|'estimateWorldPack' }
        | { type:'compoFields'; terrainKey?:string }
        | { type:'globeAssets'; w:number; h:number }
        | ({ type:'tradeMap' } & TradeSelection)
        | { type:'productionRanking'; product:string }
        | ({ type:'distributionLabels'; topic:string } & DistributionView)
        | ({ type:'probe'; gx:number; gy:number; topic?:string; season?:number; terrainKey?:string;
            wantBasin?:boolean; wantResources?:boolean; focusResource?:string } & DistributionView)
        | { type:'deepAtlas'; layerKind:string }
        | { type:'deepCityInput'|'deepSiteInput'; layerKind:string; idx:number; worldKey:string; year?:number }
        | { type:'regionInput'; x:number; y:number; half:number }
        | { type:'cityInput'; idx:number; worldKey:string; year?:number }
        | { type:'fortInput'|'fortSite'; fortId:number; worldKey?:string; year?:number }
        | { type:'wonderInput'; wonderId:number; worldKey:string; year?:number }
        | { type:'workInput'; workId:number; segIndex:number; worldKey:string; year?:number }
        | { type:'heritageInput'; heritageId:number; worldKey:string }
        | { type:'naturalInput'; naturalId:number; worldKey:string }
        | { type:'historyCampaign'; historyId:number; campaignId:string }
        | { type:'route'; layerKind?:string; points:Parameters<typeof roadRoute>[0]; mode?:string; year?:number; departureMonth?:number }
        | { type:'exportWorldPack'; meta:Record<string, unknown>; cityLayouts?:unknown[]; overlays?:unknown }
        | { type:'decodeWorldPack'; file:unknown; engineVersion?:string; rulesVersion?:string }
        | ({ type:'commitWorldPack'; token:number } & GenerationFieldsWor)
        | { type:'cacheImportedWorld'; worldGen:number; snapshotSignature?:string; earthSignature?:string }
        | { type:'discardWorldPack'; token:number }
        | { type:'personGenerate'; request:{worldKey:string;layer?:'cave'|'seabed'} }
    );
    function isWorkerRequestWor(input: unknown): input is RequestWor {
        return !!input && typeof input === 'object' && 'type' in input && typeof input.type === 'string' &&
            (input.type !== 'productionRanking' || ('product' in input && typeof input.product === 'string'));
    }
    type PostWor = (reply: Record<string, unknown>, transfer?: Transferable[]) => void;
    let savingImportedBase: { owner: object; done: Promise<unknown> } | undefined;
    function flushImportedBase() {
        if (!packSnapshotTimer) return;
        clearTimeout(packSnapshotTimer.id);
        packSnapshotTimer.run();
        packSnapshotTimer = null;
    }
    function beginGenerationWor(m: GenerationFieldsWor, post: PostWor, epoch: number, checkpoint?: GenerateCheckpoint) {
        const run = () => {
            if (epoch !== genEpoch) return;
            return generateWor(m.cfg, post, m.terrainRaster, m.creation, m.current, m.creationFull, m.earthReference, checkpoint);
        };
        return checkpoint?.base ? run() : withHistoryWorkers(m.cfg, run);
    }
    function withHistoryWorkers(cfg: WorkerConfigWor, run: () => void | Promise<void>) {
        const items = cfg['resourceLibraries'];
        return inWorker && Array.isArray(items) && items.length
            ? MarketWorkers.withPool(RESOURCE_BUILD, Number(cfg['W']), run) : run();
    }
    function handle(m: unknown, post: PostWor) {
        if (!isWorkerRequestWor(m)) {
            const raw = m && typeof m === 'object' ? (m as Record<string, unknown>) : null;
            const id = raw && typeof raw['id'] === 'number' ? raw['id'] : undefined;
            const reqType = raw && typeof raw['type'] === 'string' ? raw['type'] : undefined;
            post({ type: 'error', id, requestType: reqType, message: '推演请求格式无效', stack: '推演请求格式无效' });
            return;
        }
        const requestType: string = m.type;
        if (m.type === 'snapshotPort') {
            if (m.port instanceof MessagePort) GWor.WorldSnapshot.bindPort(m.port);
            return;
        }
        if (m.type === 'snapshotDirectory') {
            GWor.WorldSnapshot.setDirectory(m.directory, m.layoutV2);
            return;
        }
        if (m.type === 'snapshotReadOnly') {
            GWor.WorldSnapshot.setReadOnly(!!m.readOnly);
            return;
        }
        if (m.importTask !== undefined) {
            const send = post;
            post = (message:Record<string,unknown>, transfers?:Transferable[]) => send({...message,importTask:m.importTask},transfers);
        }
        const generationError = (epoch: number) => (error: unknown) => {
            if (epoch !== genEpoch) return;
            const message = error instanceof Error ? error.message : String(error);
            post({ type: 'error', id: m.id, requestType: 'generate', message,
                stack: error instanceof Error ? String(error.stack || message) : message });
        };
        const requestError = (err: unknown) => {
            if (m.type === 'history' || m.type === 'historyNext')
                historyJobs.delete(m.id);
            if (m.type === 'decodeWorldPack' && m.id === activeDecodeId) {
                activeDecodeId = null;
                stagedPack = null;
            }
            const failure: Record<string, unknown> = { type: 'error', id: m.id, requestType: m.type === 'historyNext' ? 'history' : m.type, message: err instanceof Error ? err.message : String(err && (err as { message?: unknown }).message || err), stack: err instanceof Error ? String(err.stack || err.message) : String(err && (err as { stack?: unknown }).stack || err) };
            if (typeof err === 'object' && err && 'provinceSeat' in err && err.provinceSeat)
                failure['provinceSeat'] = err.provinceSeat;
            post(failure);
        };
        let prevCoastVersion: number | undefined;
        try {
            if (m.natureKey != null && (!boundNature || boundNature.key !== m.natureKey || boundNature.world !== world ||
                boundNature.current !== !!m.useCurrentNature || boundNature.config !== natureConfigKey(m.cfg))) {
                post({ type: m.type, id: m.id, needsTerrain: true });
                return;
            }
            if (m.bindNature) {
                const send = post;
                post = (message: Record<string,unknown>, buffers?: Transferable[]) => {
                    if (message['type'] === m.type && boundNature)
                        message['natureRef'] = { key: boundNature.key, current: boundNature.current };
                    send(message, buffers);
                };
            }
            // 空白底稿、实测和导入图保留画定的海岸。修改程序地形时，河口、城址应与重开时沿用同一海岸规则。
            if (/^creation(Terrain|LakePreview|RebuildTerrain|Nature|Relief|MagicPreview|Theme|Human|Transport|Cities|Suitability|Provinces|SeatScores)$/.test(m.type)) {
                const linked = m.base || m.useCurrentNature || m.physicalElev || m.previewKey;
                const cfg = linked && world?.cfg;
                const version = m.natureKey != null && boundNature ? boundNature.coastVersion
                    : cfg && !cfg.earthReference && !cfg.terrainInput ? cfg.terrainV : 1;
                prevCoastVersion = GWor.Noise.coastVersionOf();
                GWor.Noise.setCoastVersion(version);
            }
            if (m.type === 'generate' && m.earthReference && m.earthSignature) {
                const myEpoch = ++genEpoch;
                const key = m.earthSignature;
                const run = async () => {
                    if (myEpoch !== genEpoch)
                        return;
                    post({ type: 'progress', stage: '地球 · 读取本机存档', f: 0 });
                    const base = await GWor.EarthCache.read(key).catch(() => null);
                    if (myEpoch !== genEpoch)
                        return;
                    await beginGenerationWor(m, post, myEpoch, { key, base, epoch: myEpoch });
                };
                const task = GWor.navigator?.locks ? GWor.navigator.locks.request('planet-earth-generation', run) : run();
                task.catch(generationError(myEpoch));
            }
            else if (m.type === 'generate') {
                // 程序世界的魔法快照保存塑形前后两套高程。外部地形仍以给定的原图为准。
                const magicTerrain = !!(m.cfg?.magic?.enabled && m.cfg.magic.terrain);
                const signature = m.snapshotSignature;
                const ordinary = !m.creation && !m.creationFull && (m.cfg?.['terrainInput']
                    ? !!m.terrainRaster?.['gray'] && !m.cfg['creationTerrain'] && !m.current
                    : !m.terrainRaster);
                const publishedDraft = m.creation && m.creationFull && m.terrainRaster && signature?.includes('|creation=');
                const snapshotUsable = signature && (ordinary || publishedDraft) && !(magicTerrain && m.terrainRaster) && !m.earthReference &&
                    !!m.current === signature.endsWith('|pre-edit=1') && GWor.WorldSnapshot?.read;
                if (snapshotUsable) {
                    const myEpoch = ++genEpoch;
                    const run = async () => {
                        if (myEpoch !== genEpoch)
                            return;
                        post({ type: 'progress', stage: '世界 · 读取本机快照', f: 0 });
                        const base = await GWor.WorldSnapshot.read(signature).catch(() => null);
                        if (myEpoch !== genEpoch)
                            return;
                        await beginGenerationWor(m, post, myEpoch, { key: signature, base, epoch: myEpoch, snapshot: true });
                    };
                    run().catch(generationError(myEpoch));
                }
                else {
                    const myEpoch = ++genEpoch;
                    beginGenerationWor(m, post, myEpoch)?.catch(generationError(myEpoch));
                }
            }
            else if (m.type === 'soloReroll') {
                if (!world)
                    throw Error('当前没有打开的世界');
                const t0 = Date.now();
                const progress = (stage: string, f: number) => post({ type: 'progress', stage, f });
                if (m.topic === 'geology' && (world.geoEdits?.geoRockVal.some(Boolean) || world.geoEdits?.geoOreGrade.some(Boolean)))
                    throw Error('手绘岩性与矿藏已锁定');
                // 单图重摇会原地改图。刚导入的底稿若仍在压缩，必须先让它完成。
                flushImportedBase();
                if (savingImportedBase && savingImportedBase.owner === world) {
                    const generation = worldGen;
                    savingImportedBase.done.then(() => {
                        if (generation === worldGen) handle(m, post);
                    });
                    return;
                }
                // 只保存这次会替换的字段引用。计算、准备图层或复制回执失败时可直接恢复，无需再推演一次。
                const undo: (() => void)[] = [];
                const remember = (owner: Record<string, unknown>, keys: string[]) => {
                    for (const key of keys) {
                        const prev = Object.getOwnPropertyDescriptor(owner, key);
                        undo.push(() => {
                            if (prev) Object.defineProperty(owner, key, prev);
                            else delete owner[key];
                        });
                    }
                };
                remember(world, ['cfg', 'generationMs', 'history', '_soloBackup', '_soloGeoOverlay']);
                if (world.historySource) remember(world.historySource, ['history']);
                if (world._soloBackup) remember(world._soloBackup, [m.topic]);
                if (!['plates', 'geology', 'hazard'].includes(m.topic))
                    for (const [owner, keys] of soloFields(world, m.topic)) remember(owner, keys);
                try {
                    world.cfg = { ...m.cfg, geoEditRev: world.Geo.rev };
                    applySoloTopic(world, m.topic, m.count | 0, progress);
                    world.generationMs = Date.now() - t0;
                    progress('地图 · 准备图层与渲染', 0.99);
                    publishWorld(world, post, 'ready');
                }
                catch (err: unknown) {
                    for (const restore of undo) restore();
                    throw err;
                }
            }
            else if (m.type === 'creationPrepareCurrent') {
                if (!world)
                    throw Error('当前没有打开的世界');
                if (preparedCurrent || rollbackCurrent)
                    throw Error('已有待完成的修改');
                // 导入后直接应用编辑时，先让原图进入快照写入队列，确认保存后才能沿用其历史。
                flushImportedBase();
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
                    next.K === prior.K && next.Cl === prior.Cl && next.Geo === prior.Geo && next.Geo?.rev === prior.Geo?.rev &&
                    next.cfg.geoEditRev === prior.cfg.geoEditRev;
                publishWorld(next, post, m.type, m.id, renderer, reuse);
                rollbackCurrent = prior;
            }
            else if (m.type === 'creationConfirmCurrent' || m.type === 'copySoloHistory') {
                const done = () => post({ type: m.type, id: m.id });
                if (m.type === 'creationConfirmCurrent') {
                    rollbackCurrent = null;
                    scheduleOverlays();
                    preparedCurrent = null;
                } else if (m.worldGen !== worldGen) return done();
                if (m.fromSignature && m.signature && GWor.WorldSnapshot?.copyHistory) {
                    // 只转存已提交的底稿。无法复用时下次打开再重算，保存结果仍有效。
                    const solo = m.type === 'copySoloHistory' ? { keepSource: m.keepSource } : undefined;
                    GWor.WorldSnapshot.copyHistory(m.fromSignature, m.signature, world?.Hc?.Pol?.military, solo)
                        .catch((err: unknown) => console.warn('未能复用历史快照', err)).then(done);
                } else done();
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
                creationHuman(m, post)?.catch(requestError);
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
                if (!world) throw new Error('当前没有打开的世界');
                const a = globeAssets(m.w, m.h);
                post({ type: 'globeAssets', id: m.id, ...a }, [a.albedo.buffer, a.water.buffer, a.relief.buffer]);
            }
            else if (m.type === 'tradeMap') {
                post({type:m.type,id:m.id,data:world ? TradeAtlas.display(world,m) : undefined});
            }
            else if (m.type === 'productionRanking') {
                const data = world ? productionRanking(world, m.product) : undefined;
                post({ type: m.type, id: m.id, data });
            }
            else if (m.type === 'distributionLabels') {
                const zones = world ? GWor.DistributionLabels.zones(world, m) : [];
                post({ type: m.type, id: m.id, zones });
            }
            else if (m.type === 'probe') {
                const preview = m.terrainKey ? terrainPreviews.get(m.terrainKey) : null;
                const fields = m.terrainKey ? preview?.previewWorld : world;
                const renderer = m.topic === 'pop' ? (preview?.renderer || RWor) : null;
                post({ type: 'probe', id: m.id, data: fields ? probe(m.gx, m.gy, m.season || 0, fields, m.wantBasin, renderer, m.topic, m.wantResources, m.focusResource, m) : null });
            }
            else if (m.type === 'deepAtlas') {
                post({type:m.type,id:m.id,data:deepLayer(m.layerKind)});
            }
            else if (m.type === 'deepCityInput' || m.type === 'deepSiteInput') {
                const build=m.type==='deepCityInput'?GWor.CityInput.buildDeep:GWor.CityInput.buildDeepSite;
                const input=build(world,deepLayer(m.layerKind),m.idx,m.worldKey,m.year);
                post({type:m.type,id:m.id,data:input},input?GWor.CityInput.transfers(input):[]);
            }
            else if (m.type === 'regionInput') {
                const input = world ? GWor.CityInput.buildRegion(atlas, RWor, m.x, m.y, m.half) : null;
                post({ type: m.type, id: m.id, data: input }, input ? GWor.CityInput.transfers(input) : []);
            }
            else if (m.type === 'cityInput') {
                const input = world ? GWor.CityInput.build(atlas, RWor, m.idx, m.worldKey, m.year) : null;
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
                    }, (error: unknown) => {
                        if (waitingHistory.delete(m.id))
                            post({ type: 'error', requestType: 'history', id: m.id, message: error instanceof Error ? error.message : String(error) });
                    });
                    return;
                }
                if (!world?.Hc)
                    post({ type: 'history', id: m.id, data: null });
                else {
                    if (!world.history) {
                        const past = source.historyCv ? { ...source, Cv: source.historyCv } : source;
                        world.history = GWor.History.run(past, (stage: string, f: number) => post({ type: 'histProgress', stage, f }), world.Cv);
                    }
                    if (world.historySource)
                        world.historySource.history = world.history;
                    const military = world.history.military;
                    if (!historyIds.has(world.history)) historyIds.set(world.history, m.id);
                    historyJobs.set(m.id, { military, fields: ['campaigns', 'armies'], field: 0, offset: 0 });
                    const historyWorld = world.historySource || world, lanes = world.history.lanes;
                    const views = riverLaneViews(historyWorld.Hy, lanes.filter((l: {kind:string}) => l.kind === 'river').flatMap((l: {lines:number[]}) => l.lines));
                    const visibleLanes = views.size ? lanes.map((l: {kind:string;lines:number[]}) => l.kind === 'river' ? { ...l, lines: l.lines.map((line: number) => views.get(line) || line) } : l) : lanes;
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
                post({ type: 'route', id: m.id, data: !world ? null : m.layerKind ? GWor.DeepHistory.planRoute(deepLayer(m.layerKind),m.points,m.year) : roadRoute(m.points, m.mode || 'walk', m.year, m.departureMonth) });
            else if (m.type === 'estimateWorldPack') {
                post({ type: 'estimateWorldPack', id: m.id, data: world ? estimateWorldPackSummary(world as Record<string, unknown>) : null });
            }
            else if (m.type === 'exportWorldPack') {
                if (!world) throw Error('当前没有打开的世界');
                if (!GWor.WorldPackage?.encodeFull || !GWor.WorldSnapshot) throw Error('完整世界数据包核心未加载');
                const reqId = m.id;
                const activeWorld = world as Record<string, unknown>;
                const meta = {
                    ...m.meta,
                    includeTerrain: true,
                    onProgress: (stage: string, f: number) => post({ type: 'packProgress', id: reqId, stage, f }),
                };
                Promise.resolve(GWor.WorldPackage.encodeFull(activeWorld, meta, Array.isArray(m.cityLayouts) ? m.cityLayouts : [], GWor.WorldSnapshot, m.overlays))
                    .then((blob: Blob) => {
                        post({ type: 'exportWorldPack', id: reqId, blob });
                    }).catch((error: unknown) => {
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
                }).catch((error: unknown) => {
                    // 回执复制失败也必须释放暂存世界并结束原请求。
                    if (activeDecodeId !== reqId) return;
                    activeDecodeId = null;
                    stagedPack = null;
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
                const cfg = m.cfg;
                const earthReference = m.earthReference;
                const terrainRaster = m.terrainRaster;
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
                } finally {
                    if (!packPublished && prevPackCoastV !== undefined) {
                        GWor.Noise.setCoastVersion(prevPackCoastV);
                    }
                }
            }
            else if (m.type === 'cacheImportedWorld') {
                const nextWorld = world;
                if (!nextWorld || m.worldGen !== worldGen || packSnapshotTimer !== null) return;
                const cfg: WorkerConfigWor = nextWorld.cfg;
                // 只保存未编辑、未重摇的底图。与正常推演时应用编辑和单项重摇之前的存盘点一致。
                const soloRolls = cfg['soloRolls'] as Record<string, number> | undefined;
                if (nextWorld.historySource || nextWorld.terrainBase || nextWorld._soloBackup || nextWorld.geoEdits ||
                    cfg['geoEditRev'] || cfg['creation'] || cfg['humanEdit'] || cfg['authoredPresent'] ||
                    Object.values(soloRolls || {}).some(count => count > 0)) return;
                const { snapshotSignature, earthSignature } = m;
                let save: () => Promise<unknown>;
                if (cfg['earthReference'] && earthSignature && GWor.EarthCache?.save) {
                    save = () => GWor.EarthCache.save(earthSignature, nextWorld);
                } else if (!cfg['earthReference'] && !cfg['terrainInput'] && snapshotSignature && GWor.WorldSnapshot?.save &&
                    !(cfg.magic?.enabled && cfg.magic.terrain) && !snapshotSignature.endsWith('|pre-edit=1')) {
                    save = () => GWor.WorldSnapshot.save(snapshotSignature, nextWorld, undefined, { includeTerrain: true });
                } else return;
                // 首帧瓦片和覆盖层优先。切换世界时作废，原地改图前提前执行。
                const run = () => {
                    if (world !== nextWorld || m.worldGen !== worldGen) return;
                    const done = save().catch((reason: unknown) => console.warn('导入成功，未能写入本机快照', reason));
                    savingImportedBase = { owner: nextWorld, done };
                    done.then(() => {
                        if (savingImportedBase?.done === done) savingImportedBase = undefined;
                    });
                };
                const schedule = (delay: number): void => {
                    const id = setTimeout(() => {
                        packSnapshotTimer = null;
                        if (world !== nextWorld || m.worldGen !== worldGen) return;
                        if (STRIP_JOBS.size || OVERLAY_TASKS.length) return schedule(1000);
                        run();
                    }, delay);
                    packSnapshotTimer = { id, run };
                };
                schedule(0);
            }
            else if (m.type === 'discardWorldPack') {
                if (activeDecodeId !== null && m.token === activeDecodeId) {
                    if (!stagedPack) post({ type: 'error', id: activeDecodeId, requestType: 'decodeWorldPack', message: '解码已取消' });
                    activeDecodeId = null;
                    stagedPack = null;
                }
                post({ type: 'discardWorldPack', id: m.id });
            }
            else if (m.type === 'personGenerate') {
                const kind=m.request.layer;
                const layer=kind ? deepLayer(kind) : null;
                const history=kind ? layer.history : world?.history;
                if (!world || !history) throw Error('请先载入该层已有历史。');
                const router=kind ? GWor.DeepHistory.router(layer) : GWor.Navigation.historyRouter(world.historySource || world);
                const person = GWor.Life.generate(history, world.cfg, m.request, router);
                if(kind)person.layer=kind;
                GWor.Life.validateRecord(person, m.request.worldKey);
                post({ type: 'personGenerate', id: m.id, data: person });
            }
            else throw Error('未知推演请求：' + requestType);
        }
        catch (err) {
            requestError(err);
        }
        finally {
            if (prevCoastVersion !== undefined)
                GWor.Noise.setCoastVersion(prevCoastVersion);
        }
    }
