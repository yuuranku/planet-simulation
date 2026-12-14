        // ================= 4. 语言（跨文明接触，不设硬边界） =================
        const langSeeds = [], langFamily = [];
        let langTrans;
        function languageTransitions() {
            if (!langTrans) {
                langTrans = new Float32Array(phys.length);
                for (let k = 0; k < phys.length; k++)
                    langTrans[k] = phys[k] * 0.8;
            }
            return langTrans;
        }
        // The site coverage audit reads native 1-based district labels and their origins.
        function siteDistricts(draft) {
            if (!draft)
                return null;
            const index = new Map(draft.rows.map((row, k) => [row.id, k + 1]));
            const labels = new Int32Array(N), origins = new Int32Array(index.size).fill(-1);
            for (let i = 0; i < N; i++) {
                const id = index.get(draft.layer[i]);
                if (!id || !domain[i])
                    continue;
                labels[i] = id;
                const old = origins[id - 1];
                if (old < 0 || civScore[i] > civScore[old])
                    origins[id - 1] = i;
            }
            const ids = new Int32Array(index.size + 1), seeds = [];
            for (let k = 0; k < origins.length; k++) {
                let cell = origins[k];
                if (cell < 0)
                    continue;
                const origin = draft.rows[k].origin;
                if (origin) {
                    const at = Math.floor(origin[1]) * W + (Math.floor(origin[0]) % W + W) % W;
                    if (labels[at] === k + 1)
                        cell = at;
                }
                ids[k + 1] = seeds.length + 1;
                seeds.push({ cell, strength: 1, row: draft.rows[k] });
            }
            if (!seeds.length)
                return null;
            for (let i = 0; i < N; i++)
                labels[i] = ids[labels[i]];
            return { labels, seeds };
        }
        let LG, language;
        const siteLanguage = !options.suitabilityOnly && siteDistricts(options.siteRegions?.language);
        if (siteLanguage) {
            language = siteLanguage.labels;
            const families = new Map(civSeeds.filter(s => s.row).map(s => [s.row.id, civ[s.cell]]));
            for (const seed of siteLanguage.seeds) {
                langSeeds.push(seed);
                langFamily.push(families.get(seed.row.culture) || civ[seed.cell]);
            }
            if (!theme && !options.citiesOnly && !options.transportKinds) {
                LG = territory(langSeeds.map((s, k) => ({ ...s, domain: k + 1 })), { valid: domain, friction: civFriction, trans: languageTransitions(), owner: language });
            }
        }
        else if (theme !== 'religion' && !options.transportKinds && !options.suitabilityOnly) {
            progress('人文 · 语言', 0.885);
            const langTarget = Math.max(civSeeds.filter(s => s.primary).length, cfg.languages);
            {
                const cnt = new Float64Array(nCiv + 1);
                for (let i = 0; i < N; i++)
                    if (civ[i] && buildable[i])
                        cnt[civ[i]]++;
                const totalC = cnt.reduce((a, b) => a + b, 0) || 1;
                const quotas = [];
                let sum = 0;
                for (let c = 1; c <= nCiv; c++) {
                    const qv = Math.max(1, Math.floor(langTarget * cnt[c] / totalC));
                    quotas[c] = civSeeds[c - 1].primary ? qv : 1;
                    sum += quotas[c];
                }
                const big = [];
                for (let c = 1; c <= nCiv; c++)
                    if (civSeeds[c - 1].primary && cnt[c] > 50)
                        big.push(c);
                big.sort((a, b) => cnt[b] - cnt[a]);
                for (let guard = 0; sum < langTarget && big.length && guard < 1000; guard++) {
                    const c = big[guard % big.length];
                    quotas[c]++;
                    sum++;
                }
                for (let c = 1; c <= nCiv; c++) {
                    if (options.languageScope && !options.languageScope.has(civSeeds[c - 1].row?.id))
                        continue;
                    if (options.languageCount != null)
                        quotas[c] = options.languageCount;
                    const cand = civOrder.filter(i => civ[i] === c);
                    if (!cand.length)
                        cand.push(civSeeds[c - 1].cell);
                    const occ = [civSeeds[c - 1].cell];
                    const chosen = [civSeeds[c - 1].cell].concat(spacedSelect(cand, quotas[c] - 1, Math.max(2, Math.sqrt(cnt[c] / Math.max(1, quotas[c])) * 0.6), occ.slice()));
                    for (const s of chosen) {
                        langSeeds.push({ cell: s, strength: Number.isFinite(civScore[s]) ? 0.9 + 0.2 * civScore[s] : 1, domain: c });
                        langFamily.push(c);
                    }
                }
            }
            const scoped = !!options.languageScope;
            const valid = scoped ? Uint8Array.from(domain, (v, i) => Number(v && options.draftCultures.layer[i] >= 0)) : domain;
            LG = territory(langSeeds, { valid, friction: civFriction, trans: languageTransitions(), owner: scoped ? civ : null });
            if (!scoped)
                fillIslands(LG);
            language = LG.labels;
        }
        const langLib = langSeeds.map((s, k) => civLib[langFamily[k] - 1] || LIBS[0]); // 同一文明下的各语言共用该文明的文化库：命名风格在文明内部一致
        if (theme === 'language') {
            const base = { W, H, land, language: asLayer(language), languages: languageRows(), culture: asLayer(civ), cultures: cultureRows() };
            const result = base;
            if (!options.languageScope)
                return result;
            const byId = new Map(result.cultures.map((c, k) => [c.creation, k])), members = Array.from({ length: civSeeds.length }, () => []);
            for (let k = 0; k < langSeeds.length; k++)
                members[langFamily[k] - 1].push(k);
            result.cultureF = new Int16Array(P.elev.length).fill(-1);
            result.languageF = new Int16Array(P.elev.length).fill(-1);
            for (let f = 0; f < P.elev.length; f++) {
                if (P.elev[f] <= 0 || Hy.lake[f])
                    continue;
                const id = options.fineCultures[f], family = byId.get(id);
                if (family == null)
                    continue;
                result.cultureF[f] = family;
                if (!options.languageScope.has(id))
                    continue;
                const i = (Math.floor(f / FW) >> 1) * W + ((f % FW) >> 1), branch = language[i] - 1;
                if (options.draftCultures.layer[i] === id && branch >= 0 && langFamily[branch] === family + 1)
                    result.languageF[f] = branch;
                else {
                    let best = Infinity;
                    for (const k of members[family]) {
                        const dist = gdist(i, langSeeds[k].cell);
                        if (dist < best) {
                            best = dist;
                            result.languageF[f] = k;
                        }
                    }
                }
            }
            return result;
        }
