/* Decision primitives. Units: days, labour hours, person-food-years, people.
 * These are explicit simulation assumptions, not calibrated economic laws.
 * State mutations belong to population/history, not to these evaluators. */
interface HumanAnchorsHost {
    Noise: { mulberry32(seed: number): () => number };
    HumanRules: {
        effects(d: unknown): {
            coldTolerance: number;
            heatTolerance: number;
            mountainTravel: number;
            travelSpeed: number;
            riverTravel: number;
            migrationCost: number;
            wetMigration: number;
            foodNeed: number;
            dryFoodNeed: number;
            culturalExchange: number;
            pilgrimage: number;
        };
        multiplier(v: number): number;
        cultureAccess(cfg: { speciesLibraries?: readonly PlanetSpecies[]; reservedCultures?: readonly string[] | undefined }): (id: string, speciesId: string) => boolean;
        spaces(s: { id?: string; mountainMobility?: number; spaces?: readonly string[] }): string[];
        strength(s: unknown, id: string): number;
    };
    ReligionLibrary: { selected(cfg: object): { id: string }[] };
    HumanAnchors?: object;
}
(function (G: HumanAnchorsHost) {
    'use strict';
    const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
    const smoothOrigin = (a: number, b: number, x: number) => {
        const t = clamp((x - a) / (b - a), 0, 1);
        return t * t * (3 - 2 * t);
    };
    const ORIGIN_CATS: readonly OriginCategory[] = ['agrarian', 'pastoral', 'maritime', 'highland', 'tribal', 'new-world'];
    const isOriginCat = (v: string | undefined): v is OriginCategory =>
        v !== undefined && (ORIGIN_CATS as readonly string[]).includes(v);
    const effects = (d: unknown) => G.HumanRules.effects(d), mult = G.HumanRules.multiplier;
    // 统一评估发源地格点的地理生计适宜度：内置文明、自定义文化库与自定义物种倾向共用同一套硬门槛与权重。
    function evaluateOriginGeography(input: OriginGeoInput): OriginGeoContext {
        const isForest = input.biome === 2 || input.biome === 4 || input.biome === 5 || input.biome === 10 || input.biome === 11 || input.biome === 13;
        const isSemiAridSteppe = input.kop === 5 || input.kop === 6;
        const isGrassBiome = input.biome === 3 || input.biome === 9;
        const isDesert = (input.biome === 7 || input.biome === 8) && !isSemiAridSteppe;
        const isMountBiome = input.biome === 12 || input.biome === 13 || input.biome === 14;
        const wetFarmDominant =
            !isSemiAridSteppe &&
            ((input.pot >= 0.68 && input.pasture < 0.50) ||
                (input.riverOrder >= 3 && input.pot >= 0.55) ||
                (input.oceanCoast && input.portScore >= 0.45 && input.pot >= 0.62));
        const pastoralEligible =
            !input.newWorld &&
            !isForest &&
            input.woodland < 0.38 &&
            !isDesert &&
            input.eN <= 0.36 &&
            input.slopeN < 0.065 &&
            !wetFarmDominant &&
            (Boolean(input.steppeSeed) ||
                ((isGrassBiome || isSemiAridSteppe || input.pasture >= 0.45) &&
                    input.pasture >= 0.38 &&
                    input.localPasture >= 0.35 &&
                    (input.steppeNeighbors >= 2 || input.pasture >= 0.54)));
        const pastoralRaw = clamp(
            0.45 * input.pasture +
                0.35 * input.localPasture +
                (isSemiAridSteppe ? 0.16 : 0) +
                0.08 * (1 - smoothOrigin(0.02, 0.07, input.slopeN)) +
                0.08 * Math.min(1, input.steppeNeighbors / 6),
            0,
            1
        );
        const maritimeEligible =
            input.oceanCoast &&
            !(input.seaIce && (input.portOpenMonths ?? 0) <= 2) &&
            input.eN <= 0.30;
        const maritimeRaw = clamp(
            0.38 * input.portScore +
                0.24 * input.fisheryScore +
                0.26 * input.coastalExposure +
                0.12 * (1 - smoothOrigin(0.04, 0.14, input.slopeN)),
            0,
            1
        );
        const highlandEligible =
            input.elevM >= 1200 ||
            (input.elevM >= 650 && (input.slopeN >= 0.032 || input.localReliefM >= 420 || isMountBiome)) ||
            (input.slopeN >= 0.055 && input.elevM >= 450);
        const elevFactor = smoothOrigin(650, 2350, input.elevM);
        const reliefFactor = Math.max(smoothOrigin(0.025, 0.085, input.slopeN), smoothOrigin(320, 1150, input.localReliefM));
        const geoMountBonus = (input.mountainRock ? 0.10 : 0) + 0.14 * input.mineScore + (isMountBiome ? 0.08 : 0);
        const highMountBonus = input.elevM >= 1500 ? 0.14 : 0;
        const highlandRaw = clamp(0.42 * elevFactor + 0.42 * reliefFactor + geoMountBonus + highMountBonus, 0, 1);
        const effectiveWater = clamp(
            Math.max(input.rainfed, input.waterSupply * 0.95 + (input.riverOrder >= 2 ? 0.15 : 0)),
            0,
            1
        );
        const alluvialValley = input.riverOrder >= 2 && input.waterSupply >= 0.35;
        const agrarianEligible =
            (input.soilQuality >= 0.36 || alluvialValley) &&
            effectiveWater >= 0.28 &&
            input.pot >= 0.22 &&
            input.slopeN < 0.085 &&
            input.eN < 0.50;
        const flatness = 1 - smoothOrigin(0.03, 0.11, input.slopeN);
        const agrarianRaw = clamp(
            0.42 * input.pot +
                0.24 * input.soilQuality +
                0.22 * effectiveWater +
                0.12 * flatness +
                (input.alluvialOrLoess ? 0.08 : 0) +
                (input.floodplain ? 0.06 : 0),
            0,
            1
        );
        const forestStrength = Math.max(
            input.woodland,
            input.canopy,
            input.biome === 2 || input.biome === 5 || input.biome === 10 || input.biome === 11 || input.biome === 13 ? 0.62 : 0
        );
        const poorFarm = 1 - smoothOrigin(0.20, 0.48, input.pot);
        const tribalRaw = clamp(0.62 * forestStrength + 0.38 * poorFarm, 0, 1);
        const fit: Record<OriginCategory, number> = {
            'new-world': input.newWorld ? 1 : 0,
            pastoral: pastoralEligible ? clamp(0.32 + 0.68 * pastoralRaw, 0.32, 1) : 0,
            maritime: maritimeEligible ? clamp(0.28 + 0.72 * maritimeRaw, 0.28, 1) : 0,
            highland: highlandEligible ? clamp(0.30 + 0.70 * highlandRaw, 0.30, 1) : 0,
            agrarian: agrarianEligible ? clamp(0.25 + 0.75 * agrarianRaw, 0.25, 1) : 0,
            tribal: input.newWorld ? 0 : clamp(0.14 + 0.86 * tribalRaw, 0.14, 1)
        };
        const softFit: Record<OriginCategory, number> = {
            'new-world': input.newWorld ? 1 : 0,
            pastoral: input.newWorld
                ? 0.01
                : clamp(pastoralRaw * (isForest ? 0.15 : 1) * (1 - 0.6 * smoothOrigin(0.05, 0.14, input.slopeN)), 0.01, 1),
            maritime: input.oceanCoast ? clamp(0.2 + 0.8 * maritimeRaw, 0.05, 1) : 0.02,
            highland: clamp(highlandRaw * 0.8 + (input.elevM >= 500 ? 0.08 : 0.01), 0.01, 1),
            agrarian: clamp(agrarianRaw, 0.02, 1),
            tribal: clamp(0.14 + 0.86 * tribalRaw, 0.05, 1)
        };
        let natural: OriginCategory = 'tribal';
        if (input.newWorld) natural = 'new-world';
        else if (input.steppeSeed && fit.pastoral > 0) natural = 'pastoral';
        else {
            const scores: readonly [OriginCategory, number][] = [
                ['pastoral', fit.pastoral * (input.pot < 0.55 ? 1.24 : 0.96)],
                ['highland', fit.highland * (input.elevM >= 1500 || input.slopeN >= 0.055 ? 1.22 : 0.95)],
                [
                    'maritime',
                    fit.maritime *
                        (input.coastalExposure >= 0.38 || (input.portScore >= 0.55 && input.riverOrder < 3) || input.pot < 0.52
                            ? 1.15
                            : 0.90)
                ],
                ['agrarian', fit.agrarian * (input.riverOrder >= 2 || input.pot >= 0.65 ? 1.06 : 0.94)],
                ['tribal', fit.tribal * (forestStrength >= 0.55 || input.pot < 0.28 ? 1.05 : 0.65)]
            ];
            let best = -1;
            for (const [cat, score] of scores) {
                if (fit[cat] > 0 && score > best) {
                    best = score;
                    natural = cat;
                }
            }
        }
        return { fit, softFit, natural, newWorld: input.newWorld, ...(input.steppeSeed && { steppeSeed: true }) };
    }
    // 一次抽取对应一处文化发源地。以地格为随机流的键，后续改宗和迁徙不重抽。
    function socialOrigins(species: PlanetSpecies[], libraries: CultureLibraryInput[], seed: number, cfg: {speciesLibraries?: PlanetSpecies[]; reservedCultures?: string[]}) {
        // 本层缺席、世界未启用的种族仍然保留其专属文化。
        const canUse = G.HumanRules.cultureAccess({ speciesLibraries: cfg.speciesLibraries ?? species, reservedCultures: cfg.reservedCultures });
        const libById = new Map(libraries.map(l => [l.id, l]));
        const categoryOfRule = (rule: PlanetSpeciesCulture): OriginCategory | '*' => {
            if (rule.mode === 'nomad') return 'pastoral';
            if (rule.id === '*') return '*';
            const raw = libById.get(rule.id)?.cat;
            const cat: OriginCategory = isOriginCat(raw) ? raw : 'agrarian';
            if (rule.mode === 'settled' && cat === 'pastoral') return 'agrarian';
            return cat;
        };
        const pools = species.map(race => {
            const allowed = libraries.filter(l => canUse(l.id, race.id));
            const choices = (race.cultures || []).filter(rule => rule.weight > 0 && (rule.id === '*' || allowed.some(l => l.id === rule.id)));
            if (!allowed.length || (race.cultures?.length && !choices.length))
                throw Error('「' + race.label + '」缺少可用文化，请在文化库启用对应模板或调整专属绑定。');
            return {allowed, choices};
        });
        function draw<T extends {weight: number}>(items: T[], roll: number) {
            let value = items.reduce((total, entry) => total + entry.weight, 0) * roll;
            for (const entry of items) {
                value -= entry.weight;
                if (value < 0) return entry;
            }
            return items.length ? items[items.length - 1] : undefined;
        }
        const stream = (index: number, cell: number): (() => number) =>
            G.Noise.mulberry32(seed ^ Math.imul(cell + 1, 0x5f356495) ^ Math.imul(index + 1, 0x79b1));
        let faithIds: Set<string> | undefined;
        function sample(index: number, cell: number, authoredId?: string, geoContext?: OriginGeoContext) {
            const {allowed, choices} = pools[index];
            if (authoredId && !allowed.some(l => l.id === authoredId))
                throw Error('「' + species[index].label + '」不能使用该专属文化。');
            if (!choices.length) return undefined;
            const rnd = stream(index, cell);
            let rule: PlanetSpeciesCulture | undefined;
            if (authoredId || !geoContext) {
                rule = draw(authoredId ? choices.filter(c => c.id === '*' || c.id === authoredId) : choices, rnd());
            } else {
                let pool = choices;
                if (geoContext.newWorld) {
                    const nw = choices.filter(c => c.id === '*' || categoryOfRule(c) === 'new-world');
                    if (nw.length) pool = nw;
                } else if (geoContext.steppeSeed) {
                    const st = choices.filter(c => c.id === '*' || categoryOfRule(c) === 'pastoral');
                    if (st.length) pool = st;
                }
                const eligible = pool
                    .map(c => {
                        const cat = categoryOfRule(c);
                        const affinity = cat === '*' ? 1 : cat === geoContext.natural ? 2.6 : 0.7;
                        return { rule: c, weight: c.weight * (cat === '*' ? 1 : geoContext.fit[cat]) * affinity };
                    })
                    .filter(item => item.weight > 0);
                if (eligible.length) {
                    rule = draw(eligible, rnd())?.rule;
                } else {
                    const soft = pool.map(c => {
                        const cat = categoryOfRule(c);
                        return { rule: c, weight: c.weight * (0.04 + (cat === '*' ? 0.5 : geoContext.softFit[cat])) };
                    });
                    rule = draw(soft, rnd())?.rule;
                }
            }
            if (!rule) throw Error('请在「' + species[index].label + '」的物种库条目里启用所选文化。');
            const settlementRoll = rnd() * 100, foundingRoll = rnd() * 100;
            const settles = rule.mode !== 'solitary' && settlementRoll < rule.settlement;
            const canFound = (rule.mode === 'nomad' || (rule.mode === 'settled' && settles)) && foundingRoll < rule.founding;
            let faith: string | undefined;
            if (rule.faiths.length) {
                const active = faithIds ||= new Set<string>(G.ReligionLibrary.selected(cfg).map((l: {id: string}) => l.id));
                faith = draw(rule.faiths.filter(f => f.id === 'none' || active.has(f.id)), rnd())?.id;
                if (!faith) throw Error('「' + rule.label + '」没有启用的初始宗教，请检查物种库与宗教库的选择。');
            }
            return {id: rule.id, label: rule.label, mode: rule.mode, settles, canFound, faith};
        }
        // 未传地理上下文时保持原有纯随机语义；传入地理上下文时优先保留满足发源地地理门槛的全部可用库。
        function available(index: number, cell?: number, geoContext?: OriginGeoContext): CultureLibraryInput[] {
            const { allowed, choices } = pools[index];
            if (geoContext) {
                if (geoContext.newWorld) {
                    const nw = allowed.filter(l => l.cat === 'new-world');
                    if (nw.length) return nw;
                }
                const oldPool = geoContext.newWorld ? allowed : allowed.filter(l => l.cat !== 'new-world');
                const base = oldPool.length ? oldPool : allowed;
                const fitPool = base.filter(l => geoContext.fit[isOriginCat(l.cat) ? l.cat : 'agrarian'] > 0);
                if (fitPool.length) return fitPool;
                let maxSoft = 0;
                for (const l of base) {
                    const score = geoContext.softFit[isOriginCat(l.cat) ? l.cat : 'agrarian'];
                    if (score > maxSoft) maxSoft = score;
                }
                return base.filter(l => geoContext.softFit[isOriginCat(l.cat) ? l.cat : 'agrarian'] >= maxSoft * 0.8);
            }
            // 没有物种库的纯地理推演仍按生计选模板。只有物种库里明确留空的条目做全库抽取。
            if (!cfg.speciesLibraries || choices.length || cell === undefined) return allowed;
            const roll = stream(index, cell);
            return [allowed[Math.floor(roll() * allowed.length)]];
        }
        function categoriesFor(index: number): Set<OriginCategory> {
            const { allowed, choices } = pools[index];
            const out = new Set<OriginCategory>();
            if (choices.length) {
                for (const rule of choices) {
                    const cat = categoryOfRule(rule);
                    if (cat === '*') {
                        for (const lib of allowed) out.add(isOriginCat(lib.cat) ? lib.cat : 'agrarian');
                    } else {
                        out.add(cat);
                    }
                }
            } else {
                for (const lib of allowed) out.add(isOriginCat(lib.cat) ? lib.cat : 'agrarian');
            }
            return out;
        }
        return { sample, available, categoriesFor };
    }
    function temperatureFit(species: { temperature: ArrayLike<number> }, t: number) {
        const e = effects(species), lo = species.temperature[0] - e.coldTolerance, hi = species.temperature[1] + e.heatTolerance;
        const outside = Math.max(lo - t, 0, t - hi);
        return Math.exp(-outside * outside / 100);
    }
    function habitat(species: { temperature: ArrayLike<number> }, R: { T: ArrayLike<number> }, r: number) { return temperatureFit(species, R.T[r]); }
    // 生境沿岸可达即可，礁盘、藻林和热液带无需有可泊船的港池。
    function coastalHabitat(geo: GeoWorldData, cell: number) {
        const { W } = geo.identity, H = geo.identity.H || Math.floor(geo.surface.marineClass.length / Math.max(1, W));
        const x = 2 * (cell % (W / 2)), y = 2 * Math.floor(cell / (W / 2));
        for (let dy = -1; dy <= 2; dy++) {
            const ny = y + dy;
            if (ny < 0 || ny >= H) continue;
            for (let dx = -1; dx <= 2; dx++) {
                const j = ny * W + (x + dx + W) % W;
                const habitat = geo.surface.marineClass[j] & 15;
                if (habitat === 3 || habitat === 4 || habitat === 6) return true;
            }
        }
        return false;
    }
    // 同一套生境偏好用于初始聚居竞争和区块间迁徙。通用人类的三个可居空间不代表特化。
    function geoAffinity(species: { id: string; mountainMobility: number }) {
        const spaces: string[] = G.HumanRules.spaces(species);
        const mountain = species.mountainMobility >= 1.2 || G.HumanRules.strength(species, 'mountain_adapted') > 0;
        const cave = spaces.includes('cave') && (species.id !== 'human' || spaces.length < 3);
        const sea = spaces.includes('seabed') && (species.id !== 'human' || spaces.length < 3);
        if (!(mountain || cave || sea)) return null;
        return (rock: number, ore: number, reef: boolean) => {
            const upland = mountain || cave ? (rock === 3 ? .48 + .52 * ore : rock === 6 ? .88 : .25 * ore) : 0;
            return Math.max(upland, sea && reef ? 1 : 0);
        };
    }
    function travelDays(edge: { corridor?: string; rough?: number; sea?: boolean; km: number; river?: number }, species: { mountainMobility: number } | null, culture: unknown) {
        const s = effects(species), c = effects(culture), mobility = (species ? species.mountainMobility : 1) * mult(s.mountainTravel + c.mountainTravel);
        const rough = Math.max(0, edge.rough || 0) / mobility;
        // 已成形的洞道按每日八小时步程，海底航道使用水路日程。
        const speed = edge.sea || edge.corridor==='seabed' ? 80 : (edge.corridor==='cave'?40:24) * mult(s.travelSpeed + c.travelSpeed);
        return Math.max(0, edge.km) / speed * (1 + .22 * rough) / mult(Math.min(1, edge.river || 0) * (s.riverTravel + c.riverTravel));
    }
    function migration(
        species: { temperature: ArrayLike<number>; mountainMobility: number; foodNeed: number },
        R: { T: ArrayLike<number>; Pr?: ArrayLike<number> },
        _from: unknown,
        to: number,
        edge: { rough?: number; sea?: boolean; km: number; river?: number },
        culture: unknown,
        rights: { risk?: number; tollDays?: number; allowed?: boolean } | null
    ) {
        const fit = habitat(species, R, to), days = travelDays(edge, species, culture);
        const risk = clamp((rights && rights.risk) || 0, 0, 1), toll = Math.max(0, (rights && rights.tollDays) || 0);
        const viable = !(rights && rights.allowed === false) && fit > .02 && risk < 1 && Number.isFinite(days);
        const s = effects(species), c = effects(culture), wet = R.Pr && R.Pr[to] >= 1400;
        const costFactor = mult(s.migrationCost + c.migrationCost + (wet ? s.wetMigration + c.wetMigration : 0));
        const food = species.foodNeed * mult(s.foodNeed + c.foodNeed + ((R.Pr && R.Pr[to] < 400) ? s.dryFoodNeed + c.dryFoodNeed : 0));
        return { viable, cost: viable ? (days * food + toll) * costFactor / (1 - risk) : Infinity, days, risk, reason: !viable ? '环境或通行权阻止迁入' : toll ? '通行税增加迁徙负担' : '交通、天赋与食物共同约束迁徙' };
    }
    function contact(_R: unknown, _from: number, _to: number, edge: { rough?: number; sea?: boolean; km: number; river?: number }, culture: unknown, religion: unknown, pilgrimageAllowed: boolean = false) {
        const days = travelDays(edge, null, culture);
        const c = effects(culture), r = effects(religion);
        return clamp(Math.exp(-days / 35) * mult(c.culturalExchange + r.culturalExchange + (pilgrimageAllowed ? r.pilgrimage : 0)), 0, 1);
    }
    function production(x: {yieldRate:number;trainingOutput:number;laborHours:number;transportHours:number;trainingHours:number;materialHours:number}) {
        if (!(x.yieldRate > 0 && x.yieldRate <= 1) || !(x.trainingOutput > 0))
            throw Error('生产良率和训练产量无效');
        const inputs = [x.laborHours, x.transportHours, x.trainingHours, x.materialHours];
        if (inputs.some(v => !Number.isFinite(v) || v < 0))
            throw Error('生产工时必须为非负数');
        return { hoursPerUnit: (x.laborHours + x.transportHours + x.materialHours + x.trainingHours / x.trainingOutput) / x.yieldRate };
    }
    function allocate(quantity: number, options: any) {
        if (!Number.isFinite(quantity) || quantity < 0)
            throw Error('需求数量无效');
        const choices = options.filter((o: any) => o.allowed !== false && o.capacity > 0 && Number.isFinite(o.cost) && o.cost >= 0).slice().sort((a: any, b: any) => a.cost - b.cost || String(a.id).localeCompare(String(b.id)));
        let unmet = quantity, totalCost = 0;
        const flows: any[] = [];
        for (const o of choices) {
            const q = Math.min(unmet, o.capacity);
            if (q <= 0)
                break;
            flows.push({ id: o.id, quantity: q, cost: o.cost });
            totalCost += q * o.cost;
            unmet -= q;
        }
        return { flows, unmet, totalCost };
    }
    function governance(x: any) {
        const autonomy = clamp(x.autonomy || 0, 0, 1), share = clamp(x.culturalShare, 0, 1);
        const reach = Math.exp(-Math.max(0, x.travelDays) / Math.max(1, x.capacityDays)) * (1 - .25 * autonomy);
        return { reach, friction: (1 - share) * (1 - .7 * autonomy) + (1 - reach) * .3 };
    }
    function defense(x: any) {
        const labor = Math.floor(Math.max(0, x.population) * .05);
        const food = Math.floor(Math.max(0, x.availableFood) / Math.max(.01, x.maintenancePerGuard));
        const affordable = Math.max(0, Math.min(labor, food));
        const bypass = x.detourDays === Infinity ? 1 : clamp(x.detourDays / 30, 0, 1);
        // Both numerator and denominator are person-days of construction labor.
        const laborDays = x.laborDaysPerPerson === undefined ? 30 : x.laborDaysPerPerson;
        if (!Number.isFinite(laborDays) || laborDays <= 0 || !Number.isFinite(x.constructionPersonDays) || x.constructionPersonDays < 0)
            throw Error('筑防劳动量无效');
        const build = 1 / (1 + x.constructionPersonDays / Math.max(1, x.population * laborDays));
        const guards = Math.floor(affordable * clamp(x.threat, 0, 1) * bypass * build);
        return { guards, affordable, deterrence: guards / Math.max(1, x.population), bypass };
    }
    // Exact alternate path on the regional graph. Compute only queried edges, cache by static graph.
    function network(n: number, edges: any) {
        const adj: any = Array.from({ length: n + 1 }, () => []), costs = edges.map((e: any) => travelDays(e, null, null)), cache = new Map();
        edges.forEach((e: any, i: number) => { adj[e.a].push([e.b, i]); adj[e.b].push([e.a, i]); });
        function detour(excluded: number) {
            if (cache.has(excluded))
                return cache.get(excluded);
            const edge = edges[excluded];
            if (!edge)
                throw Error('绕行边不存在');
            const d = new Float64Array(n + 1).fill(Infinity), heap: any[] = [];
            const push = (r: number, c: number) => { let i = heap.length; heap.push([r, c]); while (i) {
                const p = (i - 1) >> 1;
                if (heap[p][1] <= c)
                    break;
                heap[i] = heap[p];
                i = p;
            } heap[i] = [r, c]; };
            const pop = () => { const v = heap[0], last = heap.pop(); if (heap.length) {
                let i = 0;
                while (i * 2 + 1 < heap.length) {
                    let c = i * 2 + 1;
                    if (c + 1 < heap.length && heap[c + 1][1] < heap[c][1])
                        c++;
                    if (heap[c][1] >= last[1])
                        break;
                    heap[i] = heap[c];
                    i = c;
                }
                heap[i] = last;
            } return v; };
            d[edge.a] = 0;
            push(edge.a, 0);
            while (heap.length) {
                const [r, c] = pop();
                if (c !== d[r])
                    continue;
                if (r === edge.b)
                    break;
                for (const [s, e] of adj[r]) {
                    if (e === excluded)
                        continue;
                    const nd = c + costs[e];
                    if (nd < d[s]) {
                        d[s] = nd;
                        push(s, nd);
                    }
                }
            }
            cache.set(excluded, d[edge.b]);
            return d[edge.b];
        }
        return { detour, days: costs };
    }
    G.HumanAnchors = { evaluateOriginGeography, socialOrigins, temperatureFit, habitat, geoAffinity, coastalHabitat, travelDays, migration, contact, production, allocate, governance, defense, network };
})(globalThis as typeof globalThis & HumanAnchorsHost);
