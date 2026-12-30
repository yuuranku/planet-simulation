'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function openDesk(storage = new Map()) {
    const chooser = { click() {} };
    const alerts = [];
    const ctx = vm.createContext({
        structuredClone,
        document: {
            addEventListener() {},
            createElement: (tag) => (tag === 'input' ? chooser : {}),
            getElementById: (id) => (id === 'speciesFile' ? chooser : {})
        },
        localStorage: {
            getItem: (key) => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value)
        },
        LibDesk: { refresh() {} },
        confirm: () => true,
        alert: (text) => alerts.push(text)
    });
    ctx.self = ctx.window = ctx;
    for (const file of [
        'core/libraries',
        'core/culture-ext',
        'core/human-rules',
        'core/geology',
        'core/resource-rules',
        'core/resource-balance',
        'app/home',
        'app/trait-editor',
        'app/species-lib',
        'app/resource-lib'
    ]) {
        const src = fs.readFileSync(path.join(__dirname, '../site/engine', file + '.js'), 'utf8');
        vm.runInContext(src, ctx, { filename: file + '.js' });
    }
    const { HumanRules, SpeciesLib, ResourceLib } = ctx;
    async function importSpecies(...libraries) {
        SpeciesLib.desk.importFile();
        chooser.files = [{ text: async () => JSON.stringify({ schema: 'planet-species-libraries-v5', libraries }) }];
        await chooser.onchange();
    }
    async function importResources(...libraries) {
        ResourceLib.desk.importFile();
        chooser.files = [
            { text: async () => JSON.stringify({ kind: 'planet-resource-library', version: 3, libraries }) }
        ];
        await chooser.onchange();
    }
    return { HumanRules, SpeciesLib, ResourceLib, alerts, importSpecies, importResources, home: ctx.Home.desk };
}

test('储量与恢复 • 自定义林产导入、重开后保留小数及零恢复，非法配置不能覆盖原条目', async () => {
    const storage = new Map();
    const { ResourceLib, importResources, alerts } = openDesk(storage);
    const wood = ResourceLib.desk.list().find((l) => l.id === 'timber');
    const custom = { ...wood, id: 'resin', label: '树脂', unit: '罐', stockDensity: 2.75, regenRate: 0 };
    await importResources(custom);
    assert.equal(alerts.length, 0);
    await importResources({ ...custom, regenRate: -1 });
    assert.match(alerts.pop(), /年恢复率/);
    const reopened = openDesk(storage).ResourceLib;
    const saved = reopened.snapshot().libraries.find((l) => l.id === custom.id);
    assert.equal(saved.stockDensity, 2.75);
    assert.equal(saved.regenRate, 0);
    assert.match(reopened.desk.detail(saved), /2\.75 罐\/km² · 不恢复/);
    assert.match(reopened.desk.detail(wood), /随林地恢复/);
    const salt = reopened.desk.list().find((l) => l.id === 'salt');
    assert.match(reopened.desk.detail(salt), /矿床扣减 · 按年产出/);
});

test('资源需求 • 物种词条按人均基准调节，详情和导入快照保持一致', async () => {
    const storage = new Map();
    const { HumanRules: rules, SpeciesLib: lib, alerts, importSpecies, home } = openDesk(storage);
    await home.load();
    const get = (id) => lib.desk.list().find((s) => s.id === id);
    const dwarf = get('dwarf');
    const factor = rules.needFactor;
    assert.equal(factor(get('human'), 'fuel'), 1);
    assert.equal(factor(dwarf, 'fuel'), 0.8);
    assert.equal(factor(dwarf, 'housing'), 1.25);
    assert.equal(factor(dwarf, 'tools'), 1.25);
    assert.equal(factor(get('dragon'), 'luxury'), 1.4);
    assert.equal(factor(get('treant'), 'water'), 1.3);
    assert.equal(factor(get('orc'), 'food'), get('orc').foodNeed * 1.05);
    const detail = lib.desk.detail(dwarf);
    assert.match(detail, /燃料<\/dt><dd>80%/);
    assert.match(detail, /生产工具<\/dt><dd>125%/);
    assert.doesNotMatch(lib.desk.detail(get('cattle')), /人均资源需求/);
    const chosen = { id: 'constant_warmth', strength: 1 };
    assert.throws(() => rules.validateLibrary({ ...dwarf, traits: [...dwarf.traits, chosen] }, 'species'), /互斥/);
    await importSpecies({ ...dwarf, traits: [chosen] });
    assert.equal(alerts.length, 0);
    const saved = openDesk(storage)
        .SpeciesLib.desk.list()
        .find((s) => s.id === 'dwarf');
    assert.equal(factor(saved, 'fuel'), 1.25);
    assert.equal(factor(saved, 'tools'), 1);
});

test('智慧物种推荐已有文化，受文化总开关约束，自定义选择不被内置推荐覆盖', async () => {
    const { SpeciesLib: lib, importSpecies, home, alerts } = openDesk();
    await home.load();
    const active = new Set(home.enabled());
    const people = lib.desk.list().filter((s) => s.intelligent);
    for (const s of people) {
        assert.ok(s.cultures.length >= 2);
        assert.ok(s.cultures.every((c) => active.has(c.id) && !c.exclusive));
    }
    const human = people.find((s) => s.id === 'human');
    const dragon = people.find((s) => s.id === 'dragon');
    assert.deepEqual(
        Array.from(dragon.cultures, (c) => c.weight),
        [70, 25, 5]
    );
    const chosen = human.cultures[0];
    home.setMany(
        [...active].filter((id) => id !== chosen.id),
        false
    );
    assert.deepEqual(
        Array.from(lib.snapshot().libraries.find((s) => s.id === 'human').cultures, (c) => c.id),
        [chosen.id]
    );
    await importSpecies({ ...human, cultures: [{ ...chosen, weight: 42 }] });
    assert.equal(alerts.length, 0);
    home.setMany([...active], true);
    assert.equal(lib.snapshot().libraries.find((s) => s.id === 'human').cultures[0].weight, 42);
    home.setEnabled(chosen.id, false);
    assert.throws(() => lib.snapshot(), /人类.*可用的文化/);
});
test('动物起源独立于资源用途，修改随物种库保存，旧世界快照不变', async () => {
    const storage = new Map();
    const { SpeciesLib: lib, importSpecies, alerts } = openDesk(storage);
    const before = lib.snapshot().libraries;
    assert.ok(!before.some((s) => s.kingdom === 'plant' && !s.intelligent));
    const beast = before.find((s) => s.id === 'windhoof');
    const deer = before.find((s) => s.id === 'deer');
    assert.equal(beast.origin, 'single');
    assert.match(lib.desk.detail(beast), /单一起源.*旧大陆.*新大陆/);
    assert.match(lib.desk.detail(deer), /多起源/);
    await importSpecies(
        { ...beast, origin: 'multiple' },
        { ...deer, resourceEnabled: false, uses: [], origin: 'single' }
    );
    assert.deepEqual(alerts, []);
    const reopened = openDesk(storage).SpeciesLib;
    const after = reopened.snapshot().libraries;
    assert.equal(after.find((s) => s.id === 'windhoof').origin, 'multiple');
    assert.equal(after.find((s) => s.id === 'deer').origin, 'single');
    assert.equal(beast.origin, 'single');
    assert.equal(deer.origin, undefined);
});

test('物种起源只适用于非智慧动物，拒绝无效模式', async () => {
    const { HumanRules: rules, SpeciesLib: lib, home } = openDesk();
    await home.load();
    const get = (id) => lib.desk.list().find((s) => s.id === id);
    for (const s of [get('human'), get('treant'), get('mushroom'), { ...get('deer'), kingdom: 'other' }]) {
        assert.doesNotMatch(lib.desk.detail(s), /多起源|单一起源/);
        assert.throws(() => rules.validateLibrary({ ...s, origin: 'single' }, 'species'), /非智慧动物/);
    }
    for (const origin of ['random', '', null, 1])
        assert.throws(() => rules.validateLibrary({ ...get('windhoof'), origin }, 'species'), /起源方式/);
});

test('物种快照包括生物资源，但只有相应空间的智慧物种参与文明生成', () => {
    const { HumanRules: rules, SpeciesLib: lib } = openDesk();
    const cfg = { speciesLibraries: lib.snapshot().libraries };
    assert.ok(cfg.speciesLibraries.some((s) => s.id === 'cattle' && s.resourceEnabled && !s.intelligent));
    assert.equal(rules.species(cfg).length, 1);
    assert.equal(rules.species(cfg)[0].id, 'human');
    assert.equal(lib.desk.setEnabled('treant', true), '');
    assert.equal(lib.desk.setEnabled('human', false), '');
    const treantWorld = { speciesLibraries: lib.snapshot().libraries };
    assert.equal(rules.species(treantWorld)[0].id, 'treant');
    assert.equal(rules.species(treantWorld, 'seabed').length, 0);
    assert.ok(cfg.speciesLibraries.some((s) => s.id === 'human'));
    assert.equal(
        lib.desk.setMany(
            lib.desk.list().map((s) => s.id),
            true
        ),
        ''
    );
    assert.equal(lib.snapshot().libraries.length, lib.desk.list().length);
});

test('分组全关只修改对应物种，允许临时空选，确认或生成时自动恢复必要选择', () => {
    const storage = new Map();
    const { SpeciesLib: lib, HumanRules: rules } = openDesk(storage);
    const defaults = [...lib.desk.enabled()];
    assert.equal(lib.desk.setMany(['human', 'deer'], false), '');
    assert.ok(!lib.desk.enabled().includes('deer'));
    assert.ok(!lib.desk.enabled().includes('human'));
    assert.ok(lib.desk.enabled().includes('cattle'));
    assert.equal(lib.desk.ensureEnabled(), '物种库 · 人类');
    assert.equal(lib.desk.ensureEnabled(), '');
    assert.ok(!lib.desk.enabled().includes('deer'));
    assert.equal(lib.desk.setMany(lib.desk.enabled(), false), '');
    assert.equal(lib.selectedCount(), 0);
    const saved = openDesk(storage).SpeciesLib;
    assert.equal(saved.selectedCount(), 0);
    assert.equal(saved.desk.ensureEnabled(), '物种库 · 默认物种');
    assert.deepEqual([...saved.desk.enabled()], defaults);
    assert.deepEqual([...openDesk(storage).SpeciesLib.desk.enabled()], defaults);
    assert.equal(saved.desk.setMany(defaults, false), '');
    assert.equal(saved.snapshot().libraries.length, defaults.length);
    assert.throws(() => rules.species({ speciesLibraries: [] }), /智慧物种/);
});

test('人类和鹿均可编辑，人类改为非智慧时自动补选其他智慧物种', async () => {
    const { SpeciesLib: lib, importSpecies, alerts } = openDesk();
    const human = lib.desk.list().find((s) => s.id === 'human');
    const deer = lib.desk.list().find((s) => s.id === 'deer');
    await importSpecies({ ...human, intelligent: false, cultures: [] }, { ...deer, resourceEnabled: false, uses: [] });
    assert.equal(alerts.length, 0);
    assert.equal(lib.desk.ensureEnabled(), '物种库 · 精灵');
    const records = lib.snapshot().libraries;
    assert.ok(records.some((s) => s.id === 'elf' && s.intelligent));
    assert.ok(records.some((s) => s.id === 'human' && !s.intelligent));
    assert.ok(records.some((s) => s.id === 'deer' && !s.resourceEnabled));
});

test('独立资源与物种双向同名，修改后的资源保留其他设置，已生成的世界快照不变', async () => {
    const store = new Map();
    const horse = openDesk()
        .ResourceLib.desk.list()
        .find((x) => x.id === 'horses');
    const custom = { ...horse, label: '战马', yieldRate: 92 };
    store.set('planet-resource-library-v3', JSON.stringify({ items: [custom], disabled: [] }));
    const { SpeciesLib, ResourceLib, importSpecies, alerts } = openDesk(store);
    const get = (id) => SpeciesLib.desk.list().find((x) => x.id === id);
    const before = ResourceLib.snapshot().libraries;
    await importSpecies(
        { ...get('pig'), label: '黑猪' },
        { ...get('horse'), label: '草原马' },
        { ...get('cattle'), label: '黄牛' },
        { ...get('bee'), label: '野蜂' }
    );
    assert.deepEqual(alerts, []);
    assert.equal(ResourceLib.productsFor('pig')[0].label, '黑猪');
    assert.equal(ResourceLib.productsFor('cattle')[0].label, '黄牛');
    assert.equal(ResourceLib.productsFor('horse')[0].label, '草原马');
    assert.equal(ResourceLib.productsFor('bee')[0].label, '野蜂');
    SpeciesLib.rename('horse', '战马');
    assert.equal(ResourceLib.productsFor('horse')[0].label, '战马');
    assert.equal(get('horse').label, '战马');
    assert.equal(ResourceLib.desk.list().find((l) => l.id === 'horses').yieldRate, 92);
    const reopened = openDesk(store);
    const saved = reopened.ResourceLib.snapshot().libraries;
    assert.equal(saved.find((x) => x.id === 'pig').label, '黑猪');
    assert.ok(reopened.SpeciesLib.desk.reset(get('pig')));
    assert.equal(reopened.ResourceLib.productsFor('pig')[0].label, '猪');
    assert.equal(before.find((x) => x.id === 'pig').label, '猪');
    assert.equal(saved.find((x) => x.id === 'pig').label, '黑猪');
});

test('独立资源随物种改名，暂停开发不改写已有快照，恢复后可继续使用', async () => {
    const store = new Map();
    const { SpeciesLib: lib, ResourceLib: resources, importSpecies, alerts } = openDesk(store);
    const cattle = lib.snapshot().libraries.find((s) => s.id === 'cattle');
    const [before] = resources.productsFor('cattle');
    assert.equal(before.label, '牛');
    assert.equal(resources.desk.list().filter((r) => r.sources.some((s) => s.species === 'cattle')).length, 1);
    const item = resources.desk.list().find((l) => l.sources.some((s) => s.species === 'cattle'));
    await importSpecies({ ...cattle, resourceEnabled: false });
    assert.equal(alerts.length, 0);
    assert.equal(cattle.resourceEnabled, true);
    assert.equal(lib.snapshot().libraries.find((s) => s.id === 'cattle').resourceEnabled, false);
    assert.deepEqual(resources.productsFor('cattle')[0], before);
    assert.match(resources.desk.detail(item), /未开放资源用途/);
    const saved = openDesk(store);
    assert.equal(saved.SpeciesLib.desk.list().find((s) => s.id === 'cattle').resourceEnabled, false);
    assert.ok(saved.SpeciesLib.desk.reset(cattle));
    assert.doesNotMatch(saved.ResourceLib.desk.detail(item), /未开放资源用途/);
    assert.equal(saved.SpeciesLib.desk.setEnabled('cattle', false), '');
    assert.match(saved.ResourceLib.desk.detail(item), /物种已停用/);
});

test('鹿和新导入的猎物都供应肉与毛皮，改名、停用和删除只影响指定物种', async () => {
    const store = new Map();
    const { SpeciesLib: lib, ResourceLib: resources, importSpecies, alerts } = openDesk(store);
    const deer = lib.desk.list().find((s) => s.id === 'deer');
    const custom = { ...deer, id: 'sika', label: '梅花鹿' };
    const labels = resources.productsFor('deer').map((item) => item.label);
    const ids = (items) => Array.from(items, (item) => item.id).sort();
    assert.deepEqual(ids(resources.productsFor(deer.id)), ['hides', 'meat']);
    await importSpecies({ ...deer, label: '马鹿' }, custom);
    assert.deepEqual(alerts, []);
    assert.deepEqual(
        resources.productsFor('deer').map((item) => item.label),
        labels
    );
    assert.deepEqual(ids(resources.productsFor('sika')), ['hides', 'meat']);
    assert.match(lib.desk.detail(custom), /产出资源/);
    const products = resources.productsFor('sika');
    for (const item of products) {
        assert.equal(item.shared, true);
        assert.ok(item.sources.some((source) => source.species === ''));
        assert.match(resources.desk.detail(item), /本地猎物/);
        assert.match(resources.desk.detail(item), /梅花鹿/);
    }
    store.set('planet-resource-library-v3', JSON.stringify({ items: products, disabled: [] }));
    const reopened = openDesk(store);
    assert.equal(reopened.SpeciesLib.desk.setEnabled('sika', false), '');
    assert.ok(reopened.SpeciesLib.desk.remove(custom));
    const fresh = openDesk(store).ResourceLib;
    assert.equal(fresh.productsFor('sika').length, 0);
    assert.deepEqual(ids(fresh.productsFor('deer')), ['hides', 'meat']);
    for (const item of fresh.productsFor('deer')) {
        const prior = products.find((x) => x.id === item.id);
        assert.deepEqual(
            structuredClone(item.sources),
            structuredClone(prior.sources.filter((s) => s.species !== 'sika'))
        );
    }
});

test('独立资源转回物种预设时恢复联产品，不覆盖其他物种或其产物设置', async () => {
    const store = new Map();
    const { SpeciesLib: lib, ResourceLib: resources, importSpecies } = openDesk(store);
    const deer = lib.desk.list().find((s) => s.id === 'deer');
    await importSpecies({ ...deer, label: '白鹿' });
    const [meat] = resources.productsFor('deer');
    const original = structuredClone(meat);
    const solo = { ...meat, id: 'only-deer', label: '白鹿', sources: meat.sources.filter((s) => s.species === 'deer') };
    delete solo.shared;
    const changed = resources.productsFor('deer').map((item) => ({
        ...item,
        yieldRate: 72,
        sources: item.sources.filter((s) => s.species !== 'deer')
    }));
    store.set('planet-resource-library-v3', JSON.stringify({ items: [solo, ...changed], disabled: [] }));
    const reopened = openDesk(store);
    assert.equal(reopened.ResourceLib.productsFor('deer').length, 1);
    assert.ok(reopened.SpeciesLib.desk.reset(deer));
    const restored = openDesk(store).ResourceLib;
    assert.equal(restored.productsFor('deer').length, 2);
    const product = restored.productsFor('deer').find((item) => item.id === original.id);
    assert.equal(product.label, original.label);
    assert.equal(product.yieldRate, 72);
    assert.deepEqual(
        structuredClone(product.sources.filter((s) => s.species !== 'deer')),
        original.sources.filter((s) => s.species !== 'deer')
    );
});

test('物种与各条生产途径分别保存环境范围，矿床埋深与开采能力独立显示', async () => {
    const store = new Map();
    const { SpeciesLib, ResourceLib, importSpecies, alerts } = openDesk(store);
    const cattle = SpeciesLib.desk.list().find((s) => s.id === 'cattle');
    const latitude = { factor: 'latitude', min: -90, idealMin: -47.2, idealMax: 50, max: 90 };
    await importSpecies({ ...cattle, environment: [latitude] });
    assert.equal(alerts.length, 0);
    const items = structuredClone(ResourceLib.desk.list());
    const fruit = items.find((item) => item.id === 'fruit');
    fruit.sources[0].environment = [{ factor: 'irrigation', min: 0, idealMin: 35, idealMax: 100, max: 100 }];
    fruit.sources[1].environment = [{ factor: 'moisture', min: 15.6, idealMin: 15.6, idealMax: 70, max: 80 }];
    const ore = items.find((item) => item.sources[0].mineral === 'iron');
    Object.assign(ore.sources[0], { minDepth: 2, maxDepth: 3, depth: 1 });
    store.set('planet-resource-library-v3', JSON.stringify({ items: [fruit, ore], disabled: [] }));
    const { SpeciesLib: species, ResourceLib: resources } = openDesk(store);
    const natural = species.desk.detail(species.desk.list().find((s) => s.id === cattle.id));
    assert.match(natural, /纬度[^]*偏好 -47\.2～50/);
    assert.doesNotMatch(natural, /灌溉可靠性/);
    const detail = (id) => resources.desk.detail(resources.desk.list().find((item) => item.id === id));
    assert.match(detail(fruit.id), /灌溉可靠性 0～100%（偏好 35～100%）[^]*生长季水分 15\.6～80%（偏好 15\.6～70%）/);
    assert.doesNotMatch(detail(fruit.id), /纬度/);
    assert.match(detail(ore.id), /矿床埋深 中层～深层[^]*可开采至浅层/);
});

test('关联资源详情区分用途权重与应急上限，低权重仍可作为常规用途', () => {
    const cow = openDesk()
        .ResourceLib.desk.list()
        .find((l) => l.id === 'cattle');
    const item = { ...cow, needs: { tools: 1, food: 70 }, emergency: { food: 10 } };
    const store = new Map([['planet-resource-library-v3', JSON.stringify({ items: [item], disabled: [] })]]);
    const { ResourceLib: resources } = openDesk(store);
    const saved = resources.snapshot().libraries.find((l) => l.id === cow.id);
    assert.equal(resources.productsFor('cattle')[0].label, saved.label);
    const view = resources.desk.detail(saved);
    assert.match(view, /data-need="food"[^]*?<b>70<\/b><small>应急 ≤ 10%<\/small>/);
    assert.match(view, /data-need="tools"[^]*?<b>1<\/b><small>常规<\/small>/);
    assert.equal(view.match(/data-axis=/g).length, 6);
    assert.doesNotMatch(view, /分配占比|res-use-bar|运输|基准年产|锚点/);
});

test('物种导入按整批校验，避免误把智慧物种、没有生境或未选用途的物种当作资源', async () => {
    const { SpeciesLib: lib, importSpecies, alerts } = openDesk();
    const cow = lib.desk.list().find((s) => s.id === 'cattle');
    const copy = { ...cow, id: 'yak', label: '牦牛' };
    await importSpecies(copy, { ...cow, intelligent: true });
    assert.match(alerts.pop(), /智慧物种/);
    assert.ok(!lib.desk.list().some((s) => s.id === 'yak'));
    for (const field of ['uses', 'habitats']) {
        await importSpecies({ ...copy, [field]: [] });
        assert.match(alerts.pop(), /适生环境与生产方式/);
    }
    await importSpecies(copy);
    assert.equal(alerts.length, 0);
    assert.ok(lib.snapshot().libraries.some((s) => s.id === 'yak'));
    assert.ok(lib.desk.remove(copy));
    assert.ok(!lib.desk.enabled().includes('yak'));
});

test('可配置多种龙文化及初始宗教，独居和寄居不建国，文化不能同时专属两种生物', () => {
    const { HumanRules: rules } = openDesk();
    const dragon = rules.SPECIES.find((s) => s.id === 'dragon');
    const guest = dragon.cultures.find((c) => c.mode === 'guest');
    const culture = { ...guest, id: 'sample', exclusive: true, faiths: [{ id: 'northern', weight: 10 }] };
    const guestDragon = { ...dragon, cultures: [culture] };
    assert.equal(rules.species({ speciesLibraries: [guestDragon] })[0].cultures[0].faiths[0].weight, 10);
    assert.throws(
        () => rules.species({ speciesLibraries: [guestDragon, { ...guestDragon, id: 'second' }] }),
        /不能专属/
    );
    for (const mode of ['guest', 'solitary']) {
        assert.throws(
            () => rules.validateLibrary({ ...guestDragon, cultures: [{ ...culture, mode, founding: 1 }] }, 'species'),
            /建国/
        );
    }
    assert.throws(
        () =>
            rules.validateLibrary(
                { ...guestDragon, cultures: [{ ...culture, faiths: [{ id: 'a', weight: 0 }] }] },
                'species'
            ),
        /不能全部为零/
    );
});

test('时代修正 • 资源详情区分开采率和出产率，保留零产量并忽略中性修正', () => {
    const items = openDesk().ResourceLib.desk.list();
    const iron = { ...items.find((l) => l.id === 'iron'), eraRates: { 5: 0, 6: 75, 7: 100 } };
    const rice = { ...items.find((l) => l.id === 'rice'), eraRates: { 5: 100, 6: 100 } };
    const store = new Map([['planet-resource-library-v3', JSON.stringify({ items: [iron, rice], disabled: [] })]]);
    const { ResourceLib: resources } = openDesk(store);
    const saved = resources.snapshot().libraries;
    const ore = saved.find((l) => l.id === 'iron');
    const crop = saved.find((l) => l.id === 'rice');
    assert.deepEqual(structuredClone(ore.eraRates), { 5: 0, 6: 75 });
    assert.equal(Object.hasOwn(crop, 'eraRates'), false);
    const detail = resources.desk.detail(ore);
    assert.match(detail, /开采率[^]*古典时代<\/span><b>0<\/b>%[^]*中世纪<\/span><b>75<\/b>%/);
    assert.deepEqual(
        Array.from(detail.matchAll(/class="res-era-row"[^>]*><span>([^<]+)<\/span>/g), (match) => match[1]),
        ['古典时代', '中世纪', '前工业时代', '早期工业时代']
    );
    assert.match(resources.desk.detail(crop), /时代修正[^]*出产率[^]*全部 100%/);
});

test('魔法亲合度独立于资源用途，满六项时仍在图中展示且保留所有原用途', () => {
    const meat = openDesk()
        .ResourceLib.desk.list()
        .find((l) => l.id === 'meat');
    const needs = { food: 80, clothing: 50, housing: 45, fuel: 35, tools: 30, military: 10 };
    const item = { ...meat, needs, magicAffinity: 50 };
    const store = new Map([['planet-resource-library-v3', JSON.stringify({ items: [item], disabled: [] })]]);
    const { ResourceLib } = openDesk(store);
    const saved = ResourceLib.snapshot().libraries.find((l) => l.id === 'meat');
    assert.equal(saved.magicAffinity, 50);
    assert.equal(saved.magical, false);
    assert.deepEqual(structuredClone(saved.needs), needs);
    const detail = ResourceLib.desk.detail(saved);
    assert.equal(detail.match(/data-axis=/g).length, 6);
    assert.match(detail, /data-axis="magicAffinity"/);
    assert.match(detail, /魔法亲合度<\/span><b>50<\/b><small>估值<\/small>/);
    assert.match(detail, /data-need="military"[^]*?<b>10<\/b><small>常规<\/small>/);
    assert.doesNotMatch(detail, /锚点/);
});

test('智慧物种亲合度独立于魔法造物，零值和上限可导入并随世界配置保存', async () => {
    const storage = new Map();
    const { HumanRules: rules, SpeciesLib: lib, alerts, importSpecies, home } = openDesk(storage);
    await home.load();
    const get = (id) => lib.desk.list().find((s) => s.id === id);
    const human = get('human');
    assert.match(lib.desk.detail(human), /魔法亲合度\s*50 \/ 100/);
    assert.doesNotMatch(lib.desk.detail(get('deer')), /魔法亲合度/);
    assert.throws(() => rules.validateLibrary({ ...get('deer'), magicAffinity: 0 }, 'species'), /智慧物种/);
    for (const magicAffinity of [null, '50', 0.5, -1, 101])
        assert.throws(() => rules.validateLibrary({ ...human, magicAffinity }, 'species'), /魔法亲合度/);
    for (const magicAffinity of [0, 100]) {
        await importSpecies({ ...human, magicAffinity });
        assert.deepEqual(alerts, []);
        const cfg = { speciesLibraries: openDesk(storage).SpeciesLib.snapshot().libraries };
        const [resident] = rules.species(cfg);
        assert.equal(resident.magical, false);
        assert.equal(resident.magicAffinity, magicAffinity);
    }
});

test('专属文化从其他物种的预设、快照和随机候选中排除，停用归属种族也不释放', async () => {
    const store = new Map();
    const { SpeciesLib: lib, importSpecies, home, alerts } = openDesk(store);
    await home.load();
    const get = (id) => lib.desk.list().find((s) => s.id === id);
    const key = get('human').cultures[0].id;
    const lock = { ...get('human').cultures[0], exclusive: true };
    const elf = get('elf');
    await importSpecies({ ...elf, cultures: [lock] });
    assert.deepEqual(alerts, []);
    assert.ok(!get('human').cultures.some((rule) => rule.id === key));
    assert.ok(lib.snapshot().libraries.find((s) => s.id === 'elf').cultures[0].exclusive);
    assert.equal(lib.desk.setEnabled('elf', false), '');
    assert.deepEqual([...lib.snapshot().reservedCultures], [key]);
    const restored = openDesk(store);
    assert.ok(
        !restored.SpeciesLib.desk
            .list()
            .find((s) => s.id === 'human')
            .cultures.some((rule) => rule.id === key)
    );
    await importSpecies({ ...get('orc'), cultures: [lock] });
    assert.match(alerts.at(-1), /不能专属/);
    await importSpecies(elf);
    assert.ok(get('human').cultures.some((rule) => rule.id === key));
    assert.equal(lib.snapshot().reservedCultures, undefined);
});
