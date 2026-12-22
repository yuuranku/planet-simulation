declare let auxOpen: any;
    appMain.rollDialog = rollDialog;
    // ---------- 图层面板 ----------
    function toggleMain(key: string, label: string, on: any, group: any) { return `<button class="tg${on ? ' on' : ''}" data-${group}="${key}"><span>${label}</span><i class="sw-ui"></i></button>`; }
    appMain.seasonOverlays = () => SEASON_OVERLAYS
      .filter(([key]: any) => allowsWeatherOverlay(appMain.topic(), key))
      .map(([key, label]: any) => ({ key, label, on: appMain.sx[key] }));
    appMain.toggleSeasonOverlay = (key: any) => {
        if (!Object.hasOwn(appMain.sx, key) || !allowsWeatherOverlay(appMain.topic(), key))
            return;
        appMain.sx[key] = !appMain.sx[key];
        if (!mainDollar('layerPanel').hidden)
            renderPanelMain();
        map.draw();
        renderLegendMain();
        window.dispatchEvent(new Event('planet-season-overlays'));
    };
    // 辅助图层面板：专题图在左侧栏里切换，这里只管叠在专题图上的辅助内容，按用途分四组
    const AUX_GROUPS: any = [
        ['地表', [['elev', '高程'], ['depth', '海深'], ['coast', '海岸与等高线'], ['landform', '地貌符号', '火山、湿地与林冠']]],
        ['水与冰', [['rivers', '河流'], ['lakes', '湖泊'], ['snow', '积雪与海冰', '估计'], ['frost', '冻土潜势', '按四季冻融与积雪估算']]],
        ['经纬', [['grid', '经纬线'], ['polar', '极圈与极点']]],
        ['注记与人文', [['names', '地理名称', '山脉湖海河流'], ['cities', '城市聚落'], ['roads', '交通网络'], ['borders', '国界与国名'], ['works', '重大工程', '运河、长城、驰道、灌区…'], ['wonders', '奇观', '城旁金印与城外圣域'], ['naturals', '自然胜景', '极峰、瀑布、峡谷、火山…'], ['nominal', '名义势力范围', '宣称地画条纹'], ['nopre', '去掉国号前缀', '后唐 → 唐']]],
    ];
    function auxTile(k: any, label: any, sub: any) {
        const on = k === 'nopre' ? appMain.noPrefix : appMain.aux[k];
        return `<button class="ax-tg${on ? ' on' : ''}" ${k === 'nopre' ? 'data-pre="1"' : `data-aux="${k}"`} aria-pressed="${!!on}"><span class="ax-t"><b>${label}</b>${sub ? `<small>${sub}</small>` : ''}</span><i class="sw-ui"></i></button>`;
    }
    function renderPanelMain() {
        const tab = appMain.tab;
        document.querySelectorAll('#tabs button').forEach((b: any) => b.classList.toggle('on', b.dataset.tab === tab));
        let h = `<p class="ax-now">当前专题 <b>${escMain(TOPIC_NAME[appMain.topic()] || '')}</b></p>`;
        if (usesWeatherOverlays(appMain.topic())) {
            h += '<h3>' + (appMain.topic() === 'scurrent' ? '洋流线束' : '风场与水文叠图') + '</h3>';
            h += '<div class="ax-grid">' + appMain.seasonOverlays().map(({ key, label, on }: any) =>
                '<button class="ax-tg' + (on ? ' on' : '') + '" data-sx="' + key + '" aria-pressed="' + on + '"><span class="ax-t"><b>' + label + '</b></span><i class="sw-ui"></i></button>').join('') + '</div>';
        }
        for (const [title, list] of AUX_GROUPS)
            h += `<h3>${title}</h3><div class="ax-grid">${list.map(([k, n, sub]: any) => auxTile(k, k === 'coast' && G.Render.analyticalTopics.has(appMain.topic()) ? '海岸与湖岸' : n, sub)).join('')}</div>`;
        h += `<p class="note">地貌、冰雪、河流、地名、城市、交通和国界的开关按专题分别记忆。</p>`;
        mainDollar('panelBody').innerHTML = h;
    }
    // ---------- 综合地图：人文叠图（选一张人文图 + 不透明度）----------
    const HUM_LAYERS = [['country', '国家疆域'], ['province', '省份疆域'], ['govern', '实际治理'], ['system', '行政制度'], ['culture', '文明'], ['language', '语言'], ['religion', '宗教'], ['species', '种族'], ['dejure', '法理疆域']];
    function compoPanel() {
        const a = appMain.aux, pct = Math.round((a.humA || 0) * 100);
        return `<h3>人文叠图</h3><div class="cm-hum">${HUM_LAYERS.map(([k, n]: any) => `<button class="cm-chip${a.hum === k ? ' on' : ''}" data-hum="${k}">${n}</button>`).join('')}</div>
      <label class="cm-range"><span>不透明度</span><input type="range" min="0" max="100" step="1" value="${pct}" data-huma><b id="cmHumPct">${pct}%</b></label>
      <p class="note">0% 只看地形、水系与植被；越往右，地理底色越褪成灰度、人文颜色越浓，拉满就是灰度底图上的人文图。山、林、草、沙的符号始终保留。</p>`;
    }
    let humTimer: any = 0;
    const applyHum = (refresh: any = true) => { try {
        localStorage.setItem('planet-compo-hum', appMain.aux.hum);
        localStorage.setItem('planet-compo-huma', String(appMain.aux.humA));
    }
    catch (e: any) { /* */ } if (refresh) {
        map.refreshRaster();
        map.draw();
        renderLegendMain();
    } };
    appMain.setCompoOverlay = ({ hum, humA }: any) => {
        if (hum && HUM_LAYERS.some((x: any) => x[0] === hum))
            appMain.aux.hum = hum;
        if (humA !== undefined && isFinite(+humA))
            appMain.aux.humA = Math.max(0, Math.min(1, +humA));
        applyHum();
        if (!mainDollar('layerPanel').hidden)
            renderPanelMain();
    };
    mainDollar('panelBody').addEventListener('input', (e: any) => { const r = e.target.closest('[data-huma]'); if (!r)
        return; appMain.aux.humA = (+r.value) / 100; const p = mainDollar('cmHumPct'); if (p)
        p.textContent = r.value + '%'; clearTimeout(humTimer); humTimer = setTimeout(() => applyHum(), 140); });
    mainDollar('tabs').addEventListener('click', (e: any) => { const b = e.target.closest('button'); if (b)
        appMain.setTopic(b.dataset.tab); });
    mainDollar('panelBody').addEventListener('click', (e: any) => {
        const rb = e.target.closest('[data-roll]');
        if (rb) {
            e.stopPropagation();
            rollDialog(rb.dataset.roll);
            return;
        }
        const hb = e.target.closest('[data-hum]');
        if (hb) {
            appMain.aux.hum = hb.dataset.hum;
            if (!(appMain.aux.humA > 0))
                appMain.aux.humA = 0.6;
            renderPanelMain();
            applyHum();
            return;
        }
        const t = e.target.closest('[data-topic]');
        if (t) {
            appMain.setTopic(appMain.tab, t.dataset.topic);
            return;
        }
        const s = e.target.closest('[data-season]');
        if (s) {
            appMain.season = +s.dataset.season;
            renderPanelMain();
            onTopicChange();
            return;
        }
        const sb = e.target.closest('[data-sbase]');
        if (sb) {
            appMain.setTopic('season', sb.dataset.sbase);
            return;
        }
        const sx = e.target.closest('[data-sx]');
        if (sx) {
            appMain.toggleSeasonOverlay(sx.dataset.sx);
            return;
        }
        const a = e.target.closest('[data-aux]');
        if (a) {
            const k = a.dataset.aux;
            appMain.aux[k] = !appMain.aux[k];
            renderPanelMain();
            map.refreshRaster();
            map.draw();
            renderLegendMain();
            return;
        }
        if (e.target.closest('[data-pre]')) {
            appMain.setNoPrefix(!appMain.noPrefix);
            return;
        }
    });
    function onTopicChange() { renderTipPanel(); refreshTip(); appMain.syncAux(); if (!mainDollar('layerPanel').hidden)
        renderPanelMain(); if (G.Studio?.isOpen)
        G.Studio.onMapTopic(appMain.tab, appMain.topic()); map.refreshRaster(); map.draw(); renderLegendMain(); syncRollBtn(); }
    // 编辑器切换要改的内容时，地图跟着换到对应的专题图（改国家就看国家疆域图）
    appMain.topicName = (k: any) => TOPIC_NAME[k] || '';
    appMain.setTopic = (tab: any, topic: any) => {
        if (topic === 'heritage') topic = 'poi';
        if (topic === 'magic' && !appMain.data?.magic) topic = 'terrain';
        const next = topic || appMain.topics[tab];
        if (G.DeepMap.layer && G.DeepMap.setTopic(next)) return;
        G.DeepMap.surface();
        if (appMain.tab === tab && next === appMain.topics[tab])
            return;
        const commit = () => {
            appMain.tab = tab;
            if (topic)
                appMain.topics[tab] = topic;
            if (mainDollar('layerPanel').hidden)
                document.querySelectorAll('#tabs button').forEach((b: any) => b.classList.toggle('on', b.dataset.tab === tab));
            onTopicChange();
            if (tab === 'human' && topic)
                appMain.syncHistoryLayer?.();
        };
        if (!G.Studio?.deferMapTopic?.(tab, next, commit))
            commit();
    };
    function syncRollBtn() { const b = mainDollar('rollBtn'); if (!b)
        return; const t = appMain.topic(), g = appMain.data && appMain.rollGroupOf(t); b.hidden = !g; if (g) {
        mainDollar('rollVer').textContent = appMain.rollVersion(t) > 1 ? '第 ' + appMain.rollVersion(t) + ' 版' : '';
        b.title = `单独重摇「${TOPIC_NAME[t] || ''}」：${ROLL_INFO[g][1]}`;
    } }
    appMain.syncRollBtn = syncRollBtn;
    mainDollar('rollBtn').onclick = () => rollDialog(appMain.topic());
    appMain.ui = { refresh() { renderPanelMain(); onTopicChange(); } };
    mainDollar('layerBtn').onclick = () => { mainDollar('layerPanel').hidden = !mainDollar('layerPanel').hidden; if (!mainDollar('layerPanel').hidden)
        renderPanelMain(); };
    document.querySelectorAll('[data-close]').forEach((b: any) => b.onclick = () => { mainDollar(b.dataset.close).hidden = true; if (b.dataset.close === 'infoPanel')
        setTool(null, 'info'); });
    // ---------- 图例 ----------
    const grad = (stops: any, lo: any, hi: any) => `linear-gradient(90deg,${stops.map(([v, c]: any) => `${c} ${((v - lo) / (hi - lo) * 100).toFixed(1)}%`).join(',')})`;
    const palColor = (arr: any, i: any) => `rgb(${arr[i * 3]},${arr[i * 3 + 1]},${arr[i * 3 + 2]})`;
    function symLegend() {
        return `<h5>符号（随缩放分级显示）</h5><div class="sym">
      <span><svg viewBox="0 0 28 14"><path d="M1 7c6-5 10 5 26 0" stroke="#4b8fc6" stroke-width="2"/></svg>河流（全图只显示干流，放大逐级显示支流）</span>
      <span><svg viewBox="0 0 28 14"><path d="M1 7c6-4 14 4 26 0" stroke="#76694f" stroke-width="1"/></svg>等高线（35 层，低地加密，每 6 层一条计曲线）</span>
      <span><svg viewBox="0 0 28 14"><rect width="28" height="14" rx="3" fill="rgba(214,204,160,.35)"/><path d="M3 4h6M15 4h6M8 10h6M20 10h6" stroke="#9a8556" stroke-width="1.1"/></svg>三角洲平原（地貌符号）</span>
            <span><svg viewBox="0 0 28 14"><rect width="28" height="14" rx="3" fill="rgba(150,186,170,.25)"/><path d="M2 4h5M4 5.5h2M14 4h5M8 10h6M20 10h6" stroke="#447d8c" stroke-width="1.1"/></svg>湿地范围（地貌符号）</span>
      <span><svg viewBox="0 0 28 14"><path d="M11 4h6M11 10h6" stroke="#5b4636" stroke-width="1.4"/></svg>桥梁（地方级起）</span>
      <span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#463428" stroke-width="1.6"/></svg>国界</span>
      <span>${G.MapIcons.svgFort('fort')}边境关塞（区域级起）</span>
      <span>${G.MapIcons.svgRuin()}撤守或废弃旧关（细部级）</span>
      <span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#6e503c" stroke-width="1.2" stroke-dasharray="1.5 2.5"/></svg>国家与部族边疆</span>
      ${G.MapView.roadStrokes(10, appMain.aux.style === 'modern').slice(-3).reverse().map(({color, width}: any, i: any) =>
          `<span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="${color}" stroke-width="${width}"/></svg>${'一二三'[i]}级道路</span>`).join('')}
      <span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#24588c" stroke-width="1.5" stroke-dasharray="5 3.5"/><path d="M12 4.2l4 2.8-4 2.8" fill="none" stroke="#1c4e84" stroke-width="1.3"/></svg>${appMain.data?.travel?.maritime ? `海运航线 · ${appMain.data.travel.maritime.shipName}（${appMain.data.travel.maritime.label}）` : '洋流 / 远洋航线（顺流顺风，箭头示航向）'}</span>
      <span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#1a707e" stroke-width="1.4" stroke-dasharray="6 2.5 2 2.5"/></svg>季风航线（冬夏换季往返）</span>
      <span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#4b8fc6" stroke-width="1.6"/><path d="M1 7h26" stroke="#103e70" stroke-width="1.7" stroke-dasharray="5 3.2"/></svg>内河航道</span>
      ${appMain.data && appMain.data.travel.era === 'industrial' ? '<span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#3a3f46" stroke-width="2.5"/><path d="M1 7h26" stroke="#fff" stroke-dasharray="3 3"/></svg>铁路</span>' : ''}
      <span>${G.MapIcons.svgCity('capital')}首都</span>
      <span>${G.MapIcons.svgCity('metro')}大都会</span>
      <span>${G.MapIcons.svgCity('city')}城市</span><span>${G.MapIcons.svgCity('town')}城镇</span><span>${G.MapIcons.svgHoly()}圣城</span>
      <span>${G.MapIcons.svgCity('site')}小聚落</span><span>${G.MapIcons.svgPort()}港口城市（海港、岛港、湖港）</span></div>
      <p style="margin-top:8px">世界级显示首都与大都会。区域级可见一、二级道路，地方级逐步展开三级支路。放大到细部级可见完整路网、小聚落与更多地名。</p>`;
    }
    appMain.refreshLegend = () => renderLegendMain();
    const shareText = (share: any) => (share < 0.001 ? '<0.1' : (100 * share).toFixed(1).replace(/\.0$/, '')) + '%';
    const outletType: any = { ocean: '入海河口', lake: '内陆湖', inland: '内流洼地' };
    const basinLabel = (geo: any, id: any) => {
      const zone = geo.zones?.basin?.find((z: any) => z.c === id);
      const river = zone && geo.riverNames?.[zone.ri];
      return river ? river.name + '流域' : id + ' 号流域';
    };
    function scaleLegend(title: any, ramp: any, ticks: any) {
      const labels = ticks.map(([v, label]: any) => {
        const p = (v - ramp.lo) / (ramp.hi - ramp.lo) * 100;
        return `<span style="left:${p}%">${label}</span>`;
      }).join('');
      return `<h5>${title}</h5><div class="ramp" style="background:${grad(ramp.stops, ramp.lo, ramp.hi)}"></div><div class="geo-ticks">${labels}</div>`;
    }
    function areaLegend(types: any, shares: any, climate: any) {
      const groups = new Map(), groupNames: any = { A: '热带', B: '干旱带', C: '温带', D: '冷温带', E: '极地与高山寒带' };
      const ids = shares.map((_: any, i: any) => i).filter((i: any) => shares[i] > 0);
      if (!climate) ids.sort((a: any, b: any) => shares[b] - shares[a]);
      for (const i of ids) {
        const [name, color] = climate ? [types[i][0] + ' · ' + types[i][1], types[i][2]] : types[i];
        const group = climate ? groupNames[types[i][0][0]] : '生物群系';
        if (!groups.has(group)) groups.set(group, []);
        groups.get(group).push(`<div class="geo-row"><i style="background:${color}"></i><span>${name}</span><b>${escMain(shareText(shares[i]))}</b></div>`);
      }
      return groups.size ? Array.from(groups, ([k, rows]: any) => `<h5>${k}</h5>${rows.join('')}`).join('') : '<p>当前世界没有可分类的陆地。</p>';
    }
    function soilLegend(geo: any, d: any) {
        const share = geo.soilShare || d.soilShare || [], T = G.Soil.TYPES;
        const rows = T.map((_t: any, i: any) => [i, share[i] || 0]).filter(([, v]: any) => v > 0).sort((a: any, b: any) => b[1] - a[1]);
        let h: any = `<p>土类交界处会融入邻近土色。指向地图可查看当地的主要土类。</p><h5>土类（占陆地面积 · 肥力）</h5><div class="soil-leg">${rows.map(([i, v]: any) => `<div class="soil-row" title="${escMain(T[i][6])}"><i style="background:${T[i][2]}"></i><em>${escMain(T[i][1])}</em><span>${escMain(shareText(v))}</span><b title="典型肥力 ${Math.round(T[i][3] * 100)} 分"><u style="width:${Math.round(T[i][3] * 100)}%"></u></b></div>`).join('')}</div>`;
        h += `<p>按成土因素推出：母质（火山灰、河流冲积、盐湖与海滨）、气候（年均温、年降水）、地形（坡度、海拔、洼地）、植被与水文（河漫滩、三角洲、沼泽、冻土）。改地形、画河流后随之变化。</p>`;
        h += (d.soilV || 0) >= 1 ? '<p>土壤肥力已计入农业潜力：冲积土、黑土、火山灰土最肥，盐碱土、冻土、泥炭与石质薄土最瘦，人口与城市随之分布。</p>'
            : '<p>这颗星球按 1.6.3 以前的规则推演，农业潜力里的土壤仍按气候带粗估；用“同样设定，换一颗星球”或新建世界即可用上土壤规则。</p>';
        return h;
    }
    function topicRow(d: any, kind: any, i: any) {
        const item = topicItems(d, kind)[i];
        const pos = kind === 'country' ? (Number.isFinite(item.lx) && Number.isFinite(item.ly)
            ? { x: item.lx, y: item.ly } : d.cities[item.capital])
            : kind === 'province' ? (d.cities[item.seat] || d.topicAnchors.province[i]) : d.topicAnchors[kind][i];
        const keywords = kind === 'country' ? [item.short, item.formLabel, G.AdminSys.NAME[G.AdminSys.mapClass(item)]].join(' ')
            : kind === 'culture' ? cultureOwnerMain(d, item) : kind === 'religion' ? item.libLabel : '';
        return { kind, i, n: item.name, keywords, t: topicKinds[kind], x: pos?.x, y: pos?.y, z: kind === 'province' ? 7 : 4 };
    }
    function topicSummary(kind: any, i: any, point?: any) {
        const d = appMain.data, item = topicItems(d, kind)[i], panel = mainDollar('topicSummary');
        if (!panel) return;
        let h: any = item ? `<h5>${topicKinds[kind]} · ${escMain(item.name)}</h5>` : `<p>此处未划入${topicKinds[kind]}范围。</p>`;
        if (point && point.country >= 0 && appMain.topic() === 'govern')
            h += `<p>本格实际治理 ${Math.round(point.gov * 100)}%</p>`;
        if (kind === 'country' && item) h += countryProfile(d, item);
        if (kind === 'province' && item)
            h += factsList([['所属国家', d.countries[item.country]?.name || '未指定'], ['治所', d.cities[item.seat]?.name || '未设治所']]);
        if (kind === 'culture' && item) h += factsList([['种族', cultureOwnerMain(d, item)], ['文化库', item.library]]);
        if (kind === 'language' && item && d.mapTables.cultures[item.culture])
            h += factsList([['所属文明', d.mapTables.cultures[item.culture].name]]);
        if (kind === 'religion' && item) {
            const facts = [['宗教库', item.libLabel], ['信仰类型', G.RELIGION_TYPES[item.type]], ['传播方式', G.RELIGION_SPREAD[item.spread]]];
            if (item.doctrines) for (const doctrine of G.HumanRules.DOCTRINES)
                facts.push([doctrine.label, G.HumanRules.doctrineOption(item.doctrines, doctrine.id)?.label]);
            h += factsList(facts.filter(([key, value]: any) => key && value));
        }
        if (kind === 'species' && item) {
            const names = d.mapTables.cultures.filter((c: any) => c.species === item.id).map((c: any) => c.name);
            if (names.length) h += factsList([['所属文明', names.join('、')]]);
        }
        if (point && kind !== 'country' && d.countries[point.country]) {
            const country = d.countries[point.country];
            h += '<h5>' + escMain(country.name) + '</h5>' + countryProfile(d, country);
        }
        if (item && topicRow(d, kind, i).x == null) h += '<p>此项尚无可定位的范围。</p>';
        panel.innerHTML = h;
        mainDollar('legend').hidden = false;
        mainDollar('legendBtn').classList.add('open');
        mainDollar('legend').scrollTop = 0;
    }
    function flyTopic(e: any) {
        const row = e.target.closest('[data-fly]');
        if (!row || e.detail > 1) return;
        const [kind, id] = row.dataset.fly.split(':');
        pick(topicRow(appMain.data, kind, +id));
    }
    function topicSwatch(kind: any, i: any, name: any, color: any) {
        const id = kind + ':' + i, rename = kind !== 'species' && !appMain.data.cfg.soloRolls?.[kind];
        return `<button class="dj-pick" data-fly="${id}" ${rename ? 'data-name-id="' + id + '"' : ''} title="定位${rename ? ' · 双击改名' : ''}"><span><i style="background:${color}"></i><em>${escMain(name)}</em></span></button>`;
    }
    function renderLegendMain() {
        if (!appMain.data)
            return;
        if (G.DeepMap?.layer) return G.DeepMap.legend(scaleLegend);
        const d = appMain.data, t = appMain.topic(), pal = d.pal, geo = G.Studio?.terrainPreview || d;
        mainDollar('legendTitle').textContent = (TOPIC_NAME[t] || '图') + '图例';
        const key = mainDollar('currentKey');
        key.hidden = !(t === 'scurrent' && appMain.sx.currents);
        if (!key.hidden && !key.firstChild) {
            const { warm, cold } = G.Render.CURRENT_INK;
            key.innerHTML = '<span style="--flow-ink:' + warm + '">暖流</span><span style="--flow-ink:' + cold + '">寒流</span>';
        }
        let h: any = '';
        if (t === 'terrain') {
            if (d.magic?.sites.length && appMain.aux.naturals) h += '<h5>魔法地貌</h5><p>海上旋纹是大漩涡，赭红火隙为永燃火原，青白冰脊为霜魂冰原。点选图上的地貌名称可查阅地方传闻。在综合地图中放大可看成片地物。</p>';
            const style = G.Render.STYLES[appMain.aux.style] || G.Render.STYLES.default;
            if (style.political) h += '<h5>政区底色</h5><p>陆地按国家着色，河流与海岸叠绘其上。</p>';
            else if (appMain.aux.elev) h += scaleLegend('海拔（米）', style.land || G.Render.RAMPS.land, [[0, '0'], [1500, '1500'], [3000, '3000'], [6000, '≥6000']]);
            if (appMain.aux.depth) h += scaleLegend('海深（米）', style.sea || G.Render.RAMPS.sea, [[-7000, '≥7000'], [-3500, '3500'], [0, '0']]);
            h += symLegend();
        }
        else if (t === 'compo') {
            const L = G.CompoMap ? G.CompoMap.legend() : '';
            h += `<p>地形水系与植被覆盖画在一张图上：分层淡彩与晕渲看高低，群系水彩看植被，符号按真实的起伏与植被落笔——山越高画得越大，雪线以上是雪山，林越密林冠挤得越紧。放大逐级加密。</p>`;
            h += typeof L === 'string' ? L : `<h5>地貌与植被</h5><div class="cm-legs">${L.t}</div><h5>聚落</h5><div class="cm-legs">${L.p}</div>`;
            h += '<h5>高程底色</h5><p>海拔 700 米以下以群系淡彩为主。向上逐渐叠加海拔色，积雪另由当地雪线决定。</p><div class="sw">' + G.Render.COMPO.hyp.slice(1).map(([m, color]: any) => `<span><i style="background:${color}"></i><em>${m} 米</em></span>`).join('') + '</div>';
            h += `<h5>交通</h5><div class="cm-legs">${typeof L === 'string' ? '' : L.r}</div><div class="sym"><span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#34546a" stroke-dasharray="4 3"/><path d="M12 4.5l3.5 2.5-3.5 2.5" fill="none" stroke="#2a4a62" stroke-width="1.2"/></svg>洋流 / 远洋航线</span><span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#226872" stroke-dasharray="5 2.5 2 2.5"/></svg>季风往返航线</span><span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#4b8fc6" stroke-width="1.6"/><path d="M1 7h26" stroke="#103e70" stroke-width="1.7" stroke-dasharray="5 3.2"/></svg>内河航道</span></div>`;
            h += `<h5>水系与界线</h5><div class="sym"><span><svg viewBox="0 0 28 14"><path d="M1 7c6-5 10 5 26 0" stroke="#4d7590" stroke-width="1.3" fill="none"/></svg>河流（放大逐级显示支流）</span><span><svg viewBox="0 0 28 14"><rect width="28" height="14" fill="#c3d5cf"/><path d="M1 3h26" stroke="#5a4a32" stroke-width="1.4"/><path d="M1 7h26" stroke="#5b7c80" stroke-width=".8" opacity=".75"/><path d="M1 10.5h26" stroke="#5b7c80" stroke-width=".8" opacity=".5"/></svg>海岸线与离岸水线</span><span><svg viewBox="0 0 28 14"><rect width="28" height="14" rx="3" fill="#aec7c4" stroke="#5a4a32" stroke-width=".8"/></svg>湖泊</span><span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#efe6cf" stroke-width="2.6"/><path d="M1 7h26" stroke="#5c3e28" stroke-width="1"/></svg>国界（叠人文图时）</span></div>`;
            if (appMain.aux.humA > 0)
                h += `<h5>人文叠图</h5><p>${escMain((HUM_LAYERS.find((x: any) => x[0] === appMain.aux.hum) || [])[1] || '')} · 不透明度 ${Math.round(appMain.aux.humA * 100)}%。颜色与「人文」里的同名专题图一致；叠图时符号褪成棕墨，只写够大的国名，放大后再显示部众与小国。</p>`;
        }
        else if (t === 'magic' && d.magic) {
            const m = d.magic, pick = m.schools[appMain.magic.mode];
            if (appMain.magic.mode !== 'dominant')
                h += scaleLegend((pick ? escMain(pick.name) : '魔力') + '强度', G.Render.RAMPS.magic, [0, 25, 50, 75, 100].map((n: any) => [n, String(n)]));
            h += '<h5>风系与流向</h5><div class="sw">' + m.schools.map((w: any) => '<span><i style="background:' + w.color + '"></i><em>' + escMain(w.name) + '</em></span>').join('') + '</div>';
            h += '<p>箭头指向魔风去向，金色虚线标出灵脉。圆环越大，节点越强。沿海域追踪风带，放大可看局地支流。</p>';
            h += '<h5>魔力节点 ' + m.nodes.length + ' · 灵脉 ' + m.ley.length + ' · 魔暴 ' + m.storms.length + '</h5>';
            if (d.cfg.magic.flow === 'tide') h += '<p>当前为' + SEASONS[appMain.season] + '。二至时南北半球交替涨落，二分时赤道潮差最大。</p>';
        }
        else if (t === 'koppen') {
          h += '<p>按四季温雨近似划分。冬干大陆性与冬干亚寒带按暖季长短和冬季严寒程度细分。指向陆地可查暖月数及夏冬雨量。表中列出各类占本世界陆地的面积比例。</p>';
          h += areaLegend(d.koppenTypes, geo.koppenShare, true);
        }
        else if (t === 'biome') {
          h += '<p>按热量、水分与海拔划分。颜色在相邻群系间渐变，各群系按其占陆地面积排序。</p>';
          h += areaLegend(d.biomeTypes, geo.biomeShare, false);
        }
        else if (t === 'soil') h += soilLegend(geo, d);
        else if (t === 'basin') {
          const colors = geo.basinPalette || pal.basin;
          const rows = geo.basins.map((outlet: any, i: any) => `<div class="geo-row"><i style="background:${palColor(colors, i + 1)}"></i><span>${escMain(basinLabel(geo, i + 1))}<small>${outletType[outlet.kind]}</small></span><b>${outlet.areaKm2.toLocaleString()}</b></div>`);
          h += '<h5>主要流域 · 汇水面积（km²）</h5>' + rows.slice(0, 8).join('');
          if (rows.length > 8) h += `<details class="geo-more"><summary>其余 ${rows.length - 8} 个流域</summary>${rows.slice(8).join('')}</details>`;
          h += `<div class="geo-row"><i style="background:${palColor(colors, 0)}"></i><span>其他小流域</span></div><p>同色区域汇向同一终点。指向陆地可查出口与本地产流；河道流量还包含来自上游的水。</p>`;
        }
        else if (t === 'agri' || t === 'habit' || t === 'veg') {
          const cover = t === 'veg', ramp = G.Render.RAMPS[t], unit = cover ? '%' : '分';
          h += scaleLegend(TOPIC_NAME[t] + '（' + unit + '）', ramp, ramp.stops.map(([v]: any) => [v, Math.round(v * 100)]));
          h += '<p>' + ({ agri: '作物受积温、水分、灌溉、坡度和土壤影响；点读可比较旱季缺水、湿季积涝和冷热压力。', habit: '综合农业潜力、淡水、海岸可达性及季节水热压力。', veg: '根据热量和水分估算地表植被覆盖比例。' } as any)[t] + '</p>';
        }
        else if (t === 'pop') {
            const mean = d.stats.populationDensityMean, stops = [[0, '#f6f1e8'], [1, '#f4dfb4'], [2, '#f2b46a'], [3, '#e07a46'], [4, '#b8403c'], [5, '#6e1d3c']];
            h += `<h5>人口密度（人/km²）</h5><div class="ramp" style="background:${grad(stops, 0, 5)}"></div><div class="ramp-l"><span>少</span><span>多</span></div><p>按本世界有人居住陆地的密度分布分级（地图区域经过平滑），无人区不参与分级。有人陆地平均密度 ${fmtDensity(mean)} 人/km²；总人口 ${fmtPopMain(d.stats.population)}</p>`;
        }
        else if (weatherTopics.has(t)) {
          const scales: any = {
            sprecip: ['降水（mm/季）', [[0, '0'], [500, '500'], [1000, '1000'], [1500, '≥1500']]],
            stemp: ['近地气温（°C）', [[-45, '≤−45'], [0, '0'], [20, '20'], [44, '≥44']]],
            smonsoon: ['季风分量（相对年均风，m/s）', [[-5, '≤−5'], [-2.5, '−2.5'], [0, '0'], [2.5, '+2.5'], [5, '≥+5']]],
            scurrent: ['洋流热量贡献（°C）', [[-5, '≤−5'], [-2, '−2'], [0, '0'], [2, '+2'], [5, '≥+5']]]
          };
          const [title, ticks] = scales[t];
          h += scaleLegend((t === 'scurrent' ? '全年' : SEASONS[appMain.season]) + ' · ' + title, G.Render.RAMPS[t], ticks);
          if (t === 'smonsoon') h += '<p>青绿表示相对全年平均风更偏向陆地，棕色表示更偏向海洋。浅灰蓝为海面，米白为陆地。底色显示区域季风，箭头显示当季实际风向。切换冬夏可检查风向是否反转。</p>';
          if (t === 'scurrent') h += '<p>底色表示全年洋流对海温和沿岸气温的影响。粗线描绘主要环流，细线沿邻近海水的真实流向展开。放大可查看区域支流。</p>';
          h += seasonSym();
        }
        else if (t === 'plates') {
            if (d.info.geologyStatus === 'not-generated')
                h += '<p>这张图纸未定义板块构造；当前仅展示地图范围。</p>';
            else if (d.info.geologyStatus === 'hypothetical')
                h += '<p>假想构造：依照导入地形生成，并非从图片反推出真实板块历史。</p>';
            h += `<h5>构造边界</h5><div class="sym"><span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#2f5b4f" stroke-width="2.4"/><path d="M9 7l3-5 3 5z" fill="#2f5b4f"/></svg>汇聚边界（造山 / 海沟 / 岛弧）</span><span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#d14b42" stroke-width="2"/></svg>离散边界（洋中脊 / 裂谷）</span><span><svg viewBox="0 0 28 14"><path d="M1 7h26" stroke="#e09a37" stroke-width="1.7" stroke-dasharray="5 3"/></svg>转换断层</span></div>`;
            h += `<h5>板块</h5><div class="sw">${d.plates.map((p: any, i: any) => `<span data-name-id="plate:${i}"><i style="background:${palColor(pal.plate, i)}"></i><em>${escMain(p.name)}</em></span>`).join('')}</div>`;
        }
        else if (t === 'poi' || t === 'heritage') {
            h += G.PoiUI ? G.PoiUI.renderLegendHtml(appMain, d) : '<p>兴趣点地图</p>';
        }
        else if (t === 'dejure') {
            if (appMain.djData !== d) {
                appMain.djData = d;
                appMain.djSel = -1;
            }
            const L = (d.dejure || []).map((o: any, i: any) => [o, i]), fam = L.some(([o]: any) => o.chain && o.chain.length), root = !!appMain.djRoot && fam;
            const nm = (o: any) => root ? appMain.dejureRootName(o) : appMain.dejureName(o);
            const inView = ([o]: any) => root ? (o.isRoot && (!o.chain || !o.chain.length)) : o.isTop !== false;
            const size = (o: any) => root ? (o.regionsAll || o.regions) : o.regions;
            const emp = L.filter((x: any) => x[0].rank === 'e' && inView(x)).sort((a: any, b: any) => size(b[0]) - size(a[0])), kin = L.filter((x: any) => x[0].rank === 'k' && inView(x)).sort((a: any, b: any) => size(b[0]) - size(a[0]));
            const row = ([o, i]: any) => `<span class="dj-pick${appMain.djSel === i ? ' on' : ''}" data-dj="${i}" title="${escMain(nm(o) + ' · ' + G.HistoryDate.label(o.created) + '由' + o.founder + '所立' + (o.vacant ? ' · 空缺' : o.holderName ? ' · 今属' + o.holderName : '') + ' · 点击看法理内的国家')}"><i style="background:${palColor(pal.dejure, i)}${o.vacant ? ';opacity:.75' : ''}"></i><em>${escMain(nm(o))}${o.formName && o.form !== 'unitary' ? `<small> ${escMain(o.formName)}</small>` : ''}${o.vacant ? '<small> 空缺</small>' : ''}</em></span>`;
            if (fam)
                h += `<div class="dj-seg"><button data-djv="0" class="${root ? '' : 'on'}">直属头衔</button><button data-djv="1" class="${root ? 'on' : ''}">按法统</button></div>`;
            h += root ? `<p>按法统看：在旧帝国法理之内兴起的帝国，仍画作旧帝国的一部分（淡虚线是法统内部各帝国的分界）。帝国的法理一旦确立便很难消亡——无人承继只是空缺，只有下辖王国尽数离去才断绝。</p>`
                : `<p>每片土地法理上直属的最高头衔：在帝国之内画帝国，否则画王国。法理只沿陆路与窄海峡连成一片；被一国连续统治够久（无法理 30 年、空缺头衔 60 年、他人头衔 120 年）就并入他相邻的王国。帝国无人承继只是空缺，法理照旧存在。帝位怎样运转看法理内的地形：平原大河是<b>大一统</b>，山地破碎是<b>共主邦联</b>，门户向草原敞开是<b>松散宗主</b>，牧地为主是<b>草原汗统</b>。${fam ? '切到“按法统”看各帝国的承继关系。' : ''}</p>`;
            const sel = appMain.djSel >= 0 ? (d.dejure || [])[appMain.djSel] : null;
            if (sel) {
                const o = sel, i = appMain.djSel, all = root && o.membersAll, M = all ? o.membersAll : o.members || [], n = all ? o.memberAllN : o.memberN, none = all ? o.unruledAll : o.unruled;
                const cname = (k: any) => { const c = d.countries[k]; if (!c)
                    return ['—', '']; const L2 = c.liege !== undefined && c.liege >= 0 ? d.countries[c.liege] : null; return [appMain.nameOf ? appMain.nameOf('country:' + k, c.name) : c.name, L2 ? '奉' + (L2.short || L2.name) + '为宗主' : '']; };
                const bar = (k: any, f: any) => { const [a, b] = cname(k); return `<span class="dj-mem" data-name-id="country:${k}" title="${escMain(a + (b ? ' · ' + b : '') + ' · 占法理之地 ' + Math.round(f * 100) + '%')}"><i style="background:${palColor(pal.country, k)}"></i><b>${escMain(a)}${b ? `<small>${escMain(b)}</small>` : ''}</b><s><u style="width:${Math.max(2, f * 100).toFixed(1)}%"></u></s><em>${f < 0.01 ? '<1' : Math.round(f * 100)}%</em></span>`; };
                h += `<div class="dj-card"><div class="dj-hd"><i style="background:${palColor(pal.dejure, i)}"></i><b>${escMain(nm(o))}</b><small>${o.rank === 'e' ? '帝国' : '王国'}</small>${o.x !== null && o.x !== undefined ? `<button data-djfly="${i}" title="在地图上找到它">定位</button>` : ''}<button data-djx="1" title="收起">✕</button></div>`
                    + `<p>${G.HistoryDate.label(o.created)}由${escMain(o.founder)}所立 · ${o.vacant ? '空缺（' + G.HistoryDate.label(o.vacantSince) + '起无人承继）' : (o.holderTitle || '持有者') + ' ' + escMain(o.holderName || '—')}</p>`
                    + (o.formName ? `<p class="dj-form"><b>${escMain(o.formName)}</b>${o.reformed ? '<small>由共主邦联改革而来</small>' : ''}<br>${escMain(o.formDesc)}${o.terrain ? `<span>法理之内：崎岖 ${Math.round(o.terrain.rug * 100)} · 牧地 ${Math.round(o.terrain.pasture * 100)}% · 草原门户 ${Math.round(o.terrain.exposure * 100)}%</span>` : ''}</p>` : '')
                    + (o.chain && o.chain.length ? `<p class="dj-chain">法理上仍属 ${o.chain.map((x: any) => `<b>${escMain(x)}</b>`).join(' · ')}</p>` : '')
                    + (o.heirs && o.heirs.length ? `<p class="dj-chain">其法理之内另立 ${o.heirs.map((x: any) => `<b>${escMain(x)}</b>`).join('、')}</p>` : '')
                    + `<h6>法理范围内现存的国家 <small>${n} 国${all ? ' · 含整个法统' : ''}${o.form === 'confed' && !o.vacant ? ' · 各自独立，共奉 ' + escMain(o.holderName || '') + ' 为共主' : o.form === 'suzerain' && !o.vacant ? ' · 名义上奉 ' + escMain(o.holderName || '') + ' 为宗主' : ''}</small></h6>`
                    + (M.length ? `<div class="dj-mems">${M.map(([k, f]: any) => bar(k, f)).join('')}${n > M.length ? `<span class="dj-more">另有 ${n - M.length} 国</span>` : ''}</div>` : '<p>法理之内已没有国家。</p>')
                    + (none > 0.005 ? `<p class="dj-none">另有 ${Math.round(none * 100)}% 是无国家的部族与荒野</p>` : '');
                if (o.rank === 'e' && o.kingdomsInfo && o.kingdomsInfo.length && (!root || !o.membersAll || true)) {
                    const KI = root ? o.kingdomsInfo : o.kingdomsInfo.filter((K: any) => !K.sub);
                    if (KI.length)
                        h += `<h6>法理王国 <small>${KI.length}</small></h6><div class="dj-kings">${KI.map((K: any) => `<p><b>${escMain(appMain.noPrefix && K.bare ? K.bare + K.suffix : K.name)}</b>${K.sub ? `<small>属${escMain(K.sub)}</small>` : ''}<span>${K.vacant ? '空缺' : '持有 ' + escMain(K.holderName || '—')}</span><em>${K.members.slice(0, 4).map(([k, f]: any) => escMain(cname(k)[0]) + ' ' + Math.round(f * 100) + '%').join('、') || '无国家'}</em></p>`).join('')}</div>`;
                }
                h += '</div>';
            }
            if (emp.length)
                h += `<h5>法理帝国 <small>${emp.length}${root ? ' 个法统' : ''}</small></h5><div class="sw">${emp.map(row).join('')}</div>`;
            h += `<h5>法理王国 <small>${kin.length}</small></h5><div class="sw">${kin.slice(0, 24).map(row).join('')}</div>`;
            if (kin.length > 24)
                h += `<p>另有 ${kin.length - 24} 个王国；在地图上点一处也能看它的法理。</p>`;
            h += `<div class="sw" style="margin-top:8px"><span><i style="background:#e4ddcf"></i><em>有国家而尚无法理</em></span><span><i style="background:#efe6d2"></i><em>部落与游牧空间</em></span></div><p>点名称或在地图上点一处，查看这个头衔法理之内现存的国家。颜色较浅的是空缺头衔：法统犹在，无人承继。</p>`;
        }
        else if (t === 'system' && G.AdminSys) {
            const A = G.AdminSys, cnt: any = {}, area: any = {}, list: any = {};
            let tot: any = 0;
            d.countries.forEach((k: any, i: any) => { const c = A.mapClass(k); cnt[c] = (cnt[c] || 0) + 1; area[c] = (area[c] || 0) + (k.area || 0); tot += k.area || 0; (list[c] = list[c] || []).push([k, i]); });
            const arcane=d.magic ? A.MAGIC_KEYS.filter((c: any)=>cnt[c]) : [];
            const n=arcane.reduce((v: any,c: any)=>v+cnt[c],0);
            h += '<p>同一制度使用同一颜色，附庸颜色较浅。点击国名定位，点地图查看一国详情。' + (d.info.hasHistory ? '历史的「制度」图层可回看历次变化。' : '') + '</p>';
            if (n) h += '<p><b>法师参政 · '+n+' 国</b>　按原有权力结构分别着色。君主个人会施法并不代表法师集团已参政。</p>';
            for (const c of [...arcane,...A.ORDER.filter((k: any)=>!A.MAGIC_KEYS.includes(k))]) {
                if (!cnt[c])
                    continue;
                const col = palColor(pal.system, (list[c].find(([k]: any) => !d.countries[k.liege]) || list[c][0])[1]);
                const top = list[c].sort((a: any,b: any) => b[0].pop - a[0].pop).slice(0, 4);
                h += `<h5><i class="sys-sw" style="background:${col}"></i>${A.NAME[c]} <small>${cnt[c]} 国 · ${Math.round(area[c] / Math.max(1, tot) * 100)}% 国土</small></h5><p class="sys-desc">${A.DESC[c]}</p><div class="sw">${top.map(([k, i]: any) => topicSwatch('country', i, k.name, palColor(pal.system, i))).join('')}${list[c].length > 4 ? `<span><em>等 ${list[c].length} 国</em></span>` : ''}</div>`;
            }
            if (!d.countries.length) h += '<p>当前地图还没有国家。</p>';
            h += `<div class="sw" style="margin-top:8px"><span><i style="background:#efe6d2"></i><em>无国家的部落与游牧空间</em></span><span><i style="background:#f3efe6;border:1px solid #ddd"></i><em>无人荒野 / 冰盖</em></span></div>`;
        }
        else {
            const pk = topicKind(t), list: any = topicItems(d, pk);
            const items = list.map((x: any, i: any) => [x, i]);
            if (pk === 'country')
                items.sort((a: any, b: any) => b[0].pop - a[0].pop);
            if (t === 'language')
                h += '<p>自动推演的语言分布来自初始人文阶段，手动设定以编辑结果为准。</p>';
            if (t === 'species') h += d.info.hasHistory ? '<p>按当地主要种族着色，区域人口可以混居。</p>' : '<p>按绘制的文明所属种族着色。</p>';
            h += `<h5>${TOPIC_NAME[t]}${t === 'govern' ? ' · 颜色越淡，实际控制越弱' : ''}</h5>`;
            if (!items.length) h += `<p>暂无${topicKinds[pk]}。</p>`;
            else h += `<p>点击名称定位，点地图查看当地详情。</p><div class="sw">${items.slice(0, 24).map(([x,i]: any) => topicSwatch(pk, i, x.name, palColor(pal[pk], i))).join('')}</div>`;
            if (items.length > 24)
                h += `<p>另有 ${items.length - 24} 项，可在搜索框中查找。</p>`;
            if (pk === 'country') h += `<div class="sw" style="margin-top:8px"><span><i style="background:#efe6d2"></i><em>部落与游牧空间</em></span><span><i style="background:#f3efe6;border:1px solid #ddd"></i><em>无人荒野 / 冰盖</em></span></div>`;
            else h += `<div class="sw" style="margin-top:8px"><span><i style="background:#f3efe6;border:1px solid #ddd"></i><em>未划入${topicKinds[pk]}</em></span></div>`;
            if (pk === 'country') {
                const vas = d.countries.map((k: any, i: any) => [k, i]).filter(([k]: any) => k.liege !== undefined && d.countries[k.liege]);
                if (vas.length)
                    h += `<h5>附庸国 <small>${vas.length} 国 · 内填国色，边框为宗主色</small></h5><div class="sw">${vas.slice(0, 12).map(([k, i]: any) => { const L = d.countries[k.liege], c = palColor(pal.country, i), lc = palColor(pal.country, k.liege); return `<span class="dj-pick" data-fly="country:${i}" data-name-id="country:${i}" title="${escMain(k.name)} 奉 ${escMain(L.name)} 为宗主"><i style="background:${c};box-shadow:inset 0 0 0 1.5px ${lc}"></i><em>${escMain(k.short || k.name)} → ${escMain(L.short || L.name)}</em></span>`; }).join('')}</div>`;
            }
        }
        if (topicKinds[topicKind(t)]) h = '<div id="topicSummary"></div>' + h;
        mainDollar('legend').innerHTML = h;
    }
    function seasonSym() {
      const { wind, pressure, currents, srivers } = appMain.sx;
      const arrow = (color: any, text: any) => `<span><svg viewBox="0 0 28 14"><path d="M3 7h20M23 7l-5-3M23 7l-5 3" fill="none" stroke="${color}" stroke-width="1.7"/></svg>${text}</span>`;
      let symbols: any = wind ? arrow('#37465a', '箭头指向风吹去的方向，长度表示风速') : '';
      if (currents) {
        const ink = G.Render.CURRENT_INK;
        const stream = (color: any, name: any) => `<span><svg viewBox="0 0 28 14" aria-hidden="true"><g fill="none" stroke="${color}" stroke-linecap="round"><path d="M1 9C10 10 13 3 20 4" stroke-width="1.8"/><path d="M2 6C10 7 12 1 18 2M4 12C11 12 15 6 19 7" stroke-width=".75"/></g><path d="m26 4-7-3 1 3-1 3z" fill="${color}"/></svg>${name}</span>`;
        symbols += stream(ink.warm, '暖流') + stream(ink.cold, '寒流') + stream(ink.neutral, '近中性洋流');
      }
      if (pressure) symbols += '<span><b>H / L</b>参考气压的高压 / 低压中心，等压距 4 hPa</span>';
      if (srivers) symbols += '<span>蓝色虚线 · 当季流量低于该河段年平均的四分之一</span>';
      const note = currents ? '<p>箭头指向下游。流经海水的温度偏差超过 +' + G.Render.CURRENT_INK.threshold + ' °C 标为暖流，低于 −' + G.Render.CURRENT_INK.threshold + ' °C 标为寒流。在辅助图层中开启「道路与航线」，可对照观察航线如何顺应洋流与季风展开。</p>' : '';
      return (symbols ? '<h5>当前叠图</h5><div class="sym">' + symbols + '</div>' + note : '') + '<p>指向地图可查看当地读数。</p>';
    }
    mainDollar('legend').addEventListener('change', (e: any) => {
        const pfEl = e.target.closest('[data-pf]');
        if (pfEl) { appMain.poiFilter = appMain.poiFilter || { wonders: 1, works: 1, naturals: 1, heritage: 1, status: 'all' }; appMain.poiFilter[pfEl.dataset.pf] = pfEl.checked ? 1 : 0; map.draw(); return; }
        const wbEl = e.target.closest('[data-wb]');
        if (wbEl) { appMain.wonderBase = appMain.wonderBase || {}; appMain.wonderBase[wbEl.dataset.wb] = wbEl.checked ? 1 : 0; map.draw(); return; }
        const wkEl = e.target.closest('[data-wkc]');
        if (wkEl) { appMain.workCat = appMain.workCat || { water: 1, transport: 1, defense: 1, reclaim: 1 }; appMain.workCat[wkEl.dataset.wkc] = wkEl.checked ? 1 : 0; map.draw(); return; }
        const ncEl = e.target.closest('[data-nc]');
        if (ncEl) { appMain.natCat = appMain.natCat || { peak: 1, water: 1, canyon: 1, coast: 1, wild: 1 }; appMain.natCat[ncEl.dataset.nc] = ncEl.checked ? 1 : 0; map.draw(); return; }
        const c = e.target.closest('[data-her]');
        if (!c) return;
        appMain.herCat = appMain.herCat || { religious: 1, war: 1, culture: 1 };
        appMain.herCat[c.dataset.her] = c.checked ? 1 : 0;
        map.draw();
    });
    mainDollar('legend').addEventListener('click', flyTopic);
    mainDollar('legend').addEventListener('click', (e: any) => {
        if (!appMain.data)
            return;
        const stBtn = e.target.closest('[data-poi-st]');
        if (stBtn) {
            appMain.poiFilter = appMain.poiFilter || { wonders: 1, works: 1, naturals: 1, heritage: 1, status: 'all' };
            appMain.poiFilter.status = stBtn.dataset.poiSt;
            appMain.poiFilter.showLost = stBtn.dataset.poiSt === 'ruin';
            renderLegendMain();
            map.draw();
            return;
        }
        if (e.target.closest('[data-poi-lists]')) {
            G.PoiUI && G.PoiUI.openWonderLists(appMain);
            return;
        }
        const v = e.target.closest('[data-djv]');
        if (v) {
            appMain.djRoot = v.dataset.djv === '1';
            map.refreshRaster();
            map.draw();
            renderLegendMain();
            return;
        }
        if (e.target.closest('[data-djx]')) {
            appMain.djSel = -1;
            renderLegendMain();
            return;
        }
        const f = e.target.closest('[data-djfly]');
        if (f) {
            const o = appMain.data.dejure[+f.dataset.djfly];
            if (o && o.x !== null)
                map.flyTo(o.x, o.y, Math.max(1.6, map.zoomRel ? map.zoomRel() : 2));
            return;
        }
        const p = e.target.closest('[data-dj]');
        if (p) {
            const i = +p.dataset.dj;
            appMain.djSel = appMain.djSel === i ? -1 : i;
            renderLegendMain();
            mainDollar('legend').scrollTop = 0;
        }
    });
    appMain.selectDejure = (i: any) => { if (!(i >= 0))
        return; appMain.djSel = i; mainDollar('legend').hidden = false; mainDollar('legendBtn').classList.add('open'); renderLegendMain(); mainDollar('legend').scrollTop = 0; };
    mainDollar('legendBtn').onclick = () => { mainDollar('legend').hidden = !mainDollar('legend').hidden; mainDollar('legendBtn').classList.toggle('open', !mainDollar('legend').hidden); };
    // ---------- 信息 ----------
    function renderInfo() {
        const d = appMain.data;
        if (!d)
            return;
        const c = d.cfg, s = d.stats, st = appMain.state;
        const q = (id: string) => { const qq = G.Config.Q.find((x: { id: string }) => x.id === id); const o = G.Config.optOf(qq, st.a[id]) || qq.o[0]; return o[1] + (o[2] ? ' · ' + o[2] : ''); };
        const polarName: Record<string, string> = { land: '有大陆', ocean: '以海洋为主', separate: '单独大陆', imported: '按导入图纸' };
        const kv = (a: Array<unknown[]>) => `<dl class="kv">${a.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`;
        const pal = d.pal;
        const missing=(d.info.ancientSelection||[]).filter((k: any)=>!d.naturals.some((n: any)=>n.proto==='magic-'+G.DataNaturals.ancientKeys[k]));
        const ranked = d.countries.map((k: any,i: any) => [k,i]).sort((a: any,b: any) => b[0].pop - a[0].pop);
        const group = (kind: string, i: number, k: { name: string }, sub = '') => `<button data-fly="${kind}:${i}" ${kind !== 'species' && !d.cfg.soloRolls?.[kind] ? 'data-name-id="' + kind + ':' + i + '"' : ''}><i style="background:${palColor(pal[kind], i)}"></i><em>${escMain(k.name)}</em><small>${escMain(sub)}</small></button>`;
        const tplInfoBlock = (() => {
            const tplInfo = G.Config.templateOf(st);
            if (tplInfo) {
                const kindText = tplInfo.kind === 'surveyed' ? '实测板块、地形、河流与湖泊' : tplInfo.kind === 'heightmap' ? '固定图纸底图（地理参数锁定）' : `固定程序地形（地形种子 ${tplInfo.terrainSeed}）`;
                return kv([['地图模板', escMain(tplInfo.name) + ' · ' + kindText], ['其余图层', '按当前引擎推演']]);
            }
            return appMain.usesEarth() ? kv([['底图', '实测板块、地形、河流与湖泊'], ['其余图层', '按当前引擎推演']]) : '';
        })();
        mainDollar('infoBody').innerHTML = `
      <h3>${escMain(appMain.names.world || s.worldName + '星')}</h3>
      ${kv([['种子', c.seed], ['网格', `${d.W} × ${d.H}`], ['推演用时', (d.info.ms / 1000).toFixed(1) + ' 秒']])}
      <h3>天文</h3>
      ${kv([['恒星', q('star')], ['半径', c.radius + ' km'], ['一天', c.day + ' 小时'], ['自转', c.retro ? '逆行' : '顺行'], ['公转', `${c.yearDays} 日 · 轴倾角 ${c.tilt}°`], ['卫星与星环', q('moons')], ['环流带', `哈德来 ${d.info.hE}° · 费雷尔 ${d.info.fE}°`]])}
      <h3>地质</h3>
      ${c.magic?.terrain && (c.magic.ancient!=='none' || d.naturals.some((n: any)=>n.metrics?.ancient)) ? kv([['远古地貌',d.naturals.filter((n: any)=>n.metrics.ancient).map((n: any)=>escMain(n.name)+' · '+n.metrics.spanKm+' km').join('、') || ((d.info.terrain && !st.creation) || appMain.usesEarth() ? '保留底图原始岸线' : c.magic.ancient==='rare' ? '本次没有形成远古地貌' : '未找到符合地形要求的地点')]]) : ''}
      ${missing.length ? kv([['未形成', (c.magic.ancient==='mixed' ? '目标 '+d.info.ancientTarget+' 种，剩余候选 ' : '')+missing.map((k: any)=>G.DataNaturals.ancientNames[k]).join('、')+'（没有足够的适宜海岸或连续陆地）']]) : ''}
      ${d.info.terrainEdited ? kv([['当前地形', '按编辑后的高程更新气候与水系']]) : ''}
      ${tplInfoBlock}
      ${d.info.terrain && st.terrainInput ? kv([['原始图纸', escMain((st.terrainInput.source?.asset || st.terrainInput.asset).name)], ['算法介入', d.info.terrain.intervention + ' / 100'], ['高程依据', st.terrainInput.processing ? '根据上传图片自动估算' : '原始灰度高度图']]) : ''}
      ${kv([['板块', appMain.usesEarth() ? d.info.plates + ' 块 · 实测' : d.info.geologyStatus === 'not-generated' ? '图纸未提供构造信息' : d.info.geologyStatus === 'hypothetical' ? `${d.info.plates} 块 · 假想构造` : `${d.info.plates} 块 · ${q('plates').split(' · ')[1]}`], ['初始陆地占比', appMain.usesEarth() ? '依实测地形' : c.terrainInput ? '依导入图纸及介入设置' : Math.round(c.land * 100) + '%'], ['湖面占陆域（含湖）', (d.info.lakeLandShare * 100).toFixed(2) + '%'], ['北极', polarName[d.info.polar.N]], ['南极', polarName[d.info.polar.S]], ['新大陆', d.info.newWorld ? (G.Config.usesAmericas(st) ? '北美洲、南美洲及其附属岛屿' : '有') : '无'], ['最高峰', Math.round(d.info.maxE) + ' m'], ['最深海沟', Math.round(-d.info.minE) + ' m']])}
      <h3>文明</h3>
      ${kv([['时代', !d.info.hasHistory ? '当前编辑地图 · 尚未推演历史' : s.endYear ? `文明纪元第 ${s.endYear} 年 · ${G.Config.ageLabel(s.endYear)}` : q('era')], ...(d.travel?.maritime ? [['航海能力', `${d.travel.maritime.shipName} · ${d.travel.maritime.label}（单程约 ${d.travel.maritime.maxKm.toLocaleString()} km）`]] : []), ['人口规模', q('era')], ['总人口', fmtPopMain(s.population)], ['环境承载区间', fmtPopMain(s.supportRange[0]) + ' – ' + fmtPopMain(s.supportRange[1])], ['道路 / 海运航线 / 桥梁', `${s.roads} / ${s.seaRoutes} / ${s.bridges}`], ['边疆部族', s.tribes], ['国家', s.countries], ...(s.looseCountries !== undefined ? [['其中游牧、部落等松散政体', s.looseCountries]] : []), ['省份', s.provinces], ['聚落', s.settlements], ['种族 / 文明 / 语言 / 宗教', `${d.species.length} / ${s.cultures} / ${s.languages} / ${s.religions}`], ['无国家管辖陆地（含无人区）', Math.round(s.tribalShare * 100) + '%'], ['有人陆地中的无国家管辖区', (s.independentInhabitedShare * 100).toFixed(1) + '%']])}
      <h3>国家档案</h3>
      ${ranked.length ? `<select id="countryArchive" aria-label="选择国家">${ranked.map(([k,i]: any) => `<option value="${i}">${escMain(k.name)} · ${fmtPopMain(k.pop)}</option>`).join('')}</select><div id="countryRecord"></div>` : '<p>暂无国家</p>'}
      <h3>种族与文明</h3>
      ${d.species.map((s: any,j: any) => {
          const civs = d.mapTables.cultures.map((c: any,i: any) => [c,i]).filter(([c]: any) => c.species === s.id);
          return `<div class="list">${group('species', j, s, civs.length + ' 个文明')}${civs.map(([k,i]: any) => group('culture', i, k, k.library)).join('')}</div>`;
      }).join('')}
      <h3>语言</h3>
      <div class="list">${d.mapTables.languages.map((k: any,i: any) => group('language', i, k, d.mapTables.cultures[k.culture]?.name)).join('')}</div>
      <h3>宗教</h3>
      <div class="list">${d.mapTables.religions.map((k: any,i: any) => group('religion', i, k, k.libLabel)).join('')}</div>`;
        const select = mainDollar('countryArchive');
        if (select) {
            const update = () => {
                const i = +select.value, k = d.countries[i];
                mainDollar('countryRecord').innerHTML = `<div class="list">${group('country', i, k, '地图定位')}</div>` + countryProfile(d, k);
            };
            select.onchange = update;
            update();
        }
    }
    mainDollar('infoBody').addEventListener('click', flyTopic);
    // ---------- 地图风格预设 ----------
    const STYLE_LIST = [['default', '地形（默认）', '分层设色与晕渲，外海测绘十字', ['#bcd98f', '#e6b878', '#a6d2ea']], ['antique', '古典羊皮纸', '褐色纸本，宋体注记', ['#e2cf9f', '#a87e58', '#bcc8b7']],
        ['modern', '现代简洁', '浅色地形、橙色道路与蓝色水系', ['#f7f8f7', '#f59c32', '#abcaf7']], ['nautical', '航海图', '海洋分深度带，陆地素色', ['#f2e2ae', '#a6cfe2', '#dceaf2']],
        ['blueprint', '蓝图', '工程蓝底白线', ['#1a4478', '#3a76b4', '#e8f2ff']], ['ink', '水墨', '宣纸水墨，浓淡晕渲', ['#ece7dc', '#8f877b', '#3b3732']], ['night', '夜间', '深色底图，护眼', ['#0f1c2e', '#344030', '#5e7d99']],
        ['political', '政区图', '粉彩国家色块，细线国界', ['#f7c8d8', '#f8efa2', '#a9d4ee']]];
    function renderStyles() {
        mainDollar('styleGrid').innerHTML = STYLE_LIST.map(([k, n, d, c]: any) => `<button class="style-card${appMain.aux.style === k ? ' on' : ''}" data-style="${k}"><i style="background:linear-gradient(135deg,${c[0]} 0 40%,${c[1]} 40% 70%,${c[2]} 70%)"></i><b>${n}</b><small>${d}</small></button>`).join('');
    }
    mainDollar('styleGrid').addEventListener('click', (e: any) => {
        const b = e.target.closest('[data-style]');
        if (!b)
            return;
        appMain.aux.style = b.dataset.style;
        try {
            localStorage.setItem('planet-map-style', appMain.aux.style);
        }
        catch (er: any) { /* */ }
        document.body.dataset['mapStyle'] = appMain.aux.style;
        renderStyles();
        renderLegendMain();
        map.refreshRaster();
        map.draw();
    });
    document.body.dataset['mapStyle'] = appMain.aux.style;
    // ---------- 搜索 ----------
    let index: any = [];
    function buildIndex() {
        const d = appMain.data;
        index = [];
        for (const kind of Object.keys(topicKinds))
            topicItems(d, kind).forEach((_o: any,i: any) => index.push(topicRow(d, kind, i)));
        const TIER: any = { metropolis: '大都会', city: '城市', town: '城镇', site: '聚落' };
        d.cities.forEach((c: any, ci: any) => index.push({ ci, n: c.name, keywords:c.treeCity?'树下城 树中城 树洞城':'' , t: c.pop === 0 ? '无人聚落' : c.treeCity ? '树中城' : c.refuge ? (({monastery:'冰原隐修城',geothermal:'冰原地热谷城',dome:'冰原冰穹城'} as any))[c.refuge.kind] : c.ancientPort ? (c.ancientPort==='root'?'母树根港':'环海海峡港') : (c.capital !== undefined ? '首都 · ' : c.seat !== undefined ? '省会 · ' : '') + (c.tier === 'site' ? '聚落' : TIER[c.populationTier || c.tier] || '城镇'), x: c.x, y: c.y, z: 10, pop: c.pop }));
        (d.forts || []).forEach((f: any) => { const info = G.FortLifecycle.search(f, Infinity, d.cities, false); if (info)
            index.push({ fort: f.id, n: appMain.nameOf('fort:' + f.id, f.name), keywords:'边关 关塞 '+info.t, ...info }); });
        const tn: any = { ridge: '山岭', hills: '丘陵', range: '山脉', plateau: '高原', plain: '平原', basin: '盆地', peninsula: '半岛', bay: '海湾', snow: '雪山', peak: '山峰', ocean: '大洋', sea: '海域', continent: '大陆', island: '岛屿', lake: '湖泊' };
        d.labels.forEach((l: any) => index.push({ n: l.name, t: tn[l.type] || '地貌', x: l.x, y: l.y, z: l.type === 'ocean' || l.type === 'continent' ? 1.6 : l.type === 'peak' || l.type === 'snow' ? 12 : 4, pop: l.h }));
        d.plates.forEach((p: any) => index.push({ n: p.name, t: '板块', x: p.x, y: p.y, z: 1.4, plate: true }));
        (d.tribes || []).forEach((t: any) => index.push({ n: t.name, t: '部族', x: t.x, y: t.y, z: 4 }));
        (d.jimis || []).forEach((t: any) => index.push({ n: t.name, t: '羁縻', x: t.x, y: t.y, z: 5 }));
        (d.riverNames || []).forEach((r: any) => { if (!r.offRiver)
            index.push({ n: r.name, t: '河流', x: r.x, y: r.y, z: r.tier >= 2 ? 9 : r.tier === 1 ? 6 : 5 }); });
        (d.wonders || []).forEach((w: any) => {
            const b = G.DataWonders && G.DataWonders.BASES[w.base];
            index.push({ n: appMain.nameOf('wonder:' + w.id, w.name), t: '奇观 · ' + (b ? b.name : w.base), x: w.x, y: w.y, z: 8, wonder: w.id, pop: (w.prestige || 70) * 1e5 });
        });
        (d.works || []).forEach((wk: any) => {
            const c = G.DataWorks && G.DataWorks.CATS[wk.cat];
            index.push({ n: appMain.nameOf('work:' + wk.id, wk.name), t: '重大工程 · ' + (c ? c.name : wk.cat), x: wk.x, y: wk.y, z: 6, work: wk.id, pop: (wk.prestige || 70) * 8e4 });
        });
        (d.naturals || []).forEach((nat: any) => {
            const c = G.DataNaturals && G.DataNaturals.CATS[nat.cat];
            index.push({ n: appMain.nameOf('natural:' + nat.id, nat.name), t: '自然胜景 · ' + (c ? c.name : nat.cat), keywords:nat.proto==='magic-spine'?'巨兽遗脊 巨大生物残骸 巨兽遗骸 巨兽残骸 骸骨 化石':nat.proto==='magic-worldtree'?'望海母树 巨树 世界树':G.DataNaturals.BY_ID[nat.proto]?.name, x: nat.x, y: nat.y, z: 7, natural: nat.id, pop: (nat.prestige || 75) * 9e4 });
        });
        (appMain.customLabels || []).forEach((cl: any) => {
            if (!cl?.text || !cl.pts?.length)
                return;
            const c = G.Inscribe ? G.Inscribe.centerOf(cl, d.W) : cl.pts[0];
            if (c) {
                const flyZ = G.Inscribe?.LEVELS?.[cl.minLv ?? 0]?.fly || 2.5;
                index.push({ n: cl.text, t: '嵌字', x: c[0], y: c[1], z: flyZ, customLabel: cl.id });
            }
        });
    }
    let resSel: any = 0, resList: any = [];
    mainDollar('q').addEventListener('input', () => {
        const v = mainDollar('q').value.trim();
        if (!v || !appMain.data) {
            mainDollar('results').hidden = true;
            return;
        }
        const history = G.Timeline && G.Timeline.on ? G.Timeline.data : null, selectedYear = history ? G.Timeline.year : Infinity;
        resList = index.map((r: any) => {
            if (!history || !r.fort)
                return r;
            const f = (history.forts || []).find((x: any) => x.id === r.fort), info = f && G.FortLifecycle.search(f, selectedYear, history.cities, true);
            return info ? { ...r, ...info } : null;
        }).filter((r: any) => r && (r.n.includes(v) || r.keywords?.includes(v) || (r.ci!=null && (appMain.data.cities[r.ci].treeCity||appMain.data.cities[r.ci].refuge||appMain.data.cities[r.ci].ancientPort) && r.t.includes(v)))).sort((a: any, b: any) => (Number(!a.n.includes(v)) - Number(!b.n.includes(v))) || (a.n.indexOf(v) - b.n.indexOf(v)) || ((b.pop || 1e9) - (a.pop || 1e9))).slice(0, 9);
        resSel = 0;
        mainDollar('results').innerHTML = resList.length ? resList.map((r: any, i: any) => `<button data-i="${i}" class="${i ? '' : 'on'}"><span>${escMain(r.n)}</span><small>${escMain(r.t)}</small></button>`).join('') : '<button disabled><span>没有找到</span></button>';
        mainDollar('results').hidden = false;
    });
    mainDollar('q').addEventListener('keydown', (e: any) => {
        if (mainDollar('results').hidden)
            return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            resSel = (resSel + (e.key === 'ArrowDown' ? 1 : -1) + resList.length) % resList.length;
            [...mainDollar('results').children].forEach((b: any, i: any) => b.classList.toggle('on', i === resSel));
            e.preventDefault();
        }
        if (e.key === 'Enter' && resList[resSel])
            pick(resList[resSel]);
        if (e.key === 'Escape')
            mainDollar('results').hidden = true;
    });
    mainDollar('results').addEventListener('click', (e: any) => { const b = e.target.closest('[data-i]'); if (b)
        pick(resList[+b.dataset.i]); });
    function pick(r: any) {
        mainDollar('results').hidden = true;
        mainDollar('q').value = r.n;
        if (r.kind) {
            if (!G.Timeline?.on && !G.Studio?.isOpen) {
                if (appMain.tab !== 'human' || topicKind(appMain.topic()) !== r.kind) appMain.setTopic('human', r.kind);
                topicSummary(r.kind, r.i);
            }
            if (r.x == null) return;
        }
        if (r.plate && appMain.tab !== 'plates') {
            appMain.tab = 'plates';
            renderPanelMain();
            onTopicChange();
        }
        if ((r.ci !== undefined || r.fort) && !appMain.aux.cities) {
            appMain.aux.cities = true;
            renderPanelMain();
        } // 搜到的城市要看得见：当前专题关着城市时为它打开
        if (r.wonder && appMain.data) {
            const w = (appMain.data.wonders || []).find((x: any) => x.id === r.wonder);
            if (w && !appMain.aux.wonders) { appMain.aux.wonders = true; renderPanelMain(); }
        }
        if (r.work && appMain.data) {
            const wk = (appMain.data.works || []).find((x: any) => x.id === r.work);
            if (wk && !appMain.aux.works) { appMain.aux.works = true; renderPanelMain(); }
        }
        if (r.natural && appMain.data) {
            const nat = (appMain.data.naturals || []).find((x: any) => x.id === r.natural);
            if (nat && !appMain.aux.naturals) { appMain.aux.naturals = true; renderPanelMain(); }
        }
        if (r.t === '河流' && !appMain.aux.rivers) {
            appMain.aux.rivers = true;
            renderPanelMain();
        }
        if ((r.customLabel || /山|高原|平原|盆地|半岛|海|湾|湖|岛|大陆|大洋|丘陵|岭|地貌/.test(r.t)) && !appMain.aux.names) {
            appMain.aux.names = true;
            renderPanelMain();
        }
        showGlobe(false);
        map.flyTo(r.x, r.y, r.z);
        appMain.highlight = { x: r.x, y: r.y, t: performance.now(), n: r.n };
        if (r.wonder && appMain.data) {
            const w = (appMain.data.wonders || []).find((x: any) => x.id === r.wonder);
            if (w) {
                if (G.PoiUI && G.PoiUI.openWonder) G.PoiUI.openWonder(appMain, w);
                else if (G.City && G.City.openWonder) G.City.openWonder(w);
            }
        }
        else if (r.work && appMain.data) {
            const wk = (appMain.data.works || []).find((x: any) => x.id === r.work);
            if (wk && G.PoiUI && G.PoiUI.openWork) G.PoiUI.openWork(appMain, wk);
        }
        else if (r.natural && appMain.data) {
            const nat = (appMain.data.naturals || []).find((x: any) => x.id === r.natural);
            if (nat && G.PoiUI && G.PoiUI.openNatural) G.PoiUI.openNatural(appMain, nat);
        }
        else if (r.fort && G.City) {
            const f = (appMain.data.forts || []).find((x: any) => x.id === r.fort);
            if (f)
                G.City.openFort(f, G.Timeline && G.Timeline.on ? G.Timeline.year : Infinity);
        }
        else if (r.ci !== undefined && G.City)
            G.City.open(r.ci);
        const tick = () => { map.draw(); if (performance.now() - appMain.highlight.t < 2600)
            requestAnimationFrame(tick); };
        tick();
    }
    document.addEventListener('pointerdown', (e: any) => { if (!e.target.closest('.search'))
        mainDollar('results').hidden = true; if (!e.target.closest('#menu') && !e.target.closest('[data-tool=menu]'))
        mainDollar('menu').hidden = true; });
    // ---------- 工具 ----------
    const tools: any = { route: [null, null], routeRes: null, pick: -1, measure: [], markers: [] }; // route：起点、途经点…、终点
    function setTool(t: any, btnKey?: any) {
        if (t && t!=='hover' && t!=='history') G.DeepMap.surface();
        if (btnKey === 'hover') {
            appMain.hover = !appMain.hover;
            document.querySelector('[data-tool=hover]')!.classList.toggle('on', appMain.hover);
            if (!appMain.hover)
                if (!mainDollar('tip').hidden)
                    mainDollar('tip').hidden = true;
            return;
        }
        // 路线沿“现在”的道路网规划：在历史地图里发起导航时先回到现在
        if (t === 'route' && appMain.tool !== 'route' && G.Timeline && G.Timeline.on) {
            tools.parked = null;
            G.Timeline.close();
            toastMain('路线按现在的道路网规划，已回到现在的地图');
        }
        if (t !== null)
            tools.parked = null;
        appMain.tool = appMain.tool === t ? null : t;
        if (appMain.tool !== 'inscribe')
            appMain.activeCustomLabelId = null;
        document.querySelectorAll('.rail-btn').forEach((b: any) => { if (b.dataset.tool !== 'hover')
            b.classList.toggle('on', b.dataset.tool === appMain.tool || (b.dataset.tool === 'globe' && !mainDollar('globeWrap').hidden) || (b.dataset.tool === 'info' && !mainDollar('infoPanel').hidden)); });
        mainDollar('map').classList.toggle('crosshair', !!appMain.tool && appMain.tool !== 'info');
        updateToolCard();
        map.draw();
    }
    function clearTools() { tools.route = [null, null]; invalidateRoute(); tools.pick = -1; tools.measure = []; appMain.tool = null; appMain.activeCustomLabelId = null; mainDollar('toolCard').hidden = true; document.querySelectorAll('.rail-btn').forEach((b: any) => { if (b.dataset.tool !== 'hover')
        b.classList.remove('on'); }); }
    mainDollar('rail').addEventListener('click', (e: any) => {
        const b = e.target.closest('.rail-btn');
        if (!b)
            return;
        if (!appMain.data && b.dataset.tool !== 'menu') {
            toastMain('先创建或打开一个世界');
            return;
        }
        const t = b.dataset.tool;
        if (t !== 'menu' && !mainDollar('home').hidden)
            G.Home.hide(); // 首页上点工具：回到地图再用
        if (t === 'menu') {
            mainDollar('menu').hidden = !mainDollar('menu').hidden;
            return;
        }
        if (t === 'style') {
            const p = mainDollar('stylePanel');
            p.hidden = !p.hidden;
            renderStyles();
            document.querySelector('[data-tool=style]')!.classList.toggle('on', !p.hidden);
            return;
        }
        if (t === 'hover') {
            openTipPanel(mainDollar('tipPanel').hidden);
            return;
        }
        if (t === 'globe') {
            showGlobe(mainDollar('globeWrap').hidden);
            return;
        }
        if (t === 'history' && appMain.data?.info.hasHistory === false) {
            toastMain('这个世界按当前编辑生成，尚未推演历史。');
            return;
        }
        if (t === 'history') {
            if (!G.Timeline)
                return;
            const entering = !G.Timeline.on;
            G.Timeline.toggle();
            if (entering) {
                if (G.DeepMap.kind) {
                    toastMain('拖动时间轴查看本层纪年，点选事件回到当年的城址');
                    return;
                }
                const h = appMain.topics.human, l = HIST_OF[h] || 'state', n = TOPIC_NAME[h] || '';
                toastMain(TOPIC_OF[l] === h ? `「${n}」进入历史视角：拖动时间轴看它的演变` : `「${n}」没有单独的历史记录，以${HIST_NAME[l]}的历史展开`);
            }
            return;
        }
        if (t === 'marker' && G.Evidence) {
            if (G.Studio?.isOpen) {
                toastMain('先退出编辑，再在地图上摆标签');
                return;
            }
            G.Evidence.toggle();
            return;
        } // 标记升级为标签系统（侦探墙）
        if (t === 'edit') {
            if (G.Studio) {
                if (G.Studio.isOpen)
                    G.Studio.exit();
                else if (appMain.state)
                    G.Studio.editWorld(appMain.state, appMain.names.world || mainDollar('worldName').textContent);
            }
            return;
        }
        if (t === 'info') {
            mainDollar('infoPanel').hidden = !mainDollar('infoPanel').hidden;
            b.classList.toggle('on', !mainDollar('infoPanel').hidden);
            return;
        }
        if (!mainDollar('globeWrap').hidden)
            showGlobe(false);
        setTool(t);
    });
    mainDollar('searchRoute').onclick = () => { if (appMain.data) {
        showGlobe(false);
        if (appMain.tool !== 'route')
            setTool('route');
    } };
    // 打开历史地图：规划好的路线属于“现在”，先收起（路线保留），关闭历史后原样恢复
    const hasRoute = () => tools.route.some(Boolean) || !!tools.routeRes;
    // 历史并入人文图：点「历史」时，当前（或上次选的）人文专题图进入它自己的历史视角；在历史里换图层，人文专题跟着换，回到现在仍是同一张图
    const HIST_OF: any = { country: 'state', govern: 'state', pop: 'pop', poi: 'state', heritage: 'state', province: 'prov', dejure: 'dejure', system: 'sys', culture: 'culture', language: 'culture', species: 'culture', religion: 'religion' };
    appMain.addPoiMarker = (gx: any, gy: any, label: any) => {
        if (!appMain.data) return;
        const wx = ((gx % appMain.data.W) + appMain.data.W) % appMain.data.W;
        if (G.Evidence && typeof G.Evidence.addWorldPin === 'function') {
            G.Evidence.addWorldPin({ x: wx, y: gy, label: String(label || '') });
        } else {
            tools.markers.push({ x: wx, y: gy, n: label });
            saveMarkers();
        }
        map.draw();
    };
    appMain.jumpToHistoryYear = (year: any, gx: any, gy: any) => {
        const go = () => {
            if (G.Timeline && G.Timeline.on) {
                if (typeof G.Timeline.setYear === 'function') G.Timeline.setYear(year);
                else if (typeof G.Timeline.jump === 'function') G.Timeline.jump(year);
                if (gx !== undefined && gy !== undefined) map.flyTo(gx, gy, 5.5);
            }
        };
        if (G.Timeline && G.Timeline.on) { go(); return; }
        const btn: any = document.querySelector('[data-tool="history"]')!;
        if (btn) btn.click();
        let tries: any = 0;
        const iv = setInterval(() => {
            tries++;
            if (G.Timeline && G.Timeline.on && G.Timeline.data) { clearInterval(iv); go(); }
            else if (tries > 40) clearInterval(iv);
        }, 180);
    };
    const TOPIC_OF: any = { pop: 'pop', state: 'country', prov: 'province', dejure: 'dejure', sys: 'system', culture: 'culture', religion: 'religion' };
    const HIST_NAME: any = { state: '国家疆域', prov: '省份疆域', dejure: '法理疆域', sys: '行政制度', culture: '文明影响范围', religion: '宗教影响范围' };
    appMain.historyLayerFor = () => HIST_OF[appMain.topics.human] || 'state';
    appMain.onHistoryLayer = (l: any) => { const t = TOPIC_OF[l]; if (t && HIST_OF[appMain.topics.human] !== l)
        appMain.topics.human = t; };
    // 取同一年、同一辖区的人口与法师数，避免与含附庸的户口总数混用。
    appMain.mageCount = (state: any) => {
        const pct = state.mages * 100 / state.population;
        const share = pct < .01 ? '不足 0.01' : String(+pct.toFixed(2));
        return state.mages.toLocaleString('zh-CN')+' 人（占 '+share+'%）';
    };
    appMain.syncHistoryLayer = () => { if (!G.Timeline || !G.Timeline.on)
        return; const l = HIST_OF[appMain.topics.human]; if (l && G.Timeline.layer !== l)
        G.Timeline.setLayer(l); };
    appMain.onHistory = (on: any) => {
        setTimeout(() => appMain.renderTipPanel && appMain.renderTipPanel(), 0); // 悬浮信息面板换成历史 / 现在的那一套
        if (on) {
            const wasRoute = appMain.tool === 'route';
            if (wasRoute) {
                tools.pick = -1;
                setTool('route');
            }
            tools.parked = wasRoute ? 'route' : null;
            if (hasRoute())
                toastMain('已收起规划的路线，关闭历史地图后恢复');
        }
        else {
            const p = tools.parked;
            tools.parked = null;
            if (p === 'route' && !appMain.tool && hasRoute())
                setTool('route');
        }
    };
    // ---------- 球体：沿用用户生成器的天体与球面显示（独立页面，按需加载） ----------
    let globeSent = false, globeLoaded = false, globeHadWorld = false, globeGen = 0;
    function showGlobe(on: boolean) {
        const wrap = mainDollar('globeWrap');
        wrap.hidden = !on;
        document.querySelector('[data-tool=globe]')!.classList.toggle('on', on);
        let frame = mainDollar('globeFrame') as HTMLIFrameElement | null;
        if (!on) {
            if (frame && frame.contentWindow)
                frame.contentWindow.postMessage({ type: 'globe-visibility', visible: false }, location.origin);
            map.resize();
            return;
        }
        if (!mainDollar('tip').hidden)
            mainDollar('tip').hidden = true;
        const session = window as Window & { __modMount?: string; __modNavigate?(id:string, context:string, target:HTMLIFrameElement): Promise<void> };
        const loadGlobe = (target: HTMLIFrameElement) => {
            if (session.__modMount && session.__modNavigate) void session.__modNavigate(session.__modMount, 'globe', target).catch((e: Error) => {
                target.remove();
                toastMain(e.message, 8000);
            });
            else target.src = 'globe/globe.html';
        };
        if (!frame) {
            frame = document.createElement('iframe');
            frame.id = 'globeFrame';
            frame.title = '球体';
            wrap.appendChild(frame);
            loadGlobe(frame);
        }
        else if (!globeSent && globeLoaded) {
            if (globeHadWorld) {
                globeLoaded = false;
                globeHadWorld = false;
                globeGen++;
                if (session.__modMount) loadGlobe(frame);
                else frame.contentWindow?.location.reload();
            } else if (frame.contentWindow) {
                frame.contentWindow.postMessage({ type: 'globe-visibility', visible: true }, location.origin);
                sendGlobe(frame.contentWindow).catch((err: Error) => {
                    console.error(err);
                    (frame?.contentWindow as (Window & { WorldAtlasMapLoading?: { fail?: (m: string) => void } }) | null)?.WorldAtlasMapLoading?.fail?.('球体数据准备失败：' + err.message);
                });
            }
        }
        else if (frame.contentWindow) {
            frame.contentWindow.postMessage({ type: 'globe-visibility', visible: true }, location.origin);
            if (globeSent && appMain.magic && ['magic','compo'].includes(appMain.topic()))
                frame.contentWindow.postMessage({type:'globe-magic-view',options:G.MagicMap.globeOptions(appMain)},location.origin);
        }
    }
    function bitmapFrom(rgba: ArrayBufferView | ArrayBuffer, w: number, h: number) {
        let bytes: Uint8ClampedArray<ArrayBuffer>;
        if (ArrayBuffer.isView(rgba)) {
            bytes = rgba.buffer instanceof ArrayBuffer
                ? new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength)
                : new Uint8ClampedArray(new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength));
        } else {
            bytes = new Uint8ClampedArray(rgba);
        }
        const data = new ImageData(bytes, w, h);
        return createImageBitmap(data, { imageOrientation: 'flipY', colorSpaceConversion: 'none' });
    }
    const globeList = [['terrainMap', 'terrain', '地形与水系'], ['country', 'country', '国家疆域'], ['poi', 'poi', '兴趣点与奇观'], ['koppen', 'koppen', '柯本气候分类'], ['biome', 'biome', '生物群系'], ['culture', 'culture', '文明影响范围']];
    // 进入球体只加载地表。切换专题时在当前世界按需制图。
    appMain.globeTheme = async function(key: any, options: any) {
        const d = appMain.data;
        if (key === 'magic' && d.magic) return G.MagicMap.globeTexture(appMain, options);
        const topic = key === 'compo' ? 'compo' : globeList.find((entry: any) => entry[0] === key)?.[1];
        if (!topic) throw new Error('没有这个球体专题');
        const tw = topic === 'compo' ? 4096 : 2048, th = tw / 2;
        const img = await appMain.render({ w: tw, h: th, x0: 0, y0: 0, s: d.W / tw, topic, season: 0, aux: { elev: true, depth: true, lakes: true, snow: true, coast: true,
            naturals: topic !== 'compo' || appMain.auxForTopic('compo').naturals } });
        if (appMain.data !== d) {
            img?.close?.();
            throw new DOMException('世界已切换', 'AbortError');
        }
        const c = document.createElement('canvas');
        c.width = tw;
        c.height = th;
        try {
            const x: any = c.getContext('2d');
            if (!x) throw new Error('无法创建球体贴图画布');
            x.drawImage(img, 0, 0);
            img.close?.();
            if (topic === 'terrain' || topic === 'compo' || topic === 'country' || topic === 'poi') {
                const k = tw / d.W;
                x.setTransform(k, 0, 0, k, 0, 0);
                x.lineCap = 'round';
                x.lineJoin = 'round';
                if ((topic === 'country' || topic === 'poi') && map.paths?.borders?.country) {
                    const boundary = map.paths.borders.country;
                    x.strokeStyle = topic === 'poi' ? 'rgba(80,62,48,.45)' : 'rgba(60,45,38,.85)';
                    x.lineWidth = (topic === 'poi' ? 1.0 : 1.6) / k;
                    for (const world of G.MapView.lineCopies(d.W, boundary.west ?? 0, boundary.east ?? d.W, 0, d.W)) {
                        x.setTransform(k, 0, 0, k, world * tw, 0);
                        x.stroke(boundary);
                    }
                    x.setTransform(k, 0, 0, k, 0, 0);
                }
                x.strokeStyle = '#4b8fc6';
                const rp = map.riverPaths(null);
                [0, 1].forEach((t: any) => [1, 2, 3, 4].forEach((i: any) => { x.lineWidth = (0.5 + i * 0.3) / k; x.stroke(rp.byTier[t].cls[i]); }));
                map.strokeMeasuredRivers(x, rp, k);
                if (topic === 'poi' || topic === 'country') {
                    x.setTransform(1, 0, 0, 1, 0, 0);
                    if (G.PoiRender && d.works && d.works.length) {
                        G.PoiRender.drawWorks(x, { W: d.W, vx: 0, vy: 0, s: k, vw: tw, vh: th, lv: 1, copies: [0] }, d.works, { detailed: topic === 'poi', riverColor: '#4b8fc6' });
                    }
                    if (topic === 'poi' && G.MapIcons) {
                        for (const n of d.naturals || []) {
                            G.MapIcons.drawNatural(x, n.x * k, n.y * k, n.glyph || 'natPeak', n.col || '#2a7c6f', n.holyRel >= 0, 6.5);
                        }
                        for (const w of d.wonders || []) {
                            if (w.now === 'lost') continue;
                            const bm = G.DataWonders && G.DataWonders.BASES && G.DataWonders.BASES[w.base];
                            G.MapIcons.drawWonder(x, w.x * k, w.y * k, (bm && bm.glyph) || 'wPalace', w.now, w.prestige || 70, 7.5);
                        }
                    }
                }
            }
            if (topic === 'compo') {
                x.resetTransform();
                const symbols = await G.CompoMap.exportSymbols(appMain,tw,0,0,true);
                if (appMain.data !== d) throw new DOMException('世界已切换', 'AbortError');
                symbols(x,0,th);
            }
            return await createImageBitmap(c, { imageOrientation: 'flipY' });
        } finally {
            img.close?.();
            c.width = 0;
            c.height = 0;
        }
    };
    async function sendGlobe(win: Window) {
        const d = appMain.data;
        if (!d)
            return;
        const myGen = ++globeGen;
        const w = 4096, h = 2048; // 地表贴图 4K
        const a = await call('globeAssets', { w, h });
        const settled = await Promise.allSettled([bitmapFrom(a.albedo, w, h), bitmapFrom(a.water, w, h), bitmapFrom(a.relief, w, h)]);
        const firstErr = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected');
        if (firstErr) {
            for (const r of settled) if (r.status === 'fulfilled') r.value.close();
            throw firstErr.reason;
        }
        const [albedo, water, relief] = settled.map(r => (r as PromiseFulfilledResult<ImageBitmap>).value);
        if (myGen !== globeGen || appMain.data !== d || win !== (mainDollar('globeFrame') as HTMLIFrameElement | null)?.contentWindow) {
            for (const img of [albedo, water, relief]) img.close();
            return;
        }
        const themes: any = {};
        const magic = d.magic && G.MagicMap.globeOptions(appMain);
        for (const [key, , label] of globeList) themes[key] = { label };
        themes.compo = {label:'综合地图'};
        if (magic) themes.magic = {label:'魔法之风'};
        const lon = (gx: any) => gx / d.W * 360 - 180, lat = (gy: any) => 90 - gy / d.H * 180;
        const places = magic ? G.MagicMap.globePlaces(appMain) : [];
        d.countries.forEach((k: any, ki: any) => { if (k.lx !== undefined && (k.lsize || 0) >= 3)
            places.push({ name: appMain.names['country:' + ki] || k.short || k.name, kind: 'state', lon: lon(k.lx), lat: lat(k.ly) }); });
        d.cities.forEach((c: any) => { if (c.capital !== undefined || c.tier === 'metropolis')
            places.push({ name: c.name + (c.magicCity?.legendary ? ' · 传说方位' : ''), kind: 'city', major: c.capital !== undefined, lon: lon(c.x), lat: lat(c.y) }); });
        (d.wonders || []).filter((w: any) => w.now !== 'lost' && w.now !== 'ruin').sort((a: any, b: any) => (b.prestige || 0) - (a.prestige || 0)).slice(0, 14).forEach((w: any) => {
            places.push({ name: '◆ ' + w.name + (w.legendary ? ' · 传说方位' : ''), kind: 'city', major: true, lon: lon(w.x), lat: lat(w.y) });
        });
        const c = d.cfg;
        const msg = { type: 'globe-world', visible: !mainDollar('globeWrap').hidden, name: mainDollar('worldName').textContent, cfg: { seed: c.seed >>> 0, radius: c.radius, day: c.day, retro: c.retro, yearDays: c.yearDays, tilt: c.tilt, moons: c.moons, moonCount: c.moonCount }, albedo, water, relief, themes, places, magic };
        win.postMessage(msg, location.origin, [albedo, water, relief]);
        globeHadWorld = true;
        globeSent = true;
    }
    window.addEventListener('message', (e: MessageEvent) => {
        const f = mainDollar('globeFrame') as HTMLIFrameElement | null;
        if (!f || e.source !== f.contentWindow || e.origin !== location.origin || !e.data || typeof e.data !== 'object')
            return;
        if (e.data.type === 'globe-loaded') {
            globeLoaded = true;
            globeHadWorld = false;
            const visible = !mainDollar('globeWrap').hidden;
            f.contentWindow?.postMessage({ type: 'globe-visibility', visible }, location.origin);
            if (!visible || !f.contentWindow) return;
            const loading = (f.contentWindow as Window & { WorldAtlasMapLoading?: { fail?: (m: string) => void } }).WorldAtlasMapLoading;
            sendGlobe(f.contentWindow).catch((err: Error) => {
                console.error(err);
                loading?.fail?.('球体数据准备失败：' + err.message);
            });
        }
        if (e.data.type === 'globe-error') {
            globeSent = false;
            globeHadWorld = false;
        }
        if (appMain.data?.magic && ['globe-magic-texture','globe-magic-probe'].includes(e.data.type))
            G.MagicMap.globeRequest(appMain,e);
        if (e.data.type === 'globe-close')
            showGlobe(false);
    });
    const D2R = Math.PI / 180;
    function gc(a: any, b: any) {
        const d = appMain.data, la1 = (90 - a[1] / d.H * 180) * D2R, la2 = (90 - b[1] / d.H * 180) * D2R, dl = (b[0] - a[0]) / d.W * 2 * Math.PI;
        const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dl / 2) ** 2;
        return 2 * d.cfg.radius * Math.asin(Math.min(1, Math.sqrt(h)));
    }
    function gcPath(a: any, b: any) {
        const d = appMain.data, toV = (p: any) => { const la = (90 - p[1] / d.H * 180) * D2R, lo = (p[0] / d.W * 360 - 180) * D2R; return [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)]; };
        const A = toV(a), B = toV(b), om = Math.acos(Math.max(-1, Math.min(1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])));
        const n = Math.max(2, Math.ceil(om / D2R)), out = [];
        let px: any = a[0];
        for (let i: any = 0; i <= n; i++) {
            const t = i / n, s0 = om < 1e-6 ? 1 - t : Math.sin((1 - t) * om) / Math.sin(om), s1 = om < 1e-6 ? t : Math.sin(t * om) / Math.sin(om);
            const v = [A[0] * s0 + B[0] * s1, A[1] * s0 + B[1] * s1, A[2] * s0 + B[2] * s1];
            const la = Math.asin(v[2] / Math.hypot(...v)), lo = Math.atan2(v[1], v[0]);
            let x: any = (lo / D2R + 180) / 360 * d.W;
            const y = (90 - la / D2R) / 180 * d.H;
            while (x - px > d.W / 2)
                x -= d.W;
            while (px - x > d.W / 2)
                x += d.W;
            px = x;
            out.push([x, y]);
        }
        return out;
    }
    function nearestCity(sx: any, sy: any, r?: any) {
        let best: any = null, bd: any = r || 16;
        for (const c of appMain.data.cities)
            for (const k of map.copies()) {
                const [x, y]: any = map.toScreen(c.x + k * appMain.data.W, c.y);
                const dd = Math.hypot(x - sx, y - sy);
                if (dd < bd) {
                    bd = dd;
                    best = c;
                }
            }
        return best;
    }
    appMain.onMapClick = async (gx: any, gy: any, sx: any, sy: any) => {
        const d = appMain.data;
        if (!d || gy < 0 || gy >= d.H)
            return;
        if (appMain.tool === 'route') {
            const c = nearestCity(sx, sy);
            const p = c ? { x: c.x, y: c.y, n: c.name, city: d.cities.indexOf(c) } : { x: ((gx % d.W) + d.W) % d.W, y: gy, n: '地图选点' };
            // 正在“选点”的格优先；否则依次填起点、终点；都已填则替换终点
            let slot: any = tools.pick >= 0 ? tools.pick : tools.route.findIndex((v: any) => !v);
            if (slot < 0)
                slot = tools.route.length - 1;
            tools.route[slot] = p;
            tools.pick = -1;
            invalidateRoute();
            updateToolCard();
            map.draw();
            if (tools.route.every(Boolean))
                await runRoute();
        }
        else if (appMain.tool === 'measure') {
            const x: any = gx >= 0 && gx < d.W ? gx : ((gx % d.W) + d.W) % d.W;
            tools.measure.push([x, gy]);
            updateToolCard();
            map.draw();
        }
        else if (appMain.tool === 'inscribe' && G.Inscribe) {
            G.Inscribe.onMapClick(gx, gy, sx, sy);
        }
        else if (appMain.tool === 'marker') {
            tools.markers.push({ x: ((gx % d.W) + d.W) % d.W, y: gy, n: '标记 ' + (tools.markers.length + 1) });
            saveMarkers();
            updateToolCard(true);
            map.draw();
        }
        else if (G.Timeline && G.Timeline.on) {
            const fort = G.Timeline.fortAt(sx, sy);
            if (fort)
                G.City.openFort(fort, G.Timeline.year);
            else
                G.Timeline.click(sx, sy); // 时间线：点城市看它的兴衰
        }
        else if (G.City) {
            const target = map.detailAt(sx, sy);
            if (target) {
                map.detail.inspect(target, [gx, gy]);
                return;
            }
            const topic = appMain.topic(), kind = topicKind(topic);
            if (appMain.tab === 'human' && topicKinds[kind] && !TOUCH && !G.Studio?.isOpen) {
                const { data: point } = await call('probe', {gx, gy, season: appMain.season});
                if (d === appMain.data && topic === appMain.topic() && point?.land)
                    topicSummary(kind, point[kind], point);
                return;
            }
            if (appMain.tab === 'human' && appMain.topic() === 'dejure' && !TOUCH) {
                const m = await call('probe', { gx, gy, season: appMain.season });
                const p = m && m.data;
                if (p && p.land) {
                    const k = appMain.djRoot && p.dejureRoot >= 0 ? p.dejureRoot : p.dejure;
                    if (k >= 0)
                        appMain.selectDejure(k);
                    else {
                        appMain.djSel = -1;
                        renderLegendMain();
                    }
                }
            }
            else if (TOUCH && appMain.hover) {
                if (!mainDollar('tip').hidden)
                    mainDollar('tip').hidden = true;
                else
                    appMain.onHover({ offsetX: sx, offsetY: sy });
            } // 触屏没有悬停：轻点查看该处信息，再点收起
        }
    };
    appMain.routeFromCity = (idx: any, slot: any) => {
        const c = appMain.data.cities[idx];
        if (appMain.tool !== 'route') {
            (document.querySelector('[data-tool=route]') as any).click();
        }
        const p = { x: c.x, y: c.y, n: c.name, city: idx };
        if (slot === 0)
            tools.route[0] = p;
        else
            tools.route[tools.route.length - 1] = p;
        invalidateRoute();
        updateToolCard();
        map.draw();
        if (tools.route.every(Boolean))
            runRoute();
    };
    let routeRevision: any = 0;
    function invalidateRoute() {
        routeRevision++;
        tools.busy = false;
        tools.routeRes = null;
    }
    async function runRoute() {
        if (!tools.route.every(Boolean))
            return;
        invalidateRoute();
        const revision = routeRevision;
        tools.busy = true;
        updateToolCard();
        try {
            const m = await call('route', { points: tools.route.map((p: any) => ({ x: p.x, y: p.y, city: p.city })), mode: tools.mode || 'walk' });
            if (revision === routeRevision) tools.routeRes = m.data || { fail: true };
        } catch (error: any) {
            if (revision === routeRevision && error.name !== 'AbortError') tools.routeRes = { fail: true };
        } finally {
            if (revision === routeRevision) {
                tools.busy = false;
                updateToolCard();
                map.draw();
            }
        }
    }
    const fmtDays = (d: any) => d < 1 ? Math.max(1, Math.round(d * (appMain.data ? appMain.data.cfg.day : 24))) + ' 小时' : d < 10 ? d.toFixed(1) + ' 天' : Math.round(d) + ' 天';
    function updateToolCard(focusName?: any) {
        const card = mainDollar('toolCard');
        if (!appMain.tool) {
            card.hidden = true;
            return;
        }
        card.hidden = false;
        if (appMain.tool === 'route') {
            const r = tools.route, res = tools.routeRes, tp = appMain.data.travel, last = r.length - 1;
            const modes = tp.modes.map((m: any) => `<button class="chip${(tools.mode || 'walk') === m.id ? ' on' : ''}" data-mode="${m.id}">${m.label}</button>`).join('');
            const slot = (p: any, i: any) => {
                const tag = i === 0 ? '起' : i === last ? '终' : '经', cls = i === 0 ? 'st' : i === last ? 'en' : 'vi';
                return `<div class="nav-slot"><i class="nav-dot ${cls}">${tag}</i><input list="navCities" data-slot="${i}" placeholder="${i === 0 ? '起点' : i === last ? '终点' : '途经点'}：输入地名或在地图上点选" value="${p ? escMain(p.n) : ''}">
          <button class="nav-pick${tools.pick === i ? ' on' : ''}" data-pick="${i}" title="在地图上选点">选点</button>${i > 0 && i < last ? `<button class="nav-x" data-unvia="${i}" title="移除途经点">✕</button>` : ''}</div>`;
            };
            let h: any = `<h4>路线导航 · ${tp.era === 'industrial' ? '工业时代' : '前工业时代'}</h4><div class="nav-slots">${r.map(slot).join('')}</div>
        <div class="row" style="margin:6px 0 8px;gap:6px"><button class="chip" data-tc="via">＋ 途经点</button><button class="chip" data-tc="swap">⇅ 交换起终点</button><button class="chip" data-tc="clear">清除</button></div>
        <div class="row" style="flex-wrap:wrap;margin:0 0 8px">${modes}</div>`;
            h += `<datalist id="navCities">${appMain.data.cities.filter((c: any) => c.tier !== 'site').map((c: any) => `<option value="${escMain(c.name)}">`).join('')}</datalist>`;
            if (tools.pick >= 0)
                h += `<p class="nav-hint">在地图上点击一个城市或任意位置，作为${tools.pick === 0 ? '起点' : tools.pick === last ? '终点' : '途经点'}。</p>`;
            if (tools.busy)
                h += '<p class="nav-hint">正在比较道路与可通行地形…</p>';
            else if (res && res.fail)
                h += `<p class="nav-hint">第 ${(res.leg || 0) + 1} 段没有该交通方式可通行的路线；海湖需要可用渡运或航线。</p>`;
            else if (res) {
                const segs = [];
                let cur: any = null;
                const CLS: any = { trunk: '一级道路', regional: '二级道路', local: '三级道路', sea: res.shipName + '渡运', rail: '铁路', path: '小路', offroad: '越野' };
                for (const p of res.passed) {
                    const nm = appMain.data.cities[p.city].name;
                    if (!cur || cur.cls !== p.cls) {
                        cur = { cls: p.cls, towns: [] };
                        segs.push(cur);
                    }
                    if (cur.towns[cur.towns.length - 1] !== nm)
                        cur.towns.push(nm);
                }
                h += `<div class="big">${fmtDays(res.days)}</div>${res.mode} · 全程 ${res.km.toLocaleString()} km${res.seaKm > 20 ? ` · 其中${res.shipName} ${res.seaKm.toLocaleString()} km` : ''}${res.canalKm > 10 ? ` · 运河水运 ${res.canalKm.toLocaleString()} km` : ''}${res.railKm > 20 ? ` · 铁路 ${res.railKm.toLocaleString()} km` : ''}${res.worksPassed && res.worksPassed.length ? `<div class="muted" style="margin-top:4px;font-size:12px;color:#7a561e">经由重大工程：${res.worksPassed.map(escMain).join('、')}</div>` : ''}`;
                if (res.legs.length > 1)
                    h += `<div class="nav-legs">${res.legs.map((L: any, k: any) => `<span>第 ${k + 1} 段 ${L.km.toLocaleString()} km · ${fmtDays(L.days)}</span>`).join('')}</div>`;
                h += `<ol class="nav-steps">${segs.slice(0, 14).map((sg: any) => `<li><b>${CLS[sg.cls] || sg.cls}</b> 经 ${sg.towns.slice(0, 6).map(escMain).join('、')}${sg.towns.length > 6 ? ' 等' : ''}</li>`).join('')}</ol><p class="nav-note">${(res.segments || []).slice(0, 20).map((sg: any) => `${CLS[sg.cls] || sg.cls} ${fmtDays(sg.endDay - sg.startDay)}`).join(' · ')}<br>${tp.note} 越野按实际地形和坡度减速。</p>`;
            }
            else
                h += '<p class="nav-hint">填好起点和终点后自动规划；可添加多个途经点，按顺序经过。</p>';
            card.innerHTML = h;
        }
        else if (appMain.tool === 'measure') {
            const m = tools.measure;
            let km: any = 0;
            for (let i: any = 1; i < m.length; i++)
                km += gc(m[i - 1], m[i]);
            card.innerHTML = `<h4>测距</h4>${m.length < 2 ? '点击地图添加测量点（按大圆航线计算）。' : `<div class="big">${Math.round(km).toLocaleString()} km</div>${m.length} 个点 · 星球周长 ${Math.round(2 * Math.PI * appMain.data.cfg.radius).toLocaleString()} km`}<div class="row"><button class="chip" data-tc="undo">撤销</button><button class="chip" data-tc="clear">清除</button></div>`;
        }
        else if (appMain.tool === 'inscribe' && G.Inscribe) {
            G.Inscribe.renderCard(card, focusName);
        }
        else if (appMain.tool === 'marker') {
            const ms = tools.markers;
            card.innerHTML = `<h4>标记</h4>${ms.length ? '' : '点击地图放置标记，可在此改名。'}<div class="list">${ms.map((m: any, i: any) => `<div style="display:flex;gap:6px;align-items:center"><input data-mk="${i}" value="${escMain(m.n)}" style="flex:1;height:30px;border:1px solid #e3e8ec;border-radius:8px;padding:0 8px;font:13px inherit"><button class="chip" data-go="${i}">定位</button><button class="chip" data-del="${i}">删除</button></div>`).join('')}</div>`;
            if (focusName) {
                const ins = card.querySelectorAll('input');
                const last = ins[ins.length - 1];
                if (last) {
                    last.focus();
                    last.select();
                }
            }
        }
    }
