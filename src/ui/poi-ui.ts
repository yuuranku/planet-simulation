/* 兴趣点资料、榜单和图例。地表地图中的地点由实景介绍面板展示。 */
interface PoiUiScope {
    HistoryDate: any;
    City: any;
    DataWorks: any;
    DataNaturals: any;
    DataWonders: any;
    MapIcons: any;
    MapView: any;
    PoiUI: any;
    [key: string]: any;
}

(function (G: PoiUiScope) {
    'use strict';
    const esc = (x: any) => String(x ?? '').replace(/[&<>"]/g, (c: string) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);

    const STATE_LABEL: any = {
        whole: '完好传世', hurt: '历劫残损', convert: '改作他用', unfinished: '中途未竟',
        ruin: '沧桑废墟', lost: '传说旧址', build: '兴建之中',
        active: '通畅使用', decay: '岁久失修', breach: '决口受损', abandoned: '久废遗段', superseded: '并入新工程', planned: '尚未开工'
    };
    const STATE_COLOR: any = {
        build: '#ffb81c', whole: '#9cceac', active: '#9cceac', fix: '#9cceac', repair: '#9cceac',
        convert: '#8fb0ee', hurt: '#ffb81c', decay: '#d49a3a', unfinished: '#848990',
        ruin: '#848990', breach: '#f48374', abandoned: '#6c727a', lost: '#6c727a', rediscover: '#80ced3'
    };

    let cardEl: any = null;
    let escBound = false;
    function bindEsc() {
        if (escBound) return;
        escBound = true;
        document.addEventListener('keydown', e => {
            if (e.defaultPrevented || e.isComposing || e.key !== 'Escape' || document.querySelector('.name-editor')) return;
            const wl = document.getElementById('wonderListsModal');
            if (wl && !wl.hidden) {
                wl.hidden = true;
                e.preventDefault();
                e.stopImmediatePropagation();
                return;
            }
            if (cardEl && !cardEl.hidden) {
                closeCard();
                e.preventDefault();
                e.stopImmediatePropagation();
            }
        });
    }

    function ensureCard() {
        if (cardEl) return cardEl;
        bindEsc();
        cardEl = document.createElement('aside');
        cardEl.id = 'poiCard';
        cardEl.className = 'poi-card';
        cardEl.hidden = true;
        document.body.appendChild(cardEl);
        return cardEl;
    }

    function closeCard() {
        if (cardEl) cardEl.hidden = true;
    }

    function closeAll() {
        closeCard();
        const wl = document.getElementById('wonderListsModal');
        if (wl) wl.hidden = true;
    }

    function pinToMap(app: any, title: any, sub: any, gx: any, gy: any) {
        app.addPoiMarker(gx, gy, title + ' · ' + sub);
        app.toast('已在世界地图上标记「' + title + '」');
    }

    function buildTimelineBar(log: any, endYear: any) {
        if (!log || !log.length) return '';
        const y0 = log[0][0], y1 = Math.max(y0 + 10, endYear || y0 + 100), span = Math.max(1, y1 - y0);
        const segs = [];
        for (let i = 0; i < log.length; i++) {
            const a = log[i][0], b = i + 1 < log.length ? log[i + 1][0] : y1;
            const pct = Math.max(4, ((b - a) / span) * 100);
            const st = log[i][1], col = STATE_COLOR[st] || '#848990';
            segs.push(`<span style="flex:${pct.toFixed(1)};background:${col}" title="${esc(G.HistoryDate.label(a) + ' · ' + log[i][2])}"></span>`);
        }
        return `<div class="poi-bar">${segs.join('')}</div>`;
    }

    // 1. 打开奇观：直接进入与「打开城市」一致的简约实景测绘窗口（不弹冗长中间大卡）
    function openWonder(app: any, w: any) {
        if (!w || !app || !app.data || G.City.inspect({kind:'wonder',id:w.id})) return;
        closeCard();
        const d = app.data;
        if (w.city >= 0 && d.cities && d.cities[w.city] && (!w.host || w.host.kind !== 'wild') && G.City) {
            G.City.open(w.city, { focus: 'wonder:' + w.id, wonder: w });
            return;
        }
        if (w.host?.kind === 'fort' && G.City) {
            const ft = (d.forts || []).find((f: any) => f.id === w.host.ref);
            if (ft) { G.City.openFort(ft, Infinity); return; }
        }
        if (G.City && G.City.openWonder) {
            G.City.openWonder(w);
        }
    }

    // 2. 重大工程极简暗黑测绘卡片（对齐原生 #cityCard / .tl-city）
    function workProfile(work: any,segIdx: any) {
        const DW = G.DataWorks || { CATS: {}, BY_ID: {} };
        const cat = DW.CATS[work.cat] || { name: '工程' };
        const proto = DW.BY_ID[work.proto] || { name: work.proto, effect: {} };
        const seg0 = work.segs[segIdx];
        const state = seg0?.now || work.now;
        const effTags = seg0?.siteLost ? [] : workEffects(DW.effects(proto, state, seg0), state);

        const kpiLabel = work.geom === 'line' ? '总长度' : work.areaKm2 ? '影响范围' : '工程定位';
        const kpiVal = work.geom === 'line'
            ? `${(work.lenKm || 0).toLocaleString('zh-CN')} km`
            : work.areaKm2 ? `${work.areaKm2.toLocaleString('zh-CN')} km²` : (proto.name || '核心枢纽');

        const stateText = seg0?.siteLost ? '原址已失效' : STATE_LABEL[state] || state;
        const facts = [
            ['类别', `${cat.name} · ${proto.name}`],
            ['状态', stateText],
            ['主修国', seg0?.builder?.country || '历代王朝'],
            ['始修年代', seg0 ? G.HistoryDate.shortLabel(seg0.start) : '—']
        ];
        if (seg0?.siteLost) facts.push(['地形变化', '原址已被水面或冰层覆盖，本段不再改良农田']);
        const magic = DW.MAGIC[seg0?.magic];
        if (magic) facts.push(['本段设施', magic.name]);
        if (work.locks) facts.push(['船闸数', `${work.locks} 座`]);
        if (work.passes && work.passes.length) facts.push(['连缀关隘', `${work.passes.length} 座`]);

        const prose = (proto.desc || work.legend || '') + (magic ? magic.desc : '');
        return {cat,proto,seg0,effTags,kpiLabel,kpiVal,facts,prose};
    }
    function openWork(app: any, work: any, activeSeg: any) {
        if (!work || !app || !app.data) return;
        const allSegs = Array.isArray(work.segs) ? work.segs : [];
        const segIdx=Math.max(0,activeSeg ? allSegs.findIndex((s: any)=>s===activeSeg || activeSeg.id!=null && activeSeg.id===s.id) : allSegs.findIndex((s: any)=>!s.supersededBy));
        if (G.City.inspect({kind:'work',id:work.id,segIndex:segIdx})) return;
        const el=ensureCard(), DW=G.DataWorks;
        const {cat,proto,seg0,effTags,kpiLabel,kpiVal,facts,prose}=workProfile(work,segIdx);
        const dispName=app.nameOf('work:'+work.id,work.name);
        const links=cityLinks(app,seg0?.cities,'关联城镇');
        const segHtml = allSegs.map((s: any, idx: any) => {
            const on = idx === segIdx ? ' class="active"' : '';
            const magicName = s.magic && DW?.MAGIC?.[s.magic]?.name ? DW.MAGIC[s.magic].name : '';
            const supTag = (magicName ? ' · ' + magicName : '') + (s.supersededBy ? ' · 已升格' : '');
            return `<li${on} data-open-seg="${idx}" style="cursor:pointer" title="点击打开该段微观测绘实景"><b>${esc(G.HistoryDate.shortLabel(s.start))}</b>${esc(s.builder?.country || '古国')}（第 ${idx + 1} 段 · ${esc(s.siteLost ? '原址已失效' : STATE_LABEL[s.now] || s.now)}${supTag}）</li>`;
        }).join('');
        const viewBtnLabel = work.geom === 'line' && allSegs.length > 1 ? '查看该段实景' : '查看实景';

        el.innerHTML = `
            <header class="poi-head">
                <p class="poi-eyebrow">重大工程 · ${esc(cat.name)}</p>
                <h3 class="poi-title"><span data-name-id="work:${esc(work.id)}" title="双击改名">${esc(dispName)}</span></h3>
                <button class="poi-close" id="poiClose" title="关闭">×</button>
            </header>
            <div class="poi-body">
                <div class="poi-kpi"><span>${kpiLabel}</span><strong>${esc(kpiVal)}</strong></div>
                <dl class="poi-facts">${facts.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
                ${effTags.length ? `<div class="poi-tags">${effTags.map(t => `<span class="poi-tag state-active">${esc(t)}</span>`).join('')}</div>` : ''}
                ${prose ? `<p class="poi-prose">${esc(prose)}</p>` : ''}
                ${links ? `<div class="poi-actions" style="align-items:center;flex-wrap:wrap">${links}</div>` : ""}
                ${allSegs.length ? `<details class="poi-more"${allSegs.length > 1 ? ' open' : ''}><summary>修建段落（${allSegs.length}）</summary><ul class="poi-log">${segHtml}</ul></details>` : ''}
                <div class="poi-actions">
                    <button class="pri" id="poiOpenWork">${viewBtnLabel}</button>
                    <button id="poiLocate">定位</button>
                    <button id="poiTimeline">时间线</button>
                    ${work.city >= 0 ? `<button id="poiOpenCity">查看城市</button>` : ''}
                    <button id="poiPin">标记</button>
                </div>
            </div>`;
        el.hidden = false;

        el.querySelector('#poiClose').onclick = closeCard;
        bindCities(el);
        el.querySelector('#poiOpenWork').onclick = () => {
            closeCard();
            if (G.City && G.City.openWorkSite) G.City.openWorkSite(work, segIdx, Infinity);
        };
        el.querySelectorAll('[data-open-seg]').forEach((li: any) => {
            li.onclick = () => {
                const idx = Number(li.dataset.openSeg || 0);
                closeCard();
                if (G.City && G.City.openWorkSite) G.City.openWorkSite(work, idx, Infinity);
            };
        });
        el.querySelector('#poiLocate').onclick = () => app.map.flyTo(work.x, work.y, work.geom === 'line' ? 5.5 : 8.5);
        el.querySelector('#poiTimeline').onclick = () => {
            closeCard();
            if (app.jumpToHistoryYear) app.jumpToHistoryYear(seg0 ? seg0.start : 2000, work.x, work.y);
        };
        if (work.city >= 0) {
            el.querySelector('#poiOpenCity').onclick = () => { closeCard(); G.City && G.City.open(work.city); };
        }
        el.querySelector('#poiPin').onclick = () => pinToMap(app, dispName, `${proto.name} · ${kpiVal}`, work.x, work.y);
    }

    // 3. 自然胜景极简暗黑测绘卡片
    function workEffects(effect: any, state: any) {
        if (state === 'build') return ['施工征役增加民怨'];
        if (!G.DataWorks.strength(state)) return ['工程效用已停用'];
        const labels = [];
        if (state === 'decay') labels.push('失修，保留 45% 效用');
        const percent = (v: number) => Math.round(v * 1000) / 10 + '%';
        for (const [key, label] of [['carry','人口承载 +'], ['flood','洪灾损失 −'], ['drought','旱灾损失 −'],
            ['border','边防阻力 +'], ['coast','海防守护 +']]) {
            if (effect[key] > 0) labels.push(label + percent(effect[key]));
        }
        if (effect.speed < 1) labels.push('区间通行耗时 −' + percent(1 - effect.speed));
        return labels;
    }
    function cityLinks(app: any, indices: any, label: any) {
        const links = [];
        for (const index of indices || []) {
            const town = app.data.cities[index];
            if (!town || town.ruined || !(town.pop > 0)) continue;
            const name = app.nameOf ? app.nameOf('city:' + index, town.name) : town.name;
            links.push('<button type="button" data-act="linkedCity" data-city="' + index + '">' + esc(name) + ' ↗</button>');
        }
        return links.length ? '<span>' + label + '</span>' + links.join('') : '';
    }
    function naturalLinks(app: any, nat: any) {
        const label = nat.proto === 'nat-strait' ? '两岸港城' : nat.proto === 'nat-oasis' ? '绿洲城' : '附近城镇';
        return cityLinks(app, nat.cities, label);
    }
    function bindCities(el: any) {
        for (const button of el.querySelectorAll('[data-act="linkedCity"]')) {
            button.onclick = () => { closeCard(); G.City.open(Number(button.dataset.city)); };
        }
    }
    function naturalProfile(app: any,nat: any) {
        const d=app.data;
        const DN = G.DataNaturals || { CATS: {}, BY_ID: {} };
        const cat = DN.CATS[nat.cat] || { name: '自然胜景' };
        const proto = DN.BY_ID[nat.proto] || { name: nat.proto };

        const m = nat.metrics || {};
        const prestige = Math.min(100, Math.max(0, Math.round(nat.prestige || 75)));
        let metricLabel = '测绘声望', metricVal = `${prestige} / 100`;
        const magic = nat.cat === 'magic' && d.magic;
        if (magic) {
            metricLabel = '年均魔力';
            metricVal = `${m.mana} / 100`;
        } else if (nat.metric && nat.metric.val) {
            metricLabel = nat.metric.label || '测绘尺度';
            metricVal = `${nat.metric.val}${nat.metric.unit ? ' ' + nat.metric.unit : ''}`;
        } else if (m.drop > 0) {
            metricLabel = nat.proto === 'nat-canyon' ? '峡谷深切' : '垂直落差';
            metricVal = `${Math.round(m.drop).toLocaleString('zh-CN')} m`;
        } else if (m.areaKm2 > 0) {
            metricLabel = nat.proto === 'nat-delta' ? '洲域面积' : nat.proto === 'nat-reef' ? '礁海面积' : '水域面积';
            metricVal = `${Math.round(m.areaKm2).toLocaleString('zh-CN')} km²`;
        } else if (m.elev > 0 || nat.elev > 0) {
            const z = Math.round(m.elev > 0 ? m.elev : nat.elev);
            metricLabel = nat.proto === 'nat-rift' ? '谷底海拔' : '测绘海拔';
            metricVal = `${z.toLocaleString('zh-CN')} m`;
        }

        const protoLabel = nat.proto === 'nat-forest'
            ? (m.isIce ? '极境冰川' : '太古巨林')
            : (proto.name || '自然奇观');
        const facts = [
            ['地貌分类', `${cat.name} · ${protoLabel}`],
            ['声望', `${prestige} / 100`]
        ];
        if (magic) {
            const windName = magic.schools?.[m.wind]?.name;
            if (windName) facts.push(['主导风系', windName]);
            if (nat.proto==='magic-frost' && Number.isFinite(m.priorTemperature)) {
                facts.push(['成冰前年均温',m.priorTemperature.toFixed(1)+' °C']);
                facts.push(['霜风寒源',m.coldSource+' / 100']);
            }
            if (m.spanKm) facts.push([nat.proto==='magic-worldtree'?'冠幅':'地貌跨度', '约 '+m.spanKm.toLocaleString('zh-CN')+' km']);
            if (m.areaKm2 > 0) facts.push(['覆盖范围', `约 ${m.areaKm2.toLocaleString('zh-CN')} km²`]);
            if (m.node != null) {
                const node = magic.nodes?.[m.node];
                if (node) facts.push(['魔力节点', `${node.name} · ${node.degree} 条灵脉`]);
            }
        }
        if ((m.drop > 0 || magic) && m.elev > 0) {
            facts.push(['周边海拔', `${Math.round(m.elev).toLocaleString('zh-CN')} m`]);
        }
        const holyIds = [];
        if (typeof nat.holyRel === 'number' && nat.holyRel >= 0) holyIds.push(nat.holyRel);
        if (Array.isArray(nat.holy)) {
            for (const id of nat.holy) if (id >= 0 && !holyIds.includes(id)) holyIds.push(id);
        }
        if (holyIds.length) {
            const rels = holyIds.map(id => d.religions && d.religions[id] ? d.religions[id].name : '').filter(Boolean);
            if (rels.length) facts.push(['宗教圣地', rels.join('、')]);
        }
        const prose = [nat.text || nat.legend, nat.impact].filter(Boolean).join('');
        return {cat,proto,metricLabel,metricVal,facts,prose,magic};
    }
    function openNatural(app: any, nat: any) {
        if (!nat || !app || !app.data || G.City.inspect({kind:'natural',id:nat.id})) return;
        const d = app.data, el = ensureCard();
        const primaryPort = nat.metrics?.ancient && nat.cities?.find((i: any)=>d.cities[i]?.ancientPort);
        const port = Number.isInteger(primaryPort) ? d.cities[primaryPort] : null;
        const links = port ? cityLinks(app,(nat.cities || []).filter((i: any)=>i!==primaryPort),'附近城镇') : naturalLinks(app, nat);
        const {cat,proto,metricLabel,metricVal,facts,prose,magic}=naturalProfile(app,nat);
        const dispName=app.nameOf('natural:'+nat.id,nat.name);
        const m=nat.metrics || {}, canViewSite=proto.hasSiteView;

        el.innerHTML = `
            <header class="poi-head">
                <p class="poi-eyebrow">自然胜景 · ${esc(cat.name)}</p>
                <h3 class="poi-title"><span data-name-id="natural:${esc(nat.id)}" title="双击改名">${esc(dispName)}</span></h3>
                <button class="poi-close" id="poiClose" title="关闭">×</button>
            </header>
            <div class="poi-body">
                <div class="poi-kpi"><span>${esc(metricLabel)}</span><strong>${esc(metricVal)}</strong></div>
                <dl class="poi-facts">${facts.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
                ${prose ? `<p class="poi-prose">${esc(prose)}</p>` : ''}
                ${magic && nat.legend ? `<p class="poi-prose"><strong>地方传闻</strong>　${esc(nat.legend)}</p>` : ''}
                ${links ? `<div class="poi-actions" style="align-items:center;flex-wrap:wrap">${links}</div>` : ""}
                <div class="poi-actions">
                    ${port && !port.ruined && port.pop>0 ? `<button class="pri" data-act="linkedCity" data-city="${primaryPort}">进入${port.ancientPort==='root'?'根港':'海峡港'} · ${esc(app.nameOf('city:'+primaryPort,port.name))}</button>` : ''}
                    ${canViewSite ? `<button class="pri" id="poiOpenNatural">查看胜景实景</button>` : ''}
                    <button${canViewSite || port ? '' : ' class="pri"'} id="poiLocate">定位</button>
                    <button id="poiPin">标记</button>
                </div>
            </div>`;
        el.hidden = false;

        el.querySelector('#poiClose').onclick = closeCard;
        bindCities(el);
        const openBtn = el.querySelector('#poiOpenNatural');
        if (openBtn) {
            openBtn.onclick = () => {
                closeCard();
                G.City.openNaturalSite(nat);
            };
        }
        el.querySelector('#poiLocate').onclick = () => app.map.flyTo(nat.x, nat.y, m.ancient && m.radius > 0 ? Math.min(8.5, .18 * d.W / m.radius) : 8.5);
        el.querySelector('#poiPin').onclick = () => pinToMap(app, dispName, proto.name, nat.x, nat.y);
    }

    // 4. 世界奇观榜暗黑精密控制台弹窗（点击直接进入奇观实景）
    function openWonderLists(app: any, initialId: any) {
        if (!app || !app.data) return;
        bindEsc();
        const d = app.data, lists = d.wonderLists || [];
        if (!lists.length) {
            app.toast && app.toast('本世界暂未形成世界奇观榜');
            return;
        }
        let wrap: any = document.getElementById('wonderListsModal');
        if (!wrap) {
            wrap = document.createElement('div');
            wrap.id = 'wonderListsModal';
            wrap.className = 'overlay';
            wrap.style.cssText = 'position:fixed;inset:0;z-index:75;display:grid;place-items:center;';
            wrap.addEventListener('click', (e: any) => { if (e.target === wrap) wrap.hidden = true; });
            document.body.appendChild(wrap);
        }
        let activeIdx = Math.max(0, lists.findIndex((x: any) => x.id === initialId));
        function render() {
            const cur = lists[activeIdx] || lists[0];
            const tabs = lists.map((l: any, i: any) => `<button class="${i === activeIdx ? 'on' : ''}" data-wl-tab="${i}">${esc(l.era)} · ${esc(G.HistoryDate.shortLabel(l.year))}</button>`).join('');
            const rows = (cur.items || []).map((it: any, idx: any) => {
                const w = (d.wonders || []).find((x: any) => x.id === it.id);
                const nowKey = w ? w.now : it.stateNow;
                const nowStr = STATE_LABEL[nowKey] || '存世';
                const baseName = (G.DataWonders && G.DataWonders.BASES[it.base] && G.DataWonders.BASES[it.base].name) || it.base;
                return `<div class="wlist-row" data-wl-go="${esc(it.id)}">
                    <span class="wlist-rank">${idx + 1}</span>
                    <div class="wlist-meta">
                        <b>${esc(app.nameOf ? app.nameOf('wonder:' + it.id, it.name) : it.name)}</b>
                        <small>${esc(baseName)} · 今日：${esc(nowStr)}</small>
                    </div>
                    <span class="poi-tag state-${esc(nowKey)}">${esc(nowStr)}</span>
                </div>`;
            }).join('');
            wrap.innerHTML = `<div class="wlist-modal">
                <div class="wlist-head">
                    <h3>${esc(cur.title)}</h3>
                    <button class="poi-close" style="position:static" id="wlistX" title="关闭">×</button>
                </div>
                <p class="wlist-sub">${cur.globalView ? '远洋航海贯通新旧大陆后编纂的环球名录。' : '远洋接触前由当世旧大陆史官所录，视野未及新大陆。'}</p>
                <div class="wlist-tabs">${tabs}</div>
                <div>${rows}</div>
            </div>`;
            wrap.hidden = false;
            wrap.querySelector('#wlistX').onclick = () => { wrap.hidden = true; };
            wrap.querySelectorAll('[data-wl-tab]').forEach((b: any) => b.onclick = () => { activeIdx = +b.dataset.wlTab; render(); });
            wrap.querySelectorAll('[data-wl-go]').forEach((r: any) => r.onclick = () => {
                const target = (d.wonders || []).find((x: any) => x.id === r.dataset.wlGo);
                if (target) {
                    wrap.hidden = true;
                    if(!app.map.detail.supported)app.map.flyTo(target.x,target.y,7.5);
                    openWonder(app, target);
                }
            });
        }
        render();
    }

    // 5. 兴趣点地图两级图例 HTML（极简紧凑原生控制台风格）
    function renderLegendHtml(app: any, d: any) {
        const pf = app.poiFilter || (app.poiFilter = { wonders: 1, works: 1, naturals: 1, heritage: 1, status: 'all', showLost: false });
        const wBaseOn = app.wonderBase || (app.wonderBase = {});
        const workCat = app.workCat || (app.workCat = { water: 1, transport: 1, defense: 1, reclaim: 1 });
        const natCat = app.natCat || (app.natCat = { peak: 1, water: 1, canyon: 1, coast: 1, wild: 1 });
        const herCat = app.herCat || (app.herCat = { religious: 1, war: 1, culture: 1 });

        const W0 = d.wonders || [], K0 = d.works || [], N0 = d.naturals || [];
        const H0 = (d.heritage || []).filter((o: any) => !o.absorbedBy);
        const total = W0.length + K0.length + N0.length + H0.length;
        const I = G.MapIcons;

        let h = `<p class="poi-leg-sum">全图 <b>${total}</b> 处兴趣点 · 点击可查详情与实景</p>`;
        h += `<div class="poi-leg-bar">
            <button class="poi-seg-btn${pf.status === 'all' ? ' on' : ''}" data-poi-st="all">全部</button>
            <button class="poi-seg-btn${pf.status === 'alive' ? ' on' : ''}" data-poi-st="alive">现存</button>
            <button class="poi-seg-btn${pf.status === 'ruin' ? ' on' : ''}" data-poi-st="ruin">遗址</button>
            ${(d.wonderLists && d.wonderLists.length) ? `<button class="poi-list-btn" data-poi-lists="1">奇观榜</button>` : ''}
        </div>`;

        const bases = G.DataWonders ? Object.values(G.DataWonders.BASES) : [];
        const wSub = bases.map((b: any) => {
            const cnt = W0.filter((x: any) => x.base === b.id).length;
            if (!cnt) return '';
            const chk = wBaseOn[b.id] !== 0 ? 'checked' : '';
            const ico = b.id === 'city' ? I.svgWonderCity(14) : I.svgWonder(b.glyph, '#c8942a', 14);
            return `<label><input type="checkbox" data-wb="${b.id}" ${chk}>${ico}${esc(b.name)}<small>${cnt}</small></label>`;
        }).filter(Boolean).join('');
        h += `<details class="poi-group" open>
            <summary><input type="checkbox" data-pf="wonders" ${pf.wonders ? 'checked' : ''}>${I.svgWonder('wPalace', '#c8942a', 15)} 奇观 <small>${W0.length}</small></summary>
            <div class="poi-subgrid">${wSub || '<span>暂无</span>'}</div>
        </details>`;

        const kCats = G.DataWorks ? Object.values(G.DataWorks.CATS) : [];
        const kSub = kCats.map((c: any) => {
            const cnt = K0.filter((x: any) => x.cat === c.id).length;
            const ico = c.id === 'reclaim'
                ? I.svgWorkPoint('workTerrace', c.col, 14)
                : I.svgWorkLine(c.id === 'water' ? 'canal' : c.id === 'transport' ? 'road' : 'wall', c.col);
            return `<label><input type="checkbox" data-wkc="${c.id}" ${workCat[c.id] !== 0 ? 'checked' : ''}>${ico}${esc(c.name)}<small>${cnt}</small></label>`;
        }).join('');
        h += `<details class="poi-group" open>
            <summary><input type="checkbox" data-pf="works" ${pf.works ? 'checked' : ''}>${I.svgWorkPoint('workWall', '#45494e', 14)} 重大工程 <small>${K0.length}</small></summary>
            <div class="poi-subgrid">${kSub}</div>
        </details>`;

        const nCats = G.DataNaturals ? Object.values(G.DataNaturals.CATS) : [];
        const nSub = nCats.filter((c: any) => c.id !== 'magic' || d.magic).map((c: any) => {
            const cnt = N0.filter((x: any) => x.cat === c.id).length;
            const gKey = ({ peak: 'natPeak', water: 'natWaterfall', canyon: 'natCanyon', coast: 'natReef', wild: 'natOasis', magic: 'magicHub' } as Record<string, string>)[c.id];
            return `<label><input type="checkbox" data-nc="${c.id}" ${natCat[c.id] !== 0 ? 'checked' : ''}>${I.svgNatural(gKey, c.col, 14)}${esc(c.name)}<small>${cnt}</small></label>`;
        }).join('');
        h += `<details class="poi-group" open>
            <summary><input type="checkbox" data-pf="naturals" ${pf.naturals ? 'checked' : ''}>${I.svgNatural('natPeak', '#2a7c6f', 15)} 自然胜景 <small>${N0.length}</small></summary>
            <div class="poi-subgrid">${nSub}</div>
        </details>`;

        const COL = G.MapView.HER_COL, SVG = G.MapView.herSvg;
        const CATN: any = { religious: '宗教遗迹', war: '战争遗迹', culture: '人文遗迹' };
        const hSub = ['religious', 'war', 'culture'].map(cat => {
            const cnt = H0.filter((o: any) => o.cat === cat).length;
            const kIcon = cat === 'religious' ? 'holy' : cat === 'war' ? 'siege' : 'capital';
            return `<label><input type="checkbox" data-her="${cat}" ${herCat[cat] ? 'checked' : ''}>${SVG(kIcon, COL[cat], 14)}${CATN[cat]}<small>${cnt}</small></label>`;
        }).join('');
        h += `<details class="poi-group">
            <summary><input type="checkbox" data-pf="heritage" ${pf.heritage ? 'checked' : ''}>${SVG('capital', '#8a6a2e', 14)} 历史遗迹 <small>${H0.length}</small></summary>
            <div class="poi-subgrid">${hSub}</div>
        </details>`;
        return h;
    }

    G.PoiUI = { workProfile, naturalProfile, pinToMap, cityLinks, naturalLinks, workEffects, openWonder, openWork, openNatural, openWonderLists, closeCard, closeAll, renderLegendHtml, buildTimelineBar, STATE_LABEL, STATE_COLOR };
})(window as unknown as PoiUiScope);
