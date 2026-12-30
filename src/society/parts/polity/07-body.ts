        // ---------- 文化与宗教的动态：自然传播、被统治者同化、游牧部族随军迁徙；宗教传教扩散、国教推行改宗 ----------
        const rndC = mulberry32Pol((h.seed | 0) + 8888);
        const rndP = mulberry32Pol((h.seed | 0) + 70709); // 人口账本里灾情轻重的随机流   // 独立的随机流：不扰动政权推演
        const cult = new Int32Array(nR + 1).fill(-1), rel = new Int32Array(nR + 1).fill(-1), cLog: any[] = [], rLog: any[] = [];
        const species = h.speciesLibraries;
        const ancientSpecies = D.ancient.map((c: any) => G.HumanRules.cultureSpecies(species, c));
        const speciesOf = (c: number) => c >= 0 ? h.civSpecies[c] : c <= -2 ? ancientSpecies[-2 - c] : -1;
        const human = G.HumanPopulation.create(nR, speciesOf);
        if (!Array.isArray(species) || !species.length)
            throw new Error('人文人口缺少选中的种族库');
        const {habitat,founder,population:initial} = opt.origin;
        // 先民已有种族和家园，文化与宗教在此后的传播和认同变化中形成。
        const CAPK = [0.03, 0.08, 0.14, 0.22, 0.31, 0.42, 0.6, 0.76, 1];
        const capK = new Float64Array(nR + 1).fill(CAPK[0]), govK = new Float64Array(nR + 1).fill(1);
        const carryOf = (r: number, works: number = worksSim ? worksSim.carryK[r] : 1) => {
            const terrain = RPol.weight[r] * h.popTotal;
            if (geoClimatePol)
                return Math.max(1, terrain * geoClimatePol.balance(r, capK[r], works) * govK[r] * RPol.nature.carry[r]);
            return Math.max(1, terrain * capK[r] * govK[r] * RPol.nature.carry[r] * works);
        };
        for (let r = 1; r <= nR; r++)
            if (initial[r]) human.add(r, founder[r], -1, -1, initial[r]);
        const sync = (r: number, y: number) => {
            const c = human.dominant(r, 'culture'), f = human.dominant(r, 'religion');
            if (cult[r] !== c) {
                cult[r] = c;
                cLog.push(r, y, c);
            }
            if (rel[r] !== f) {
                rel[r] = f;
                rLog.push(r, y, f);
            }
        };
        const setCult = (r: any, c: any, y: any, fraction = 0.15) => { human.convert(r, 'culture', c, fraction); sync(r, y); };
        const setRel = (r: any, f: any, y: any, fraction = 0.15, source?: any) => { human.convert(r, 'religion', f, fraction, source); sync(r, y); };
        const moveCult = (from: any, to: any, culture: any, y: any, edge: any) => {
            if (edge.sea)
                return 0;
            let n = 0;
            for (const g of human.groups(from))
                if (g.culture === culture && peoples.allows(to,g.species,g.culture) && G.HumanAnchors.migration(species[g.species], RPol, from, to, edge, effectiveCulture(from, culture)).viable)
                    n += human.move(from, to, g.species, g.culture, g.religion, Math.floor(g.population * 0.04));
            if (n) {
                migrated += n;
                sync(from, y);
                sync(to, y);
            }
            return n;
        };
        const humanSnapshots: any[] = [], humanExchange: any[] = [], humanMigration: any[] = [], exchanged = new Set();
        const localTraits = new Map(), localEffective = new Map(), migrationRoutes = new Map();
        const cultureDefPol = (c: any) => c >= 0 ? h.civLib[c] : c <= -2 && D.ancient[-2 - c] ? D.ancient[-2 - c].libObj : null;
        const rndFortName = mulberry32Pol((h.seed | 0) + 81371);
        const fortManager = G.HumanFortifications.create({ R: RPol, h, roads: CPol.roads, cities: CPol.cities, constructionAt: (r: any) => regionEffects(r).constructionCost, nameOf(r: any) {
                const lib = cultureDefPol(cult[r]) || cultureDefPol(PPol[owner[r]]?.civ);
                return G.NameGen.fort(lib, D.usedNames, rndFortName);
            } });
        const localRegion = new Uint8Array(nR + 1); // 有地方吸收词条的区块；其余区块的有效文化就是文化库本身（免去逐次拼键查表）
        function effectiveCulture(r: any, c: any) {
            if (!localRegion[r])
                return cultureDefPol(c);
            const key = c*(nR+1)+r, base = cultureDefPol(c), extra = localTraits.get(key);
            if (!base || !extra)
                return base;
            if (localEffective.has(key))
                return localEffective.get(key);
            const traits = (base.traits || []).slice();
            for (const [id, strength] of extra) {
                const i = traits.findIndex((t: any) => t.id === id);
                if (i < 0)
                    traits.push({ id, strength });
                else if (traits[i].strength < strength)
                    traits[i] = { id, strength };
            }
            const result = Object.assign({}, base, { traits });
            localEffective.set(key, result);
            return result;
        }
        let initialPopulation = 0, births = 0, deaths = 0, migrated = 0, lastFood: any = null, snapshotBytes = 0, peakGroups = 0, lastHumanTick = 0;
