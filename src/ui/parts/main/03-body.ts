interface Window {
    showSaveFilePicker?: (options?: Record<string, unknown>) => Promise<{
        name: string;
        queryPermission?: (opts: { mode: string }) => Promise<string>;
        requestPermission?: (opts: { mode: string }) => Promise<string>;
        createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void>; abort?(): Promise<void> }>;
    }>;
    showOpenFilePicker?: (options?: Record<string, unknown>) => Promise<Array<{ name: string; getFile(): Promise<File> }>>;
}
    mainDollar('toolCard').addEventListener('click', (e: any) => {
        if (G.Inscribe && G.Inscribe.handleCardClick(e))
            return;
        const season = e.target.closest('[data-departure]');
        if (season && seasonalRouteMain()) {
            tools.departureMonth = Number(season.dataset.departure);
            if (tools.route.every(Boolean)) runRoute();
            else updateToolCard();
            return;
        }
        const md = e.target.closest('[data-mode]');
        if (md) {
            tools.mode = md.dataset.mode;
            if (tools.route.every(Boolean))
                runRoute();
            else
                updateToolCard();
            return;
        }
        const pk = e.target.closest('[data-pick]');
        if (pk) {
            tools.pick = tools.pick === +pk.dataset.pick ? -1 : +pk.dataset.pick;
            updateToolCard();
            return;
        }
        const uv = e.target.closest('[data-unvia]');
        if (uv) {
            const slot = +uv.dataset.unvia;
            tools.route.splice(slot, 1);
            if (tools.pick === slot) tools.pick = -1;
            else if (tools.pick > slot) tools.pick--;
            invalidateRoute();
            updateToolCard();
            map.draw();
            if (tools.route.every(Boolean))
                runRoute();
            return;
        }
        const t = e.target.closest('[data-tc]');
        if (t) {
            if (t.dataset.tc === 'clear') {
                tools.route = [null, null];
                invalidateRoute();
                tools.pick = -1;
                tools.measure = [];
            }
            if (t.dataset.tc === 'via') {
                tools.route.splice(tools.route.length - 1, 0, null);
                tools.pick = tools.route.length - 2;
                invalidateRoute();
            }
            if (t.dataset.tc === 'swap') {
                tools.route.reverse();
                if (tools.pick >= 0) tools.pick = tools.route.length - 1 - tools.pick;
                invalidateRoute();
                if (tools.route.every(Boolean)) {
                    runRoute();
                    return;
                }
            }
            if (t.dataset.tc === 'undo')
                tools.measure.pop();
            updateToolCard();
            map.draw();
        }
        const del = e.target.closest('[data-del]');
        if (del) {
            tools.markers.splice(+del.dataset.del, 1);
            saveMarkers();
            updateToolCard();
            map.draw();
        }
        const go = e.target.closest('[data-go]');
        if (go) {
            const m = tools.markers[+go.dataset.go];
            map.flyTo(m.x, m.y, 6);
        }
    });
    mainDollar('toolCard').addEventListener('change', (e: any) => {
        const i = e.target.dataset.slot;
        if (i === undefined)
            return;
        const v = e.target.value.trim(), cities = routeCitiesMain();
        const ci = cities.findIndex(c => c.name === v && routeCityExistsMain(c));
        if (ci < 0) {
            tools.route[+i] = null;
            invalidateRoute();
            updateToolCard();
            map.draw();
            if (v)
                toastMain('没有找到「' + v + '」，请从下拉中选择或在地图上点选');
            return;
        }
        const c = cities[ci];
        tools.route[+i] = { x: c.x, y: c.y, n: c.name, city: ci };
        invalidateRoute();
        updateToolCard();
        map.draw();
        if (tools.route.every(Boolean))
            runRoute();
    });
    mainDollar('toolCard').addEventListener('input', (e: any) => {
        if (G.Inscribe && G.Inscribe.handleCardInput(e))
            return;
        const i = e.target.dataset.mk; if (i !== undefined) {
        tools.markers[+i].n = e.target.value;
        saveMarkers();
        map.draw();
    } });
    mainDollar('toolCard').addEventListener('change', (e: any) => {
        if (G.Inscribe && e.target.dataset.insProp && G.Inscribe.handleCardInput(e))
            return;
    });
    function saveMarkers() { saveWorld(); }
    function loadMarkers() { tools.markers = recordOf(G.Config.encode(appMain.state))?.markers || []; }
    appMain.drawTools = (c: any, mv: any, ks: any) => {
        const d = appMain.data;
        if (!d) return;
        const W = d.W;
        const line = (pts: any, color: any, width: any, dash?: any) => {
            if (pts.length < 2)
                return;
            const path: any = new Path2D();
            G.MapView.traceLine(path, pts.flat(), W);
            c.save();
            for (const k of mv.lineCopies(path.west, path.east)) {
                const v = mv.view, scale = v.s * mv.dpr;
                c.setTransform(scale, 0, 0, scale, (v.x + k * W * v.s) * mv.dpr, v.y * mv.dpr);
                c.setLineDash(dash ? dash.map((n: number) => n / v.s) : []);
                c.lineWidth = (width + 3) / v.s;
                c.strokeStyle = 'rgba(255,255,255,.85)';
                c.stroke(path);
                c.lineWidth = width / v.s;
                c.strokeStyle = color;
                c.stroke(path);
            }
            c.restore();
        };
        const dot = (x: number, y: number, color: string, label?: string) => {
            for (const k of ks) {
                const [sx, sy] = mv.toScreen(x + k * W, y);
                c.beginPath();
                c.arc(sx, sy, 6, 0, 7);
                c.fillStyle = color;
                c.fill();
                c.lineWidth = 2;
                c.strokeStyle = '#fff';
                c.stroke();
                if (label) {
                    c.font = '600 12px sans-serif';
                    c.textAlign = 'left';
                    c.textBaseline = 'middle';
                    c.lineWidth = 3;
                    c.strokeStyle = '#fff';
                    c.strokeText(label, sx + 10, sy);
                    c.fillStyle = '#1f2933';
                    c.fillText(label, sx + 10, sy);
                }
            }
        };
        const routeOn = !(G.Timeline && G.Timeline.on) || (seasonalRouteMain() && appMain.tool === 'route');
        if (routeOn && tools.routeRes && tools.routeRes.pts) {
            const a = tools.routeRes.pts, pts = [];
            for (let i = 0; i < a.length; i += 2)
                pts.push([a[i], a[i + 1]]);
            line(pts, '#1a73e8', 3.5);
        }
        if (routeOn)
            tools.route.forEach((p: any, i: any) => { if (!p)
                return; const lastI = tools.route.length - 1; dot(p.x, p.y, i === 0 ? '#188038' : i === lastI ? '#d93025' : '#f29900', i === 0 ? '起点 ' + p.n : i === lastI ? '终点 ' + p.n : '途经 ' + p.n); });
        if (tools.measure.length) {
            const m = tools.measure;
            const all: number[][] = [];
            for (let i = 1; i < m.length; i++) {
                const seg = gcPath(m[i - 1], m[i]);
                if (!seg.length) continue;
                let shift = 0;
                if (all.length) {
                    const prevX = all[all.length - 1][0];
                    shift = Math.round((prevX - seg[0][0]) / W) * W;
                }
                for (let j = all.length ? 1 : 0; j < seg.length; j++)
                    all.push([seg[j][0] + shift, seg[j][1]]);
            }
            if (all.length)
                line(all, '#e8710a', 2.2, [7, 5]);
            let acc = 0;
            m.forEach((p: any, i: any) => { if (i)
                acc += gc(m[i - 1], p); dot(p[0], p[1], '#e8710a', i ? Math.round(acc).toLocaleString() + ' km' : ''); });
        }
        if (G.Inscribe)
            G.Inscribe.drawOverlay(c, mv, ks);
        if (!G.Evidence)
            for (const mk of tools.markers)
                for (const k of ks) { // 有标签系统时，标记由它画成图钉
                    const [sx, sy] = mv.toScreen(mk.x + k * W, mk.y);
                    c.beginPath();
                    c.moveTo(sx, sy);
                    c.bezierCurveTo(sx - 9, sy - 12, sx - 9, sy - 24, sx, sy - 24);
                    c.bezierCurveTo(sx + 9, sy - 24, sx + 9, sy - 12, sx, sy);
                    c.fillStyle = '#d93025';
                    c.fill();
                    c.beginPath();
                    c.arc(sx, sy - 17, 3.2, 0, 7);
                    c.fillStyle = '#fff';
                    c.fill();
                    c.font = '600 12px sans-serif';
                    c.textAlign = 'center';
                    c.textBaseline = 'bottom';
                    c.lineWidth = 3;
                    c.strokeStyle = '#fff';
                    c.strokeText(mk.n, sx, sy - 27);
                    c.fillStyle = '#1f2933';
                    c.fillText(mk.n, sx, sy - 27);
                }
        if (appMain.highlight) {
            const t = (performance.now() - appMain.highlight.t) / 1000;
            if (t < 2.6)
                for (const k of ks) {
                    const [sx, sy] = mv.toScreen(appMain.highlight.x + k * W, appMain.highlight.y);
                    c.beginPath();
                    c.arc(sx, sy, 8 + (t % 0.9) * 26, 0, 7);
                    c.strokeStyle = `rgba(26,115,232,${1 - (t % 0.9) / 0.9})`;
                    c.lineWidth = 2.5;
                    c.stroke();
                }
        }
    };
    document.addEventListener('keydown', (e: any) => {
        if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
        const activeEl = document.activeElement as HTMLElement | null;
        if (activeEl && (activeEl.isContentEditable || activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT')) return;
        if (document.querySelector('dialog[open]') || G.Studio?.isOpen) return;
        const rollDlg = document.getElementById('rollDialog');
        if (rollDlg && !rollDlg.hidden) {
            rollDlg.hidden = true;
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
        }
        for (const id of ['wonderListsModal', 'personPanel', 'wizard', 'libDesk']) {
            const el = document.getElementById(id);
            if (el && !el.hidden) return;
        }
        if (document.body.classList.contains('city-open')) return;
        if (appMain.tool) {
            setTool(appMain.tool);
            e.preventDefault();
        }
    });
    // ---------- 悬浮信息 ----------
    // 悬浮信息显示哪些内容：默认跟随当前专题图，只显示该专题相关的几项；可在「悬浮信息」面板里按专题自定义（本机记住）
    const TIP_FIELDS = [
        ['distribution', '地区分布', '生态'], ['resources', '地区资源产出', '生态'], ['rock', '基岩与覆盖', '地质'], ['minerals', '矿床与品位', '地质'], ['mineralTrade', '国家矿产供应', '政治'], ['hazards', '自然危险频度', '地质'],
        ['marine', '海域与渔场', '水文'], ['port', '天然港址', '水文'], ['regime', '河段节律', '水文'], ['aquifer', '地下水', '水文'],
        ['coord', '经纬度', '位置'], ['landform', '地貌', '地理'], ['elev', '海拔 / 水深', '地理'], ['basin', '流域终点', '地理'], ['flow', '全年估计流量', '地理'], ['frost', '冻土潜势', '地理'], ['plate', '板块构造', '地理'],
        ['koppen', '气候类型', '气候'], ['climateLimits', '气候分类依据', '气候'], ['localRunoff', '本地产流', '水文'], ['tann', '年均气温', '气候'], ['pann', '年降水', '气候'], ['sst', '海表气温', '气候'], ['seaice', '海冰', '气候'],
        ['season', '季节气温与降水', '季节'], ['wind', '气压与风', '季节'], ['monsoon', '季风分量（相对年均风）', '季节'], ['current', '洋流热量与流向', '季节'],
        ['biome', '生物群系', '生态'], ['veg', '植被覆盖', '生态'], ['soil', '土壤', '生态'], ['soilfert', '土壤肥力', '生态'], ['soilph', '酸碱度', '生态'], ['soildepth', '土层厚度', '生态'], ['stress', '季节水热胁迫', '生态'], ['agri', '农业潜力', '生态'], ['hab', '宜居度', '生态'],
        ['pop', '人口密度', '人口'], ['food', '粮食供需', '人口'], ['speciesMix', '种族构成', '人口'], ['fortGuard', '要塞驻守', '人口'],
        ['culture', '文明', '文化'], ['cultureMix', '文化构成', '文化'], ['language', '语言', '文化'], ['religion', '宗教', '文化'], ['religionMix', '信仰构成', '文化'],
        ['province', '省份 / 部众 / 羁縻', '政治'], ['nominal', '名义宣称', '政治'], ['identity', '国家档案', '政治'], ['polity', '政体与盟约', '政治'], ['admin', '行政制度与政府', '政治'], ['ideas', '思潮与国力', '政治'], ['ruler', '在位君主', '政治'], ['govern', '实际治理', '政治'], ['dejure', '法理头衔', '政治']
    ];
    const TIP_LABEL = Object.fromEntries(TIP_FIELDS.map(([k, n]: any) => [k, n]));
    const TIP_DEFAULT: any = {
        magic: ['coord', 'elev'],
        ocean: ['coord', 'marine', 'port', 'current', 'wind', 'hazards', 'elev'],
        geology: ['coord', 'rock', 'elev'],
        hazard: ['coord', 'hazards', 'rock', 'marine', 'elev'],
        regime: ['coord', 'regime', 'aquifer', 'flow', 'basin', 'elev'],
        terrain: ['coord', 'elev', 'flow', 'regime', 'frost', 'marine', 'port'], compo: ['coord', 'landform', 'resources', 'elev', 'flow', 'regime', 'marine', 'biome', 'veg', 'koppen', 'tann', 'pann', 'province', 'culture', 'religion', 'pop'], koppen: ['coord', 'koppen', 'climateLimits', 'tann', 'pann', 'sst', 'seaice'], biome: ['coord', 'biome', 'veg', 'koppen', 'soil'], soil: ['coord', 'soil', 'soilfert', 'soilph', 'soildepth', 'stress', 'agri', 'koppen', 'elev'],
        basin: ['coord', 'basin', 'flow', 'localRunoff', 'pann', 'elev'], agri: ['coord', 'agri', 'resources', 'soil', 'soilfert', 'stress', 'koppen', 'pann'], habit: ['coord', 'hab', 'agri', 'stress', 'tann', 'pann'], veg: ['coord', 'veg', 'biome', 'stress', 'pann'],
        pop: ['coord', 'pop', 'food'], species: ['coord', 'distribution'], resources: ['coord', 'distribution', 'minerals', 'mineralTrade'], culture: ['coord', 'culture', 'cultureMix'], language: ['coord', 'language', 'culture'],
        religion: ['coord', 'religion', 'religionMix'], country: ['coord', 'province', 'identity', 'polity', 'mineralTrade', 'admin', 'ruler'], govern: ['coord', 'govern', 'polity'], system: ['coord', 'admin', 'polity'],
        province: ['coord', 'province', 'govern'], dejure: ['coord', 'dejure', 'province'], poi: ['coord', 'province', 'religion', 'culture'], heritage: ['coord', 'province', 'religion', 'culture'], sprecip: ['coord', 'season', 'wind', 'monsoon'], stemp: ['coord', 'season', 'wind', 'current'], smonsoon: ['coord', 'monsoon', 'wind', 'season'], scurrent: ['coord', 'current', 'season', 'wind'], plates: ['coord', 'plate', 'elev']
    };
    // 历史地图另有一套：按当年的国家、法理、文明……分组，每个历史图层默认只显示两三项
    const TL_TIP_FIELDS = [
        ['trade', '跨国贸易', '政治'],
        ['polity', '国家与宗藩', '政治'], ['mineralTrade', '国家矿产供应', '政治'], ['province', '省份', '政治'], ['admin', '行政制度', '政治'], ['army', '军制', '政治'], ['dejure', '法理头衔', '政治'],
        ['stage', '发展阶段', '文化'], ['ideas', '思潮', '文化'], ['culture', '文明', '文化'], ['religion', '宗教', '文化'],
        ['density', '人口与密度', '人口'], ['pop', '人口记录', '人口'], ['speciesMix', '种族构成', '人口'], ['cultureMix', '文化构成', '人口'], ['religionMix', '信仰构成', '人口'], ['traits', '种族与文化词条', '人口'], ['exchange', '交流与迁徙', '人口'], ['food', '粮食供需（终年）', '人口'],
        ['disaster', '灾害与气候', '地理'], ['city', '主要城市', '位置'], ['today', '如今归属', '位置'], ['coord', '经纬度', '位置'], ['elev', '海拔', '地理'], ['koppen', '气候类型', '地理']
    ];
    const TL_TIP_LABEL = Object.fromEntries(TL_TIP_FIELDS.map(([k, n]: any) => [k, n]));
    const TL_TIP_DEFAULT: Record<string, string[]> = { 'tl-trade': ['trade'], 'tl-disaster': ['disaster', 'polity'], 'tl-alliance': ['polity'], 'tl-state': ['polity', 'mineralTrade', 'city'], 'tl-prov': ['polity', 'province'], 'tl-dejure': ['dejure', 'polity'], 'tl-sys': ['polity', 'admin'], 'tl-army': ['polity', 'mineralTrade', 'army'], 'tl-stage': ['stage', 'ideas'], 'tl-pop': ['density', 'city'], 'tl-culture': ['culture', 'cultureMix'], 'tl-religion': ['religion', 'religionMix'] };
    const TL_LAYER_NAME: Record<string, string> = { trade: '跨国贸易', disaster: '灾害与气候', state: '国家', alliance: '同盟', prov: '省份', dejure: '法理', sys: '制度', army: '军制', stage: '思潮', pop: '人口', culture: '文明', religion: '宗教' };
    const histTip = () => !!(G.Timeline && G.Timeline.on);
    const tipList = () => histTip() ? TL_TIP_FIELDS : TIP_FIELDS, tipLabel = () => histTip() ? TL_TIP_LABEL : TIP_LABEL, tipDefaults = (t: any) => (histTip() ? TL_TIP_DEFAULT : TIP_DEFAULT)[t] || [];
    const TIP_KEY = 'planet-tip-fields';
    let tipCustom: any = (() => { try {
        const o = JSON.parse(localStorage.getItem(TIP_KEY) || '{}');
        return o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    }
    catch {
        return {};
    } })();
    const tipTopic = () => histTip() ? 'tl-' + (G.Timeline.layer || 'state') :
        G.DeepMap.layer ? G.DeepMap.topic : appMain.topic() === 'basin' && appMain.basinMode === 'regime' ? 'regime' : appMain.topic();
    const tipTopicName = (t: string) => t === 'regime' ? '水文节律与地下水' : t.startsWith('tl-') ? '历史地图 · ' + (TL_LAYER_NAME[t.slice(3)] || '') : t === 'season' ? '季节' : TOPIC_NAME[t] || t;
    function tipFields() {
        const t = tipTopic(), c = tipCustom[t], L = tipLabel();
        const fields = new Set(Array.isArray(c) ? c.filter((k: string) => L[k]) : tipDefaults(t).length ? tipDefaults(t) : ['coord', 'elev']);
        if (t === 'species' && fields.delete('speciesMix')) fields.add('distribution');
        return fields;
    }
    function saveTipCustom() { try {
        localStorage.setItem(TIP_KEY, JSON.stringify(tipCustom));
    }
    catch { /* */ } }
    function geoTipRowsMain(g: GeoProbe, lake: boolean, land: boolean, put: (key: string, ...rows: [string, string][]) => void): void {
        const a = G.GeoAtlas;
        const pct = (v: number) => Math.round(v / 2.55) + '%';
        const months = (bits: number): string => !bits ? '无' : bits === 4095 ? '全年' :
            Array.from({ length: 12 }, (_, i) => i + 1).filter(m => bits & (1 << (m - 1))).join('、') + '月';
        const source = { procedural: '程序构造', surveyed: '实测板界约束推断', hypothetical: '假说构造推断',
            geomorphic: '地貌推断', minimal: '背景推断' };
        const cover = ['冲积', '风成黄土', '火山灰', '盐壳'].filter((_, i) => g.regolith & (1 << i));
        if (g.arcaneAlt) cover.push(['', '魔晶', '星陨秘银', '禁魔默石', '古兽骨髓矿'][g.arcaneAlt]);
        const terrain = appMain.state?.earthReference ? '内置地球高程' : appMain.state?.terrainInput ? '导入底图' :
            appMain.state?.creation ? '创作地形' : '程序生成';
        put('rock', ['基底岩性', a.rockName[g.rock] + (g.manualRock ? ' · 手绘' : ' · 推演')],
            ['覆盖与改造', cover.join('、') || '无'], ['地形来源', terrain], ['构造依据', source[g.tectonicMode]]);
        if (appMain.topic() === 'resources' && !appMain.geoView().balanceLayer) for (const r of g.resources) {
            const depth = ['地表露头', '浅井', '深井', '超深层'][r.depthClass];
            put('minerals', [a.resources[r.key], (r.manual ? '手绘' : '推演') + ' · ' + (depth ? depth + ' · 品位 ' : '成矿潜势 ') + pct(r.grade) +
                ' · 矿床规模 ' + r.reserveClass + ' 级' + (r.unassigned ? ' · 未开发（无所属地区）' : '')]);
        }
        if (lake) put('marine', ['水体', '内陆湖泊']);
        else if (!land && g.marineClass) {
            put('marine', ['海域', a.seaName[g.marineClass]], ['渔业生产力', g.productivity + ' / 15'],
                [SEASONS[appMain.season] + '上升流', pct(g.upwSeason[appMain.season])], ['封冻期', months(g.iceMonthMask)]);
        }
        if (g.portScore) put('port', ['港址适宜度', pct(g.portScore)]);
        if (g.regime) {
            put('regime', ['河段', a.riverName[g.regime]], ['积雪融水', Math.round(100 * g.meltShare) + '%'],
                ['冲淤潜势', pct(g.sedimentLoad)], ['通水期', months(g.openMonthMask)], ['河冰期', months(g.riverIceMask)]);
        }
        if (land && !lake && g.aquiferClass) {
            const depth = ['未定', '小于 5 米', '5–20 米', '20–80 米', '超过 80 米'][g.gwDepthClass];
            put('aquifer', ['含水层', a.aquiferName[g.aquiferClass]], ['地下水埋深', depth],
                ['补给 / 盐度风险', pct(g.gwRecharge) + ' / ' + pct(g.gwSalinity)]);
        }
        const selected = appMain.topic() === 'hazard' ? appMain.hazard : 'all';
        const ranked = (Object.keys(g.hazard) as HazardKey[]).filter(k => k !== 'arcane' || appMain.data.magic)
            .sort((x, y) => g.hazard[y] - g.hazard[x]);
        if (selected !== 'all') {
            const key = ranked.find(k => k === selected);
            if (key) put('hazards', [a.hazards[key] + '危险度', pct(g.hazard[key])]);
        } else {
            const limit = appMain.topic() === 'ocean' ? 2 : ranked.length;
            for (let i = 0; i < limit; i += 2)
                put('hazards', [i ? ' ' : '自然危险度', ranked.slice(i, i + 2).map(k => a.hazards[k] + ' ' + pct(g.hazard[k])).join(' · ')]);
        }
    }
    type LocalProductionMain = Omit<ProductionRanking['rows'][number], 'country' | 'share'> &
        {id:string; output:number; quantity:number; reason?:string};
    function productionTipMain(item: ResourceItem, current: LocalProductionMain | undefined,
        amount: (n: number) => string): [string, string][] {
        const stock = (n: number) => amount(n) + ' ' + item.unit;
        const annual = (n: number) => stock(n) + '/年';
        const rows: [string, string][] = [[item.label + ' · 本区年产', annual(current?.quantity ?? 0)]];
        if (current?.reserve !== undefined) {
            rows.push(['年初储量', stock(current.reserve)]);
            if (current.initialReserve !== undefined) rows.push(['储量上限', stock(current.initialReserve)]);
            if (current.regeneration !== undefined) rows.push(['年恢复量', annual(current.regeneration)]);
        }
        if (current?.mined !== undefined) {
            rows.push(['采矿年产', annual(current.mined)], ['其他来源年产', annual(Math.max(0,current.quantity-current.mined))]);
        }
        if (current?.capacity !== undefined) {
            rows.push([current.mined === undefined ? '满开发年产能' : '其他来源年产能', annual(current.capacity)]);
        }
        if (current?.reserve === undefined) {
            const rate = current?.output ?? 0;
            rows.push(['本地产出指数', amount(rate) + '%'], ['每千人预计年产', annual(ResourceRules.annual(item,rate,1000))]);
        }
        return rows;
    }
    function quantityMain(v: number) {
        return v > 0 && v < 0.01 ? '<0.01' : v.toLocaleString('zh-CN', { maximumFractionDigits: 2 });
    }
    function shareMain(v: number | null) {
        if (v === null) return '无需求';
        if (v > 0 && v < 0.001) return '<0.1%';
        if (v < 1 && v > 0.999) return '>99.9%';
        return (100 * v).toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + '%';
    }
    function regionUseRowsMain(
        use: NonNullable<ReturnType<typeof regionUseWor>>,
        balance: BalanceDetail | null | undefined,
        put: (key: string, ...rows: [string, string][]) => void
    ) {
        const topic = appMain.topic();
        const demand = topic === 'resources' && resourceLayer === 'needs' ? balance?.id : '';
        if (topic === 'basin' || topic === 'regime' || demand === 'water') {
            const key = demand === 'water' ? 'distribution' : 'flow';
            if (use.drinking !== undefined) {
                put(key, ['全区民用取水上限', quantityMain(use.drinking) + ' m³/日']);
                if (use.drinking && use.wellFraction !== undefined)
                    put(key, ['河湖 / 泉井', shareMain(1 - use.wellFraction) + ' / ' + shareMain(use.wellFraction)]);
            }
            if (!demand && use.productionRel !== undefined) put(key, ['矿区供水可靠度', shareMain(use.productionRel)]);
        }
        if (topic === 'agri' && use.cultivated !== undefined && use.irrigated !== undefined)
            put('agri', ['耕地占全区陆地', shareMain(use.cultivated)], ['其中获补灌', use.cultivated ? shareMain(use.irrigated / use.cultivated) : '无耕地']);
        if ((topic === 'agri' || topic === 'basin' || topic === 'regime') && use.irrigationUsed !== undefined)
            put(topic === 'agri' ? 'agri' : 'flow', ['全区补灌用水', quantityMain(use.irrigationUsed) + ' m³/s']);
        if (topic === 'veg' && use.forest !== undefined && use.pasture !== undefined) {
            put('veg', ['全区林地 / 牧地', shareMain(use.forest) + ' / ' + shareMain(use.pasture)]);
            if (use.forest && use.forestMaturity !== undefined) put('veg', ['林木存量占自然上限', shareMain(use.forestMaturity)]);
        }
        if (use.relief && (topic === 'pop' || (demand === 'food' && balanceTrade !== 'before')))
            put(topic === 'pop' ? 'food' : 'distribution', ['本区应急口粮', quantityMain(use.relief) + ' 人年粮']);
        if (demand === 'fuel' && balanceTrade !== 'before' && use.fuelDemand && use.furnace !== undefined)
            put('distribution', ['炉料备妥 / 所需', quantityMain(use.furnace) + ' / ' + quantityMain(use.fuelDemand) + ' 点/年']);
    }
    // 每一项只在该处有意义时给出行；没有的就不显示
    function tipRows(p: any, d: any) {
        const number=(n: number)=>Math.round(n).toLocaleString('zh-CN');
        const F: Record<string, (string | number)[][]> = {}, put = (k: string, ...r: (string | number)[][]) => { if (r.length)
            (F[k] || (F[k] = [])).push(...r); };
        const nm = (kind: string, i: number, o: {name: string}) => appMain.nameOf ? appMain.nameOf(kind + ':' + i, o.name) : o.name;
        if (p.lake)
            put('elev', ['湖面海拔', p.elev + ' m'], ['湖深', p.lakeDepth + ' m']);
        else
            put('elev', [p.land ? '海拔' : '水深', Math.abs(p.elev) + ' m']);
        if (p.basinOutlet) {
            const { kind, lat, lon } = p.basinOutlet;
            const geo = G.Studio?.terrainPreview || d, name = outletType[kind];
            const basin = geo.basins[p.basin - 1];
            put('basin', ...(basin ? [['流域', basinLabel(geo, p.basin)], ['汇水面积', basin.areaKm2.toLocaleString() + ' km²']] : []), ['流域终点', `${name} · ${Math.abs(lat).toFixed(2)}°${lat >= 0 ? 'N' : 'S'} ${Math.abs(lon).toFixed(2)}°${lon >= 0 ? 'E' : 'W'}`]);
        }
        if (p.land && G.CompoMap && p.gx !== undefined) {
            const lf = G.CompoMap.landformAt(p.gx, p.gy);
            if (lf)
                put('landform', ['地貌', lf[0] + ' · ' + lf[1]]);
        }
        const plate = d.plates[p.plate];
        if (plate)
            put('plate', ...(appMain.topic() === 'plates' ? [] : [['所属板块', plate.name]]), ['板块类型', plate.continental ? '大陆板块' : '大洋板块'], ['运动速度', plate.speed.toFixed(1) + ' cm/年']);
        else
            put('plate', ['板块构造', '导入图纸只定义了地形']);
        if (d.info.geologyStatus === 'hypothetical')
            put('plate', ['构造来源', '依据导入地形生成的假想板块']);
        put('season', ['季节', SEASONS[appMain.season]], [p.land || p.lake ? '气温' : '海表气温', p.ts.toFixed(1) + ' °C'], ['降水', Math.round(p.ps) + ' mm/季']);
        put('wind', ['当地气压（估算）', p.pres.toFixed(0) + ' hPa'], ['环流参考气压', p.referencePressure.toFixed(0) + ' hPa'], ['风', windStr(p.wind)]);
        const signed = (n: number) => (Math.abs(n) < 0.05 ? '0.0' : (n > 0 ? '+' : '−') + Math.abs(n).toFixed(1));
        put('monsoon', ['季风分量（相对年均风）', signed(p.monsoon) + ' m/s' + (Math.abs(p.monsoon) < 0.05 ? '' : p.monsoon > 0 ? ' · 偏向陆地' : ' · 偏向海洋')]);
        if (!p.lake) {
          put('current', [p.land ? '洋流对陆地气温贡献' : '洋流海温异常', signed(p.currentHeat) + ' °C']);
          if (p.current && Math.hypot(...p.current) >= 0.08) {
            const towards = Math.atan2(p.current[0], p.current[1]) * 180 / Math.PI;
            const direction = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'][Math.round((towards + 360) / 45) % 8];
            put('current', ['表层洋流', '向' + direction + ' · ' + Math.hypot(...p.current).toFixed(2) + ' m/s']);
          }
        }
        // 水陆共用地理读数，在陆地专属的土壤、人口和政区项目之前汇总。
        if (p.geo) geoTipRowsMain(p.geo, p.lake, p.land, put);
        if (p.regionUse) regionUseRowsMain(p.regionUse, p.balance, put);
        if (p.harvest) {
            const crop = p.harvest, key = appMain.topic() === 'agri' ? 'agri' : 'distribution';
            put(key, ['当地年产粮', Math.round(crop.production).toLocaleString('zh-CN') + ' 人年粮']);
            if (crop.gain > 0) {
                put(key, ['种植粮增产', '+' + Math.round(crop.gain).toLocaleString('zh-CN') + ' 人年粮 · ' + (crop.bonus*100).toFixed(1) + '%']);
                for (const work of crop.works) put(key, ['增产来源', work]);
            }
        }
        if (p.balance !== undefined) {
            const balance: BalanceDetail | null = p.balance;
            if (!balance) put('distribution', ['供需', p.land ? '无当地人口账目' : '无常住人口']);
            else {
                const fmt = quantityMain;
                const { before, after } = balance.comparison;
                const phase = balanceTrade === 'before' ? '贸易前' : '贸易后';
                put('distribution', [balance.label + ' · 贸易前 → 后', shareMain(before) + ' → ' + shareMain(after)]);
                if (before !== null && after !== null) {
                    const change = (after - before) * 100;
                    const magnitude = Math.abs(change);
                    const label = magnitude < 1e-6 ? '无变化' :
                        (change > 0 ? '+' : '−') + (magnitude < 0.01 ? '<0.01' : fmt(magnitude)) + ' 个百分点';
                    put('distribution', ['满足率变化', label]);
                }
                const library:ResourceItem[]=appMain.data.cfg.resourceLibraries;
                const item=resourceLayer==='goods'&&library.find(x=>x.id===balance.id);
                const unit=(item?item.unit:'点')+'/年';
                put('distribution', [phase + '可用 / 需求（'+unit+'）', fmt(balance.supply) + ' / ' + fmt(balance.demand)],
                    ['缺口 / 余量', fmt(Math.max(0, balance.demand - balance.met)) + ' / ' + fmt(Math.max(0, balance.supply - balance.met))]);
                if (item) {
                    const change=balance.supply-balance.demand;
                    put('distribution',['年度供需差额',(change>0?'+':change<0?'−':'')+fmt(Math.abs(change))+' '+item.unit+'/年']);
                }
                if (balance.mineralShortfall > 1e-6) {
                    const ores = resourceLayer === 'needs' && balance.id
                        ? balance.breakdown.filter(part => part.mineralShortfall > 1e-6) : [];
                    const name = ores.length === 1 ? ores[0].label : '矿产';
                    put('distribution', ['其中专用' + name + '缺口', fmt(balance.mineralShortfall) + ' ' + unit]);
                }
                if (balance.mineralHome || balance.mineralImport)
                    put('distribution', ['矿物留用 / 到岸', fmt(balance.mineralHome) + ' / ' + fmt(balance.mineralImport)]);
                if (balance.needFactor !== undefined && balance.id !== 'food')
                    put('distribution', ['种族与阶层需求倍率', shareMain(balance.needFactor)]);
                if (balance.goodsExport || balance.goodsImport)
                    put('distribution', ['货物发出 / 到岸', fmt(balance.goodsExport)+' / '+fmt(balance.goodsImport)]);
                if (balance.foodExport || balance.foodImport)
                    put('distribution', ['口粮调出 / 调入', fmt(balance.foodExport)+' / '+fmt(balance.foodImport)]);
                for (const part of balance.breakdown.filter(x => x.demand || x.supply).slice(0, 6))
                    put('distribution', [part.label, fmt(part.supply) + ' / ' + fmt(part.demand)]);
            }
        }
        if (p.distribution && (p.distribution.length || !p.geo?.resources?.some((r:GeoProbe['resources'][number])=>r.unassigned))) {
            const rows: DistributionMark[] = p.distribution;
            const resource = appMain.topic() === 'resources';
            const panel = distributionPanelMain()!;
            const caption = rows.length ? rows.length + ' 项' : panel.match === 'all' ? '无共同分布' : '无匹配项';
            const residents = new Set((appMain.data.cfg.speciesLibraries as PlanetSpecies[]).filter(s => s.intelligent).map(s => s.id));
            if (resource) {
                const library:ResourceItem[]=appMain.data.cfg.resourceLibraries;
                const people:number=p.human?.groups.reduce((n:number,g:{population:number})=>n+g.population,0)??0;
                const local=people>0;
                const amount = quantityMain;
                const single: LocalProductionMain | undefined = p.selectedResource;
                const goods=new Map(library.map(g=>[g.id,g]));
                if(panel.ids.length===1){
                    const item=goods.get(panel.ids[0]);
                    if(item){
                        put('distribution', ...productionTipMain(item, single, amount));
                        put('distribution', ['本区人口',local?amount(Math.round(people))+' 人':'无常住人口'],
                            ['出产率 / 稀有度',item.yieldRate+'% / '+item.rarity+'%']);
                        if(single?.reason)put('distribution',['未产出原因',single.reason]);
                    }
                } else {
                    const values:string[]=[];
                    const reading: LocalProductionMain[] = p.annualProduction ?? [];
                    const outputs = new Map(reading.map(x=>[x.id,x.quantity]));
                    for(const row of rows){
                        const item=goods.get(row.id);
                        if(!item)continue;
                        const qty = outputs.get(row.id) ?? 0;
                        values.push(item.label+' '+(qty>0?amount(qty)+' '+item.unit:'未产出'));
                    }
                    put('distribution', [panel.ids.length?panel.caption:'资源种类',caption],
                        ['本区年产',local?'约 '+amount(Math.round(people))+' 人':'无常住人口']);
                    for(let i=0;i<values.length;i+=2)put('distribution',[values[i],values[i+1]??'']);
                }
            } else if (panel.ids.length === 1) {
                const value = rows.length ? (rows[0].value || '<0.1') : 0;
                const percent = residents.has(panel.ids[0]);
                const unit = percent ? '%' : ' / 100';
                put('distribution', [panel.caption + ' · ' + (percent ? '人口占比' : panel.metric), String(value) + unit]);
                if (p.contributions?.length)
                    for (const part of p.contributions) put('distribution', [part.label + ' · 本物种贡献', part.output+'%']);
            } else {
                put('distribution', [panel.caption, caption]);
                const values=rows.map(item=>item.label+' '+(item.value||'<0.1')+(residents.has(item.id)?'%':''));
                for (let i=0;i<values.length;i+=2)put('distribution',[values[i],values[i+1]??'']);
            }
        }
        if (p.resources?.rows.length) {
            const items: ResourceItem[] = appMain.data.cfg.resourceLibraries;
            const rows: (LocalProductionMain & { focused: boolean })[] = p.resources.rows;
            put('resources', ['地区资源 · ' + p.resources.count + ' 种', '本区年产']);
            for (const row of rows) {
                const item = items.find(x => x.id === row.id);
                if (!item) continue;
                const yieldText = row.quantity ? quantityMain(row.quantity) + ' ' + item.unit : '未产出';
                put('resources', [(row.focused ? '★ ' : '') + item.label, row.reason || yieldText]);
            }
        }
        if (!p.land && !p.lake) {
            put('sst', ['海表气温', p.ts.toFixed(1) + ' °C']);
            if (p.snow >= 3)
                put('seaice', ['海冰', p.snow === 4 ? '常年海冰' : '季节性海冰']);
        }
        if (p.lake || !p.land) return F;
        put('koppen', ['气候', p.koppen < 255 ? d.koppenTypes[p.koppen][0] + ' ' + d.koppenTypes[p.koppen][1] : '—']);
        if (p.climateCell) {
            const c = p.climateCell;
            put('climateLimits', ['估计最暖月 / 最冷月', c.tmax.toFixed(1) + ' / ' + c.tmin.toFixed(1) + ' °C'],
                ['月均温 > 10 °C', c.warmMonths + ' 个月（四季推估）'],
                ['夏 / 冬代表季降水', Math.round(c.summerRain) + ' / ' + Math.round(c.winterRain) + ' mm']);
            if (typeof c.monsoonReversal === 'boolean') {
                put('climateLimits', ['季风证据', c.monsoonReversal ? '夏季偏向陆地、冬季偏向海洋，主风向反转' : '当地冬夏主风向未出现明显季风反转']);
            }
            put('localRunoff', ['本地产流（全年）', Math.round(c.annualRunoff) + ' mm'],
                ['本地产流（' + SEASONS[appMain.season] + '）', Math.round(c.seasonRunoff) + ' mm']);
        }
        put('biome', ['群系', p.biome < 255 ? d.biomeTypes[p.biome][0] : '—']);
        if (p.veg >= 0)
            put('veg', ['植被覆盖', Math.round(p.veg * 100) + '%']);
        if (p.soil && G.Soil) {
            const t = G.Soil.TYPES[p.soil.type];
            put('soil', ['土壤', t[1]]);
            if (p.soil.type) {
              const stresses = [['旱季缺水', p.soil.dryStress], ['湿季积涝', p.soil.wetStress], ['冷热胁迫', p.soil.thermalStress]];
              for (const [label, value] of stresses) {
                if (Number.isFinite(value)) put('stress', [label, Math.round(value * 100) + ' / 100']);
              }
                put('soilfert', ['土壤肥力', Math.round(p.soil.fert * 100) + '%']);
                put('soilph', ['酸碱度', 'pH ' + p.soil.ph.toFixed(1) + (p.soil.ph < 5.5 ? '（酸性）' : p.soil.ph > 8 ? '（碱性）' : '（近中性）')]);
                put('soildepth', ['土层厚度', '约 ' + (p.soil.depth >= 100 ? (p.soil.depth / 100).toFixed(1) + ' m' : p.soil.depth + ' cm')]);
            }
        }
        const { stemp, sprecip } = d.cfg.soloRolls || {};
        const cell = p.climateCell, total = (a: readonly number[]) => a.reduce((s, v) => s + v, 0);
        if (stemp && cell) put('tann', ['本图四季均温', (total(cell.temperatures) / 4).toFixed(1) + ' °C']);
        if (sprecip && cell) put('pann', ['本图四季合计', Math.round(total(cell.rain)) + ' mm']);
        put('tann', [stemp ? '原世界年均气温' : '年均气温', p.tann.toFixed(1) + ' °C']);
        put('pann', [sprecip ? '原世界年降水' : '年降水', Math.round(p.pann) + ' mm']);
        put('agri', ['农业潜力', Math.round(p.agri * 100) + ' 分']);
        put('hab', ['宜居度', Math.round(p.hab * 100) + ' 分']);
        if (p.irrigation != null) put('flow', ['生长季缺水时河水可用度', Math.round(100 * p.irrigation) + '%']);
        if (p.flow > (G.Studio?.terrainPreview?.qth ?? d.qth) * 0.5)
            put('flow', ['全年估计流量', Math.round(p.flow).toLocaleString() + ' m³/s']);
        if (p.frost)
            put('frost', ['冻土潜势', p.frost === 2 ? '连续' : '不连续']);
        if (p.province >= 0) {
            const pv = d.provinces && d.provinces[p.province];
            if (pv) {
                const ROYAL: any = { feudal: '王室直领', admin: '京畿', monarchy: '王畿', clan: '王族本支', city: '主城', republic: '首府', theo: '圣城直辖', rebel: '大本营', tribal: '酋长直辖', unspecified: '首府' };
                const role = pv.roleLabel || (pv.royal && ROYAL[pv.kind]) || '';
                put('province', ['省份', nm('province', p.province, pv) + (role ? ' · ' + role : '')]);
                if (pv.holderLabel)
                    put('province', [pv.holderRole || (pv.kind === 'clan' ? '宗室封君' : '领主'), pv.holderLabel]);
                else if (pv.holder)
                    put('province', [pv.holderRole || (pv.kind === 'clan' ? '宗室封君' : '封臣'), pv.holder + '氏']);
                else if (pv.holderRole && pv.tier === 'direct')
                    put('province', ['管辖', pv.holderRole]);
            }
        }
        else if (p.country >= 0 && p.tribe >= 0 && d.tribes[p.tribe] && d.tribes[p.tribe].unit)
            put('province', ['所属部众', nm('tribe', p.tribe, d.tribes[p.tribe]) + '（松散政体，不设省份）']);
        else if (p.country >= 0) put('province', ['省份', '未划省']);
        if (p.jimi >= 0 && d.jimis && d.jimis[p.jimi])
            put('province', ['羁縻', nm('jimi', p.jimi, d.jimis[p.jimi])]);
        if (p.land && d.dejure && d.dejure.length) {
            const o = p.dejure >= 0 ? d.dejure[p.dejure] : null; // 法理：最高法理头衔、其下的法理王国与持有者
            if (o) {
                put('dejure', ['法理', appMain.dejureName(o) + (o.rank === 'e' ? ' · 帝国' : ' · 王国')]);
                if (o.rank === 'e' && p.dejureKing >= 0 && d.dejureKings && d.dejureKings[p.dejureKing])
                    put('dejure', ['法理王国', d.dejureKings[p.dejureKing]]);
                put('dejure', ['持有', o.vacant ? '空缺（' + G.HistoryDate.label(o.vacantSince) + '起无人承继）' : o.holderName || '—']);
                if (o.formName)
                    put('dejure', ['帝位', o.formName + (o.vacant ? '' : ' · ' + (o.holderTitle || '') + ' ' + (o.holderName || ''))]);
                if (o.chain && o.chain.length)
                    put('dejure', ['法统', '法理上仍属' + o.chain.join(' · ')]);
                if (o.members && o.members.length)
                    put('dejure', ['法理内国家', o.members.slice(0, 5).map(([k, f]: any) => ((d.countries[k] || {}).short || (d.countries[k] || {}).name || '—') + ' ' + (f < 0.01 ? '<1' : Math.round(f * 100)) + '%').join('、') + (o.memberN > 5 ? ` 等 ${o.memberN} 国` : '')]);
                if (o.holder >= 0 && p.country >= 0 && o.holder !== p.country && !(d.countries[p.country] && d.countries[p.country].liege === o.holder))
                    put('dejure', ['实控', (d.countries[p.country] || {}).name + '（法理不属其国）']);
            }
            else if (p.country >= 0)
                put('dejure', ['法理', '尚无法理归属']);
        }
        if (p.nominal >= 0 && p.country < 0 && d.countries[p.nominal])
            put('nominal', ['名义宣称', d.countries[p.nominal].name]);
        if (p.culture >= 0 && d.mapTables.cultures[p.culture])
            put('culture', ['文明', cultureOwnerMain(d, d.mapTables.cultures[p.culture]) + ' · ' + d.mapTables.cultures[p.culture].name]);
        if (p.language >= 0 && d.mapTables.languages[p.language])
            put('language', ['语言', d.mapTables.languages[p.language].name]);
        if (p.religion >= 0 && d.mapTables.religions[p.religion]) {
            const RG = d.mapTables.religions[p.religion], TY = G.RELIGION_TYPES;
            put('religion', [d.cfg.soloRolls?.religion ? '本图主导宗教' : '宗教', RG.name + (TY[RG.type] ? ' · ' + TY[RG.type] : '') + (RG.parent >= 0 && d.mapTables.religions[RG.parent] ? '（' + d.mapTables.religions[RG.parent].name + (RG.kind === 'heresy' ? '的异端）' : '的一派）') : '')]);
            if (RG.libLabel) put('religion', ['宗教库', RG.libLabel]);
            if (RG.doctrines && G.HumanRules) {
                const o = (id: string) => G.HumanRules.doctrineOption(RG.doctrines, id);
                put('religion', ['教义', [o('head') && o('head').label, o('structure') && o('structure').label, o('theocracy') && o('theocracy').label, o('appointment') && '任命权' + o('appointment').label].filter(Boolean).join(' · ') + (d.info.hasHistory ? '（历史地图的宗教图层可看宗座、教区与异端）' : '')]);
            }
        }
        if (d.species[p.species]) put('speciesMix', [d.info.hasHistory ? '主要种族' : '文明所属种族', d.species[p.species].label]);
        put('pop', ['本格人口密度', fmtDensity(p.pop) + ' 人/km²']);
        if (p.populationMap != null) put('pop', ['图面邻域密度', fmtDensity(p.populationMap) + ' 人/km²']);
        if (p.human && p.human.groups.length) {
            const total = p.human.groups.reduce((s: any, g: any) => s + g.population, 0);
            for (const [key, field, label, defs] of [['speciesMix', 'species', '区域种族', d.species], ['cultureMix', 'culture', '区域文化', d.cultures], ['religionMix', 'religion', '区域信仰', d.religions]]) {
                const counts = new Map();
                for (const g of p.human.groups)
                    counts.set(g[field], (counts.get(g[field]) || 0) + g.population);
                const nameOf = (id: any) => (field === 'culture' ? p.human.groups.find((g: any) => g.culture === id)?.cultureName : field === 'religion' ? p.human.groups.find((g: any) => g.religion === id)?.religionName : null) || defs[id]?.name || defs[id]?.label || (field === 'religion' ? '未归属宗教' : '早期文化');
                if (total > 0)
                    put(key, [label, [...counts].sort((a: any, b: any) => b[1] - a[1]).map(([id, n]: any) => `${nameOf(id)} ${(100 * n / total).toFixed(1)}%`).join('、')]);
            }
            const food = p.human.economy;
            if (food) {
                put('food', ['区域年度粮食', `可用 ${number(food.available)} / 需求 ${number(food.demand)} 人年粮`], ['粮食来源', `本地净产 ${number(food.production)} + 输入 ${number(food.imported)} − 输出 ${number(food.exported)}${food.extra > 0 ? ` − 驻军加餐 ${number(food.extra)}` : ''} 人年粮`]);
                if (Number.isFinite(food.hoursPerFoodYear))
                    put('food', ['单位供粮劳动', `${food.hoursPerFoodYear.toFixed(1)} 工时/人年粮`]);
                if (food.guards > 0)
                    put('fortGuard', ['要塞驻守', `${number(food.guards)} 人${food.laborLoss > 0 ? ` · 净产已扣除驻守减产 ${number(food.laborLoss)} 人年粮` : ''} · 供养后余粮 ${number(food.afterFort - food.demand)} 人年粮`]);
            }
        }
        const k = p.country >= 0 ? d.countries[p.country] : null;
        if (k) {
            const {identity, polity} = countryFacts(d, k);
            put('identity', ...identity);
            put('polity', ...polity);
            if (k.minerals && appMain.topic() !== 'geology')
                put('mineralTrade', ...G.GeoAtlas.mineralRows(k.minerals));
            if (k.community) {
                const q=k.community;
                put('polity',['国策',q.policy]);
                if (q.policyReason) put('polity',['施政缘由',q.policyReason]);
                if (d.magic && q.mageRuler) put('polity',['法师君主',q.mageRuler.name+' · '+d.magic.schools[q.mageRuler.wind].name+' · 在位 '+G.HistoryDate.duration(q.mageRuler.from,q.year)]);
                put('polity',['居民',q.speciesCount+' 个种族 · '+q.ethnicCount+' 个民族']);
                if(d.magic && q.mages) put('polity',['境内法师',appMain.mageCount(q)]);
                if(q.victims || q.refugees || q.asylum) put('polity',['历年动荡','遇害 '+number(q.victims)+' · 逃离 '+number(q.refugees)+' · 接纳 '+number(q.asylum)]);
            }
            if (k.allies && k.allies.length)
                put('polity', ['盟约', '与 ' + k.allies.map((i: number) => d.countries[i]?.name).filter(Boolean).join('、') + ' 结盟']);
            if (G.AdminSys)
                put('admin', ['行政制度', G.AdminSys.NAME[G.AdminSys.mapClass(k)]]);
            if (k.gov)
                put('admin', ['政府组织', k.gov]);
            if(k.constitution){
                put('admin',['国家制度',k.constitution.name]);
                put('admin',['主流思潮',G.Institutions.leanings(k.constitution.ethics)]);
                put('admin',['地方治理',k.constitution.clauses[3]]);
            }
            if (k.ideas && k.ideas.length)
                put('ideas', ['思潮', `已接纳 ${k.ideas.length} 条 · 最新：${k.ideas[k.ideas.length - 1]}${k.ideas.includes('远洋航海') ? ' · 可远洋殖民' : ''}`], ['军事 / 治理', `${'●'.repeat(Math.round(k.mil * 2))}${'○'.repeat(Math.max(0, 7 - Math.round(k.mil * 2)))} / ${'●'.repeat(Math.round(k.adm * 2))}${'○'.repeat(Math.max(0, 6 - Math.round(k.adm * 2)))}`]);
            if (k.ruler && !k.rulerUnresolved)
                put('ruler', ['在位君主', k.ruler[2] + ' ' + k.ruler[1] + (k.house ? ' · ' + k.house : '') + ' · ' + G.HistoryDate.label(k.ruler[0]) + '即位']);
            put('govern', ['实际治理', Math.round(p.gov * 100) + '%' + (isFinite(p.govDays) ? ` · 距治所 ${p.govDays < 1 ? '<1' : Math.round(p.govDays)} 日` : '')]);
        }
        else if (p.tribe >= 0 && d.tribes[p.tribe])
            put('polity', ['生计', ({ pastoral: '游牧', highland: '山地', forest: '林地狩猎', maritime: '海岸', foraging: '采集渔猎' } as any)[d.tribes[p.tribe].livelihood] || '—']);
        return F;
    }
    // 「悬浮信息」面板：总开关 + 当前专题要显示的项目
    function renderTipPanel() {
        const box = mainDollar('tipPanel');
        if (!box || box.hidden)
            return;
        const t = tipTopic(), on = tipFields(), custom = Array.isArray(tipCustom[t]);
        const groups = [];
        for (const [k, n, g] of tipList()) {
            if ((t === 'species' && k === 'speciesMix') || (k === 'distribution' && t !== 'species' && t !== 'resources')) continue;
            let gr: any = groups.find((x: any) => x[0] === g);
            if (!gr)
                groups.push(gr = [g, []]);
            gr[1].push([k, n]);
        }
        box.innerHTML = `<div class="tp-head"><h4>悬浮信息</h4>${toggleMain('on', appMain.hover ? '开' : '关', appMain.hover, 'tp')}</div>
      <div class="tp-topic"><span>当前${histTip() ? '图层' : '专题'} <b>${escMain(tipTopicName(t))}</b> · ${custom ? '已自定义' : histTip() ? '跟随图层默认' : '跟随专题默认'}</span>${custom ? '<button class="tp-reset" data-tp="reset">恢复默认</button>' : ''}</div>
      <div class="tp-groups${appMain.hover ? '' : ' off'}">${groups.map(([g, list]: any) => `<div class="tp-group"><span class="tp-cap">${g}</span><div class="tp-chips">${list.map(([k, n]: any) => `<button class="tp-chip${on.has(k) ? ' on' : ''}${tipDefaults(t).includes(k) ? ' def' : ''}" data-tf="${k}">${n}</button>`).join('')}</div></div>`).join('')}</div>
      <p class="note">${histTip() ? '历史地图的每个图层分别记住自己的选择；带圆点的是该图层默认显示的项目。想看人口、词条、粮食等细节，在这里点开对应的项目。' : '每张专题图分别记住自己的选择；带圆点的是该专题默认显示的项目。'}城市、要塞与遗迹仍显示各自的详情。</p>`;
    }
    function openTipPanel(show: any) {
        const box = mainDollar('tipPanel');
        box.hidden = !show;
        document.querySelector('[data-tool=hover]')!.classList.toggle('open', show);
        if (show)
            renderTipPanel();
    }
    mainDollar('tipPanel').addEventListener('click', (e: any) => {
        const t = tipTopic();
        if (e.target.closest('[data-tp=on]')) {
            appMain.hover = !appMain.hover;
            document.querySelector('[data-tool=hover]')!.classList.toggle('on', appMain.hover);
            if (!appMain.hover)
                if (!mainDollar('tip').hidden)
                    mainDollar('tip').hidden = true;
            renderTipPanel();
            return;
        }
        if (e.target.closest('[data-tp=reset]')) {
            delete tipCustom[t];
            saveTipCustom();
            renderTipPanel();
            refreshTip();
            return;
        }
        const c = e.target.closest('[data-tf]');
        if (!c)
            return;
        const set = tipFields(), k = c.dataset.tf;
        set.has(k) ? set.delete(k) : set.add(k);
        const def = tipDefaults(t);
        if (set.size === def.length && def.every((x: any) => set.has(x)))
            delete tipCustom[t];
        else
            tipCustom[t] = tipList().map((f: any) => f[0]).filter((x: any) => set.has(x));
        saveTipCustom();
        if (!appMain.hover) {
            appMain.hover = true;
            document.querySelector('[data-tool=hover]')!.classList.add('on');
        }
        renderTipPanel();
        refreshTip();
    });
    document.addEventListener('pointerdown', (e: any) => { const box = mainDollar('tipPanel'); if (box && !box.hidden && !e.target.closest('#tipPanel') && !e.target.closest('[data-tool=hover]') && !e.target.closest('#map'))
        openTipPanel(false); });
    appMain.renderTipPanel = renderTipPanel;
    let hoverBusy = false, hoverNext: any = null;
    appMain.onHover = (e: any) => {
        if (!e || map.detail.entry || (!appMain.hover && !e.force) || !appMain.data || appMain.tool) {
            hoverNext = appMain._lastHover = null;
            if (!mainDollar('tip').hidden)
                mainDollar('tip').hidden = true;
            return;
        }
        hoverNext = appMain._lastHover = e;
        if (!hoverBusy)
            doHover();
    };
    // 换专题或改了显示项目时，就地刷新正在显示的悬浮信息
    function refreshTip() { const h = appMain._lastHover; if (h && !mainDollar('tip').hidden)
        appMain.onHover({ offsetX: h.offsetX, offsetY: h.offsetY, force: h.force }); }
    async function doHover() {
        const e = hoverNext;
        hoverNext = null;
        if (!e)
            return;
        if(G.DeepMap.layer){
            const info=G.DeepMap.probe(e.offsetX,e.offsetY,tipFields());
            if(info)renderTip(info.title,info.sub,info.rows,e);
            else mainDollar('tip').hidden=true;
            return;
        }
        hoverBusy = true;
        const data = appMain.data;
        let gx: any, gy: any, m: any;
        try {
            const hit = map.distributionHits?.find((h: {x:number;y:number}) => Math.hypot(h.x-e.offsetX,h.y-e.offsetY) < 12);
            [gx, gy] = hit ? [hit.zone.x, hit.zone.y] : map.toGrid(e.offsetX, e.offsetY);
            m = await call('probe', { gx, gy, season: appMain.season, topic: appMain.topic(), ...appMain.geoView(), wantBasin: tipFields().has('basin'), wantResources: tipFields().has('resources'), focusResource: G.ResourceLib.focus(), terrainKey: G.Studio?.terrainPreview?.key });
            if (hit && m?.data && !m.data.balance) m.data.peak = hit.zone;
        } catch (error: any) {
            if (appMain._lastHover === e) mainDollar('tip').hidden = true;
            if (hoverNext) queueMicrotask(doHover);
            return;
        } finally { hoverBusy = false; }
        // 切换到实景或指针已离开时，丢弃尚在计算的世界地图查询。
        if (data !== appMain.data || map.detail.entry || appMain._lastHover !== e) {
            if (hoverNext) doHover();
            return;
        }
        const p = m.data;
        if (p) {
            p.gx = gx;
            p.gy = gy;
        }
        if (!p || (!appMain.hover && !e.force)) {
            if (!mainDollar('tip').hidden)
                mainDollar('tip').hidden = true;
        }
        else
            showTip(p, e);
        if (hoverNext)
            doHover();
    }
    const TOUCH = matchMedia('(hover: none)').matches || matchMedia('(pointer: coarse)').matches;
    function showTip(p: any, e: {offsetX:number; offsetY:number}) {
        const d = appMain.data, tip = mainDollar('tip');
        const isPoiTopic = appMain.tab === 'human' && (appMain.topic() === 'poi' || appMain.topic() === 'heritage');
        const entryHint=map.detail.supported ? (map.terrain3d?.active ? '单击居中放大 · 滚轮缩放三维地图' : '单击居中放大 · 滚轮按画面中心缩放') : '';
        if (!histTip() && d) {
            const wHit = map.wonderAt(e.offsetX, e.offsetY);
            if (wHit) {
                const baseMeta = G.DataWonders && G.DataWonders.BASES[wHit.base];
                const stTxt = (G.PoiUI && G.PoiUI.STATE_LABEL[wHit.now]) || wHit.now;
                const nm = appMain.nameOf ? appMain.nameOf('wonder:' + wHit.id, wHit.name) : wHit.name;
                const wRows = [
                    ['兴建', `${wHit.builder?.country || '古邦'} · ${G.HistoryDate.shortLabel(wHit.start)}`]
                ];
                if (wHit.legendary) wRows.unshift(['位置', '传说方位，确址未明']);
            if (wHit.city >= 0 && d.cities && d.cities[wHit.city]) {
                    wRows.push(['所在', appMain.nameOf ? appMain.nameOf('city:' + wHit.city, d.cities[wHit.city].name) : d.cities[wHit.city].name]);
                }
                if (wHit.core) wRows.push(['特征', wHit.core]);
                tip.innerHTML = `<h4>${escMain(nm)}</h4><div class="sub">奇观 · ${escMain(baseMeta ? baseMeta.name : wHit.base)} · ${escMain(stTxt)}</div><dl>${wRows.slice(0, 3).map(([a, b]: any) => `<dt>${escMain(a)}</dt><dd>${escMain(b)}</dd>`).join('')}</dl><div class="sub" style="margin-top:4px;color:var(--signal, #ff4f00)">${entryHint}</div>`;
                placeTip(tip, e);
                return;
            }
            const nHit = !map.cityAt(e.offsetX,e.offsetY) && map.naturalAt(e.offsetX, e.offsetY);
            if (nHit) {
                const cMeta = G.DataNaturals && G.DataNaturals.CATS[nHit.cat];
                const pMeta = G.DataNaturals && G.DataNaturals.BY_ID && G.DataNaturals.BY_ID[nHit.proto];
                const nm = appMain.nameOf ? appMain.nameOf('natural:' + nHit.id, nHit.name) : nHit.name;
                const mt = nHit.metrics || {};
                const nRows = [['地貌', pMeta ? pMeta.name : (cMeta ? cMeta.name : '胜景')]];
                if (mt.drop > 0) nRows.push(['落差', `约 ${Math.round(mt.drop).toLocaleString('zh-CN')} m`]);
                else if (mt.areaKm2 > 0) nRows.push(['面积', `约 ${Math.round(mt.areaKm2).toLocaleString('zh-CN')} km²`]);
                else if (mt.elev > 0) nRows.push(['海拔', `${Math.round(mt.elev).toLocaleString('zh-CN')} m`]);
                if (nHit.cat === 'magic' && d.magic) {
                    const m = nHit.metrics;
                    nRows.push(['主导风系',d.magic.schools[m.wind].name],['年均魔力',m.mana+' / 100']);
                }
                nRows.push(['声望', `${Math.min(100, Math.round(nHit.prestige || 75))} / 100`]);
                if(pMeta?.worldOnly) {
                    tip.innerHTML='<h4>'+escMain(nm)+'</h4><div class="sub">地貌跨度约 '+mt.spanKm.toLocaleString('zh-CN')+
                        ' km · 点击查看全貌</div><p style="max-width:19em;white-space:normal;line-height:1.55">'+escMain(nHit.text)+'</p>';
                } else tip.innerHTML = `<h4>${escMain(nm)}</h4><div class="sub">自然胜景 · ${escMain(cMeta ? cMeta.name : nHit.cat)}${nHit.holyRel >= 0 ? ' · 宗教圣地' : ''}</div><dl>${nRows.map(([a, b]: any) => `<dt>${escMain(a)}</dt><dd>${escMain(b)}</dd>`).join('')}</dl><div class="sub" style="margin-top:4px;opacity:.85">${entryHint}</div>`;
                placeTip(tip, e);
                return;
            }
            const wkHit = !map.cityAt(e.offsetX,e.offsetY) && (!isPoiTopic || map.heritageAt(e.offsetX,e.offsetY)<0) && map.workAt(e.offsetX, e.offsetY, isPoiTopic ? 10 : 7);
            if (wkHit) {
                const wk = wkHit.work, seg = wkHit.seg;
                const cMeta = G.DataWorks && G.DataWorks.CATS[wk.cat];
                const pMeta = G.DataWorks && G.DataWorks.BY_ID && G.DataWorks.BY_ID[wk.proto];
                const stTxt = (G.PoiUI && G.PoiUI.STATE_LABEL[seg?.now || wk.now]) || wk.now;
                const nm = appMain.nameOf ? appMain.nameOf('work:' + wk.id, wk.name) : wk.name;
                const scaleTxt = wk.geom === 'line'
                    ? `约 ${(wk.lenKm || 0).toLocaleString('zh-CN')} km${wk.locks ? ` · ${wk.locks} 闸` : ''}`
                    : wk.areaKm2 > 0 ? `约 ${wk.areaKm2.toLocaleString('zh-CN')} km²` : '关键枢纽';
                const wkRows = [
                    ['类型', pMeta ? pMeta.name : (cMeta ? cMeta.name : '工程')],
                    ['修建', `${seg?.builder?.country || '古国'} · ${G.HistoryDate.shortLabel(seg?.start || 0)}`],
                    ['规模', scaleTxt]
                ];
                tip.innerHTML = `<h4>${escMain(nm)}</h4><div class="sub">重大工程 · ${escMain(cMeta ? cMeta.name : wk.cat)} · ${escMain(stTxt)}</div><dl>${wkRows.map(([a, b]: any) => `<dt>${escMain(a)}</dt><dd>${escMain(b)}</dd>`).join('')}</dl><div class="sub" style="margin-top:4px;opacity:.85">${entryHint}</div>`;
                placeTip(tip, e);
                return;
            }
        }
        if (isPoiTopic && d.heritage) {
            const hi = map.heritageAt(e.offsetX, e.offsetY);
            if (hi >= 0) {
                const o=d.heritage[hi], rows=G.DetailInfo.heritageFacts(d,o);
                tip.innerHTML=`<h4>${escMain(appMain.nameOf('heritage:'+hi,o.name))}</h4><div class="sub">${escMain(rows[0][1])}</div><dl>${rows.slice(1).map(([a,b]: any)=>`<dt>${escMain(a)}</dt><dd>${escMain(b)}</dd>`).join('')}</dl><div class="sub">${entryHint}</div>`;
                placeTip(tip, e);
                return;
            }
        }
        const ll = `${Math.abs(p.lat).toFixed(1)}°${p.lat >= 0 ? 'N' : 'S'} · ${Math.abs(p.lon).toFixed(1)}°${p.lon >= 0 ? 'E' : 'W'}`;
        const on = tipFields(), F = tipRows(p, d), rows = [];
        if (!histTip())
            for (const key of new Set([...(TIP_DEFAULT[tipTopic()] || []), ...TIP_FIELDS.map((f: any) => f[0])]))
                if (on.has(key) && F[key])
                    rows.push(...F[key]); // 本专题的主项排在前面
        if (p.peak?.deposit) {
            if (p.peak.name) rows.unshift(['大矿带', p.peak.name]);
        } else if (p.peak) rows.unshift(p.peak.c < 0 ? ['农业', p.harvest?.gain > 0 ? '工程与奇观增产区' : p.peak.name] : [p.peak.name + '富集区', '产能 ' + p.peak.value + '%']);
        let title: any;
        if (appMain.topic() === 'plates')
            title = d.plates[p.plate] ? d.plates[p.plate].name : '未设定板块构造';
        else if (!p.land)
            title = p.lake ? '湖泊' : '海洋';
        else {
            const k = p.country >= 0 ? d.countries[p.country] : null;
            title = p.lake ? '湖泊' : k ? k.name : p.pop > 0 ? (p.tribe >= 0 && d.tribes[p.tribe] ? d.tribes[p.tribe].name : '未归国家的居民区') : '无人荒野';
        }
        let sub = on.has('coord') ? ll : '';
        if (!histTip() && p.magic && ['terrain','compo','magic'].includes(appMain.topic())) {
            if (p.magic.root>12) rows.unshift(['地貌','望海母树 · 板根']);
            if (p.magic.canopy>6) rows.unshift(['树冠','望海母树 · 林冠相对高度 '+p.magic.canopy+'%']);
        }
        if (!histTip() && p.magic?.zone && p.magic.strength >= 24 && ['terrain','compo','magic'].includes(appMain.topic())) {
            const site = G.DataNaturals.BY_ID[G.DataNaturals.realmIds[p.magic.zone]];
            rows.unshift(['地貌',site.name + (p.magic.strength < 96 ? ' · 边缘' : '')]);
        }
        if (!histTip() && appMain.topic() === 'magic' && p.magic) {
            const m = p.magic, name = d.magic.schools[m.wind].name;
            title = name + ' · ' + title;
            rows.unshift(['魔力强度', m.mana + ' / 100'], ['主导风系', name + ' · ' + m.share + '%'],
                ['魔风去向', '向' + m.direction + ' · 流速 ' + m.speed], ['最近节点', m.node]);
        }
        if (histTip()) {
            const ht = p.land && !p.lake ? G.Timeline.tip(map.toGrid(e.offsetX, e.offsetY)) : null; // 历史地图：当年的情况，只列面板里选中的几组（本图层的主项在前）
            if (ht) {
                title = ht.title;
                sub = ht.sub + (on.has('coord') ? ' · ' + ll : '');
                for (const key of new Set([...tipDefaults(tipTopic()), ...TL_TIP_FIELDS.map((f: any) => f[0])]))
                    if (on.has(key))
                        rows.push(...(key === 'elev' || key === 'koppen' ? F[key] || [] : ht.F[key] || []));
            }
            else
                for (const key of ['elev', 'koppen'])
                    if (on.has(key) && F[key])
                        rows.push(...F[key]);
        }
        const historical = G.Timeline && G.Timeline.on, fort = historical ? G.Timeline.fortAt(e.offsetX, e.offsetY) : map.fortAt(e.offsetX, e.offsetY);
        if (fort) {
            const info = appMain.fortInfo(fort, historical ? G.Timeline.year : Infinity);
            title = info.title;
            rows.splice(0, rows.length, ...info.rows);
        }
        else {
            const cityHit = historical ? G.Timeline.dots().find((dot: { x: number; y: number; r: number }) => Math.hypot(dot.x - e.offsetX, dot.y - e.offsetY) < dot.r + 4)?.i : (() => { const id = map.cityAt(e.offsetX, e.offsetY); return id ? +id.split(':')[1] : undefined; })();
            if (cityHit !== undefined) {
                if(!historical && entryHint) {
                    title=appMain.nameOf('city:'+cityHit,d.cities[cityHit].name);
                    sub=[sub, map.terrain3d?.active ? '单击进入城市实景' : entryHint].filter(Boolean).join(' · ');
                }
                const cityMagic = !historical && d.cities[cityHit]?.magicCity;
                if (cityMagic) rows.unshift([cityMagic.kind, cityMagic.wind + (cityMagic.legendary ? ' · 传说方位' : '')]);
                const when = historical ? G.Timeline.year : Infinity, source = historical ? G.Timeline.data : appMain.data;
                if (!historical && source.cities[cityHit]?.pop === 0) {
                    title = appMain.nameOf('city:' + cityHit, source.cities[cityHit].name);
                    rows.unshift(['聚落状态', '无人聚落']);
                }
                for (const [old, st] of G.FortLifecycle.linked(source.forts || [], cityHit, when, !!historical))
                    rows.push(['旧关沿革', `${appMain.nameOf('fort:' + old.id, old.name)} · ${G.HistoryDate.label(old.year)}建造，${G.HistoryDate.label(st.since)}并入已有聚落`]);
            }
        }
        if (!historical && appMain.topic()==='trade' && tradeDisplayMain) {
            const panel = tradeDisplayMain.panel, id = d.countries[p.country]?.fromHistory;
            const country = TradeView.hit(map.tradeHits||[],e.offsetX,e.offsetY) ?? panel.countries.find(c=>c.id===id);
            const info = TradeView.tip(panel,country);
            if (!country && d.countries[p.country]) {
                info.title = d.countries[p.country].name;
                info.rows.push(['跨国贸易','当前筛选下无成交']);
            }
            title=info.title;
            rows.splice(0,rows.length,...info.rows);
        }
        renderTip(title,sub,rows,e);
    }
    function renderTip(title:string,sub:string,rows:string[][],e:{offsetX:number;offsetY:number}){
        const tip=mainDollar('tip');
        tip.innerHTML = `<h4>${escMain(title)}</h4>${sub ? `<div class="sub">${escMain(sub)}</div>` : ''}${rows.length ? `<dl>${rows.map(([a, b]) => `<dt>${escMain(a)}</dt><dd>${escMain(b)}</dd>`).join('')}</dl>` : ''}`;
        placeTip(tip, e);
    }
    function placeTip(tip: any, e: any) {
        tip.hidden = map.detail.active;
        if (innerWidth <= 760) {
            tip.style.left = '';
            tip.style.top = '';
            return;
        } // 手机：固定为底部信息卡（见样式）
        const r = mainDollar('stage').getBoundingClientRect();
        let x: number = e.offsetX + r.left + 16, y: number = e.offsetY + r.top + 16;
        const tw = tip.offsetWidth, th = tip.offsetHeight;
        if (x + tw > innerWidth - 8)
            x = e.offsetX + r.left - tw - 16;
        if (y + th > innerHeight - 8)
            y = e.offsetY + r.top - th - 16;
        x = Math.max(8, x);
        y = Math.max(8, Math.min(y, innerHeight - th - 8)); // 再长也不出屏幕
        tip.style.left = x + 'px';
        tip.style.top = y + 'px';
    }
    appMain.fortInfo = (fort: any, year: any = Infinity) => {
        let entry: any = null;
        for (const log of fort.log) {
            if (log[0] > year)
                break;
            entry = log;
        }
        const state = G.FortLifecycle.at(fort, year), history = G.Timeline && G.Timeline.on ? G.Timeline.data : null;
        const city = state && state.status === 'settlement' ? (history ? history.cities[state.cityIndex] : appMain.data.cities[state.settlementIndex]) : null;
        return { title: appMain.nameOf('fort:' + fort.id, fort.name), rows: [
                ['建造年代', `${G.HistoryDate.label(fort.year)}`],
                ['当前状态', state ? `${G.FortLifecycle.label(fort, year)} · 第 ${state.since} 年起` : '尚未建成'],
                ...(state && G.FortLifecycle.reasons[state.reason] ? [['变更缘由', G.FortLifecycle.reasons[state.reason]]] : []),
                ...(city ? [['关联聚落', history && city.names ? city.names.filter((n: any) => n[0] <= year).at(-1)?.[1] || city.name : city.name]] : []),
                ['选址依据', '当年道路、边界威胁、绕行代价与供养能力'],
                ['额外绕行', fort.detourDisconnected ? '区域陆路图上无替代路径' : `${fort.detourDays.toFixed(1)} 日（区域陆路估计）`],
                ['筑防劳动', `${Math.round(fort.constructionPersonDays).toLocaleString('zh-CN')} 人日`],
                ['当期驻守', entry ? `${entry[1].toLocaleString('zh-CN')} 人 · 第 ${entry[0]} 年记录` : '尚未建成'],
                ['额外供养', entry ? `${entry[2].toLocaleString('zh-CN')} 人年粮/年` : '—']
            ] };
    };
    function windStr([u, v]: any) {
        const sp = Math.hypot(u, v);
        if (sp < 0.5)
            return '静风';
        const from = (Math.atan2(-u, -v) / D2R + 360) % 360;
        return ['北', '东北', '东', '东南', '南', '西南', '西', '西北'][Math.round(from / 45) % 8] + '风 ' + sp.toFixed(1) + ' m/s';
    }
    // ---------- 世界保存（浏览器本地 + 文件导入导出） ----------
    const VER = G.Config.VERSION, APP_VER = G.Config.APP_VERSION;
    const RESTORE_NOTE = '文件包含生成设定、地图资源、人物与标记。手绘或编辑过的地形随创作底稿保存，打开时按世界设定还原。';
    const loadSaved = () => G.WorldStore.list();
    let activeSaveSource: WorldStoreRecord | undefined;
    const storeSaved = (list: WorldStoreRecord[], lockHeld = false, source?: WorldStoreRecord) =>
        G.WorldStore.save(list, { lockHeld, source }).then(() => true).catch((error: unknown) => {
            toastMain('世界保存失败：' + (error instanceof Error ? error.message : String(error)), 9000);
            return false;
        });
    const currentRecord = (w: WorldStoreRecord | undefined) => !!w && w.engineVersion === VER && w.rulesVersion === G.HumanRules.VERSION;
    function recordOf(key: any, records: any = loadSaved()) {
        return records.find((w: any) => w.key === key && currentRecord(w));
    }
    const requireCurrent = (w: any) => { if (!currentRecord(w))
        throw new Error('该世界使用旧版或未知规则，请用原版本打开；原记录已保留'); };
    const stateOf = (w: {builtin?: boolean; updated?: number; key: string; state: { seed: number; codeMount?: unknown }}) => {
        requireCurrent(w);
        const st = w.builtin && !w.updated && w.state.codeMount === undefined ? structuredClone(w.state) : G.Config.validateState(JSON.parse(JSON.stringify(w.state)), 'snapshot');
        if (w.key !== G.Config.encode(st) || !!w.builtin !== G.Config.isPersonalEarthSlot(st)) throw Error('世界记录与本机存档键不符');
        return st;
    };
    const freshRules = (st: any) => { delete st.humanEdit; if (st.creation && (!st.terrainInput || st.creation.overlayTerrain))
        delete st.creation; if (!st.creation)
        delete st.rivers; st.tv = G.Config.TERRAIN_V; st.sv = G.Config.SOIL_V; st.cv = G.Config.CLIMATE_V; st.hv = G.Config.HISTORY_V; st.gv = G.Config.GEO_V; return st; }; // 新推演的世界用最新地形、土壤与气候规则；手绘河流只跟着编辑过的地形走
    // 创建向导从当前世界的设置起步：编辑器做出来的世界（带创作底稿与它的地形图）不把底稿和编辑地形带进新世界，新世界照常按设置推演
    const wizardState = () => { if (!appMain.state || appMain.isBuiltinEarth())
        return G.Config.defaults(); const st = JSON.parse(JSON.stringify(appMain.state)); delete st.humanEdit; delete st.rivers; delete st.slibs; delete st.resourceLib; st.sv = G.Config.SOIL_V; st.cv = G.Config.CLIMATE_V; st.hv = G.Config.HISTORY_V; st.gv = G.Config.GEO_V; if (st.creation) {
        delete st.creation;
        delete st.terrainInput;
    } return st; };
    const checkWorld = (w: any) => { try {
        stateOf(w);
        return true;
    }
    catch (e) {
        toastMain(e instanceof Error ? e.message : String(e), 8000);
        return false;
    } };
    function rebuildEarth(record: any, state: any) {
        // 从个人地球设置创建代码副本时，只复制问卷，不把个人存档当成重摇的来源。
        const binding = G.NativeMods?.binding?.();
        if (record.builtin && binding) {
            const copy = G.BuiltinEarth.state(state.seed);
            for (const field of ['a', 'custom', 'magic', 'poi', 'militaryRules', 'climateCustom', 'tempBias', 'moisture', 'popMode', 'popLo', 'popHi']) {
                if (Object.hasOwn(state, field)) copy[field] = structuredClone(state[field]);
            }
            try { G.NativeMods.selection?.()?.(copy); }
            catch (error) { toastMain(String(error), 12000); return; }
            copy.codeMount = binding;
            copy.libs = G.Home.snapshot();
            copy.rlibs = G.RelLib.snapshot();
            copy.slibs = G.SpeciesLib.snapshot(!!copy.magic);
            copy.resourceLib = G.ResourceLib.snapshot();
            const prior = recordOf(G.Config.encode(copy));
            if (prior) {
                if (parent.confirm('该种子和组合已有地球副本。确定打开已有记录，取消后可选择换种子。')) {
                    generate(stateOf(prior), {name:prior.name, ms:prior.ms});
                    return;
                }
                if (!parent.confirm('是否改用新种子另建地球副本？原副本将保留。')) { G.Home.show(); return; }
                copy.seed = G.BuiltinEarth.newSeed();
                if (recordOf(G.Config.encode(copy))) { toastMain('种子重复，请重试'); return; }
            }
            generate(copy);
            return;
        }
        const edited = state.humanEdit || state.creation;
        if (edited) edited.partial = true;
        // 个人内置地球重演（换种子或应用新设置）时刷新当前最新资料库快照，避免沿用旧版存档里冻结的过时物种/资源定义。
        if (record.builtin) {
            if (G.Home?.snapshot) state.libs = G.Home.snapshot();
            if (G.RelLib?.snapshot) state.rlibs = G.RelLib.snapshot();
            if (G.SpeciesLib?.snapshot) state.slibs = G.SpeciesLib.snapshot(!!state.magic);
            if (G.ResourceLib?.snapshot) state.resourceLib = G.ResourceLib.snapshot();
        }
        delete state.rolls;
        delete state.soloRolls;
        generate(state, null, undefined, { reroll: {
            scope: 'related', group: 'c', label: '地球', name: record.name, oldKey: record.key,
            markers: record.markers || [], customLabels: record.customLabels || [], evidence: record.evidence
        } });
    }
    function worldThumb() { const c = planetCurrent() ? appMain.planetCanvas : null; if (!c)
        return ''; const t = document.createElement('canvas'); t.width = 224; t.height = 112; t.getContext('2d')!.drawImage(c, 0, 0, 224, 112); return t.toDataURL('image/jpeg', 0.72); }
    let pendingSave = Promise.resolve();
    function worldNotice(message: string) {
        toastMain(message,12000);
        if (appMain.onNotice) appMain.onNotice(message);
        else appMain.pendingNotice = message;
    }
    appMain.worldNotice = worldNotice;
    // 外层导入持有目录锁直到对应 onReady 写入完成，避免 saveWorld 再申请同一把锁。
    let importingWorld: { record: unknown; done(error?: unknown): void } | undefined;
    let importReading = false;
    let importSequence = 0;
    function importStatus(stage:string, error = '') {
        appMain.importStatus = {id:importSequence, active:importReading, stage, error};
        window.dispatchEvent(new Event('world-import-state'));
    }
    function clearReselectWorld() {
        try { sessionStorage.removeItem('planet-reselect-world'); } catch { /* 临时存储不可用 */ }
    }
    function reselectWorld(): {expires:number;digest:string} | undefined {
        try {
            const value = JSON.parse(sessionStorage.getItem('planet-reselect-world') || 'null');
            if (typeof value?.expires === 'number' && typeof value.digest === 'string') return value;
        } catch { /* 无有效交接记录，仍可直接导入 */ }
        return undefined;
    }
    function waitForImport<T>(promise: Promise<T>, label: string): Promise<T> {
        let timer: ReturnType<typeof setTimeout>;
        const timeout = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(Error(label + '超时，请重新选择原始文件')), 300000);
        });
        return Promise.race([promise,timeout]).finally(() => clearTimeout(timer));
    }
    function settleWorldImport(importedRecord: unknown, error?: unknown) {
        if (!importingWorld || (importedRecord !== undefined && importingWorld.record !== importedRecord)) return;
        importingWorld.done(error);
        importingWorld = undefined;
    }

    async function withWorldLocks<T>(run: () => Promise<T>): Promise<T> {
        const guarded = async () => {
            if (G.WorldRepository?.assertWritable) await G.WorldRepository.assertWritable();
            return run();
        };
        if (G.WorldStore?.withWorldLock) {
            if (!navigator.locks) return G.WorldRepository.withStorageLease(() => G.WorldStore.withWorldLock(guarded));
            return G.WorldStore.withWorldLock(guarded);
        }
        if (!navigator.locks) return G.WorldRepository.withStorageLease(guarded);
        return navigator.locks.request('planet-storage', {mode:'shared'}, () =>
            navigator.locks.request('planet-world-save', guarded));
    }

    async function recoverWorld(key:string) {
        try {
            await G.WorldRepository.resumePackImports(undefined,key);
        } finally {
            if (appMain.state && G.Config.encode(appMain.state) === key)
                appMain.packImportPending = appMain.importReadOnly || G.WorldRepository.pendingLayout(key);
        }
    }
    appMain.retryWorldLayouts = async (key:string) => {
        try {
            await withWorldLocks(() => recoverWorld(key));
            worldNotice('布局已恢复');
            window.dispatchEvent(new Event('world-import-state'));
        } catch (error) { worldNotice('恢复尚未完成，可先备份存档。' + String(error)); }
    };
    async function awaitImportedSave(record: unknown, start: () => Promise<unknown>) {
        if (importingWorld || (pendingGeneration && pendingGeneration.opts?.importedRecord !== record)) throw Error('已有导入或生成任务');
        let error: unknown;
        const saved = new Promise<void>(resolve => {
            importingWorld = {record, done(reason) { error = reason; resolve(); }};
        });
        try {
            // 只有解码可丢弃。发布开始后须等线程和存储都返回，避免界面与线程指向不同世界。
            await Promise.all([start(),saved]);
            if (error) throw error;
            // 两种导入都要等世界记录和布局提交成功。导入的成品不能冒充应用编辑前的快照。
            const st: SnapshotStateMain = appMain.state;
            if (st && !st.creation && !st.humanEdit) {
                try {
                    const snapshotSignature = snapshotSignatureFor(st, genCfg);
                    const earthSignature = earthSignatureFor(st, genCfg, appMain.earthGeography?.identity);
                    if (snapshotSignature || earthSignature)
                        postMain({ type: 'cacheImportedWorld', worldGen: appMain._worldGen, snapshotSignature, earthSignature });
                } catch (reason) {
                    console.warn('世界已导入，未能启动快照缓存', reason);
                }
            }
        } finally {
            settleWorldImport(record);
        }
    }

    async function importIdentity(st: Record<string, unknown>) {
        if (st['codeMount'] !== undefined) G.Config.validateCodeMount(st['codeMount']);
        await G.NativeMods?.ready;
        if (G.NativeMods?.assertWorld) await G.NativeMods.assertWorld(st);
        else if (st['codeMount'] !== undefined) throw Error('请先启用存档要求的代码组合，再重新导入');
        const binding = st['codeMount'] as {codeKey:string; packages:{id:string;version:string;content:string}[]} | undefined;
        return binding ? JSON.stringify([binding.codeKey,binding.packages.map(p=>[p.id,p.version,p.content])]) : '';
    }

    async function saveWorld(silent = true, replacesKey?: string, earthArchive?: Blob, importedRecord?: Record<string, unknown>) {
        if (appMain.importReadOnly && !importedRecord) {
            toastMain('导入尚未提交，当前地图只读。请保留原文件，重新打开存档或重试导入。');
            return;
        }
        if (importedRecord && importingWorld?.record !== importedRecord) throw Error('导入保存请求已过期');
        if (importingWorld && importingWorld.record !== importedRecord) throw Error('正在提交导入记录，请稍后再保存');
        const state = appMain.state;
        const persist = (lockHeld = false) => {
            if (state !== appMain.state) throw Error('保存时世界已切换');
            return persistWorld(silent, replacesKey, earthArchive, importedRecord, lockHeld);
        };
        if (!importingWorld) {
            const save = () => withWorldLocks(async () => {
                if (state) await recoverWorld(G.Config.encode(state));
                return persist(true);
            });
            const result = navigator.locks ? save() : pendingSave.then(save);
            if (!navigator.locks) pendingSave = result.then(()=>{},()=>{});
            return result.catch((error:unknown) => {
                if (state === appMain.state) {
                    appMain._lastSaveSucceeded = false;
                    worldNotice('世界保存失败，请重试。' + String(error));
                }
                return undefined;
            });
        }
        try {
            importStatus('正在保存世界和恢复布局');
            const rec = await persist(true);
            if (!rec) throw Error('导入的世界尚未成功保存，请保留原文件');
            if (typeof rec['importId'] === 'string') {
                await G.WorldRepository.resumePackImports(rec['importId'],rec['key']);
                appMain.packImportPending = false;
            }
            appMain.importReadOnly = false;
            appMain.packImportPending = false;
            settleWorldImport(importedRecord);
            return rec;
        } catch (error) {
            settleWorldImport(importedRecord, error);
            throw error;
        }
    }

    function buildMemoryWorldRecord(): Record<string, unknown> | null {
        if (!appMain.data || !appMain.state)
            return null;
        const key = G.Config.encode(appMain.state), list = loadSaved(), s = appMain.data.stats;
        const existing = recordOf(key, list);
        const rec: Record<string, unknown> = {
            key, engineVersion: VER, rulesVersion: G.HumanRules.VERSION, state: appMain.state,
            names: appMain.names, markers: G.Evidence ? G.Evidence.markers() : tools.markers,
            customLabels: appMain.customLabels || [],
            evidence: G.Evidence ? G.Evidence.snapshot() : existing?.evidence,
            people: appMain.people,
            name: appMain.names.world || existing?.name || s.worldName + '星',
            created: existing?.created || Date.now(), updated: Date.now(),
            thumb: existing?.thumb || '', thumbV: existing?.thumbV,
            summary: `${s.countries} 国 · ${s.provinces} 省 · ${s.settlements} 聚落 · ${fmtPopMain(s.population)}人 · ${appMain.data.W}×${appMain.data.H}`,
            ms: appMain.data.info.ms, ver: VER
        };
        if (G.Config.isPersonalEarthSlot(appMain.state)) rec['builtin'] = true;
        return rec;
    }

    async function persistWorld(silent: boolean, replacesKey?: string, earthArchive?: Blob, importedRecord?: Record<string, unknown>, lockHeld = false) {
        if (!appMain.data || !appMain.state)
            return;
        const key = G.Config.encode(appMain.state), list = loadSaved(), s = appMain.data.stats;
        if (appMain.state.codeMount && G.BuiltinEarth.matches(replacesKey)) replacesKey = undefined;
        if (importedRecord && importedRecord['key'] !== key) throw Error('导入时世界标识发生变化');
        const existing = importedRecord || recordOf(replacesKey || key, list);
        const rec: Record<string, unknown> = { key, engineVersion: VER, rulesVersion: G.HumanRules.VERSION, state: appMain.state, names: appMain.names, markers: G.Evidence ? G.Evidence.markers() : tools.markers, customLabels: appMain.customLabels || [], evidence: G.Evidence ? G.Evidence.snapshot() : existing?.evidence, people: appMain.people, name: appMain.names.world || existing?.name || s.worldName + '星', created: existing?.created || Date.now(), updated: Date.now(), ...(() => { const thumb = worldThumb(); return thumb ? { thumb, thumbV: PLANET_THUMB_V } : { thumb: existing?.thumb || '', thumbV: existing?.thumbV }; })(),
            summary: `${s.countries} 国 · ${s.provinces} 省 · ${s.settlements} 聚落 · ${fmtPopMain(s.population)}人 · ${appMain.data.W}×${appMain.data.H}`, ms: appMain.data.info.ms, ver: VER };
        if (G.Config.isPersonalEarthSlot(appMain.state)) rec['builtin'] = true;
        if (importedRecord?.['importId']) rec['importId'] = importedRecord['importId'];
        const next = [rec, ...list.filter((w: WorldStoreRecord) => (w.key !== key && w.key !== replacesKey) || !currentRecord(w))];
        const saved = rec['builtin'] ? await G.WorldStore.saveEarth(rec, earthArchive, lockHeld ? { lockHeld: true } : undefined).catch((error: Error) => { toastMain('地球存档保存失败：' + error.message, 9000); return false; }) : await storeSaved(next, lockHeld, importedRecord ? undefined : activeSaveSource);
        appMain._lastSaveSucceeded = saved;
        if (saved) activeSaveSource = recordOf(key);
        if (!saved && importedRecord) throw Error('导入的世界尚未成功保存，请保留原文件');
        if (saved && G.WorldRepository) {
            try {
                await G.WorldRepository.mirrorRecords(loadSaved(), 'save');
            } catch (e) { console.warn('世界保存镜像到统一仓库失败：', e); }
        }
        if (appMain._lastSaveSucceeded && !silent)
            toastMain('已保存到“我的世界”');
        if (!mainDollar('savedPanel').hidden)
            renderSaved();
        return rec;
    }
    // 关联的世界文件句柄（File System Access）：优先按记录版本键存在 IndexedDB，向后兼容旧 key，刷新页面后仍记得保存位置
    const fileHandleKey = (recOrKey: any) => {
        if (recOrKey && typeof recOrKey === 'object')
            return `${recOrKey.key ?? ''}\0${recOrKey.engineVersion ?? ''}\0${recOrKey.rulesVersion ?? ''}`;
        const s = String(recOrKey ?? '');
        return s.includes('\0') ? s : `${s}\0${VER}\0${G.HumanRules.VERSION}`;
    };
    const fileLegacyKey = (recOrKey: any) => {
        if (recOrKey && typeof recOrKey === 'object') return String(recOrKey.key ?? '');
        const s = String(recOrKey ?? '');
        const idx = s.indexOf('\0');
        return idx >= 0 ? s.slice(0, idx) : s;
    };
    const files = (() => {
        const open = () => G.WorldStore.openDb('planet-forge-files', 1, 'h');
        const tx = (mode: any, fn: any) => open().then((db: any) => new Promise((res: any, rej: any) => { const t = db.transaction('h', mode), q = fn(t.objectStore('h')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }));
        const move = (a: string, b: string) => G.WorldStore.moveFileHandle
            ? G.WorldStore.moveFileHandle(a, b).catch(() => null)
            : tx('readwrite', (s: any) => s.get(a)).then((h: any) => h ? tx('readwrite', (s: any) => s.put(h, b)) : null).catch(() => null);
        return {
            get: async (k: any) => {
                const vk = fileHandleKey(k), lk = fileLegacyKey(k);
                const h = await tx('readonly', (s: any) => s.get(vk)).catch(() => null);
                if (h) return h;
                if (lk && lk !== vk) return tx('readonly', (s: any) => s.get(lk)).catch(() => null);
                return null;
            },
            set: (k: any, h: any) => tx('readwrite', (s: any) => s.put(h, fileHandleKey(k))).catch(() => null),
            del: async (k: any, keepLegacy?: boolean) => {
                const vk = fileHandleKey(k), lk = fileLegacyKey(k);
                await tx('readwrite', (s: any) => s.delete(vk)).catch(() => null);
                if (!keepLegacy && lk && lk !== vk) await tx('readwrite', (s: any) => s.delete(lk)).catch(() => null);
            },
            transfer: async (from: any, to: any) => {
                const fv = fileHandleKey(from), tv = fileHandleKey(to), fl = fileLegacyKey(from);
                const hasVer = await tx('readonly', (s: any) => s.get(fv)).catch(() => null);
                if (hasVer) return move(fv, tv);
                if (fl && fl !== fv) return move(fl, tv);
                return null;
            }
        };
    })();
    // Android WebView can expose the desktop pickers but abort before opening a dialog.
    const nativeWorldFiles = () => Boolean((window as Window & { AndroidDownload?: unknown }).AndroidDownload);
    const canPick = () => !nativeWorldFiles() && typeof window.showSaveFilePicker === 'function';
    const FILE_TYPES = [{ description: '星球推演世界文件', accept: { 'application/zip': ['.zip'] } }];
    function safeWorldFileName(name: string): string {
        const cleaned = String(name || '世界').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').trim();
        return (cleaned || '世界').slice(0, 120);
    }
    async function writeHandle(h: { queryPermission?: (opts: { mode: string }) => Promise<string>; requestPermission?: (opts: { mode: string }) => Promise<string>; createWritable(): Promise<{ write(data: Blob): Promise<void>; close(): Promise<void>; abort?(): Promise<void> }> }, text: Blob) {
        if (h.queryPermission && (await h.queryPermission({ mode: 'readwrite' })) !== 'granted' && (!h.requestPermission || (await h.requestPermission({ mode: 'readwrite' })) !== 'granted'))
            throw new Error('没有获得写入这个文件的权限');
        const w = await h.createWritable();
        try {
            await w.write(text);
            await w.close();
        } catch (err: unknown) {
            try { await w.abort?.(); } catch { /* 忽略中止失败 */ }
            throw err;
        }
    }
    async function worldFile(rec: any, extra: any) {
        if (rec.builtin && !rec.updated && G.Config.isPersonalEarthSlot(rec.state)) return { blob: await G.BuiltinEarth.archive(), markers: [], names: {} };
        // 备份只复制存档和已引用资产，不要求旧引擎或代码组合处于运行中。
        if (!rec.state || typeof rec.state !== 'object') throw Error('此存档缺少可备份的世界设定');
        const markers = rec.markers || [], customLabels = rec.customLabels || [], names = rec.names || {};
        const file = Object.assign({ engineVersion: rec.engineVersion, rulesVersion: rec.rulesVersion, name: rec.name, note: RESTORE_NOTE, state: rec.state, people: rec.people || [], markers, customLabels, names, evidence: rec.evidence || null, evidencePhotos: G.Evidence ? await G.Evidence.photosFor(rec.evidence) : {}, summary: rec.summary, created: rec.created, exported: Date.now(), ms: rec.ms || null,
            engine: `星球推演 ${APP_VER} · 规则移植自世界生成器 1.4.0.dev164` }, extra || {}, { engineVersion: rec.engineVersion, rulesVersion: rec.rulesVersion });
        return { blob: await G.WorldPackage.encode(file, G.WorldAssets, rec.state.earthReference ? await G.BuiltinEarth.archive() : null), markers, names };
    }
    const secs = (ms: number): number => Math.max(1, Math.round(ms / 1000));
    // mode：undefined = 有关联文件就直接更新，否则选位置；'saveAs' = 总是重新选位置
    async function exportWorld(rec: any, mode?: 'saveAs', extra?: Record<string, unknown>) {
        let data: Awaited<ReturnType<typeof worldFile>>;
        try {
            if (rec.builtin && !rec.updated) rec = await G.WorldStore.previousEarth() ?? rec;
            data = await worldFile(rec, extra);
        }
        catch (e: any) {
            toastMain(e.message, 8000);
            return false;
        }
        const { blob, markers, names } = data;
        const what = ['生成设置与种子', rec.state?.terrainInput ? '原始地图' : '', rec.people?.length ? `${rec.people.length} 位人物` : '', Object.keys(names).length ? '改名' : '', markers.length ? `${markers.length} 个标记` : ''].filter(Boolean).join('、');
        // 重演前后的个人地球可能共用同一版本键，导出的原档不能成为活动世界的保存位置。
        const backup = !currentRecord(rec) || (rec.builtin && G.BuiltinEarth.needsSurvey(rec));
        const tail = (rec.state?.earthReference ? '已包含实测底图。' : '') + (backup ? '旧版存档备份，请使用原版本打开。' :
            rec.state?.codeMount ? '需另行备份相同版本的代码组合，存档未包含代码包。' : '记录了' + what + '，打开时需重新推演。');
        const linked = mode === 'saveAs' || backup ? null : await files.get(rec);
        if (linked) {
            try {
                await writeHandle(linked, blob);
                toastMain(`已更新世界文件「${linked.name}」（${APP_VER}）：${tail}`, 6500);
                renderFileInfo();
                return true;
            }
            catch (e: any) {
                if (e.name === 'AbortError')
                    return false;
                toastMain('原位置写不进去（' + (e.message || e.name) + '），请重新选择保存位置');
            }
        }
        const safeName = safeWorldFileName(rec.name) + (backup ? '-原档' : '');
        if (canPick() && typeof window.showSaveFilePicker === 'function') {
            try {
                const h = await window.showSaveFilePicker({ suggestedName: `${safeName}.planet.zip`, types: FILE_TYPES, id: 'planet-world' });
                await writeHandle(h, blob);
                if (!backup) {
                    await files.set(rec, h);
                    renderFileInfo();
                }
                const note = backup ? '' : '之后“保存到世界文件”会直接更新这个文件。';
                toastMain(`已保存到你选的位置「${h.name}」（${APP_VER}）：${tail}${note}`, 7000);
                return true;
            }
            catch (e: any) {
                if (e.name === 'AbortError')
                    return false; // 用户取消
                download(blob, safeName);
                if (!nativeWorldFiles())
                    toastMain(`当前环境不允许选择保存位置（例如页面嵌在其他页面中），已下载到浏览器默认的下载文件夹；在新标签页打开本页即可自选位置。${tail}`, 8000);
                return true;
            }
        }
        download(blob, safeName);
        if (!nativeWorldFiles())
            toastMain(`这个浏览器不支持自选保存位置，已下载到默认的下载文件夹（${APP_VER}）：${tail}`, 7000);
        return true;
    }
    function download(blob: Blob, name: string): void { const a = document.createElement('a'); const url = URL.createObjectURL(blob); a.href = url; a.download = `${safeWorldFileName(name)}.planet.zip`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 120000); }
    function downloadFile(blob: Blob, fileName: string): void { const a = document.createElement('a'); const url = URL.createObjectURL(blob); a.href = url; a.download = fileName; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 120000); }
    // ---------- 完整世界数据包：收集、估算、打包与免推演导入 ----------
    interface PackPhotoEntry {
        id: string;
        blob: Blob;
        mime: string;
    }
    interface PackAssetEntry {
        hash: string;
        mime: string;
        blob: Blob;
    }
    interface PackCityLayoutEntry {
        worldId: string;
        cityId: string;
        record: unknown;
    }
    interface PackEstimateInfo {
        worldName: string;
        W: number;
        H: number;
        hasHistory: boolean;
        campaignCount: number;
        peopleCount: number;
        markerCount: number;
        nameCount: number;
        customLabelCount: number;
        evidenceItemCount: number;
        photoCount: number;
        photoBytes: number;
        missingPhotoError: string | null;
        cityLayoutCount: number;
        cityLayoutBytes: number;
        assetCount: number;
        assetBytes: number;
        estimatedSnapshotBytes: number;
        estimatedTotalBytes: number;
    }
    function bytesToBase64Pack(bytes: Uint8Array): string {
        const chunks: string[] = [];
        for (let i = 0; i < bytes.length; i += 0x8000) {
            const end = Math.min(i + 0x8000, bytes.length);
            let part = '';
            for (let j = i; j < end; j++) part += String.fromCharCode(bytes[j]);
            chunks.push(part);
        }
        return btoa(chunks.join(''));
    }
    function sniffImageMime(bytes: Uint8Array, fallback?: string): string {
        if (fallback && /^image\/(webp|png|jpeg|jpg|bmp|gif)$/i.test(fallback)) {
            return fallback.toLowerCase() === 'image/jpg' ? 'image/jpeg' : fallback.toLowerCase();
        }
        if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
            && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
            return 'image/webp';
        }
        if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
            return 'image/png';
        }
        if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
            return 'image/jpeg';
        }
        return 'image/webp';
    }
    function dataUrlToPackPhoto(id: string, dataUrl: string): PackPhotoEntry {
        const m = /^data:([^;,]+);base64,(.+)$/.exec(String(dataUrl || ''));
        if (!m) throw new Error(`照片「${id}」格式异常，无法打包进完整世界数据包`);
        const mime = m[1].trim().toLowerCase();
        const bin = atob(m[2]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return { id, mime, blob: new Blob([bytes], { type: mime }) };
    }
    async function packPhotoToDataUrl(photo: { id: string; blob: Blob; mime?: string }): Promise<string> {
        const bytes = new Uint8Array(await photo.blob.arrayBuffer());
        const mime = sniffImageMime(bytes, photo.mime || photo.blob.type);
        return `data:${mime};base64,${bytesToBase64Pack(bytes)}`;
    }
    function collectStateAssetRefs(st: Record<string, unknown>): Array<{ hash: string; mime: string }> {
        const refs: Array<{ hash: string; mime: string }> = [];
        const pushRef = (asset: unknown) => {
            if (!asset || typeof asset !== 'object') return;
            const obj = asset as Record<string, unknown>;
            if (typeof obj['hash'] === 'string' && typeof obj['mime'] === 'string') {
                refs.push({ hash: obj['hash'], mime: obj['mime'] });
            }
        };
        const ti = st['terrainInput'] as Record<string, unknown> | undefined;
        if (ti && typeof ti === 'object') {
            pushRef(ti['asset']);
            const src = ti['source'] as Record<string, unknown> | undefined;
            if (src && typeof src === 'object') pushRef(src['asset']);
        }
        const cr = st['creation'] as Record<string, unknown> | undefined;
        if (cr && typeof cr === 'object') pushRef(cr['pack']);
        const he = st['humanEdit'] as Record<string, unknown> | undefined;
        if (he && typeof he === 'object') pushRef(he['pack']);
        const byHash = new Map<string, { hash: string; mime: string }>();
        for (const r of refs) if (!byHash.has(r.hash)) byHash.set(r.hash, r);
        return [...byHash.values()];
    }
    async function collectWorldPackAssets(st: Record<string, unknown>): Promise<PackAssetEntry[]> {
        const refs = collectStateAssetRefs(st);
        const out: PackAssetEntry[] = [];
        for (const ref of refs) {
            const blob = await G.WorldAssets.get(ref.hash);
            if (!(blob instanceof Blob)) {
                throw new Error(`世界引用的原始底图或编辑资产缺失（${ref.hash.slice(0, 12)}），无法打包`);
            }
            out.push({ hash: ref.hash, mime: ref.mime, blob });
        }
        return out;
    }
    function countEvidenceItems(ev: unknown): number {
        if (!ev || typeof ev !== 'object') return 0;
        const doc = ev as Record<string, unknown>;
        const countOf = (page: unknown): number => {
            if (!page || typeof page !== 'object') return 0;
            const rec = page as Record<string, unknown>;
            if (Array.isArray(rec['items'])) return rec['items'].length;
            if (Array.isArray(rec['nodes'])) return rec['nodes'].length;
            return 0;
        };
        let total = countOf(doc);
        const towns = doc['towns'];
        if (towns && typeof towns === 'object' && !Array.isArray(towns)) {
            for (const sub of Object.values(towns as Record<string, unknown>)) {
                total += countOf(sub);
            }
        }
        return total;
    }
    async function listCurrentCityLayouts(worldKey: string): Promise<PackCityLayoutEntry[]> {
        if (!G.WorldRepository?.listCityLayouts) return [];
        const wid = G.WorldRepository.cityWorldIdForKey(worldKey);
        return await G.WorldRepository.listCityLayouts(wid);
    }
    appMain.estimateWorldPack = async (): Promise<PackEstimateInfo> => {
        if (!appMain.data || !appMain.state) throw new Error('请先创建或打开一个世界');
        const st = appMain.state as Record<string, unknown>;
        const key = String(G.Config.encode(st));
        const rec = recordOf(key);
        const worldName = String(appMain.names?.world || mainDollar('worldName')?.textContent || (appMain.data.stats?.worldName + '星') || '世界').trim();
        const evidence = G.Evidence ? G.Evidence.snapshot() : (rec?.evidence ?? null);
        const markers = G.Evidence ? G.Evidence.markers() : (tools.markers || []);
        const people = Array.isArray(appMain.people) ? appMain.people : [];
        const customLabels = Array.isArray(appMain.customLabels) ? appMain.customLabels : [];
        const names = appMain.names && typeof appMain.names === 'object' ? appMain.names as Record<string, unknown> : {};
        const [workerEstRes, cityLayouts] = await Promise.all([
            call('estimateWorldPack', {}) as Promise<{ data?: { W: number; H: number; hasHistory: boolean; campaignCount: number; estimatedSnapshotBytes: number } | null }>,
            listCurrentCityLayouts(key),
        ]);
        const workerEst = workerEstRes?.data || {
            W: Number(appMain.data.W) || 0,
            H: Number(appMain.data.H) || 0,
            hasHistory: Boolean(appMain.data.info?.hasHistory),
            campaignCount: 0,
            estimatedSnapshotBytes: 0,
        };
        let photoCount = 0;
        let photoBytes = 0;
        let missingPhotoError: string | null = null;
        if (G.Evidence && typeof G.Evidence.photosFor === 'function') {
            try {
                const photoMap = await G.Evidence.photosFor(evidence) as Record<string, string>;
                for (const [id, dataUrl] of Object.entries(photoMap || {})) {
                    const converted = dataUrlToPackPhoto(id, dataUrl);
                    photoCount++;
                    photoBytes += converted.blob.size;
                }
            } catch (err: unknown) {
                missingPhotoError = err instanceof Error ? err.message : String(err);
            }
        }
        let cityLayoutBytes = 0;
        for (const c of cityLayouts) {
            try { cityLayoutBytes += JSON.stringify(c.record).length; } catch { /* 忽略估算误差 */ }
        }
        let assetCount = 0;
        let assetBytes = 0;
        for (const ref of collectStateAssetRefs(st)) {
            assetCount++;
            try {
                const blob = await G.WorldAssets.get(ref.hash);
                if (blob instanceof Blob) assetBytes += blob.size;
            } catch { /* 实际打包时再强校验 */ }
        }
        const estimatedTotalBytes = workerEst.estimatedSnapshotBytes + photoBytes + assetBytes + Math.round(cityLayoutBytes * 0.35);
        return {
            worldName,
            W: workerEst.W,
            H: workerEst.H,
            hasHistory: workerEst.hasHistory,
            campaignCount: workerEst.campaignCount,
            peopleCount: people.length,
            markerCount: Array.isArray(markers) ? markers.length : 0,
            nameCount: Object.keys(names).length,
            customLabelCount: customLabels.length,
            evidenceItemCount: countEvidenceItems(evidence),
            photoCount,
            photoBytes,
            missingPhotoError,
            cityLayoutCount: cityLayouts.length,
            cityLayoutBytes,
            assetCount,
            assetBytes,
            estimatedSnapshotBytes: workerEst.estimatedSnapshotBytes,
            estimatedTotalBytes,
        };
    };
    appMain.exportWorldPack = async (onProgressCb?: (stage: string, fraction: number) => void): Promise<{ blob: Blob; suggestedName: string; stats: PackEstimateInfo }> => {
        if (!appMain.data || !appMain.state) throw new Error('请先创建或打开一个世界');
        if (pendingGeneration) throw new Error('当前世界仍在推演，请等待完成');
        onProgressCb?.('数据包 · 收集覆盖层、照片与城图', 0.02);
        if (G.Evidence && typeof G.Evidence.flush === 'function') G.Evidence.flush();
        const savedRec = await saveWorld(true) as Record<string, unknown> | undefined;
        const st = JSON.parse(JSON.stringify(appMain.state)) as Record<string, unknown>;
        const key = String(G.Config.encode(st));
        const cfg: SnapshotConfigMain = G.Config.toCfg(st);
        const signature = snapshotSignatureFor(st, cfg) ?? [key, VER, G.HumanRules.VERSION].join('\0');
        const evidence = G.Evidence ? G.Evidence.snapshot() : (savedRec?.['evidence'] ?? null);
        const markers = G.Evidence ? G.Evidence.markers() : (tools.markers || []);
        const people = Array.isArray(appMain.people) ? appMain.people : [];
        const names = appMain.names && typeof appMain.names === 'object' ? { ...(appMain.names as Record<string, unknown>) } : {};
        const customLabels = Array.isArray(appMain.customLabels) ? appMain.customLabels : [];
        // 照片口径与旧导出完全一致：文档引用的照片有任何缺失即停止导出并列出缺失编号，避免生成残包。
        const photoMap = G.Evidence && typeof G.Evidence.photosFor === 'function'
            ? (await G.Evidence.photosFor(evidence) as Record<string, string>)
            : {};
        const photos: PackPhotoEntry[] = [];
        for (const id of Object.keys(photoMap || {}).sort()) {
            photos.push(dataUrlToPackPhoto(id, photoMap[id]));
        }
        const [cityLayouts, assets] = await Promise.all([
            listCurrentCityLayouts(key),
            collectWorldPackAssets(st),
        ]);
        const worldName = String(names['world'] || savedRec?.['name'] || mainDollar('worldName')?.textContent || (appMain.data.stats?.worldName + '星') || '世界').trim();
        const meta = {
            engineVersion: VER,
            rulesVersion: String(G.HumanRules.VERSION),
            signature,
            state: st,
            assets,
            name: worldName,
            summary: typeof savedRec?.['summary'] === 'string' ? savedRec['summary'] : '',
            created: typeof savedRec?.['created'] === 'number' ? savedRec['created'] : Date.now(),
            ms: appMain.data.info?.ms ?? null,
            builtin: G.Config.isPersonalEarthSlot(st),
            earthIdentity: st['earthReference'] ? appMain.earthGeography?.identity : undefined,
            worldKey: key,
        };
        const overlays = {
            people,
            markers: Array.isArray(markers) ? markers : [],
            names,
            customLabels,
            evidence: evidence ?? null,
            photos,
        };
        const res = await call('exportWorldPack', { meta, cityLayouts, overlays }, (stage, f) => {
            onProgressCb?.(stage, 0.05 + 0.95 * Math.max(0, Math.min(1, f)));
        }) as { blob?: Blob };
        if (!(res?.blob instanceof Blob)) throw new Error('打包线程未返回有效的数据包');
        const stats = await appMain.estimateWorldPack().catch(() => ({
            worldName, W: Number(appMain.data.W) || 0, H: Number(appMain.data.H) || 0, hasHistory: Boolean(appMain.data.info?.hasHistory),
            campaignCount: 0, peopleCount: people.length, markerCount: overlays.markers.length, nameCount: Object.keys(names).length,
            customLabelCount: customLabels.length, evidenceItemCount: countEvidenceItems(evidence), photoCount: photos.length,
            photoBytes: photos.reduce((s, p) => s + p.blob.size, 0), missingPhotoError: null,
            cityLayoutCount: cityLayouts.length, cityLayoutBytes: 0, assetCount: assets.length,
            assetBytes: assets.reduce((s, a) => s + a.blob.size, 0), estimatedSnapshotBytes: 0, estimatedTotalBytes: res.blob!.size,
        }));
        return { blob: res.blob, suggestedName: `${safeWorldFileName(worldName)}.planet-pack.zip`, stats };
    };
    appMain.saveWorldPackFile = async (blob: Blob, suggestedName: string): Promise<{ saved: boolean; cancelled?: boolean; fileName: string; picked: boolean }> => {
        const fileName = suggestedName.endsWith('.zip') ? suggestedName : `${safeWorldFileName(suggestedName)}.planet-pack.zip`;
        if (canPick() && typeof window.showSaveFilePicker === 'function') {
            try {
                const h = await window.showSaveFilePicker({
                    suggestedName: fileName,
                    types: [{ description: '星球推演完整世界数据包', accept: { 'application/zip': ['.zip'] } }],
                    id: 'planet-world-pack',
                });
                await writeHandle(h, blob);
                return { saved: true, fileName: h.name || fileName, picked: true };
            } catch (e: unknown) {
                if (e instanceof Error && e.name === 'AbortError') {
                    return { saved: false, cancelled: true, fileName, picked: false };
                }
            }
        }
        downloadFile(blob, fileName);
        return { saved: true, fileName, picked: false };
    };
    // 各处显示“已关联的世界文件”
    async function fileInfo(key: unknown): Promise<string> { const h = await files.get(key); return h ? h.name : ''; }
    function renderFileInfo() {
        document.querySelectorAll<HTMLElement>('[data-fileinfo]').forEach(async el => {
            const version = el.dataset['filever'];
            const n = await fileInfo(version ? decodeURIComponent(version) : el.dataset['fileinfo']);
            el.hidden = !n;
            if (n) el.querySelector('b')!.textContent = n;
        });
        const cur = appMain.state ? G.Config.encode(appMain.state) : null, mi = mainDollar('menuFile');
        if (mi) {
            if (!cur)
                mi.textContent = '设置 + 改名 + 标记，打开时重新推演';
            else
                fileInfo(cur).then((n: any) => { mi.textContent = n ? `更新「${n}」` : canPick() ? '首次保存时选择位置' : '设置 + 改名 + 标记，打开时重新推演'; });
        }
    }
    appMain.renderFileInfo = renderFileInfo;
    // 导入：能拿到文件句柄时（showOpenFilePicker）关联保存位置。
    async function pickImport() {
        if (!nativeWorldFiles() && typeof window.showOpenFilePicker === 'function') {
            try {
                const [h] = await window.showOpenFilePicker({ types: FILE_TYPES, id: 'planet-world' });
                if (h)
                    importWorld(await h.getFile(), h);
                return;
            }
            catch (e: any) {
                if (e.name === 'AbortError')
                    return;
            }
        }
        mainDollar('importFile').click();
    }
    function bindPersonToWorld(person: any, key: any) {
        return G.Life.validateRecord({ ...person, worldKey: key, request: person.request ? { ...person.request, worldKey: key } : person.request }, key);
    }
    async function importWorldPack(fileObj: File, preview: string): Promise<void> {
        if (pendingGeneration || committingWorld) {
            throw new Error('当前世界仍在推演或保存，请等待完成');
        }
        let stagedToken = 0, layoutsStaged = false;
        const importJob: { state: Record<string, unknown> | null; cfg: unknown; earthGeography: unknown; opts: { importedRecord: unknown } } = {
            state: { worldName: fileObj.name || '世界数据包' }, cfg: null, earthGeography: null, opts: { importedRecord: true },
        };
        try {
            appMain.leaveGlobe?.();
            map.detail?.menu?.(false);
            map.detail?.exit?.();
            map.terrain3d?.stop?.();
            G.Timeline?.cancelLoading?.();
            if (G.Evidence && typeof G.Evidence.flush === 'function') G.Evidence.flush();
            if (G.City) G.City.close();
            mainDollar('savedPanel').hidden = true;
            G.Wizard.close();
            G.Home.hide();
            mainDollar('libPage').hidden = true;
            pendingGeneration = importJob;
            progMax = 0;
            funKey = 'restore';
            const actions = mainDollar('generationErrorActions');
            if (actions) {
                actions.hidden = true;
                actions.style.display = 'none';
            }
            const note = mainDollar('progNote');
            if (note) {
                note.hidden = true;
                note.textContent = '';
            }
            mainDollar('terrainPreviewWrap').hidden = true;
            mainDollar('spinGlobe').hidden = false;
            mainDollar('progress').querySelector('.progress-card')!.classList.remove('has-terrain-preview');
            mainDollar('progTitle').textContent = '正在导入完整世界数据包';
            mainDollar('progTitle').style.opacity = '1';
            mainDollar('progBar').style.width = '0%';
            mainDollar('progStage').textContent = '数据包 · 解压与逐块校验…';
            mainDollar('progress').hidden = false;
            G.Home.setJob({ name: fileObj.name || '世界数据包', seed: null, stage: '数据包 · 解压与逐块校验', f: 0 });
            spinT = performance.now();
            spinGlobe(importJob);

            const decoding = call('decodeWorldPack', {
                file: fileObj,
                engineVersion: VER,
                rulesVersion: String(G.HumanRules.VERSION),
            }, (stage, f) => {
                onProgress({ stage, f: Math.min(0.75, (Number(f) || 0) * 0.75) });
            });
            stagedToken = decoding.requestId;
            const decoded = await waitForImport(decoding,'完整包解码') as {
                token: number;
                manifest: { engineVersion: string; rulesVersion: string; signature: string | null };
                state: Record<string, unknown> | null;
                record: { name?: string; summary?: string; created?: number; ms?: number | null; builtin?: boolean; worldKey?: string; earthIdentity?: string } | null;
                cityLayouts: PackCityLayoutEntry[];
                overlays: {
                    people: unknown[];
                    markers: unknown[];
                    names: Record<string, unknown>;
                    customLabels: unknown[];
                    evidence: unknown;
                    photos: { id: string; blob: Blob; mime?: string }[];
                } | null;
                assets: PackAssetEntry[];
            };
            if (stagedToken !== decoded.token || pendingGeneration !== importJob) throw Error('解码任务已失效');
            if (!decoded.state || typeof decoded.state !== 'object' || Array.isArray(decoded.state)) {
                throw new Error('此完整世界数据包缺少世界设定，无法导入');
            }
            await Promise.all([G.Home.loadBuiltin(), G.RelLib.load()]);
            const st = decoded.state;
            G.Config.validateState(st, 'snapshot');
            if (preview !== await importIdentity(st)) throw Error('世界代码组合与预判不符');
            const key = String(G.Config.encode(st));
            const earthReference = st['earthReference'] ? await G.BuiltinEarth.load() : undefined;
            if (st['earthReference'] && !decoded.record?.earthIdentity)
                throw Error('旧数据包未记录地球底图标识。请在原版本导出普通地球存档，使用相同底图导入。');
            if (st['earthReference'] && earthReference.identity !== decoded.record?.earthIdentity)
                throw Error('本机底图与完整包不符，导入不能替换默认底图');
            const cfg: SnapshotConfigMain = G.Config.toCfg(st);
            const snapshotSignature = snapshotSignatureFor(st, cfg);
            const expectedSignature = snapshotSignature ?? [key, VER, G.HumanRules.VERSION].join('\0');
            if (st['codeMount'] && (!decoded.record?.worldKey || !decoded.manifest.signature)) throw Error('代码世界缺少记录键或签名');
            if ((decoded.record?.worldKey !== undefined && decoded.record.worldKey !== key) ||
                (decoded.manifest.signature != null && decoded.manifest.signature !== expectedSignature)) throw Error('完整包世界键或签名不符');
            const overlays = decoded.overlays;
            const rawPeople = Array.isArray(overlays?.people) ? [...overlays.people] : [];
            if (rawPeople.length > 10000) throw new Error('人物数量超过本版存档上限');
            const seenPeopleIds = new Set<string>();
            for (let i = 0; i < rawPeople.length; i++) {
                const validated = G.Life.validateRecord(rawPeople[i], key);
                if (seenPeopleIds.has(validated.id)) throw new Error('人物编号重复');
                seenPeopleIds.add(validated.id);
                rawPeople[i] = validated;
            }

            if (pendingGeneration !== importJob) throw Error('当前导入任务已取消');
            await withWorldLocks(() => G.WorldRepository.withPackImport(key, async () => {
                if (pendingGeneration !== importJob) throw Error('当前导入任务已取消');
                const importId = await G.WorldRepository.stagePackImport(key, G.Config.isPersonalEarthSlot(st), decoded.cityLayouts);
                layoutsStaged = !!importId;
                importJob.state = st;
                if (layoutsStaged) appMain.packImportPending = true;
                onProgress({ stage: '数据包 · 写入原图、照片与城图布局', f: 0.8 });
                for (const asset of decoded.assets || []) {
                    if (asset && asset.blob instanceof Blob && typeof asset.hash === 'string') {
                        await G.WorldRepository.assertWritable();
                        await G.WorldAssets.put(asset.blob, asset.hash);
                    }
                }
                const evidenceDoc = overlays?.evidence && typeof overlays.evidence === 'object' && (overlays.evidence as Record<string, unknown>)['v'] === 1
                    ? overlays.evidence
                    : null;
                if (G.Evidence && overlays) {
                    const photoMap: Record<string, string> = {};
                    for (const photo of overlays.photos || []) {
                        photoMap[photo.id] = await packPhotoToDataUrl(photo);
                    }
                    if (Object.keys(photoMap).length > 0 || evidenceDoc) {
                        await G.WorldRepository.assertWritable();
                    await G.Evidence.importPhotos(photoMap, evidenceDoc);
                    }
                }
                const namesObj = overlays?.names && typeof overlays.names === 'object' && !Array.isArray(overlays.names)
                    ? overlays.names
                    : {};
                const worldName = String(namesObj['world'] || decoded.record?.name || '导入的世界');
                const importedRecord = {
                    key, importId,
                    engineVersion: decoded.manifest.engineVersion,
                    rulesVersion: decoded.manifest.rulesVersion,
                    state: st,
                    names: namesObj,
                    markers: Array.isArray(overlays?.markers) ? overlays.markers : [],
                    customLabels: G.Inscribe ? G.Inscribe.normalizeList(overlays?.customLabels) : (Array.isArray(overlays?.customLabels) ? overlays.customLabels : []),
                    evidence: evidenceDoc,
                    people: rawPeople,
                    name: worldName,
                    created: typeof decoded.record?.created === 'number' ? decoded.record.created : Date.now(),
                    updated: Date.now(),
                    thumb: '',
                    summary: typeof decoded.record?.summary === 'string' ? decoded.record.summary : '',
                    ms: decoded.record?.ms ?? null,
                    ver: decoded.manifest.engineVersion,
                };
                importJob.state = st;
                importJob.cfg = cfg;
                importJob.earthGeography = earthReference;
                importJob.opts = { importedRecord };
                genCfg = cfg;
                map.cancelTiles();

                const edit = st['humanEdit'] as { partial?: boolean; pack: { hash: string } } | undefined;
                const editRef = edit?.partial ? edit : undefined;
                const draft = editRef ?? (st['creation'] as { pack: { hash: string } } | undefined);
                if (draft) {
                    const doc = await G.Studio.docFromAsset(draft.pack);
                    if (doc.geoEditMeta) cfg.geoEditRev = doc.geoEditMeta.rev;
                }
                if (pendingGeneration !== importJob) throw Error('当前导入任务已取消');
                onProgress({ stage: '数据包 · 免推演装载世界', f: 0.9 });
                const tokenToCommit = stagedToken;
                await awaitImportedSave(importedRecord, () => call('commitWorldPack', {
                    token: tokenToCommit, importTask: importSequence,
                    cfg,
                    earthReference,
                }));
                stagedToken = 0;
            }));
        } catch (err: unknown) {
            if (stagedToken) {
                call('discardWorldPack', { token: stagedToken }).catch(() => {});
                stagedToken = 0;
            }
            if (pendingGeneration === importJob) pendingGeneration = null;
            if (pendingGeneration && pendingGeneration !== importJob) return;
            const reason = err instanceof Error ? err.message : String(err);
            let message = '导入失败，请保留原文件。' + reason;
            if (layoutsStaged && importJob.state) {
                const target = String(G.Config.encode(importJob.state));
                try {
                    await withWorldLocks(() => recoverWorld(target));
                    if (appMain.state && appMain.state !== importJob.state)
                        appMain.packImportPending = appMain.importReadOnly || G.WorldRepository.pendingLayout(G.Config.encode(appMain.state));
                    if (appMain._lastSaveSucceeded && appMain.state === importJob.state) message = '世界已提交，布局已补齐。请重新打开存档。';
                } catch (recovery) {
                    message = '布局待恢复，请从存档列表重试或备份。' + String(recovery);
                }
            }
            G.Home.setJob(null);
            mainDollar('progress').hidden = true;
            if (!appMain.data) G.Home.show();
            throw Error(message);
        }
    }
    async function importWorld(fileObj: File, handle?: unknown) {
        if (pendingGeneration || committingWorld || importReading || importingWorld) {
            const busyMsg = '当前世界仍在处理，请等待完成';
            importStatus('', busyMsg);
            toastMain(busyMsg);
            return;
        }
        importReading = true;
        importSequence++;
        let failure = '';
        importStatus('正在检查世界文件');
        try {
            const info = await G.WorldPackage.inspectWorldFile(fileObj);
            const target = info?.state ?? {};
            const pending = reselectWorld();
            if (pending && pending.expires > Date.now() && pending.digest !== await G.WorldAssets.digest(fileObj) &&
                !parent.confirm('这不是切换前的文件。是否放弃上次导入，改为检查本次选择？')) throw Error('请重新选择切换前的原始文件');
            clearReselectWorld();
            await G.NativeMods?.ready;
            if (target.codeMount !== undefined) G.Config.validateCodeMount(target.codeMount);
            if (G.NativeMods?.switchWorld && (target.codeMount || G.NativeMods.binding?.())) {
                try { await G.NativeMods.assertWorld(target); }
                catch {
                    if (!parent.confirm('此存档需要切换运行组合。切换后需重新选择同一个文件并核对摘要，是否继续？')) throw Error('已取消导入');
                    const digest = await G.WorldAssets.digest(fileObj);
                    if (await G.NativeMods.switchWorld(target,'',digest)) return;
                }
            }
            const preview = await importIdentity(info?.state ?? {});
            if (info?.schema === 'planet-world-pack') {
                await importWorldPack(fileObj, preview);
                return;
            }
            await withWorldLocks(async () => {
                if (pendingGeneration) throw Error('当前世界仍在处理，请等待完成');
                const f = await G.WorldPackage.decode(fileObj, { engineVersion: VER, rulesVersion: G.HumanRules.VERSION,
                    validateState: async (st: Record<string, unknown>) => {
                        if (!st['libs'] || !st['rlibs'] || !st['slibs']) throw Error('旧存档缺少完整资料库，不能用当前资料库替代，请用原版本重新导出');
                        G.Config.validateState(st, 'snapshot');
                        await recoverWorld(G.Config.encode(st));
                        if (preview !== await importIdentity(st)) throw Error('存档组合与预判不一致');
                    }, validatePeople: (people: {worldKey?: string}[], state: Record<string, unknown>, upgradedFrom: string | null) => {
                        if (people.length > 10000)
                            throw new Error('人物数量超过本版存档上限');
                        const ids = new Set(), key = G.Config.encode(state);
                        const sourceKey = upgradedFrom ? people[0]?.worldKey : key;
                        for (let i = 0; i < people.length; i++) {
                            const person = people[i];
                            if (upgradedFrom && (!sourceKey || person?.worldKey !== sourceKey))
                                throw new Error('人物的世界归属与旧存档不一致');
                            const validated = upgradedFrom ? bindPersonToWorld(person, key) : G.Life.validateRecord(person, key);
                            if (ids.has(validated.id))
                                throw new Error('人物编号重复');
                            ids.add(validated.id);
                            people[i] = validated;
                        }
                    }, assets: {digest:G.WorldAssets.digest, put: async (blob:Blob, hash:string) => {
                        await G.WorldRepository.assertWritable();
                        return G.WorldAssets.put(blob,hash);
                    }}, decodeEarth: G.BuiltinEarth.decode,
                    validateEarth: async (earth: {identity?:string}) => {
                        if (!earth.identity || earth.identity !== (await G.BuiltinEarth.load()).identity) throw Error('实测底图不一致，已保留个人地球');
                    } });
                if (pendingGeneration || committingWorld) throw new Error('当前世界仍在推演，请等待完成');
                if (f.earthReference) {
                    const earth = recordOf(G.BuiltinEarth.record.key)
                        || (await G.WorldStore.get?.(G.BuiltinEarth.record.key))
                        || { ...G.BuiltinEarth.record };
                    await recoverWorld(earth.key);
                    delete earth.importId;
                    mainDollar('savedPanel').hidden = true;
                    G.Wizard.close();
                    const st = stateOf(earth);
                    if (preview !== await importIdentity(st)) throw Error('地球档案与当前会话不符');
                    await awaitImportedSave(earth, () => generate(st, { name: earth.name }, undefined, { importedRecord: earth, earthReference: f.earthReference }));
                    return;
                }
                const st = f.state, key = G.Config.encode(st), name = f.name || '导入的世界';
                const terrainRaster = st.terrainInput && (!st.creation || st.creation.overlayTerrain) ? await G.MapImport.prepare(st.terrainInput) : undefined;
                if (G.Evidence && f.evidencePhotos && typeof f.evidencePhotos === 'object' && !Array.isArray(f.evidencePhotos)) {
                    await G.WorldRepository.assertWritable();
                    await G.Evidence.importPhotos(f.evidencePhotos, f.evidence);
                }
                const importedRecord = { key, engineVersion: f.engineVersion, rulesVersion: f.rulesVersion, state: st, names: f.names || {}, markers: f.markers || [], customLabels: G.Inscribe ? G.Inscribe.normalizeList(f.customLabels) : (f.customLabels || []), evidence: f.evidence && f.evidence.v === 1 ? f.evidence : null, people: f.people, name, created: f.created || Date.now(), updated: Date.now(), thumb: '', summary: f.summary || '', ms: f.ms || null, ver: f.engineVersion };
                // 推演未成功前，保留同键旧世界和原来的文件关联；失败重试复用此次导入参数。
                const options = { importedRecord, importHandle: f.upgradedFrom || st.codeMount ? null : handle };
                if (st.earthReference) Object.assign(options, { earthReference: f.earthData });
                mainDollar('savedPanel').hidden = true;
                G.Wizard.close();
                await awaitImportedSave(importedRecord, () => generate(st, { name, ms: f.ms, upgradedFrom: f.upgradedFrom }, terrainRaster, options));
            });
        } catch (e: unknown) {
            failure = e instanceof Error ? e.message : String(e);
            if (pendingGeneration?.opts?.importedRecord) pendingGeneration = null;
            mainDollar('progress').hidden = true;
            G.Home.setJob(null);
            toastMain(failure, 12000);
            void scanOrphansQuietly();
        } finally {
            importReading = false;
            importStatus('',failure);
        }
    }
    function readDraftLinksMain(): Record<string, string> {
        try {
            const raw: unknown = JSON.parse(localStorage.getItem('planet-creation-world-drafts-v1') || '{}');
            if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('草稿关联清单无效');
            const out: Record<string, string> = {};
            for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
                if (typeof v !== 'string') throw Error('草稿关联无效');
                out[k] = v;
            }
            return out;
        } catch {
            throw Error('无法核实世界关联的草稿，已停止清理');
        }
    }
    function formatOrphanBytesMain(bytes: number): string {
        if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
        if (bytes < 1024) return `${Math.round(bytes)} B`;
        if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
        return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    }
    interface OrphanSummaryMain {
        contents: string[];
        photos: string[];
        drafts: string[];
        totalCount: number;
        totalBytes: number;
    }
    let lastOrphanReportMain: OrphanSummaryMain | null = null;
    async function scanOrphansQuietly(): Promise<OrphanSummaryMain | null> {
        if (!G.WorldRepository?.scanOrphans) return null;
        try {
            const report: OrphanSummaryMain = await G.WorldRepository.scanOrphans(loadSaved(), readDraftLinksMain());
            lastOrphanReportMain = report;
            if (report.totalCount > 0) {
                console.info(`[WorldRepository] 启动静默扫描：发现 ${report.totalCount} 项无引用数据（原图 ${report.contents.length}、照片 ${report.photos.length}、草稿 ${report.drafts.length}，预计可回收 ${formatOrphanBytesMain(report.totalBytes)}），未自动删除。`);
            } else {
                console.info('[WorldRepository] 启动静默扫描：未发现无引用数据。');
            }
            G.Home?.setOrphanSummary?.(report);
            if (!mainDollar('savedPanel').hidden) renderSaved();
            return report;
        } catch (err: unknown) {
            console.warn('[WorldRepository] 启动静默扫描失败：', err);
            return null;
        }
    }
    async function cleanupOrphansMain(): Promise<void> {
        if (!G.WorldRepository?.scanOrphans || !G.WorldRepository?.purgeOrphans) {
            toastMain('当前环境未启用统一世界仓库清理功能');
            return;
        }
        try {
            const preview: OrphanSummaryMain = await G.WorldRepository.scanOrphans(loadSaved(), readDraftLinksMain());
            lastOrphanReportMain = preview;
            G.Home?.setOrphanSummary?.(preview);
            if (!preview.totalCount) {
                toastMain('当前没有可清理的无引用数据（所有原图、照片与草稿均被现存世界引用）', 4500);
                if (!mainDollar('savedPanel').hidden) renderSaved();
                return;
            }
            const detail = [
                preview.contents.length ? `无引用原图 ${preview.contents.length} 项` : '',
                preview.photos.length ? `无引用照片 ${preview.photos.length} 项` : '',
                preview.drafts.length ? `无引用草稿 ${preview.drafts.length} 项` : ''
            ].filter(Boolean).join('、');
            const ok = confirm(`检测到 ${preview.totalCount} 项无引用数据（${detail}），预计可释放约 ${formatOrphanBytesMain(preview.totalBytes)}。\n\n确认立即清理吗？清理前会按当前全部现存世界再次复核引用，共享资源不会被删除。`);
            if (!ok) return;
            // 删除前按当前全部现存世界重新读取并交由 purgeOrphans 再次复核引用。
            const purged: {totalCount:number;freedBytes:number} = await G.WorldStore.withWorldSnapshot(async (rows: WorldStoreRecord[]) => {
                await G.WorldRepository.resumePackImports();
                return G.WorldRepository.purgeOrphans(rows, readDraftLinksMain());
            });
            const after: OrphanSummaryMain = await G.WorldRepository.scanOrphans(loadSaved(), readDraftLinksMain());
            lastOrphanReportMain = after;
            G.Home?.setOrphanSummary?.(after);
            if (!mainDollar('savedPanel').hidden) renderSaved();
            if (purged.totalCount > 0) {
                toastMain(`已清理 ${purged.totalCount} 项无引用数据，释放约 ${formatOrphanBytesMain(purged.freedBytes)}`, 5000);
            } else {
                toastMain('复核后已无需要清理的数据（均被现存世界引用）', 4500);
            }
        } catch (err: unknown) {
            toastMain('清理无引用数据失败：' + (err instanceof Error ? err.message : String(err)), 7000);
        }
    }
    function renderSaved() {
        const list = loadSaved();
        const orphanNote = lastOrphanReportMain && lastOrphanReportMain.totalCount > 0
            ? `（发现 ${lastOrphanReportMain.totalCount} 项 · 约 ${formatOrphanBytesMain(lastOrphanReportMain.totalBytes)}）`
            : '';
        mainDollar('savedBody').innerHTML = (list.length ? list.map((w: any, i: any) => `<div class="saved-item"><img src="${escMain(w.builtin || /^data:image\/(jpeg|png);base64,/.test(w.thumb || '') ? w.thumb : '')}" alt=""><div><b>${escMain(w.name)}</b><small>${escMain(w.summary || '')}<br>种子 ${w.state.seed}${w.builtin ? (w.updated ? ' · 本机个人地球' : ' · 待推演') : ' · 保存于 ' + new Date(w.updated).toLocaleString('zh-CN', { hour12: false })}</small>
      <small class="file-info" data-fileinfo="${escMain(w.key)}" data-filever="${escMain(encodeURIComponent(fileHandleKey(w)))}" hidden>世界文件：<b></b></small>
      <div class="row"><button class="chip primary" data-open="${i}">打开</button>${w.builtin ? `<button class="chip" data-export="${i}">导出地球存档</button>` : `<button class="chip" data-rename="${i}">改名</button><button class="chip" data-export="${i}">保存到文件</button><button class="chip" data-saveas="${i}">另存为…</button><button class="chip" data-delete="${i}">删除</button>`}</div></div></div>`).join('')
            : '<p class="saved-empty">还没有保存的世界。每次推演完成都会自动保存在这个浏览器里；也可以从菜单导入之前导出的世界文件。</p>')
            + '<p class="saved-note">世界文件包含生成设置、原始地图、人物、改名与标记；打开时按当前规则重新推演世界。保存到文件时可以自选位置。换端口或换浏览器看不到旧世界时，请先回到旧端口导出 .planet.zip 再导入。</p>'
            + `<div class="row" style="display:flex;gap:8px;margin-top:6px;flex-wrap:wrap"><button class="btn ghost" id="savedImport">导入世界文件…</button><button class="btn ghost" id="savedCleanOrphans" type="button">清理无引用数据${orphanNote}</button></div>`;
        renderFileInfo();
    }
    async function deleteWorldRecord(w: {key:string; builtin?:boolean; engineVersion?:string; rulesVersion?:string}) {
        try {
            return await withWorldLocks(async () => {
                if (w.builtin) return false;
                await recoverWorld(w.key);
                const all = loadSaved();
                const nextList = all.filter((x: {key:string; engineVersion?:string; rulesVersion?:string}) => !(x.key === w.key && x.engineVersion === w.engineVersion && (w.rulesVersion === undefined || x.rulesVersion === w.rulesVersion)));
                const ok = await storeSaved(nextList, true);
                if (!ok) return false;
                await files.del(w, nextList.some((x: {key:string; engineVersion?:string; rulesVersion?:string}) => x.key === w.key));
                if (G.WorldRepository) {
                    try {
                        const links = readDraftLinksMain();
                        const plan = G.WorldRepository.planDeletion(all, w, links);
                        await G.WorldRepository.executeDeletion(plan);
                    } catch (e) { console.warn('世界关联数据清理不完整，已记录待续跑：', e); }
                }
                // R3-01: 若删除的是当前正在展示的世界，立即清理内存态并切回首页，防止后续随手编辑复活资产已被销毁的僵尸档。
                const viewingCurrent = appMain.state && !G.Config.isPersonalEarthSlot(appMain.state) && G.Config.encode(appMain.state) === w.key
                    && !recordOf(w.key, nextList);
                if (viewingCurrent) {
                    try {
                        if (nameEditor) {
                            if (typeof nameEditor._cancelRename === 'function') nameEditor._cancelRename();
                            else { nameEditor.remove(); nameEditor = null; }
                        }
                        const rollElDel = document.getElementById('rollDialog');
                        if (rollElDel) rollElDel.hidden = true;
                        clearWorkerWorld();
                        G.NativeMods?.apply?.({});
                        const qElDel = mainDollar('q') as HTMLInputElement | null;
                        if (qElDel) qElDel.value = '';
                        const resElDel = mainDollar('results');
                        if (resElDel) resElDel.hidden = true;
                    } catch { /* 清理旧视图异常不阻断状态归零 */ }
                    appMain.state = null;
                    activeSaveSource = undefined;
                    appMain.data = null;
                    appMain.name = '';
                    appMain.names = {};
                    appMain.customLabels = [];
                    tools.markers = [];
                    map.d = null;
                    if (G.Home?.show) G.Home.show();
                }
                // 同一分享键可有不同规则版本，删除旧记录不能把仍在使用的当前版本一起从外壳移除。
                if (!recordOf(w.key, nextList))
                    window.dispatchEvent(new CustomEvent('planet-world-deleted', { detail: { key: w.key } }));
                return ok;
            });
        } catch (error) { toastMain(String(error), 9000); throw error; }
    }

    async function renameSavedWorld(w: { key: string; engineVersion?: string; rulesVersion?: number }, name: string) {
        return withWorldLocks(() => persistWorldName(w, name));
    }
    async function persistWorldName(w: {key:string; engineVersion?:string; rulesVersion?:number}, name: string) {
        await recoverWorld(w.key);
        const list = loadSaved(), record = list.find((item: { key: string; engineVersion?: string; rulesVersion?: number }) => item.key === w.key && item.engineVersion === w.engineVersion && (w.rulesVersion === undefined || item.rulesVersion === w.rulesVersion));
        if (!record)
            return;
        stateOf(record);
        record.name = name;
        record.names = { ...record.names, world: name };
        if (G.Config.isPersonalEarthSlot(record.state) ? !await G.WorldStore.saveEarth(record, undefined, { lockHeld: true }) : !await storeSaved(list, true, activeSaveSource?.key === w.key ? activeSaveSource : undefined))
            return;
        if (G.WorldRepository) {
            try {
                await G.WorldRepository.mirrorRecords(loadSaved(), 'rename');
            } catch (e) { console.warn('世界重命名镜像到统一仓库失败：', e); }
        }
        if (appMain.state && G.Config.encode(appMain.state) === w.key && currentRecord(record)) {
            if (activeSaveSource?.key === w.key) activeSaveSource = recordOf(w.key);
            appMain.names.world = name;
            mainDollar('worldName').textContent = name;
        }
        return record;
    }
    appMain.renameCurrentWorld = (name: string) => renameSavedWorld({ key: G.Config.encode(appMain.state), engineVersion: VER, rulesVersion: G.HumanRules.VERSION }, name);
    mainDollar('savedBody').addEventListener('click', async (e: MouseEvent) => {
        const list = loadSaved(), b = (e.target as Element | null)?.closest('button') as HTMLButtonElement | null;
        if (!b)
            return;
        if (b.id === 'savedImport') {
            pickImport();
            return;
        }
        if (b.id === 'savedCleanOrphans') {
            await cleanupOrphansMain();
            return;
        }
        const i = +(b.dataset['open'] ?? b.dataset['rename'] ?? b.dataset['export'] ?? b.dataset['saveas'] ?? b.dataset['delete'] ?? -1), w = list[i];
        if (!w)
            return;
        if (b.dataset['open'] !== undefined && checkWorld(w)) {
            mainDollar('savedPanel').hidden = true;
            G.Wizard.close();
            generate(stateOf(w), { name: w.name, ms: w.ms });
        }
        if (!w.builtin && b.dataset['rename'] !== undefined) {
            const n = prompt('新的名称', w.name);
            if (n?.trim()) {
                try {
                    await renameSavedWorld(w, n.trim());
                    renderSaved();
                }
                catch (err: unknown) {
                    alert('改名失败：' + (err instanceof Error ? err.message : String(err)));
                }
            }
        }
        if (b.dataset['export'] !== undefined)
            exportWorld(w);
        if (b.dataset['saveas'] !== undefined)
            exportWorld(w, 'saveAs');
        if (!w.builtin && b.dataset['delete'] !== undefined) {
            if (b.disabled) return;
            if (!confirm(`删除「${w.name}」？该世界关联的原图、草稿、照片和城市布局也会一并清理，共享资源会保留。`)) return;
            b.disabled = true;
            try {
                await deleteWorldRecord(w);
                renderSaved();
            }
            catch (err: unknown) {
                b.disabled = false;
                alert('删除世界失败：' + (err instanceof Error ? err.message : String(err)));
            }
        }
    });
    mainDollar('importFile').addEventListener('change', (e: Event) => { const input = e.target as HTMLInputElement | null; const f = input?.files?.[0]; if (f)
        importWorld(f); if (input) input.value = ''; });
    mainDollar('wizSaved').addEventListener('click', () => mainDollar('wizClose').click());
    // ---------- 菜单 ----------
    mainDollar('menu').addEventListener('click', async (e: any) => {
        const b = e.target.closest('[data-act]');
        if (!b)
            return;
        mainDollar('menu').hidden = true;
        const act = b.dataset.act;
        if (act === 'home')
            G.Home.show();
        if (act === 'studio') {
            if (appMain.data && appMain.state)
                G.Studio.editWorld(appMain.state, appMain.names.world || mainDollar('worldName').textContent);
            else
                toastMain('先创建或打开一个世界');
        }
        if (act === 'library')
            G.Home.showLibrary();
        if (act === 'religions')
            G.RelLib.show();
        if (act === 'species')
            G.SpeciesLib.show();
        if (act === 'resources')
            G.ResourceLib.show();
        if ((act === 'export' || act === 'saveAs') && appMain.data) {
            let rec: any = await saveWorld();
            if (!rec) {
                rec = buildMemoryWorldRecord();
                if (rec) toastMain('当前存档目录处于只读/切换状态，已直接从当前页面内存导出备份', 6500);
            }
            if (rec)
                exportWorld(rec, act === 'saveAs' ? 'saveAs' : undefined);
        }
        if (act === 'exportPack' && appMain.data) {
            if (G.ExportStudio) G.ExportStudio.open('pack');
            else toastMain('导出台尚未就绪，请稍候重试');
        }
        if (act === 'import')
            pickImport();
        if (act === 'wizard')
            G.Wizard.open(wizardState(), (st: any) => { freshRules(st); st.libs = G.Home.snapshot(); st.rlibs = G.RelLib.snapshot(); st.slibs ||= G.SpeciesLib.snapshot(!!st.magic); generate(st); }, true, false, G.NativeMods?.selection?.());
        if (act === 'reseed' && appMain.state) {
            if (appMain.isBuiltinEarth()) {
                const record = recordOf(G.Config.encode(appMain.state));
                const st = record ? stateOf(record) : JSON.parse(JSON.stringify(appMain.state));
                st.seed = G.BuiltinEarth.newSeed();
                if (record) rebuildEarth(record, st);
                else generate(st);
                return;
            }
            const st = freshRules(JSON.parse(JSON.stringify(appMain.state)));
            st.seed = (Math.random() * 1e9) | 0;
            delete st.rolls;
            delete st.soloRolls;
            delete st.humanEdit;
            delete st.rivers;
            if (st.creation) {
                delete st.creation;
                delete st.terrainInput;
            }
            generate(st);
        }
        if (act === 'png' && appMain.data) {
            if (G.ExportStudio)
                G.ExportStudio.open();
            else {
                const worldName = String(appMain.data.stats?.worldName || '世界');
                mainDollar('map').toBlob((b2: Blob | null) => {
                    if (!b2) {
                        toastMain('无法生成截图');
                        return;
                    }
                    const a = document.createElement('a');
                    a.href = URL.createObjectURL(b2);
                    a.download = `${worldName}星.png`;
                    document.body.append(a);
                    a.click();
                    a.remove();
                    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
                });
            }
        }
        if (act === 'share' && appMain.data) {
            let rec: Record<string, unknown> | null | undefined = await saveWorld();
            if (!rec) {
                rec = buildMemoryWorldRecord();
                if (rec) toastMain('当前存档目录处于只读/切换状态，已直接从当前页面内存导出备份', 6500);
            }
            if (rec)
                exportWorld(rec, 'saveAs');
        }
    });
    let toastT = 0;
    appMain.toast = (s: string, ms?: number) => toastMain(s, ms);
    // 创作台接口：生成历史、打开某一版历史、关闭后回到地图或首页
    appMain.loadSaved = () => loadSaved();
    appMain.recordOf = recordOf;
    let applyingHuman = false;
    appMain.applyCreationCurrent = async (st: Record<string, unknown>, input: Record<string, unknown>, worldName: string | undefined, opts?: { deferRefresh?: boolean }) => {
        if (appMain.importReadOnly || applyingHuman || pendingGeneration || importReading || !appMain.data)
            throw new Error('当前无法应用人文修改');
        G.Config.validateState(st);
        await importIdentity(st);
        if (await importIdentity(appMain.state) !== await importIdentity(st)) throw Error('草稿与当前世界的代码组合不一致');
        applyingHuman = true;
        const oldState = appMain.state, oldNames = appMain.names, oldPeople = appMain.people, oldData = appMain.data, oldView = { ...map.view };
        let committed = false;
        let persisted = false;
        let succeeded = false;
        const install = (m: any, state: any, names: any, people: any, worldKey: string, pending = false) => {
            if (m.worldGen !== undefined)
                appMain._worldGen = m.worldGen;
            appMain.state = state;
            appMain.names = names;
            appMain.people = people;
            m.cfg = G.Config.toCfg(state);
            G.Timeline?.reset();
            appMain.data = m;
            G.DeepMap.reset(appMain);
            appMain.magic = m.magic ? G.MagicMap.create(m) : null;
            mainDollar('worldName').textContent = names.world || m.stats.worldName + '星';
            applyNames();
            applyPrefix();
            buildIndex();
            map.setData(m, G.Config.tileKey ? G.Config.tileKey(state) : worldKey, pending);
            Object.assign(map.view, oldView);
            map.clamp();
            map.draw();
            map.scheduleFrame();
            const s = m.stats;
            mainDollar('worldStats').textContent = `${s.countries} 个国家${s.looseCountries ? `（含 ${s.looseCountries} 个游牧与部落政体）` : ''} · ${s.provinces} 个省份 · ${s.settlements} 处聚落`;
            discardGlobeMain();
            appMain.thumbs = {};
            renderPanelMain();
            renderLegendMain();
            renderInfo();
            appMain.editInfo = null;
            if (!pending) appMain.loadEditInfo().then(syncRollBtn, console.warn);
            syncRollBtn();
        };
        let nextKey = '', oldKey = '';
        try {
            nextKey = G.Config.encode(st);
            const people = oldPeople.map((person: any) => bindPersonToWorld(person, nextKey));
            const prepared = G.PlayTrace?.begin('world.prepare');
            await call('creationPrepareCurrent', { input });
            prepared?.();
            const submitted = G.PlayTrace?.begin('world.commit');
            const hasGeography = !!(oldData.contours && oldData.isobars && oldData.plateSegs && oldData.rivers);
            const m = await call('creationCommitCurrent', { hasGeography });
            submitted?.();
            committed = true;
            if (m.reuseGeography) {
                for (const field of ['rivers', 'plateSegs', 'plateMarks', 'smallLakes', 'deltas',
                    'weatherGridWidth', 'winds', 'currents', 'koppenShare', 'biomeShare', 'basins',
                    'contours', 'isobars'])
                    m[field] = oldData[field];
            }
            const names = Object.fromEntries(Object.entries(oldNames).filter(([k]: any) => !/^(country|province|city|culture|language|religion):/.test(k)));
            if (worldName)
                names['world'] = worldName;
            oldKey = G.Config.encode(oldState);
            const installed = G.PlayTrace?.begin('world.install');
            install(m, st, names, people, nextKey, true);
            installed?.();
            const saved = G.PlayTrace?.begin('world.save');
            const rec: any = await saveWorld(true, oldKey);
            saved?.();
            if (!rec || !appMain._lastSaveSucceeded)
                throw new Error('世界未能保存，已撤回人文修改');
            persisted = true;
            const confirmed = G.PlayTrace?.begin('world.confirm');
            // 只有存档成功且历史输入没变，才能把既有历史快照转给新世界。重开后仍须重放新底稿。
            const sameHistory = G.Config.encode({ ...oldState, humanEdit: undefined }) === G.Config.encode({ ...st, humanEdit: undefined });
            const fromSignature = sameHistory ? snapshotSignatureFor(oldState, oldData.cfg, true) : undefined;
            const signature = fromSignature ? snapshotSignatureFor(st, appMain.data.cfg, true) : undefined;
            await call('creationConfirmCurrent', { fromSignature, signature });
            committed = false;
            confirmed?.();
            succeeded = true;
            if (!opts?.deferRefresh) {
                map.deferRaster = false;
                map.refreshRaster();
                map.draw();
                map.scheduleFrame();
            }
            appMain.loadEditInfo().then(syncRollBtn, console.warn);
            if (oldKey && nextKey && oldKey !== nextKey) {
                try { await files.transfer(oldKey, nextKey); }
                catch (transferErr: unknown) { console.warn('文件关联转移失败', transferErr); }
            }
            syncMapUrl();
            return rec;
        }
        catch (error: unknown) {
            map.deferRaster = false;
            const errMsg = error instanceof Error ? error.message : String(error);
            if (committed && !persisted) {
                try {
                    const m = await call('creationRollbackCurrent', {});
                    install(m, oldState, oldNames, oldPeople, G.Config.encode(oldState));
                }
                catch (rollbackError: unknown) {
                    throw new Error(errMsg + '；恢复原地图失败：' + (rollbackError instanceof Error ? rollbackError.message : String(rollbackError)));
                }
            }
            else if (!persisted) {
                try {
                    await call('creationCancelCurrent', {});
                }
                catch (_: unknown) { }
            }
            else {
                // 存档已落盘但工作线程确认异常：仍须退出延迟渲染态并同步 URL，避免地图停在半刷新状态。
                map.refreshRaster();
                map.draw();
                map.scheduleFrame();
                appMain.loadEditInfo().then(syncRollBtn, console.warn);
                if (oldKey && nextKey && oldKey !== nextKey) {
                    try { await files.transfer(oldKey, nextKey); }
                    catch (transferErr: unknown) { console.warn('文件关联转移失败', transferErr); }
                }
                syncMapUrl();
                throw new Error('人文修改已保存到存档，但工作线程确认异常（' + errMsg + '），建议重新打开世界以同步状态');
            }
            throw error;
        }
        finally {
            if (!opts?.deferRefresh || !succeeded)
                map.deferRaster = false;
            applyingHuman = false;
            if (workerLostDuringCommit) {
                workerLostDuringCommit = false;
                leaveLostWorld();
            }
        }
    };
    appMain.startCreationBuild = (st: any, cb: any) => generate(st, null, null, { creationBuild: cb });
    function upgradeLegacyState(rec: WorldStoreRecord): Record<string, unknown> {
        const raw = rec.state && typeof rec.state === 'object' && !Array.isArray(rec.state)
            ? rec.state as Record<string, unknown>
            : null;
        if (!raw) throw Error('旧存档缺少世界设定，无法按当前规则重新推演');
        if (raw['codeMount'] !== undefined) throw Error('此世界绑定了代码模组组合，请在原版本或对应代码组合中打开');
        const next: Record<string, unknown> = G.Config.defaults();
        if (typeof raw['seed'] === 'number' && Number.isInteger(raw['seed']) && raw['seed'] >= 0) next['seed'] = raw['seed'];
        if (typeof raw['res'] === 'number' && Array.isArray(G.Config.GRID_WIDTHS) && G.Config.GRID_WIDTHS.includes(raw['res'])) next['res'] = raw['res'];
        if (typeof raw['worldName'] === 'string' && raw['worldName'].trim()) next['worldName'] = raw['worldName'].trim();
        else if (typeof rec['name'] === 'string' && rec['name'].trim()) next['worldName'] = rec['name'].trim().replace(/星$/, '');
        const rawA = raw['a'] && typeof raw['a'] === 'object' ? raw['a'] as Record<string, unknown> : null;
        const nextA = next['a'] as Record<string, string>;
        if (rawA) {
            for (const q of G.Config.Q as { id: string; o: string[][] }[]) {
                const v = rawA[q.id];
                if (typeof v === 'string' && G.Config.optOf(q, v)) nextA[q.id] = v;
            }
        }
        if (raw['custom'] && typeof raw['custom'] === 'object' && !Array.isArray(raw['custom'])) {
            next['custom'] = JSON.parse(JSON.stringify(raw['custom']));
        }
        if (raw['poi'] && typeof raw['poi'] === 'object') next['poi'] = G.Config.normalizePoi(raw['poi']);
        if (typeof raw['climateCustom'] === 'boolean') next['climateCustom'] = raw['climateCustom'];
        if (typeof raw['tempBias'] === 'number' && Number.isFinite(raw['tempBias'])) next['tempBias'] = raw['tempBias'];
        if (typeof raw['moisture'] === 'number' && Number.isFinite(raw['moisture'])) next['moisture'] = raw['moisture'];
        if (raw['popMode'] === 'env' || raw['popMode'] === 'range') next['popMode'] = raw['popMode'];
        if (typeof raw['popLo'] === 'number' && Number.isFinite(raw['popLo'])) next['popLo'] = raw['popLo'];
        if (typeof raw['popHi'] === 'number' && Number.isFinite(raw['popHi'])) next['popHi'] = raw['popHi'];
        if (raw['magic'] === false) {
            next['magic'] = false;
        } else if (raw['magic'] && typeof raw['magic'] === 'object' && (raw['magic'] as { enabled?: boolean }).enabled !== false) {
            try { next['magic'] = G.MagicSettings.validate(JSON.parse(JSON.stringify(raw['magic']))); }
            catch { next['magic'] = G.MagicSettings.defaults(); }
        }
        if (Array.isArray(raw['modSnapshot']) && raw['modSnapshot'].length) {
            next['modSnapshot'] = JSON.parse(JSON.stringify(raw['modSnapshot']));
        }
        freshRules(next);
        delete next['rolls'];
        delete next['soloRolls'];
        delete next['earthReference'];
        if (G.Home?.snapshot) next['libs'] = G.Home.snapshot();
        if (G.RelLib?.snapshot) next['rlibs'] = G.RelLib.snapshot();
        if (G.SpeciesLib?.snapshot) next['slibs'] = G.SpeciesLib.snapshot(!!next['magic']);
        if (G.ResourceLib?.snapshot) next['resourceLib'] = G.ResourceLib.snapshot();
        if (G.Military?.validateRules) next['militaryRules'] = G.Military.validateRules();
        try {
            return G.Config.validateState(next, 'snapshot');
        } catch {
            // 若旧档自定义数值字段结构已变更，回退自定义覆盖项后保留其余问卷和种子再校验。
            next['custom'] = {};
            return G.Config.validateState(next, 'snapshot');
        }
    }
    appMain.resimulateWorldKey = (key: string) => {
        if (G.parent?.__modExpired) {
            toastMain('模组会话失效，请先备份并返回原版重新启动');
            return false;
        }
        const list = loadSaved();
        const rec = list.find((row: WorldStoreRecord) => row.key === key && !currentRecord(row))
            || list.find((row: WorldStoreRecord) => row.key === key);
        if (!rec) {
            toastMain('本机没有这份存档，请先导入世界文件');
            return false;
        }
        if (pendingGeneration || committingWorld || importReading || applyingHuman) {
            toastMain('请等当前世界推演或应用完成后再重新推演');
            return false;
        }
        if (rec.builtin) {
            try {
                const surveyed = G.BuiltinEarth.survey(rec);
                rebuildEarth(rec, surveyed.state);
                return true;
            } catch (e) {
                toastMain(e instanceof Error ? e.message : String(e), 8000);
                return false;
            }
        }
        if (currentRecord(rec)) return appMain.openWorldKey(key);
        try {
            const st = upgradeLegacyState(rec);
            generate(st, { name: rec['name'], ms: rec['ms'], upgradedFrom: rec.rulesVersion || rec.engineVersion || '旧版规则' });
            return true;
        } catch (e) {
            toastMain(e instanceof Error ? e.message : String(e), 8000);
            return false;
        }
    };
    appMain.openWorldKey = (key: string, opts?: {editAfterLoad?: boolean}) => {
        if (G.parent?.__modExpired) {
            toastMain('模组会话失效，请先备份并返回原版重新启动');
            return false;
        }
        const list = loadSaved();
        const rec = recordOf(key, list) || list.find((row: WorldStoreRecord) => row.key === key);
        if (!rec) {
            toastMain('本机没有这份存档，请先导入世界文件');
            return false;
        }
        if (pendingGeneration || committingWorld || importReading || applyingHuman) {
            toastMain('请等当前世界推演或应用完成后再打开世界');
            return false;
        }
        if (!checkWorld(rec))
            return false;
        generate(stateOf(rec), { name: rec.name, ms: rec.ms }, undefined, opts);
        return true;
    };
    appMain.studioClosed = () => {
        if (appMain.data || pendingGeneration) return;
        appMain.onWorldCleared?.();
        G.Home.show();
    };
    appMain.leaveGlobe = () => { if (!mainDollar('globeWrap').hidden) showGlobe(false); };
    function toastMain(s: string, ms?: number): void { const t = mainDollar('toast'); t.textContent = s; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, ms || 3200); }
    // ---------- 启动 ----------
    async function boot(): Promise<void> {
        await Promise.all([G.WorldStore.init(), G.Home.loadBuiltin(), G.RelLib.load()]);
        if (G.WorldRepository) {
            try { await withWorldLocks(() => G.WorldRepository.resumePackImports()); }
            catch (error) {
                appMain.packImportPending = false;
                worldNotice('正在恢复布局，已暂停写入。' + (error instanceof Error ? error.message : String(error)));
            }
            try {
                // 原生库在 WorldStore.init 中已迁入并核验，不能因换端口而重写全部账本。
                if (!G.WorldStore.isNative()) await G.WorldRepository.migrateLegacy(loadSaved());
            } catch (e) { console.warn('世界仓库迁移失败，旧库数据保持不变：', e); }
            try {
                if (await G.WorldRepository.hasPendingDeletions()) {
                    await G.WorldStore.withWorldSnapshot((rows: WorldStoreRecord[]) =>
                        G.WorldRepository.resumeDeletions(rows, readDraftLinksMain()));
                }
            } catch (e) { console.warn('世界仓库删除续跑失败：', e); }
        }
        startWorker();
        map.resize();
        let transfer;
        try { transfer = await G.NativeMods?.consumeWorld?.(); }
        catch (error) { toastMain('无法读取上次切换，请重新选择世界。' + String(error), 12000); }
        const requestedHash = restoreMapView(transfer?.hash || location.hash);
        const fromHash = G.Config.decode(requestedHash);
        if (G.City)
            G.City.init(appMain);
        if (G.Person)
            G.Person.init(appMain);
        if (G.MilitaryMap)
            G.MilitaryMap.init(appMain);
        if (G.Timeline)
            G.Timeline.init(appMain);
        if (G.Studio)
            G.Studio.init(appMain);
        G.Home.init({
            loadSaved, exportWorld, pickImport, fileInfo, currentRecord, checkWorld, rebuildEarth,
            cleanupOrphans: cleanupOrphansMain,
            openWorld: (w: Parameters<typeof stateOf>[0] & { name: string; ms?: unknown }) => { if (!checkWorld(w))
                return false; generate(stateOf(w), { name: w.name, ms: w.ms }); return true; },
            recreate: (w: any) => { if (!checkWorld(w))
                return false; const st = freshRules(stateOf(w)); st.seed = (Math.random() * 1e9) | 0; delete st.rolls; delete st.soloRolls; delete st.humanEdit; delete st.rivers; if (st.creation) { delete st.creation; delete st.terrainInput; } generate(st); return true; },
            deleteWorld: deleteWorldRecord,
            renameWorld: renameSavedWorld,
            createWorld: () => G.Wizard.open(wizardState(), (st: any) => { freshRules(st); st.libs = G.Home.snapshot(); st.rlibs = G.RelLib.snapshot(); st.slibs ||= G.SpeciesLib.snapshot(!!st.magic); generate(st); }, true, false, G.NativeMods?.selection?.())
        });
        // 启动后静默扫描孤儿数据（只统计不删除），不阻塞首屏。
        void scanOrphansQuietly();
        if (transfer?.digest) try {
            const {codeMount,digest,expires} = transfer;
            if (codeMount && !G.NativeMods.binding() && await G.NativeMods.switchWorld({codeMount},'',digest,expires)) return;
            sessionStorage.setItem('planet-reselect-world',JSON.stringify({digest,expires}));
            worldNotice('已切换运行环境，请重新导入刚才的世界文件以核对摘要。');
        } catch (error) {
            clearReselectWorld();
            worldNotice('无法继续切换组合，请重新选择文件。' + String(error));
        }
        if (G.BuiltinEarth.matches(requestedHash.slice(1))) {
            const rec = recordOf(G.BuiltinEarth.record.key);
            if (rec && checkWorld(rec)) await generate(stateOf(rec), { name: rec.name });
            else {
                G.Home.show();
                if (!rec) toastMain('个人地球记录与当前规则不符，原档已保留', 8000);
            }
        }
        else if (fromHash) {
            const normalized = (key:string) => { const params = new URLSearchParams(key); params.sort(); return params.toString(); };
            const fromKey = fromHash.requiresCode ? normalized(requestedHash.slice(1)) : G.Config.encode(fromHash);
            const records = loadSaved().filter((w: {key:string}) => fromHash.requiresCode ? normalized(w.key) === fromKey : w.key === fromKey);
            const rec = records.find(currentRecord) || records[0];
            if (rec && checkWorld(rec))
                await generate(stateOf(rec), { name: rec.name, ms: rec.ms });
            else if (rec)
                G.Home.show();
            else {
                G.Home.show();
                toastMain('此链接缺少本机世界设定，请导入完整世界文件或创建世界', 8000);
            }
        }
        // 本机只有一颗待推演的地球时，不再一打开就自动推演：首页应当立刻可用，
        // 由「进入地图」开始推演，推演中回首页也不会卡住。
        else {
            G.Home.show();
            if (location.hash)
                toastMain('世界链接不完整，请导入完整世界文件', 7000);
        }
    }
    boot().catch((error: unknown) => toastMain('启动失败：' + (error instanceof Error ? error.message : String(error)), 9000));
