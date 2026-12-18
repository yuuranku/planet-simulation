/* Shared place-name pools and composition rules for simulation and map editing. */

interface NameComposition {
    roots: string[];
    prefixes?: string[];
    suffixes?: string[];
    auto?: boolean;
    [key: string]: unknown;
}

interface CultureLibraryInput {
    id: string;
    cat?: string;
    subsistence?: string;
    libraryId?: string;
    n?: Record<string, string[]>;
    t?: Record<string, unknown>;
    c?: NameComposition | null;
    [key: string]: unknown;
}

interface NormalizedLibrary extends CultureLibraryInput {
    n: Record<string, string[]>;
    t: Record<string, unknown>;
    c: NameComposition;
}

interface NameLib {
    id: string;
    n: Record<string, string[]>;
    c?: NameComposition | null;
    [key: string]: unknown;
}

interface NameGenConfig {
    cultureSelection?: string[];
    customLibraries?: CultureLibraryInput[];
}

interface NameCulture {
    id: number;
    name: string;
    libraryId?: string;
    subsistence?: string;
}

type NameDraw = (lib: NameLib, key: string, suffixHint?: string) => string;
type NameKind = 'state' | 'prov' | 'city' | 'fort' | 'other';
type NameRng = () => number;

interface NameOpt {
    suffix?: string;
    maxLen?: number;
}

interface NameEndings {
    ends: string[];
    w: number[];
    share: number;
}

interface CultureExtApi {
    preset(lib: CultureLibraryInput): CultureLibraryInput;
    autoComposition(lib: CultureLibraryInput): NameComposition;
    ext(lib: NameLib): { places?: { fort?: string[] } };
}

interface NameGenApi {
    make(lib: NameLib, kind: NameKind, used: Set<string>, rnd: NameRng, opt?: NameOpt): string;
    fort(lib: NameLib, used: Set<string>, rnd: NameRng): string;
    endings(lib: NameLib): NameEndings;
    libraries(cfg: NameGenConfig): NormalizedLibrary[];
    draftLibrary(culture: NameCulture, libs: CultureLibraryInput[], seed: number): CultureLibraryInput;
    drawer(usedNames: Set<string>, nr: NameRng): NameDraw;
    shortDraw(draw: NameDraw, lib: NameLib, key: string, max: number): string;
    languageName(lib: NameLib, draw: NameDraw, used: Set<string>, random: NameRng): string;
}

interface NameGenScope {
    Math?: Math;
    NameGen?: NameGenApi;
    CULTURE_LIBRARIES?: CultureLibraryInput[];
    CultureExt?: CultureExtApi;
    Noise?: { mulberry32(seed: number): NameRng };
}

(function (G: NameGenScope) {
    'use strict';
    function libraries(cfg: NameGenConfig): NormalizedLibrary[] {
        const BUILTIN = G.CULTURE_LIBRARIES || [];
        let chosen = (Array.isArray(cfg.cultureSelection) ? BUILTIN.filter(l => (cfg.cultureSelection as string[]).includes(l.id)) : BUILTIN.slice()).concat(cfg.customLibraries || []);
        {
            const byId = new Map();
            for (const l of chosen)
                byId.set(l.id, l);
            chosen = [...byId.values()];
        } // 改过的内置库（同 id）覆盖原版
        if (!chosen.length)
            chosen = BUILTIN.slice();
        const presetFn = G.CultureExt?.preset;
        if (presetFn)
            chosen = chosen.map(l => presetFn(l)); // 国号后缀预设（改过的内置库：没改过的项也换成预设）
        return chosen.map(l => ({ ...l, n: Object.assign({ states: [], provinces: [], cities: [], mountains: [], rivers: [], lakes: [], seas: [], regions: [] }, l.n || {}), t: Object.assign({ monarchy: ['王国'], empire: ['帝国'], republic: ['共和国'], cityRepublic: ['城邦共和国'], nomadic: ['部族邦联'], chiefdom: ['酋邦'], league: ['氏族联盟'] }, Object.fromEntries(Object.entries(l.t || {}).filter(([k, v]) => k === 'duchy' || !Array.isArray(v) || v.length))), /* 自定义库留空的后缀用默认值（公国留空 = 不设这一级） */ c: l.c && l.c.roots && l.c.roots.length ? l.c : (G.CultureExt as CultureExtApi).autoComposition(l) }));
    }
    function draftLibrary(culture: NameCulture, LIBS: CultureLibraryInput[], seed: number): CultureLibraryInput {
        const known = LIBS.find(l => l.id === culture.libraryId);
        if (!known && culture.libraryId) throw Error('请为文明「' + culture.name + '」重新选择一个启用的文化库。');
        if (known)
            return known;
        // A newly drawn civilization has no historical library. Its stable ID
        // supplies one choice shared by every city, province and country pass.
        const group = LIBS.filter(l => l.cat === (culture.subsistence || 'agrarian'));
        const pool = group.length ? group : LIBS, pick = G.Noise!.mulberry32(seed ^ Math.imul(culture.id, 7919));
        return pool[Math.floor(pick() * pool.length)];
    }
    function drawer(usedNames: Set<string>, nr: NameRng): NameDraw {
        const cursors = new Map();
        return function (lib: NameLib, key: string, suffixHint?: string): string {
            const list = lib.n[key] || [], ck = lib.id + ':' + key;
            let c = cursors.get(ck);
            if (c === undefined) {
                c = Math.floor(nr() * Math.max(1, list.length));
            }
            for (let t = 0; t < list.length; t++) {
                const name = list[(c + t) % list.length];
                if (!usedNames.has(name)) {
                    cursors.set(ck, (c + t + 1) % list.length);
                    usedNames.add(name);
                    return name;
                }
            }
            return makeName(lib, key === 'provinces' ? 'prov' : key === 'states' ? 'state' : key === 'cities' ? 'city' : 'other', usedNames, nr, { suffix: suffixHint || '' });
        };
    }
    function shortDraw(draw: NameDraw, lib: NameLib, key: string, max: number): string {
        let name = '';
        for (let i = 0; i < 12; i++) {
            name = draw(lib, key).replace(/(地区|平原|高原|山地|盆地|河谷|草原|荒原|半岛|海岸|湿地|荒野|峡地|旷原|牧野|林原|戈壁)$/, '');
            if (name.length <= max)
                return name;
        }
        return name.slice(0, max);
    }
    function languageName(lib: NameLib, draw: NameDraw, used: Set<string>, random: NameRng): string {
        for (let i = 0; i < 12; i++) {
            const name = shortDraw(draw, lib, 'regions', 4) + '语';
            if (!used.has(name)) {
                used.add(name);
                return name;
            }
        }
        return makeName(lib, 'other', used, random, { suffix: '语' });
    }
    // ---------- 文化库起名器：库里现成的名字用完后，用该库的前缀、词根、后缀拼出新名字（不出现数字） ----------
    // kind：state 国名 / prov 省名 / city 城名 / fort 关名 / other；省名结尾从该库自己的省名里学
    const fortNameEnding = (name: string): string => /[关堡塞]$/.test(name) ? name : name + '关';
    const fortEndingOf = (lib: NameLib): ((name: string) => string) => { if (!G.CultureExt)
        return fortNameEnding; const f = (G.CultureExt.ext(lib).places || {}).fort || []; const e = f.find(x => x && x.length <= 2); if (!e)
        return fortNameEnding; return (name: string): string => /[关堡塞寨砦城]$/.test(name) || name.endsWith(e) ? name : name + e; }; // 关名后缀取文化库的“要塞”后缀
    function makeFortName(lib: NameLib, used: Set<string>, rnd: NameRng): string {
        const ending = fortEndingOf(lib);
        for (const base of (lib && lib.n && lib.n['cities']) || []) {
            const name = ending(base);
            if (!used.has(name)) {
                used.add(name);
                return name;
            }
        }
        return makeName(lib, 'fort', used, rnd);
    }
    const NG_DIR = ['东', '西', '南', '北', '新', '上', '下', '大', '小', '内', '外', '中'];
    const ngEndCache = new WeakMap<object, NameEndings>();
    function ngEndings(lib: NameLib): NameEndings {
        const key = lib.n?.['provinces'] || lib;
        if (ngEndCache.has(key))
            return ngEndCache.get(key) as NameEndings;
        const list = (lib.n && lib.n['provinces']) || [], cnt = new Map();
        for (const nm of list)
            for (const k of [1, 2])
                if (nm.length > k + 1) {
                    const e = nm.slice(-k);
                    cnt.set(e, (cnt.get(e) || 0) + 1);
                }
        const thr = Math.max(3, list.length * 0.1), ends = [...cnt].filter(([_e, n]) => n >= thr).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length);
        const keep: { e: string; n: number }[] = [];
        for (const [e, n] of ends)
            if (!keep.some(k => k.e.endsWith(e) && k.n >= n * 0.7))
                keep.push({ e, n }); // 两字结尾（牧地）优先于其末字（地）
        let cover = 0;
        for (const nm of list)
            if (keep.some(k => nm.endsWith(k.e)))
                cover++;
        const out = { ends: keep.slice(0, 5).map(k => k.e), w: keep.slice(0, 5).map(k => k.n), share: list.length ? cover / list.length : 0 };
        ngEndCache.set(key, out);
        return out;
    }
    function makeName(lib: NameLib, kind: NameKind, used: Set<string>, rnd: NameRng, opt?: NameOpt): string {
        opt = opt || {};
        const finish = kind === 'fort' ? fortEndingOf(lib) : (name: string): string => name + (opt.suffix || '');
        const C = lib && lib.c && lib.c.roots && lib.c.roots.length ? lib.c : lib && lib.n && (G.CultureExt as CultureExtApi).autoComposition(lib).roots.length ? (G.CultureExt as CultureExtApi).autoComposition(lib) : { roots: ['安', '宁', '岚', '川', '溪', '岱'], prefixes: ['东', '西', '南', '北'], suffixes: ['阳', '平', '和'] };
        const pre = C.prefixes && C.prefixes.length ? C.prefixes : [''], suf = C.suffixes && C.suffixes.length ? C.suffixes : [''];
        const pick = (a: string[]): string => a[Math.floor(rnd() * a.length) % a.length] as string;
        // 自动词根（本库名称对半切出）：是否“单字国名”按本库国名（没有就按城名）的实际长度判断，不按切出来的半截长度
        const refN = C.auto && lib && lib.n ? (lib.n['states'] && lib.n['states'].length ? lib.n['states'] : lib.n['cities'] || []) : null;
        const avg = refN && refN.length ? refN.reduce((s, r) => s + [...r].length, 0) / refN.length - 0.5 : C.roots.reduce((s, r) => s + r.length, 0) / C.roots.length, single = avg < 1.5;
        const maxLen = opt.maxLen || (kind === 'state' ? (single ? 2 : 5) : kind === 'prov' ? (single ? 3 : 6) : single ? 3 : 6);
        const E: NameEndings = kind === 'prov' ? ngEndings(lib) : { ends: [], w: [], share: 0 };
        const ending = () => { if (!E.ends.length || rnd() > Math.max(0.35, E.share))
            return ''; let t = rnd() * E.w.reduce((a, b) => a + b, 0); for (let i = 0; i < E.ends.length; i++) {
            t -= E.w[i];
            if (t <= 0)
                return E.ends[i];
        } return E.ends[0]; };
        const forms = kind === 'state' && single ? [() => pick(C.roots), () => pick(pre) + pick(C.roots), () => pick(C.roots) + pick(suf)]
            : [() => pick(pre) + pick(C.roots), () => pick(C.roots) + pick(suf), () => pick(pre) + pick(C.roots) + pick(suf), () => pick(C.roots) + pick(C.roots), () => pick(C.roots)];
        const add = (w: string): string => { used.add(w); return w; };
        for (let t = 0; t < 400; t++) {
            let w = forms[t % forms.length]();
            if (!w || w.length > maxLen + (t > 200 ? 2 : 0))
                continue;
            if (kind === 'prov') {
                const e = ending();
                if (e && !w.endsWith(e) && !w.endsWith(e[0]))
                    w += e;
            }
            w = finish(w);
            if (!used.has(w))
                return add(w);
        }
        // 自动词根：短组合用尽时先用本库音节拼三段式长名，最后才加方位字
        if (C.auto)
            for (let t = 0; t < 1500; t++) {
                const w = finish(pick(C.roots) + pick(C.roots) + (t & 1 ? pick(suf) : pick(C.roots)));
                if (w.length <= maxLen + 3 && !used.has(w))
                    return add(w);
            }
        // 实在撞名：加方位字或再接一个后缀（仍是该库的音），绝不加数字
        let base = finish(pick(C.roots) + pick(suf));
        for (let t = 0; t < 2000; t++) {
            const w = t < NG_DIR.length * 4 ? NG_DIR[(t + Math.floor(rnd() * NG_DIR.length)) % NG_DIR.length] + base : finish(pick(pre) + pick(C.roots) + pick(suf) + pick(suf));
            if (!used.has(w))
                return add(w);
            if (t % 12 === 11)
                base = finish(pick(C.roots) + pick(C.roots));
        }
        let w = base;
        while (used.has(w))
            w = NG_DIR[Math.floor(rnd() * NG_DIR.length)] + w;
        return add(w);
    }
    G.NameGen = { make: makeName, fort: makeFortName, endings: ngEndings, libraries, draftLibrary, drawer, shortDraw, languageName,
    };
})(typeof self !== 'undefined' ? self : globalThis);
