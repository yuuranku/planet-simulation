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
        const snapshot = () => ({ name: entity.name, nameOverride: entity.nameOverride, src: entity.src, provisional: entity.provisional, mode: d.modes[layer] });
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
            if (layer === 'country') entity.nameOverride = name;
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
        const frontier = $('stPanel').querySelector('[data-frontier-name]');
        if (layer === 'country' && frontier) frontier.textContent = entity.nameOverride || frontier.dataset.frontierName;
        if (row) {
            row.querySelector('span').textContent = name;
            row.querySelector('small').textContent = entity.src === 'auto' ? '自动' : entity.src === 'edited' ? '已改' : '';
            row.dataset.searchName = name.toLocaleLowerCase();
            row.hidden = !row.dataset.searchName.includes((S.uiSearch?.[layer] || '').trim().toLocaleLowerCase());
        }
        const target = ui.bar.querySelector('.ed-target');
        if (target)
            target.textContent = (S.tool === 'erase' ? '只擦除：' : '目标：') + name;
        const label = S.politicalLabels?.find((item: { kind: string; id: number }) => item.kind === layer && item.id === entity.id);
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
    // 文本框失焦的 change 发生在下一个控件的 click 之前。此时重建面板会吞掉那次点击。
    function markHumanField() {
        markDirty(true, false);
        setPending(differsFromBase(), false);
        renderSteps();
    }
    function changeCityField(d: any, field: HTMLInputElement | HTMLSelectElement) {
        const city = d.cities.find((c: any) => c.id === S.city);
        if (!city)
            return;
        const key = field.dataset['city'];
        if (!key) return;
        const info = C.cityInfo(d, city);
        if (key === 'capital') {
            if ('checked' in field && field.checked && info.country)
                commitCityCapital(d, city, info.country.id);
            return;
        }
        let value: string | number = field.value;
        if (key === 'name') {
            field.value = value.trim() || city.name;
            value = field.value;
        }
        else if (key === 'pop') {
            if (!('valueAsNumber' in field)) return;
            // 数字框的「-」「1e」等未完成输入也会返回空串，不能当成主动清除。
            if (field.value === '' && !field.validity.badInput) {
                if (city.pop == null) return;
                const before = C.snapshotState(d, ['cities']);
                delete city.pop;
                if (city.src === 'auto') city.src = 'edited';
                C.touch(d, 'cities');
                push({ type: 'state', before, after: C.snapshotState(d, ['cities']) });
                markHumanField();
                field.value = C.cityInfo(d, city).pop ?? '';
                return;
            }
            const MAX_CITY_POP = 1_000_000_000;
            value = field.valueAsNumber;
            if (!Number.isSafeInteger(value) || value < 0 || value > MAX_CITY_POP) {
                field.value = info.pop ?? '';
                toast('人口须为 0 至 10 亿之间的整数（留空可恢复自动估算）。');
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
        if (key === 'name' || key === 'pop') {
            markHumanField();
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
        if (t.dataset.geo && Object.hasOwn(S.geoPen, t.dataset.geo)) {
            S.geoPen[t.dataset.geo] = Number(t.value);
            renderTools();
            draw();
            return;
        }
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
                if (pointerBlocksCommand()) {
                    t.value = String(d.W * 2);
                    return;
                }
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
        if (t.hasAttribute('data-inst-base') || t.dataset.instField || t.dataset.instClause || t.dataset.instTerm || t.hasAttribute('data-inst-auth')) {
            const co = C.entity(d, 'country', S.sel.country);
            if (!co) return;
            const before = C.snapshotState(d, ['countries']);
            const inst = G.Institutions;
            const effRegime = co.regimeOverride || co.currentRegime || '';
            const published = publishedCountryStudio(co);
            const rule = !co.regimeOverride ? (published?.regimeBase ?? published)?.constitution : undefined;
            const cur = { ...(co.institutionOverride || { base: rule?.id || G.AdminSys.REGIME_TO_INSTITUTION[effRegime] || 'king', structure: rule?.structure }) } as { base: string; name?: string; clauses?: string[]; size?: number; suffix?: string; terms?: Record<string, string>; visualStyle?: string; structure?: string; districtFamily?: string; impAuthority?: number; custom?: boolean };
            if (t.hasAttribute('data-inst-base')) {
                const v = t.value;
                if (!v) delete co.institutionOverride;
                else if (v.startsWith('proposal:')) {
                    const idx = +v.slice(9);
                    const civEnt = (d.cultures as { id: number; libraryId?: string }[]).find((cu) => cu.id === (co.cultureOverride ?? co.currentCulture));
                    const libObj = (G.CULTURE_LIBRARIES as { id: string; x?: { gov?: { politics?: { proposals?: { base: string; name: string; clauses: string[]; size: number; suffix: string; terms?: Record<string, string>; visualStyle?: string; structure?: string }[] } } } }[]).find((l) => l.id === civEnt?.libraryId);
                    const prop = libObj?.x?.gov?.politics?.proposals?.[idx];
                    if (prop) co.institutionOverride = { base: prop.base, name: prop.name, clauses: [...prop.clauses], size: prop.size, suffix: prop.suffix, ...(prop.terms ? { terms: { ...prop.terms } } : {}), ...(prop.visualStyle ? { visualStyle: prop.visualStyle } : {}), ...(prop.structure ? { structure: prop.structure } : {}), custom: true };
                } else {
                    const built = inst.buildOverride({ base: v });
                    co.institutionOverride = { base: v, clauses: [...built.clauses], size: built.size, structure: built.structure };
                }
            } else if (t.dataset.instField) {
                const fk = t.dataset.instField;
                if (fk === 'size') {
                    if (t.validity.badInput) {
                        t.value = cur.size ?? '';
                        toast('辖区粒度须为 40 至 200 之间的数字。');
                        return;
                    }
                    if (t.value === '') delete cur.size;
                    else {
                        const n = +t.value;
                        if (!Number.isFinite(n)) { t.value = cur.size != null ? String(cur.size) : ''; return; }
                        cur.size = Math.max(40, Math.min(200, Math.round(n)));
                    }
                    t.value = cur.size ?? '';
                } else if (fk === 'name') {
                    if (!t.value.trim()) delete cur.name;
                    else cur.name = t.value.trim();
                    t.value = cur.name ?? '';
                } else if (fk === 'districtFamily') {
                    if (!t.value) delete cur.districtFamily;
                    else cur.districtFamily = t.value;
                } else if (fk === 'visualStyle') {
                    if (t.value === 'auto') delete cur.visualStyle;
                    else cur.visualStyle = t.value;
                }
                co.institutionOverride = cur;
            } else if (t.dataset.instClause) {
                const ci = +t.dataset.instClause;
                const built = inst.buildOverride(cur);
                const nextClauses = [...built.clauses];
                nextClauses[ci] = t.value;
                cur.clauses = nextClauses;
                co.institutionOverride = cur;
            } else if (t.dataset.instTerm) {
                const tk = t.dataset.instTerm;
                const terms = { ...(cur.terms || {}) };
                if (!t.value.trim()) delete terms[tk];
                else terms[tk] = t.value.trim();
                t.value = terms[tk] ?? '';
                if (Object.keys(terms).length) cur.terms = terms;
                else delete cur.terms;
                co.institutionOverride = cur;
            } else if (t.hasAttribute('data-inst-auth')) {
                cur.impAuthority = Math.max(0, Math.min(1, +t.value / 100));
                co.institutionOverride = cur;
            }
            if (co.src === 'auto') co.src = 'edited';
            C.touch(d, 'country');
            push({ type: 'state', before, after: C.snapshotState(d, ['countries']) });
            if (t.dataset.instTerm || t.dataset.instField === 'name' || t.dataset.instField === 'size')
                markHumanField();
            else changed('objects');
            return;
        }
        if (t.dataset.electorMember) {
            const member = C.entity(d, 'country', +t.dataset.electorMember);
            if (!member || (member.liegeOverride ?? member.currentLiege) !== S.sel.country ||
                !G.AdminSys.canJoinConfederation(subjectStudio(member))) return;
            const before = C.snapshotState(d, ['countries']);
            member.electorOverride = t.checked;
            if (member.src === 'auto') member.src = 'edited';
            C.touch(d, 'country');
            push({ type: 'state', before, after: C.snapshotState(d, ['countries']) });
            changed('objects');
            return;
        }
        if (t.dataset.provAttr) {
            const pv = C.entity(d, 'province', S.sel.province);
            if (!pv) return;
            const before = C.snapshotState(d, ['provinces']);
            const ak = t.dataset.provAttr;
            if (ak === 'electorOverride') {
                if (t.checked) pv.electorOverride = true;
                else delete pv.electorOverride;
            } else if (!t.value.trim()) delete pv[ak];
            else pv[ak] = t.value.trim();
            if (pv.src === 'auto') pv.src = 'edited';
            C.touch(d, 'province');
            push({ type: 'state', before, after: C.snapshotState(d, ['provinces']) });
            if (ak === 'holderOverride') {
                t.value = pv[ak] ?? '';
                markHumanField();
            } else changed('objects');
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
                    if (!lib) {
                        t.value = e2.lib ?? '';
                        return;
                    }
                    if (lib.color && (!old?.color || old.color.every((v: any,i: any) => v === e2.color[i]))) e2.color = [...lib.color];
                    if (e2.provisional) e2.name = C.religionName(d, lib, e2.id);
                    e2.type = lib.type;
                }
                if (layer === 'culture' && (t.dataset.eattr === 'libraryId' || t.dataset.eattr === 'species')) {
                    const switching = t.dataset.eattr === 'species';
                    const species = switching ? t.value : e2.species;
                    const libraries: {id: string; label: string}[] = C.cultureLibraries(d, species);
                    const selected = libraries.find(l => l.id === (switching ? e2.libraryId : t.value));
                    if (!libraries.length || (!switching && !selected)) {
                        t.value = e2[t.dataset.eattr];
                        toast('该种族没有可用的对应文化，请检查文化倾向或专属绑定。');
                        return;
                    }
                    const lib = selected ?? libraries[0];
                    if (!selected) toast('新种族不能沿用原文化，已选用「' + lib.label + '」。');
                    e2.species = species;
                    e2.libraryId = lib.id;
                    e2.library = lib.label;
                    if (e2.provisional && (!switching || !selected))
                        e2.name = C.placeNamer(d)('culture', 0, 0, e2);
                } else e2[t.dataset.eattr] = t.value || null;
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
    // 画布仍捕获手指时，鼠标和另一根手指仍能按工具栏。当前操作只在抬笔后提交。
    function pointerBlocksCommand(): boolean {
        if (!ptrs.size) return false;
        toast('请先松开画笔，或按 Esc 取消当前操作。');
        return true;
    }
    function cancelActiveGestures(): boolean {
        if (!S) return false;
        let dirtyGesture = ptrs.size > 0;
        for (const id of ptrs.keys()) {
            if (ui.cv.hasPointerCapture?.(id)) ui.cv.releasePointerCapture(id);
        }
        ptrs.clear();
        pinch = panning = null;
        if (S.stroke) { cancelStroke(); dirtyGesture = true; }
        if (dragCity) { cancelCityDrag(); dirtyGesture = true; }
        if (S.roadGesture) { cancelRoadGesture(); dirtyGesture = true; }
        if (S.lasso) { S.lasso = null; dirtyGesture = true; }
        if (canvasTap) { canvasTap = null; dirtyGesture = true; }
        if (S.geoGesture) { S.geoGesture = null; dirtyGesture = true; }
        if (S.riverGesture) { S.riverGesture = null; dirtyGesture = true; }
        if (dirtyGesture) draw();
        return dirtyGesture;
    }
    let closeActiveConfirm: (() => void) | null = null;
    function onKey(e: KeyboardEvent) {
        if (!S || !on || e.isComposing || e.keyCode === 229 || (typeof document !== 'undefined' && document.querySelector?.('dialog[open]')))
            return;
        const rawTarget = e.target as (HTMLElement & { value?: string; matches?: (sel: string) => boolean; isContentEditable?: boolean }) | null;
        const target = rawTarget && typeof rawTarget.matches === 'function' ? rawTarget : null;
        // 取消弹窗后焦点回到原按钮，长按产生的后续按键仍属于刚才的操作。
        if (e.repeat && (e.key === 'Enter' && target?.matches('button') ||
            e.key === 'Escape' && !target?.matches('input, select, textarea') && !rawTarget?.isContentEditable)) {
            e.preventDefault();
            return;
        }
        if (ui.modal?.hidden === false) {
            if (e.key === 'Escape' && closeActiveConfirm) {
                e.preventDefault();
                e.stopImmediatePropagation();
                closeActiveConfirm();
            }
            return;
        }
        if (S.busy) return;
        if (target && target.dataset?.['riverWidth'] === 'segment' && e.key === 'Escape') {
            const selected = selRiver();
            const width = selected?.v.w[selected.seg];
            e.preventDefault();
            target.value = String(width || '');
            S.riverWidthPreview = null;
            syncRiverWidthLabel(width);
            draw();
            return;
        }
        if (target?.matches('[data-river-width]') && e.key === 'Enter') {
            e.preventDefault();
            target.blur();
            return;
        }
        const key = e.key.toLowerCase();
        const historyKey = (e.ctrlKey || e.metaKey) && (key === 'z' || key === 'y');
        if (rawTarget?.isContentEditable) return;
        if (target?.matches('input, select, textarea') &&
            !(historyKey && target.matches('input[type=range], input[type=checkbox], input[type=radio]')))
            return;
        if (e.key === 'Escape' && ptrs.size) {
            e.preventDefault();
            cancelActiveGestures();
            return;
        }
        if (historyKey) {
            e.preventDefault();
            changeHistory(key === 'y' || e.shiftKey ? 1 : -1);
            return;
        }
        if (S.step === 'water' && (S.riverDraft && S.tool === 'riverDraw' || S.tool === 'riverEdit' && selRiver() || S.riverGesture) && ['Escape', 'Enter', 'Delete', 'Backspace'].includes(e.key)) {
            e.preventDefault();
            if (e.key === 'Escape' && S.riverGesture) {
                S.riverGesture = null;
                draw();
                return;
            }
            if (e.repeat || S.riverGesture || S.ro || S.compare)
                return;
            if (S.riverDraft && S.tool === 'riverDraw') {
                if (e.key !== 'Enter') return rewindRiverDraft(e.key === 'Escape');
                finishRiverDraft();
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
            e.preventDefault();
            S.roadNode = null;
            cancelRoadGesture();
            cancelRoadDraft();
            return;
        }
        if (e.key === 'Escape') {
            e.preventDefault();
            cancelActiveGestures();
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
        if (e.key === 'Tab' && S.follow) {
            e.preventDefault();
            if (!e.repeat && !S.compare) setCompare(true, true);
            return;
        }
        if (e.key === ' ') {
            e.preventDefault();
            if (!e.repeat) S.space = true;
            return;
        }
        if (e.key === '[' || e.key === ']') {
            const b = brush();
            const fine = ['land', 'sea', 'paint', 'erase'].includes(S.tool) || GEO_STEPS.includes(S.step);
            const step = fine && b.size <= 1 ? 0.25 : 1;
            const next = e.key === ']' ? (b.size < 1 ? b.size + 0.25 : b.size + 1) : b.size - step;
            b.size = clampStudio(Math.round(next * 4) / 4, fine ? 0.25 : 1, 40);
            renderTools();
            draw();
        }
        if ((e.key === 'Delete' || e.key === 'Backspace') && S.step === 'province' && S.city != null) {
            e.preventDefault();
            if (e.repeat || S.ro || S.compare) return;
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
    function releaseStudioKeys(e: KeyboardEvent | FocusEvent) {
        if (!on || !S) return;
        const key = 'key' in e ? e.key : null;
        if (key === null && ptrs.size) cancelActiveGestures();
        if (key === null || key === ' ') S.space = false;
        if ((key === null || key === 'Tab') && S.tabCompare) setCompare(false);
    }
    function setCompare(value: boolean, temporary = false) {
        S.tabCompare = temporary;
        if (value)
            cancelActiveGestures();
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
    function guardClickThrough({ detail, clientX, clientY }: MouseEvent) {
        if (!detail) return;
        // 弹窗或工具栏收起后，双击的第二次按下会直接落在画布上。只拦截原位置附近的连击。
        const options = { capture: true, signal: AbortSignal.timeout(450) };
        const guard = (e: MouseEvent) => {
            if (Math.hypot(e.clientX - clientX, e.clientY - clientY) > 8) return;
            e.preventDefault();
            e.stopImmediatePropagation();
        };
        document.addEventListener('pointerdown', guard, options);
        document.addEventListener('click', guard, options);
        document.addEventListener('dblclick', guard, options);
    }
    function bindStudioDialog(modal: HTMLElement, finish: (apply: boolean) => void) {
        // 生成方式可切换，首个 Tab 停靠点随当前单选项变化。普通确认框默认选中取消。
        const first = () => modal.querySelector<HTMLElement>('input[name="stBuildMode"]:checked, [data-r="0"]');
        const last = modal.querySelector<HTMLElement>('[data-r="1"]');
        modal.onclick = (e: MouseEvent) => {
            const button = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-r]') : null;
            if ((!button && e.target !== modal) || e.detail > 1) {
                // 点击标题或说明文字会让浏览器把焦点退回页面，Shift+Tab 随后会选中弹框下的按钮。
                if (!modal.contains(document.activeElement)) first()?.focus({ preventScroll: true });
                return;
            }
            guardClickThrough(e);
            finish(button?.dataset['r'] === '1');
        };
        modal.onkeydown = (e: KeyboardEvent) => {
            if (e.isComposing || e.keyCode === 229) return;
            if (e.key === 'Enter' && e.repeat && e.target instanceof HTMLButtonElement) {
                e.preventDefault();
            } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                if (!e.repeat) finish(false);
            } else if (e.key === 'Tab' && e.target === (e.shiftKey ? first() : last)) {
                e.preventDefault();
                (e.shiftKey ? last : first())?.focus();
            }
        };
        first()?.focus();
    }
    function confirmBox(title: string, html: string, ok: string, opener = document.activeElement) {
        if (closeActiveConfirm) closeActiveConfirm();
        return new Promise<boolean>((res) => {
            const m = $('stModal');
            let settled = false;
            const finish = (val: boolean) => {
                if (settled) return;
                settled = true;
                if (closeActiveConfirm === cancelFn) closeActiveConfirm = null;
                m.hidden = true;
                m.innerHTML = '';
                m.onclick = null;
                m.onkeydown = null;
                if (opener instanceof HTMLElement && opener.isConnected)
                    opener.focus({ preventScroll: true });
                res(val);
            };
            const cancelFn = () => finish(false);
            closeActiveConfirm = cancelFn;
            m.hidden = false;
            m.innerHTML = `<div class="st-dlg" role="dialog" aria-modal="true" aria-labelledby="stConfirmTitle"><h3 id="stConfirmTitle">${title}</h3><p>${html}</p><div class="st-row"><button class="btn ghost" data-r="0">取消</button><button class="btn primary" data-r="1">${ok}</button></div></div>`;
            bindStudioDialog(m, finish);
        });
    }
    function resampleTo(res: number) {
        if (S.follow || S.busy)
            return;
        const d = doc(), W2 = res / 2, H2 = res / 4;
        if (W2 === d.W)
            return;
        const W = d.W, H = d.H, N2 = W2 * H2, map = new Int32Array(N2);
        const oldHuman = C.humanView(d), FW2 = W2 * 2, FH2 = H2 * 2, fineMap = new Int32Array(FW2 * FH2), human = { W: FW2, H: FH2, land: new Uint8Array(FW2 * FH2), layers: {} as Record<string, Int16Array> };
        for (let y = 0; y < FH2; y++)
            for (let x = 0; x < FW2; x++)
                fineMap[y * FW2 + x] = Math.min(oldHuman.H - 1, Math.floor((y + .5) * oldHuman.H / FH2)) * oldHuman.W + Math.min(oldHuman.W - 1, Math.floor((x + .5) * oldHuman.W / FW2));
        for (let i = 0; i < fineMap.length; i++)
            human.land[i] = oldHuman.land[fineMap[i]];
        for (const k of C.LABELS) {
            const L = human.layers[k] = new Int16Array(fineMap.length), source = oldHuman.layers[k];
            for (let i = 0; i < L.length; i++)
                L[i] = source[fineMap[i]];
        }
        for (let y = 0; y < H2; y++)
            for (let x = 0; x < W2; x++)
                map[y * W2 + x] = Math.min(H - 1, Math.floor((y + 0.5) * H / H2)) * W + Math.min(W - 1, Math.floor((x + 0.5) * W / W2));
        let physical, resampledLakes;
        if (d.generatedElevation) {
            const src = C.composite(d, terrainBase()).elev;
            if (d.generatedLakes) {
                const lake = C.outlineLakes(d, src, terrainBase());
                resampledLakes = Uint8Array.from(fineMap, (i: number) => lake[i]);
            }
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
            d.substrateStrength = Uint8Array.from(map, (i: number) => old[i]);
        }
        if (d.sculptOrigin) {
            const old = d.sculptOrigin;
            d.sculptOrigin = Float32Array.from(map, (i: number) => old[i]);
        }
        for (const k of ['coastStrength', 'reliefStrength']) {
            const a = new Uint8Array(N2);
            for (let i = 0; i < N2; i++)
                a[i] = d[k][map[i]];
            d[k] = a;
        }
        const hadFine = !!d.fineOutline;
        if (hadFine) {
            const oldFine = d.fineOutline;
            d.fineOutline = Int8Array.from(fineMap, (i: number) => oldFine[i]);
        }
        else {
            d.fineOutline = null;
        }
        if (d.preciseOutline) {
            const a = new Uint8Array(N2), height = new Float32Array(N2), origin = new Float32Array(N2);
            for (let i = 0; i < N2; i++) {
                const pv = d.preciseOutline[map[i]];
                if (pv === 3 && !hadFine)
                    continue;
                a[i] = pv;
                if (d.preciseHeight)
                    height[i] = d.preciseHeight[map[i]];
                if (d.preciseOrigin)
                    origin[i] = d.preciseOrigin[map[i]];
            }
            d.preciseOutline = a;
            d.preciseHeight = height;
            d.preciseOrigin = origin;
        }
        for (const k of C.LABELS) {
            const L = new Int16Array(N2);
            for (let i = 0; i < N2; i++)
                L[i] = d.layers[k][map[i]];
            d.layers[k] = L;
        }
        const f = W2 / W;
        for (const site of d.baseState?.magic?.places || []) {
            site.x = clampStudio(Math.floor(site.x * f) + .5, .5, FW2 - .5);
            site.y = clampStudio(Math.floor(site.y * f) + .5, .5, FH2 - .5);
            const {min,max}=G.MagicEditor.limits(site.kind,FW2);
            site.radius=clampStudio(Math.round(site.radius*f),min,max);
        }
        for (const c of d.cities) {
            c.x = +clampStudio(c.x * f, 0, W2 - 0.01).toFixed(2);
            c.y = +clampStudio(c.y * f, 0, H2 - 0.01).toFixed(2);
        }
        for (const r of d.roads) {
            let knotOffsets: number[] | null = null;
            if (r.knots) {
                knotOffsets = [0];
                let sample = 2;
                for (let k = 2; k < r.knots.length - 2; k += 2) {
                    while (sample < r.pts.length - 2 && (Math.abs(r.pts[sample] - r.knots[k]) > 0.0005 || Math.abs(r.pts[sample + 1] - r.knots[k + 1]) > 0.0005))
                        sample += 2;
                    if (sample < r.pts.length - 2) {
                        knotOffsets.push(sample);
                        sample += 2;
                    }
                }
                knotOffsets.push(r.pts.length - 2);
            }
            r.pts = r.pts.map((v: number, idx: number) => idx % 2 === 0 ? v * f : clampStudio(v * f, 0, H2 - 0.01));
            if (r.knots && knotOffsets && knotOffsets.length * 2 === r.knots.length) {
                r.knots = [];
                for (const off of knotOffsets) r.knots.push(r.pts[off], r.pts[off + 1]);
            } else if (r.knots) {
                r.knots = r.knots.map((v: number, idx: number) => idx % 2 === 0 ? v * f : clampStudio(v * f, 0, H2 - 0.01));
            }
        }
        for (const k of ['cultures', 'languages', 'religions'])
            for (const e of d[k])
                if (e.origin)
                    e.origin = [clampStudio(e.origin[0] * f, 0, W2 - 0.01), clampStudio(e.origin[1] * f, 0, H2 - 0.01)];
        Object.assign(d, C.resampleGeo(d, FW2, FH2));
        d.W = W2;
        d.H = H2;
        if (d.baseState)
            d.baseState.res = res;
        const cfg2 = G.Config.toCfg(d.baseState || G.Config.defaults());
        S.metresPerCell = 2000 * Math.PI * cfg2.radius / d.W;
        if (physical)
            C.installGeneratedTerrain(d, physical, resampledLakes);
        S.coast = null;
        S.coastSamplerCache = null;
        clearTimeout(S.coastTimeout);
        S.coastTimeout = null;
        S.coastInFlight = false;
        S.coastPending = false;
        S.coastPendingFull = false;
        S.coastPendingBox = null;
        if (S.coastWorker) {
            try { S.coastWorker.terminate(); } catch { /* 忽略已停止线程 */ }
            S.coastWorker = null;
        }
        S.analysisToken = (S.analysisToken || 0) + 1;
        S.analysisWorker?.terminate();
        S.analysisWorker = null;
        G.TerrainAnalysis?.disposeWorker?.();
        S.A = null;
        S.analysisRev = -1;
        S.lakePreview = null;
        S.lakePreviewRev = -1;
        S.lakePaintCells = null;
        S.liveLakeCells = null;
        S.liveWaterPainted = false;
        S.lastRelief = null;
        S.blankSurface = null;
        S.natureBinding = null;
        S.suit = null;
        S.suitPending = null;
        S.wadiView = null;
        S.riverDraft = null;
        S.riverSel = null;
        S.riverGesture = null;
        S.riverWidthPreview = null;
        S.generatedSelection = null;
        S.draft = null;
        S.road = null;
        S.roadNode = null;
        S.roadGesture = null;
        S.lasso = null;
        S.city = null;
        S.terrainComputedRev = -1;
        S.terrainReadyRev = -1;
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
    let startDialogSeq = 0;
    function startDialog(draftsOnly = false) {
        const dialogSeq = ++startDialogSeq;
        app.leaveGlobe?.();
        buildStudio();
        const drafts = listDrafts(), m = ui.modal;
        G.Home.hide();
        if ($('wizard'))
            $('wizard').hidden = true;
        m.hidden = false;
        const createOptions = `<h3>创作世界</h3><p>用板块推演先生成一版大陆，或从空白画起，也可以继续之前的草稿。之后在世界地图上用画笔修改地形、国家、文化与城市，每一步都能手绘、自动生成、生成后修改。</p>
      <div class="st-grid">
        <label class="st-num"><span>星球大小</span><select id="stRadius">${G.Config.Q.find((q: any) => q.id === 'radius').o.map(([value, name, detail]: any) => `<option value="${value}" ${value === '6400' ? 'selected' : ''}>${esc(name)} · ${esc(detail)}</option>`).join('')}</select></label>
        <label class="st-num"><span>绘图网格</span><select id="stRes"><option value="">随星球大小</option>${G.Config.GRID_WIDTHS.map((w: any) => `<option value="${w}">${w} × ${w / 2}</option>`).join('')}</select></label>
        <label class="st-num"><span>随机种子</span><input id="stSeed" type="number" value="${(Math.random() * 1e6) | 0}"></label></div>
      <div class="st-starts st-starts2"><button class="st-card" data-start="tectonic"><b>板块推演地形</b><small>用世界生成器的板块构造引擎生成</small></button><button class="st-card" data-start="blank"><b>空世界</b><small>一片汪洋，从画大陆开始</small></button></div>`;
        m.innerHTML = `<div class="st-dlg st-start">${draftsOnly ? '<h3>继续编辑草稿</h3>' : createOptions}
      ${drafts.length ? `${draftsOnly ? '' : '<h4>继续编辑草稿</h4>'}<div class="st-drafts">${drafts.map((x: any) => `<div class="st-draft"><button class="st-open-draft" data-draft="${esc(x.id)}">${x.thumb ? `<img src="${esc(x.thumb)}" alt="">` : '<i></i>'}<span><b>${esc(x.name)}</b><small>${esc(x.summary || '')} · ${new Date(x.updated).toLocaleString('zh-CN', { hour12: false })}</small></span></button><button class="st-x" data-deldraft="${esc(x.id)}" aria-label="删除草稿 ${esc(x.name)}">×</button></div>`).join('')}</div>` : draftsOnly ? '<p>本机还没有草稿。</p>' : ''}
      <div class="st-row"><button class="btn ghost" data-start="cancel">${draftsOnly ? '返回首页' : '取消'}</button></div></div>`;
        let busyModal = false;
        const setModalBusy = (flag: boolean) => {
            busyModal = flag;
            m.querySelectorAll('button').forEach((btn: HTMLButtonElement) => { btn.disabled = flag && btn.dataset['start'] !== 'cancel'; });
        };
        m.onclick = async (e: MouseEvent) => {
            const b = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-start], [data-draft], [data-deldraft]') : null;
            if (!b || busyModal && b.dataset['start'] !== 'cancel')
                return;
            if (b.dataset['deldraft']) {
                e.stopPropagation();
                if (confirm('删除这份草稿？已保存的地图可在“我的世界”打开。')) {
                    setModalBusy(true);
                    try {
                        const id = b.dataset['deldraft'];
                        await deleteDraft(id, drafts.find(item => item.id === id)?.updated);
                        if (dialogSeq === startDialogSeq) startDialog(draftsOnly);
                    }
                    catch (err: any) {
                        if (dialogSeq === startDialogSeq) setModalBusy(false);
                        toast('删除草稿失败：' + err.message);
                    }
                }
                return;
            }
            if (b.dataset['draft']) {
                if (openingEdit) return;
                setModalBusy(true);
                try {
                    const d = await loadDraft(b.dataset['draft']);
                    if (dialogSeq !== startDialogSeq || m.hidden) return;
                    if (!d)
                        throw new Error('本机找不到这份草稿');
                    m.hidden = true;
                    await openDraft(d);
                }
                catch (err: unknown) {
                    if (dialogSeq === startDialogSeq) {
                        // confirmBox 可能已清空 #stModal 内容和事件监听，绝不可直接把空遮罩重新显示卡死页面。
                        if (!m.firstElementChild || !m.onclick) {
                            startDialog(draftsOnly);
                        } else {
                            setModalBusy(false);
                            m.hidden = false;
                        }
                    }
                    app.worldNotice('草稿读取失败：' + (err instanceof Error ? err.message : String(err)));
                }
                return;
            }
            const k = b.dataset['start'];
            if (k === 'cancel') {
                startDialogSeq++;
                m.hidden = true;
                if (draftsOnly)
                    G.Home.show();
                else if (!on)
                    app.studioClosed();
                return;
            }
            if (openingEdit || (k !== 'tectonic' && k !== 'blank')) return;
            setModalBusy(true);
            const settings = G.Config.defaults();
            settings.a.radius = $('stRadius').value;
            settings.res = +$('stRes').value || null;
            settings.seed = parseInt($('stSeed').value, 10) | 0;
            startDialogSeq++;
            m.hidden = true;
            await newWorld(k, settings);
        };
    }
    let openingEdit = false;
    async function newWorld(kind: string, settings: Record<string, unknown>, name?: string,
        geography?: { full: Float32Array; fullW: number; fullH: number; lakes?: Uint8Array }, signal?: AbortSignal) {
        if (openingEdit || signal?.aborted) return;
        openingEdit = true;
        // 向导可以在模组校验或地形分析尚未完成时关闭。立即释放入口，旧任务不得抢占新草稿。
        const sequence = ++openSequence;
        const cancel = () => {
            if (sequence === openSequence) openSequence++;
            openingEdit = false;
        };
        signal?.addEventListener('abort', cancel, { once: true });
        try {
            delete settings['worldName'];
            try {
                await G.NativeMods?.ready;
                if (sequence !== openSequence) return;
                if (!settings['codeMount'] && G.NativeMods?.binding?.()) G.NativeMods.selection()(settings);
                await assertDraftBinding({baseState: settings}, false);
                if (sequence !== openSequence) return;
            } catch (err) {
                if (sequence !== openSequence) return;
                if (!on) app.studioClosed();
                toast(String(err));
                return;
            }
            let d: ReturnType<typeof C.newDoc>;
            try {
                const cfg = G.Config.toCfg(settings);
                d = C.newDoc({ W: cfg.W / 2, H: cfg.H / 2, radius: cfg.radius, seed: cfg.seed, name: (name && String(name).trim().slice(0, 40)) || (kind === 'blank' ? '空白世界' : '新的世界') });
                d.baseState = settings;
                d.standalone = true;
                if (geography) {
                    C.installGeneratedTerrain(d, geography.full, geography.lakes);
                    d.modes.terrain = 'auto';
                    const land = Uint8Array.from(geography.full, (height: number, i: number) => +(height > 0 && !geography.lakes?.[i]));
                    C.ensureHuman(d, { W: geography.fullW, H: geography.fullH, land });
                }
            }
            catch (error: unknown) {
                if (!on) app.studioClosed();
                toast('创建世界底稿失败：' + (error instanceof Error ? error.message : String(error)));
                return;
            }
            try {
                if (!await open(d, { sequence, step: geography ? 'people' : undefined })) {
                    if (sequence === openSequence && !on) app.studioClosed();
                    return;
                }
            }
            catch (error: unknown) {
                if (sequence !== openSequence) return;
                if (!on)
                    app.studioClosed();
                toast('进入编辑失败：' + (error instanceof Error ? error.message : String(error)));
                return;
            }
            const session = S;
            if (kind === 'tectonic')
                tectonic().then(() => { if (on && S === session) { S.step = 'terrain'; S.tool = 'raise'; renderAll(); } }).catch((err: any) => { if (on && S === session) toast('生成失败：' + err.message); });
            if (kind === 'blank' && !geography)
                hint('用画陆地笔在海上起稿，再用抬高、降低或山脉笔调整起伏。');
        } finally {
            signal?.removeEventListener('abort', cancel);
            if (!signal?.aborted) openingEdit = false;
        }
    }
    // 已有世界的草稿需要还原对应地图，才能在原世界应用修改。
    function matchesWorldDraft(draft: { id: string; terrainBinding?: string }, key: string, links: Record<string, string>,
        applied?: { draft: string; at?: number; pack: { hash: string } }) {
        if (links[key]) return links[key] === draft.id;
        if (!applied || applied.draft !== draft.id || Object.values(links).includes(draft.id)) return false;
        // 从其他浏览器导入或重新发布后，同一个底稿编号可能指向不同版本。
        if (draft.terrainBinding) return draft.terrainBinding === applied.pack.hash;
        const savedAt = loadedDrafts.get(draft)?.updated;
        return typeof savedAt === 'number' && typeof applied.at === 'number' && savedAt > applied.at;
    }
    async function openDraft(d: any) {
        const st = app.state, edit = st && (st.humanEdit || st.creation);
        const links = worldDrafts();
        const cur = st && matchesWorldDraft(d, curWorldKey(), links, edit) && app.map?.d;
        if (cur && app.map.W === d.W * 2 && app.map.H === d.H * 2) {
            await editWorld(st, app.names.world || $('worldName').textContent);
            return;
        }
        let reserved = Object.values(links).includes(d.id) || edit?.draft === d.id;
        for (const saved of app.loadSaved()) {
            const applied = saved.state?.humanEdit || saved.state?.creation;
            if (applied?.draft === d.id) reserved = true;
            if (!saved.state || !matchesWorldDraft(d, saved.key, links, applied)) continue;
            const grid = G.Config.gridOf(saved.state);
            if (grid.W !== d.W * 2 || grid.H !== d.H * 2) continue;
            if (!app.openWorldKey(saved.key, { editAfterLoad: true }))
                G.Home.show();
            return;
        }
        if (reserved || !d.standalone && (d.terrainBinding || d.baseState)) {
            if (!await confirmBox('单独打开这份草稿？', '本机没有与这份草稿匹配的世界。可以继续绘制并生成独立世界，原地图保留。', '单独编辑草稿')) {
                startDialog(true);
                return;
            }
            // A standalone edit must never write back over the world-linked draft.
            d.id = C.newId();
            d.standalone = true;
            delete d.terrainBinding;
        }
        await open(d, { follow: false, fromDraft: true });
    }
    async function open(d: any, opt: any) {
        const sequence = opt?.sequence ?? ++openSequence;
        try { await assertDraftBinding(d, !!opt?.follow); }
        catch (err) { if (opt?.fromDraft) throw err; toast(String(err)); return false; }
        await TerrainAnalysis.ready();
        if (sequence !== openSequence || (opt?.source && opt.source !== app.data))
            return false;
        opt = opt || {};
        C.ensureHuman(d);
        const st: any = freshState(d);
        st.follow = !!opt.follow;
        st.baseT = opt.baseT || null;
        st.baseL = opt.baseL || null; // 编辑态在细网格上绘制当前国界。
        st.baseDoc = opt.baseDoc || null;
        C.bindLabelBase(d, st.baseDoc);
        st.worldKey = opt.worldKey || null;
        st.linkedDraft = opt.linkedDraft;
        st.savedWorld = !!(st.worldKey && app.recordOf(st.worldKey));
        st.full = opt.full && opt.baseT ? { ...opt.full, T: opt.baseT, explicitLakeOutline: !!st.baseDoc?.currentLakes, preciseOutline: st.baseDoc?.preciseOutline,
            fineOutline: st.baseDoc?.fineOutline, preciseHeight: st.baseDoc?.preciseHeight, preciseOrigin: st.baseDoc?.preciseOrigin } : null;
        const pendingTerrain = st.baseT && (terrainDiffers(d, st.baseT, st.baseDoc) || geoDiffers(d, st.baseDoc));
        if (!pendingTerrain && opt.full?.seatScores)
            keepSeatScores(d, opt.full.seatScores);
        st.terrainReadyRev = pendingTerrain || !st.follow && d.modes.terrain !== 'empty' ? -1 : d.terrainRev;
        st.terrainReadyRivers = pendingTerrain ? '' : riverKey(d);
        if (st.follow)
            d.humanTerrainRev = pendingTerrain ? -1 : d.terrainRev;
        try {
            st.thumb = st.follow && app.map && app.map.cv ? (() => { const t = document.createElement("canvas"); t.width = 256; t.height = 128; t.getContext("2d")!.drawImage(app.map.cv, 0, 0, 256, 128); return t.toDataURL('image/jpeg', 0.7); })() : '';
        }
        catch {
            st.thumb = '';
        }
        if (d.modes.terrain === 'empty') {
            st.geoStep = st.step = 'outline';
            st.tool = 'land';
        }
        else { // 跟随世界地图：当前看的是哪张图，就改哪张；人口、气候这类推演结果图换到最接近的可编辑图
            let r = st.follow && app ? (pendingTerrain || app.tab === 'geo' ? { step: 'terrain' } : stepForTopic(app.tab, app.topic())) : null;
            if (st.follow && app.isBuiltinEarth() && (!r || GEO_STEPS.includes(r.step))) r = { step: 'country' };
            if (!r && st.follow)
                r = { step: app.tab === 'human' ? 'country' : 'terrain' };
            st.step = (r && r.step) || opt.step || 'terrain';
            if (r && r.sub)
                st.sub = r.sub;
            st.tool = st.step === 'province' ? 'pick' : (toolsOf(st.step)[0]?.[0] || 'pan');
            if (GEO_STEPS.includes(st.step))
                st.geoStep = st.step;
        }
        const loaded = loadedDrafts.get(d);
        st.savedAt = opt.savedAt ?? (loaded && loaded.id === d.id ? loaded.updated : undefined);
        analyzeNow(st);
        if (on && S) close();
        app.leaveGlobe?.();
        show(st);
        if (st.follow)
            syncMap();
        S.pending = differsFromBase();
        S.opened = true;
        // 仅新建独立草稿或已存在未应用改动时自动落盘；从现有世界点进编辑但一笔未改时不强行标脏压缩。
        if (!st.savedAt && (!st.follow || S.pending))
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
        if (magicChanged(d) || geoDiffers(d, S.baseDoc)) return true;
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
                    k === 'country' ? [e.nameOverride, e.regimeOverride, e.institutionOverride, e.vassalKindOverride, e.electorOverride, ...C.COUNTRY_LINKS.map((r: { selected: string }) => e[r.selected])] : null,
                    k === 'province' ? [e.country ?? null, e.seat ?? null, e.tierOverride ?? null, e.holderOverride ?? null, !!e.electorOverride] : null,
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
    const worldDrafts = (strict = false) => { try {
        const m = JSON.parse(localStorage.getItem(WORLD_DRAFTS) || '{}');
        if (!m || typeof m !== 'object' || Array.isArray(m)) throw Error('草稿关联无效');
        return m;
    }
    catch {
        if (strict) throw Error('无法读取世界草稿关联，已停止写入');
        return {};
    } };
    function linkDraft(key: string, id: string) {
        const links = worldDrafts(true);
        if (links[key] === id) return;
        links[key] = id;
        localStorage.setItem(WORLD_DRAFTS, JSON.stringify(links));
    }
    function moveDraft(from: string | null, to: string | undefined, id: string) {
        if (!to)
            return;
        const links = worldDrafts(true);
        if (from && from !== to && links[from] === id)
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
    interface HumanDraftOrigin {
        id: number;
        sourceCreation?: number | null;
        sourceIndex?: number | null;
        currentRegime?: unknown;
    }
    function refreshAutoHuman(base: any, draft: any, world: any, revision: string,
        state: { humanEdit?: { partial?: boolean }; creation?: { partial?: boolean; recomputeAutoHuman?: boolean } }) {
        const partial = (state.humanEdit ?? state.creation)?.partial;
        const current = !partial && (!!state.humanEdit || base.buildMode === 'authored');
        // 退回原版且期间暂存过重摇结果时，直接用已应用底稿还原自动层。普通当代编辑保持原来源。
        if (current && draft.autoHumanBase?.revision === base.autoHumanBase?.revision) return;
        const recompute = current || partial || state.creation?.recomputeAutoHuman;
        const derived = (mode: string) => mode === 'empty' || (recompute && mode === 'auto');
        const modes = { ...base.modes };
        const retainedLayers: Set<string> = C.retainedLayers(base, (k: string) => !derived(modes[k]));
        // 新历史用本次提交的 id 绑定保留层。旧 sourceCreation 只对应上一次历史，不能参与本次匹配。
        const tables = Array.from(retainedLayers, k => C.TABLE[k]);
        if (!derived(modes.cities)) tables.push('cities');
        for (const table of tables) {
            const published = new Map<number, HumanDraftOrigin>();
            for (const e of base[table] as HumanDraftOrigin[]) {
                if (!current) {
                    e.sourceCreation = e.id;
                    e.sourceIndex = null;
                    if (table === 'countries') e.currentRegime = null;
                }
                published.set(e.id, e);
            }
            for (const e of draft[table] as HumanDraftOrigin[]) {
                const row = published.get(e.id);
                if (!row) continue;
                e.sourceCreation = row.sourceCreation ?? null;
                e.sourceIndex = row.sourceIndex ?? null;
                if (table === 'countries') e.currentRegime = row.currentRegime;
            }
        }
        const baseline = { layers: Object.fromEntries(C.LABELS.map((k: string) => [k, Int16Array.from(base.layers[k])])) };
        if (!base.human)
            hydrateHuman(base, world, null);
        if (draft !== base && !draft.human)
            hydrateHuman(draft, world, baseline);
        // 同一底稿可以重摇多次，以世界键区分每次历史。重开同一版时按第一次的分配起点重建比较基准。
        const sameRevision = !current && draft.autoHumanBase?.revision === revision;
        const basis = current ? base.autoHumanBase : sameRevision ? draft.autoHumanBase : {
            revision, nextId: Math.max(base.nextId, draft.nextId), reserved: C.reservedLabelIds(base, draft)
        };
        const temp = current ? base : C.newDoc({ W: base.W, H: base.H, seed: base.seed, name: base.name, radius: base.radius });
        if (!current) {
            temp.coastV = base.coastV;
            temp.nextId = basis.nextId;
            temp.terrain.set(base.terrain);
            C.bindLabelBase(temp, base);
            importHuman(temp, world, 'auto', basis.reserved);
        }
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
            target.autoHumanBase = basis;
        };
        if (draft !== base && !sameRevision)
            copy(draft);
        if (!current) copy(base);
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
        if (openingEdit) return;
        openingEdit = true;
        // 切入编辑前同步关闭时间轴、地底/海底、3D、实景、球体与全部模态弹窗，消除跨模式残留与事件劫持。
        if (G.Timeline?.on) G.Timeline.close(true);
        G.DeepMap?.surface?.();
        app.map?.detail?.menu?.(false);
        app.map?.detail?.exit?.();
        app.map?.terrain3d?.stop?.();
        G.City?.close?.();
        G.ExportStudio?.close?.();
        G.PoiUI?.closeAll?.();
        const rollElEd = document.getElementById('rollDialog');
        if (rollElEd) rollElEd.hidden = true;
        app.leaveGlobe?.();
        buildStudio();
        const sequence = ++openSequence;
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
                let d: ReturnType<typeof C.newDoc> | null = null;
                try {
                    d = await loadDraft(linked || creation.draft);
                } catch (draftErr: unknown) {
                    if (sequence !== openSequence || source !== app.data) return;
                    ui.busy.hidden = true;
                    const rebuild = await confirmBox(
                        '本机草稿已损坏',
                        `读取上次未应用的本机草稿失败（${esc(draftErr instanceof Error ? draftErr.message : String(draftErr))}）。是否从当前完好的地图重新开始编辑？`,
                        '从当前地图重新编辑'
                    );
                    if (!rebuild || sequence !== openSequence || source !== app.data) return;
                    ui.busy.hidden = false;
                }
                const packDoc = await docFromAsset(creation.pack);
                if (sequence !== openSequence || source !== app.data) return;
                if (!packDoc)
                    throw new Error('找不到这个世界已应用的创作底稿');
                if (packDoc.W !== x.W || packDoc.H !== x.H)
                    throw new Error('已应用的底稿与当前地图尺寸不同，无法在这张地图上继续编辑。');
                if (d && !matchesWorldDraft(d, key, links, creation)) d = null;
                const wrongSize = d && !draftFits(d, x);
                if (wrongSize && !await keepDraftAndEditMap(d, x))
                    return;
                if (!d || wrongSize) {
                    d = C.unpack(C.pack(packDoc));
                    // 旧稿已删除、损坏或属于另一张地图，首次成功保存后再替换关联。
                    d.id = C.newId();
                }
                d.seed = x.seed;
                bindPublishedTerrain(d, packDoc, x.elev, creation.pack.hash);
                alignWorldName(d, packDoc, name);
                if (packDoc.currentElevation)
                    packDoc.currentElevation = full.full;
                if (x.countries) refreshAutoHuman(packDoc, d, x, key, state);
                hydrateHuman(d, x, packDoc);
                if (packDoc)
                    hydrateHuman(packDoc, x, null);
                C.bindCityAffiliations(d, x);
                C.bindCityAffiliations(packDoc, x);
                if (sequence !== openSequence || source !== app.data) return;
                const opened = await open(d, { sequence, source, follow: true, baseT: packDoc.terrain, baseL: packDoc.layers, full, baseDoc: packDoc, worldKey: key, linkedDraft: linked });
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
                try {
                    d = await loadDraft(id);
                } catch (draftErr: unknown) {
                    if (sequence !== openSequence || source !== app.data) return;
                    ui.busy.hidden = true;
                    const rebuild = await confirmBox(
                        '本机草稿已损坏',
                        `读取上次未应用的本机草稿失败（${esc(draftErr instanceof Error ? draftErr.message : String(draftErr))}）。是否从当前完好的地图重新开始编辑？`,
                        '从当前地图重新编辑'
                    );
                    if (!rebuild || sequence !== openSequence || source !== app.data) return;
                    ui.busy.hidden = false;
                    d = null;
                }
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
            const opened = await open(d, { sequence, source, follow: true, baseT: fresh.terrain, baseL: fresh.layers, full, baseDoc: fresh, worldKey: key, linkedDraft: id });
            if (opened)
                toast(resumed && S.pending ? '接着上次的改动继续编辑：这些改动已保存在草稿里，还没应用到地图。' : state.earthReference ? '选择国家、省市、文明或道路，完成后点击应用。' : '可以直接在当前地图上画陆地、海洋或调整起伏，完成后点击应用。');
        }
        catch (e: any) {
            if (sequence === openSequence && source === app.data) toast('进入编辑失败：' + e.message);
        } finally {
            openingEdit = false;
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
            moveDraft(from, to, id); }, init: (a: any) => { app = a; buildStudio(); syncToggle(); }, startDialog, chooseStep, stepStatus, blank: newWorld.bind(null, 'blank'), editWorld, open: open, close: close, exit: exitEdit, onWorldLost, deferMapTopic, onMapTopic, onMapDraw, engineInputFor, docFromAsset, progress: progressStudio, get isOpen() { return on; }, get terrainPreview() { return on && !S.compare && (S.ro || !GEO_STEPS.includes(S.step)) ? S.terrainPreview : null; }, get replacesMapRivers() { return !!(on && follow() && riverPreview()); }, get territoryDraft() { return !!(on && S?.follow && !S.compare && !S.ro && editingTerritory()); }, get politicalDraft() { return !!(on && S && S.follow && !S.compare && !S.ro && ['country', 'province', 'people'].includes(S.step)); }, get cityDraft() { return !!(on && follow() && !S.compare && !S.ro && ['roads', 'province'].includes(S.step)); }, get terrainDraft() { return !!(on && follow() && !S.compare && !S.ro && GEO_STEPS.includes(S.step)); }, get roadDraft() { return !!(on && S && S.follow && !S.compare && !S.ro && S.step === 'roads'); }, _cellToScreen: (x: any, y: any) => { const p = vp(); return [p.x0 + x * p.s, p.y0 + y * p.s]; }, _doc: () => S && S.doc, _S: () => S };
