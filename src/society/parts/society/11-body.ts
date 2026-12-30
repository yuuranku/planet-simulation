        // ================= 6. 信仰 =================
        const siteReligion = siteDistricts(options.siteRegions?.religion);
        let RG: any, religionRaw: any, relSeeds: any;
        if (siteReligion) {
            religionRaw = siteReligion.labels;
            relSeeds = siteReligion.seeds;
        }
        else {
            progressSoc(options.suitabilityOnly ? '人文 · 圣地选址' : '人文 · 信仰', 0.895);
            const relTarget = Math.max(1, cfg.religions);
            // 同一初始信仰只有一个发源地，余下名额仍按地理分布。无信仰地区之后也可接受传教。
            const prescribed = new Map<string, number>();
            for (let k = 0; k < nCiv; k++) {
                const faith = originRules[k]?.faith;
                if (faith && faith !== 'none' && !prescribed.has(faith)) prescribed.set(faith, civSeeds[k].cell);
            }
            const hasInitialFaith = originRules.some((rule?: {faith?: string}) => rule?.faith);
            const relCand = byScore(buildable, Float32Array.from(civScore, (v: number, i: number) =>
                hasInitialFaith && (!civ[i] || originRules[civ[i] - 1]?.faith) ? -Infinity : v + 0.3 * access[i] + (influence[i] === 3 ? 0.2 : 0)));
            const otherOrigins = spacedSelect(relCand, relTarget - prescribed.size, Math.max(4, Math.sqrt(validCount / relTarget) * 0.55), [...prescribed.values()]);
            relSeeds = [
                ...Array.from(prescribed, ([faith, cell]) => ({ cell, strength: 1, faith })),
                ...otherOrigins.map((cell: number) => ({ cell, strength: 1 }))
            ];
            if (!options.suitabilityOnly) {
                const relValid = new Uint8Array(N), relFr = new Float32Array(N);
                for (let i = 0; i < N; i++) {
                    if (domain[i]) {
                        relValid[i] = 1;
                        relFr[i] = civFriction[i] * (1 - 0.5 * access[i]);
                    }
                    else if (sea[i] && dCoast[i] <= 4 && !seaIce[i]) {
                        relValid[i] = 1;
                        relFr[i] = 3.2;
                    }
                }
                RG = territory(relSeeds, { valid: relValid, friction: relFr, trans: languageTransitions() });
                fillIslands(RG);
                religionRaw = RG.labels;
                if (hasInitialFaith) {
                    const birthFaith = new Map(Array.from(prescribed.keys(), (id, index) => [id, index + 1]));
                    for (let i = 0; i < N; i++) {
                        const faith = originRules[civ[i] - 1]?.faith;
                        if (faith) religionRaw[i] = birthFaith.get(faith) || 0;
                    }
                }
            }
        }
        if (theme === 'religion')
            // @ts-ignore 段内 return 在拼装后回到 run 函数内，单独成段时是顶层 return
            return { W: WSoc, H: HSoc, land, religion: asLayer(religionRaw), religions: religionRows() };
        // 精细城市坐标映射到原有人文交通网格，保留城市自身位置。
        function anchorCity(c: { x: number; y: number; name?: string; existing?: boolean }, usedCells: Set<number>) {
            const x = ((Math.floor(c.x) % WSoc) + WSoc) % WSoc, y = Math.max(0, Math.min(HSoc - 1, Math.floor(c.y)));
            const fx = ((Math.floor(c.x * 2) % FW) + FW) % FW, fy = Math.max(0, Math.min(PSoc.H - 1, Math.floor(c.y * 2))), fi = fy * FW + fx;
            if ((PSoc.elev[fi] <= 0 || Hy.lake[fi]) && !c.existing)
                throw Error('城市「' + (c.name || '未命名') + '」位于水面或湖泊，请先移到陆地');
            // 港口可能贴着细海岸而落在粗网格的水侧；同格也可能有多座城市。
            // 仅为原交通网络找到邻近可用的粗网格锚点，精细寻路端点仍是玩家的原始坐标。
            const candidates: { cell: number; distance: number }[] = [];
            for (let dy = -3; dy <= 3; dy++)
                for (let dx = -3; dx <= 3; dx++) {
                    const yy = y + dy;
                    if (yy < 0 || yy >= HSoc)
                        continue;
                    const xx = (x + dx + WSoc) % WSoc, j = yy * WSoc + xx;
                    if (!land[j] || !isFinite(roadFr[j]) || usedCells.has(j))
                        continue;
                    const distance = (xx + 0.5 - c.x + (x + dx < 0 ? -WSoc : x + dx >= WSoc ? WSoc : 0)) ** 2 + (yy + 0.5 - c.y) ** 2;
                    if (distance < Infinity) candidates.push({ cell: j, distance });
                }
            // 等距时保留原扫描顺序。首个能从城址直达的锚点已最优，不再试走更远的岸段。
            candidates.sort((a, b) => a.distance - b.distance);
            for (const { cell } of candidates) {
                const xx = cell % WSoc, yy = Math.floor(cell / WSoc);
                if (!routeSurface.segment(c.x * 2, c.y * 2, xx * 2 + 1, yy * 2 + 1, 0)) continue;
                usedCells.add(cell);
                return cell;
            }
            return -1;
        }
