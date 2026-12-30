// 把每座聚落的实际腹地作为地表社会引擎的一个区块。城市下标从 0 开始，区块号从 1 开始。
(function (host: typeof globalThis) {
    'use strict';
    const G = host as typeof host & DeepHistoryScope;
    type Point = [number, number];
    type Charter = { key: string; elective: boolean; name: string; clauses: string[]; force: number; split: number };
    type CityFrame = {
        year: number;
        country: number;
        capital: boolean;
        dominant: number;
        cultures: [number, number][];
        pop: number;
        food: number;
        need: number;
        imports: number;
        exports: number;
        control: number;
        losses: number;
    };
    type City = {
        id: number;
        name: string;
        type: string;
        area: number;
        country: number;
        province: number;
        capital: boolean;
        civ: number;
        year: number;
        pop: number;
        x: number;
        y: number;
        food: number;
        losses: number;
        timeline: CityFrame[];
    };
    type NationFrame = {
        year: number;
        capital: number;
        count: number;
        pop: number;
        rule: Charter;
        stress: number;
        system: string;
    };
    type Nation = {
        id: number;
        name: string;
        capital: number;
        year: number;
        died?: number;
        parent?: number;
        conqueror?: number;
        pop: number;
        color: string;
        civ: number;
        rule?: Charter;
        timeline: NationFrame[];
    };
    type Culture = {
        name: string;
        style: string;
        language: string;
        species: string;
        year: number;
        libraryId: string;
        religion: string;
        faithId?: string;
    };
    type EventRow = {
        year: number;
        city: number;
        type: string;
        text: string;
        other?: number;
        campaign?: string;
        polity?: number;
        reign?: number;
    };
    type Road = { a: number; b: number; points: Point[]; km: number; year: number };
    type Layer = {
        W: number;
        H: number;
        f: number;
        kind: string;
        seed: number;
        year: number;
        cities: City[];
        countries: Nation[];
        roads: Road[];
        terrain: Uint8Array;
        height: ArrayLike<number>;
        species: PlanetSpecies[];
        cultures: Culture[];
        events: EventRow[];
        alliances: object[];
        provinces: { name: string; year: number; capital: number; timeline: { year: number; country: number }[] }[];
    };
    type Config = { radius: number; yearDays: number; day: number; militaryRules?: object; rolls?: { h?: number } };
    type Group = { population: number; species: number; culture: number; religion: number };
    type Campaign = {
        id: string | null;
        source: number;
        target: number;
        attacker: number;
        defender: number;
        status: string;
        reason: string;
        year: number;
        resultTime: number;
        startTime: number;
        endTime: number;
        battle: object | null;
        siege?: object;
        control: { to: number; from: number };
        forces: { attacker: { mobilized: number }; defender: { mobilized: number } };
    };
    type Output = {
        campaigns: Campaign[];
        armies: { p: number; log: [number, string, number, [number, number, string][]][] }[];
    };
    type Position = { kind: string; id: number; region: number };
    type GroupId = (r: number, s: number, c: number, f: number, delta: number) => number;
    type Court = {
        id: number;
        lin: number;
        born: number;
        died: number | null;
        civ: number;
        caps: [number, number, number][];
        peakYear: number;
        peakN: number;
        pops: number[];
        names: [number, string][];
        dyn: number[];
        rulingCulture: [number, number][];
        institutions: (Charter & { year: number })[];
        msys: [number, string][];
        parents: { kind: string; id: number }[];
        children: { kind: string; id: number }[];
        houses: [number, string, string, number][];
        rulers: [number, string, string, number, number, string, string, number, string, number, number, number][];
        color: number[];
    };
    type Term = {
        from: number;
        until: number;
        species: number;
        age: number;
        rate: number;
        i?: number;
    };
    const eraIdeas: Record<string, number> = {
        conscript: 3,
        feudal: 4,
        fubing: 4,
        mercenary: 5,
        gunpowder: 6,
        nation: 7
    };
    function at<T extends { year: number }>(list: T[], year: number) {
        for (let i = list.length - 1; i >= 0; i--) if (list[i].year <= year) return list[i];
        return undefined;
    }
    const unit = (x: number) => Math.min(1, Math.max(0, x));

    function create(d: Layer, cfg: Config, libs: object[], ancestry: number[], faiths: { id: string }[]) {
        const { cities, countries, species, cultures, roads } = d;
        const width = d.W * d.f,
            size = cities.length + 1;
        const seed = d.seed ^ Math.imul(cfg.rolls?.h ?? 0, 0x9e3779b1);
        const xy = (x: number) => (x + 0.5) * d.f;
        const cx = Float64Array.from([0, ...cities.map((c) => xy(c.x))]),
            cy = Float64Array.from([0, ...cities.map((c) => xy(c.y))]);
        const religions: { name: string; founded: number }[] = [];
        const faith = cultures.map((c) => {
            if (!c.faithId) return -1;
            const i = religions.findIndex((f) => f.name === c.religion);
            if (i >= 0) {
                religions[i].founded = Math.min(religions[i].founded, c.year);
                return i;
            }
            return religions.push({ ...faiths.find((f) => f.id === c.faithId), name: c.religion, founded: c.year }) - 1;
        });
        const edges = roads.map((r) => {
            let climb = 0,
                river = 0,
                prev: number | undefined;
            const points = r.points.map(([x, y]): Point => {
                const i = y * d.W + x;
                if (prev !== undefined) climb += Math.abs(d.height[i] - prev);
                prev = d.height[i];
                if (d.kind === 'cave' && d.terrain[i] === 4) river++;
                return [xy(x), xy(y)];
            });
            return {
                a: r.a + 1,
                b: r.b + 1,
                km: Math.max(1, r.km),
                points,
                rough: unit(climb / Math.max(1, r.km) / 10),
                river: Math.min(1, river * 0.25),
                corridor: d.kind,
                sea: false
            };
        });
        const links = Array.from({ length: size }, () => [] as number[]);
        edges.forEach((e, i) => {
            links[e.a].push(i);
            links[e.b].push(i);
        });
        const off = [0],
            nbr: number[] = [],
            eid: number[] = [];
        links.forEach((indices, r) => {
            for (const i of indices) {
                const e = edges[i];
                nbr.push(e.a === r ? e.b : e.a);
                eid.push(i);
            }
            off.push(nbr.length);
        });
        const owner = new Int32Array(size),
            muster = new Float64Array(size);
        const food = {
            foodProduction: new Float64Array(size),
            foodDemand: new Float64Array(size),
            foodAvailable: new Float64Array(size)
        };
        const groups: Group[][] = Array.from({ length: size }, () => []);
        const adjust: GroupId = (r, s, c, f, delta) => {
            const g = groups[r].find((v) => v.culture === c && v.religion === f && v.species === s);
            if (!g) return 0;
            const actual = Math.max(-g.population, delta);
            g.population += actual;
            return actual;
        };
        const factors = cultures.map((_, i) =>
            G.HumanRules.combine(species[ancestry[i]], libs[i], religions[faith[i]])
        );
        const human = {
            total: (r: number) => groups[r].reduce((n, g) => n + g.population, 0),
            view: (r: number) => groups[r],
            adjust
        };
        const engine = G.Military.create({
            R: { nR: cities.length, off, nbr, eid, edges, cx, cy },
            human,
            species,
            effectsAt: (_r: number, g: Group) => factors[g.culture],
            cultureAt: (_r: number, c: number) => libs[c],
            rules: cfg.militaryRules,
            yearDays: cfg.yearDays,
            random: G.Noise.mulberry32(seed + 99469),
            onDeaths: (n: number, g: { source: number }) => {
                cities[g.source - 1].losses += n;
            }
        });
        const systems = new Map<number, [number, string][]>();
        const system = (n: Nation, year: number, stage: number) => {
            const sys = G.Military.systemFor({
                stage,
                ideas: (id: string) => eraIdeas[id] <= stage,
                style: cultures[n.civ].style,
                pastoral: false,
                obligation: n.rule?.clauses[5]
            });
            const log = systems.get(n.id) ?? [];
            if (log.at(-1)?.[1] !== sys) log.push([year, sys]);
            systems.set(n.id, log);
            return sys;
        };
        let stage = 1;
        function begin(now: number, residents: number[][]) {
            stage = G.Geology.maxStage(now);
            owner.fill(-1);
            for (const c of cities) {
                const r = c.id + 1;
                if (c.year > now) continue;
                owner[r] = c.country - 1;
                const prior = c.timeline.at(-1);
                muster[r] = (prior?.control ?? 100) / 100;
                groups[r] = [];
                residents[c.id].forEach((n, i) => {
                    if (n > 0) groups[r].push({ population: n, culture: i, species: ancestry[i], religion: faith[i] });
                });
                food.foodProduction[r] = food.foodAvailable[r] = c.food;
                food.foodDemand[r] = human.total(r);
            }
            engine.beginTick({ year: now, owner, food });
            const orders = countries
                .filter((n) => n.year <= now && !n.died)
                .map((n) => ({
                    p: n.id - 1,
                    cap: n.capital + 1,
                    sys: system(n, now, stage),
                    stage,
                    horse: false,
                    siege: stage >= 4,
                    localMuster: muster
                }));
            engine.deploy(orders);
        }
        const byRoad = new Map(roads.map((r, i) => [r, i]));
        function fight(now: number, road: Road, a: City, b: City, allies: Map<number, boolean>) {
            const ally = (p: number, q: number) => allies.get(Math.min(p, q) * 65536 + Math.max(p, q));
            const support = (p: number) =>
                links[b.id + 1].flatMap((i) => {
                    const edge = edges[i],
                        r = edge.a === b.id + 1 ? edge.b : edge.a,
                        other = owner[r] + 1;
                    if (
                        !other ||
                        cities[r - 1].year >= now ||
                        other === a.country ||
                        other === b.country ||
                        !ally(p, other) ||
                        ally(p === a.country ? b.country : a.country, other)
                    )
                        return [];
                    return [{ p: other - 1, source: r, edge: i, stage, cohesion: 0.65 }];
                });
            const cohesion = (c: City) => unit((countries[c.country - 1].rule?.force ?? 1) * 0.68);
            const result = engine.resolve({
                year: now,
                edge: byRoad.get(road),
                attacker: a.country - 1,
                defender: b.country - 1,
                source: a.id + 1,
                target: b.id + 1,
                stage,
                defenderStage: stage,
                cohesion: cohesion(a),
                defenderCohesion: cohesion(b),
                city: { i: b.id, pop: b.pop, walls: stage >= 3 && (b.capital || b.pop >= 24000), capital: b.capital },
                objective: 'border',
                cede: true,
                allies: { attacker: support(a.country), defender: support(b.country) }
            });
            if (result.id && result.status === 'won') engine.setControl(result, a.country - 1);
            return result;
        }
        function end(now: number, residents: number[][]) {
            for (const c of cities)
                if (c.year <= now) {
                    for (const g of groups[c.id + 1]) residents[c.id][g.culture] = g.population;
                    c.food = Math.max(1, Math.floor(food.foodAvailable[c.id + 1]));
                }
            engine.endTick();
        }

        // 先结束当期的城、省、国结算，再按各自的有效期编入同一份年表。
        const snapshots: ReturnType<typeof population>[] = [];
        function population(year: number) {
            const offsets = [0],
                population: number[] = [],
                culture: number[] = [],
                religion: number[] = [],
                species: number[] = [];
            const available = new Float64Array(size),
                demand = new Float64Array(size);
            for (const c of cities) {
                offsets.push(population.length);
                const f = c.timeline.at(-1);
                if (!f) continue;
                for (const [i, n] of f.cultures) {
                    population.push(n);
                    culture.push(i);
                    religion.push(faith[i]);
                    species.push(ancestry[i]);
                }
                available[c.id + 1] = f.food + f.imports - f.exports;
                demand[c.id + 1] = f.need;
            }
            offsets.push(population.length);
            return {
                year,
                offsets: Uint32Array.from(offsets),
                population: Uint32Array.from(population),
                culture: Int32Array.from(culture),
                species: Uint16Array.from(species),
                religion: Int32Array.from(religion),
                localFood: { sampleYear: year, available, demand }
            };
        }
        function sample(now: number) {
            snapshots.push(population(now));
            for (const n of countries) if (n.year <= now && !n.died) system(n, now, stage);
        }
        function log(read: (s: CityFrame, c: City) => number) {
            const off = [0],
                year: number[] = [],
                val: number[] = [];
            for (const c of cities) {
                off.push(year.length);
                let last = -1;
                for (const s of c.timeline) {
                    const v = read(s, c);
                    if (v !== last) {
                        year.push(s.year);
                        val.push(v);
                        last = v;
                    }
                }
            }
            off.push(year.length);
            return { off: Int32Array.from(off), year: Int32Array.from(year), val: Int32Array.from(val) };
        }
        const rate = (cfg.day * cfg.yearDays) / (24 * 365.25);
        function makeCourt(n: Nation): Court {
            const q: Court = {
                id: n.id - 1,
                lin: n.id,
                born: n.year,
                died: n.died ?? null,
                civ: n.civ,
                rulingCulture: [[n.year, n.civ]],
                names: [[n.year, n.name]],
                caps: [],
                peakYear: n.year,
                peakN: 0,
                pops: [],
                institutions: [],
                msys: systems.get(n.id) ?? [],
                dyn: [],
                houses: [],
                rulers: [],
                color: [1, 3, 5].map((i) => parseInt(n.color.slice(i, i + 2), 16)),
                parents: [],
                children: []
            };
            if (n.parent) q.parents.push({ kind: 'secede', id: n.parent - 1 });
            if (n.conqueror) q.children.push({ kind: 'conquer', id: n.conqueror - 1 });
            const draw = G.Noise.mulberry32(seed ^ Math.imul(n.id, 0x65ee37));
            const scale = G.HumanRules.dynastyScale(species[ancestry[n.civ]].life, rate);
            let start = n.year;
            for (const f of n.timeline) {
                if (f.count > q.peakN) {
                    q.peakN = f.count;
                    q.peakYear = f.year;
                }
                q.pops.push(f.year, f.pop);
                const prior = q.institutions.at(-1);
                if (prior?.name !== f.rule.name) q.institutions.push({ ...f.rule, year: f.year });
                const moved = q.caps.at(-1)?.[1] !== f.capital;
                if (moved) q.caps.push([f.year, f.capital, f.capital + 1]);
                if (!prior) continue;
                const elective = f.rule.key === 'republic';
                const cycle =
                    240 * scale * (f.rule.elective ? 1.28 : f.rule.key === 'theo' ? 1.18 : f.count === 1 ? 1.85 : 1);
                const pressure = (f.year - start) / cycle;
                if (
                    (prior.key === 'republic') !== elective ||
                    (!elective &&
                        pressure > 0.42 &&
                        draw() < ((pressure - 0.42) * (0.06 + f.stress * 0.17 + Number(moved) * 0.35) * 240) / cycle)
                ) {
                    q.dyn.push(f.year, moved ? 2 : 1);
                    start = f.year;
                }
            }
            return q;
        }
        function chronicle(military: Output) {
            const polities = countries.map(makeCourt),
                regCount = new Map(),
                firstOf = new Map();
            const libAt = (q: Court) => libs[q.civ];
            const govKey = (q: Court, y: number) => at(q.institutions, y)!.key;
            const wars = new Map<number, Campaign[]>();
            for (const c of military.campaigns)
                if (c.battle)
                    for (const p of [c.attacker, c.defender]) {
                        if (!wars.has(p)) wars.set(p, []);
                        wars.get(p)!.push(c);
                    }
            const warAt = (p: number, y: number) =>
                (wars.get(p) ?? []).reduce((v, c) => {
                    if (c.startTime > y + 0.5 || c.resultTime < y - 1) return v;
                    return Math.max(v, (c.status === 'won') === (p === c.attacker) ? 1 : 2);
                }, 0);
            for (const q of polities) {
                const n = countries[q.id],
                    end = q.died ?? d.year;
                const draw = G.Noise.mulberry32((seed + 5353) ^ Math.imul(n.id, 0x92f9));
                G.HistoryPolity.buildDynastyHouses(q, polities, libAt, draw, G.CultureExt);
                const terms = new Map<number, Term>(),
                    s = ancestry[n.civ],
                    life = species[s].life;
                for (let i = 0; i < q.houses.length; i++) {
                    const first = q.houses[i][0],
                        stop = q.houses[i + 1]?.[0] ?? end;
                    const elected = govKey(q, first) === 'republic';
                    for (let from = first; from < stop;) {
                        const age = life.maturity + Math.floor((life.oldAge - life.maturity) * (0.08 + 0.5 * draw()));
                        const span = G.HistoryPeoples.reignSpan(life, age, rate, false, draw);
                        const until = Math.min(stop, from + span, elected ? from + 4 + Math.floor(draw() * 8) : stop);
                        terms.set(from, { from, until, species: s, age, rate });
                        from = until;
                    }
                }
                G.HistoryPolity.buildDynastyRulers(q, {
                    CE: G.CultureExt,
                    libAt,
                    govKey,
                    formAt: (_: Court, y: number) => (at(n.timeline, y)!.count >= 12 ? 'empire' : 'king'),
                    polities,
                    regCount,
                    firstOf,
                    religions,
                    terms,
                    warAt,
                    rnd: draw,
                    end
                });
                q.rulers.forEach((r, i) => {
                    const prev = q.rulers[i - 1],
                        stop = q.rulers[i + 1]?.[0] ?? end;
                    const ageEnd = r[7] + (stop - r[0]) * (r[11] ?? 1);
                    if (r[10] !== undefined) {
                        r[9] = Math.min(r[9], Math.max(0, Math.floor((life.maximum - ageEnd) / rate)));
                        if (r[8] === 'old' || r[8] === 'ill') r[8] = ageEnd >= life.oldAge ? 'old' : 'ill';
                        if (
                            prev &&
                            ['son', 'son2', 'grandson', 'regency'].includes(r[6]) &&
                            prev[7] + (r[0] - prev[0]) * (prev[11] ?? 1) - r[7] <
                                life.maturity * (r[6] === 'grandson' ? 2 : 1)
                        )
                            r[6] = 'cousin';
                    }
                    const house = q.houses[r[3]],
                        changed = prev && prev[3] !== r[3] && house[2];
                    const year = r[0],
                        city = at(n.timeline, year)!.capital;
                    d.events.push({
                        year,
                        city,
                        polity: q.id,
                        reign: i,
                        type: changed ? 'dynasty' : 'reign',
                        text:
                            n.name +
                            ' · ' +
                            (changed ? house[2] + '执政，' : '') +
                            r[2] +
                            r[1] +
                            (govKey(q, year) === 'republic' ? '当选。' : '即位。')
                    });
                });
            }
            return polities;
        }
        function finish() {
            const military = engine.output(),
                polities = chronicle(military);
            const byId = new Map(military.campaigns.map((c) => [c.id, c]));
            d.events.sort((a, b) => a.year - b.year);
            const events = d.events.map((e) => {
                const battle = e.campaign ? byId.get(e.campaign) : undefined;
                const p = battle?.attacker ?? e.polity ?? at(cities[e.city].timeline, e.year)!.country - 1;
                const kind = battle
                    ? 'campaign'
                    : e.type === 'shortage'
                      ? 'disaster'
                      : e.type === 'reign'
                        ? 'house'
                        : e.type;
                const gain = battle && battle.control.to !== battle.control.from ? 1 : 0;
                return {
                    time: e.year,
                    kind,
                    r: e.city + 1,
                    p,
                    q: battle?.defender ?? -1,
                    w: battle ? (battle.status === 'won' ? battle.attacker : battle.defender) : -1,
                    gain,
                    wn: gain,
                    text: e.text,
                    city: e.city,
                    reign: e.reign,
                    campaign: e.campaign
                };
            });
            const own = log((s) => s.country - 1);
            return {
                W: d.W,
                H: d.H,
                FW: width,
                FH: d.H * d.f,
                Rkm: cfg.radius,
                E: d.year,
                eraStep: 10,
                eraAt: Uint8Array.from({ length: Math.floor(d.year / 10) + 1 }, (_, i) => G.Geology.maxStage(i * 10)),
                eraNames: ['游群采集', '农业村落', '酋邦', '城邦', '王国', '古典帝国', '封建', '集权', '早期工业时代'],
                calendar: { yearDays: cfg.yearDays, dayHours: cfg.day },
                cx,
                cy,
                nR: cities.length,
                area: Float64Array.from([0, ...cities.map((c) => c.area)]),
                weight: Uint8Array.from([0, ...cities.map(() => 1)]),
                alliances: d.alliances,
                military,
                polities,
                events,
                own: { off: own.off, year: own.year, owner: own.val },
                cultLog: log((s) => s.dominant),
                relLog: log((s) => faith[s.dominant]),
                provLog: log((_, c) => c.province - 1),
                human: { species, snapshots },
                religions,
                civs: cultures.map((c) => ({ ...c, start: c.year, libId: c.libraryId })),
                ancient: [],
                forts: [],
                ideas: [],
                works: [],
                wonders: [],
                cities: cities.map((c) => ({
                    idx: c.id,
                    r: c.id + 1,
                    name: c.name,
                    names: [[c.year, c.name]],
                    x: cx[c.id + 1],
                    y: cy[c.id + 1],
                    founded: c.year,
                    type: c.type,
                    peakYear:
                        c.timeline.reduce((best, s) => (s.pop > best.pop ? s : best), c.timeline[0])?.year ?? c.year,
                    tier: c.pop > 10000 ? 'city' : 'town'
                })),
                provinces: d.provinces.map((p, id) => ({
                    id,
                    name: p.name,
                    created: p.year,
                    names: [[p.year, p.name]],
                    seat: p.capital,
                    seats: [[p.year, p.capital + 1]],
                    hist: p.timeline.flatMap((f, i) =>
                        i && p.timeline[i - 1].country === f.country
                            ? []
                            : [f.year, f.country - 1, i ? 'conquer' : 'establish']
                    )
                })),
                roads: roads.map((r, i) => ({
                    sa: r.a,
                    sb: r.b,
                    year: r.year,
                    km: r.km,
                    lines: [edges[i].points.flat()],
                    cls: 'regional'
                }))
            };
        }
        return { begin, fight, end, sample, finish, withdraw: engine.withdraw };
    }

    // 人物只能沿当时已开通的洞道或海床道路出行。地表的越野寻路会穿过岩墙或陆地。
    function router(d: Layer) {
        const links = d.cities.map(() => [] as number[]);
        d.roads.forEach((r, i) => {
            links[r.a].push(i);
            links[r.b].push(i);
        });
        const city = (p: number | Position) => (typeof p === 'number' ? p : p.kind === 'city' ? p.id : p.region - 1);
        return (
            from: number | Position,
            to: number | Position,
            year: number,
            mode: string,
            maxDays: number,
            speed: number
        ) => {
            const a = city(from),
                b = city(to);
            if (a === b || !d.cities[a] || !d.cities[b] || mode !== 'walk') return null;
            const prev = new Int32Array(d.cities.length).fill(-1),
                km = new Float64Array(prev.length).fill(Infinity);
            const heap = new G.HistoryRegions.Heap(64);
            const daily = (d.kind === 'seabed' ? 80 : 40) * speed,
                limit = maxDays * daily;
            km[a] = 0;
            heap.push(a, 0);
            while (heap.n) {
                const i = heap.pop();
                if (i === b) break;
                if (heap.top > km[i]) continue;
                for (const id of links[i]) {
                    const r = d.roads[id],
                        j = r.a === i ? r.b : r.a,
                        length = km[i] + Math.max(1, r.km);
                    if (r.year > year || length > limit || length >= km[j]) continue;
                    km[j] = length;
                    prev[j] = id;
                    heap.push(j, length);
                }
            }
            if (prev[b] < 0) return null;
            const roadIds: number[] = [],
                pts: number[] = [],
                pointDays: number[] = [],
                segments = [];
            for (let i = b; i !== a;) {
                const id = prev[i],
                    r = d.roads[id];
                roadIds.push(id);
                i = r.a === i ? r.b : r.a;
            }
            let i = a;
            for (const id of roadIds.reverse()) {
                const r = d.roads[id],
                    line = r.a === i ? r.points : r.points.slice().reverse(),
                    start = Math.max(0, pointDays.length - 1),
                    width = d.W * d.f;
                for (let j = pts.length ? 1 : 0; j < line.length; j++) {
                    const x = (line[j][0] + 0.5) * d.f;
                    pts.push(
                        x + (pts.length ? Math.round((pts[pts.length - 2] - x) / width) * width : 0),
                        (line[j][1] + 0.5) * d.f
                    );
                    pointDays.push((km[i] + (Math.max(1, r.km) * j) / (line.length - 1)) / daily);
                }
                segments.push({
                    start,
                    end: pointDays.length - 1,
                    cls: 'regional',
                    roadId: id,
                    startDay: pointDays[start],
                    endDay: pointDays.at(-1)
                });
                i = r.a === i ? r.b : r.a;
            }
            return {
                pts,
                pointDays,
                segments,
                days: km[b] / daily,
                km: km[b],
                roadIds,
                seaKm: 0,
                railKm: 0,
                routeKind: 'road',
                mode: '步行',
                modeId: mode,
                year,
                travelSpeed: speed
            };
        };
    }
    // 与人物出行共用同一张路网，按地图工具的途经点顺序接续各段。
    function planRoute(d: Layer, points: { city?: number }[], year = d.year) {
        const find = router(d);
        const pts: number[] = [],
            passed: { city: number; cls: string }[] = [],
            legs = [],
            segments = [];
        let days = 0,
            km = 0;
        for (let i = 1; i < points.length; i++) {
            let city = points[i - 1].city;
            const to = points[i].city;
            if (city == null || to == null) return { fail: true, leg: i - 1 };
            const route = find(city, to, year, 'walk', Infinity, 1);
            if (!route) return { fail: true, leg: i - 1 };
            if (i === 1) passed.push({ city, cls: 'regional' });
            for (const id of route.roadIds) {
                const road = d.roads[id];
                city = road.a === city ? road.b : road.a;
                passed.push({ city, cls: 'regional' });
            }
            const width = d.W * d.f;
            const offset = pts.length ? Math.round((pts[pts.length - 2] - route.pts[0]) / width) * width : 0;
            for (let k = pts.length ? 2 : 0; k < route.pts.length; k += 2)
                pts.push(route.pts[k] + offset, route.pts[k + 1]);
            legs.push({ km: Math.round(route.km), days: route.days });
            segments.push(...route.segments);
            days += route.days;
            km += route.km;
        }
        return { pts, passed, legs, segments, days, km: Math.round(km), mode: '步行' };
    }
    interface DeepHistoryScope {
        DeepHistory: { create: typeof create; router: typeof router; planRoute: typeof planRoute };
        Noise: { mulberry32(seed: number): () => number };
        Geology: { maxStage(year: number): number };
        HumanRules: {
            combine(...values: object[]): object;
            dynastyScale(life: PlanetSpecies['life'], rate: number): number;
        };
        HistoryRegions: {
            Heap: new (size: number) => { push(i: number, cost: number): void; pop(): number; n: number; top: number };
        };
        Military: {
            systemFor(input: object): string;
            create(input: object): {
                beginTick(args: object): void;
                deploy(orders: object[]): void;
                withdraw(p: number, r: number, year: number): void;
                resolve(input: object): Campaign;
                setControl(c: Campaign, id: number): void;
                endTick(): void;
                output(): Output;
            };
        };
        HistoryPeoples: {
            reignSpan(
                life: PlanetSpecies['life'],
                age: number,
                rate: number,
                mage: boolean,
                draw: () => number
            ): number;
        };
        CultureExt: object;
        HistoryPolity: {
            buildDynastyHouses(
                q: Court,
                polities: Court[],
                libAt: (q: Court) => object,
                rnd: () => number,
                ce: object
            ): void;
            buildDynastyRulers(q: Court, input: object): void;
        };
    }
    G.DeepHistory = { create, router, planRoute };
})(globalThis);
