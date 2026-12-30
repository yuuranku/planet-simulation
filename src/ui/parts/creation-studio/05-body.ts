    interface TerrainChangeStudio {
        type: 'terrain';
        before: Float32Array;
        after: Float32Array;
        coastBefore: Uint8Array;
        coastAfter: Uint8Array;
        preciseBefore: Uint8Array;
        preciseAfter: Uint8Array;
    }
    type ChangeRecordStudio = TerrainChangeStudio | { type: string; layer?: string; before?: { parts?: readonly string[] } };
    function changed(kind: 'objects' | 'label' | 'terrain' | 'table', rect?: readonly number[] | null, record?: ChangeRecordStudio, dir = 1) {
        const parts = record && !('coastBefore' in record) ? record.before?.parts : undefined;
        S.roadView = null;
        let needsRebuild = false;
        if (parts?.includes('geo')) {
            S.natureBinding = null;
            S.terrainComputedRev = S.terrainReadyRev = -1;
            S.natConfig = null;
            S.wadiView = null;
            needsRebuild = true;
            renderTools();
        }
        if (kind === 'terrain' || parts?.includes('culture') || (record && 'layer' in record && record.layer === 'culture') || curLayer() === 'culture')
            S.cultureOutline = null;
        const affectsSites = (k: string) => ['culture', 'language', 'religion', 'cultures', 'languages', 'religions'].includes(k);
        const refreshSites = kind === 'terrain' || parts?.includes('geo') || (S.step === 'people' && kind !== 'objects') ||
            parts?.some(affectsSites) || (record && 'layer' in record && record.layer && affectsSites(record.layer));
        if (refreshSites) {
            S.suit = S.suitCanvas = S.suitPending = null;
        }
        if (record?.type === 'entityName') {
            kind = 'objects';
            S.labelDirty = true;
            renderTools();
        }
        if (kind !== 'objects') {
            if (Array.isArray(S.previewChanges) && record?.type === 'label')
                S.previewChanges.push({ record, dir });
            else
                S.previewChanges = null;
            S.humanRevision = (S.humanRevision || 0) + 1;
        }
        const d = doc();
        if (kind === 'terrain' && !rect)
            S.liveLakeCells = null;
        if (kind === 'terrain' && rect) {
            const b = [rect[0] - 14, rect[1] - 14, rect[2] + 14, rect[3] + 14], old = S.dirtyBox;
            S.dirtyBox = old ? [Math.min(old[0], b[0]), Math.min(old[1], b[1]), Math.max(old[2], b[2]), Math.max(old[3], b[3])] : b;
        }
        else
            S.dirtyBox = null;
        if (kind === 'terrain') {
            if (S.nat && follow())
                app.map.draw();
            scheduleLakePreview(S);
            const hasFineDelta = !!(record && 'fineIdx' in record && (record as { fineIdx?: ArrayLike<number> }).fineIdx?.length);
            const sameLand = !hasFineDelta && record?.type === 'terrain' && 'coastBefore' in record && record.before.every((v, i) => (v > 0) === (record.after[i] > 0));
            if (sameLand && S.analysisRev === d.terrainRev - 1)
                S.analysisRev = d.terrainRev;
            else
                scheduleAnalysis();
            const sameCoast = sameLand && S.coast?.rev === d.terrainRev - 1 && S.coast.source === d && !S.fullCoastPending &&
                record.coastBefore.every((v, i) => (v === 0) === (record.coastAfter[i] === 0) && record.preciseBefore[i] === record.preciseAfter[i]);
            if (sameCoast) {
                S.coast.rev = d.terrainRev;
                S.liveBox = null;
            }
            else {
                if (!rect)
                    S.fullCoastPending = true;
                scheduleCoast();
            }
            S.baseDirty = true;
            S.rect = null;
            needsRebuild = true;
        }
        if (needsRebuild && !GEO_STEPS.includes(S.step))
            rebuildAfterTerrainUndo();
        if (refreshSites && S.step === 'province' && S.ov.suit)
            refreshSuitability();
        if (kind !== 'objects' && (kind !== 'terrain' || !GEO_STEPS.includes(S.step)))
            S.labelDirty = true;
        markDirty(true, kind !== 'terrain');
        if (kind === 'terrain' || kind === 'label' || kind === 'table')
            renderTools();
        renderSteps();
        renderPanel();
        renderLegend();
        draw();
    }
    function markDirty(user?: boolean, refreshPending = true) { S.dirty = true; if (user !== false)
        S.checkDirty = true; if (user !== false && S.opened)
        setPending(true, refreshPending); saveBadge(); clearTimeout(S.saveT); S.saveT = setTimeout(flushSave, 1200); }
    function setPending(v: boolean, refresh = true) {
        if (!!S.pending === !!v)
            return;
        S.pending = !!v;
        if (!on)
            return;
        if (refresh) {
            renderTools();
            renderPanel();
        }
        else
            ui.bar.querySelector('.ed-go')?.classList.toggle('pend', S.pending);
        saveBadge();
    }
    function draftSaveFailed(st: { saveErr: string | null; draftConflict?: boolean; dirty: boolean }, error: unknown) {
        st.saveErr = error instanceof Error ? error.message : String(error);
        st.draftConflict = error instanceof DraftConflict;
        st.dirty = true;
    }
    async function flushSave() {
        const st = S;
        if (!st || st.draftConflict)
            return;
        for (;;) {
            if (st.saveP) {
                await st.saveP;
                if (st.saveErr)
                    return;
                continue;
            }
            if (!st.dirty)
                return;
            if (st.stroke || dragCity?.moved) {
                clearTimeout(st.saveT);
                st.saveT = setTimeout(flushSave, 1200);
                return;
            }
            st.dirty = false;
            st.saveErr = null;
            const thumbnail = thumb();
            st.saveP = (async () => { try {
                await saveDraft(st.doc, thumbnail, st);
                st.draftConflict = false;
            }
            catch (e: unknown) {
                draftSaveFailed(st, e);
            }
            finally {
                st.saveP = null;
                if (S === st)
                    saveBadge();
            } })();
            if (S === st)
                saveBadge();
        }
    }
    async function saveNow() {
        if (S.stroke || dragCity?.moved) {
            toast('请先结束当前笔画或拖动，再保存草稿。');
            return;
        }
        const st = S;
        clearTimeout(st.saveT);
        // 未修改的地图不自动建稿，但用户主动点保存时必须确实有一份可恢复的草稿。
        if (!st.dirty && !st.saveP) {
            if (!st.savedAt) st.dirty = true;
            else try {
                checkDraftSource(st.doc.id, st);
            } catch (error) {
                draftSaveFailed(st, error);
                saveBadge();
            }
        }
        await flushSave();
        if (S !== st || !on)
            return;
        if (st.draftConflict) {
            const copy = await confirmBox('另存为独立草稿？', '其他窗口已修改或删除原稿。可保留当前改动，另存一份独立草稿并退出编辑，原世界和其他窗口的内容不会改变。', '另存并退出');
            if (!copy || !on || S !== st) return;
            const release = holdBusy('正在保存草稿副本…', st);
            try {
                const draft = { ...st.doc, id: C.newId(), standalone: true };
                delete draft.terrainBinding;
                await saveDraft(draft, thumb(), {});
                if (!on || S !== st) return;
                st.dirty = false;
                st.saveErr = null;
                close();
                if (!app.data) app.studioClosed();
                toast('已另存独立草稿，可从首页继续编辑。');
            } catch (err) {
                toast('另存失败：' + (err instanceof Error ? err.message : String(err)));
            } finally { release(); }
        }
        else if (st.saveErr)
            toast('保存失败：' + st.saveErr);
        else if (!st.follow)
            toast('草稿已保存，可从首页的「继续编辑草稿」打开。');
        else if (st.pending)
            toast('草稿已保存。要更新地图，请点击应用。');
        else
            toast('草稿已保存。');
    }
    function saveStatus() { return S.saveErr ? '保存失败' : S.saveP ? '正在保存…' : S.dirty ? '等待自动保存' : '已保存在本机'; }
    function saveButtonText() { return S.draftConflict ? '另存草稿' : S.saveErr ? '重试保存' : S.saveP ? '保存中…' : '保存草稿'; }
    function saveBadge() {
        const el = $('stSave');
        if (!el)
            return;
        const tm = S.savedAt ? new Date(S.savedAt).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' }) : '';
        const pending = S.follow && S.pending;
        el.innerHTML = S.saveErr ? `<b class="warn">保存失败：${esc(S.saveErr)}</b>` : S.dirty || S.saveP ? saveStatus() : S.savedAt ? `已保存 ${tm}${pending ? ' · <b class="warn">还没应用到地图</b>' : ''}` : pending ? '<b class="warn">有改动还没应用到地图</b>' : '没有改动';
        const ps = ui?.panel.querySelector('[data-draft-save]');
        if (ps)
            ps.textContent = saveStatus();
        const sb = ui && ui.bar.querySelector('.ed-save');
        if (sb)
            sb.textContent = saveButtonText();
    }
    function thumb() { try {
        if (!S)
            return '';
        if (S.follow && S.thumb)
            return S.thumb;
        if (!ui?.cv || !(ui.cv.width > 0 && ui.cv.height > 0))
            return S.thumb || '';
        const t = document.createElement('canvas');
        t.width = 256;
        t.height = 128;
        const g = t.getContext('2d')!;
        g.drawImage(ui.cv, 0, 0, 256, 128);
        return t.toDataURL('image/jpeg', 0.7);
    }
    catch (_e: unknown) {
        return '';
    } }
    // ---------- 推演服务（Worker） ----------
    // 外层多步流程通过 holdBusy 持锁，防止内层 work() 的 finally(busy(null)) 提前释放面板惰性锁。
    function applyBusyUi(text: string | null) {
        if (S)
            S.busy = text;
        if (!ui)
            return;
        for (const node of [ui.panel, ui.strip, ui.bar, ui.tab])
            node.inert = !!text;
        ui.busy.hidden = !text;
        if (text)
            ui.busy.querySelector('span').textContent = text;
        else if (S?.exitAfterFailure)
            queueMicrotask(resumeFailedExit);
    }
    function holdBusy(label: string, st = S): () => void {
        if (!st) {
            applyBusyUi(label);
            return () => applyBusyUi(null);
        }
        const stack: Array<{ id: symbol; label: string }> = st.busyLocks || (st.busyLocks = []);
        const token = { id: Symbol('busy'), label };
        stack.push(token);
        if (S === st) applyBusyUi(label);
        let released = false;
        return () => {
            if (released) return;
            released = true;
            const idx = stack.indexOf(token);
            if (idx >= 0) stack.splice(idx, 1);
            if (S === st) {
                const top = stack[stack.length - 1];
                applyBusyUi(top ? top.label : null);
            }
        };
    }
    function resetBusyLocks(st = S) {
        if (st && Array.isArray(st.busyLocks)) st.busyLocks.length = 0;
        if (st === S) applyBusyUi(null);
    }
    function busy(text: string | null) {
        if (text) {
            applyBusyUi(text);
            return;
        }
        const stack: Array<{ id: symbol; label: string }> | undefined = S?.busyLocks;
        const top = stack && stack.length ? stack[stack.length - 1] : null;
        applyBusyUi(top ? top.label : null);
    }
    async function work(label: string, type: string, payload: Record<string, unknown>) {
        const session = S;
        busy(label);
        try {
            const r = await (payload['bindNature'] ? callWithNature(type, payload) : app.call(type, payload));
            return r.data;
        }
        finally {
            if (S === session)
                busy(null);
        }
    }
    async function assertDraftBinding(d: {baseState?: unknown}, linked: boolean) {
        const manager = G.NativeMods;
        const states = linked ? [d.baseState, app.state] : [d.baseState];
        for (const state of states) {
            if (manager) await manager.assertWorld(state || {});
            else if (state && typeof state === 'object' && 'codeMount' in state && state.codeMount)
                throw Error('当前环境无法验证草稿所需的代码模组');
        }
    }
    function cfgFor(d: Partial<CreationGeoBlock>) {
        const cfg = G.Config.toCfg(baseState(d));
        cfg.geoEditRev = d.geoEditMeta?.rev || 0;
        return cfg;
    }
    function baseState(d: any) {
        const current = S?.follow ? app.state : null;
        const st = JSON.parse(JSON.stringify(d.baseState || current || G.Config.defaults()));
        // A linked draft follows the active map’s rerolled geography.
        if (current) st.rolls = G.Config.rollsOf(current);
        st.seed = d.seed | 0;
        st.res = d.W * 2;
        if (d.rivers?.length)
            st.rivers = JSON.parse(JSON.stringify(d.rivers));
        else
            delete st.rivers;
        delete st.terrainInput;
        delete st.creation;
        delete st.humanEdit;
        delete st.requiresLibraries;
        if (!st.libs)
            st.libs = G.Home.snapshot();
        if (!st.rlibs && G.RelLib)
            st.rlibs = G.RelLib.snapshot();
        if (!st.slibs && G.SpeciesLib)
            st.slibs = G.SpeciesLib.snapshot(!!st.magic);
        if (!st.resourceLib) st.resourceLib = G.ResourceLib.snapshot();
        return st;
    }
    async function tectonic() {
        const session = S, d = doc(), before = C.snapshotState(d, ['terrain']), state = baseState(d);
        const follow = !!S.follow;
        const prevSeed = follow ? (d._lastPlateSeed ?? d.seed) : d.seed;
        if (!follow)
            before.plateSeed = d.seed;
        const candidate = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000000;
        state.seed = candidate === prevSeed ? (candidate + 1) % 1000000000 : candidate;
        const cfg = G.Config.toCfg(state);
        const r = await work('板块构造推演中…', 'creationTerrain', { cfg });
        if (S !== session || !on) return;
        C.installGeneratedTerrain(d, r.full);
        // 编辑已有世界（S.follow）时 doc.seed 作为与当前世界的强一致门禁不可改写，仅空世界同步更新 d.seed。
        if (follow)
            d._lastPlateSeed = state.seed;
        else
            d.seed = state.seed;
        d.terrainRev++;
        d.modes.terrain = 'auto';
        const after = C.snapshotState(d, ['terrain']);
        if (!follow)
            after.plateSeed = d.seed;
        push({ type: 'state', before, after });
        changed('terrain');
    }
    function assertLandAndSea(d: unknown) {
        updateHumanLand();
        const land: Uint8Array = C.humanView(d).land;
        let hasLand = false, hasSea = false;
        for (let i = 0; i < land.length; i++) {
            if (land[i]) hasLand = true;
            else hasSea = true;
            if (hasLand && hasSea) return;
        }
        throw new Error(hasLand ? '整个世界都是陆地：至少需要一片海洋。' : '还没有陆地：请先绘制或生成世界轮廓。');
    }
    async function loadGeography(st: any) {
        const d = st.doc, rev = d.terrainRev, cfg = cfgFor(d), config = C.natureConfigKey(cfg), rivers = riverKey(d);
        if (st.nat && st.natRev === rev && st.natConfig === config && st.natRivers === rivers)
            return;
        assertLandAndSea(d);
        busy('正在按当前地形推演气候、水系和农业适宜度…');
        const key = !magicChanged(d) && st.terrainComputedRev === rev && st.terrainComputedRivers === rivers && st.terrainPreview?.key;
        const { data: r } = await callWithNature('creationNature', { cfg, ...(key ? { previewKey: key, bindNature: true } : humanTerrainInput(d)) });
        if (!on || S !== st || rev !== d.terrainRev || rivers !== riverKey(d))
            throw Error('地形或河流在推演过程中已变化，请重试');
        C.setHumanLand(d, r.land, r.W, r.H);
        st.humanRevision = (st.humanRevision || 0) + 1;
        st.previewChanges = null;
        st.cultureOutline = null;
        st.checkDirty = true;
        keepSeatScores(d, r.seatScores);
        let n = 0;
        for (let k = 0; k + 1 < r.rivers.offs.length; k++)
            if (r.rivers.tiers ? r.rivers.tiers[k] <= 1 : r.rivers.pts[(r.rivers.offs[k + 1] - 1) * 7 + 2] / r.rivers.qth >= 2)
                n++;
        st.nat = { ...r, riverN: n, edits: d.rivers };
        st.natRev = rev;
        st.natRivers = rivers;
        st.natConfig = config;
        st.natPainted = null;
        if (follow())
            app.map.draw();
    }
    async function nature() {
        const session = S;
        try {
            await loadGeography(session);
            if (!on || S !== session || !session?.nat)
                return;
            renderAll();
            const unresolved = session.nat.rejectedRiverEdits?.length || 0;
            toast(unresolved ? '有 ' + unresolved + ' 处下游连接被地形阻隔或会形成回流，请调整末节点' : '水系与气候已更新，主要河段 ' + session.nat.riverN + ' 条');
        }
        finally {
            if (S === session)
                busy(null);
        }
    }
    async function callWithNature(type: string, payload: any) {
        const state = S, d = state.doc, rev = d.terrainRev, config = C.natureConfigKey(payload.cfg);
        const assertCurrent = () => {
            if (!on || S !== state || d.terrainRev !== rev || C.natureConfigKey(cfgFor(d)) !== config)
                throw Error('地形或世界设置已变化，请按当前地图重新操作');
        };
        if (!payload.natureKey && payload.cfg.geoV === 2 && d.geoEditMeta)
            payload.geoEdits = C.geoInput(d);
        let response = await app.call(type, payload);
        assertCurrent();
        if (response.needsTerrain) {
            // A worker restart or a world commit can retire a reference. Rebind once
            // using this session's validated original world or authored physical grid.
            state.natureBinding = null;
            const { natureKey, useCurrentNature, ...request } = payload;
            response = await app.call(type, { ...request, geoEdits: request.cfg.geoV === 2 ? C.geoInput(d) : undefined, ...humanTerrainInput(d, true) });
            assertCurrent();
        }
        if (response.natureRef)
            state.natureBinding = { ...response.natureRef, rev, config, rivers: riverKey(d), base: state.baseDoc, full: state.full?.full };
        return response;
    }
    function humanTerrainInput(d: any, fullInput: any = false) {
        if(magicChanged(d))return {bindNature:true,heightmap:publicationTerrain(d)};
        const ref = S.natureBinding;
        // 绑定的水系是按当时的手绘河流算的：河流改了（加河、拖节点、改段宽）就要重算，不能沿用
        if (!fullInput && ref && d.terrain === S.doc.terrain && ref.rev === d.terrainRev && ref.rivers === riverKey(d) && ref.base === S.baseDoc &&
            ref.full === S.full?.full && ref.config === C.natureConfigKey(cfgFor(d)))
            return { bindNature: true, natureKey: ref.key, useCurrentNature: ref.current };
        const base = S.baseDoc;
        if (S.follow && base && S.full && !terrainDiffers(d, S.baseT, base) &&
            !d.coastStrength.some((v: any, i: any) => v !== base.coastStrength[i] || d.reliefStrength[i] !== base.reliefStrength[i] ||
                (d.sculptOrigin?.[i] || 0) !== (base.sculptOrigin?.[i] || 0))) {
            return { bindNature: true, useCurrentNature: true, referenceElev: S.full.full };
        }
        if (S.follow && S.full) {
            const physicalElev = C.composite(d, S.full).elev;
            const outlineLakes = (d.generatedLakes || S.baseDoc?.currentLakes) ? C.outlineLakes(d, physicalElev, S.full) : undefined;
            return { bindNature: true, physicalElev, outlineLakes, referenceElev: S.full.full };
        }
        const raster = d === S.doc && blankRaster(S);
        const hm = raster ? C.rasterHeightmap(raster, raster.outlineLakes) : C.heightmap(d);
        return { bindNature: true, heightmap: hm };
    }
    const worldLayers = ['culture', 'language', 'religion', 'country', 'province'];
    async function regenerateLayer(d: any, layer: any, { mode = 'fill', country = null, culture = null, count = null, publish = false }: any = {}) {
        updateHumanLand();
        const human = C.humanView(d);
        let languageCultures;
        if (layer === 'language') {
            const pending = new Set();
            for (let i = 0; i < human.land.length; i++) {
                const id = human.layers.culture[i];
                if (human.land[i] && id >= 0 && (culture == null || id === culture) &&
                    (mode !== 'fill' || human.layers.language[i] === -1))
                    pending.add(id);
            }
            languageCultures = d.cultures.filter((c: any) => pending.has(c.id)).map((c: any) => c.id);
        }
        let result;
        if (culture != null && !C.entity(d, 'culture', culture))
            throw Error('请先选择文明');
        if (culture != null && !human.layers.culture.some((v: any, i: any) => v === culture && human.land[i]))
            throw Error('请先在地图上画出该文明的范围');
        if (languageCultures ? !languageCultures.length : mode === 'fill' && !human.layers[layer].some((v: any, i: any) => (layer === 'country' ? v === -1 : v < 0) && human.land[i] && (culture == null || human.layers.culture[i] === culture) &&
            (layer !== 'province' || (country == null ? human.layers.country[i] >= 0 : human.layers.country[i] === country)))) {
            return { changed: 0, added: 0, updated: 0, removed: 0 };
        }
        if (layer === 'country' && mode === 'fill' && !publish && culture == null && human.layers.country.some((id: any, i: any) => id >= 0 && human.land[i])) {
            const { field } = await work('按现有国界补全无主陆地…', 'creationTheme', { cfg: cfgFor(d), ...humanTerrainInput(d), layer, countryOwners: human.layers.country });
            return C.applyCountryClaims(d, field);
        }
        if (layer === 'province') {
            const countries = d.countries.filter((c: any) => country == null || c.id === country).map((c: any) => ({ creation: c.id, name: c.name }));
            if (!countries.length)
                throw Error('请先创建国家');
            const provinceDraft = { countries, country: human.layers.country, land: human.land, cities: d.cities, roads: d.roads,
                language: d.layers.language, languages: d.languages, culture: d.layers.culture, cultures: d.cultures, usedNames: [...C.usedNames(d)], count };
            result = await work('按当前国界与城址划分省份…', 'creationProvinces', { cfg: cfgFor(d), ...humanTerrainInput(d), provinceDraft });
        }
        else {
            const cfg = cfgFor(d), table = C.TABLE[layer], terrain = humanTerrainInput(d), baseline = S.baseDoc;
            if (count)
                cfg[table] = count;
            // A saved majority map includes the accumulated historical changes. Use it
            // directly when the requested settings and its cultural input still match.
            const sameCultures = layer === 'culture' || baseline && d.cultures.length === baseline.cultures.length && d.cultures.every((c: any, i: any) => {
                const old = baseline.cultures[i];
                return c.id === old.id && c.libraryId === old.libraryId && c.species === old.species && c.subsistence === old.subsistence && c.origin?.[0] === old.origin?.[0] && c.origin?.[1] === old.origin?.[1];
            }) &&
                human.layers.culture.every((v: any, i: any) => v === baseline.human.layers.culture[i]);
            const sameCountryInputs = layer !== 'country' || baseline && ['cities', 'roads', 'languages', 'religions'].every((k: any) => JSON.stringify(d[k]) === JSON.stringify(baseline[k])) && ['language', 'religion'].every((k: any) => human.layers[k].every((v: any, i: any) => v === baseline.human.layers[k][i]));
            const readCurrent = !publish && !languageCultures && culture == null && !!terrain.useCurrentNature && (layer !== 'country' || mode === 'fill') && sameCountryInputs && sameCultures && (!count || count === cfgFor(d)[table]);
            const draftCultures = layer !== 'culture' && d.cultures.length ? { cultures: d.cultures, layer: d.layers.culture } : null;
            const sites = culture == null ? d.cities : d.cities.filter((c: any) => C.humanAt(d, 'culture', c.x, c.y) === culture);
            result = await work('正在补全' + C.LAYER_NAME[layer] + '分布…', 'creationTheme', { cfg, ...terrain, layer, readCurrent, draftCultures,
                ...(languageCultures && { languageCultures, languageCount: count, fineCultures: human.layers.culture,
                    languageUsedNames: d.languages.filter((l: any) => mode === 'fill' || !languageCultures.includes(l.culture) || l.src !== 'auto').map((l: any) => l.name) }),
                ...(layer === 'country' && { ...cityRegionInput(d), siteCulture: culture, transportCities: sites.length ? sites : undefined,
                    countryRoads: sites.length && d.roads.length ? d.roads : undefined }) });
        }
        const change = C.applyGeneratedLayer(d, layer, result, { mode, country, culture, languageCultures });
        if (layer === 'province') {
            keepSeatScores(d, result.seatScores);
            const ids = d.provinces.filter((p: any) => country == null || p.country === country).map((p: any) => p.id);
            if (C.ensureProvinceSeats(d, ids))
                change.updated++;
        }
        return change;
    }
    function seatScoresReady(d: any) {
        return !!d._seatScores && d._seatRev === d.terrainRev && d._seatSeed === d.seed && d._seatGeoRev === d.geoEditMeta?.rev;
    }
    function keepSeatScores(d: any, scores: any) {
        if (!scores || scores.length !== d.W * d.H)
            throw Error('治所适宜度网格与地形不一致');
        d._seatScores = scores;
        d._seatRev = d.terrainRev;
        d._seatSeed = d.seed;
        d._seatGeoRev = d.geoEditMeta?.rev;
    }
    async function prepareSeatScores(d: any) {
        if (seatScoresReady(d))
            return true;
        const session = S, rev = d.terrainRev, seed = d.seed;
        busy('正在按地形、水源与农业潜力计算治所选址…');
        try {
            const { data } = await callWithNature('creationSeatScores', { cfg: cfgFor(d), ...humanTerrainInput(d) });
            if (!on || S !== session || d.terrainRev !== rev || d.seed !== seed)
                return false;
            keepSeatScores(d, data.seatScores);
            return true;
        }
        catch (err: any) {
            if (S === session)
                toast('治所选址计算失败：' + err.message);
            return false;
        }
        finally {
            if (S === session)
                busy(null);
        }
    }
    function cityRegionInput(d: any) {
        const district = (k: any) => d[C.TABLE[k]].length ? { rows: d[C.TABLE[k]], layer: d.layers[k] } : null;
        return { draftCultures: d.cultures.length ? { cultures: d.cultures, layer: d.layers.culture } : null,
            siteRegions: { language: district('language'), religion: district('religion') } };
    }
    async function refreshSuitability() {
        const state = S, d = doc(), rev = d.terrainRev, seed = d.seed;
        if (S.suit && S.suitRev === rev && S.suitSeed === seed)
            return;
        if (S.suitPending?.rev === rev && S.suitPending.seed === seed)
            return;
        const request = S.suitPending = { rev, seed };
        try {
            const { data } = await callWithNature('creationSuitability', { cfg: cfgFor(d), ...humanTerrainInput(d), ...cityRegionInput(d) });
            if (S !== state || S.suitPending !== request || d.terrainRev !== rev || d.seed !== seed)
                return;
            if (data?.values?.length !== d.W * d.H)
                throw Error('适宜度网格与地图不一致');
            const canvas = document.createElement('canvas');
            canvas.width = d.W;
            canvas.height = d.H;
            const g = canvas.getContext('2d')!, img = g.createImageData(d.W, d.H);
            const land = C.humanView(d).land, fw = d.W * 2;
            for (let i = 0; i < data.values.length; i++) {
                const x = i % d.W, y = Math.floor(i / d.W), j = y * 2 * fw + x * 2;
                if (!(land[j] || land[j + 1] || land[j + fw] || land[j + fw + 1]))
                    continue;
                const v = data.values[i], k = i * 4;
                img.data[k] = 36 + 197 * v;
                img.data[k + 1] = 38 + 139 * v;
                img.data[k + 2] = 38 + 42 * v;
                img.data[k + 3] = 94;
            }
            g.putImageData(img, 0, 0);
            keepSeatScores(d, data.seatScores);
            S.suit = data.values;
            S.suitCanvas = canvas;
            S.suitRev = rev;
            S.suitSeed = seed;
            if (S.ov.suit) {
                renderPanel();
                renderLegend();
                draw();
            }
        }
        catch (err: any) {
            if (S === state && S.suitPending === request && S.ov.suit) {
                S.ov.suit = false;
                renderPanel();
                renderLegend();
                draw();
                toast('适宜度计算失败：' + err.message);
            }
        }
        finally {
            if (state.suitPending === request)
                state.suitPending = null;
        }
    }
    async function regenerateCities(d: any, mode: string = 'fill', target: number | null = null, culture: number | null = null) {
        assertLandAndSea(d);
        const cfg = cfgFor(d);
        let sites = d.cities;
        if (culture != null) {
            const h = C.humanView(d);
            let area = 0, land = 0;
            for (let i = 0; i < h.land.length; i++)
                if (h.land[i]) {
                    land++;
                    if (h.layers.culture[i] === culture)
                        area++;
                }
            if (!area)
                throw Error('请先画出当前文明的范围');
            sites = sites.filter((city: any) => C.humanAt(d, 'culture', city.x, city.y) === culture);
        }
        if (target)
            cfg.towns = Math.max(1, Math.round(target));
        else if (culture != null)
            cfg.towns = null;
        if (cfg.towns && mode === 'fill' && sites.length >= cfg.towns)
            return { added: 0, removed: 0, reached: true };
        const preserved = mode === 'all' ? sites.filter((c: any) => c.src !== 'auto') : sites;
        if (cfg.towns && mode === 'all' && preserved.length >= cfg.towns)
            return C.mergeGeneratedCities(d, [], mode, cfg.towns);
        const r = await work('世界生成器正在推演城市…', 'creationCities', { cfg, ...humanTerrainInput(d), ...cityRegionInput(d),
            siteCulture: culture, preserveCities: preserved.map((c: any) => ({ name: c.name, x: c.x, y: c.y })) });
        if (!Array.isArray(r?.cities))
            throw Error('城市选址没有返回结果');
        if (!r.cities.length)
            return { added: 0, removed: 0 };
        const candidates = culture == null ? r.cities : r.cities.filter((c: any) => C.humanAt(d, 'culture', c.x, c.y) === culture);
        if (!candidates.length)
            return { added: 0, removed: 0 };
        return C.mergeGeneratedCities(d, candidates, mode, r.target + d.cities.length - sites.length);
    }
    async function humanSim() {
        if (!on || !S || S.busy) return;
        const session = S, d = doc();
        try {
            assertLandAndSea(d);
        }
        catch (err: unknown) {
            toast(err instanceof Error ? err.message : String(err));
            return;
        }
        if (!(await confirmBox('用人文推演生成全部人文？', '将在当前地形上运行世界生成器的人文推演，生成国家、省份、文化、语言、宗教、城市、陆路与水路，覆盖这些图层现有的内容（可撤销）。大约需要半分钟到一两分钟。', '开始生成')))
            return;
        if (!on || S !== session || S.doc !== d) return;
        const parts = ['country', 'province', 'culture', 'language', 'religion', 'cities', 'roads'], before = C.snapshotState(d, parts);
        const r = await work('人文推演中…', 'creationHuman', { cfg: cfgFor(d), ...humanTerrainInput(d) });
        if (!r || !on || S !== session || S.doc !== d)
            return;
        importHuman(d, r, 'auto');
        const record = { type: 'state', before, after: C.snapshotState(d, parts) };
        push(record);
        refreshAfterUndo(record, 1);
        toast('人文已生成：可以继续修改任何一层');
    }
    // 交通重算复用世界生成器的人文道路/海运引擎，并以当前城市为节点。
    async function regenerateTransport(d: any, kinds: any, mode: any = 'fill', includeUnknown: any = false, culture: any = null) {
        const sites = culture == null ? d.cities : d.cities.filter((c: any) => C.humanAt(d, 'culture', c.x, c.y) === culture);
        if (sites.length < 2)
            throw Error(culture == null ? '请先放置至少两座城市' : '请先在本文明内放置至少两座城市');
        if (sites.some((c: any) => !cityLand(d, c.x, c.y) && !Number.isInteger(c.sourceIndex) && !Number.isInteger(c.sourceCreation)))
            throw Error('有城市位于水面，请先把城市移到陆地');
        const result = await work('按当前城址与地形推演路线…', 'creationTransport', {
            cfg: cfgFor(d), ...humanTerrainInput(d),
            kinds, draftCultures: d.cultures.length ? { cultures: d.cultures, layer: d.layers.culture } : null,
            ...(culture != null && { routeCulture: culture, fineCultures: C.humanView(d).layers.culture }),
            transportCities: sites.map((c: any) => ({ id: c.id, name: c.name, x: c.x, y: c.y, size: c.size, type: c.type, existing: Number.isInteger(c.sourceIndex) || Number.isInteger(c.sourceCreation) }))
        });
        if (!Array.isArray(result?.roads))
            throw Error('交通推演没有返回路线数据');
        const candidates = result.roads.filter((line: any) => kinds.includes(line.kind) && line.pts?.length >= 4);
        const selected = new Set(kinds);
        const initial = d.roads.length;
        // 全部重算仅替换自动线；手绘线始终保留。补充时清理移动城市后失效的自动线。
        if (culture == null)
            d.roads = d.roads.filter((r: any) => !selected.has(r.kind) || (r.src !== 'auto' && !(includeUnknown && r.src === 'unknown')) || (mode !== 'all' && !r.needsRebuild));
        const removed = initial - d.roads.length;
        // A shared corridor can serve several cities. Only a retained connection with
        // the same two endpoints counts as already present when filling the network.
        const endpointKey = (id: any, pts: any, i: any) => {
            if (id != null)
                return 'city/' + id;
            const x = ((pts[i] % d.W) + d.W) % d.W;
            return 'junction/' + x.toFixed(4) + '/' + pts[i + 1].toFixed(4);
        };
        const connectionKey = (kind: any, a: any, b: any, pts: any) => {
            const ends = [endpointKey(a, pts, 0), endpointKey(b, pts, pts.length - 2)].sort();
            return kind + '/' + ends.join('|');
        };
        const retained = new Set();
        for (const road of d.roads) {
            if (selected.has(road.kind) && road.pts?.length >= 4)
                retained.add(connectionKey(road.kind, road.a, road.b, road.pts));
        }
        let added = 0;
        for (const { kind, cls, pts, cityA, cityB } of candidates) {
            const a = sites[cityA]?.id ?? null, b = sites[cityB]?.id ?? null;
            if (retained.has(connectionKey(kind, a, b, pts)))
                continue;
            d.roads.push({ id: C.nextId(d), kind, cls, a, b, pts, src: 'auto' });
            added++;
        }
        if (added || removed) {
            for (const kind of selected) {
                const key = kind === 'land' ? 'roads' : 'waterways';
                d.modes[key] = d.roads.some((r: any) => r.kind === kind && r.src !== 'auto') ? 'edited' : 'auto';
            }
            d.updated = Date.now();
        }
        return { added, removed, candidates: candidates.length };
    }
    async function generateRoads(d: any, kind: any, mode: any, addCities: any, repair: any = false, culture: any = null) {
        const kinds = repair ? ['land', 'water'] : [kind];
        const label = repair ? '交通线' : kind === 'land' ? '陆路' : '水路';
        const parts = addCities ? ['cities', 'roads'] : ['roads'];
        // Keep the live draft available to autosave while the two worker jobs run.
        const plan = { ...d, cities: addCities ? d.cities.map((city: any) => ({ ...city })) : d.cities, roads: d.roads.slice(), modes: { ...d.modes } };
        const session = S;
        const releaseBusy = holdBusy(addCities ? '正在准备城市选址…' : '正在准备交通地形…', session);
        let cities = 0;
        try {
            await new Promise((resolve: any) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            if (addCities && plan.cities.length < 2) {
                const target = clampStudio(Math.round(S.opt.roadCityCount || 8), 2, 800);
                cities = (await regenerateCities(plan, 'fill', target)).added;
            }
            if (S !== session || !on)
                return;
            const r = plan.cities.length >= 2 ? await regenerateTransport(plan, kinds, mode, repair, culture) : { added: 0, removed: 0, candidates: 0 };
            // 城市不足时无法寻路，但仍能安全解除已失效的自动线；保留手工线路与有效支线。
            if (repair && plan.cities.length < 2) {
                plan.roads = plan.roads.filter((line: any) => {
                    if (!line.needsRebuild || !['auto', 'unknown'].includes(line.src)) return true;
                    C.touch(plan, line.kind === 'land' ? 'roads' : 'waterways');
                    r.removed++;
                    return false;
                });
            }
            if (S !== session || !on)
                return;
            const prefix = cities ? `已补建 ${cities} 座城市。` : '';
            const noConnection = repair ? '这批城市之间没有可通行的路线。' : kind === 'land' ? '当前城市之间没有可通行的陆路。请在同一块可通行陆地上放置两座城市。' : '当前港口之间没有可通航的路线。请在同一片水域沿岸放置两座距离较近的城市。';
            S.roadResult = prefix + (plan.cities.length < 2 ? (r.removed ? `已清理 ${r.removed} 条失效路线，可撤销。城市不足两座，未生成新路线。` : '可用城市不足两座，请在陆地手动放置城市。')
                : !r.candidates ? noConnection + (r.removed ? `已清理 ${r.removed} 条旧${label}，可撤销。` : '')
                    : r.added || r.removed ? `新增 ${r.added} 条${label}，替换 ${r.removed} 条旧路线。现有${label} ${plan.roads.filter((v: any) => kinds.includes(v.kind)).length} 条。`
                        : `已有线路已覆盖可生成的${label}，本次新增 0 条。`);
            if (r.candidates || r.removed || cities) {
                S.ov.roads = true;
                S.ov.cities = true;
                if (S.compare)
                    setCompare(false);
            }
            if (r.added || r.removed || cities) {
                const before = C.snapshotState(d, parts);
                if (cities)
                    d.cities = plan.cities;
                d.roads = plan.roads;
                d.modes = plan.modes;
                d.nextId = plan.nextId;
                d.updated = plan.updated;
                if (!d.roads.some((road: any) => road.id === S.road)) {
                    S.road = null;
                    S.roadNode = null;
                }
                push({ type: 'state', before, after: C.snapshotState(d, parts) });
                changed('objects');
            }
            else {
                renderPanel();
                draw();
            }
        }
        catch (err: any) {
            if (S !== session || !on)
                return;
            S.roadResult = `${label}生成失败：${err.message}`;
            renderPanel();
        }
        finally {
            releaseBusy();
        }
        toast(S.roadResult);
    }
    // 把人文结果（推演结果或现有世界）写进底稿；全部标记为“自动生成”
    function importHuman(d: any, r: any, src: 'auto', reserved: readonly number[] = []) {
        const ids: ReturnType<typeof labelIdsSim> = C.labelIds(d, r, reserved);
        const map: any = {};
        // 先备齐所有栅格编号，确保容量不足时不会在原稿留下半张地图。
        for (const k of C.LABELS) {
            const list = r[C.TABLE[k]] || [];
            map[k] = list.map((e: any, j: number) => ({ id: ids.take(), name: e.name, color: e.color || C.color(j, k), src, sourceIndex: e.sourceIndex ?? null, sourceCreation: e.creation ?? null,
                ...(k === 'province' ? { country: null } : {}), ...(k === 'culture' ? { subsistence: e.subsistence || null, library: e.library, libraryId: e.libraryId, species: e.species } : {}), ...(k === 'religion' ? { lib: e.lib, type: e.type } : {}) }));
            if (k === 'province')
                map[k].forEach((ent: any, j: any) => { ent.country = map.country[r.provinces[j].country]?.id ?? null; });
            if (k === 'language')
                map[k].forEach((ent: any, j: any) => { ent.culture = map.culture[r.languages[j].culture]?.id ?? null; });
        }
        map.country.forEach((e: any, j: number) => C.importCountry(e, r.countries[j], map, true));
        if (r.seatScores)
            keepSeatScores(d, r.seatScores);
        d.nextId = ids.nextId;
        for (const k of C.LABELS) {
            const L = r[k], labels = map[k].map((e: { id: number }) => e.id);
            d[C.TABLE[k]] = map[k];
            d.modes[k] = map[k].length ? 'auto' : 'empty';
            for (let i = 0; i < d.layers[k].length; i++)
                d.layers[k][i] = labels[L?.[i]] ?? -1;
        }
        delete d.human;
        if (r.human) {
            const layers: any = {};
            for (const k of C.LABELS)
                layers[k] = Int16Array.from(r.human.layers[k], (v: number) => v < 0 ? v : map[k][v]?.id ?? -1);
            C.ensureHuman(d, { W: r.human.W, H: r.human.H, land: r.human.land, layers });
        }
        else
            C.ensureHuman(d);
        d.cities = (r.cities || []).map((c: { name: string; x: number; y: number; size: string; pop: number;
            type: string; capital: boolean; sourceIndex?: number | null; creation?: number }) => ({ id: C.nextId(d), name: c.name, x: c.x, y: c.y, size: c.size, pop: c.pop, type: c.type, capital: !!c.capital, src, sourceIndex: c.sourceIndex ?? null, sourceCreation: c.creation ?? null }));
        (r.cities || []).forEach((c: any, j: any) => { const p = map.province[c.seatProvince], city = d.cities[j]; if (p && city && c.province === c.seatProvince)
            p.autoSeat = city.id; });
        const near = (x: any, y: any) => { let best = null, dist = 1.5; for (const c of d.cities) {
            let dx = Math.abs(c.x - x);
            dx = Math.min(dx, d.W - dx);
            const dd = Math.hypot(dx, c.y - y);
            if (dd < dist) {
                dist = dd;
                best = c;
            }
        } return best; };
        d.roads = (r.roads || []).filter((l: { pts: number[] }) => l.pts.length >= 4)
            .map((l: { kind: string; cls: string; cityA: number; cityB: number; pts: number[]; knots?: number[]; src?: string; needsRebuild?: boolean }) => ({ id: C.nextId(d), kind: l.kind, cls: l.cls, a: Object.hasOwn(l, 'cityA') ? (d.cities[l.cityA]?.id ?? null) : (near(l.pts[0], l.pts[1])?.id ?? null), b: Object.hasOwn(l, 'cityB') ? (d.cities[l.cityB]?.id ?? null) : (near(l.pts.at(-2), l.pts.at(-1))?.id ?? null), pts: l.pts.slice(), ...(l.knots && { knots: l.knots.slice() }), src: l.src || 'unknown', needsRebuild: !!l.needsRebuild }));
        const roadMode = (kind: any) => { const lines = d.roads.filter((r: any) => r.kind === kind); return !lines.length ? 'empty' : lines.some((r: any) => r.src !== 'auto') ? 'edited' : 'auto'; };
        d.modes.cities = d.cities.length ? 'auto' : 'empty';
        d.modes.roads = roadMode('land');
        d.modes.waterways = roadMode('water');
    }
    // 打开的是推演后的当前地图；生成前底稿只用于识别尚未应用的编辑差量。
    function hydrateHuman(d: any, world: any, baseline: any) {
        const source = world.human;
        if (!source)
            throw new Error('当前世界没有完整精度的人文图层');
        const old = d.human, layers: any = {}, maps: any = {}, terrainChanged = baseline && terrainDiffers(d, baseline.terrain, baseline);
        for (const table of [...C.LABELS.map((k: any) => C.TABLE[k]), 'cities'])
            for (const e of world[table] || [])
                if (Number.isInteger(e.creation))
                    d.nextId = Math.max(d.nextId, e.creation + 1);
        for (const k of C.LABELS) {
            const entries = d[C.TABLE[k]], list = world[C.TABLE[k]] || [];
            maps[k] = C.matchWorldEntries(entries, list);
            layers[k] = Int16Array.from(source.layers[k], (v: any) => v < 0 ? v : maps[k][v]?.id ?? -1);
            if (old && baseline?.human)
                for (let i = 0; i < layers[k].length; i++)
                    if (old.layers[k][i] !== baseline.human.layers[k][i])
                        layers[k][i] = old.layers[k][i];
            maps[k].forEach((e: any, j: any) => { if (!e)
                return;
                if (k === 'religion' && e.src === 'auto') {
                    e.lib = list[j].lib;
                    e.type = list[j].type;
                }
                if (k === 'culture' && e.src === 'auto') {
                    e.library = list[j].library;
                    e.libraryId = list[j].libraryId;
                    e.species = list[j].species;
                }
                e.sourceIndex = list[j].sourceIndex ?? null; e.sourceCreation = list[j].creation ?? null;
                if (e.src === 'auto') {
                const prior = baseline?.[C.TABLE[k]]?.find((b: any) => b.id === e.id);
                if (list[j].color && (!prior || JSON.stringify(e.color) === JSON.stringify(prior.color)))
                    e.color = list[j].color;
                if (list[j].name && (!prior || e.name === prior.name))
                    e.name = list[j].name;
            } });
        }
        const cities = world.cities || [];
        C.matchWorldEntries(d.cities, cities).forEach((entry: any, i: any) => { if (entry) {
            entry.sourceIndex = cities[i].sourceIndex ?? null;
            entry.sourceCreation = cities[i].creation ?? null;
        } });
        const priorProvinces = new Map((baseline?.provinces || []).map((p: any) => [p.id, p]));
        maps.province.forEach((p: any, i: any) => {
            if (!p)
                return;
            const prior: any = priorProvinces.get(p.id);
            if (!prior || p.country === prior.country)
                p.country = maps.country[world.provinces[i].country]?.id ?? null;
        });
        maps.country.forEach((e: any, j: any) => { if (e) C.importCountry(e, world.countries[j], maps, false); });
        maps.language.forEach((e: any, j: any) => { if (e && e.src === 'auto') {
            const prior = baseline?.languages?.find((b: any) => b.id === e.id);
            if (!prior || (e.culture ?? null) === (prior.culture ?? null))
                e.culture = maps.culture[world.languages[j].culture]?.id ?? null;
        } });
        const land = terrainChanged && old ? old.land : source.land;
        for (const k of C.LABELS)
            for (let i = 0; i < land.length; i++)
                if (!land[i])
                    layers[k][i] = -1;
        delete d.human;
        C.ensureHuman(d, { W: source.W, H: source.H, land, layers });
    }
    function updateHumanLand() {
        const d = doc(), h = C.ensureHuman(d);
        if (d.humanTerrainRev === d.terrainRev)
            return;
        if (S.baseT && S.baseDoc?.human && !terrainDiffers(d, S.baseT, S.baseDoc)) {
            C.setHumanLand(d, S.baseDoc.human.land, h.W, h.H);
            return;
        }
        const raster = S.full ? C.composite(d, S.full) : blankRaster(S) || C.fullRaster(d);
        const lakes = (d.generatedLakes || S.baseDoc?.currentLakes) && C.outlineLakes(d, raster.elev, S.full);
        const mask = Uint8Array.from(raster.elev, (z: any, i: any) => +(z > 0 && !lakes?.[i]));
        if (!lakes && S.full && S.baseDoc?.human)
            for (let i = 0; i < mask.length; i++) {
                if (!S.baseDoc.human.land[i] && S.full.full[i] > 0 && Math.abs(raster.elev[i] - S.full.full[i]) <= .5)
                    mask[i] = 0;
            }
        C.setHumanLand(d, mask, h.W, h.H);
        return raster;
    }
    // 旧地图可能已有无治所省份；只要求新增或受边界、城市位置变动影响的省份具备治所。
    function requiredSeatIds(d: any, base: any) {
        if (!d.cities.length)
            return [];
        const current = new Set(d.provinces.map((p: any) => p.id)), prior = new Set((base?.provinces || []).map((p: any) => p.id)), required = new Set();
        for (const id of current)
            if (!prior.has(id))
                required.add(id);
        const before = base?.human?.layers.province, after = d.human?.layers.province;
        if (before && after && before.length === after.length)
            for (let i = 0; i < after.length; i++)
                if (before[i] !== after[i]) {
                    if (current.has(before[i]))
                        required.add(before[i]);
                    if (current.has(after[i]))
                        required.add(after[i]);
                }
        const oldCities = new Map((base?.cities || []).map((c: any) => [c.id, c])), occupied = new Set();
        const addCityProvince = (world: any, c: any) => { if (!world || !c)
            return; const id = C.cityAffiliation(world, c).province; if (current.has(id))
            required.add(id); };
        for (const c of d.cities) {
            const old: any = oldCities.get(c.id);
            occupied.add(C.cityAffiliation(d, c).province);
            if (!old || old.x !== c.x || old.y !== c.y) {
                addCityProvince(base, old);
                addCityProvince(d, c);
            }
            oldCities.delete(c.id);
        }
        // 清空后只重建部分城市时，允许其余已清空的省份暂时没有治所。
        for (const c of oldCities.values()) {
            const id = C.cityAffiliation(base, c).province;
            if (occupied.has(id) && current.has(id))
                required.add(id);
            else
                required.delete(id);
        }
        return [...required];
    }
    // ---------- 应用到地图 / 放弃改动 ----------
    function canPublishDraft() {
        if (!on || !S || S.applying || S.buildingHistory || S.busy || !ui.modal.hidden)
            return false;
        // 未收笔的临时数据尚未进入撤销栈，flushSave 也会推迟保存。
        if (S.stroke || dragCity || S.lasso || S.roadGesture || S.geoGesture || S.riverGesture || S.draft || S.riverDraft) {
            toast('请先完成或取消当前绘制、拖动，再应用或生成世界。');
            return false;
        }
        return true;
    }
    function appliedWorldState(
        state: Record<string, unknown> & { creation?: { overlayTerrain?: boolean }; humanEdit?: { rev: number; partial?: boolean }; soloRolls?: Record<string, number> },
        d: { id: string; name: string; geoRockVal?: Uint8Array; geoOreGrade?: Uint8Array },
        asset: { hash: string; name: string; mime: string; byteLength: number }
    ) {
        const st = JSON.parse(JSON.stringify(state)) as typeof state;
        // 关联重摇拿上次编辑稿推演历史。将它留作历史底稿，最新稿只作用于当代地图。
        if (st.humanEdit?.partial) {
            // 直接上传的原图需要按原样本位深读取，再叠加编辑高程；手绘发布时的高度图可直接读取。
            const originalMap = st['terrainInput'] && (!st.creation || st.creation.overlayTerrain);
            st.creation = { ...st.humanEdit, ...(originalMap ? { overlayTerrain: true } : {}) };
        }
        if ((d.geoRockVal?.some(Boolean) || d.geoOreGrade?.some(Boolean)) && st.soloRolls) delete st.soloRolls['geology'];
        // 手绘河流随底稿保存，st.rivers 仍是生成历史时使用的河流。
        const rev = (st.humanEdit?.rev || 0) + 1;
        const pack = { hash: asset.hash, name: asset.name, mime: asset.mime, byteLength: asset.byteLength };
        return { ...st, humanEdit: { version: 1, draft: d.id, name: d.name, rev, at: Date.now(), pack } };
    }
    async function applyToMap() {
        if (!canPublishDraft())
            return;
        const session = S, d = doc();
        if (magicChanged(d)) return buildHistory();
        if (session.follow && session.baseDoc && d.name !== session.baseDoc.name && !differsFromBase(false)) {
            const previousName = d.baseWorldName;
            session.applying = true;
            const releaseBusy = holdBusy('正在保存世界名称…', session);
            d.baseWorldName = d.name;
            session.dirty = true;
            try {
                await flushSave();
                if (!on || S !== session) return;
                if (session.saveErr)
                    throw new Error(session.saveErr);
                if (!await app.renameCurrentWorld(d.name))
                    throw new Error('世界存档未能更新');
                if (!on || S !== session) return;
                session.baseDoc.name = d.name;
                session.pending = false;
                session.applying = false;
                releaseBusy();
                close();
                toast('世界名称已保存');
            }
            catch (error: any) {
                d.baseWorldName = previousName;
                session.applying = false;
                releaseBusy();
                if (on && S === session) {
                    markDirty(true, false);
                    renderTools();
                    toast('改名未保存：' + error.message);
                }
            }
            return;
        }
        if (!session.follow) {
            await buildHistory();
            return;
        }
        const stale = d.roads.filter((r: any) => r.needsRebuild);
        if (stale.length) {
            setStep('roads');
            toast('有 ' + stale.length + ' 条路线因城市变动需要处理：请按现有城市重算自动路线，或删除失效路线。');
            return;
        }
        if (!app.data || !session.baseT || !session.full) {
            toast('当前世界的地形基准未就绪，请重新打开编辑器。');
            return;
        }
        if (!differsFromBase()) {
            setPending(false);
            toast('当前修改已经应用');
            return;
        }
        const terrainChanged = terrainDiffers(d, session.baseT, session.baseDoc), geoChanged = geoDiffers(d, session.baseDoc);
        if (terrainChanged && app.isBuiltinEarth()) { toast('地球存档只接受人文修改'); return; }
        session.applying = true;
        const releaseBusy = holdBusy(terrainChanged ? '正在保存地形…' : geoChanged ? '正在应用地理修改…' : '正在应用人文修改…', session);
        renderTools();
        let surface: { key?: string; elev: Float32Array; outlineLakes?: Uint8Array; land: Uint8Array; display?: Float32Array; lakes?: Uint8Array } | null = null;
        const releaseSurface = () => {
            if (surface?.key) {
                app.call('creationClearTerrain', { key: surface.key }).catch(console.warn);
                surface = null;
            }
        };
        try {
            await assertDraftBinding(d, true);
            if (!on || S !== session) return;
            let currentElevation = session.baseDoc?.currentElevation, currentLakes = session.baseDoc?.currentLakes;
            if (terrainChanged) {
                const { data } = await terrainRequest(session, true);
                surface = data;
                if (!on || S !== session) {
                    releaseSurface();
                    return;
                }
                currentElevation = surface!.elev;
                currentLakes = surface!.outlineLakes;
                C.setHumanLand(d, surface!.land, d.W * 2, d.H * 2);
            }
            else
                updateHumanLand();
            const errs = C.check(d).filter((x: any) => x.level === 'error');
            if (errs.length) {
                releaseSurface();
                session.applying = false;
                releaseBusy();
                setStep('check');
                toast('应用前先处理：' + errs[0].text);
                return;
            }
            await flushSave();
            if (!on || S !== session) {
                releaseSurface();
                return;
            }
            if (session.saveErr)
                throw new Error('草稿保存失败：' + session.saveErr);
            checkDraftSource(d.id, session);
            // Persist the exact physical raster for replay after a reopen or export. A later
            // human-only edit carries it forward without running the natural simulation.
            const packed = C.pack({ ...d, sculptOrigin: undefined, substrateStrength: undefined }, currentElevation, currentLakes), appliedDoc = C.unpack(packed), bytes = await gzip(packed), asset = await G.WorldAssets.put(new File([bytes], d.name + '.creation', { type: 'application/octet-stream' }));
            if (!on || S !== session) {
                releaseSurface();
                return;
            }
            const st = appliedWorldState(app.state, d, asset);
            const input = C.engineInput(appliedDoc, { current: true });
            input.requiredSeatIds = requiredSeatIds(d, session.baseDoc);
            if (terrainChanged)
                input.currentElevation = currentElevation;
            const rec = await app.applyCreationCurrent(st, input, d.name !== session.baseDoc?.name ? d.name : undefined, { deferRefresh: true });
            const appliedSurface = surface;
            surface = null;
            if (!on || S !== session) {
                if (app.map) app.map.deferRaster = false;
                return;
            }
            const worldKey = rec?.key || curWorldKey();
            try {
                moveDraft(session.worldKey, worldKey, d.id);
            }
            catch (error: unknown) {
                console.warn('无法更新本机草稿关联', error);
            }
            session.worldKey = worldKey;
            d.baseWorldName = d.name;
            delete d.sculptOrigin;
            delete d.substrateStrength;
            delete d.generatedElevation;
            delete d.generatedLakes;
            session.baseDoc = appliedDoc;
            session.baseL = appliedDoc.layers;
            session.baseT = appliedDoc.terrain;
            session.full = { ...session.full, full: currentElevation || session.full.full, T: session.baseT, display: appliedSurface ? appliedSurface.display : session.full.display,
                lakes: appliedSurface ? appliedSurface.lakes : session.full.lakes, fineOutline: appliedDoc.fineOutline,
                preciseOutline: appliedDoc.preciseOutline, preciseHeight: appliedDoc.preciseHeight, preciseOrigin: appliedDoc.preciseOrigin };
            session.pending = false;
            session.applying = false;
            releaseBusy();
            close();
            toast(terrainChanged ? '地形修改已保存' : geoChanged ? '地理修改已保存，既有历史保留' : '人文修改已应用并保存；地形与既有历史保留');
        }
        catch (e: unknown) {
            releaseSurface();
            if (app.map)
                app.map.deferRaster = false;
            session.applying = false;
            releaseBusy();
            if (!on || S !== session) return;
            setPending(true);
            const err = e as { message?: string; provinceSeat?: { provinceId?: number; point?: [number, number] } };
            const issue = err?.provinceSeat, province = issue && C.entity(d, 'province', issue.provinceId);
            if (province) {
                const focus = () => {
                    S.sel.province = province.id;
                    S.sel.country = S.provCountry = province.country;
                    S.compare = false;
                    setStep('province', false, issue.point ? 'placeSeat' : 'paint');
                    $('stPanel').scrollTop = 0;
                    if (issue.point)
                        (centerOn as any)(...issue.point);
                    hint('「' + province.name + '」' + (issue.point ? '待设治所。点本省城市设为治所，点省内空地可新建治所。' : '尚无省界。请在所属国家境内绘制省界后设置治所。'));
                    toast(err?.message || String(e));
                };
                if (terrainNeedsRebuild()) {
                    renderTools();
                    await finishTerrainEdit(focus);
                }
                else
                    focus();
            }
            else {
                renderAll();
                toast((session.saveErr ? '未能应用，修改仍在当前页面，请重试保存：' : '未能应用，已保存的草稿仍可继续编辑：') + (err?.message || String(e)));
            }
        }
        finally {
            session.applying = false;
            releaseBusy();
        }
    }
    async function discardAll() {
        const d = doc(), session = S;
        if (!S.baseT || S.busy || S.applying)
            return;
        if (!(await confirmBox('放弃全部改动？', '地形、魔法、国家、省份、文化、城市与道路都回到这张地图原来的样子（可以撤销）。', '放弃改动')))
            return;
        if (!on || S !== session || S?.doc !== d || S.busy || S.applying)
            return;
        const parts = ['name', 'magic', 'terrain', 'geo', ...C.LABELS, 'cities', 'roads', 'rivers'], before = C.snapshotState(d, parts);
        before.plateSeed = d.seed;
        if (S.baseDoc) {
            d.name = S.baseDoc.name;
            Object.assign(d, C.geoInput(S.baseDoc));
            if (S.baseDoc.seed !== undefined)
                d.seed = S.baseDoc.seed;
        }
        delete d._lastPlateSeed;
        if (app.state.magic) {
            if (!d.baseState) d.baseState = G.Config.defaults();
            d.baseState.magic = structuredClone(app.state.magic);
        }
        else if (d.baseState)
            delete d.baseState.magic;
        S.nat=S.natureBinding=S.natPainted=null;
        d.generatedLakes = S.baseDoc?.generatedLakes;
        d.generatedElevation = S.baseDoc?.generatedElevation;
        d.sculptOrigin = S.baseDoc?.sculptOrigin?.slice();
        d.substrateStrength = S.baseDoc?.substrateStrength?.slice();
        d.terrain.set(S.baseT);
        if (d.fineOutline || S.baseDoc?.fineOutline) {
            if (S.baseDoc?.fineOutline)
                C.ensureFine(d).set(S.baseDoc.fineOutline);
            else
                d.fineOutline.fill(0);
        }
        if (d.preciseOutline || S.baseDoc?.preciseOutline) {
            const a = C.ensurePreciseOutline(d);
            if (S.baseDoc?.preciseOutline)
                a.set(S.baseDoc.preciseOutline);
            else
                a.fill(0);
            if (S.baseDoc?.preciseHeight)
                d.preciseHeight.set(S.baseDoc.preciseHeight);
            else
                d.preciseHeight.fill(0);
            if (S.baseDoc?.preciseOrigin)
                d.preciseOrigin.set(S.baseDoc.preciseOrigin);
            else
                d.preciseOrigin.fill(0);
        }
        if (S.baseDoc) {
            d.coastStrength.set(S.baseDoc.coastStrength);
            d.reliefStrength.set(S.baseDoc.reliefStrength);
        }
        else {
            d.coastStrength.fill(255);
            d.reliefStrength.fill(255);
        }
        if (S.baseL)
            for (const k of C.LABELS)
                if (S.baseL[k] && S.baseL[k].length === d.layers[k].length)
                    d.layers[k].set(S.baseL[k]);
        if (S.baseDoc) {
            for (const k of ['countries', 'provinces', 'cultures', 'languages', 'religions', 'cities', 'roads', 'rivers'])
                if (Array.isArray(S.baseDoc[k]))
                    d[k] = JSON.parse(JSON.stringify(S.baseDoc[k]));
                else if (k === 'rivers')
                    d[k] = [];
            d.nextId = Math.max(d.nextId, S.baseDoc.nextId);
            Object.assign(d.modes, S.baseDoc.modes);
        }
        if (S.baseDoc?.human)
            d.human = C.unpack(C.pack(S.baseDoc)).human;
        d.terrainRev++;
        S.city = S.road = S.roadNode = S.draft = S.lasso = S.riverDraft = S.riverSel = S.riverGesture = S.riverWidthPreview = S.generatedSelection = null;
        for (const k of C.LABELS)
            if (S.sel[k] != null && !C.entity(d, k, S.sel[k])) S.sel[k] = null;
        if (S.provCountry != null && !C.entity(d, 'country', S.provCountry)) S.provCountry = null;
        const afterDiscard = C.snapshotState(d, parts);
        afterDiscard.plateSeed = d.seed;
        push({ type: 'state', before, after: afterDiscard });
        changed('terrain');
        setPending(false);
        S.dirty = true;
        flushSave();
        toast('已回到原来的地图');
    }
    // 按轮廓生成地形：交给世界生成器的地形引擎（受约束的假想板块 + 侵蚀），海岸线、岛屿、湖泊不动
    // again：换一版——回到上一次按轮廓生成之前的地形，换一个随机种子重新生成（同一轮廓、同样的范围，山脉与平原的布局不同）；撤销一步回到上一版
    async function reliefFromOutline(again?: boolean) {
        if (S.busy)
            return;
        const d = doc(), scope = S.full ? S.opt.reliefScope : 'all';
        const previous = S.lastRelief, last = previous?.rev === d.terrainRev && previous.scope === scope ? previous : null;
        if (again && (!last || last.seed !== d.seed)) {
            toast('地形、范围或种子已更改，请重新按轮廓生成');
            return;
        }
        if (!again && last?.seed === d.seed && last.k === 0) {
            toast('已按当前轮廓和种子生成，可以换一版');
            return;
        }
        const input = last?.input || C.heightmap(d, S.full, true);
        if (!input.elev.some((z: any) => z > 0)) {
            toast('先画出陆地');
            return;
        }
        const { W, H } = d, N = W * H, FW = 2 * W;
        let wgt = last?.weights;
        if (scope === 'changed' && !wgt) {
            const original = d.generatedElevation && previous?.output === d.generatedElevation ? d.generatedElevation : S.full.full;
            const RAD = 6, dist = new Uint8Array(N).fill(255), q = new Int32Array(N);
            wgt = new Float32Array(N);
            let n = 0;
            for (let i = 0; i < N; i++) {
                const f = Math.floor(i / W) * 2 * FW + (i % W) * 2, z = input.elev;
                if (z[f] !== original[f] || z[f + 1] !== original[f + 1] || z[f + FW] !== original[f + FW] || z[f + FW + 1] !== original[f + FW + 1]) {
                    dist[i] = 0;
                    q[n++] = i;
                }
            }
            if (!n) {
                toast('先在地图上修改地形，或选择整个世界');
                return;
            }
            for (let h = 0; h < n; h++) {
                const i = q[h], x = i % W, y = (i / W) | 0;
                if (dist[i] >= RAD)
                    continue;
                for (const j of [y * W + (x + 1) % W, y * W + (x - 1 + W) % W, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1])
                    if (j >= 0 && dist[j] === 255) {
                        dist[j] = dist[i] + 1;
                        q[n++] = j;
                    }
            }
            for (let i = 0; i < N; i++) {
                const t = dist[i] === 255 ? 0 : 1 - dist[i] / (RAD + 1);
                wgt[i] = t * t * (3 - 2 * t);
            }
        }
        const session = S;
        const before = C.snapshotState(d, ['terrain']), k = again ? last.k + 1 : 0;
        const cfg = cfgFor(d);
        if (k)
            cfg.seed = (cfg.seed + 7919 * k) | 0;
        const r = await work('正在按轮廓生成地势…', 'creationRelief', { cfg, heightmap: input });
        if (!r || !on || S !== session || S.doc !== d)
            return;
        const full = r.full;
        if (!(full instanceof Float32Array) || full.length !== input.elev.length)
            throw Error('生成的物理高程与底稿尺寸不符');
        if (wgt)
            for (let y = 0; y < H * 2; y++)
                for (let x = 0; x < FW; x++) {
                    const f = y * FW + x, w = wgt[(y >> 1) * W + (x >> 1)];
                    if (w < 1)
                        full[f] = input.elev[f] + (full[f] - input.elev[f]) * w;
                    if (w < .5)
                        r.lakes[f] = input.outlineLakes[f];
                }
        C.installGeneratedTerrain(d, full, r.lakes);
        S.lakePreview = null;
        S.lakePaintCells = null;
        S.liveLakeCells = null;
        d.terrainRev++;
        C.touch(d, 'terrain');
        push({ type: 'state', before, after: C.snapshotState(d, ['terrain']) });
        S.lastRelief = { input, output: full, weights: wgt, k, scope, seed: d.seed, rev: d.terrainRev };
        changed('terrain');
        if (again)
            toast(`已换成第 ${k + 1} 版：海岸线没有动。撤销（Ctrl+Z）可回到上一版。`);
        else
            toast(scope === 'all' ? '已按轮廓重塑整个世界的地形：海岸线没有动。可以撤销，也可以换一版。' : '已重塑你改过的地方：新画的陆地有了山地、丘陵与平原，周围平滑衔接。不满意可以撤销。');
    }
    // ---------- 生成历史 ----------
    function publicationDialog(d: Record<string, unknown>, opener: Element | null) {
        const state = baseState(d), modal = ui.modal, rebuilding = S.follow;
        return new Promise<{ state: Record<string, unknown> & { magic?: unknown }; mode: string } | null>((resolve, reject) => {
            modal.innerHTML = `<div class="st-dlg st-publish" role="dialog" aria-modal="true" aria-labelledby="stPublishTitle">
        <h3 id="stPublishTitle">${rebuilding ? '重新推演世界' : '生成世界'}</h3>
        <div class="st-publish-body"><fieldset class="st-build-modes"><legend>生成方式</legend>
          <label><input type="radio" name="stBuildMode" value="authored" ${d['buildMode'] === 'authored' ? 'checked' : ''}><span><b>按当前编辑生成</b><small>保留已画的湖岸、人文范围、城市和道路。未画的人文区域保持空白，历史年表从空白开始。</small></span></label>
          <label><input type="radio" name="stBuildMode" value="complete" ${d['buildMode'] !== 'authored' ? 'checked' : ''}><span><b>填充所有细节</b><small>保留手绘设定，在适宜的空白地区补全国家、省份、城市与交通，再推演完整历史。</small></span></label>
        </fieldset><p>两种方式都按当前地形计算气候、河流和湖泊。开启魔法地貌可能改变海陆轮廓。${rebuilding ? '生成成功后更新这张地图。' : ''}</p>
        <details><summary>文明、军事与魔法设置</summary><div class="st-civilization wiz"></div></details></div>
        <div class="st-row"><button type="button" class="btn ghost" data-r="0">取消</button><button type="button" class="btn primary" data-r="1">${rebuilding ? '重新推演并保存' : '生成世界'}</button></div></div>`;
            const finish = (apply: boolean) => {
                const checkedRadio = modal.querySelector('input[name="stBuildMode"]:checked') as HTMLInputElement | null;
                const result = apply ? { state, mode: checkedRadio ? checkedRadio.value : 'complete' } : null;
                modal.hidden = true;
                modal.onclick = null;
                modal.onkeydown = null;
                modal.replaceChildren();
                if (opener instanceof HTMLElement && opener.isConnected)
                    opener.focus({ preventScroll: true });
                resolve(result);
            };
            try {
                G.Wizard.editCivilization(modal.querySelector('.st-civilization'), state);
            } catch (err: unknown) {
                modal.hidden = true;
                modal.onclick = null;
                modal.onkeydown = null;
                modal.replaceChildren();
                reject(err);
                return;
            }
            modal.hidden = false;
            bindStudioDialog(modal, finish);
        });
    }
    async function fillPublication(d: any, recomputeAutoHuman: any) {
        // Untouched layers are generated by the historical simulation. Its fixed
        // inputs must first include the missing parts of partially drawn layers.
        const retained = (key: any) => d.modes[key] !== 'empty' && !(recomputeAutoHuman && d.modes[key] === 'auto');
        const keep = C.retainedLayers(d,retained);
        const layers = worldLayers.filter((k: any) => keep.has(k));
        const roads = ['land', 'water'].filter((k: any) => retained(k === 'land' ? 'roads' : 'waterways'));
        if (!layers.length && !retained('cities') && !roads.length)
            return d;
        const inputs = ['human', 'layers', 'modes', 'cities', 'roads', ...Object.values(C.TABLE)];
        const copy = { ...d, ...structuredClone(Object.fromEntries(inputs.map((k: any) => [k, d[k]]))) };
        for (const layer of layers.filter((k: any) => k !== 'country' && k !== 'province'))
            await regenerateLayer(copy, layer, { publish: true });
        // The country simulation uses settlements as seeds. Complete those first
        // when a player has placed only a few towns in one corner of the map.
        if (retained('cities') || roads.length)
            await regenerateCities(copy, 'fill');
        for (const layer of layers.filter((k: any) => k === 'country' || k === 'province'))
            await regenerateLayer(copy, layer, { publish: true });
        if (copy.cities.length > 1 && roads.length)
            await regenerateTransport(copy, roads);
        return copy;
    }
    async function buildHistory() {
        if (!canPublishDraft())
            return;
        const d = doc(), editor = S, hasModes = !S.follow || !!d.buildMode, opener = document.activeElement;
        editor.buildingHistory = true;
        try {
            // 模组校验可能等待磁盘和主窗口，期间不能并行应用另一份修改。
            const releaseCheck = holdBusy('正在检查创作底稿…', editor);
            try { await assertDraftBinding(d, !!editor.follow); }
            catch (err) { if (on && S === editor) toast(String(err)); return; }
            finally { releaseCheck(); }
            if (!on || S !== editor || S.doc !== d || !ui.modal.hidden) return;
            const choice = hasModes ? await publicationDialog(d, opener) : null;
            if ((hasModes && !choice) || !on || S !== editor)
                return;
            updateHumanLand();
            const errs = C.check(choice ? { ...d, baseState: choice.state, buildMode: choice.mode } : d).filter((x: { level: string }) => x.level === 'error');
            if (errs.length) {
                toast(errs[0].text);
                return;
            }
            const authored = choice?.mode === 'authored';
            if ((authored || d.cities.length < 2) && d.roads.some((r: { needsRebuild?: boolean }) => r.needsRebuild)) {
                setStep('roads');
                toast('仍有失效路线，请先重算自动交通或删除失效路线，再生成世界。');
                return;
            }
            const changingMagic=choice ? G.MagicSettings.encodeKey(choice.state.magic)!==G.MagicSettings.encodeKey(app.state?.magic) : magicChanged(d);
            const recomputeAutoHuman = !authored && !!S.baseT && (changingMagic || terrainDiffers(d, S.baseT, S.baseDoc) || geoDiffers(d, S.baseDoc));
            const notes = [];
            const keepCities = d.modes.cities !== 'empty' && !(recomputeAutoHuman && d.modes.cities === 'auto');
            const transportKinds = !authored && keepCities && d.cities.length > 1 ? ['land', 'water'].filter((k: any) => d.modes[k === 'land' ? 'roads' : 'waterways'] === 'empty' || d.roads.some((r: any) => r.kind === k && r.needsRebuild)) : [];
            if (transportKinds.length)
                notes.push('按当前城市重新推演缺失或失效的交通');
            if (keepCities && d.cities.some((c: any) => !cityLand(d, c.x, c.y) && !Number.isInteger(c.sourceIndex) && !Number.isInteger(c.sourceCreation))) {
                toast('有城市位于水面，请先在省份与城市中将它移到陆地');
                return;
            }
            if (choice && G.MagicSettings.encodeKey(choice.state.magic) !== G.MagicSettings.encodeKey(d.baseState?.magic) &&
                !await setMagic(d, choice.state.magic)) return;
            if (!on || S !== editor)
                return;
            const grid = d.W * 2, eta = grid >= 2720 ? '3–6 分钟' : grid >= 2176 ? '2–4 分钟' : '1–2 分钟';
            const ok = choice || await confirmBox('重新推演世界与历史？', `地图会按你的改动重新推演。先生成地形并显示预览，再计算气候、水系、人文与历史。${recomputeAutoHuman ? '旧世界自动生成的国家、省份、文化、城市和道路等会重新推演；你主动编辑的人文图层仍作为设定。' : '你设定的人文图层仍作为推演依据。'}历史从文明之初重新推演，因此王朝、附庸关系和游牧部族可能与原来不同。预计 ${eta}。<br>推演成功后保存到这张地图。${notes.length ? '<br><br>补全：' + notes.join('；') + '。' : ''}`, '应用到地图', opener);
            if (!ok || !on || S !== editor)
                return;
            if (choice) {
                d.buildMode = choice.mode;
                d.baseState = choice.state;
                markDirty();
            }
            const releaseBusy = holdBusy('正在保存创作底稿…', editor);
            try {
                if (!choice && transportKinds.length) {
                    const before = C.snapshotState(d, ['roads']);
                    try {
                        await regenerateTransport(d, transportKinds);
                        if (!on || S !== editor)
                            return;
                        push({ type: 'state', before, after: C.snapshotState(d, ['roads']) });
                    }
                    catch (err: unknown) {
                        if (on && S === editor)
                            toast('交通推演失败：' + (err instanceof Error ? err.message : String(err)));
                        return;
                    }
                    renderAll();
                    markDirty();
                }
                const savedThumb = editor.thumb || thumb();
                await flushSave();
                if (!on || S !== editor)
                    return;
                if (S.saveErr)
                    throw new Error('草稿保存失败：' + S.saveErr);
                checkDraftSource(d.id, editor);
                const publication = choice?.mode === 'complete' ? await fillPublication(d, recomputeAutoHuman) : d;
                if (!on || S !== editor)
                    return;
                if (publication.roads.some((r: any) => r.needsRebuild))
                    throw new Error('仍有失效路线，请先重算自动交通或删除失效路线。');
                busy('正在保存创作底稿…');
                const st = baseState(d), rev = (S.follow && app.state?.creation?.rev || 0) + 1;
                const hm = st.earthReference ? null : publicationTerrain(d);
                if (hm) {
                    const png = G.PngDecoder.encodeHeightmap(hm.width, hm.height, hm.gray);
                    const asset = await G.WorldAssets.put(new File([png], `${d.name}·地形.png`, { type: 'image/png' }));
                    st.terrainInput = C.heightmapManifest(hm, asset);
                }
                const packBytes = await gzip(C.pack(publication, hm?.elev, hm?.outlineLakes)), pack = await G.WorldAssets.put(new File([packBytes], `${d.name}.creation`, { type: 'application/octet-stream' }));
                if (!on || S !== editor)
                    return;
                delete st.humanEdit;
                st.gv = G.Config.GEO_V; st.sv = G.Config.SOIL_V; st.hv = G.Config.HISTORY_V; // 重新推演历史的世界用最新的土壤与历史规则
                st.creation = { version: 1, draft: d.id, name: d.name, rev, at: Date.now(), ...(d.buildMode ? { buildMode: d.buildMode } : {}), recomputeAutoHuman, pack: { hash: pack.hash, name: pack.name, mime: pack.mime, byteLength: pack.byteLength } };
                releaseBusy();
                const oldKey = S.follow ? (S.worldKey || curWorldKey()) : null, returnStep = S.step, savedAt = S.savedAt;
                close();
                app.startCreationBuild(st, { name: d.name, replacesKey: oldKey,
                    onReturn: async ({ restartWorker = false }: { restartWorker?: boolean } = {}) => {
                        if (!oldKey) {
                            const ok = await open(d, { step: returnStep, savedAt }).catch((e: unknown) => {
                                toast('进入编辑失败：' + (e instanceof Error ? e.message : String(e)));
                                return false;
                            });
                            if (!ok && !on && !app.data) G.Home.show();
                            return;
                        }
                        if (!restartWorker && oldKey === curWorldKey() && app.map?.d) {
                            await editWorld(app.state, app.names?.world || d.name);
                            return;
                        }
                        if (!app.openWorldKey(oldKey, { editAfterLoad: true })) {
                            toast('原世界暂时无法打开，草稿已保存在本机。');
                            if (!on && !app.data) G.Home.show();
                        }
                    },
                    onDone: async (rec: { key?: string }, data: { countries?: Array<{ creation?: number | null; name?: string }> } | null) => {
                        const published = publication;
                        for (const c of (data && data.countries) || [])
                            if (c && c.creation != null) {
                                const e = published.countries.find((x: { id?: number; name?: string; provisional?: boolean }) => x.id === c.creation);
                                if (e && e.provisional) {
                                    e.name = c.name;
                                    delete e.provisional;
                                }
                            } /* 暂定国名换成历史里的国名，此后固定 */
                        try {
                            await saveDraft(published, savedThumb, editor, true);
                        }
                        catch (err: unknown) {
                            console.warn('更新已发布草稿失败', err);
                            return;
                        }
                        try {
                            moveDraft(oldKey, rec.key, published.id);
                        }
                        catch (err: unknown) {
                            console.warn('更新世界草稿关联失败', err);
                        }
                    },
                    onFail: () => { } });
            }
            catch (e: unknown) {
                releaseBusy();
                if (on && S === editor)
                    toast('准备推演失败：' + (e instanceof Error ? e.message : String(e)));
            }
            finally {
                releaseBusy();
            }
        }
        catch (err: unknown) {
            if (on && S === editor)
                toast('准备生成失败：' + (err instanceof Error ? err.message : String(err)));
        }
        finally {
            editor.buildingHistory = false;
            if (editor.exitAfterFailure) resumeFailedExit();
        }
    }
    // ---------- 事件 ----------
    async function onClick(e: any) {
        const t = e.target.closest('button, [data-ent], [data-cityid]');
        if (!t || !S || !on || S.busy || !ui.modal.hidden)
            return;
        if (t.dataset.act !== 'undo' && t.dataset.act !== 'redo' && pointerBlocksCommand())
            return;
        const d = doc(), session = S;
        const stillActive = () => on && S === session && S?.doc === d;
        if (t.dataset.pal) {
            S.palClosed = !S.palClosed;
            try {
                localStorage.setItem('ed-pal-closed', S.palClosed ? '1' : '0');
            }
            catch { /* 不影响当前画笔窗的开合 */ }
            renderTools();
            return;
        }
        if (t.dataset.strip) {
            goStrip(t.dataset.strip);
            return;
        }
        if (t.dataset.countryGo) {
            const dest=t.dataset.countryGo;
            if (dest==='province') requestStep('province');
            else {
                const country=C.entity(d,'country',S.sel.country);
                const civ=country?.cultureOverride ?? country?.currentCulture;
                if (dest==='language' && civ!=null) selectMapEntity(d,'culture',civ);
                requestStep('people',dest);
            }
            return;
        }
        if (t.dataset.step) {
            chooseStep(t.dataset.step);
            return;
        }
        if (t.dataset.tool) {
            const layer = curLayer(), tool = t.dataset.tool;
            if (['paint', 'erase', 'lasso', 'fill', 'annex', 'annexProvince'].includes(tool) && (layer === 'province' || layer === 'country' && d.provinces.length) && !seatScoresReady(d) && !await prepareSeatScores(d))
                return;
            if (!stillActive() || curLayer() !== layer)
                return;
            if (needsSelection(tool) && S.sel[layer] == null) {
                toast('先在地图或列表中选择要修改的对象');
                return;
            }
            if (S.step === 'roads' && roadKind(tool)) {
                S.ov.roads = true;
                showDrawingMap(true, e);
            }
            if (S.step === 'roads' && S.tool === tool) {
                syncRoadActions();
                return;
            }
            if (tool !== S.tool) {
                S.geoGesture = null;
                S.riverDraft = null;
                S.riverGesture = null;
                S.riverWidthPreview = null;
            }
            S.tool = tool;
            /* 手机横屏：选好笔就收起画笔窗，把地图让出来；点窗头可再展开（不改记住的开合） */
            if (S.step !== 'roads' && t.closest('.ed-pal-body') && matchMedia('(orientation: landscape) and (max-height: 540px)').matches) {
                guardClickThrough(e);
                S.palClosed = true;
            }
            S.roadGesture = null;
            S.draft = null;
            S.roadHover = null;
            if (S.step === 'water') {
                if (geoPenStudio(tool)) {
                    S.panelOpen = true;
                    ui.panel.hidden = false;
                    ui.tab.hidden = true;
                    S.ov.rivers = true;
                }
                riverUi();
                if (geoPenStudio(tool)) ui.panel.scrollTop = 0;
                return;
            }
            if (S.step === 'province' && ['placeSeat', 'placeCity', 'citySelect'].includes(tool)) {
                showDrawingMap(true, e);
                renderPanel();
                renderLegend();
            }
            if (S.step === 'roads') {
                if (roadKind(tool)) {
                    S.road = null;
                    S.roadNode = null;
                }
                renderPanel();
            }
            renderTools();
            draw();
            return;
        }
        if (t.dataset.entCenter) {
            const id = +t.dataset.entCenter, l = S.humanPreview?.labels.find((x: any) => x.id === id && x.kind === curLayer());
            if (l)
                centerOn(l.cx, l.cy);
            else {
                const h = d.human, L = h.layers[curLayer()], i = L.findIndex((v: any, j: any) => v === id && h.land[j]);
                if (i >= 0)
                    centerOn((i % h.W + .5) / 2, (Math.floor(i / h.W) + .5) / 2);
                else
                    toast('还没有可定位的范围。请先在陆地上涂抹或圈地。');
            }
            return;
        }
        if (t.dataset.seatCenter) {
            const c = d.cities.find((c: any) => c.id === +t.dataset.seatCenter);
            if (c)
                centerOn(c.x, c.y);
            return;
        }
        if (t.dataset.sub) {
            S.sub = t.dataset.sub;
            syncMap();
            renderAll();
            return;
        }
        if (t.dataset.prev) {
            setCompare(t.dataset.prev === 'orig');
            return;
        }
        if (t.dataset.fillMode) {
            S.fillOnly = t.dataset.fillMode === 'empty';
            renderTools();
            draw();
            return;
        }
        if (t.dataset.riverSize) {
            S.riverSize = +t.dataset.riverSize;
            renderPanel();
            draw();
            return;
        }
        if (t.dataset.segSize != null) {
            setSegWidth(+t.dataset.segSize);
            return;
        }
        if (t.dataset.riverSeg != null) {
            if (S.riverSel) {
                S.riverSel.seg = +t.dataset.riverSeg;
                S.riverSel.node = null;
            }
            riverUi();
            return;
        }
        if (t.dataset.nature) {
            S.ov.nature = t.dataset.nature;
            renderPanel();
            renderLegend();
            draw();
            return;
        }
        if (t.dataset.bindLanguage != null && curLayer() === 'language') {
            const language = C.entity(d, 'language', +t.dataset.bindLanguage);
            const owner = C.entity(d, 'culture', S.sel.culture);
            if (!language || language.culture != null || !owner) return;
            const session = S, h = C.humanView(d), L = h.layers.language, cultures = h.layers.culture;
            let outside = 0;
            for (let i = 0; i < L.length; i++)
                if (L[i] === language.id && cultures[i] !== owner.id) outside++;
            if (outside && !await confirmBox('调整语言范围？', `归入「${esc(owner.name)}」将清除「${esc(language.name)}」在该文明范围外的 ${outside} 格。语言本身保留，可撤销。`, '确认归属')) return;
            if (!on || S !== session || curLayer() !== 'language' || S.sel.culture !== owner.id || language.culture != null) return;
            const before = C.snapshotState(d, ['language']);
            language.culture = owner.id;
            if (language.src === 'auto') language.src = 'edited';
            if (outside) {
                for (let i = 0; i < L.length; i++)
                    if (L[i] === language.id && cultures[i] !== owner.id) L[i] = -1;
                C.syncHumanCoarse(d, ['language']);
            }
            C.touch(d, 'language');
            selectMapEntity(d, 'language', language.id);
            S.tool = 'pick';
            const record = { type: 'state', before, after: C.snapshotState(d, ['language']) };
            push(record);
            changed('label', null, record);
            renderTools();
            return;
        }
        if (t.dataset.del != null) {
            const layer = curLayer(), entry = C.entity(d, layer, +t.dataset.del);
            if (entry && await confirmBox(`删除「${esc(entry.name)}」？`, layer === 'country' ? '该国领土将变为无主之地，其省份也会移除。此操作可以撤销。' : layer === 'culture' ? '该文明范围将清空。所属语言保留在语言面板的「未归属语言」中，可重新归属或撤销。' : '该区域将变为空白。此操作可以撤销。', '删除')) {
                if (!stillActive() || curLayer() !== layer || !C.entity(d, layer, entry.id))
                    return;
                deleteEntities(layer, new Set([entry.id]));
            }
            return;
        }
        if (t.dataset.ent && !e.target.closest('input')) {
            const layer = curLayer();
            selectMapEntity(d, layer, +t.dataset.ent);
            if (layer === 'province') {
                const p = C.entity(d, 'province', S.sel.province);
                if (p && C.entity(d, 'country', p.country))
                    S.provCountry = S.sel.country = p.country;
            }
            S.city = null;
            S.tool = 'pick';
            renderTools();
            renderPanel();
            $('stPanel').scrollTop = 0;
            S.labelDirty = true;
            draw();
            return;
        }
        if (t.dataset.cityid) {
            const c = d.cities.find((x: any) => x.id === +t.dataset.cityid);
            if (c) {
                if (S.step === 'province') {
                    showProvinceCity(c.id);
                    centerOn(c.x, c.y);
                    return;
                }
                S.city = c.id;
                renderPanel();
                draw();
            }
            return;
        }
        if (t.dataset.fix != null) {
            const it = checked()[+t.dataset.fix];
            if (it?.fixLayer) {
                const parts = C.entityEditParts(it.fixLayer), before = C.snapshotState(d, parts);
                try {
                    const r = await regenerateLayer(d, it.fixLayer);
                    if (!stillActive())
                        return;
                    if (r.changed || r.updated || r.added || r.removed) {
                        push({ type: 'state', before, after: C.snapshotState(d, parts) });
                        changed('label');
                        toast(it.fixLayer === 'country' ? `已将 ${r.claimed ?? r.changed} 格无主陆地划入国家。` : `已补全${C.LAYER_NAME[it.fixLayer]}。`);
                    }
                    else
                        toast('当前可划分的区域已补全。');
                }
                catch (err: unknown) {
                    C.restoreState(d, before);
                    if (stillActive()) {
                        changed('label');
                        toast('补全失败：' + (err instanceof Error ? err.message : String(err)));
                    }
                }
            }
            else if (it?.fix === C.snapCities) {
                const record = it.fix(d);
                if (record) {
                    push(record);
                    changed('objects');
                }
            }
            else if (it?.fix) {
                const parts = ['terrain', ...C.LABELS, 'cities', 'roads'], before = C.snapshotState(d, parts);
                it.fix(d);
                push({ type: 'state', before, after: C.snapshotState(d, parts) });
                changed('label');
            }
            return;
        }
        const act = t.dataset.act;
        if (!act)
            return;
        if (act === 'editMagic') { await editMagic(d); return; }
        if (act === 'clearTopic') {
            const layer = curLayer(), entries = d[C.TABLE[layer]];
            if (!entries?.length)
                return;
            S.lasso = null;
            deleteEntities(layer, new Set(entries.map((entry: any) => entry.id)));
            toast(`已清空所有${C.LAYER_NAME[layer]}，可以撤销`);
            return;
        }
        if (act === 'clearRoads') {
            if (!d.roads.length)
                return;
            const parts = ['roads'], before = C.snapshotState(d, parts);
            if (d.buildMode === 'authored') {
                for (const road of d.roads)
                    C.touch(d, road.kind === 'water' ? 'waterways' : 'roads');
            } else {
                d.modes.roads = 'empty';
                d.modes.waterways = 'empty';
                d.updated = Date.now();
            }
            d.roads = [];
            S.draft = S.road = S.roadNode = S.roadGesture = S.roadHover = S.roadResult = null;
            push({ type: 'state', before, after: C.snapshotState(d, parts) });
            changed('objects');
            toast('已清空所有路线，可以撤销');
            return;
        }
        if (act === 'repairCountryShore') {
            updateHumanLand();
            const rec = C.repairCountryShore(d);
            if (rec) {
                push(rec);
                changed('label', null, rec);
            }
            toast(rec ? `已补齐 ${rec.idx.length} 个岸边陆地格，可撤销。` : '当前岸边没有可补齐的归属。');
            return;
        }
        if (act === 'splitConfedVassals') {
            const cId = S.sel.country;
            interface CSCountry { id: number; name: string; color: number[]; src?: string; liegeOverride?: number | null; currentLiege?: number | null; cultureOverride?: number | null; currentCulture?: number | null; languageOverride?: number | null; currentLanguage?: number | null; religionOverride?: number | null; currentReligion?: number | null; regimeOverride?: string; institutionOverride?: { base: string; structure?: string; impAuthority?: number }; electorOverride?: boolean; }
            interface CSProv { id: number; name: string; country: number; color?: number[]; seat?: number | null; autoSeat?: number | null; src?: string; }
            interface CSDoc { W: number; H: number; countries: CSCountry[]; provinces: CSProv[]; layers: { country: Int16Array; province: Int16Array }; cities: { id: number; capital?: boolean; country?: number }[]; }
            const docC = d as CSDoc;
            const lord = docC.countries.find((e) => e.id === cId);
            if (!lord) { toast('请先选中一个共主国。'); return; }
            const lordEffLiege = lord.liegeOverride !== undefined ? lord.liegeOverride : (lord.currentLiege ?? -1);
            if (lordEffLiege != null && lordEffLiege >= 0) { toast('该国当前仍是附庸国，请先解除宗主后再裂分独立诸侯。'); return; }
            const ownProvs = docC.provinces.filter((pv) => pv.country === cId);
            if (ownProvs.length < 2) { toast('本国至少需要 2 个省份才能裂分外围诸侯（请先去省市页划省）。'); return; }
            const capCity = docC.cities.find((ct) => ct.capital && C.cityAffiliation(d, ct).country === cId);
            const capProv = ownProvs.find((pv) => capCity && (pv.seat === capCity.id || pv.autoSeat === capCity.id)) || ownProvs[0];
            const humanC = d.human?.layers?.country as Int16Array | undefined;
            const humanP = d.human?.layers?.province as Int16Array | undefined;
            const humanLand = d.human?.land as Uint8Array | undefined;
            const cLayer = docC.layers.country, pLayer = docC.layers.province;
            const provCells = new Set<number>();
            if (humanC && humanP) {
                for (let i = 0; i < humanP.length; i++) {
                    if ((!humanLand || humanLand[i]) && humanC[i] === lord.id && humanP[i] >= 0) provCells.add(humanP[i]);
                }
            } else {
                for (let i = 0; i < pLayer.length; i++) {
                    if (cLayer[i] === lord.id && pLayer[i] >= 0) provCells.add(pLayer[i]);
                }
            }
            const splitProvs = ownProvs.filter((pv) => pv.id !== capProv.id && provCells.has(pv.id));
            if (!splitProvs.length) { toast('本国外围省份均无实际领土，无法裂分诸侯。'); return; }
            const before = C.snapshotState(d, COUNTRY_PARTS);
            const nextColor = (idx: number): number[] => {
                const h = (idx * 137.508 + 23) % 360;
                return G.Render?.hsl ? G.Render.hsl(h, 0.56, 0.64) : [180, 120 + (idx * 29) % 100, 90 + (idx * 43) % 120];
            };
            const N = docC.W * docC.H;
            const usedNames = C.usedNames ? C.usedNames(d) : new Set(docC.countries.map((e) => e.name));
            const created: CSCountry[] = [];
            const ids: ReturnType<typeof labelIdsSim> = C.labelIds(d);
            const countryIds = splitProvs.map(() => ids.take());
            d.nextId = ids.nextId;
            splitProvs.forEach((pv, idx) => {
                const nid = countryIds[idx];
                const baseNm = pv.name.replace(/(?:都护府|总督区|伯爵领|公爵领|男爵领|郡|州|府|省|封国|藩|区|领)$/, '') || pv.name;
                let vName = baseNm + '公国';
                let dup = 2;
                while (usedNames.has(vName)) vName = `${baseNm}公国${dup++}`;
                usedNames.add(vName);
                const lordCulture = lord.cultureOverride !== undefined ? lord.cultureOverride : lord.currentCulture;
                const lordLang = lord.languageOverride !== undefined ? lord.languageOverride : lord.currentLanguage;
                const lordRel = lord.religionOverride !== undefined ? lord.religionOverride : lord.currentReligion;
                const member: CSCountry = {
                    id: nid, name: vName, color: pv.color ? [...pv.color] : nextColor(nid), src: 'edited',
                    liegeOverride: lord.id,
                    ...(lordCulture != null && lordCulture >= 0 ? { cultureOverride: lordCulture } : {}),
                    ...(lordLang != null && lordLang >= 0 ? { languageOverride: lordLang } : {}),
                    ...(lordRel != null && lordRel >= 0 ? { religionOverride: lordRel } : {}),
                    regimeOverride: 'feudal',
                    institutionOverride: { base: 'feudal' },
                    electorOverride: idx < Math.min(7, splitProvs.length)
                };
                docC.countries.push(member);
                created.push(member);
                pv.country = nid;
                pv.src = 'edited';
                if (humanC && humanP) {
                    for (let i = 0; i < humanC.length; i++) {
                        if (humanC[i] === lord.id && humanP[i] === pv.id) humanC[i] = nid;
                    }
                } else {
                    for (let i = 0; i < N; i++) {
                        if (cLayer[i] === lord.id && pLayer[i] === pv.id) cLayer[i] = nid;
                    }
                }
            });
            if (humanC && humanP)
                C.syncHumanCoarse(d, ['country']);
            C.assignCapitals?.(d);
            lord.institutionOverride = { ...(lord.institutionOverride || { base: 'elective' }), structure: 'confederation', impAuthority: lord.institutionOverride?.impAuthority ?? 0.55 };
            lord.src = 'edited';
            C.touch(d, 'country');
            C.touch(d, 'province');
            push({ type: 'state', before, after: C.snapshotState(d, COUNTRY_PARTS) });
            changed('label');
            toast(`已将 ${created.length} 个外围省份裂分为独立邦联诸侯，可一步撤销。`);
            return;
        }
        if (act === 'relabelCountryProvinces') {
            const cId = S.sel.country;
            const lord = C.entity(d, 'country', cId);
            if (!lord) return;
            const ceExt = G.CultureExt, inst = G.Institutions;
            if (!ceExt || !inst) return;
            const allLibs: { id: string; cat?: string; x?: { family?: string } }[] = G.CULTURE_LIBRARIES || [];
            const civEnt = (d.cultures as { id: number; libraryId?: string }[]).find((cu) => cu.id === (lord.cultureOverride ?? lord.currentCulture));
            const rawLib = allLibs.find((l) => l.id === civEnt?.libraryId) || allLibs[0] || null;
            const instOvr = lord.institutionOverride as { base?: string; districtFamily?: string; terms?: Record<string, string> } | undefined;
            const effLib = instOvr?.districtFamily ? { ...(rawLib || {}), x: { family: instOvr.districtFamily } } : rawLib;
            const effRegime = lord.regimeOverride || lord.currentRegime || '';
            const rule = inst.buildOverride({ base: instOvr?.base || (G.AdminSys?.REGIME_TO_INSTITUTION?.[effRegime] ?? 'king'), terms: instOvr?.terms });
            const dMode = inst.districtModeOf(rule);
            const pTerms = ceExt.provinceTerms(effLib, dMode, instOvr?.terms);
            const ownProvs = (d.provinces as { id: number; name: string; country: number; src?: string; tierOverride?: string }[]).filter((pv) => pv.country === cId);
            if (!ownProvs.length) { toast('本国尚无省份可重命名。'); return; }
            const before = C.snapshotState(d, ['province']);
            const tail = /(?:都护府|总督区|镇守府|伯爵领|公爵领|男爵领|边伯领|边侯领|子爵领|边疆伯爵领|市舶司|自治市|自由市|教区|军区|军镇|兀鲁思|鄂托克|埃米尔领|土邦|图阿|采邑|封国|公国|伯国|侯国|子国|藩|[郡州府省县道路领盟畿区邑国港镇营])$/;
            let updated = 0;
            ownProvs.forEach((pv, idx) => {
                if (pv.src === 'manual') return;
                const base = pv.name.replace(tail, '') || pv.name;
                const tKey = pv.tierOverride || (idx === 0 ? 'royal' : 'mid');
                const suf = tKey === 'royal' ? pTerms.royal : tKey === 'fief' ? pTerms.major : tKey === 'minor' ? pTerms.minor : tKey === 'march' ? pTerms.march : pTerms.mid;
                pv.name = base + suf;
                if (pv.src === 'auto') pv.src = 'edited';
                updated++;
            });
            C.touch(d, 'province');
            push({ type: 'state', before, after: C.snapshotState(d, ['province']) });
            changed('label');
            toast(`已刷新 ${updated} 个省份名称，可撤销。`);
            return;
        }
        if ((act === 'autoLayer' || act === 'autoCities') && t.dataset.mode === 'all') {
            const layer = curLayer(), local = act === 'autoLayer' && t.dataset.scope !== 'world' && (layer === 'language' || layer === 'province');
            const owner = local && (layer === 'language' ? C.entity(d, 'culture', S.sel.culture) : C.entity(d, 'country', S.provCountry));
            if (local && !owner) {
                toast(layer === 'language' ? '请先选择文明' : '请先选择国家');
                return;
            }
            const what = act === 'autoCities' ? '城市' : C.LAYER_NAME[layer], scope = local ? `「${esc(owner.name)}」` : '全世界';
            const count = layer === 'province' && act === 'autoLayer' ? (local ? d.provinces.filter((p: any) => p.country === owner.id).length : d.provinces.length) : null;
            const amount = count == null ? '' : `当前范围有 ${count} 个省份。`;
            if (!(await confirmBox(`重新生成${scope}的${what}？`, `${amount}更新自动生成的${what}，保留手工创建和修改的内容。可以撤销。`, '重新生成')))
                return;
            if (!stillActive())
                return;
        }
        if (act === 'exit') {
            exitEdit();
            return;
        }
        if (act === 'toggleCityList') {
            S.cityListOpen = !S.cityListOpen;
            renderPanel();
            return;
        }
        if (act === 'togglePanel') {
            S.panelOpen = !S.panelOpen;
            ui.panel.hidden = !S.panelOpen;
            ui.tab.hidden = S.panelOpen;
            if (S.step === 'roads')
                syncRoadActions();
            return;
        }
        if (act === 'undo' || act === 'redo')
            return changeHistory(act === 'undo' ? -1 : 1);
        if (act === 'goHistory') {
            requestStep('check');
            return;
        }
        if (act === 'save') {
            saveNow();
            return;
        }
        if (act === 'apply') {
            applyToMap();
            return;
        }
        if (act === 'discard') {
            discardAll();
            return;
        }
        if (act === 'editSeatCity') {
            showProvinceCity(+t.dataset.id);
            return;
        }
        if (act === 'assignSeatCity') {
            chooseProvinceSeat(S.city);
            return;
        }
        if (act === 'setCapitalProvince') {
            const province = C.entity(d, 'province', S.sel.province);
            const seat = province && provinceSeat(d, province);
            if (seat && commitCityCapital(d, seat, province.country)) {
                toast(`已将「${province.name}」设为首都省份，治所「${seat.name}」成为骨架首都。`);
            }
            return;
        }
        if (act === 'reliefScope') {
            S.opt.reliefScope = t.dataset.v;
            renderPanel();
            return;
        }
        if (act === 'tectonic') {
            tectonic().catch((err: any) => toast('生成失败：' + err.message));
            return;
        }
        if (act === 'blank') {
            const before = C.snapshotState(d, ['terrain']);
            C.installGeneratedTerrain(d, C.oceanBase(d).full);
            if (!S.full)
                delete d.generatedElevation;
            delete d.sculptOrigin;
            delete d.substrateStrength;
            d.terrainRev++;
            d.modes.terrain = 'empty';
            push({ type: 'state', before, after: C.snapshotState(d, ['terrain']) });
            changed('terrain');
            return;
        }
        if (act === 'terrainFromOutline') {
            reliefFromOutline().catch((err: any) => toast('生成失败：' + err.message));
            return;
        }
        if (act === 'reliefAgain') {
            reliefFromOutline(true).catch((err: any) => toast('生成失败：' + err.message));
            return;
        }
        if (act === 'nature') {
            nature().catch((err: any) => toast('计算失败：' + err.message));
            return;
        }
        if (act === 'riverFinish') {
            finishRiverDraft();
            return;
        }
        if (act === 'riverUndoPt' || act === 'riverCancel')
            return rewindRiverDraft(act === 'riverCancel');
        if (act === 'riverSegPrev' || act === 'riverSegNext') {
            const sel = selRiver();
            if (sel) {
                S.riverSel.seg = clampStudio(sel.seg + (act === 'riverSegNext' ? 1 : -1), 0, sel.v.w.length - 1);
                S.riverSel.node = null;
            }
            riverUi();
            return;
        }
        if (act === 'riverNaturalize') {
          const selected = selRiver();
          if (selected) {
            const { r, v } = selected;
            if (!validRiverKnots(v.knots)) return;
            const item = riverFromKnots(r.id, v.knots, v.w);
            if (r.p.length !== item.p.length || r.p.some((point: any, i: any) => point !== item.p[i])) {
              replaceRiver(r, item, '河曲已按地形更新，节点和分段宽度保留');
              riverUi();
            } else hint('这条河已经按当前地形形成河曲');
          }
          return;
        }
        if (act === 'riverAddNode') {
            riverAddNode();
            return;
        }
        if (act === 'riverDelNode') {
            riverDelNode();
            return;
        }
        if (act === 'riverDelete') {
            riverDelete();
            return;
        }
        if (act === 'riverClear') {
            if ((d.rivers || []).length && await confirmBox('清除全部手绘河流？', '画的河道和截断都会移除，水系回到按地形推演的样子。此操作可以撤销。', '全部清除')) {
                if (!stillActive())
                    return;
                setRivers(d, [], '已清除全部手绘河流');
            }
            return;
        }
        if (act === 'humanSim') {
            humanSim().catch((err: any) => toast('生成失败：' + err.message));
            return;
        }
        if (act === 'autoLayer') {
            const layer = curLayer();
            if (layer === 'province' && !d.countries.length) {
                toast('请先画国家');
                return;
            }
            const local = layer === 'province' && t.dataset.scope !== 'world', countryId = local ? S.provCountry : null;
            if (local && !C.entity(d, 'country', countryId)) {
                toast('请先选择国家');
                return;
            }
            const byCulture = layer === 'language' && t.dataset.scope !== 'world' || t.dataset.scope === 'culture';
            const culture = byCulture ? S.sel.culture : null;
            if (byCulture && !C.entity(d, 'culture', culture)) {
                toast('请先选择文明');
                return;
            }
            const countKey = layer === 'province' ? 'count_province_country' : 'count_' + layer;
            const field = t.dataset.scope === 'world' ? null : $('stPanel').querySelector(`input[data-opt="${countKey}"]`), count = field?.value ? clampStudio(Math.round(+field.value), 1, 600) : null;
            const parts = C.entityEditParts(layer), before = C.snapshotState(d, parts), mode = t.dataset.mode;
            try {
                const r = await regenerateLayer(d, layer, { mode, count, country: countryId, culture });
                if (!stillActive())
                    return;
                if (!(r.changed || r.added || r.updated || r.removed)) {
                    toast('当前划分与推演结果一致，或可更新的区域已由手工设定。');
                    return;
                }
                const record = { type: 'state', before, after: C.snapshotState(d, parts) };
                push(record);
                const list = d[C.TABLE[layer]].filter((e: { country?: number; culture?: number }) => (!local || e.country === countryId) && (layer !== 'language' || e.culture === culture));
                S.sel[layer] = t.dataset.scope === 'world' ? null : (list.find((e: { id: number }) => e.id === S.sel[layer]) || list[0])?.id ?? null;
                refreshAfterUndo(record, 1);
                toast(layer === 'province' ? `划省完成，新增 ${r.added} 个省份。` : C.LAYER_NAME[layer] + '推演完成');
            }
            catch (err: unknown) {
                C.restoreState(d, before);
                if (stillActive()) {
                    changed('label');
                    toast('生成失败：' + (err instanceof Error ? err.message : String(err)));
                }
            }
            return;
        }
        if (act === 'autoCities') {
            if (d.provinces.length && !await prepareSeatScores(d))
                return;
            if (!stillActive())
                return;
            const parts = t.dataset.mode === 'all' ? ['cities', 'province', 'roads'] : ['cities', 'province'];
            const before = C.snapshotState(d, parts);
            try {
                const regional = t.dataset.scope === 'culture';
                if (regional && !C.entity(d, 'culture', S.sel.culture))
                    throw Error('请先选择文明');
                const result = await regenerateCities(d, t.dataset.mode, null, regional ? S.sel.culture : null);
                if (!stillActive())
                    return;
                if (result.added || result.removed) {
                    if (!regional)
                        C.ensureProvinceSeats(d, d.provinces.map((p: { id: number }) => p.id));
                    push({ type: 'state', before, after: C.snapshotState(d, parts) });
                    changed('objects');
                    toast(`已生成 ${result.added} 座城市${result.removed ? `，替换 ${result.removed} 座自动城市` : ''}。`);
                }
                else
                    toast(result.reached ? `现有 ${d.cities.length} 座城市，已达到目标数量。` : '当前地形没有更多合适的新城址。');
            }
            catch (err: unknown) {
                C.restoreState(d, before);
                if (stillActive()) {
                    changed('objects');
                    toast('城市推演失败：' + (err instanceof Error ? err.message : String(err)));
                }
            }
            return;
        }
        if (act === 'placeRoadCities') {
            setStep('province', false, 'placeCity');
            return;
        }
        if (act === 'repairTransport') {
            const unknown = d.roads.filter((r: { src?: string }) => r.src === 'unknown').length;
            const detail = unknown ? '另有 ' + unknown + ' 条线路未记录来源，也将一起重算。' : '';
            const scope = d.cities.length < 2 ? '城市不足两座，只清理已失效的自动路线和失效的来源不明路线。' : '将替换自动陆路与航线。' + detail;
            if (!(await confirmBox('重算自动交通？', scope + '手绘或手动修改过的线路会保留，此操作可撤销。', '重算交通')))
                return;
            if (!stillActive() || S.busy)
                return;
            await generateRoads(d, null, 'all', false, true);
            return;
        }
        if (act === 'autoRoads') {
            const regional = t.dataset.scope === 'culture';
            if (regional && !C.entity(d, 'culture', S.sel.culture)) {
                toast('请先选择文明');
                return;
            }
            if (!S.busy)
                await generateRoads(d, t.dataset.kind, t.dataset.mode, t.dataset.cities === 'fill', false, regional ? S.sel.culture : null);
            return;
        }
        if (act === 'addEnt') {
            const layer = curLayer();
            if (layer === 'language' && !C.entity(d, 'culture', S.sel.culture)) {
                hint('请先选择文明');
                return;
            }
            if (layer === 'province' && !C.entity(d, 'country', S.provCountry)) {
                hint('请先选择国家');
                return;
            }
            if (layer === 'province' && !await prepareSeatScores(d))
                return;
            if (!stillActive() || curLayer() !== layer || (layer === 'province' && !C.entity(d, 'country', S.provCountry)))
                return;
            const validSpeciesIds = layer === 'culture' ? new Set(C.cultureSpecies(d).map((s: { id: string }) => s.id)) : null;
            const inheritedSpecies = layer === 'culture' ? C.entity(d, 'culture', S.sel.culture)?.species : undefined;
            const safeSpecies = inheritedSpecies && validSpeciesIds?.has(inheritedSpecies) ? inheritedSpecies : undefined;
            const before = C.snapshotState(d, [C.TABLE[layer]]), props = layer === 'province' ? { country: S.provCountry } : layer === 'language' ? { culture: S.sel.culture } : layer === 'culture' ? { subsistence: null, ...(safeSpecies ? { species: safeSpecies } : {}) } : {};
            let e2;
            try { e2=C.addEntity(d,layer,props); }
            catch (err: any) { toast(err.message); return; }
            C.touch(d,layer);
            selectMapEntity(d, layer, e2.id);
            (S.genOpen ||= {})[layer]=false;
            if (S.uiSearch) S.uiSearch[layer]='';
            $('stPanel').scrollTop = 0;
            if (!['paint', 'lasso', 'fill'].includes(S.tool))
                S.tool = 'paint';
            push({ type: 'state', before, after: C.snapshotState(d, [C.TABLE[layer]]) });
            renderTools();
            changed('table');
            return;
        }
        if (act === 'clearOrigin') {
            const layer = curLayer(), e2 = C.entity(d, layer, S.sel[layer]);
            if (e2) {
                const before = C.snapshotState(d, [layer]);
                e2.origin = null;
                if (e2.src === 'auto')
                    e2.src = 'edited';
                C.touch(d, layer);
                push({ type: 'state', before, after: C.snapshotState(d, [layer]) });
                changed('table');
            }
            return;
        }
        if (act === 'delCity' || act === 'clearCities') {
            const all = act === 'clearCities';
            const city = all ? null : d.cities.find((c: any) => c.id === S.city);
            if (all ? !d.cities.length : !city)
                return;
            const confirmed = all
                ? await confirmBox(`清空全世界的 ${d.cities.length} 座城市？`, '首都和省会也会清空。国家、省界和已有交通线都会保留。可一次撤销。', '清空所有城市')
                : await confirmBox(`删除「${esc(city.name)}」？`, '关联的自动路线需要重算。若这座城是治所，将在省内重新选址。此操作可以撤销。', '删除');
            if (!confirmed || !stillActive())
                return;
            if (!all && !d.cities.some((c: { id: number }) => c.id === city.id))
                return;
            const ids = new Set(all ? d.cities.map((c: { id: number }) => c.id) : [city.id]);
            const seats = d.provinces.filter((p: { seat?: number; autoSeat?: number }) => ids.has(p.seat) || ids.has(p.autoSeat));
            if (!all && seats.length && !await prepareSeatScores(d))
                return;
            if (!stillActive())
                return;
            const parts = ['cities', 'roads', 'provinces'], before = C.snapshotState(d, parts);
            const capitalProvince = city?.capital && seats.find((p: any) => provinceSeat(d, p) === city);
            d.cities = d.cities.filter((c: any) => !ids.has(c.id));
            for (const r of d.roads) {
                if (!ids.has(r.a) && !ids.has(r.b) && !(all && r.needsRebuild))
                    continue;
                if (ids.has(r.a))
                    r.a = null;
                if (ids.has(r.b))
                    r.b = null;
                if (all) {
                    // 保留线形。已解除城市端点的路线可独立应用到地图。
                    if (r.src === 'auto')
                        r.src = 'edited';
                    delete r.needsRebuild;
                }
                else if (r.src === 'auto')
                    r.needsRebuild = true;
                C.touch(d, r.kind === 'land' ? 'roads' : 'waterways');
            }
            for (const p of seats) {
                if (ids.has(p.seat)) {
                    p.seat = null;
                    C.touch(d, 'province');
                }
                if (ids.has(p.autoSeat))
                    p.autoSeat = null;
            }
            if (!all) {
                C.ensureProvinceSeats(d, seats.map((p: any) => p.id));
                const capitalSeat = capitalProvince && provinceSeat(d, capitalProvince);
                if (capitalSeat)
                    setCityCapital(d, capitalSeat, capitalProvince.country);
                C.assignCapitals(d);
            }
            S.city = S.roadResult = null;
            if (!d.cities.length && d.buildMode !== 'authored') {
                d.modes.cities = 'empty';
                d.updated = Date.now();
            } else {
                C.touch(d, 'cities');
            }
            push({ type: 'state', before, after: C.snapshotState(d, parts) });
            changed('objects');
            if (all)
                toast(`已清空 ${ids.size} 座城市，可以撤销`);
            return;
        }
        if (act === 'addRoadMidpoint') {
            addRoadMidpoint(e);
            return;
        }
        if (act === 'deleteRoadNode') {
            deleteSelectedRoadNode();
            return;
        }
        if (act === 'cancelRoad') {
            cancelRoadDraft();
            return;
        }
        if (act === 'delRoad') {
            deleteRoad();
            return;
        }
        if (act === 'completeAll') {
            if (S.busy) return;
            try {
                assertLandAndSea(d);
            }
            catch (err: unknown) {
                toast(err instanceof Error ? err.message : String(err));
                return;
            }
            const parts = [...C.LABELS, 'cities', 'roads'], before = C.snapshotState(d, parts);
            const releaseBusy = holdBusy('正在补全全部人文图层…', session);
            try {
                if (await completeAll(d)) {
                    if (!stillActive())
                        return;
                    push({ type: 'state', before, after: C.snapshotState(d, parts) });
                    changed('label');
                }
                else if (stillActive())
                    toast('当前各图层已无可补充的内容。');
            }
            catch (err: unknown) {
                C.restoreState(d, before);
                if (stillActive()) {
                    changed('label');
                    toast('补全失败：' + (err instanceof Error ? err.message : String(err)));
                }
            }
            finally {
                releaseBusy();
            }
            return;
        }
        if (act === 'buildHistory') {
            buildHistory();
            return;
        }
    }
