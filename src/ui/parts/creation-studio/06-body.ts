    async function completeAll(d: any) {
        updateHumanLand();
        const initialCityCount = d.cities.length;
        let modified = false;
        for (const layer of worldLayers) {
            if (layer === 'province' && !d.countries.length)
                continue;
            const result = await regenerateLayer(d, layer);
            if (result.changed || result.added || result.updated || result.removed)
                modified = true;
        }
        const cities = await regenerateCities(d, 'fill');
        if (cities.added || cities.removed)
            modified = true;
        const kinds = ['land', 'water'].filter((k) => d.cities.length !== initialCityCount ||
            d.modes[k === 'land' ? 'roads' : 'waterways'] === 'empty' || d.roads.some((r: any) => r.kind === k && r.needsRebuild));
        if (kinds.length && d.cities.length > 1) {
            const roads = await regenerateTransport(d, kinds);
            if (roads.added || roads.removed)
                modified = true;
        }
        return modified;
    }
    function deleteEntities(layer: any, ids: any) {
        const d = doc(), parts = C.entityEditParts(layer), before = C.snapshotState(d, parts);
        C.removeEntities(d, layer, ids);
        if (layer === 'culture' && ids.has(S.sel.culture)) S.sel.language = null;
        if (ids.has(S.sel[layer]))
            S.sel[layer] = null;
        if (layer === 'country' && ids.has(S.provCountry))
            S.provCountry = null;
        if (layer === 'country' && !C.entity(d, 'province', S.sel.province))
            S.sel.province = null;
        const record = { type: 'state', before, after: C.snapshotState(d, parts) };
        push(record);
        changed('label', null, record);
    }
    function onInput(e: any) {
        const t = e.target, d = doc();
        if (!S)
            return;
        if (t.dataset.riverWidth === 'segment') {
            previewRiverWidth(t);
            return;
        }
        if (t.dataset.search) {
            const key = t.dataset.search, q = t.value.trim().toLocaleLowerCase();
            (S.uiSearch ||= {})[key] = t.value;
            t.parentElement.querySelectorAll('[data-search-name]').forEach((row: any) => { row.hidden = !row.dataset.searchName.includes(q); });
            return;
        }
        if (t.dataset.brush) {
            const k = t.dataset.brush, v = +t.value;
            brush()[k] = v;
            t.nextElementSibling.textContent = k === 'size' ? v : Math.round(v * 100);
            if (k === 'size') {
                const em = ui.bar.querySelector('.ed-pal-head em');
                if (em)
                    em.textContent = (v < 1 ? '细笔 ' : '') + v;
            }
            draw();
            return;
        }
        if (t.dataset.ename !== undefined)
            renameEntity(d, t);
    }
    function renameEntity(d: any, field: any) {
        const layer = curLayer(), entity = C.entity(d, layer, +field.dataset.ename);
        if (!entity)
            return;
        const snapshot = () => ({ name: entity.name, src: entity.src, provisional: entity.provisional, mode: d.modes[layer] });
        let record = field._peopleRename;
        if (!record || S.undo.at(-1) !== record)
            record = { type: 'entityName', layer, id: entity.id, before: snapshot() };
        const name = field.value.trim() || record.before.name;
        if (entity.name === name)
            return;
        if (field._peopleRename === record)
            S.undo.pop();
        if (name === record.before.name) {
            C.applyRecord(d, record, -1);
            delete field._peopleRename;
        }
        else {
            entity.name = name;
            delete entity.provisional;
            if (entity.src === 'auto')
                entity.src = 'edited';
            C.touch(d, layer);
            record.after = snapshot();
            delete record.bytes;
            push(record);
            field._peopleRename = record;
        }
        const row = $('stPanel').querySelector(`[data-ent="${entity.id}"]`);
        if (row) {
            row.querySelector('span').textContent = name;
            row.querySelector('small').textContent = entity.src === 'auto' ? '自动' : entity.src === 'edited' ? '已改' : '';
            row.dataset.searchName = name.toLocaleLowerCase();
            row.hidden = !row.dataset.searchName.includes((S.uiSearch?.[layer] || '').trim().toLocaleLowerCase());
        }
        const target = ui.bar.querySelector('.ed-target');
        if (target)
            target.textContent = (S.tool === 'erase' ? '只擦除：' : '目标：') + name;
        const label = S.politicalLabels?.find((item: any) => item.kind === layer && item.id === entity.id);
        if (label)
            label.name = name;
        markDirty(true, false);
        if (name === record.before.name || (S.follow && S.baseDoc && name === C.entity(S.baseDoc, layer, entity.id)?.name))
            setPending(differsFromBase(), false);
        renderSteps();
        draw();
    }
    function setCityCapital(d: any, city: any, countryId: any) {
        if (city.capital)
            return false;
        for (const other of d.cities) {
            if (other.capital && C.cityAffiliation(d, other).country === countryId)
                other.capital = false;
        }
        city.capital = true;
        if (city.src === 'auto')
            city.src = 'edited';
        C.touch(d, 'cities');
        return true;
    }
    function commitCityCapital(d: any, city: any, countryId: any) {
        if (city.capital)
            return false;
        const before = C.snapshotState(d, ['cities']);
        setCityCapital(d, city, countryId);
        push({ type: 'state', before, after: C.snapshotState(d, ['cities']) });
        changed('objects');
        return true;
    }
    function changeCityField(d: any, field: any) {
        const city = d.cities.find((c: any) => c.id === S.city);
        if (!city)
            return;
        const key = field.dataset.city;
        const info = C.cityInfo(d, city);
        if (key === 'capital') {
            if (field.checked && info.country)
                commitCityCapital(d, city, info.country.id);
            return;
        }
        let value = field.value;
        if (key === 'name') {
            value = value.trim() || city.name;
            field.value = value;
        }
        else if (key === 'pop') {
            value = field.valueAsNumber;
            if (!Number.isSafeInteger(value) || value < 0) {
                field.value = info.pop ?? '';
                toast('人口必须是非负整数。');
                return;
            }
        }
        if (value === (key === 'pop' || key === 'type' ? info[key] : city[key]))
            return;
        const before = C.snapshotState(d, ['cities']);
        city[key] = value;
        if (city.src === 'auto')
            city.src = 'edited';
        C.touch(d, 'cities');
        push({ type: 'state', before, after: C.snapshotState(d, ['cities']) });
        // Clicking another control commits the input before that control's click event.
        if (key === 'name' || key === 'pop') {
            markDirty(true, false);
            if (key === 'name') {
                const panel = $('stPanel'), row = panel.querySelector(`[data-cityid="${city.id}"]`);
                if (row) {
                    row.firstElementChild.textContent = city.name;
                    if (row.hasAttribute('data-search-name')) {
                        row.dataset.searchName = city.name.toLocaleLowerCase();
                        row.hidden = !row.dataset.searchName.includes((S.uiSearch?.cities || '').trim().toLocaleLowerCase());
                    }
                }
                const seat = panel.querySelector(`[data-prov-seat] option[value="${city.id}"]`);
                if (seat)
                    seat.textContent = city.name;
                if (S.step === 'province' && C.entity(d, 'province', S.sel.province)?.autoSeat === city.id) {
                    const autoOption = panel.querySelector('[data-prov-seat] option[value=""]');
                    if (autoOption)
                        autoOption.textContent = '自动（' + city.name + '）';
                }
                draw();
            }
            return;
        }
        changed('objects');
    }
    function onChange(e: any) {
        if (!S)
            return;
        const t = e.target, d = doc();
        if (t.dataset.riverWidth) {
            const isSource = t.dataset.riverWidth === 'source';
            const selected: any = isSource ? null : selRiver();
            const metres = riverWidthValue(t, selected?.seg > 0 || !!selected?.r.channel);
            if (!Number.isFinite(metres)) {
                toast('河宽可输入 0.1 至 50000 米');
                const width = isSource ? S.riverWidth : selected?.v.w[selected.seg];
                t.value = width || '';
                if (!isSource) {
                    S.riverWidthPreview = null;
                    syncRiverWidthLabel(width);
                    draw();
                }
                return;
            }
            if (isSource) {
                S.riverWidth = metres;
                if (S.riverDraft) S.riverDraft.size = metres;
                draw();
            } else setSegWidth(metres);
            return;
        }
        if (t.dataset.opt === 'land') {
            const { min, max } = G.Config.CUSTOM.land[0];
            if (!Number.isFinite(t.valueAsNumber)) {
                t.value = S.opt.land;
                return;
            }
            const value = +clampStudio(t.valueAsNumber, min, max).toFixed(1);
            t.value = S.opt.land = value;
            const state = d.baseState || (d.baseState = baseState(d));
            state.custom.land = { on: true, v: { landPercent: value } };
            markDirty();
            return;
        }
        if (t.hasAttribute('data-protect-coast')) {
            S.brushes.terrain.protectCoast = t.checked;
            return;
        }
        if (t.dataset.ename !== undefined) {
            t.value = C.entity(d, curLayer(), +t.dataset.ename)?.name || '';
            delete t._peopleRename;
            return;
        }
        if (t.dataset.opt) {
            const k = t.dataset.opt;
            if (k === 'res') {
                resampleTo(+t.value);
                return;
            }
            if (k === 'seed') {
                if (!S.follow) {
                    d.seed = parseInt(t.value, 10) | 0;
                    markDirty();
                }
            }
            else if (k === 'provCountry') {
                const country = t.value !== '' && C.entity(d, 'country', +t.value);
                S.provCountry = S.sel.country = country ? country.id : null;
                const p = C.entity(d, 'province', S.sel.province);
                if (!p || p.country !== S.provCountry) {
                    S.sel.province = null;
                    S.city = null;
                    S.tool = 'pick';
                }
                S.labelDirty = true;
                renderTools();
                renderPanel();
                draw();
            }
            else
                S.opt[k] = +t.value;
            return;
        }
        if (t.dataset.countryAttr) {
            changeCountryField(d,t);
            return;
        }
        if (t.hasAttribute('data-prov-seat')) {
            chooseProvinceSeat(t.value === '' ? null : +t.value);
            return;
        }
        if (t.dataset.ecolor) {
            const layer = curLayer(), e2 = C.entity(d, layer, +t.dataset.ecolor);
            if (e2) {
                const before = C.snapshotState(d, [C.TABLE[layer]]);
                e2.color = unhex(t.value);
                if (e2.src === 'auto')
                    e2.src = 'edited';
                C.touch(d, layer);
                push({ type: 'state', before, after: C.snapshotState(d, [C.TABLE[layer]]) });
                changed('label');
            }
            return;
        }
        if (t.hasAttribute('data-culture-scope')) {
            selectMapEntity(d, 'culture', t.value === '' ? null : +t.value);
            if (curLayer() === 'language')
                S.tool = 'pick';
            S.labelDirty = true;
            renderTools();
            renderPanel();
            draw();
            return;
        }
        if (t.dataset.eattr) {
            const layer = curLayer(), e2 = C.entity(d, layer, S.sel[layer]);
            if (e2) {
                const before = C.snapshotState(d, [C.TABLE[layer]]);
                if (layer === 'religion' && t.dataset.eattr === 'lib') {
                    const libraries = C.religionLibraries(d), old = libraries.find((l: any) => l.id === e2.lib);
                    const lib = libraries.find((l: any) => l.id === t.value);
                    if (lib.color && (!old?.color || old.color.every((v: any,i: any) => v === e2.color[i]))) e2.color = [...lib.color];
                    if (e2.provisional) e2.name = C.religionName(d, lib, e2.id);
                    e2.type = lib.type;
                }
                e2[t.dataset.eattr] = t.value || null;
                if (layer === 'culture' && t.dataset.eattr === 'libraryId') {
                    e2.library = C.cultureLibraries(d).find((l: any) => l.id === e2.libraryId).label;
                    if (e2.provisional) e2.name = C.placeNamer(d)('culture', 0, 0, e2);
                }
                if (e2.src === 'auto')
                    e2.src = 'edited';
                C.touch(d, layer);
                push({ type: 'state', before, after: C.snapshotState(d, [C.TABLE[layer]]) });
                changed('table');
            }
            return;
        }
        if (t.dataset.ov) {
            S.ov[t.dataset.ov] = t.checked;
            if (t.dataset.ov === 'suit' && t.checked)
                refreshSuitability();
            renderLegend();
            S.labelDirty = true;
            draw();
            return;
        }
        if (t.dataset.city) {
            changeCityField(d, t);
            return;
        }
        if (t.hasAttribute('data-road-grade')) {
            const kind = roadKind(S.tool);
            if (S.step !== 'roads' || !kind)
                return;
            if (!(kind === 'land' && t.value === 'auto') && !roadClasses(kind).some(([key]: any) => key === t.value))
                return;
            S.roadGrade[kind] = t.value;
            if (S.draft?.kind === kind) {
                S.draft.cls = t.value;
                draw(true);
            }
            return;
        }
        if (t.dataset.road) {
            const r = d.roads.find((x: any) => x.id === S.road);
            if (!r || r.needsRebuild || r.cls === t.value || !roadClasses(r.kind).some(([key]: any) => key === t.value))
                return;
            const layer = r.kind === 'land' ? 'roads' : 'waterways';
            const before = { cls: r.cls, src: r.src, mode: d.modes[layer] };
            r.cls = t.value;
            if (r.src !== 'manual')
                r.src = 'edited';
            C.touch(d, layer);
            push({ type: 'roadClass', id: r.id, layer, before, after: { cls: r.cls, src: r.src, mode: d.modes[layer] } });
            changed('objects');
        }
    }
    function onKey(e: any) {
        if (!S || !on || S.busy || ui.modal.querySelector('.st-publish, .mge'))
            return;
        if (e.target.dataset?.riverWidth === 'segment' && e.key === 'Escape') {
            const selected = selRiver();
            const width = selected?.v.w[selected.seg];
            e.preventDefault();
            e.target.value = width || '';
            S.riverWidthPreview = null;
            syncRiverWidthLabel(width);
            draw();
            return;
        }
        if (e.target.matches('[data-river-width]') && e.key === 'Enter') {
            e.preventDefault();
            e.target.blur();
            return;
        }
        if (e.target.matches('input, select, textarea'))
            return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
            e.preventDefault();
            if (S.roadGesture) {
                cancelRoadGesture();
                return;
            }
            e.shiftKey ? redo() : undo();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
            e.preventDefault();
            if (S.roadGesture)
                cancelRoadGesture();
            else
                redo();
            return;
        }
        if (S.step === 'water' && (S.riverDraft && S.tool === 'riverDraw' || S.tool === 'riverEdit' && selRiver()) && ['Escape', 'Enter', 'Delete', 'Backspace'].includes(e.key)) {
            e.preventDefault();
            if (e.repeat || S.riverGesture || S.ro || S.compare)
                return;
            if (S.riverDraft && S.tool === 'riverDraw') {
                if (e.key === 'Enter')
                    finishRiverDraft();
                else if (e.key === 'Escape')
                    S.riverDraft = null;
                else {
                    S.riverDraft.knots.length -= 2;
                    if (!S.riverDraft.knots.length)
                        S.riverDraft = null;
                }
                riverUi();
                riverHint();
                return;
            }
            if (S.tool === 'riverEdit' && selRiver()) {
                if (e.key === 'Escape' || e.key === 'Enter')
                    S.riverSel = null;
                else if (S.riverSel.node != null)
                    riverDelNode();
                else
                    riverDelete();
                riverUi();
                riverHint();
                return;
            }
        }
        if (e.key === 'Escape' && S.step === 'roads') {
            S.roadNode = null;
            cancelRoadGesture();
            cancelRoadDraft();
            return;
        }
        if (e.key === 'Escape') {
            S.lasso = null;
            provinceTap = null;
            cancelStroke();
            if (S.step === 'province' && ['placeSeat', 'placeCity'].includes(S.tool)) {
                S.panelOpen = true;
                ui.panel.hidden = false;
                ui.tab.hidden = true;
            }
            if (['country', 'province', 'people'].includes(S.step)) {
                S.tool = 'pick';
                renderTools();
            }
            draw();
            return;
        }
        if (e.key === 'Tab' && S.follow && !e.repeat) {
            e.preventDefault();
            setCompare(true);
            const endCompare = () => {
                if (on)
                    setCompare(false);
                window.removeEventListener('keyup', upTab);
                window.removeEventListener('blur', endCompare);
            };
            function upTab(ev: any) { if (ev.key === 'Tab') endCompare(); }
            window.addEventListener('keyup', upTab);
            window.addEventListener('blur', endCompare);
            return;
        }
        if (e.key === ' ') {
            e.preventDefault();
            if (e.repeat || S.space)
                return;
            S.space = true;
            const endSpace = () => {
                if (S)
                    S.space = false;
                window.removeEventListener('keyup', upSpace);
                window.removeEventListener('blur', endSpace);
            };
            function upSpace(ev: any) { if (ev.key === ' ') endSpace(); }
            window.addEventListener('keyup', upSpace);
            window.addEventListener('blur', endSpace);
            return;
        }
        if (e.key === '[' || e.key === ']') {
            const b = brush(), small = ['land', 'sea'].includes(S.tool), step = small && b.size <= 1 ? 0.5 : 1;
            b.size = clampStudio(b.size + (e.key === ']' ? step : -step), small ? 0.5 : 1, 40);
            renderTools();
            draw();
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && S.step === 'province' && S.city != null) {
            const b = document.createElement('button');
            b.dataset['act'] = 'delCity';
            onClick({ target: b });
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && S.step === 'roads' && S.road != null) {
            e.preventDefault();
            if (e.repeat || S.roadGesture || S.ro || S.compare)
                return;
            if (S.roadNode != null)
                deleteSelectedRoadNode();
            else
                deleteRoad();
        }
    }
    function setCompare(value: any) {
        if (value && S.roadGesture)
            cancelRoadGesture();
        S.compare = value;
        if (app.map) {
            app.map.refreshRaster?.();
            app.map.draw();
        }
        renderTools();
        renderLegend();
        draw();
    }
    function toast(t: string) { if (app && app.toast)
        app.toast(t, 5000); }
    function confirmBox(title: string, html: string, ok: string) {
        return new Promise<boolean>((res) => {
            const m = $('stModal');
            m.hidden = false;
            m.innerHTML = `<div class="st-dlg"><h3>${title}</h3><p>${html}</p><div class="st-row"><button class="btn ghost" data-r="0">取消</button><button class="btn primary" data-r="1">${ok}</button></div></div>`;
            m.onclick = (e: any) => { const b = e.target.closest('[data-r]'); if (!b && e.target !== m)
                return; m.hidden = true; m.innerHTML = ''; res(!!(b && b.dataset.r === '1')); };
        });
    }
    function resampleTo(res: any) {
        const d = doc(), W2 = res / 2, H2 = res / 4;
        if (W2 === d.W)
            return;
        const W = d.W, H = d.H, N2 = W2 * H2, map = new Int32Array(N2);
        const oldHuman = C.humanView(d), FW2 = W2 * 2, FH2 = H2 * 2, fineMap = new Int32Array(FW2 * FH2), human = { W: FW2, H: FH2, land: new Uint8Array(FW2 * FH2), layers: {} };
        for (let y = 0; y < FH2; y++)
            for (let x = 0; x < FW2; x++)
                fineMap[y * FW2 + x] = Math.min(oldHuman.H - 1, Math.floor((y + .5) * oldHuman.H / FH2)) * oldHuman.W + Math.min(oldHuman.W - 1, Math.floor((x + .5) * oldHuman.W / FW2));
        for (let i = 0; i < fineMap.length; i++)
            human.land[i] = oldHuman.land[fineMap[i]];
        for (const k of C.LABELS) {
            const L = (human.layers as any)[k] = new Int16Array(fineMap.length), source = (oldHuman.layers as any)[k];
            for (let i = 0; i < L.length; i++)
                L[i] = source[fineMap[i]];
        }
        for (let y = 0; y < H2; y++)
            for (let x = 0; x < W2; x++)
                map[y * W2 + x] = Math.min(H - 1, Math.floor((y + 0.5) * H / H2)) * W + Math.min(W - 1, Math.floor((x + 0.5) * W / W2));
        let physical, resampledLakes;
        if (d.generatedElevation) {
            const src = C.composite(d, terrainBase()).elev;
            const lake = C.outlineLakes(d, src, terrainBase());
            resampledLakes = Uint8Array.from(fineMap, (i: number) => lake[i]);
            physical = new Float32Array(N2 * 4);
            for (let y = 0; y < H2 * 2; y++)
                for (let x = 0; x < W2 * 2; x++) {
                    const sy = Math.min(H * 2 - 1, Math.floor((y + 0.5) * H / H2));
                    const sx = Math.min(W * 2 - 1, Math.floor((x + 0.5) * W / W2));
                    physical[y * W2 * 2 + x] = src[sy * W * 2 + sx];
                }
        }
        const T = new Float32Array(N2);
        for (let i = 0; i < N2; i++)
            T[i] = d.terrain[map[i]];
        d.terrain = T;
        if (d.substrateStrength) {
            const old = d.substrateStrength;
            d.substrateStrength = Uint8Array.from(map, (i: any) => old[i]);
        }
        if (d.sculptOrigin) {
            const old = d.sculptOrigin;
            d.sculptOrigin = Float32Array.from(map, (i: any) => old[i]);
        }
        for (const k of ['coastStrength', 'reliefStrength']) {
            const a = new Uint8Array(N2);
            for (let i = 0; i < N2; i++)
                a[i] = d[k][map[i]];
            d[k] = a;
        }
        if (d.preciseOutline) {
            const a = new Uint8Array(N2), height = new Float32Array(N2), origin = new Float32Array(N2);
            for (let i = 0; i < N2; i++) {
                a[i] = d.preciseOutline[map[i]];
                if (d.preciseHeight)
                    height[i] = d.preciseHeight[map[i]];
                if (d.preciseOrigin)
                    origin[i] = d.preciseOrigin[map[i]];
            }
            d.preciseOutline = a;
            d.preciseHeight = height;
            d.preciseOrigin = origin;
        }
        d.fineOutline = null;
        for (const k of C.LABELS) {
            const L = new Int16Array(N2);
            for (let i = 0; i < N2; i++)
                L[i] = d.layers[k][map[i]];
            d.layers[k] = L;
        }
        const f = W2 / W;
        for (const site of d.baseState?.magic?.places || []) {
            site.x=Math.floor(site.x*f)+.5;
            site.y=Math.floor(site.y*f)+.5;
            const {min,max}=G.MagicEditor.limits(site.kind,FW2);
            site.radius=clampStudio(Math.round(site.radius*f),min,max);
        }
        for (const c of d.cities) {
            c.x = +(c.x * f).toFixed(2);
            c.y = +(c.y * f).toFixed(2);
        }
        for (const r of d.roads) {
            r.pts = r.pts.map((v: any) => v * f);
            if (r.knots)
                r.knots = r.knots.map((v: any) => v * f);
        }
        for (const k of ['cultures', 'languages', 'religions'])
            for (const e of d[k])
                if (e.origin)
                    e.origin = e.origin.map((v: any) => v * f);
        d.W = W2;
        d.H = H2;
        const cfg2 = G.Config.toCfg(d.baseState || G.Config.defaults());
        S.metresPerCell = 2000 * Math.PI * cfg2.radius / d.W;
        if (physical)
            C.installGeneratedTerrain(d, physical, resampledLakes);
        S.coast = null;
        S.coastSamplerCache = null;
        S.lakePreview = null;
        S.lakePreviewRev = -1;
        S.lakePaintCells = null;
        S.liveLakeCells = null;
        S.liveWaterPainted = false;
        S.scrKey = '';
        d.human = human;
        C.syncHumanCoarse(d);
        d._g = null;
        d._A = null;
        d.terrainRev++;
        S.undo.length = 0;
        S.redo.length = 0;
        S.nat = null;
        fitView();
        changed('terrain');
        toast(`世界精度改为 ${res} 网格`);
    }
    // ---------- 入口 ----------
    // 创作世界：板块推演 / 继续草稿；空世界：直接从一片汪洋开始。都在世界地图上编辑。
    function startDialog(draftsOnly = false, restoreTpl?: { mode?: string; id?: string }) {
        app.leaveGlobe?.();
        buildStudio();
        const drafts = listDrafts(), m = ui.modal;
        G.Home.hide();
        if ($('wizard'))
            $('wizard').hidden = true;
        m.hidden = false;
        const tplList: Array<{ id: string; name: string; kind: string; res: number; thumb?: string }> = G.Config.enabledTemplates();
        let stTplMode = restoreTpl?.mode === 'fixed' && tplList.length ? 'fixed' : 'none';
        let stTplId = stTplMode === 'fixed' ? (restoreTpl?.id && tplList.some(t => t.id === restoreTpl.id) ? restoreTpl.id : tplList[0].id) : '';
        let priorRadius = '6400';
        let priorRes = '';
        let startingTpl = false;
        const tplKindName: Record<string, string> = { surveyed: '实测底图', heightmap: '图纸模板', procedural: '种子地形' };
        const createOptions = `<h3>创作世界</h3><p>选择固定地图模板锁定地理直接编辑人文，或用板块推演生成大陆、从空白海洋自由画起，也可以继续之前的草稿。</p>
      <div class="st-tpl-box">
        <div class="st-tpl-modes">
          <button type="button" class="st-tpl-mode on" data-st-tpl-mode="none"><b>A. 不使用模板</b><small>自由设定星球与地形</small></button>
          <button type="button" class="st-tpl-mode" data-st-tpl-mode="fixed"><b>B. 固定模板（${tplList.length}）</b><small>点选展开所有可用地图模板</small></button>
        </div>
        <div class="st-tpl-drawer" id="stTplDrawer" hidden>
          <div class="st-tpl-drawer-head"><span>选择固定地图模板</span><button type="button" class="btn ghost" id="stOpenMapLib">＋ 导入 / 管理地图模板</button></div>
          <div class="st-tpl-list">${tplList.map(t => `<button type="button" class="st-tpl-item" data-st-tpl="${esc(t.id)}">${t.thumb ? `<img src="${esc(t.thumb)}" alt="">` : '<i></i>'}<span><b>${esc(t.name)}</b><small>${esc(tplKindName[t.kind] || '模板')} · ${t.res}×${t.res / 2}</small></span></button>`).join('')}</div>
        </div>
      </div>
      <div class="st-grid">
        <label class="st-num"><span>星球大小</span><select id="stRadius">${G.Config.Q.find((q: { id: string }) => q.id === 'radius').o.map(([value, name, detail]: string[]) => `<option value="${value}" ${value === '6400' ? 'selected' : ''}>${esc(name)} · ${esc(detail)}</option>`).join('')}</select></label>
        <label class="st-num"><span>绘图网格</span><select id="stRes"><option value="">随星球大小</option>${G.Config.GRID_WIDTHS.map((w: number) => `<option value="${w}">${w} × ${w / 2}</option>`).join('')}</select></label>
        <label class="st-num"><span>随机种子</span><input id="stSeed" type="number" value="${(Math.random() * 1e6) | 0}"></label></div>
      <div class="st-starts st-starts2"><button class="st-card" id="stTectonicBtn" data-start="tectonic"><b>板块推演地形</b><small>用世界生成器的板块构造引擎生成</small></button><button class="st-card" id="stBlankBtn" data-start="blank"><b>空世界</b><small>一片汪洋，从画大陆开始</small></button></div>`;
        m.innerHTML = `<div class="st-dlg st-start">${draftsOnly ? '<h3>继续编辑草稿</h3>' : createOptions}
      ${drafts.length ? `${draftsOnly ? '' : '<h4>继续编辑草稿</h4>'}<div class="st-drafts">${drafts.map((x: any) => `<div class="st-draft"><button class="st-open-draft" data-draft="${esc(x.id)}">${x.thumb ? `<img src="${esc(x.thumb)}" alt="">` : '<i></i>'}<span><b>${esc(x.name)}</b><small>${esc(x.summary || '')} · ${new Date(x.updated).toLocaleString('zh-CN', { hour12: false })}</small></span></button><button class="st-x" data-deldraft="${esc(x.id)}" aria-label="删除草稿 ${esc(x.name)}">×</button></div>`).join('')}</div>` : draftsOnly ? '<p>本机还没有草稿。</p>' : ''}
      <div class="st-row"><button class="btn ghost" data-start="cancel">${draftsOnly ? '返回首页' : '取消'}</button></div></div>`;
        const syncStartTplUI = () => {
            const drawer = $('stTplDrawer');
            const rSel = $('stRadius'), resSel = $('stRes'), tecBtn = $('stTectonicBtn'), blkBtn = $('stBlankBtn');
            if (!drawer) return;
            for (const mb of m.querySelectorAll('[data-st-tpl-mode]'))
                mb.classList.toggle('on', mb.dataset.stTplMode === stTplMode);
            drawer.hidden = stTplMode !== 'fixed';
            for (const ib of drawer.querySelectorAll('[data-st-tpl]'))
                ib.classList.toggle('on', stTplMode === 'fixed' && ib.dataset.stTpl === stTplId);
            const tpl = stTplMode === 'fixed' ? G.Config.getTemplate(stTplId) : null;
            if (tpl) {
                rSel.value = tpl.fixed.radius;
                resSel.value = String(tpl.res);
                rSel.disabled = resSel.disabled = tecBtn.disabled = true;
                tecBtn.style.opacity = '0.45';
                blkBtn.querySelector('b').textContent = `进入空世界（${tpl.name}模板）`;
                blkBtn.querySelector('small').textContent = '地理已按模板锁定，直接编辑人文图层';
            } else {
                rSel.value = priorRadius;
                resSel.value = priorRes;
                rSel.disabled = resSel.disabled = tecBtn.disabled = false;
                tecBtn.style.opacity = '';
                blkBtn.querySelector('b').textContent = '空世界';
                blkBtn.querySelector('small').textContent = '一片汪洋，从画大陆开始';
            }
        };
        const rSelEl = $('stRadius'), resSelEl = $('stRes');
        if (rSelEl) rSelEl.onchange = () => { if (stTplMode === 'none') priorRadius = rSelEl.value; };
        if (resSelEl) resSelEl.onchange = () => { if (stTplMode === 'none') priorRes = resSelEl.value; };
        if (stTplMode === 'fixed') syncStartTplUI();
        const openMapLibBtn = $('stOpenMapLib');
        if (openMapLibBtn) {
            openMapLibBtn.onclick = () => {
                let addedId: string | null = null;
                let finished = false;
                const onMapChange = (ev: Event) => {
                    const detail = (ev as CustomEvent<{ addedId?: string }>).detail;
                    if (detail?.addedId) addedId = detail.addedId;
                };
                const finish = (info?: { addedId?: string | null; pickedId?: string | null }) => {
                    if (finished) return;
                    finished = true;
                    window.removeEventListener('maplib-change', onMapChange);
                    window.removeEventListener('maplib-close', onMapClose);
                    startDialog(false, { mode: 'fixed', id: info?.pickedId || info?.addedId || addedId || stTplId });
                };
                const onMapClose = (ev: Event) => {
                    const detail = (ev as CustomEvent<{ addedId?: string | null; pickedId?: string | null }>).detail;
                    finish(detail);
                };
                window.addEventListener('maplib-change', onMapChange);
                window.addEventListener('maplib-close', onMapClose, { once: true });
                m.hidden = true;
                G.MapLib?.show({ selectedId: stTplId, allowPick: true, onClose: finish });
            };
        }
        m.onclick = async (e: any) => {
            const mb = e.target.closest('[data-st-tpl-mode]');
            if (mb) {
                const nextMode = mb.dataset.stTplMode;
                if (stTplMode === 'none' && nextMode === 'fixed' && rSelEl && resSelEl) {
                    priorRadius = rSelEl.value;
                    priorRes = resSelEl.value;
                }
                stTplMode = nextMode;
                if (stTplMode === 'fixed' && !stTplId && tplList.length) stTplId = tplList[0].id;
                if (stTplMode === 'none') stTplId = '';
                syncStartTplUI();
                return;
            }
            const tb = e.target.closest('[data-st-tpl]');
            if (tb) {
                if (stTplMode === 'none' && rSelEl && resSelEl) {
                    priorRadius = rSelEl.value;
                    priorRes = resSelEl.value;
                }
                stTplMode = 'fixed';
                stTplId = tb.dataset.stTpl;
                syncStartTplUI();
                return;
            }
            const b = e.target.closest('[data-start], [data-draft], [data-deldraft]');
            if (!b)
                return;
            if (b.dataset.deldraft) {
                e.stopPropagation();
                if (confirm('删除这份草稿？已保存的地图可在“我的世界”打开。')) {
                    try {
                        await deleteDraft(b.dataset.deldraft);
                        startDialog(draftsOnly);
                    }
                    catch (err: any) {
                        toast('删除草稿失败：' + err.message);
                    }
                }
                return;
            }
            if (b.dataset.draft) {
                try {
                    const d = await loadDraft(b.dataset.draft);
                    if (!d)
                        throw new Error('本机找不到这份草稿');
                    m.hidden = true;
                    await openDraft(d, drafts.find((entry: any) => entry.id === d.id)?.updated);
                }
                catch (err: unknown) {
                    m.hidden = false;
                    app.worldNotice('草稿读取失败：' + (err instanceof Error ? err.message : String(err)));
                }
                return;
            }
            const k = b.dataset.start;
            if (k === 'cancel') {
                m.hidden = true;
                if (draftsOnly)
                    G.Home.show();
                else if (!on)
                    app.studioClosed();
                return;
            }
            const settings = G.Config.defaults();
            const chosenTpl = stTplMode === 'fixed' ? stTplId : '';
            settings.seed = parseInt($('stSeed').value, 10) | 0;
            if (chosenTpl) {
                if (k === 'tectonic' || startingTpl)
                    return;
                const tpl = G.Config.getTemplate(chosenTpl);
                if (!tpl) return;
                startingTpl = true;
                m.hidden = true;
                try {
                    G.Config.applyTemplate(settings, chosenTpl);
                    busy('正在校验并载入地图模板底图…');
                    const geo = await G.MapLib.loadBlankGeography(settings, (msg: string) => busy(msg));
                    busy(null);
                    await newWorld('blank', settings, `${tpl.name}空世界`, geo);
                } catch (err: unknown) {
                    busy(null);
                    m.hidden = false;
                    toast('模板载入失败：' + (err instanceof Error ? err.message : String(err)));
                } finally {
                    startingTpl = false;
                    busy(null);
                }
                return;
            }
            settings.a.radius = $('stRadius').value;
            settings.res = +$('stRes').value || null;
            m.hidden = true;
            await newWorld(k, settings);
        };
    }
    async function newWorld(kind: string, settings: any, name?: string, geography?: any) {
        if (settings)
            delete settings.worldName;
        try {
            await G.NativeMods?.ready;
            if (!settings.codeMount && G.NativeMods?.binding?.()) G.NativeMods.selection()(settings);
            if (G.Config.usesTemplate(settings)) G.Config.pinTemplateGeography(settings);
            await assertDraftBinding({baseState: settings}, false);
        } catch (err) { toast(String(err)); return; }
        const cfg = G.Config.toCfg(settings);
        const tpl = G.Config.templateOf(settings);
        const d = C.newDoc({ W: cfg.W / 2, H: cfg.H / 2, radius: cfg.radius, seed: cfg.seed, name: (name && String(name).trim().slice(0, 40)) || (tpl ? `${tpl.name}空世界` : kind === 'blank' ? '空白世界' : '新的世界') });
        d.baseState = settings;
        d.standalone = true;
        const tplEarth = geography?.templateEarth || null;
        if (geography && !tplEarth && geography.full) {
            C.installGeneratedTerrain(d, geography.full, geography.lakes);
            d.modes.terrain = 'auto';
            const land = Uint8Array.from(geography.full, (height: number, i: number) => +(height > 0 && !geography.lakes?.[i]));
            C.ensureHuman(d, { W: geography.fullW, H: geography.fullH, land });
        }
        try {
            if (!await open(d, tplEarth ? { earth: tplEarth, active: geography.active, step: 'country' } : tpl && geography ? { active: geography.active, step: 'country' } : geography ? { step: 'people' } : {}))
                return;
        }
        catch (error: any) {
            if (!on)
                app.studioClosed();
            toast('进入编辑失败：' + error.message);
            return;
        }
        if (kind === 'tectonic')
            tectonic().then(() => { S.step = 'terrain'; S.tool = 'raise'; renderAll(); }).catch((err: any) => toast('生成失败：' + err.message));
        if (kind === 'blank' && !geography)
            hint('用画陆地笔在海上起稿，再用抬高、降低或山脉笔调整起伏。');
        if (tpl && geography)
            hint(`已载入「${tpl.name}」固定地图模板：地理已锁定，可直接绘制国家、省份、文明、城市与道路，或一键补全空白。`);
    }
    // 已有世界的草稿需要还原对应地图，才能在原世界应用修改。
    async function openDraft(d: any, savedAt?: number) {
        const st = app.state, edit = st && (st.humanEdit || st.creation);
        const links = worldDrafts();
        const linked = Object.values(links).includes(d.id);
        const cur = st && (links[curWorldKey()] === d.id || !linked && edit?.draft === d.id) && app.map?.d;
        if (cur && app.map.W === d.W * 2 && app.map.H === d.H * 2) {
            await editWorld(st, app.names.world || $('worldName').textContent);
            return;
        }
        const saved = app.loadSaved().find((w: any) => links[w.key] === d.id || !linked && (w.state?.humanEdit || w.state?.creation)?.draft === d.id);
        if (saved && Number(saved.state?.res) === d.W * 2) {
            if (!app.openWorldKey(saved.key, { editAfterLoad: true }))
                G.Home.show();
            return;
        }
        if (!d.standalone && (saved || linked || d.terrainBinding || d.baseState)) {
            if (!await confirmBox('单独打开这份草稿？', '本机没有与这份草稿匹配的世界。可以继续绘制并生成独立世界，原地图保留。', '单独编辑草稿')) {
                startDialog(true);
                return;
            }
            // A standalone edit must never write back over the world-linked draft.
            d.id = C.newId();
            d.standalone = true;
            delete d.terrainBinding;
        }
        await open(d, { follow: false, savedAt, fromDraft: true });
    }
    async function open(d: any, opt: any) {
        const sequence = opt?.sequence ?? ++openSequence;
        try { await assertDraftBinding(d, !!opt?.follow); }
        catch (err) { if (opt?.fromDraft) throw err; toast(String(err)); return false; }
        await TerrainAnalysis.ready();
        if (sequence !== openSequence || (opt?.source && opt.source !== app.data))
            return false;
        opt = opt || {};
        const earth = !opt.follow && G.Config.usesSurveyed(d.baseState) ? opt.earth || await G.MapLib.loadSurveyed(d.baseState) : null;
        if (sequence !== openSequence || (opt.source && opt.source !== app.data) || (opt.active && !opt.active()))
            return false;
        if (!opt.follow && !earth && G.Config.usesTemplate(d.baseState) && !d.generatedElevation) {
            const geo = await G.MapLib.loadBlankGeography(d.baseState);
            if (sequence !== openSequence || (opt.source && opt.source !== app.data) || (opt.active && !opt.active()))
                return false;
            if (geo?.full) {
                C.installGeneratedTerrain(d, geo.full, geo.lakes);
                d.modes.terrain = 'auto';
                const land = Uint8Array.from(geo.full, (z: number, i: number) => +(z > 0 && !geo.lakes?.[i]));
                if (d.human) C.setHumanLand(d, land, geo.fullW, geo.fullH);
                else C.ensureHuman(d, { W: geo.fullW, H: geo.fullH, land });
            }
        }
        if (earth) {
            if (d.W * 2 !== earth.width || d.H * 2 !== earth.height)
                throw Error('草稿与地图模板网格不一致');
            if (G.Config.usesTemplate(d.baseState))
                G.Config.pinTemplateGeography(d.baseState);
            C.installGeneratedTerrain(d, earth.elev, earth.outlineLakes);
            d.modes.terrain = 'auto';
            d.rivers = [];
            const land = Uint8Array.from(earth.elev, (z: number, i: number) => +(z > 0 && !earth.outlineLakes[i]));
            if (d.human)
                C.setHumanLand(d, land, earth.width, earth.height);
            else
                C.ensureHuman(d, { W: earth.width, H: earth.height, land });
        }
        C.ensureHuman(d);
        const st: any = freshState(d);
        st.follow = !!opt.follow;
        if (earth) {
            st.earthSurvey = earth;
            st.terrainComputedRev = d.terrainRev;
            st.terrainComputedRivers = riverKey(d);
        }
        st.baseT = opt.baseT || null;
        st.baseL = opt.baseL || null; // 编辑态在细网格上绘制当前国界。
        st.baseDoc = opt.baseDoc || null;
        st.worldKey = opt.worldKey || null;
        st.full = opt.full && opt.baseT ? { ...opt.full, T: opt.baseT, explicitLakeOutline: !!st.baseDoc?.currentLakes, preciseOutline: st.baseDoc?.preciseOutline,
            fineOutline: st.baseDoc?.fineOutline, preciseHeight: st.baseDoc?.preciseHeight, preciseOrigin: st.baseDoc?.preciseOrigin } : null;
        const pendingTerrain = st.baseT && terrainDiffers(d, st.baseT, st.baseDoc);
        if (!pendingTerrain && opt.full?.seatScores)
            keepSeatScores(d, opt.full.seatScores);
        st.terrainReadyRev = pendingTerrain || !st.follow && d.modes.terrain !== 'empty' ? -1 : d.terrainRev;
        if (st.follow)
            d.humanTerrainRev = pendingTerrain ? -1 : d.terrainRev;
        try {
            st.thumb = app.map && app.map.cv ? (() => { const t = document.createElement("canvas"); t.width = 256; t.height = 128; t.getContext("2d")!.drawImage(app.map.cv, 0, 0, 256, 128); return t.toDataURL('image/jpeg', 0.7); })() : '';
        }
        catch (e: any) {
            st.thumb = '';
        }
        if (d.modes.terrain === 'empty') {
            st.geoStep = st.step = 'outline';
            st.tool = 'land';
        }
        else { // 跟随世界地图：当前看的是哪张图，就改哪张；人口、气候这类推演结果图换到最接近的可编辑图
            let r = st.follow && app ? (pendingTerrain || app.tab === 'geo' ? { step: 'terrain' } : stepForTopic(app.tab, app.topic())) : null;
            if (geoLocked(st) && (!r || GEO_STEPS.includes(r.step))) r = { step: opt.step && !GEO_STEPS.includes(opt.step) ? opt.step : 'country' };
            if (!r && st.follow)
                r = { step: app.tab === 'human' ? 'country' : 'terrain' };
            st.step = (r && r.step) || opt.step || 'terrain';
            if (r && r.sub)
                st.sub = r.sub;
            st.tool = st.step === 'province' ? 'pick' : (toolsOf(st.step)[0]?.[0] || 'pan');
            if (GEO_STEPS.includes(st.step))
                st.geoStep = st.step;
        }
        st.savedAt = opt.savedAt;
        analyzeNow(st);
        app.leaveGlobe?.();
        show(st);
        if (st.follow)
            syncMap();
        S.pending = differsFromBase();
        S.opened = true;
        if (!st.savedAt)
            markDirty(false);
        renderAll();
        saveBadge();
        scheduleCoast(true);
        return true;
    }
    // 草稿与这张地图是否不同（上次没应用的改动）
    function differsFromBase(includeName = true) {
        const d = doc();
        if (!S.baseT)
            return true;
        if (magicChanged(d)) return true;
        if (includeName && S.baseDoc && d.name !== S.baseDoc.name)
            return true;
        if (d.human && S.baseDoc?.human)
            for (const k of C.LABELS) {
                const A = d.human.layers[k], B = S.baseDoc.human.layers[k];
                if (A.length !== B.length)
                    return true;
                for (let i = 0; i < A.length; i++)
                    if (A[i] !== B[i])
                        return true;
            }
        if (terrainDiffers(d, S.baseT, S.baseDoc))
            return true;
        if (S.baseL)
            for (const k of C.LABELS) {
                const A = d.layers[k], B = S.baseL[k];
                if (!B || B.length !== A.length)
                    continue;
                for (let i = 0; i < A.length; i++)
                    if (A[i] !== B[i] && d.terrain[i] > 0)
                        return true;
            }
        if (S.baseDoc) {
            const prov = new Set();
            for (const k of C.LABELS)
                for (const e of S.baseDoc[C.TABLE[k]])
                    if (e.provisional)
                        prov.add(k + e.id); // 暂定名在生成历史后换成了历史国名，不算玩家的改动
            // 包含实际可编辑属性，避免只改政体、国教、治所或发源地后重新打开时误报没有改动。
            const sig = (x: any) => JSON.stringify([
                x.cities.map((c: any) => [c.id, c.name, c.x, c.y, c.size, c.pop ?? null, c.type ?? null, !!c.capital]),
                x.roads.map((r: any) => [r.id, r.kind, r.cls, r.a, r.b, r.pts, r.knots]),
                ...C.LABELS.map((k: any) => x[C.TABLE[k]].map((e: any) => [e.id, prov.has(k + e.id) ? '' : e.name, e.color,
                    k === 'country' ? [e.regimeOverride, ...C.COUNTRY_LINKS.map((r: any) => e[r.selected])] : null,
                    k === 'province' ? [e.country ?? null, e.seat ?? null] : null,
                    k === 'language' ? e.culture ?? null : null,
                    PEOPLE.includes(k) ? [e.species, e.libraryId, e.lib, e.origin ?? null, e.subsistence ?? null, e.type ?? null] : null]))
            ]);
            if (sig(d) !== sig(S.baseDoc))
                return true;
        }
        return false;
    }
    // 编辑当前世界：有底稿的世界打开底稿；程序生成的世界把地形与人文导入为“自动生成”的底稿（同一个世界只导入一次，之后接着上次的草稿改）。
    // 都直接画在这张地图上，并取得地图的原分辨率高程作为预览与应用的底图
    const WORLD_DRAFTS = 'planet-creation-world-drafts-v1';
    const worldDrafts = () => { try {
        const m = JSON.parse(localStorage.getItem(WORLD_DRAFTS) || '{}');
        return m && typeof m === 'object' ? m : {};
    }
    catch (e: any) {
        return {};
    } };
    function linkDraft(key: any, id: any) {
        if (!key)
            return;
        const links = worldDrafts();
        if (id && links[key] === id)
            return;
        if (id)
            links[key] = id;
        else
            delete links[key];
        localStorage.setItem(WORLD_DRAFTS, JSON.stringify(links));
    }
    function moveDraft(from: any, to: any, id: any) {
        if (!to)
            return;
        const links = worldDrafts();
        if (from !== to && links[from] === id)
            delete links[from];
        links[to] = id;
        localStorage.setItem(WORLD_DRAFTS, JSON.stringify(links));
    }
    const curWorldKey = () => { try {
        return app.worldKey ? app.worldKey() : app.state ? G.Config.encode(app.state) : '';
    }
    catch (e: any) {
        return '';
    } };
    // 已应用的自动图层来自推演结果，而不是打包前的旧世界。重新进入编辑时同步底稿和基准，保留尚未应用的手工修改。
    function refreshAutoHuman(base: any, draft: any, world: any, revision: any, recomputeAuto: any) {
        const baseline = { layers: Object.fromEntries(C.LABELS.map((k: any) => [k, Int16Array.from(base.layers[k])])) };
        if (!base.human)
            hydrateHuman(base, world, null);
        if (draft !== base && !draft.human)
            hydrateHuman(draft, world, baseline);
        const temp = C.newDoc({ W: base.W, H: base.H, seed: base.seed, name: base.name, radius: base.radius });
        temp.coastV = base.coastV;
        temp.nextId = base.nextId;
        temp.terrain.set(base.terrain);
        importHuman(temp, world, 'auto');
        const derived = (mode: any) => mode === 'empty' || (recomputeAuto && mode === 'auto');
        const modes = Object.assign({}, base.modes);
        const retainedLayers = C.retainedLayers(base,(k: any)=>!derived(modes[k]));
        const copy = (target: any) => {
            const oldCultures = target.cultures, oldCities = target.cities, copied = new Set();
            for (const k of C.LABELS) {
                if (retainedLayers.has(k) || !['auto', 'empty'].includes(target.modes[k]))
                    continue;
                target.human.layers[k].set(temp.human.layers[k]);
                target[C.TABLE[k]] = JSON.parse(JSON.stringify(temp[C.TABLE[k]]));
                target.modes[k] = temp[C.TABLE[k]].length ? 'auto' : 'empty';
                copied.add(k);
            }
            if (copied.has('language') || copied.has('culture')) {
                const source = copied.has('language') ? temp.cultures : oldCultures;
                const culture = new Map(source.map((c: any) => [c.id, (target.cultures.find((t: any) => t.id === c.id) || target.cultures.find((t: any) => c.sourceCreation != null && (t.sourceCreation ?? t.id) === c.sourceCreation) || target.cultures.find((t: any) => Number.isInteger(c.sourceIndex) && t.sourceIndex === c.sourceIndex))?.id ?? null]));
                for (const language of target.languages)
                    if (language.culture != null)
                        language.culture = culture.get(language.culture) ?? null;
            }
            if (copied.has('province') && !copied.has('country')) {
                const country = new Map(temp.countries.map((c: any) => [c.id, (target.countries.find((t: any) => c.sourceCreation != null && (t.id === c.sourceCreation || t.sourceCreation === c.sourceCreation)) || target.countries.find((t: any) => Number.isInteger(c.sourceIndex) && t.sourceIndex === c.sourceIndex) || target.countries.find((t: any) => t.name === c.name))?.id]));
                const valid = new Set();
                target.provinces = target.provinces.filter((p: any) => { p.country = country.get(p.country); if (p.country == null)
                    return false; valid.add(p.id); return true; });
                for (let i = 0; i < target.human.layers.province.length; i++)
                    if (!valid.has(target.human.layers.province[i]))
                        target.human.layers.province[i] = -1;
            }
            const replaceCities = derived(modes.cities) && ['auto', 'empty'].includes(target.modes.cities);
            if (replaceCities) {
                target.cities = structuredClone(temp.cities);
                target.modes.cities = temp.modes.cities;
            }
            const byId = new Map(target.cities.map((c: any) => [c.id, c])), byCreation = new Map(), byIndex = new Map();
            for (const c of target.cities) {
                if (c.sourceCreation != null)
                    byCreation.set(c.sourceCreation, c);
                if (Number.isInteger(c.sourceIndex))
                    byIndex.set(c.sourceIndex, c);
            }
            function cityLinks(cities: any) {
                return new Map(cities.map((c: any) => {
                    const stable = byId.get(c.id) || byCreation.get(c.id) || byId.get(c.sourceCreation) || byCreation.get(c.sourceCreation);
                    const prior = byIndex.get(c.sourceIndex), sameSite = prior && prior.x === c.x && prior.y === c.y;
                    return [c.id, stable?.id ?? (sameSite ? prior.id : null)];
                }));
            }
            const imported = cityLinks(temp.cities), retained = cityLinks(oldCities);
            const seats = copied.has('province') ? imported : retained;
            if (replaceCities || copied.has('province'))
                for (const p of target.provinces)
                    for (const field of ['seat', 'autoSeat']) {
                        if (p[field] != null)
                            p[field] = seats.get(p[field]) ?? null;
                    }
            for (const [mode, kind] of [['roads', 'land'], ['waterways', 'water']]) {
                const replace = derived(modes[mode]) && ['auto', 'empty'].includes(target.modes[mode]);
                if (replace) {
                    target.roads = target.roads.filter((r: any) => r.kind !== kind).concat(structuredClone(temp.roads.filter((r: any) => r.kind === kind)));
                    target.modes[mode] = temp.modes[mode];
                }
                if (replace || replaceCities)
                    for (const r of target.roads)
                        if (r.kind === kind) {
                            const ids = replace ? imported : retained;
                            for (const key of ['a', 'b'])
                                if (r[key] != null)
                                    r[key] = ids.get(r[key]) ?? null;
                        }
            }
            C.clipProvinces(target);
            C.syncHumanCoarse(target);
            target.nextId = Math.max(target.nextId, temp.nextId);
            target.autoHumanRevision = revision;
        };
        if (draft !== base && draft.autoHumanRevision !== revision)
            copy(draft);
        copy(base);
    }
    // A saved brush document stores authoring heights. Start the next session at the
    // measured mean of the published four physical cells, carrying just unpublished edits.
    function bindPublishedTerrain(draft: any, baseline: any, physicalMeans: any, packHash: any) {
        const authored = baseline.terrain;
        if (draft.terrainBinding !== packHash) {
            if (draft.generatedElevation && baseline.currentElevation) {
                // The saved draft may still include the generated substrate that was just published.
                const edited = C.fullRaster(draft).elev;
                if (edited.every((z: any, i: any) => z === baseline.currentElevation[i]) &&
                    (!draft.generatedLakes || !baseline.currentLakes || C.outlineLakes(draft, edited).every((v: any, i: any) => v === baseline.currentLakes[i]))) {
                    delete draft.generatedElevation;
                    delete draft.generatedLakes;
                }
            }
            if (!draft.generatedElevation) {
                for (let i = 0; i < authored.length; i++) {
                    const from = authored[i], edited = draft.terrain[i];
                    if (draft.sculptOrigin?.[i] && draft.sculptOrigin[i] === baseline.sculptOrigin?.[i])
                        draft.sculptOrigin[i] = 0;
                    if (edited === from)
                        draft.terrain[i] = physicalMeans[i];
                    else if ((from > 0) === (edited > 0))
                        draft.terrain[i] = clampStudio(physicalMeans[i] + (edited - from), -11000, 9500);
                }
            }
            draft.terrainBinding = packHash;
        }
        delete baseline.sculptOrigin;
        delete baseline.substrateStrength;
        baseline.terrain = physicalMeans;
    }
    function alignWorldName(draft: any, baseline: any, publishedName: any) {
        if (!publishedName)
            return;
        if (draft.name === draft.baseWorldName || draft.name === baseline.name)
            draft.name = publishedName;
        baseline.name = publishedName;
        draft.baseWorldName = publishedName;
    }
    const draftFits = (draft: any, world: any) => draft.W === world.W && draft.H === world.H;
    function keepDraftAndEditMap(draft: any, world: any) {
        ui.busy.hidden = true;
        return confirmBox('草稿与当前地图的尺寸不同', `旧草稿为 ${draft.W * 2}×${draft.H * 2}，会保留在草稿库。继续将从当前地图的 ${world.W * 2}×${world.H * 2} 原始地形开始编辑。`, '保留旧草稿，编辑当前地图');
    }
    async function editWorld(state: any, name: any) {
        app.leaveGlobe?.();
        buildStudio();
        const sequence = ++openSequence;
        S = S || freshState(C.newDoc({ W: 1088, H: 544, seed: 1 }));
        ui.busy.hidden = false;
        ui.busy.querySelector('span').textContent = '正在打开编辑…';
        const source = app.data;
        try {
            await assertDraftBinding({baseState: state}, true);
            const creation = state && (state.humanEdit || state.creation), r = await app.call('creationExport', { elevOnly: false }), x = r.data;
            if (sequence !== openSequence || source !== app.data) return;
            if (!x)
                throw new Error('当前没有打开的世界');
            for (const k of C.LABELS) {
                const key = C.TABLE[k];
                for (let i = 0; i < (x[key] || []).length; i++)
                    if (app.data?.[key]?.[i]?.name)
                        x[key][i].name = app.data[key][i].name;
            }
            // 与原先 find 一样，重复的创作编号保留第一次出现的城市。
            const byCreation = new Map<any, any>();
            for (const c of source?.cities || [])
                if (c.creation != null && !byCreation.has(c.creation)) byCreation.set(c.creation, c);
            for (const city of x.cities || []) {
                const found = city.creation != null ? byCreation.get(city.creation) : source?.cities?.[city.sourceIndex];
                if (found?.name)
                    city.name = found.name;
            }
            if (!app.map?.d || app.map.W !== x.fullW || app.map.H !== x.fullH ||
                x.fullW !== x.W * 2 || x.fullH !== x.H * 2 || x.full.length !== x.fullW * x.fullH)
                throw new Error('地图视图与当前世界网格不一致，请重新打开这张地图。');
            const full = { full: x.full, display: x.display, lakes: x.lakes, magicBase:x.magicBase, magicSites:x.magicSites,
                seatScores: x.seatScores, fullW: x.fullW, fullH: x.fullH };
            if (creation) {
                const key = curWorldKey(), links = worldDrafts(), linked = links[key];
                let d = await loadDraft(linked || creation.draft);
                const packDoc = await docFromAsset(creation.pack);
                if (sequence !== openSequence || source !== app.data) return;
                if (!packDoc)
                    throw new Error('找不到这个世界已应用的创作底稿');
                if (packDoc.W !== x.W || packDoc.H !== x.H)
                    throw new Error('已应用的底稿与当前地图尺寸不同，无法在这张地图上继续编辑。');
                const belongsElsewhere = d && !linked && (Object.entries(links).some(([world, id]: any) => world !== key && id === d.id)
                    || (d.terrainBinding && d.terrainBinding !== creation.pack.hash));
                const wrongSize = d && !draftFits(d, x);
                if (wrongSize && !await keepDraftAndEditMap(d, x))
                    return;
                if (!d || belongsElsewhere || wrongSize) {
                    d = C.unpack(C.pack(packDoc));
                    if (wrongSize || belongsElsewhere)
                        d.id = C.newId();
                    else if (linked)
                        d.id = linked;
                }
                d.seed = x.seed;
                bindPublishedTerrain(d, packDoc, x.elev, creation.pack.hash);
                alignWorldName(d, packDoc, name);
                if (packDoc.currentElevation)
                    packDoc.currentElevation = full.full;
                if (packDoc && x.countries && (!state.humanEdit || state.humanEdit.partial))
                    refreshAutoHuman(packDoc, d, x, creation.pack.hash, !!(creation.recomputeAutoHuman || creation.partial)); // 重摇过的世界：没编辑过的图层换成地图上的新版本
                hydrateHuman(d, x, packDoc);
                if (packDoc)
                    hydrateHuman(packDoc, x, null);
                C.bindCityAffiliations(d, x);
                C.bindCityAffiliations(packDoc, x);
                if (sequence !== openSequence || source !== app.data) return;
                const opened = await open(d, { sequence, source, follow: true, baseT: packDoc.terrain, baseL: packDoc.layers, full, baseDoc: packDoc, worldKey: curWorldKey() });
                if (opened && S.pending)
                    toast('接着上次的改动继续编辑：这些改动还没应用到地图。');
                return;
            }
            const key = curWorldKey();
            const fresh = C.newDoc({ W: x.W, H: x.H, seed: x.seed, name: name || '我的世界', radius: x.radius });
            fresh.terrain.set(x.elev);
            fresh.modes.terrain = 'auto';
            fresh.baseState = JSON.parse(JSON.stringify(state));
            fresh.rivers = JSON.parse(JSON.stringify(state.rivers || []));
            importHuman(fresh, x, 'auto');
            let d = null;
            const id = key && worldDrafts()[key];
            if (id) {
                d = await loadDraft(id);
                if (sequence !== openSequence || source !== app.data) return;
                if (state.earthReference && d?.baseState &&
                    G.Config.encode({ ...state, earthReference: false }) !== G.Config.encode({ ...d.baseState, earthReference: false })) d = null;
                if (d && !draftFits(d, x)) {
                    if (!await keepDraftAndEditMap(d, x))
                        return;
                    d = null;
                }
            }
            if (d) {
                d.seed = x.seed;
                hydrateHuman(d, x, fresh);
            }
            const resumed = !!d;
            if (!d)
                d = C.validate(C.unpack(C.pack(fresh)));
            alignWorldName(d, fresh, name);
            C.bindCityAffiliations(d, x);
            C.bindCityAffiliations(fresh, x);
            if (sequence !== openSequence || source !== app.data) return;
            const opened = await open(d, { sequence, source, follow: true, baseT: fresh.terrain, baseL: fresh.layers, full, baseDoc: fresh, worldKey: key });
            if (opened)
                toast(resumed && S.pending ? '接着上次的改动继续编辑：这些改动已保存在草稿里，还没应用到地图。' : G.Config.isFixedGeo(state) ? '选择国家、省市、文明或道路，完成后点击应用。' : '可以直接在当前地图上画陆地、海洋或调整起伏，完成后点击应用。');
        }
        catch (e: any) {
            if (sequence === openSequence && source === app.data) toast('进入编辑失败：' + e.message);
        } finally {
            if (sequence === openSequence && !S?.busy) ui.busy.hidden = true;
        }
    }
    if (G.PlayTrace) {
        (drawNow as any) = G.PlayTrace.measure('studio.draw', drawNow);
        (prepLabels as any) = G.PlayTrace.measure('studio.preview', prepLabels);
        (prepareSeatScores as any) = G.PlayTrace.measure('studio.scores', prepareSeatScores);
        (flushSave as any) = G.PlayTrace.measure('studio.save', flushSave);
        (applyToMap as any) = G.PlayTrace.measure('studio.apply', applyToMap);
    }
    function progressStudio(m: {stage?: string}) {
        if (S?.busy && m.stage)
            ui.busy.querySelector('span').textContent = m.stage;
    }
    // 草稿目录只是展示缓存。逐份读取实际底稿，不同时保留多份地图。
    async function* draftStates() {
        const ids = await tx('readonly', store => store.getAllKeys()) as IDBValidKey[];
        for (const id of ids) {
            if (typeof id !== 'string') throw Error('无法识别创作草稿，请先检查草稿再清理');
            const draft = await loadDraft(id, true);
            if (draft) yield draft.baseState;
        }
    }
    G.Studio = { draftStates, get hasDrafts() { return listDrafts().length > 0; }, linkWorld: (from: any, to: any, keepOld: any) => { const id = worldDrafts()[from]; if (id == null || !to || from === to)
            return; if (keepOld) {
            const links = worldDrafts();
            links[to] = id;
            localStorage.setItem(WORLD_DRAFTS, JSON.stringify(links));
        }
        else
            moveDraft(from, to, id); }, init: (a: any) => { app = a; buildStudio(); syncToggle(); }, startDialog, chooseStep, stepStatus, blank: (settings: any, name: any, geography: any) => newWorld('blank', settings, name, geography), editWorld, open: open, close: close, exit: () => { if (on && !S.busy)
            exitEdit(); }, deferMapTopic, onMapTopic, onMapDraw, engineInputFor, docFromAsset, progress: progressStudio, get isOpen() { return on; }, get terrainPreview() { return on && !S.compare && (S.ro || !GEO_STEPS.includes(S.step)) ? S.terrainPreview : null; }, get replacesMapRivers() { return !!(on && follow() && riverPreview()); }, get territoryDraft() { return !!(on && S?.follow && !S.compare && !S.ro && editingTerritory()); }, get politicalDraft() { return !!(on && S && S.follow && !S.compare && !S.ro && ['country', 'province', 'people'].includes(S.step)); }, get cityDraft() { return !!(on && follow() && !S.compare && !S.ro && ['roads', 'province'].includes(S.step)); }, get terrainDraft() { return !!(on && follow() && !S.compare && !S.ro && GEO_STEPS.includes(S.step)); }, get roadDraft() { return !!(on && S && S.follow && !S.compare && !S.ro && S.step === 'roads'); }, _cellToScreen: (x: any, y: any) => { const p = vp(); return [p.x0 + x * p.s, p.y0 + y * p.s]; }, _doc: () => S && S.doc, _S: () => S };
