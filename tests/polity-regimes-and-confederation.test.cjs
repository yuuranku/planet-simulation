'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadScripts(files, extra = {}) {
    const ctx = vm.createContext(Object.assign({
        console,
        Math,
        Float32Array,
        Float64Array,
        Int8Array,
        Int16Array,
        Int32Array,
        Uint8Array,
        Uint16Array,
        Uint32Array
    }, extra));
    ctx.window = ctx.self = ctx.globalThis = ctx;
    for (const rel of files) {
        const filename = path.join(__dirname, '../site/engine', rel);
        vm.runInContext(fs.readFileSync(filename, 'utf8'), ctx, { filename });
    }
    return ctx;
}

test('15大文化族系国内区划与宗亲分封称谓互不串味', () => {
    const ctx = loadScripts(['core/culture-ext.js', 'core/institutions.js']);
    const CE = ctx.CultureExt;
    const expectedClan = {
        sinitic: '封国',
        japanese: '一门藩',
        germanic: '分封公国',
        slavic: '分封公国',
        steppe: '兀鲁思',
        arabic: '大埃米尔领',
        persian: '宗王领',
        indic: '摩诃罗阇领',
        malay: '王族属邦',
        celtic: '宗族图阿'
    };
    for (const [fam, majorWord] of Object.entries(expectedClan)) {
        const lib = { id: 'test-' + fam, cat: 'agrarian', x: { family: fam } };
        const terms = CE.provinceTerms(lib, 'clan');
        assert.equal(terms.major, majorWord, `${fam} 宗亲分封大区称谓错误: ${terms.major}`);
        assert.ok(terms.royal && terms.mid && terms.march && terms.holderRole && terms.directRole);
    }
    // 郡国并行在华夏/日本/草原/日耳曼各具特色
    assert.equal(CE.provinceTerms({ x: { family: 'sinitic' } }, 'dual').major, '封国');
    assert.equal(CE.provinceTerms({ x: { family: 'japanese' } }, 'dual').major, '藩');
    assert.equal(CE.provinceTerms({ x: { family: 'steppe' } }, 'dual').major, '兀鲁思');
    assert.equal(CE.provinceTerms({ x: { family: 'germanic' } }, 'dual').major, '公爵领');
    assert.equal(CE.formatHolder(CE.provinceTerms({ x: { family: 'japanese' } }, 'clan'), '岛津'), '岛津氏');
    assert.equal(CE.formatHolder(CE.provinceTerms({ x: { family: 'germanic' } }, 'feudal'), '韦尔夫'), '韦尔夫家族');
});

test('远疆建置附庸按文化与政体返回地道称号（都护府/总督区/边疆伯爵领/镇守府/兀鲁思）', () => {
    const ctx = loadScripts(['core/culture-ext.js', 'core/institutions.js']);
    const CE = ctx.CultureExt;
    assert.equal(CE.frontierVassalTerm({ x: { family: 'sinitic' } }, { id: 'county', district: 'admin' }).suffix, '都护府');
    assert.equal(CE.frontierVassalTerm({ x: { family: 'sinitic' } }, { id: 'rank', district: 'feudal' }).suffix, '节度府');
    assert.equal(CE.frontierVassalTerm({ x: { family: 'japanese' } }, { id: 'county', district: 'admin' }).suffix, '镇守府');
    assert.equal(CE.frontierVassalTerm({ x: { family: 'germanic' } }, { id: 'feudal', district: 'feudal' }).suffix, '边疆伯爵领');
    assert.equal(CE.frontierVassalTerm({ x: { family: 'latin' } }, { id: 'roman', district: 'admin' }).suffix, '总督区');
    assert.equal(CE.frontierVassalTerm({ x: { family: 'persian' } }, { id: 'county', district: 'admin' }).suffix, '萨特拉普总督区');
    assert.equal(CE.frontierVassalTerm({ x: { family: 'arabic' } }, { id: 'county', district: 'admin' }).suffix, '瓦利总督区');
    assert.equal(CE.frontierVassalTerm({ x: { family: 'steppe' } }, { id: 'khan', district: 'nomad' }).suffix, '兀鲁思');
    assert.equal(CE.frontierVassalTerm({ x: { family: 'sinitic' } }, { id: 'merchant', district: 'city' }).suffix, '市舶司');
    assert.equal(CE.frontierVassalTerm({ x: { family: 'germanic' } }, { id: 'mage', district: 'admin' }).suffix, '秘塔边区');
    // 所有文化族系的区划与远疆建置后缀不得出现生硬现代词「边防」
    for (const fam of ['sinitic', 'japanese', 'korean', 'germanic', 'latin', 'romance', 'slavic', 'steppe', 'arabic', 'persian', 'indic', 'malay', 'celtic']) {
        for (const mode of ['clan', 'feudal', 'admin', 'dual', 'military', 'merchant']) {
            const pt = CE.provinceTerms({ x: { family: fam } }, mode);
            assert.ok(!String(pt.march).includes('边防'), `${fam}/${mode} 出现生硬边防称谓: ${pt.march}`);
            const fv = CE.frontierVassalTerm({ x: { family: fam } }, { id: mode === 'admin' ? 'county' : mode === 'military' ? 'rank' : mode === 'merchant' ? 'merchant' : 'feudal', district: mode });
            assert.ok(!String(fv.suffix).includes('边防') && !String(fv.label).includes('边防'), `${fam}/${mode} 远疆称谓含边防: ${fv.suffix}/${fv.label}`);
        }
    }
});

test('Institutions 形态分类、本土化政体名、terms 校验与 AdminSys 旧政体无损映射', () => {
    const ctx = loadScripts(['core/culture-ext.js', 'core/institutions.js', 'core/admin.js']);
    const I = ctx.Institutions, A = ctx.AdminSys;
    assert.equal(I.structureOf('elective'), 'confederation');
    assert.equal(I.structureOf('zhou'), 'fiefdom');
    assert.equal(I.structureOf('county'), 'unitary');
    assert.equal(I.structureOf('water'), 'unitary');
    assert.equal(I.structureOf('rank'), 'fiefdom');
    assert.equal(I.structureOf('khan'), 'loose');

    assert.equal(I.localizedLabel({ id: 'zhou' }, { x: { family: 'japanese' } }).local, '幕藩分国制');
    assert.equal(I.localizedLabel({ id: 'iqta' }, { x: { family: 'arabic' } }).local, '伊克塔军领制');
    assert.equal(I.localizedLabel({ id: 'zhou' }, { x: { family: 'sinitic' } }).label, '宗法封国');

    const proposal = {
        base: 'zhou',
        name: '幕府分藩',
        clauses: [...I.profiles.zhou.clauses],
        size: 95,
        suffix: '藩',
        priority: 80,
        eras: [2, 3, 4],
        terms: { royal: '御料', major: '一门藩', march: '镇守府', holderRole: '大名', holderFmt: '{name}氏' }
    };
    I.validate({ ethics: { authority: 1 }, proposals: [proposal] });

    // 旧 regimeOverride 映射至完整 constitution，不丢条款
    const target = { name: '测试国' };
    A.applyRegime(target, { form: 'monarchy' }, { regimeOverride: 'feudal' }, {});
    assert.equal(target.constitution.id, 'feudal');
    assert.equal(target.constitution.clauses.length, 7);

    // 新 institutionOverride 优先并保留自定义区划与帝国权威
    const customTarget = { name: '神圣测试帝国' };
    A.applyRegime(customTarget, { form: 'monarchy' }, {
        institutionOverride: { base: 'elective', name: '选侯共主帝国', impAuthority: 0.72, terms: { royal: '皇领' } }
    }, {});
    assert.equal(customTarget.constitution.id, 'elective');
    assert.equal(customTarget.constitution.name, '选侯共主帝国');
    assert.equal(customTarget.constitution.terms.royal, '皇领');
    assert.equal(customTarget.impAuthority, 0.72);
});

test('共主邦联非盟主成员国统一使用盟主同色系颜色，盟主独立突出，远疆都护府独立于共主邦联', () => {
    const ctx = loadScripts(['core/admin.js', 'core/render.js']);
    const R = ctx.Render;
    const basePal = R.countryPalette({
        countries: [
            { color: [200, 60, 60], confederation: true },      // 0: 邦联共主（红系）
            { color: [50, 120, 210], liege: 0 },                 // 1: 邦联成员（统一盟主红系类似色）
            { color: [40, 150, 200], liege: 0 },                 // 2: 邦联另一成员（应与成员1完全同色）
            { color: [60, 160, 80] },                            // 3: 普通宗主（绿系）
            { color: [50, 120, 210], liege: 3 },                 // 4: 普通附庸（应转宗主绿系）
            { color: [180, 70, 200], liege: 3, protectorate: { suffix: '都护府', label: '都护府' } }, // 5: 边疆都护府（绿系偏浅米白）
            { color: [50, 120, 210], liege: 0, protectorate: { suffix: '总督区', label: '独立总督区' } } // 6: 邦联共主直属都护府（不走邦联成员色）
        ]
    });
    const rgb = (i) => [basePal.country[i * 3], basePal.country[i * 3 + 1], basePal.country[i * 3 + 2]];
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    assert.ok(rgb(1)[0] > rgb(1)[2], '邦联成员国应继承宗主红系类似色而非保留蓝色');
    assert.ok(dist(rgb(1), rgb(0)) >= 20, `邦联成员国应与共主保持明显色彩区分，实际距离=${dist(rgb(1), rgb(0)).toFixed(1)}`);
    assert.deepEqual(rgb(1), rgb(2), '共主邦联内所有非盟主成员国应统一使用相同的同色系颜色');
    assert.deepEqual(Array.from(R.confedMemberColor([200, 60, 60], 1)), Array.from(R.confedMemberColor([200, 60, 60], 99)), 'confedMemberColor 不应随成员 ID 变动');
    assert.ok(rgb(4)[1] > rgb(4)[2], '普通附庸应继承宗主绿系色调而非保留蓝色');
    assert.ok(rgb(5)[1] > rgb(5)[2], '边疆都护府应继承宗主绿系色调而非保留紫色');
    assert.notDeepEqual(rgb(5), rgb(4), '边疆都护府应与普通附庸呈现视觉层次区分');
    // 邦联共主名下都护府（6）应走 vassalColor + 10% 米白，而非 confedMemberColor
    const expectedConfedRgb = Array.from(R.confedMemberColor([200, 60, 60], 6));
    assert.notDeepEqual(rgb(6), expectedConfedRgb, '共主直属远疆都护府不应使用邦联成员配色');
    assert.ok(rgb(6)[0] > rgb(6)[2], '共主直属远疆都护府仍维持宗主红系浅调');
});

test('严格不可重入 Web Locks 下持锁删除/连续删除/改名/保存不会自死锁', async () => {
    const held = new Map();
    const storeState = new Map([['worlds', [
        { key: 'w1', name: '槭湾星', engineVersion: '1', rulesVersion: 1, state: { seed: 1 } },
        { key: 'w2', name: '江西星', engineVersion: '1', rulesVersion: 1, state: { seed: 2 } }
    ]]]);
    const strictLocks = {
        async request(name, optsOrCb, maybeCb) {
            const opts = typeof optsOrCb === 'function' ? { mode: 'exclusive' } : optsOrCb;
            const cb = typeof optsOrCb === 'function' ? optsOrCb : maybeCb;
            const mode = opts?.mode || 'exclusive';
            const st = held.get(name) || { exclusive: false, shared: 0 };
            if (mode === 'exclusive' && (st.exclusive || st.shared > 0)) {
                throw new Error(`DEADLOCK: exclusive lock '${name}' re-entered`);
            }
            if (mode === 'shared' && st.exclusive) {
                throw new Error(`DEADLOCK: shared lock '${name}' blocked by exclusive`);
            }
            if (mode === 'exclusive') st.exclusive = true;
            else st.shared++;
            held.set(name, st);
            try {
                return await cb();
            } finally {
                if (mode === 'exclusive') st.exclusive = false;
                else st.shared = Math.max(0, st.shared - 1);
            }
        }
    };
    const fakeDb = {
        objectStoreNames: { contains: () => true },
        transaction() {
            const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
            let pending = 0;
            let scheduled = false;
            const scheduleComplete = () => {
                if (scheduled) return;
                scheduled = true;
                setTimeout(() => {
                    if (pending === 0) tx.oncomplete?.();
                    else { scheduled = false; scheduleComplete(); }
                }, 0);
            };
            const objStore = {
                get(k) {
                    const req = { result: undefined, onsuccess: null, onerror: null };
                    pending++;
                    queueMicrotask(() => {
                        req.result = storeState.has(k) ? JSON.parse(JSON.stringify(storeState.get(k))) : undefined;
                        try {
                            req.onsuccess?.();
                        } finally {
                            pending--;
                        }
                    });
                    scheduleComplete();
                    return req;
                },
                put(v, k) {
                    storeState.set(k, JSON.parse(JSON.stringify(v)));
                    scheduleComplete();
                    return { onerror: null };
                },
                add(v, k) {
                    storeState.set(k, JSON.parse(JSON.stringify(v)));
                    scheduleComplete();
                    return { onerror: null };
                }
            };
            tx.objectStore = () => objStore;
            return tx;
        }
    };
    const ctx = vm.createContext({
        console,
        Math,
        Promise,
        setTimeout,
        clearTimeout,
        queueMicrotask,
        navigator: { locks: strictLocks },
        indexedDB: {
            open() {
                const req = { result: fakeDb, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
                queueMicrotask(() => req.onsuccess?.());
                return req;
            }
        },
        BuiltinEarth: {
            record: { key: 'earth', builtin: true, name: '地球', state: { seed: 0 } },
            matches: (k) => k === 'earth',
            newSeed: () => 42,
            needsSurvey: () => false,
            survey: (s) => s,
            state: (seed) => ({ seed })
        }
    });
    ctx.window = ctx.self = ctx.globalThis = ctx;
    const filename = path.join(__dirname, '../site/engine/app/world-store.js');
    vm.runInContext(fs.readFileSync(filename, 'utf8'), ctx, { filename });
    await ctx.WorldStore.init();
    // 模拟 setPlanet 持锁更新缩略图后紧接着删星（含普通世界与个人地球），无嵌套死锁
    await ctx.WorldStore.withWorldLock(async () => {
        const list = ctx.WorldStore.list();
        list[1].thumb = 'data:image/jpeg;base64,test';
        list[1].thumbV = 2;
        await ctx.WorldStore.save(list, { lockHeld: true });
    });
    // 模拟删除「槭湾星」
    await ctx.WorldStore.withWorldLock(async () => {
        const list = ctx.WorldStore.list().filter((w) => w.key !== 'w1');
        await ctx.WorldStore.save(list, { lockHeld: true });
    });
    assert.deepEqual(Array.from(ctx.WorldStore.list().map((w) => w.key)), ['earth', 'w2']);
    // 模拟持锁更新地球缩略图后继续删除「江西星」
    await ctx.WorldStore.withWorldLock(async () => {
        const ok = await ctx.WorldStore.saveEarth({ key: 'earth', name: '地球', thumbV: 2, state: { seed: 42 } }, undefined, { lockHeld: true });
        assert.equal(ok, true);
    });
    await ctx.WorldStore.withWorldLock(async () => {
        const list = ctx.WorldStore.list().filter((w) => w.key !== 'w2');
        await ctx.WorldStore.save(list, { lockHeld: true });
    });
    assert.deepEqual(Array.from(ctx.WorldStore.list().map((w) => w.key)), ['earth']);
    // 模拟持锁保存个人地球
    await ctx.WorldStore.withWorldLock(async () => {
        const ok = await ctx.WorldStore.saveEarth({ key: 'earth', name: '地球改', state: { seed: 42 } }, undefined, { lockHeld: true });
        assert.equal(ok, true);
    });
});

test('静态审计：src/ui/parts/main/*.ts 所有 withWorldLocks 回调内保存调用均显式传递 lockHeld', () => {
    const mainDir = path.join(__dirname, '../src/ui/parts/main');
    const files = fs.readdirSync(mainDir).filter((f) => f.endsWith('.ts'));
    for (const file of files) {
        const src = fs.readFileSync(path.join(mainDir, file), 'utf8');
        let idx = 0;
        while ((idx = src.indexOf('withWorldLocks(', idx)) !== -1) {
            const start = src.indexOf('(', idx);
            let depth = 0;
            let end = start;
            for (; end < src.length; end++) {
                const ch = src[end];
                if (ch === '(') depth++;
                else if (ch === ')') {
                    depth--;
                    if (depth === 0) break;
                }
            }
            const block = src.slice(start, end + 1);
            // 排除函数定义本身
            const prefix = src.slice(Math.max(0, idx - 20), idx);
            if (!/\bfunction\s+$/.test(prefix)) {
                for (const m of block.matchAll(/\bstoreSaved\(([^)]*)\)/g)) {
                    assert.match(m[1], /,\s*true\b/, `${file} 内 withWorldLocks 调用了未传 lockHeld 的 storeSaved(${m[1]})`);
                }
                for (const m of block.matchAll(/\bWorldStore\.saveEarth\(([^)]*)\)/g)) {
                    assert.match(m[1], /lockHeld\s*:\s*true/, `${file} 内 withWorldLocks 调用了未传 lockHeld 的 WorldStore.saveEarth(${m[1]})`);
                }
                for (const m of block.matchAll(/\bWorldStore\.save\(([^)]*)\)/g)) {
                    assert.match(m[1], /lockHeld\s*:\s*true/, `${file} 内 withWorldLocks 调用了未传 lockHeld 的 WorldStore.save(${m[1]})`);
                }
            }
            idx = end + 1;
        }
    }
});

test('端到端历史推演正常生成新版政体、跨文化国内省份及远疆建置附庸', () => {
    const run = require('./helpers/geo-run.cjs');
    run.loadEngine();
    const world = run.generate(
        808,
        2,
        { endYear: 3600, era: 2, countries: 24, res: 160 },
        false,
        true
    );
    assert.ok(world.Cv.countries.length > 0);
    assert.ok(world.Cv.provinces.length > 0);
    // 至少有一部分省份获得了新版 tier / roleLabel / holderRole 元数据
    assert.ok(world.Cv.provinces.some((p) => p && typeof p.tier === 'string' && typeof p.roleLabel === 'string'));
    // 终局国家携带 constitution 与 structure/localized formLabel
    assert.ok(world.Cv.countries.some((c) => c && c.constitution && c.formLabel));
    // 任何标为共主邦联的国家，其非都护府直属成员必不少于 4 个（总计 >= 5 国），杜绝 2~3 国误标共主邦联
    for (let i = 0; i < world.Cv.countries.length; i++) {
        const c = world.Cv.countries[i];
        if (!c?.confederation) continue;
        const mCnt = world.Cv.countries.filter((m, mi) => mi !== i && m?.liege === i && !m.protectorate && m.vassalKind !== 'protectorate').length;
        assert.ok(mCnt >= 4, `共主邦联「${c.name}」成员数仅 ${mCnt} 个（不足 4 个非都护府成员）`);
    }
    // 历史事件表中检查是否存在远疆建置或新版政体事件类型（随种子自然演化，不强制必出）
    const evKinds = new Set(world.Hc.Pol.events.map((e) => e.kind));
    assert.ok(evKinds.size > 0);
});
