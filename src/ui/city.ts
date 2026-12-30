/* 地表地点由主地图定位。历史、关塞和地下层等专用视图在这里组织资料和布局。 */
interface Window {
    CITY_LIBRARIES?: any;
    CULTURE_LIBRARIES?: any;
    CultureExt?: any;
}

(function (G: any) {
    'use strict';
    const $ = (id: string): any => document.getElementById(id);
    const TIER: Record<string, string> = { metropolis: '大都会', city: '城市', town: '城镇', site: '聚落' };
    const TYPE: Record<string, string> = { port: '海港', 'island-port': '岛港', 'lake-port': '湖港', 'river-city': '河港', oasis: '绿洲', market: '集镇' };
    const ERA: Record<string, string> = { preindustrial: '前工业时代', industrial: '早期工业时代', tribal: '部落时代', ancient: '古典时代', medieval: '中世纪', 'early-modern': '近代早期', contemporary: '当代' };
    const WONDER_STATE: Record<string, string> = { whole: '完好传世', hurt: '历劫残损', convert: '改作他用', unfinished: '中途未竟', ruin: '沧桑废墟', lost: '传说旧址', build: '兴建之中' };
    let app: any = null, current: any = null, currentFort: any = null, currentWonder: any = null, currentWork: any = null, currentNatural: any = null, currentLocation: { column?: number; row?: number } | null = null, pendingToken = 0;
    // 本文化库的组合词根与街道名（关塞布局页使用）
    function ownNaming(lib: any) {
        const CE = window.CultureExt, nlib = { id: lib.id, n: lib.n || { cities: lib.cities, rivers: lib.rivers, lakes: lib.lakes, mountains: lib.mountains, regions: lib.regions } };
        // 旧规则存档里，没填组合词根的自定义库被推演代入了内置通用字（安、宁、平、川、岚）：城内地名改按本库名称重组
        const legacyGeneric = lib.c && (lib.c.roots || []).join() === '安,宁,平,川,岚' && !(window.CITY_LIBRARIES || {})[lib.id];
        const base = legacyGeneric || !(lib.c && lib.c.roots && lib.c.roots.length) ? (CE ? CE.autoComposition(nlib) : { roots: [] }) : lib.c;
        const comp = { roots: (base.roots || []).slice(), prefixes: (base.prefixes || []).slice(), suffixes: (base.suffixes || []).slice() };
        if (!comp.roots.length)
            comp.roots = (lib.cities || lib.regions || ['无名']).slice(0, 40);
        if (!comp.prefixes.length && !comp.suffixes.length) {
            const a = CE ? CE.autoComposition(nlib) : null;
            comp.suffixes = a && a.suffixes.length ? a.suffixes.slice() : comp.roots.slice();
        }
        // 街道：库里有街道名单就用；内置库用它自带的街名；自定义库没填时，用本库的城名、地区名与词根加“街、路、大街、巷”
        const streets = (builtin?: string[]) => {
            if (lib.streets && lib.streets.length >= 60)
                return lib.streets;
            const out = new Set(lib.streets || []);
            if (builtin && builtin.length)
                builtin.forEach((x) => out.add(x));
            if (out.size < 60) {
                const stems = [...(lib.cities || []), ...(lib.regions || []), ...comp.roots].map(x => String(x).replace(/(城|镇|村|州|府|郡|平原|高原|盆地|地区)$/, '')).filter(Boolean);
                for (const end of ['街', '路', '大街', '巷'])
                    for (const st of stems)
                        out.add(st + end);
            }
            return [...out];
        };
        return { comp, streets };
    }
    // 关塞配方 → 关塞布局页输入
    function preparePayload(p: any, city?: any, idx?: number) {
        if (!p || !p.recipe)
            throw new Error('该地点没有可用的城市配方');
        const lib = p.lib || {}, libs = window.CITY_LIBRARIES || {};
        const sameCat = () => { const all = window.CULTURE_LIBRARIES || []; const b = all.find((l: { id: string; cat: string }) => l.cat === lib.cat && libs[l.id]); return b ? libs[b.id] : libs['realistic-00']; };
        const extra = libs[lib.id] || sameCat() || Object.values(libs)[0];
        const r = p.recipe;
        r.name = city ? city.name : r.name;
        if (r.harbor)
            r.harbor.name = r.name.slice(0, 3) + (r.harbor.kind === 'lake' ? '湖港' : '港');
        const lay = extra.cityLayout;
        r.culture = { ...r.culture, style: lay.architecture, cityLayout: { prototype: lay.prototype, architecture: lay.architecture, monumentTradition: lay.monumentTradition, materials: lay.materials } };
        const fill = <T>(a: T[], b: T[]) => (a && a.length ? a : b);
        // 城内地名只取本文化库：没填组合词根时拆本库名称重组；没填前缀与后缀时用本库名称的后半作后缀——不借用其他库，也不用内置通用字
        const own = ownNaming(lib), comp = own.comp;
        r.naming = { libraryId: lib.id || 'custom', composition: comp };
        const first = comp.roots[0] + (comp.suffixes[0] || '');
        r.namePool = { cities: fill(lib.cities, [first]), rivers: fill(lib.rivers, [comp.roots[0] + '河']), lakes: fill(lib.lakes, [comp.roots[0] + '湖']), mountains: fill(lib.mountains, [comp.roots[0] + '山']), regions: fill(lib.regions, [first]), streets: own.streets(libs[lib.id] && libs[lib.id].streets) };
        // 城内保存的改名
        const saved = idx !== undefined ? app.names['citylocal:' + idx] : null;
        if (saved)
            r.localNames = saved;
        const digest = String(app.worldKey()).replace(/[^\w-]/g, '_');
        return { schema: 'world-atlas-city-map-v1', gridDigest: digest, worldId: 'planet-' + digest, grid: p.grid, recipe: r, siteContext: p.site, ...(p.fortification ? { fortification: p.fortification } : {}) };
    }
    // 城图的布局设定（类型、形制、文化、结构、地形、第几版）按城存进世界存档：第一次生成就记下，下次打开还是这一版
    const townStore = (key: string) => ({
        get: () => { const v = app.names[key]; return v && typeof v === 'object' ? v : null; },
        set: (v: unknown) => { app.setRaw(key, v); },
    });
    // 人口组成：按城所在地区的人口快照（种族、文化、信仰的比例）
    async function townMix(c: { x: number; y: number }) {
        const d = app.data, m = await app.call('probe', { gx: c.x, gy: c.y, season: app.season || 0 });
        const p = m && (m.data || m), groups = p && p.human && p.human.groups;
        if (!groups || !groups.length)
            return { mixNote: '这一带没有人口快照，暂不能推算人口组成。' };
        const total = groups.reduce((a: number, g: { population: number }) => a + g.population, 0) || 1;
        const mix = (field: string, nameOf: (id: number) => string) => {
            const cnt = new Map();
            for (const g of groups)
                cnt.set(g[field], (cnt.get(g[field]) || 0) + g.population);
            return [...cnt].sort((a, b) => b[1] - a[1]).map(([id, n]) => [nameOf(id), n / total]);
        };
        const sp = d.species || [];
        return { mix: {
                species: mix('species', id => (sp[id] && (sp[id].name || sp[id].label)) || '未知'),
                culture: mix('culture', id => groups.find((g: {culture:number;cultureName?:string}) => g.culture === id)?.cultureName || (d.cultures[id] && d.cultures[id].name) || '早期文化'),
                religion: mix('religion', id => groups.find((g: {religion:number;religionName?:string}) => g.religion === id)?.religionName || (d.religions[id] && d.religions[id].name) || '未归属宗教'),
            }, mixNote: `按城所在地区（${p.human.year < 0 ? '公元前' + -p.human.year : p.human.year} 年快照）的人口比例推算。` };
    }
    function fact(label: string, value: unknown, extra?: boolean) { return `<div${extra ? ' class="x"' : ''}><dt>${label}</dt><dd>${value}</dd></div>`; }
    const fmtPop = (n: number) => n >= 1e4 ? (n / 1e4).toFixed(n >= 1e5 ? 0 : 1) + ' 万' : n.toLocaleString('zh-CN');
    function openEmptySite(idx: number) {
        const d = app.data, c = d.cities[idx];
        if (!c)
            return;
        current = idx;
        if (G.TownView && G.TownView.isOpen)
            G.TownView.close();
        const k = c.country >= 0 ? d.countries[c.country] : null, pv = c.prov >= 0 ? d.provinces[c.prov] : null;
        const absorbed = G.FortLifecycle.linked(d.forts || [], idx, Infinity, false);
        const safe = (x: unknown) => String(x ?? '').replace(/[&<>"']/g, v => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[v]);
        const cu = c.civ >= 0 && d.cultures[c.civ] ? d.cultures[c.civ].name : '—', la = c.lang >= 0 && d.languages[c.lang] ? d.languages[c.lang].name : '—', re = c.rel >= 0 && d.religions[c.rel] ? d.religions[c.rel].name : '—';
        const f = (a: string, b: string) => `<div><dt>${a}</dt><dd>${b}</dd></div>`;
        $('cityCard').innerHTML = `<button class="city-x" id="cityCardX" title="关闭"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <p class="city-eyebrow">${safe(['无人聚落', TYPE[c.type], k ? k.name : '无国家统治'].filter(Boolean).join(' · '))}</p><h3 data-name-id="city:${idx}" title="双击改名">${safe(c.name)}</h3>
      <dl class="city-facts">${f('人口', fmtPop(c.pop))}${f('省份', pv ? `<span data-name-id="province:${c.prov}">${safe(pv.name)}</span>` : '—')}${absorbed.map(([fort, st]: any) => f('旧关沿革', `${safe(app.nameOf('fort:' + fort.id, fort.name))} · ${G.HistoryDate.label(fort.year)}建造，${G.HistoryDate.label(st.since)}并入已有聚落`)).join('')}${f('文明', safe(cu))}${f('语言', safe(la))}${f('宗教', safe(re))}</dl>
      <div class="row" style="gap:6px;margin-top:8px"><button class="chip" id="cityZoom">地图定位</button><button class="chip" id="cityFrom">从这里出发</button><button class="chip" id="cityTo">到这里去</button></div>`;
        {
            const el = $('cityCard');
            el.classList.add('has-vig');
            el.style.setProperty('--vig', `url("${new URL('app/ui/vig-city.webp', location.href).href}")`);
        } // 卡头插画
        $('cityCard').hidden = false;
        const zoomTo = () => app.map.flyTo(c.x, c.y, 10);
        zoomTo();
        $('cityCardX').onclick = close;
        $('cityZoom').onclick = zoomTo;
        $('cityFrom').onclick = () => app.routeFromCity && app.routeFromCity(idx, 0);
        $('cityTo').onclick = () => app.routeFromCity && app.routeFromCity(idx, 1);
        app.map.draw();
    }
    // ---------- 关塞布局页（iframe）：世界推演提供关塞输入 ----------
    let frame: HTMLIFrameElement | null = null, frameReady: Promise<void> | null = null;
    function ensureFrame() {
        if (frame)
            return frameReady;
        const box = document.createElement('div');
        box.id = 'cityGenBox';
        box.className = 'citygen-box';
        box.hidden = true;
        box.innerHTML = '<div class="citygen-bar"><b id="cityGenTitle">城市</b><span id="cityGenSub"></span><span class="sp"></span><button class="btn ghost" id="cityGenRegen" title="换一个布局种子重新生成">重新生成</button><button class="btn ghost" id="cityGenLocate">在地图中定位</button><button class="city-x" id="cityGenClose" title="关闭"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><iframe id="cityGenFrame" title="关塞布局"></iframe>';
        frame = box.querySelector<HTMLIFrameElement>('#cityGenFrame')!;
        document.body.appendChild(box);
        const target: HTMLIFrameElement = frame;
        frameReady = new Promise<void>((res,reject) => {
            let done=false;
            const timer=setTimeout(()=>finish(Error('关塞布局加载超时')),45000);
            function finish(error?:unknown) {
                if(done)return;
                done=true; clearTimeout(timer);window.removeEventListener('message',on);
                if(error){box.remove();frame=frameReady=null;reject(error);}
                else res();
            }
            function on(e:MessageEvent) {
                if(e.source===target.contentWindow&&e.origin===location.origin&&e.data?.type==='citygen-ready')finish();
            }
            window.addEventListener('message',on);
            if(G.__modMount)void G.__modNavigate(G.__modMount,'citygen',target).catch(finish);
            else target.src='citygen/index.html?embed=1';
        });
        $('cityGenClose').onclick = close;
        $('cityGenRegen').onclick = () => { const b = frame?.contentWindow?.document.getElementById('regenerate'); if (b)
            b.click(); };
        $('cityGenLocate').onclick = () => { if (currentLocation?.column != null && currentLocation.row != null)
            app.map.flyTo(currentLocation.column, currentLocation.row, 10); };
        return frameReady;
    }
    async function cityLibraries() {
        if (!window.CULTURE_LIBRARIES && G.Home)
            await G.Home.loadBuiltin();
        if (!window.CITY_LIBRARIES)
            await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'city/city-libraries.js?build=180010'; sc.onload = res; sc.onerror = () => rej(new Error('城市词库脚本加载失败')); document.head.appendChild(sc); });
    }
    const targetOrigin = () => location.origin === 'null' ? '*' : location.origin;
    function showFrame(payload: { recipe: { name: string; location: { column: number; row: number } } }, subtitle: string) {
        currentLocation = payload.recipe.location;
        $('cityGenBox').hidden = false;
        document.body.classList.add('city-open');
        $('cityGenTitle').textContent = payload.recipe.name;
        $('cityGenSub').textContent = subtitle;
        app.map.draw();
        frame?.contentWindow?.postMessage({ type: 'planet-city', payload, label: subtitle }, targetOrigin());
    }
    function deepSite(index:number) {
        const atlas=G.DeepMap, layer=atlas.layer;
        const town=layer?.cities[index], snapshot=town && atlas.atDate(town);
        if(!snapshot)return null;
        const c={...town,...snapshot}, cave=layer.kind==='cave';
        const state=c.country>0?layer.countries[c.country-1]:undefined, prov=c.province>0?layer.provinces[c.province-1]:undefined, q=c.y*layer.W+c.x;
        const civ=layer.cultures[c.dominant], fmt=(v:number)=>Math.round(v).toLocaleString('zh-CN');
        const court=atlas.office(index);
        const facts=[
            ['纪年','第 '+atlas.year+' 年'],['人口',fmtPop(c.pop)],['国家',state?.name || '无归属'],
            ['政体',state ? atlas.atDate(state)?.system || '独立聚落' : '独立聚落'],['省份',prov?.name || '无行省'],
            ['地位',c.capital?'首都':prov?.capital===index?'省会':c.type],
            ['统治者',court?.leader || '地方长老'],['王朝',court?.house||'选任'],['军制',court?.system || '地方守备'],['守军',fmt(court?.guard ?? 0)+' 人'],
            ['文明',civ?.name || '未知'],['语言',civ?.language || '未知'],['宗教',civ?.religion || '未知'],
            ['地形',layer.legend[layer.terrain[q]]?.name || '未知'],[cave?'岩床标高':'海深',fmt(cave?layer.height[q]:-layer.height[q])+' 米'],
            ['建城','第 '+town.year+' 年'],['主要食源',c.source],['居住容量',fmt(c.capacity)+' 人'],
            ['本地产粮',fmt(c.food)+' 人年'],['口粮需求',fmt(c.need)+' 人年'],
            ['运入',fmt(c.imports)+' 人年'],['运出',fmt(c.exports)+' 人年'],
            ['建城文明',layer.cultures[c.civ]?.name || '未知'],['主要种族',layer.species[c.species]?.label || '未知'],['文化库',civ?.library || '未知']
        ];
        if(!cave)facts.push(c.aquatic?['居民','水生族群']:['耐压穹顶',fmt(c.domes)+' 座']);
        return {kind:'city',deep:layer.kind,id:index,name:app.nameOf('deep:'+layer.kind+':'+index,c.name),item:c,facts,year:atlas.year,
            x:(c.x+.5)*layer.f,y:(c.y+.5)*layer.f,radius:Math.max(850,Math.sqrt(c.pop)*12)};
    }
    function openDeep(layerKind:string,index:number) {
        if(G.DeepMap.kind!==layerKind)return;
        const site=deepSite(index);
        if(!site)return;
        G.Timeline?.pause();
        G.Person?.hide();
        G.MilitaryMap?.hide();
        G.PoiUI?.closeCard?.();
        close();
        app.map.detail.go(site);
    }
    // 地表实景和专用测绘窗口读取同一份现世资料。主地图外仍由所在视图处理。
    function cityProfile(d: any, idx: number) {
        const c=d.cities[idx];
        const grade = !c.pop ? '无人聚落' : TIER[c.populationTier || c.tier];
        const k = c.country >= 0 ? d.countries[c.country] : null, pv = c.prov >= 0 ? d.provinces[c.prov] : null, role = c.capital !== undefined ? '首都' : c.seat !== undefined ? '省会' : grade || '城镇';
        const wc = (d.wonders || []).find((w: { base: string; city?: number }) => w && w.base === 'city' && w.city === idx);
        const nm = (arr: { name: string }[], i: number) => (i >= 0 && arr && arr[i] ? arr[i].name : '—');
        const facts = [['人口', fmtPop(c.pop)], ['等级', grade || ''], ['国家', k ? k.name : '无国家统治'], ['省份', pv ? pv.name : '—'], ['文明', nm(d.cultures, c.civ)], ['语言', nm(d.languages, c.lang)], ['宗教', nm(d.religions, c.rel)], ['时代', d.stats.endYear ? G.Config.ageLabel(d.stats.endYear) : ERA[d.stats.era] || d.stats.eraLabel || '']];
        if(c.speciesMix?.length) {
            const mix=c.speciesMix.map(([s,n]: [number, number])=>(d.species?.[s]?.label || '未知物种')+' '+n.toLocaleString('zh-CN')+' 人');
            facts.splice(2,0,['居民种族',mix.join('、')]);
        }
        const oldCapital = d.heritage?.find((o: { kind: string; city?: number }) => o.kind === 'capital' && o.city === idx);
        const eyebrowParts = [wc ? (wc.nick || '奇观城') : '', oldCapital ? '古都' : '', role, TYPE[c.type] || '', k ? k.name : '无国家统治'].filter(Boolean);
        if (c.magicCity && eyebrowParts[0] !== c.magicCity.kind) eyebrowParts.unshift(c.magicCity.kind);
        if (c.refuge) eyebrowParts.unshift(({monastery:'白昼隐修城',geothermal:'地热谷城',dome:'冰穹城'} as Record<string, string>)[c.refuge.kind]);
        if (c.treeCity) eyebrowParts.unshift('树中城');
        if (c.ancientPort) {
            const title = c.ancientPort === 'root' ? '世界树根港' : '神陨海峡港';
            eyebrowParts.unshift(title);
            facts.splice(2,0,['港址', title]);
        }
        if (c.magicCity?.legendary) eyebrowParts.unshift("传说方位");
        return {facts,eyebrowParts};
    }
    function wonderProfile(w: any) {
        const stLabel = (G.PoiUI && G.PoiUI.STATE_LABEL && G.PoiUI.STATE_LABEL[w.now]) || WONDER_STATE[w.now] || w.now || '存世';
        const fmtY = (y: number) => G.HistoryDate ? G.HistoryDate.shortLabel(y) : String(y);
        const span = `${fmtY(w.start)} — ${w.done != null ? fmtY(w.done) : '未竟'}`;
        const eyebrowParts = ['奇观', w.form || w.nick || '', stLabel].filter(Boolean);
        const facts = [
            ['形制', w.form || w.nick || '奇观'],
            ['状态', stLabel],
            ['营造国', (w.builder && w.builder.country) || '古国'],
            ['营造年代', span],
            ['尺幅', (() => {
                if (!w.size) return '—';
                const dims: string[] = [];
                if (w.size.w && w.size.d) dims.push(`${w.size.w}×${w.size.d} 米`);
                else if (w.size.w) dims.push(`宽 ${w.size.w} 米`);
                else if (w.size.d) dims.push(`长 ${w.size.d} 米`);
                if (w.size.h) dims.push(`高 ${w.size.h} 米`);
                return dims.length ? dims.join(' · ') : '—';
            })()],
            ['声望', `${w.prestige || 70} / 100`]
        ];
        return {facts,eyebrowParts};
    }
    function inspect(target: { kind: string; id: number | string; segIndex?: number }, year = Infinity) {
        if (Number.isFinite(year) || !app.map.detail.supported || G.TownView?.isOpen) return false;
        G.Person?.hide();
        G.MilitaryMap?.hide();
        G.PoiUI?.closeCard?.();
        return app.map.detail.inspect(target);
    }
    function open(idx: number, extraOpts?: any) {
        if (app.packImportPending) { app.toast('世界存档仍在导入，请稍后打开实景'); return; }
        const d = app.data, c = d && d.cities[idx];
        if (!c) return;
        if (extraOpts?.wonder) {
            if (inspect({kind:'wonder',id:extraOpts.wonder.id},extraOpts.year)) return;
        } else if (!extraOpts?.focus && inspect({kind:'city',id:idx},extraOpts?.year)) return;
        G.Person?.hide();
        G.MilitaryMap?.hide();
        G.PoiUI?.closeCard?.();
        if (c.pop === 0) {
            // 若是从奇观入口进入零人古城，改走独立奇观圣域实景，不退化为无人聚落小卡
            if (extraOpts && extraOpts.wonder) {
                openWonderSite(extraOpts.wonder, Infinity);
                return;
            }
            close();
            openEmptySite(idx);
            return;
        }
        const t0 = performance.now();
        ++pendingToken;
        current = idx;
        currentFort = null;
        currentWonder = null;
        currentWork = null;
        currentNatural = null;
        currentLocation = { column: c.x, row: c.y };
        if ($('cityGenBox'))
            $('cityGenBox').hidden = true;
        if ($('cityCard'))
            $('cityCard').hidden = true;
        const {facts,eyebrowParts} = cityProfile(d,idx);
        // 奇观城本身保持全城总览，仅城内单体奇观聚焦到对应建筑位置
        const focusId = extraOpts && extraOpts.focus && !(extraOpts.wonder && extraOpts.wonder.base === 'city') ? extraOpts.focus : null;
        document.body.classList.add('city-open');
        G.TownView.open({ host: app, idx, t0, eyebrow: eyebrowParts.join(' · '), eyebrowParts, riverPort: c.type === 'river-city' ? TYPE[c.type] : '', title: c.name, facts, population: c.pop,
            focus: focusId, wonderView: !!extraOpts?.wonder,
            store: townStore('town:c:' + idx), tagKey: 'c:' + idx, extra: () => townMix(c),
            onClose: () => { if (current === idx)
                close(); }, onLocate: () => app.map.flyTo(c.x, c.y, 10),
            onRoute: (slot: number) => { close(); if (app.routeFromCity)
                app.routeFromCity(idx, slot); } });
        app.map.draw();
    }
    // 独立奇观实景入口（城外奇观、遗迹/要塞独立奇观、已荒废奇观城）
    function openWonderSite(w: any, year = Infinity) {
        if (app.packImportPending) { app.toast('世界存档仍在导入，请稍后打开实景'); return; }
        if (!w) return;
        if (G.TownView && G.TownView.isOpen) G.TownView.close();
        G.Person?.hide();
        G.MilitaryMap?.hide();
        G.PoiUI?.closeCard?.();
        ++pendingToken;
        current = null;
        currentFort = null;
        currentWonder = w.id;
        currentWork = null;
        currentNatural = null;
        currentLocation = { column: w.x, row: w.y };
        if ($('cityGenBox')) $('cityGenBox').hidden = true;
        if ($('cityCard')) $('cityCard').hidden = true;
        const {facts,eyebrowParts} = wonderProfile(w);
        const dispTitle = app.nameOf('wonder:' + w.id,w.name);
        document.body.classList.add('city-open');
        const wonderStoreKey = Number.isFinite(year) ? `town:w:${w.id}:${year}` : 'town:w:' + w.id;
        G.TownView.open({
            host: app, idx: -1, t0: performance.now(),
            nameId: 'wonder:' + w.id,
            store: townStore(wonderStoreKey),
            tagKey: 'w:' + w.id,
            inputType: 'wonderInput',
            inputArgs: Number.isFinite(year) ? { wonderId: w.id, year } : { wonderId: w.id },
            focus: 'wonder:' + w.id,
            eyebrow: eyebrowParts.join(' · '),
            eyebrowParts,
            title: dispTitle,
            facts,
            onClose: () => { if (currentWonder === w.id) close(); },
            onLocate: () => app.map.flyTo(w.x, w.y, 10)
        });
        app.map.draw();
    }
    function openWonder(w: any, year = Infinity) {
        if (app.packImportPending) { app.toast('世界存档仍在导入，请稍后打开实景'); return; }
        if (!w || inspect({kind:'wonder',id:w.id},year)) return;
        const d = app.data;
        if (w.proto !== "fort-sea" && w.city >= 0 && d && d.cities && d.cities[w.city] && d.cities[w.city].pop > 0 && (!w.host || w.host.kind !== 'wild')) {
            open(w.city, { focus: w.base === 'city' ? null : 'wonder:' + w.id, wonder: w, year });
            return;
        }
        openWonderSite(w, year);
    }
    // 重大工程微观测绘实景入口（全部 22 种重大工程均可打开）
    function openWorkSite(work: any, segIndex = 0, year = Infinity) {
        if (app.packImportPending) { app.toast('世界存档仍在导入，请稍后打开实景'); return; }
        if (!work || inspect({kind:'work',id:work.id,segIndex},year)) return;
        if (work.proto === 'work-railway') {
            const railSegs = Array.isArray(work.segs) ? work.segs : [];
            const leg = railSegs[segIndex] || railSegs[0];
            const idx = Array.isArray(leg?.cities) ? leg.cities.find((i: number) => app.data?.cities?.[i]?.pop > 0) : undefined;
            if (idx != null) open(idx, { focus:'station' });
            return;
        }
        if (G.TownView && G.TownView.isOpen) G.TownView.close();
        G.Person?.hide();
        G.MilitaryMap?.hide();
        G.PoiUI?.closeCard?.();
        ++pendingToken;
        current = null;
        currentFort = null;
        currentWonder = null;
        currentWork = work.id;
        currentNatural = null;
        const segs = Array.isArray(work.segs) ? work.segs : [];
        const safeIdx = segs.length ? Math.max(0, Math.min(segs.length - 1, segIndex | 0)) : 0;
        const seg = segs[safeIdx] || null;
        const fx = (seg && Number.isFinite(seg.x)) ? seg.x : work.x;
        const fy = (seg && Number.isFinite(seg.y)) ? seg.y : work.y;
        currentLocation = { column: fx, row: fy };
        if ($('cityGenBox')) $('cityGenBox').hidden = true;
        if ($('cityCard')) $('cityCard').hidden = true;
        const DW = G.DataWorks || { CATS: {}, BY_ID: {} };
        const cat = DW.CATS[work.cat] || { name: '工程' };
        const proto = DW.BY_ID[work.proto] || { name: work.proto };
        const stLabel = (G.PoiUI && G.PoiUI.STATE_LABEL && G.PoiUI.STATE_LABEL[(seg && seg.now) || work.now]) || work.now || '通畅使用';
        const dispTitle = app.nameOf ? app.nameOf('work:' + work.id, work.name) : work.name;
        const eyebrowParts = ['重大工程', cat.name, proto.name, stLabel].filter(Boolean);
        const facts = [
            ['类别', `${cat.name} · ${proto.name}`],
            ['状态', stLabel],
            ['主修国', (seg && seg.builder && seg.builder.country) || '历代王朝'],
            ['始修年代', seg && seg.start != null && G.HistoryDate ? G.HistoryDate.shortLabel(seg.start) : '—']
        ];
        if (work.geom === 'line' && work.lenKm) facts.push(['总长度', `${work.lenKm.toLocaleString('zh-CN')} km`]);
        if (work.areaKm2) facts.push(['影响范围', `${work.areaKm2.toLocaleString('zh-CN')} km²`]);
        document.body.classList.add('city-open');
        const workStoreKey = Number.isFinite(year) ? `town:wk:${work.id}:s${safeIdx}:${year}` : `town:wk:${work.id}:s${safeIdx}`;
        G.TownView.open({
            host: app, idx: -1, t0: performance.now(),
            nameId: 'work:' + work.id,
            store: townStore(workStoreKey),
            tagKey: `wk:${work.id}:s${safeIdx}`,
            inputType: 'workInput',
            inputArgs: Number.isFinite(year) ? { workId: work.id, segIndex: safeIdx, year } : { workId: work.id, segIndex: safeIdx },
            focus: 'work:' + work.id,
            eyebrow: eyebrowParts.join(' · '),
            eyebrowParts,
            title: dispTitle,
            facts,
            onClose: () => { if (currentWork === work.id) close(); },
            onLocate: () => app.map.flyTo(fx, fy, work.geom === 'line' ? 6.5 : 9.5)
        });
        app.map.draw();
    }
    // 世界地图内连续放大，独立场景入口保留本身的编辑和测绘功能。
    function openNaturalSite(nat: any) {
        if (app.packImportPending) { app.toast('世界存档仍在导入，请稍后打开实景'); return; }
        if (!nat) return;
        const DN0 = G.DataNaturals || { BY_ID: {} };
        const proto0 = DN0.BY_ID[nat.proto];
        if (inspect({kind:'natural',id:nat.id})) return;
        if (!proto0?.hasSiteView) {
            if (G.PoiUI && G.PoiUI.openNatural) G.PoiUI.openNatural(app, nat);
            return;
        }
        if (G.TownView && G.TownView.isOpen) G.TownView.close();
        G.Person?.hide();
        G.MilitaryMap?.hide();
        G.PoiUI?.closeCard?.();
        ++pendingToken;
        current = null;
        currentFort = null;
        currentWonder = null;
        currentWork = null;
        currentNatural = nat.id;
        currentLocation = { column: nat.x, row: nat.y };
        if ($('cityGenBox')) $('cityGenBox').hidden = true;
        if ($('cityCard')) $('cityCard').hidden = true;
        const DN = G.DataNaturals || { CATS: {}, BY_ID: {} };
        const cat = DN.CATS[nat.cat] || { name: '自然胜景' };
        const proto = DN.BY_ID[nat.proto] || { name: nat.proto };
        const dispTitle = app.nameOf ? app.nameOf('natural:' + nat.id, nat.name) : nat.name;
        const m = nat.metrics || {};
        const protoLabel = nat.proto === 'nat-forest' && m.isIce ? '极境冰川' : (proto.name || '自然奇观');
        const eyebrowParts = ['自然胜景', cat.name, protoLabel].filter(Boolean);
        const facts = [
            ['地貌分类', `${cat.name} · ${protoLabel}`],
            ['声望', `${Math.round(nat.prestige || 80)} / 100`]
        ];
        if (m.elev > 0) facts.push(['测绘海拔', `${Math.round(m.elev).toLocaleString('zh-CN')} m`]);
        if (m.drop > 0) facts.push(['落差深度', `${Math.round(m.drop).toLocaleString('zh-CN')} m`]);
        if (m.areaKm2 > 0) facts.push(['测绘面积', `${Math.round(m.areaKm2).toLocaleString('zh-CN')} km²`]);
        document.body.classList.add('city-open');
        G.TownView.open({
            host: app, idx: -1, t0: performance.now(),
            nameId: 'natural:' + nat.id,
            store: townStore('town:nat:' + nat.id),
            tagKey: 'nat:' + nat.id,
            inputType: 'naturalInput',
            inputArgs: { naturalId: nat.id },
            focus: 'natural:' + nat.id,
            eyebrow: eyebrowParts.join(' · '),
            eyebrowParts,
            title: dispTitle,
            facts,
            onClose: () => { if (currentNatural === nat.id) close(); },
            onLocate: () => app.map.flyTo(nat.x, nat.y, 9)
        });
        app.map.draw();
    }
    function lastActiveYear(fort: { statusLog: [number, string][] }, year: number) {
        let result: number | null = null;
        for (let i = 0; i < fort.statusLog.length; i++) {
            const entry = fort.statusLog[i];
            if (entry[0] > year)
                break;
            if (entry[1] !== 'active')
                continue;
            const next = fort.statusLog[i + 1];
            const end = next ? next[0] - 1 : year;
            const value = Math.min(year, end);
            if (value >= entry[0])
                result = value;
        }
        return result;
    }
    function fortCard(fort: any, year: number, token: number) {
        const info = app.fortInfo(fort, year), safe = (x: unknown) => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
        const previous = lastActiveYear(fort, year);
        const box = $('cityCard');
        box.innerHTML = `<button class="city-x" id="cityCardX" title="关闭">×</button><p class="city-eyebrow">关塞沿革</p><h3>${safe(info.title)}</h3><dl class="city-facts">${info.rows.map(([a, b]: [string, string]) => fact(safe(a), safe(b))).join('')}</dl><div class="row" style="flex-wrap:wrap;gap:6px;margin-top:8px"><button class="chip" id="cityZoom">地图定位</button><button class="chip" id="fortPresent">${Number.isFinite(year) ? "查看当年实景" : "查看现状"}</button>${previous !== null ? '<button class="chip" id="fortPrevious">查看撤守前布局</button>' : ''}</div>`;
        box.classList.add('has-vig');
        box.style.setProperty('--vig', `url("${new URL('app/ui/vig-fort.webp', location.href).href}")`);
        box.hidden = false;
        $('cityCardX').onclick = close;
        $('cityZoom').onclick = () => app.map.flyTo(fort.x, fort.y, 10);
        $('fortPresent').onclick = () => { if (token === pendingToken)
            openFort(fort, year, true); };
        if (previous !== null)
            $('fortPrevious').onclick = () => { if (token === pendingToken)
                openFort(fort, previous); };
        app.map.draw();
    }
    async function openFort(fort: any, year = Infinity, showGrounds = false) {
        if (app.packImportPending) { app.toast('世界存档仍在导入，请稍后打开实景'); return; }
        if (Number.isInteger(fort?.refugeIndex)) {
            const idx = fort.refugeIndex, c = app.data.cities[idx];
            if (!c?.pop || c.refuge?.rows?.length !== 12 || Number.isFinite(year)) return;
            const recorded = app.data.forts?.find((f: { x: number; y: number }) => f.x === c.x && f.y === c.y && G.FortLifecycle.at(f, Infinity)?.status === 'active');
            if (recorded) return openFort(recorded);
            if (G.TownView && G.TownView.isOpen) G.TownView.close();
            G.Person?.hide();
            G.MilitaryMap?.hide();
            G.PoiUI?.closeCard?.();
            ++pendingToken;
            current = null;
            currentFort = fort;
            currentWonder = null;
            currentWork = null;
            currentNatural = null;
            currentLocation = {column:c.x, row:c.y};
            if ($('cityGenBox')) $('cityGenBox').hidden = true;
            if ($('cityCard')) $('cityCard').hidden = true;
            document.body.classList.add('city-open');
            const back = () => {
                if (currentFort !== fort) return;
                currentFort = null;
                currentLocation = null;
                document.body.classList.remove('city-open');
                open(idx);
            };
            const wardKey = 'ward:' + idx;
            G.TownView.open({host:app, idx:-1, t0:performance.now(), nameId:wardKey,
                store:townStore('town:' + wardKey), tagKey:wardKey,
                inputType:'fortInput', inputArgs:{fortId:{refugeIndex:idx}},
                eyebrow:c.name + ' · 城内轮守', title:app.nameOf ? app.nameOf(wardKey, '霜晶守望堡') : '霜晶守望堡',
                facts:[['所属聚落', c.name], ['轮守', '本城居民共用越冬补给，不另计人口']],
                onClose:back, onLocate:() => app.map.flyTo(c.x, c.y, 10)});
            app.map.draw();
            return;
        }
        if (inspect({kind:'fort',id:fort.id},year)) return;
        const state = G.FortLifecycle.at(fort, year);
        if (!state) {
            app.toast('该年份关塞尚未建成');
            return;
        }
        if (G.TownView && G.TownView.isOpen)
            G.TownView.close();
        G.PoiUI?.closeAll?.();
        G.Person?.hide();
        G.MilitaryMap?.hide();
        const token = ++pendingToken;
        current = null;
        currentFort = fort;
        currentWonder = null;
        currentWork = null;
        currentNatural = null;
        currentLocation = { column: fort.x, row: fort.y };
        if ($('cityGenBox'))
            $('cityGenBox').hidden = true;
        if ($('cityCard'))
            $('cityCard').hidden = true;
        document.body.classList.remove('city-open');
        if (!showGrounds && (state.status === 'inactive' || state.status === 'abandoned')) {
            fortCard(fort, year, token);
            return;
        }
        // 按所选年份绘制驻守、撤守、废弃或已转为聚落的关塞。
        if (G.TownView) {
            const info = app.fortInfo(fort, year);
            document.body.classList.add('city-open');
            G.TownView.open({ host: app, idx: -1, t0: performance.now(), nameId: 'fort:' + fort.id, store: townStore('town:f:' + fort.id + (Number.isFinite(year) ? ':' + year : '')), tagKey: 'f:' + fort.id,
                inputType: 'fortInput', inputArgs: Number.isFinite(year) ? { fortId: fort.id, year } : { fortId: fort.id },
                eyebrow: ['关塞', G.FortLifecycle.label(fort, year)].filter(Boolean).join(' · '), title: info.title, facts: info.rows,
                onClose: () => { if (currentFort === fort)
                    close(); }, onLocate: () => app.map.flyTo(fort.x, fort.y, 10) });
            app.map.draw();
            return;
        }
        try {
            await ensureFrame();
            if (token !== pendingToken)
                return;
            await cityLibraries();
            if (token !== pendingToken)
                return;
            const request: { fortId: string | number; year?: number } = { fortId: fort.id };
            if (Number.isFinite(year))
                request.year = year;
            const response = await app.call('fortSite', request);
            if (token !== pendingToken)
                return;
            const p = response.data;
            if (!p || !p.fortification)
                throw new Error('该关塞没有可用配方');
            const payload = preparePayload(p);
            if (token !== pendingToken)
                return;
            const m = p.fortification, status = G.FortLifecycle.label(fort, year), subtitle = m.status === 'settlement' ? `${G.HistoryDate.label(m.year)} · ${status} · ${payload.recipe.population.estimate.toLocaleString('zh-CN')} 位居民` : `${G.HistoryDate.label(m.year)} · ${status} · ${m.guards.toLocaleString('zh-CN')} 人驻守`;
            showFrame(payload, subtitle);
        }
        catch (e: unknown) {
            if (token === pendingToken) {
                close();
                app.toast('关塞打开失败：' + (e instanceof Error ? e.message : String(e)));
            }
        }
    }
    function close() {
        ++pendingToken;
        current = null;
        currentFort = null;
        currentWonder = null;
        currentWork = null;
        currentNatural = null;
        currentLocation = null;
        if ($('cityGenBox'))
            $('cityGenBox').hidden = true;
        if ($('cityCard'))
            $('cityCard').hidden = true;
        document.body.classList.remove('city-open');
        if (G.TownView && G.TownView.isOpen)
            G.TownView.close();
        app.map.draw();
    }
    function init(a: any) {
        app = a;
        document.addEventListener('keydown', e => {
            if (e.defaultPrevented || e.isComposing || e.key !== 'Escape') return;
            if ((current !== null || currentFort !== null || currentWonder !== null || currentWork !== null || currentNatural !== null) && !document.querySelector('.name-editor') && !document.body.classList.contains('ev-openTown')) {
                close();
                e.preventDefault();
                e.stopImmediatePropagation();
            }
        });
    }
    G.City = { init, inspect, cityProfile, wonderProfile, townMix, open, deepSite, openDeep, openFort, openWonder, openWorkSite, openNaturalSite, close, get current() { return current; }, refresh() {
        if (!G.TownView || !G.TownView.isOpen) return;
        const h = document.querySelector('#townBox .town-name');
        if (!h) return;
        const syncTitle = (nextName: string) => {
            if (nextName && h.textContent !== nextName) {
                h.textContent = nextName;
                G.TownView.refreshCityName();
            }
        };
        if (current !== null && app.data.cities[current]) {
            syncTitle(app.data.cities[current].name);
        } else if (currentWonder !== null) {
            const w = (app.data.wonders || []).find((x: {id:string|number}) => x.id === currentWonder);
            if (w) syncTitle(app.nameOf ? app.nameOf('wonder:' + w.id, w.name) : w.name);
        } else if (currentWork !== null) {
            const wk = (app.data.works || []).find((x: {id:string|number}) => x.id === currentWork);
            if (wk) syncTitle(app.nameOf ? app.nameOf('work:' + wk.id, wk.name) : wk.name);
        } else if (currentNatural !== null) {
            const nat = (app.data.naturals || []).find((x: {id:string|number}) => x.id === currentNatural);
            if (nat) syncTitle(app.nameOf ? app.nameOf('natural:' + nat.id, nat.name) : nat.name);
        } else if (currentFort !== null) {
            if (Number.isInteger(currentFort.refugeIndex)) {
                const key = 'ward:' + currentFort.refugeIndex;
                syncTitle(app.nameOf ? app.nameOf(key, '霜晶守望堡') : '霜晶守望堡');
            } else {
                const fortId = typeof currentFort === 'object' ? currentFort.id : currentFort;
                const f = (app.data.forts || []).find((x: { id: unknown }) => String(x.id) === String(fortId));
                if (f) syncTitle(app.nameOf ? app.nameOf('fort:' + f.id, f.name) : f.name);
            }
        } else {
            const nid = (h as HTMLElement).dataset?.['nameId'];
            if (nid && app.names?.[nid]) syncTitle(app.names[nid]);
        }
    } };
})(window);
