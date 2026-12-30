const assert = require('node:assert/strict');
const test = require('node:test');
const run = require('./helpers/geo-run.cjs');

test('物种与资源快照影响世界签名，产出按地区查询，关闭牛不影响其他生产', () => {
    run.loadEngine();
    const species = structuredClone(HumanRules.SPECIES.filter((x) => !x.intelligent || x.id === 'human'));
    const items = ResourceRules.defaults();
    // 自定义资源 ID 和物种 ID 可以不同，牛的两种养殖途径和所有用途共用一个条目。
    const cattle = ResourceRules.validate({
        ...items.find((x) => x.id === 'cattle'),
        id: 'local-cattle',
        needs: { food: 80, clothing: 50, tools: 40 }
    });
    const state = {
        ...Config.defaults(),
        seed: 62412,
        libs: { ids: [], custom: CULTURE_LIBRARIES.slice(0, 1) },
        rlibs: { ids: [], custom: RELIGION_LIBRARIES.slice(0, 1) },
        slibs: { libraries: species },
        resourceLib: { libraries: [...items.filter((x) => x.id !== 'cattle'), cattle] }
    };
    Config.validateState(state);
    const split = structuredClone(state);
    split.resourceLib.libraries.push({ ...cattle, id: 'horn', label: '牛角' });
    assert.throws(() => Config.validateState(split, 'snapshot'), /物种/);
    const mixed = structuredClone(state);
    mixed.resourceLib.libraries.at(-1).sources.push(ResourceRules.source('highland', 'goat'));
    assert.throws(() => Config.validateState(mixed), /物种/);
    const magicCase = structuredClone(state);
    magicCase.slibs.libraries.find((s) => s.id === 'cattle').magical = true;
    magicCase.resourceLib.libraries.find((item) => item.id === 'wool').magical = true;
    const plain = Config.toCfg(magicCase);
    assert.ok(!plain.speciesLibraries.some((s) => s.magical));
    assert.ok(!plain.resourceLibraries.some((g) => [cattle.id, 'mana', 'wool'].includes(g.id)));
    assert.ok(!plain.resourceLibraries.some((g) => g.sources.some((s) => s.species === 'cattle')));
    assert.deepEqual(
        plain.resourceLibraries.find((g) => g.id === 'goat'),
        items.find((g) => g.id === 'goat')
    );
    const enchanted = Config.toCfg({ ...magicCase, magic: MagicSettings.defaults() });
    assert.ok(enchanted.speciesLibraries.some((s) => s.id === 'cattle'));
    for (const id of ['mana', 'wool']) assert.ok(enchanted.resourceLibraries.some((g) => g.id === id));
    assert.deepEqual(
        enchanted.resourceLibraries.find((g) => g.id === cattle.id),
        cattle
    );
    assert.deepEqual(magicCase.resourceLib.libraries.at(-1), cattle);
    const onlyMagic = structuredClone(magicCase);
    for (const s of onlyMagic.slibs.libraries) s.magical = true;
    for (const g of onlyMagic.resourceLib.libraries) g.magical = true;
    const empty = Config.toCfg(onlyMagic);
    assert.ok(empty.speciesLibraries.some((s) => s.intelligent && !s.magical && s.id !== 'human'));
    assert.deepEqual(empty.resourceLibraries, []);
    const repriced = structuredClone(state);
    const product = repriced.resourceLib.libraries.at(-1);
    product.pricing = 'auto';
    product.rarity = 80;
    product.anchorValue = 42;
    // 存档单价已经参与世界签名。新建时重估，恢复时仍验证价格是否合法。
    const archived = structuredClone(repriced);
    const archivedKey = Config.encode(archived);
    Config.validateState(archived, 'snapshot');
    assert.equal(Config.encode(archived), archivedKey);
    assert.equal(Config.toCfg(archived).resourceLibraries.at(-1).anchorValue, 42);
    archived.resourceLib.libraries.at(-1).anchorValue = -1;
    assert.throws(() => Config.validateState(archived, 'snapshot'), /单价/);
    Config.validateState(repriced);
    assert.notEqual(Config.encode(repriced), archivedKey);
    assert.equal(Config.toCfg(repriced).resourceLibraries.at(-1).anchorValue, ResourceRules.estimate(product));
    const key = Config.encode(state);
    for (const patch of [{ regenRate: 0 }, { stockDensity: 2.5 }]) {
        const edited = structuredClone(state);
        Object.assign(edited.resourceLib.libraries.at(-1), patch);
        Config.validateState(edited);
        const editedKey = Config.encode(edited);
        assert.notEqual(editedKey, key);
        Config.validateState(edited, 'snapshot');
        assert.equal(Config.encode(edited), editedKey);
        const configured = Config.toCfg(edited).resourceLibraries.at(-1);
        for (const [field, value] of Object.entries(patch)) assert.equal(configured[field], value);
    }
    const altered = structuredClone(state);
    altered.resourceLib.libraries.at(-1).sources[0].chance = 0;
    assert.notEqual(Config.encode(altered), key);
    altered.resourceLib.libraries.at(-1).sources[0].template = 'bogus';
    assert.throws(() => Config.validateState(altered));
    function generate() {
        const { speciesLibraries, resourceLibraries } = Config.toCfg(state);
        return run.generate(state.seed, 2, { speciesLibraries, resourceLibraries });
    }
    function inspect(i, world, options) {
        let reply;
        TerrainWorkerShim.handle(
            {
                type: 'probe',
                id: 3,
                gx: i % world.P.W,
                gy: Math.floor(i / world.P.W),
                ...options
            },
            (m) => {
                if (m.type === 'error') throw Error(m.stack);
                if (m.type === 'probe') reply = m.data;
            }
        );
        return reply;
    }
    function probe(i, world, focusResource, wantResources = true) {
        return inspect(i, world, { topic: 'agri', wantResources, focusResource })?.resources;
    }
    function ranking(product) {
        let reply;
        TerrainWorkerShim.handle({ type: 'productionRanking', id: 515, product }, (m) => {
            if (m.type === 'error') throw Error(m.stack);
            if (m.type === 'productionRanking' && m.id === 515) reply = m.data;
        });
        assert.ok(reply);
        return reply;
    }
    // 无筛选与反复切换筛选都要与实际鼠标读数一致。
    function survey(i, world, layer, distributionIds = [], distributionMatch = 'any') {
        const request = layer === 'resources' ? { topic: 'resources' } : { topic: 'species', distributionLayer: layer };
        const rows = DistributionAtlas.query(world, layer, world.Hc.regionF[i], distributionIds, distributionMatch);
        const reply = inspect(i, world, { ...request, distributionIds, distributionMatch });
        assert.deepEqual(reply?.distribution, rows, layer + ' 的地图与读数不一致');
        assert.equal(new Set(rows.map((row) => row.id)).size, rows.length);
        for (let j = 0; j < rows.length; j++) {
            const { label, color, value } = rows[j];
            assert.ok(label && color.length === 3);
            assert.ok(Number.isFinite(value) && value > 0 && (j === 0 || rows[j - 1].value >= value));
            if (layer !== 'resources') assert.ok(value <= 100);
        }
        return rows;
    }
    const world = generate();
    assert.deepEqual(
        world.Cv.speciesLibraries.map((x) => x.id),
        ['human']
    );
    const visited = new Set();
    const spot = world.Hc.regionF.findIndex((region, i) => {
        if (!region || visited.has(region)) return false;
        visited.add(region);
        // 选取有人居住的内陆牧区，海鱼和珍珠贝应无法分布到此处。
        if (world.Geo.regionSummary.marineFishPotential[region] > 0) return false;
        const census = world.Hc.Pol.human.snapshots.at(-1);
        if (census.offsets[region] === census.offsets[region + 1]) return false;
        return probe(i, world, cattle.id)?.rows[0]?.output > 0 && probe(i, world, 'horses')?.rows[0]?.output > 0;
    });
    assert.ok(spot >= 0);
    assert.equal(probe(spot, world, cattle.id, false), undefined);
    const active = probe(spot, world, cattle.id);
    assert.equal(active.rows[0].label, '牛');
    assert.ok(active.rows.length <= 3);
    const horses = probe(spot, world, 'horses').rows[0];
    assert.equal(horses.label, '马');
    const resources = survey(spot, world, 'resources');
    const annual = inspect(spot, world, { topic: 'resources' }).annualProduction;
    assert.ok(annual.length > 3);
    assert.equal(annual.find((x) => x.id === cattle.id).output, active.rows[0].output);
    const pair = [cattle.id, 'horses'];
    const selected = resources.filter((x) => pair.includes(x.id));
    assert.equal(selected.length, 2);
    assert.deepEqual(survey(spot, world, 'resources', pair, 'all'), selected);
    assert.deepEqual(survey(spot, world, 'resources', [...pair, 'pearls']), selected);
    assert.deepEqual(survey(spot, world, 'resources', [...pair, 'pearls'], 'all'), []);
    assert.deepEqual(survey(spot, world, 'resources'), resources);
    const living = survey(spot, world, 'biodiversity');
    const cow = living.filter((x) => x.id === 'cattle');
    assert.equal(cow.length, 1);
    const cowProduct = selected.find((row) => row.id === cattle.id);
    assert.equal(cowProduct.label, cow[0].label);
    const cattleView = { topic: 'species', distributionLayer: 'biodiversity', distributionIds: ['cattle'] };
    const parts = inspect(spot, world, cattleView).contributions;
    assert.equal(parts.length, 1);
    assert.equal(parts[0].id, cattle.id);
    assert.equal(parts[0].label, cow[0].label);
    assert.equal(parts[0].output, cowProduct.value);
    assert.equal(inspect(spot, world, { ...cattleView, distributionLayer: 'civilizations' }).contributions, undefined);
    assert.deepEqual(survey(spot, world, 'biodiversity', ['cattle', 'seafish']), cow);
    assert.deepEqual(survey(spot, world, 'biodiversity', ['cattle', 'seafish'], 'all'), []);
    const residents = survey(spot, world, 'civilizations');
    assert.ok(world.Cv.cultures.some((x) => x.species === 'human'));
    assert.deepEqual(
        residents.map((x) => x.id),
        ['human']
    );
    assert.deepEqual(survey(spot, world, 'civilizations', ['human']), residents);
    assert.deepEqual(survey(spot, world, 'civilizations', ['cattle']), []);

    // 逐地区复算绵羊实物量。贸易后可用量、矿藏潜力和无主地区都不能计入国家年产。
    const { Geo, cfg, Hc } = world;
    const { end, human } = Hc.Pol;
    const census = human.snapshots.at(-1);
    // 在同一张真实地图、同一批居民上对照单品与自定义副本，排除重新建国和贸易造成的人口差异。
    const wood = cfg.resourceLibraries.find((item) => item.id === 'timber');
    const duplicate = { ...wood, id: 'cedar', label: '雪杉' };
    const market = (products) => ResourceRules.renewableSupply(Geo, products, [], Hc.R);
    const single = market([wood]);
    const sharedForest = market([duplicate, wood]);
    const people = (r) => {
        let n = 0;
        for (let i = census.offsets[r]; i < census.offsets[r + 1]; i++) n += census.population[i];
        return n;
    };
    for (const [year, step] of [[3490, 10], [3500, 10], [3510, 0]]) {
        const alone = single.update(year, step, people).timber;
        const split = sharedForest.update(year, step, people);
        assert.ok(alone.quantity.some((value) => value > 0));
        for (const field of ['initial', 'remaining', 'quantity', 'regeneration']) {
            for (let r = 1; r <= Geo.regionSummary.regionCount; r++) {
                const total = split.timber[field][r] + split.cedar[field][r];
                assert.ok(Math.abs(alone[field][r] - total) < 1e-9, field + ' · ' + r);
            }
        }
    }
    // 国家排行和各历史帧保留两种单位，折算回同一批猎获后必须一致。
    const meat = ranking('meat'), hides = ranking('hides');
    assert.ok(meat.total > 0 && Math.abs(meat.total / 17 - hides.total / 8) < 1e-7);
    let batches = 0;
    for (const polity of Hc.Pol.polities) for (const frame of polity.resourceStocks ?? []) {
        const food = frame.rows.find((row) => row.id === 'meat');
        if (!food) continue;
        const skin = frame.rows.find((row) => row.id === 'hides');
        for (const key of ['reserve', 'quantity', 'regeneration'])
            assert.ok(Math.abs(food[key] / 17 - skin[key] / 8) < 1e-7);
        batches++;
    }
    assert.ok(batches > 0);
    const wool = cfg.resourceLibraries.find((item) => item.id === 'wool');
    const library = structuredClone(cfg.resourceLibraries);
    const expected = new Map(),
        capacities = new Map();
    const fullWool = { ...wool, sources: wool.sources.map((s) => ({ ...s, share: 100 })) };
    for (let region = 1; region <= Geo.regionSummary.regionCount; region++) {
        const country = end.countryOfP[end.owner[region]];
        if (!(country >= 0)) continue;
        let people = 0;
        for (let j = census.offsets[region]; j < census.offsets[region + 1]; j++) people += census.population[j];
        const context = {
            region,
            population: people,
            summary: Geo.regionSummary,
            species: cfg.speciesLibraries,
            seed: Geo.identity.seed,
            farmBonus: human.economy.farmBonus[region],
            deposits: Geo.deposits,
            ...ResourceRules.timing(Geo, cfg.speciesLibraries, region, Hc, cfg.resourceLibraries)
        };
        const { output } = ResourceRules.evaluate(wool, context);
        const quantity = ResourceRules.annual(wool, output, people);
        delete context.stocks;
        const capacity = ResourceRules.annual(wool, ResourceRules.evaluate(fullWool, context).output, people);
        capacities.set(country, (capacities.get(country) ?? 0) + capacity);
        if (quantity > 0 || human.economy.resourceStocks.wool.initial[region])
            expected.set(country, (expected.get(country) ?? 0) + quantity);
    }
    const byWool = ranking('wool');
    const combined = ranking('');
    for (const { year, rows } of [byWool, combined]) {
        assert.equal(year, census.year);
        assert.ok(rows.length > 1);
        assert.equal(new Set(rows.map((r) => r.country)).size, rows.length);
        assert.ok(rows.every((r) => world.Cv.countries[r.country] && (r.share > 0 || (r.initialReserve > 0 && r.quantity === 0)) && r.share <= 1));
        assert.ok(rows.every((r, i) => !i || rows[i - 1].share >= r.share));
        assert.ok(Math.abs(rows.reduce((sum, r) => sum + r.share, 0) - 1) < 1e-9);
    }
    assert.equal(byWool.rows.length, expected.size);
    assert.ok(Math.abs(byWool.total - [...expected.values()].reduce((sum, n) => sum + n, 0)) < 1e-8);
    for (const row of byWool.rows) {
        assert.ok(Math.abs(row.quantity - expected.get(row.country)) < 1e-8);
        assert.ok(Math.abs(row.capacity - capacities.get(row.country)) < 1e-8);
        assert.ok(row.reserve >= 0 && row.reserve <= row.initialReserve);
        assert.ok(row.regeneration >= 0);
        assert.ok(row.quantity <= row.reserve + 1e-8);
        assert.ok(Math.abs(row.share - row.quantity / byWool.total) < 1e-9);
    }
    assert.ok(byWool.rows.some((row) => row.capacity > row.quantity));
    assert.deepEqual(Object.keys(combined).sort(), ['rows', 'year']);
    for (const row of combined.rows) assert.deepEqual(Object.keys(row).sort(), ['country', 'share']);
    // 各矿种从矿区开采账汇总，跨境买入、国内运输损耗和人口规模均不得再次改变产量。
    const mined = human.economy.mineralMarket.production;
    const deposits = DistributionAtlas.mines(world);
    let producing = 0,
        undeveloped = 0;
    for (const id of Geology.resources) {
        const item = cfg.resourceLibraries.find((x) => x.id === id);
        if (!item || ResourceRules.nonMining(item)) continue;
        const reserves = new Map();
        const outputs = new Map();
        for (let i = 0; i < Geo.deposits.count; i++) {
            if (!deposits.products[i]?.includes(id)) continue;
            const region = Geo.deposits.regionId[i];
            const country = end.countryOfP[end.owner[region]];
            if (region && country >= 0)
                reserves.set(country, (reserves.get(country) ?? 0) + ResourceRules.depositQuantity(Geo.deposits, i));
        }
        for (const [region, product] of Object.entries(mined)) {
            const country = end.countryOfP[end.owner[region]];
            if (product[id] && country >= 0) outputs.set(country, (outputs.get(country) ?? 0) + product[id]);
        }
        const ranked = ranking(id);
        assert.equal(ranked.rows.length, reserves.size, id);
        assert.ok(Math.abs(ranked.total - [...outputs.values()].reduce((a, b) => a + b, 0)) < 1e-8, id);
        for (const row of ranked.rows) {
            assert.equal(row.initialReserve, reserves.get(row.country), id);
            const remaining = human.economy.resourceStocks[id].remaining.reduce(
                (sum, x, r) => sum + (end.countryOfP[end.owner[r]] === row.country ? x : 0),
                0
            );
            assert.equal(row.reserve, remaining, id);
            assert.ok(row.quantity <= row.reserve && row.reserve <= row.initialReserve, id);
            assert.equal(row.quantity, outputs.get(row.country) ?? 0, id);
            assert.equal(row.share, ranked.total ? row.quantity / ranked.total : 0, id);
            if (row.quantity) producing++;
            else undeveloped++;
        }
    }
    assert.ok(producing && undeveloped);
    const [district, production] = Object.entries(mined).find(([, goods]) => goods.copper);
    const cell = Hc.regionF.findIndex((r, i) => r === +district && world.P.elev[i] > 0 && !world.Hy.lake[i]);
    assert.ok(cell >= 0);
    const selectedOre = inspect(cell, world, { topic: 'resources', distributionIds: ['copper'] }).selectedResource;
    assert.equal(selectedOre.quantity, production.copper);
    assert.equal(selectedOre.reserve, DistributionAtlas.reserves(world).get('copper').get(+district));
    assert.equal(selectedOre.capacity, undefined);
    // 混合品只对非矿途径试算满开发。矿物储量和矿区已采量不能重复计入非矿产能。
    const salts = ranking('salt');
    const salt = ResourceRules.nonMining(cfg.resourceLibraries.find((x) => x.id === 'salt'));
    assert.ok(salt.sources.length && salt.sources.every((s) => !s.mineral));
    for (const row of salts.rows) {
        let raw = 0;
        for (const [r, products] of Object.entries(mined))
            if (end.countryOfP[end.owner[r]] === row.country) raw += products.salt ?? 0;
        assert.equal(row.mined, raw);
        assert.ok(row.quantity >= row.mined && row.quantity <= row.mined + row.capacity + 1e-8);
        assert.ok(row.reserve >= 0);
    }
    assert.ok(salts.rows.some((row) => row.quantity > row.mined));
    for (const id of ['freshwater', cattle.id, 'rice', 'timber']) {
        const good = ranking(id);
        assert.ok(
            good.rows.every((row) => {
                if (row.capacity < row.quantity) return false;
                return id === 'freshwater' || id === 'rice'
                    ? row.reserve === undefined
                    : row.reserve >= row.quantity - 1e-8 && row.reserve <= row.initialReserve;
            }),
            id
        );
    }
    const water = inspect(spot, world, { topic: 'resources', distributionIds: ['freshwater'] }).selectedResource;
    assert.ok(water.capacity >= water.quantity);
    assert.deepEqual(cfg.resourceLibraries, library);
    assert.ok(ranking(cattle.id).total > 0);
    species.find((x) => x.id === 'cattle').resourceEnabled = false;
    assert.notEqual(Config.encode(state), key);
    const off = generate();
    assert.deepEqual(ranking(cattle.id).rows, []);
    const paused = probe(spot, off, cattle.id).rows[0];
    assert.equal(paused.output, 0);
    assert.match(paused.reason, /不可作为资源/);
    // 关闭牛会改变历史人口，马的单位产出与潜力仍应不变。实物量按各自末年人口折算。
    const after = probe(spot, off, 'horses').rows[0];
    const peopleAt = (w) => {
        const { population, offsets } = w.Hc.Pol.human.snapshots.at(-1);
        const r = w.Hc.regionF[spot];
        return population.subarray(offsets[r], offsets[r + 1]).reduce((n, p) => n + p, 0);
    };
    const ratio = peopleAt(off) / peopleAt(world);
    assert.equal(after.output, horses.output);
    assert.equal(after.potential, horses.potential);
    assert.ok(Math.abs(after.quantity - horses.quantity * ratio) < 1e-8);
    assert.ok(Math.abs(after.capacity - horses.capacity * ratio) < 1e-8);
    assert.deepEqual(survey(spot, off, 'resources', [cattle.id]), []);
    assert.deepEqual(
        survey(spot, off, 'resources', pair),
        selected.filter((row) => row.id === 'horses')
    );
    const naturalCattle = survey(spot, off, 'biodiversity', ['cattle']);
    assert.deepEqual(naturalCattle, cow);
    assert.equal(naturalCattle[0]?.id, 'cattle');
    assert.ok(naturalCattle[0].value > 0);
    assert.equal(inspect(spot, off, cattleView).contributions, undefined);
    assert.deepEqual(survey(spot, off, 'civilizations'), residents);
    assert.equal(cattle.sources.length, 2);
});

test('资源亲合度只在魔法世界计价，同强度下高于奢侈品且不增加库存用途', () => {
    run.loadEngine();
    const original = ResourceRules.defaults().find((item) => item.id === 'meat');
    const auto = { ...original, pricing: 'auto', needs: { food: 80, clothing: 50 } };
    const enchanted = ResourceRules.validate({ ...auto, magicAffinity: 50 });
    const state = { resourceLib: { libraries: [enchanted] } };
    const quote = () => Config.worldLibraries({ ...state, magic: MagicSettings.defaults() }).resourceLibraries[0];
    const plain = Config.worldLibraries(state).resourceLibraries[0];
    const luxury = ResourceRules.validate({ ...auto, needs: { ...auto.needs, luxury: 50 } });
    assert.equal(plain.magicAffinity, undefined);
    assert.equal(plain.anchorValue, ResourceRules.validate(auto).anchorValue);
    assert.ok(quote().anchorValue > luxury.anchorValue);
    assert.equal(quote().anchorValue, quote().anchorValue);
    assert.equal(enchanted.magicAffinity, 50);
    assert.deepEqual(quote().needs, auto.needs);
    assert.deepEqual(plain.needs, auto.needs);
    assert.throws(() => ResourceRules.validate({ ...auto, magicAffinity: 101 }), /魔法亲合度/);
    assert.deepEqual(
        ResourceRules.eras.map((e) => e.name),
        Config.Q.find((q) => q.id === 'age').o.map((o) => o[1])
    );
});
