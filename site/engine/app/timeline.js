/* 历史时间线（第一阶段：文明点亮）
 * 第一次打开时请 Worker 推演整段历史（一次算完），之后拖动、播放只在页面里查表着色。
 * 界面：底部一条播放条（播放、年份、时间轴、倍速、图层）；编年史以字幕浮在地图上；图例为左下小卡；文明脉络为可展开的抽屉。
 * 时间轴非均匀：史前与部落时期压缩在最左一小段，从第一批城邦起占满其余宽度，播放每秒前进一个世界月，三个倍速均按月刷新。
 * 着色：陆地底图褪成灰度（保留山体明暗），历史图层用色相分明的配色，相邻文明 / 宗教保证不同色。 */
(function (G) {
    'use strict';
    const $ = id => document.getElementById(id);
    const INF = 1e8;
    // 发展阶段配色：部落与酋邦为浅褐（不抢眼），城邦以后每个阶段一个分明的色相
    const STAGE_COL = [null, [222, 214, 186], [204, 190, 148], [240, 168, 52], [221, 78, 58], [158, 44, 122], [88, 76, 172], [36, 126, 192], [24, 150, 118]];
    const STAGE_GENERIC = ['游群采集', '农业村落', '酋邦', '城邦', '王国', '古典帝国', '封建', '集权', '当代'];
    const FARMER = [214, 206, 182];
    let ideaSel = -1; // 思潮图层：选中一条思潮时，只看它的传播（接纳 / 未接纳）
    const ideaAt = (k, r) => H.ideaA ? H.ideaA[k * (H.nR + 1) + r] : 1e9;
    const ideasOf = (r, y) => { const out = []; if (!H.ideas)
        return out; H.ideas.forEach((I, k) => { if (I.born !== null && ideaAt(k, r) <= y)
        out.push(k); }); return out; };
    const KIND_COL = { eraCrisis: '#7a3b2e', hegemony: '#b8860b', imperium: '#b8860b', imperialFall: '#7a3b2e', subjugate: '#8a6d1f', apoikia: '#1f6f8b', looseForm: '#8a6a4a', looseRise: '#b07a3a', looseJoin: '#8a6a4a', islandSettle: '#1f6f8b', islandAnnex: '#1f6f8b', alliance: '#2f6f8f', allianceJoin: '#2f6f8f', allianceLeave: '#6b7d86', allianceEnd: '#6b7d86', fortStatus: '#8a5a00', holyWarStart: '#9e4c36', holyWarWon: '#9e4c36', holyWarFail: '#795b5b', heresy: '#7b3f8c', heresyMajor: '#7b3f8c', heresyEnd: '#8a7a8e', heresyRevive: '#8a7a8e', faithEnd: '#7a3b2e', seeMove: '#5a4a9a', seeReturn: '#5a4a9a', seeVacant: '#8a7a8e', headTransfer: '#5a4a9a', investiture: '#6b3fa0', idea: '#c08a00', adopt: '#b9a26a', settle: '#8a5a00', theocracy: '#6b3fa0', vassal: '#8a6d2f', vassalFree: '#5d7d3a', vassalAnnex: '#7b3b2a', colonyCity: '#1f6f8b', nwLane: '#1f6f8b', cradle: '#2f7d4f', city: '#e0a030', kingdom: '#d54e3a', empire: '#9e2c7a', fall: '#555', civ: '#3b6ea8', stage: '#9aa3ab', religion: '#7a4fa0', found: '#b07a3a', ruin: '#7a6a58', plague: '#3d3d3d', milestone: '#c08a00', leader: '#c08a00', unify: '#d54e3a', annex: '#7b3b2a', sack: '#b03030', nomad: '#8a5a00', split: '#6a4c93', dynasty: '#4a6fa5', house: '#4a6fa5', restore: '#2e8b57', capital: '#888', secede: '#3b6ea8', rise: '#3b6ea8', revolt: '#c0392b', suppress: '#7f8c8d', rebelState: '#d35400', overthrow: '#8e1b1b', coup: '#5d6d7e', revolution: '#b03a2e', disaster: '#9a7d0a', depop: '#6b4a3a', prosper: '#5a7d3a', provRedraw: '#8a6d2f', provSplit: '#8a6d2f', transfer: '#8a6d2f', migrate: '#8a5a00', convert: '#7a4fa0', organize: '#4a6fa5', fromState: '#4a6fa5', provSecede: '#d35400', crown: '#9e2c7a', uncrown: '#6d4c63', regal: '#d54e3a', wane: '#7d6b5a', decay: '#8c6d46', defeat: '#a04030', perish: '#444', wonderStart: '#c8942e', wonderDone: '#b8831d', wonderHurt: '#a64d36', wonderRuin: '#7a6852', wonderRebuild: '#c8942e', wonderConvert: '#8459a8', wonderLegend: '#9c7e4e', wonderRediscover: '#3f7c74', wonderList: '#c48f22', workStart: '#3d7488', workDone: '#2d687d', workExtend: '#3d7488', workDecay: '#8a7355', workBreach: '#b03a2e', workAbandon: '#7a6c5d', workRebuild: '#2e7d5b' };
    const ROAD_STYLE = { trunk: ['rgba(133,90,52,.62)', 1.35], regional: ['rgba(130,91,56,.44)', 1], local: ['rgba(129,98,68,.34)', .75] };
    const SERIF = '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "Noto Serif CJK SC", "SimSun", serif';
    const SANS_UI = '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
    const PRE = 0.12; // 史前在时间轴上所占的宽度
    const SPEEDS = [1, 3, 10];
    const dateLabel = time => G.HistoryDate.label(time);
    const shortDate = time => G.HistoryDate.shortLabel(time);
    const durationLabel = span => { const m = Math.max(0, Math.round(span * 12)); return `${Math.floor(m / 12)} 年${m % 12 ? ` ${m % 12} 个月` : ''}`; };
    let stateMonths = new Uint32Array(0);
    // Index changes once; months with only marching armies reuse the static map.
    function indexStateMonths() {
        const marks = new Uint32Array(Math.ceil(H.E * 12) + 13);
        const mark = time => { const m = G.HistoryDate.index(time); if (m >= 0 && m < marks.length)
            marks[m] = 1; };
        for (const name of ['own', 'cultLog', 'relLog', 'provLog'])
            for (const time of H[name]?.year || [])
                mark(time);
        for (const time of H.Y || [])
            mark(time);
        for (const time of H.ideaA || [])
            mark(time);
        for (const e of H.events || [])
            if (e.campaign === undefined)
                mark(e.time);
        for (const c of H.cities || []) {
            mark(c.founded);
            if (c.ruined != null)
                mark(c.ruined);
            for (const n of c.names || [])
                mark(n[0]);
        }
        for (const r of H.roads || []) {
            mark(r.year);
            mark(r.founded);
        }
        for (const f of H.forts || []) {
            mark(f.year);
            for (const s of f.statusLog || [])
                mark(s[0]);
        }
        for (const p of H.polities || []) {
            mark(p.born);
            for (const row of p.community || []) mark(row.year);
            if (p.died != null)
                mark(p.died);
            for (const key of ['names', 'caps', 'lieges', 'gov', 'rulingCulture'])
                for (const x of p[key] || [])
                    mark(x[0]);
        }
        for (let i = 1; i < marks.length; i++)
            marks[i] += marks[i - 1];
        stateMonths = marks;
    }
    const stateRevision = time => stateMonths[Math.max(0, Math.min(stateMonths.length - 1, G.HistoryDate.index(time)))] || 0;
    let app = null, H = null, hFor = null, loading = null, on = false, saved = null;
    let year = 0, layer = 'state', playing = false, speed = 1, lastT = 0, monthClock = 0, raf = 0, dirty = true, Y0 = 1000, lastEv = null;
    let fortDots = [], wonderDots = [], tlWorkCache = null, feedCatFilter = '';
    let diplomacy;
    function fortAt(sx, sy) { let best = null, bd = 11; for (const d of fortDots) {
        const distance = Math.hypot(sx - d.x, sy - d.y);
        if (distance < bd) {
            bd = distance;
            best = d.fort;
        }
    } if (best)
        return best; const hit = fortDots.find(d => d.labelBox && sx >= d.labelBox[0] && sy >= d.labelBox[1] && sx <= d.labelBox[2] && sy <= d.labelBox[3]); return hit ? hit.fort : null; }
    let ov = null, col = null, key = null, labels = [], shownYear = -1, shownLayer = '';
    let civPal = [], ancPal = [], relPal = [];
    // 放大时只描视口附近的界线段（每段整段保留，一次描边，虚线与半透明效果不变）
    let segBox = null;
    function culledEdges(P, map, k) {
        if (!P || !P.segs || !segBox)
            return P;
        const v = map.view, s = v.s, W = map.W, x0 = -v.x / s - k * W, y0 = -v.y / s, x1 = (map.vw - v.x) / s - k * W, y1 = (map.vh - v.y) / s;
        if (x1 - x0 >= W * 0.45)
            return P;
        const mx = (x1 - x0) * 0.06, my = (y1 - y0) * 0.06, views = P.views || (P.views = []);
        for (const w of views)
            if (w.x0 <= x0 - mx && w.x1 >= x1 + mx && w.y0 <= y0 - my && w.y1 >= y1 + my)
                return w.p;
        const px = (x1 - x0) * 0.35, py = (y1 - y0) * 0.35, w = { x0: x0 - px, y0: y0 - py, x1: x1 + px, y1: y1 + py, p: new Path2D() };
        for (const q of P.segs) {
            const b = 4 * q;
            if (segBox[b] <= w.x1 && segBox[b + 2] >= w.x0 && segBox[b + 1] <= w.y1 && segBox[b + 3] >= w.y0)
                w.p.addPath(segPath[q]);
        }
        views.unshift(w);
        if (views.length > 3)
            views.pop();
        return w.p;
    }
    let rkey = null, vasN = {}, vasEdgePath = null, provEdgePath = null, stripe = null, pkey = null, segPath = [], edgePath = null, ovCtx = null, img = null, buf = null, pxOff = null, pxList = null, pxBox = null, prevCol = null; // 全分辨率区块编号图着色 + 矢量界线
    let djCard = null, djPath = null, djMemo = null, fvas = null, fvEdgePath = null; // 法理头衔卡：{ t }；单国视角下与本国同显的附庸区块
    let relCard = null; // 宗教卡：{ f }
    let provCard = null, provPath = null, provCount = 0; // 省份卡：{ r: 点到的区块, v: 正在看的省 }
    let regionLabelPoints = new Map();
    let focusP = -1, focusLin = null, focusLinOn = true, ghostPath = null, capEvents = [], polN = null, ownedN = null, focusPeak = null, polCap = null, showCities = true, roadPaths = [], roadCache = { n: -1 }, cityOrder = null, cityOrderYear = -1, dots = [], cityByRegion = null, cardCity = -1;
    // ---------- 非均匀时间轴 ----------
    const endTime = () => H.E + 11 / 12;
    const tOf = y => !H ? 0 : y <= Y0 ? (y / Y0) * PRE : PRE + (y - Y0) / (endTime() - Y0) * (1 - PRE);
    const yOf = t => !H ? 0 : t <= PRE ? t / PRE * Y0 : Y0 + (t - PRE) / (1 - PRE) * (endTime() - Y0);
    // 深层只在其独立记账区间内回放，沿用地表时间轴的拖动、播放与键盘入口。
    const deep = () => on && G.DeepMap?.layer;
    const seekYear = t => deep() ? G.DeepMap.yearAt(t) : Math.floor(yOf(t));
    function syncAtlas() {
        if (!on || !H || hFor !== app.data) return;
        setPlaying(false);
        const d = deep();
        if (d) {
            G.Person?.hide();
            G.MilitaryMap?.hide();
            G.PowerRank?.hide();
            clearDetails();
            toggleDrawer(false);
            $('tlRiver').hidden = true;
            pulses = [];
        }
        G.DeepMap.historyMode(!!d);
        drawBand();
        setYear(d && year < G.DeepMap.startYear ? d.year : year, true);
    }
    const eraIdx = y => H.eraAt[Math.min(H.eraAt.length - 1, Math.max(0, Math.floor(y / H.eraStep)))];
    const eraName = y => { const e = eraIdx(y); return e <= 2 ? '史前 · 部落时代' : H.eraNames[e] || ''; };
    const UZ = el => (window.uiZoom ? window.uiZoom(el) : 1), rc0 = () => $('tlRowsCv');
    function init(a) {
        app = a;
        const bar = document.createElement('section');
        bar.className = 'card tl-bar';
        bar.id = 'timeline';
        bar.hidden = true;
        bar.innerHTML = `
      <div class="tl-main">
        <button class="tl-play" id="tlPlay" title="播放 / 暂停（空格）"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></button>
        <div class="tl-year"><b id="tlYear">第 0 年 · 1 月</b><span id="tlEra"></span></div>
        <div class="tl-track" id="tlTrack"><canvas id="tlBand"></canvas><i class="tl-life" id="tlLife" hidden></i><div class="tl-plife" id="tlPLife" hidden></div><canvas class="tl-ticks" id="tlTicks"></canvas><i class="tl-thumb" id="tlThumb"></i></div>
      </div>
      <div class="tl-tools">
        <div class="tl-seg" id="tlLayer"><button data-l="state" class="on" title="国家疆域的历史">国家</button><button data-l="alliance" title="查看当月的同盟、成员与共同对手">同盟</button><button data-l="prov" title="省份疆域的历史">省份</button><button data-l="dejure" title="法理疆域的历史">法理</button><button data-l="sys" title="行政制度的历史">制度</button><button data-l="army" title="军制的历史（仅历史视角）">军制</button><button data-l="stage" title="思潮传播（仅历史视角）">思潮</button><button data-l="pop" title="人口分布的历史">人口</button><button data-l="culture" title="文明影响范围的历史">文明</button><button data-l="religion" title="宗教影响范围的历史">宗教</button></div>
        <span class="tl-gap"></span>
        <button class="tl-chip" id="tlSpeed" title="1×：每秒前进 1 个月；一年分为 12 个月">1×</button>
        <button class="tl-chip tl-pre" id="tlPrefix" title="关闭国号前缀：后唐帝国显示为唐帝国、东法兰克王国显示为法兰克王国（人文图同步）">去前缀</button>
        <i class="tl-div"></i>
        <button class="tl-chip tl-ico" id="tlPowerBtn" title="综合国力排行：当年各国的经济、人口、军力、疆域与文治"><svg viewBox="0 0 24 24"><path d="M4 20h16M6 20v-6M10 20V9M14 20v-8M18 20V5"/></svg>国力</button>
        <button class="tl-chip tl-ico" id="tlWar" title="战事簿：当月战斗与历代战役记录"><svg viewBox="0 0 24 24"><path d="M5 19 19 5M19 19 5 5M4 15l5 5M20 15l-5 5"/></svg>战事</button>
        <button class="tl-chip tl-ico" id="tlRiverBtn" title="世系河流图：各国按时间排开，分裂处分叉、吞并处汇流"><svg viewBox="0 0 24 24"><path d="M3 6c5 0 6 4 9 4s4-3 9-3M3 12c4 0 6-2 9-2s5 4 9 4M3 18c5 0 6-3 9-3s4 2 9 2"/></svg>世系</button>
        <button class="tl-chip tl-ico" id="tlPeople" title="已保存人物与人生轨迹"><svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.8 3.6-5.8 7-5.8s6.2 2 7 5.8"/></svg>人物</button>
        <button class="tl-chip tl-ico" id="tlRows" title="文明脉络"><svg viewBox="0 0 24 24"><path d="M4 7h16M4 12h10M4 17h13"/></svg>脉络</button>
        <button class="tl-chip tl-ico" id="tlMagic" title="查看历代魔潮与各地收成、人口变化" aria-label="魔潮纪事" aria-controls="tlFeedAll" aria-expanded="false" hidden><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 14 7 19 9 14 11 12 16 10 11 5 9 10 7Z M2 19q2.5-3 5 0t5 0 5 0 5 0"/></svg>魔潮纪事</button>
        <button class="tl-chip tl-ico" id="tlWonders" title="世界奇观榜：历代评定与天下奇观名录"><svg viewBox="0 0 24 24"><path d="M12 3 21 12 12 21 3 12Z"/></svg>奇观榜</button>
        <button class="tl-icon" id="tlClose" title="退出历史视角，回到现在的人文地图"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      </div>
      <div class="tl-loading" id="tlLoading" hidden><span id="tlLoadText">正在推演历史…</span><div class="bar"><i id="tlLoadBar"></i></div></div>`;
        document.body.appendChild(bar);
        const cap = document.createElement('div');
        cap.className = 'tl-caption';
        cap.id = 'tlTicker';
        cap.hidden = true;
        document.body.appendChild(cap);
        const leg = document.createElement('div');
        leg.className = 'card tl-legend';
        leg.id = 'tlLegend';
        leg.hidden = true;
        document.body.appendChild(leg);
        const dr = document.createElement('section');
        dr.className = 'card tl-drawer';
        dr.id = 'tlDrawer';
        dr.hidden = true;
        dr.innerHTML = `<header><b>文明脉络</b><small>每行一个文明，色段为它进入各阶段的年代；点一行跳到那里</small><button class="tl-icon" id="tlDrawerX" title="收起"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></button></header><div class="tl-rows"><canvas id="tlRowsCv"></canvas></div>`;
        document.body.appendChild(dr);
        const cc = document.createElement('section');
        cc.className = 'card tl-city';
        cc.id = 'tlCity';
        cc.hidden = true;
        document.body.appendChild(cc);
        const pc = document.createElement('section');
        pc.className = 'card tl-city tl-prov';
        pc.id = 'tlProv';
        pc.hidden = true;
        document.body.appendChild(pc);
        pc.addEventListener('click', e => {
            const b = e.target.closest('[data-act],[data-focus],[data-pv],[data-year]');
            if (!b || !provCard)
                return;
            if (b.dataset.focus !== undefined) {
                setFocus(+b.dataset.focus);
                return;
            }
            if (b.dataset.pv !== undefined) {
                provCard.v = +b.dataset.pv;
                setPlaying(false);
                setYear(+b.dataset.y);
                return;
            } // 看另一个省（含已撤销的），并跳到它存在的年份
            if (b.dataset.year !== undefined && b.dataset.act === undefined) {
                setPlaying(false);
                setYear(+b.dataset.year);
                return;
            }
            if (b.dataset.act === 'person') {
                setPlaying(false);
                G.Person.open({ kind: 'province', id: provCard.v, year });
                return;
            }
            const X = H.provinces[provCard.v], a = b.dataset.act;
            if (a === 'x') {
                closeProv();
                app.map.draw();
            }
            else if (a === 'made' && X)
                setYear(X.created);
            else if (a === 'gone' && X)
                setYear(X.abolished - 1);
            else if (a === 'fly') {
                const S = X ? provRegionsAt(provCard.v, Math.max(X.created, Math.min(year, (X.abolished ?? H.E + 1) - 1))) : [];
                const k = S[0] || provCard.r;
                app.map.flyTo(H.cx[k], H.cy[k], Math.max(3, app.map.zoomRel()));
            }
        });
        const dc = document.createElement('section');
        dc.className = 'card tl-city tl-prov tl-dj';
        dc.id = 'tlDj';
        dc.hidden = true;
        document.body.appendChild(dc);
        dc.addEventListener('click', e => {
            const b = e.target.closest('[data-act],[data-focus],[data-dj],[data-year]');
            if (!b || !djCard)
                return;
            const X = H.dejure.titles[djCard.t];
            if (b.dataset.dj !== undefined) {
                openDj(+b.dataset.dj);
                return;
            }
            if (b.dataset.focus !== undefined) {
                const p = +b.dataset.focus;
                closeDj();
                const lb = document.querySelector('#tlLayer [data-l=state]');
                if (lb)
                    lb.click();
                setFocus(p);
                return;
            } // 看一个国家：回到国家图的单国视角
            if (b.dataset.year !== undefined && b.dataset.act === undefined) {
                setPlaying(false);
                setYear(+b.dataset.year);
                return;
            }
            const a = b.dataset.act;
            if (a === 'x') {
                closeDj();
                renderLegend();
                app.map.draw();
            }
            else if (a === 'made') {
                setPlaying(false);
                setYear(X.created);
            }
            else if (a === 'gone' && X.destroyed != null) {
                setPlaying(false);
                setYear(X.destroyed - 1 / 12);
            }
            else if (a === 'fly') {
                const y0 = djLive(X, year) ? year : X.created, [d0, h0] = djRegionsAt(djCard.t, y0), k = X.cap > 0 ? X.cap : d0[0] || h0[0];
                if (k)
                    app.map.flyTo(H.cx[k], H.cy[k], Math.max(1.6, Math.min(app.map.zoomRel(), 2.5)));
            }
        });
        dc.addEventListener('toggle', e => onFoldToggle(e), true);
        const rlc = document.createElement('section');
        rlc.className = 'card tl-city tl-prov tl-dj tl-rel';
        rlc.id = 'tlRel';
        rlc.hidden = true;
        document.body.appendChild(rlc);
        rlc.addEventListener('toggle', e => onFoldToggle(e), true);
        rlc.addEventListener('click', e => {
            const b = e.target.closest('[data-plife],[data-act],[data-focus],[data-rel],[data-year]');
            if (!b || !relCard)
                return;
            const F = H.religions[relCard.f];
            if (b.dataset.plife !== undefined) {
                e.stopPropagation();
                return togglePontiffLife(+b.dataset.plife);
            }
            if (b.dataset.rel !== undefined) {
                openRel(+b.dataset.rel);
                return;
            }
            if (b.dataset.focus !== undefined) {
                const p = +b.dataset.focus;
                closeRel();
                const lb = document.querySelector('#tlLayer [data-l=state]');
                if (lb)
                    lb.click();
                setFocus(p);
                return;
            }
            if (b.dataset.year !== undefined && b.dataset.act === undefined) {
                setPlaying(false);
                setYear(+b.dataset.year);
                return;
            }
            const a = b.dataset.act;
            if (a === 'x') {
                closeRel();
                renderLegend();
                app.map.draw();
            }
            else if (a === 'made') {
                setPlaying(false);
                setYear(F.founded);
            }
            else if (a === 'gone' && F.extinct != null) {
                setPlaying(false);
                setYear(F.extinct - 1 / 12);
            }
            else if (a === 'fly' && F.origin)
                app.map.flyTo(H.cx[F.origin], H.cy[F.origin], Math.max(2, Math.min(app.map.zoomRel(), 3)));
        });
        const fc = document.createElement('section');
        fc.className = 'card tl-focus';
        fc.id = 'tlFocus';
        fc.hidden = true;
        document.body.appendChild(fc);
        fc.addEventListener('click', e => {
            const sm = e.target.closest('.tf-dyn > summary');
            if (sm) {
                sm.parentElement.dataset.touched = '1';
                return;
            }
            const b = e.target.closest('[data-life],[data-act],[data-focus],[data-dj],[data-year]');
            if (!b)
                return;
            const q = H.polities[focusP];
            if (b.dataset.dj !== undefined) {
                const t = +b.dataset.dj, lb = document.querySelector('#tlLayer [data-l=dejure]');
                if (lb && layer !== 'dejure')
                    lb.click();
                openDj(t);
                return;
            } // 本国持有的法理头衔：切到法理图看它
            if (b.dataset.life !== undefined) {
                e.stopPropagation();
                return showRulerLife(+b.dataset.life);
            }
            if (b.dataset.focus !== undefined)
                return setFocus(+b.dataset.focus);
            if (b.dataset.year !== undefined) {
                setPlaying(false);
                setYear(+b.dataset.year);
                return;
            }
            const a = b.dataset.act;
            if (a === 'x')
                clearFocus();
            else if (a === 'play') {
                setYear(q.born);
                setPlaying(true);
            }
            else if (a === 'peak')
                setYear(focusPeak.year);
            else if (a === 'fly') {
                const c = capAt(focusP, Math.min(Math.max(year, q.born), lifeEnd(focusP)));
                if (c)
                    app.map.flyTo(H.cx[c[2]], H.cy[c[2]], 2.5);
            }
        });
        for (const x of [cc, pc, fc])
            x.addEventListener('toggle', onFoldToggle, true);
        fc.addEventListener('scroll', e => { if (e.target.classList && e.target.classList.contains('tf-fade'))
            fadeEnd(e.target); }, true);
        fc.addEventListener('change', e => { if (e.target.id === 'tlLinOn') {
            focusLinOn = e.target.checked;
            focusLin = lineageOf(focusP);
            dirty = true;
            app.map.draw();
        } });
        leg.addEventListener('click', e => {
            if (e.target.closest('[data-unfocus]')) return clearFocus();
            const pact = e.target.closest('[data-pact]');
            if (pact) {
                setPlaying(false);
                if (pact.dataset.year != null) setYear(+pact.dataset.year);
                G.Timeline.setLayer('alliance');
                if (pact.dataset.pact) showAlliance(+pact.dataset.pact);
                return;
            }
            if (e.target.closest('[data-legmin]')) {
            legMin = !$('tlLegend').classList.contains('min');
            try {
                localStorage.setItem('terrain-tlleg-min', legMin ? '1' : '0');
            }
            catch (er) { /* */ }
            renderLegend();
            return;
        } if (e.target.closest('[data-legmore]')) {
            legMore = !legMore;
            renderLegend();
            return;
        } const id = e.target.closest('[data-idea]'); if (id) {
            const k = +id.dataset.idea;
            ideaSel = ideaSel === k ? -1 : k;
            dirty = true;
            renderLegend();
            app.map.draw();
            return;
        } const dj = e.target.closest('[data-dj]'); if (dj) {
            openDj(+dj.dataset.dj);
            renderLegend();
            return;
        } const rp = e.target.closest('[data-relpick]'); if (rp) {
            const f = +rp.dataset.relpick;
            if (relCard && relCard.f === f) {
                closeRel();
                renderLegend();
                app.map.draw();
            }
            else
                openRel(f);
            return;
        } const b = e.target.closest('[data-focus]'); if (b)
            setFocus(+b.dataset.focus); });
        document.addEventListener('keydown', ev => { if (on && ev.key === 'Escape' && focusP >= 0)
            clearFocus();
        else if (on && ev.key === 'Escape' && djCard) {
            closeDj();
            app.map.draw();
        }
        else if (on && ev.key === 'Escape' && relCard) {
            closeRel();
            renderLegend();
            app.map.draw();
        } });
        cc.addEventListener('click', e => {
            const sg = e.target.closest('[data-siege]');
            if (sg) {
                setPlaying(false);
                G.MilitaryMap?.openCampaign(sg.dataset.siege);
                return;
            }
            const b = e.target.closest('[data-act],[data-focus],[data-year]');
            if (!b)
                return;
            const c = H.cities[cardCity];
            if (!c)
                return;
            if (b.dataset.year !== undefined && b.dataset.act === undefined) {
                setPlaying(false);
                setYear(+b.dataset.year);
                return;
            }
            if (b.dataset.focus !== undefined) {
                setFocus(+b.dataset.focus);
                return;
            }
            if (b.dataset.act === 'person') {
                setPlaying(false);
                G.Person.open({ kind: 'city', id: cardCity, year });
                return;
            }
            if (b.dataset.act === 'fort') {
                const fort = (H.forts || []).find(f => f.id === b.dataset.fort);
                if (fort)
                    G.City.openFort(fort, year);
            }
            else if (b.dataset.act === 'x') {
                cc.hidden = true;
                cardCity = -1;
                app.map.draw();
            }
            else if (b.dataset.act === 'found')
                setYear(c.founded);
            else if (b.dataset.act === 'peak')
                setYear(c.peakYear);
            else if (b.dataset.act === 'ruin')
                setYear(c.ruined);
            else if (b.dataset.act === 'fly')
                app.map.flyTo(c.x, c.y, 8);
        });
        leg.addEventListener('change', e => { if (e.target.id === 'tlMilitaryToggle') {
            G.MilitaryMap?.setEnabled(e.target.checked);
            return;
        } if (e.target.id === 'tlCityToggle') {
            showCities = e.target.checked;
            renderLegend();
            app.map.draw();
        } });
        $('tlPlay').onclick = () => setPlaying(!playing);
        $('tlClose').onclick = close;
        $('tlRows').onclick = () => toggleDrawer();
        $('tlMagic').onclick = () => {
            if (magicFeed)
                return toggleFeedAll(false);
            clearDetails();
            toggleFeedAll(true, true);
        };
        $('tlWonders').onclick = () => { if (G.PoiUI) G.PoiUI.openWonderLists(app); };
        $('tlPeople').onclick = () => G.Person.list();
        $('tlWar').onclick = () => { if (G.MilitaryMap?.open)
            G.MilitaryMap.hide();
        else
            G.MilitaryMap?.openLog('month'); };
        $('tlRiverBtn').onclick = () => toggleRiver();
        $('tlPowerBtn').onclick = () => G.PowerRank && G.PowerRank.toggle();
        if (G.PowerRank)
            G.PowerRank.init({ get H() { return H; }, get year() { return year; }, get focus() { return focusP; }, regPopAt, ownerAt, countryOf, isRebel, capAt, stageAt, alive, popAt, liegeAt, realmAt, polName, dateLabel, snapshotAt: humanSnapshotAt, setFocus: p => setFocus(p), closeOthers: () => { if (feedAllOpen)
                    toggleFeedAll(false); toggleRiver(false); } });
        const rv = document.createElement('section');
        rv.className = 'card tl-river';
        rv.id = 'tlRiver';
        rv.hidden = true;
        rv.innerHTML = `<header><b>世系河流图</b><small>河宽为当时所占世界陆地的份额；同一国统的改朝换代连成一条河，分裂者紧挨母国分出，被吞并者以弧线汇入吞并者，虚线为复国。点一条河进入单国视角</small><button class="tl-icon" id="tlRiverX" title="关闭"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header><div class="tl-river-body"><canvas id="tlRiverCv"></canvas><div class="tl-river-tip" id="tlRiverTip" hidden></div></div>`;
        document.body.appendChild(rv);
        $('tlRiverX').onclick = () => toggleRiver(false);
        const rcv = $('tlRiverCv');
        rcv.addEventListener('mousemove', ev => riverHover(ev));
        rcv.addEventListener('mouseleave', () => { $('tlRiverTip').hidden = true; });
        rcv.addEventListener('click', ev => riverClick(ev));
        new ResizeObserver(() => { if (!rv.hidden) {
            RIV.cache = null;
            drawRiver();
        } }).observe(rv);
        $('tlDrawerX').onclick = () => toggleDrawer(false);
        $('tlLayer').onclick = e => {
            const b = e.target.closest('[data-l]');
            if (!b) return;
            layer = b.dataset.l;
            if (layer !== 'prov') closeProv();
            if (layer !== 'dejure') closeDj();
            if (layer !== 'religion') closeRel();
            feedCatFilter = '';
            feedAllSig = '';
            if (H) {
                renderFeed();
                if (focusP >= 0) renderFocusLive();
            }
            $('tlLayer').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
            app.onHistoryLayer?.(layer);
            dirty = true;
            renderLegend();
            app.map.draw();
            app.renderTipPanel?.();
            $('tip').hidden = true;
        };
        $('tlPrefix').onclick = () => app.setNoPrefix && app.setNoPrefix(!app.noPrefix);
        $('tlSpeed').onclick = () => { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; $('tlSpeed').textContent = speed + '×'; };
        cap.onclick = ev => { if (ev.target.closest('[data-all]'))
            return toggleFeedAll(true); const b = ev.target.closest('[data-e]'); if (b)
            focusEvent(capEvents[+b.dataset.e]); };
        const fa = document.createElement('section');
        fa.className = 'card tl-feedall';
        fa.id = 'tlFeedAll';
        fa.hidden = true;
        document.body.appendChild(fa);
        fa.addEventListener('keydown', ev => {
            if (magicFeed && ev.target.matches('[data-e]') && (ev.key === 'Enter' || ev.key === ' ')) {
                ev.preventDefault();
                ev.stopPropagation();
                ev.target.click();
            }
        });
        fa.addEventListener('click', ev => { if (ev.target.closest('[data-x]'))
            return toggleFeedAll(false);
            const filter=ev.target.closest('[data-arcane-filter]'), page=ev.target.closest('[data-arcane-page]');
            if (magicFeed && (filter || page)) {
                if (filter) magicFilter=filter.dataset.arcaneFilter;
                magicPage=page ? +page.dataset.arcanePage : 0;
                feedAllSig='';
                renderFeedAll();
                return;
            }
            const cf = ev.target.closest('[data-cat]');
            if (cf) {
                feedCatFilter = feedCatFilter === cf.dataset.cat ? '' : cf.dataset.cat;
                feedAllSig = '';
                renderFeedAll();
                return;
            }
            const b = ev.target.closest('[data-e]'); if (b) {
            if (magicFeed) {
                toggleFeedAll(false);
                focusEvent(H.events[+b.dataset.e]);
                return;
            }
            fa.querySelectorAll('li.on').forEach(x => x.classList.remove('on'));
            b.classList.add('on');
            faLock = true;
            try {
                focusEvent(capEvents[+b.dataset.e]);
            }
            finally {
                faLock = false;
            }
        } });
        document.addEventListener('keydown', ev => { if (on && feedAllOpen && ev.key === 'Escape')
            toggleFeedAll(false); });
        // 拖动时间轴（按非均匀刻度换算年份）
        const track = $('tlTrack');
        const marks = $('tlTicks');
        let dragBox, pendingSeek=0, targetYear;
        const seek = () => { pendingSeek=0; setYear(targetYear); };
        const move = ev => {
            targetYear = seekYear(Math.max(0, Math.min(1,(ev.clientX-dragBox.left)/dragBox.width)));
            if (!pendingSeek) pendingSeek=requestAnimationFrame(seek);
        };
        const end = ev => {
            if (!dragBox) return;
            if (ev.type==='pointerup') move(ev);
            if (pendingSeek) { cancelAnimationFrame(pendingSeek); seek(); }
            dragBox=null;
            track.onpointermove=null;
        };
        track.addEventListener('pointerdown', ev => {
            if (!H || dragBox) return;
            setPlaying(false);
            const e=ev.target===marks && tickAt(ev);
            if (e) { focusEvent(e); return; }
            dragBox=track.getBoundingClientRect();
            track.setPointerCapture(ev.pointerId);
            move(ev);
            track.onpointermove=move;
        });
        track.addEventListener('pointerup', end);
        track.addEventListener('lostpointercapture', end);
        track.addEventListener('pointercancel', end);
        marks.onpointermove = ev => {
            const e=tickAt(ev);
            marks.title=e ? dateLabel(e.time)+' · '+unpre(e.text) : '';
            marks.style.cursor=e?'pointer':'';
        };
        const rc = $('tlRowsCv');
        rc.addEventListener('mousemove', ev => { const row = rowAt(ev); rc.title = row ? rowTitle(row) : ''; rc.style.cursor = row ? 'pointer' : ''; });
        rc.addEventListener('click', ev => { const row = rowAt(ev); if (!row)
            return; const r = rc.getBoundingClientRect(), z = UZ(rc), x = (ev.clientX - r.left) / z; setYear(Math.floor(x > NAME_W ? yOf((x - NAME_W) / (r.width / z - NAME_W - 8)) : (row.start || 0))); if (row.x)
            app.map.flyTo(row.x, row.y, 3); });
        document.addEventListener('keydown', ev => { if (!on || !H || ev.defaultPrevented || ev.target.closest('input,textarea,select,button'))
            return; if (ev.code === 'Space') {
            ev.preventDefault();
            setPlaying(!playing);
        } if (ev.key === 'ArrowRight')
            setYear(deep() ? year + 1 : seekYear(Math.min(1, tOf(year) + 0.005))); if (ev.key === 'ArrowLeft')
            setYear(deep() ? year - 1 : seekYear(Math.max(0, tOf(year) - 0.005))); });
        const sync = () => { const root = document.documentElement.style; root.setProperty('--tlh', (bar.hidden ? 0 : bar.offsetHeight) + 'px'); root.setProperty('--tld', (dr.hidden ? 0 : dr.offsetHeight + 10) + 'px'); };
        const ro = new ResizeObserver(() => { sync(); if (on) {
            drawBand();
            drawRows();
        } });
        ro.observe(bar);
        ro.observe(dr);
        app.drawHistory = drawOverlay;
        app.drawHistoryTop = drawTop;
        app.drawHistoryDynamic = drawDynamic;
    }
    function toggleDrawer(force) { const dr = $('tlDrawer'); dr.hidden = force === undefined ? !dr.hidden : !force; $('tlRows').classList.toggle('on', !dr.hidden); if (!dr.hidden)
        drawRows(); }
    // ---------- 打开 / 关闭 ----------
    async function open() {
        if (!app.data || app.data.info?.hasHistory === false)
            return;
        if (!on && app.onHistory)
            app.onHistory(true);
        if (!on && app.historyLayerFor) {
            const l = app.historyLayerFor();
            if (l && l !== layer && document.querySelector(`#tlLayer [data-l=${l}]`)) {
                layer = l;
                $('tlLayer').querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.l === l));
                dirty = true;
            }
        } // 当前人文专题图进入它自己的历史视角
        on = true;
        if (app.historyShore) app.map.setSurfaceMaskEnabled(true);
        $('timeline').hidden = false;
        document.body.classList.add('tl-on');
        const btn = document.querySelector('[data-tool=history]');
        if (btn)
            btn.classList.add('on');
        // 时间线期间：底图换成地形，隐藏现代国界、城市与道路（它们属于“现在”）
        if (!saved) {
            saved = { tab: app.tab, geo: app.topics.geo, aux: { grid: app.aux.grid, polar: app.aux.polar, landform: app.aux.landform, borders: app.aux.borders, cities: app.aux.cities, roads: app.aux.roads, nominal: app.aux.nominal, gray: app.aux.gray } };
            app.tab = 'geo';
            app.topics.geo = 'terrain';
            Object.assign(app.aux, { grid: false, polar: false, landform: false, borders: false, cities: false, roads: false, nominal: false, gray: true }); // 地形改为灰度渲染
            app.ui && app.ui.refresh();
        }
        if (!H || hFor !== app.data) {
            $('tlMagic').hidden = true;
            $('tlLoading').hidden = false;
            $('tlLoadText').textContent = '正在推演历史…';
            $('tlLoadBar').style.width = '5%';
            const d = app.data, job = loading = loading || app.call('history', {});
            let m;
            try {
                m = await job;
            }
            catch (error) {
                if (loading === job)
                    loading = null;
                if (error.name !== 'AbortError' && on && app.data === d)
                    $('tlLoadText').textContent = '历史加载失败，请关闭后重试';
                return;
            }
            if (loading === job)
                loading = null;
            if (!on || app.data !== d)
                return;
            if (!m || !m.data) {
                $('tlLoadText').textContent = '历史推演失败，请重新推演世界后再试';
                return;
            }
            H = m.data;
            app.history = H;
            hFor = d;
            prepare();
            year = 0;
        }
        $('tlLoading').hidden = true;
        $('tlLegend').hidden = false;
        prefixChanged();
        renderLegend();
        if (deep()) syncAtlas();
        else {
            drawBand();
            setYear(year, true);
        }
    }
    function cancelLoading() {
        if (!loading)
            return;
        const job = loading;
        loading = null;
        app.cancelHistory(job.requestId);
        $('tlLoadText').textContent = '历史加载已取消，请重新打开历史地图';
    }
    function close(keepTab) {
        cancelLoading();
        on = false;
        G.DeepMap.historyMode(false);
        setPlaying(false);
        G.Person?.hide();
        G.MilitaryMap?.hide();
        G.PowerRank?.hide();
        if (feedAllOpen)
            toggleFeedAll(false);
        for (const id of ['timeline', 'tlTicker', 'tlLegend', 'tlDrawer', 'tlCity', 'tlProv', 'tlDj', 'tlFocus', 'tlFeedAll'])
            $(id).hidden = true;
        provCard = null;
        provPath = null;
        djCard = null;
        djPath = null;
        djMemo = null;
        pulses = [];
        $('tlRiver').hidden = true;
        cardCity = -1;
        focusP = -1;
        ghostPath = null;
        document.body.classList.remove('tl-on');
        if (app.historyShore) app.map.setSurfaceMaskEnabled(false);
        app.onHistory && app.onHistory(false);
        const root = document.documentElement.style;
        root.setProperty('--tlh', '0px');
        root.setProperty('--tld', '0px');
        const b = document.querySelector('[data-tool=history]');
        if (b)
            b.classList.remove('on');
        if (saved) {
            app.tab = keepTab === true ? saved.tab : 'human';
            app.topics.geo = saved.geo;
            Object.assign(app.aux, saved.aux);
            saved = null;
            app.ui && app.ui.refresh();
        } // 历史是人文图的视角：回到现在时落在同一张人文专题图上
        app.map.draw();
    }
    const toggle = () => on ? close() : open();
    function reset() { if (on)
        close(true); G.PowerRank?.reset(); G.MilitaryMap?.reset(); G.Person && G.Person.reset(); app.history = null; H = null; ticks=[]; capEvents=[]; magicEvents=[]; ideaSel=-1; diplomacy = null; hFor = null; loading = null; ov = null; }
    function progress(m) { if (!on)
        return; $('tlLoadText').textContent = '正在推演历史 · ' + m.stage; $('tlLoadBar').style.width = Math.round(m.f * 100) + '%'; }
    // ---------- 配色：相邻者不同色 ----------
    function historyColors(adjacency, fixedColors) {
        const order = Array.from(adjacency.keys()).sort((a, b) => adjacency[b].size - adjacency[a].size || a - b);
        return G.Render.assignCountryColors(adjacency, order, fixedColors);
    }
    function buildPalettes() {
        const nC = H.civs.length, nA = H.ancient.length, nRel = H.religions.length;
        const cAdj = Array.from({ length: nC + nA }, () => new Set()), rAdj = Array.from({ length: nRel }, () => new Set());
        const nodeC = r => H.civ[r] >= 0 ? H.civ[r] : -1, nodeA = r => H.ancientOf[r] >= 0 ? nC + H.ancientOf[r] : -1;
        const link = (S, a, b) => { if (a >= 0 && b >= 0 && a !== b) {
            S[a].add(b);
            S[b].add(a);
        } };
        const W = H.W, Hh = H.H, reg = H.regionOf, seen = new Set();
        for (let y = 0; y < Hh; y++)
            for (let x = 0; x < W; x++) {
                const a = reg[y * W + x];
                if (!a)
                    continue;
                for (const b of [reg[y * W + (x + 1) % W], y + 1 < Hh ? reg[(y + 1) * W + x] : 0]) {
                    if (!b || b === a)
                        continue;
                    const k = a < b ? a * 65536 + b : b * 65536 + a;
                    if (seen.has(k))
                        continue;
                    seen.add(k);
                    link(cAdj, nodeC(a), nodeC(b));
                    link(cAdj, nodeA(a), nodeC(b));
                    link(cAdj, nodeC(a), nodeA(b));
                    link(cAdj, nodeA(a), nodeA(b));
                    for (const fa of [H.rel[a], H.relPrev[a]])
                        for (const fb of [H.rel[b], H.relPrev[b]])
                            link(rAdj, fa, fb);
                }
            }
        for (let r = 1; r <= H.nR; r++)
            link(cAdj, nodeA(r), nodeC(r)); // 古文明与继承它故地的文明前后相接，也要分得开
        const cp = historyColors(cAdj);
        civPal = cp.slice(0, nC);
        ancPal = cp.slice(nC);
        const fixed = H.religions.map(r => r.color?.map(v => Math.round(v * 0.8 + 255 * 0.2)));
        relPal = historyColors(rAdj, fixed);
    }
    const civColor = c => civPal[c] || [180, 170, 150];
    const ancColor = a => ancPal[a] || [160, 130, 100];
    const relColor = f => relPal[f] || [150, 130, 170];
    // ---------- 数据准备 ----------
    let rows = [], NAME_W = 120;
    function prepare() {
        // 当代编辑可单独改国色。按政权身份映射到已生成的历史快照，选年无需重新配色。
        const edited = new Map();
        for (const country of app.data.countries) {
            const p = H.polities[country.fromHistory];
            if (p && country.color && p.color.some((v, i) => v !== country.color[i]))
                edited.set(p.colorIdentity, country.color);
        }
        if (edited.size) for (const p of H.polities) {
            const color = edited.get(p.colorIdentity);
            if (color) p.color = color;
        }
        regionLabelPoints = new Map();
        ov = document.createElement('canvas');
        ov.width = H.FW;
        ov.height = H.FH;
        ovCtx = ov.getContext('2d');
        img = ovCtx.createImageData(H.FW, H.FH);
        buf = new Uint32Array(img.data.buffer);
        col = new Uint32Array(H.nR + 1);
        key = new Int32Array(H.nR + 1);
        prevCol = new Uint32Array(H.nR + 1).fill(1);
        stripe = new Uint8Array(H.nR + 1);
        fvas = new Uint8Array(H.nR + 1);
        pkey = new Int32Array(H.nR + 1);
        prepGradient();
        // 每个区块的像素表与外框：换年份时只重涂变了颜色的区块
        {
            const F = H.shoreRegions?.length ? H.regionF.slice() : H.regionF, n = H.nR + 1, cnt = new Int32Array(n + 1);
            for (let i=0;i<(H.shoreRegions?.length || 0);i+=2) F[H.shoreRegions[i]]=H.shoreRegions[i+1];
            for (let i = 0; i < F.length; i++)
                cnt[F[i]]++;
            pxOff = new Int32Array(n + 1);
            for (let r = 1; r <= n; r++)
                pxOff[r] = pxOff[r - 1] + cnt[r - 1];
            const at = pxOff.slice();
            pxList = new Int32Array(F.length);
            for (let i = 0; i < F.length; i++)
                pxList[at[F[i]]++] = i;
            pxBox = new Int32Array(n * 4);
            for (let r = 0; r < n; r++) {
                pxBox[4 * r] = 1e9;
                pxBox[4 * r + 1] = 1e9;
                pxBox[4 * r + 2] = -1;
                pxBox[4 * r + 3] = -1;
            }
            for (let i = 0; i < F.length; i++) {
                const r = F[i], y = (i / H.FW) | 0, x = i - y * H.FW, b = 4 * r;
                if (x < pxBox[b])
                    pxBox[b] = x;
                if (y < pxBox[b + 1])
                    pxBox[b + 1] = y;
                if (x > pxBox[b + 2])
                    pxBox[b + 2] = x;
                if (y > pxBox[b + 3])
                    pxBox[b + 3] = y;
            }
            const LF = H.landF;
            for (let i = pxOff[0]; i < pxOff[1]; i++) {
                const p = pxList[i];
                buf[p] = LF[p] ? VEIL : 0;
            }
        }
        const O = H.outline;
        segPath = new Array(O.segA.length);
        segBox = new Float32Array(4 * O.segA.length);
        for (let k = 0; k < O.segA.length; k++) {
            const a = O.segOff[k], b = O.segOff[k + 1], p = new Path2D();
            p.moveTo(O.segPts[a], O.segPts[a + 1]);
            let x0 = O.segPts[a], y0 = O.segPts[a + 1], x1 = x0, y1 = y0;
            for (let i = a + 2; i < b; i += 2) {
                const x = O.segPts[i], y = O.segPts[i + 1];
                p.lineTo(x, y);
                if (x < x0)
                    x0 = x;
                else if (x > x1)
                    x1 = x;
                if (y < y0)
                    y0 = y;
                else if (y > y1)
                    y1 = y;
            }
            app.map.lineWest = Math.min(app.map.lineWest, x0);
            app.map.lineEast = Math.max(app.map.lineEast, x1);
            segPath[k] = p;
            segBox[4 * k] = x0;
            segBox[4 * k + 1] = y0;
            segBox[4 * k + 2] = x1;
            segBox[4 * k + 3] = y1;
        }
        // 压缩的分界：整个世界进入城邦时代的那一年（之前只有摇篮里零星的城邦）
        Y0 = H.E * 0.4;
        for (let k = 0; k < H.eraAt.length; k++)
            if (H.eraAt[k] >= 3) {
                Y0 = k * H.eraStep;
                break;
            }
        Y0 = Math.max(200, Math.min(H.E * 0.6, Y0));
        buildPalettes();
        const bySite = [];
        for (const c of H.cities) if (c.idx >= 0) bySite[c.idx] = c;
        roadPaths = (H.roads || []).map(rd => roadPathEntry(rd, bySite));
        lanePaths = (H.lanes || []).map(ln => laneEntry(ln, bySite));
        laneDates = [...new Set(lanePaths.flatMap(ln => ln.spans.flat()).filter(Number.isFinite))].sort((a, b) => a - b);
        roadDates = [...new Set(roadPaths.flatMap(rd => [rd.year, rd.until]).filter(Number.isFinite))].sort((a, b) => a - b);
        laneCache = { n: -1 };
        roadCache = { n: -1 };
        cityOrder = null;
        cityOrderYear = -1;
        holySet = null;
        cityByRegion = new Map();
        (H.cities || []).forEach((c, i) => { if (!c.r)
            return; if (!cityByRegion.has(c.r))
            cityByRegion.set(c.r, []); cityByRegion.get(c.r).push(i); });
        rows = [];
        H.ancient.forEach((a, i) => { const cr = H.cradles[a.cradle]; rows.push({ kind: 'ancient', i, name: a.name, species:a.species, type: a.typeLabel, lib: a.lib, ages: a.ages, end: a.fall, start: a.ages[1] || 0, x: cr.x, y: cr.y, color: ancColor(i), stageNames: a.stageNames, succ: a.successor }); });
        H.civs.forEach((c, i) => rows.push({ kind: 'civ', i, name: c.name, species:c.species, type: c.typeLabel, lib: c.lib, ages: c.ages, end: H.E, start: c.start || 0, x: c.hx, y: c.hy, color: civColor(i), stageNames: c.stageNames, titles: c.titles }));
        rows.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'ancient' ? -1 : 1) || a.start - b.start);
        diplomacy = G.HistoryAlliances.create(H.alliances, (p, y) => capAt(p, y)[2], kmR);
        const isMajor = e => e.major !== undefined ? e.major : e.kind !== 'stage' || (e.stage >= 4 && e.stage <= 5);
        capEvents = H.events.filter(e => isMajor(e) || e.allianceId != null);
        magicEvents = [];
        H.events.forEach((e, i) => { if (e.magic || e.arcane) magicEvents.push(i); });
        $('tlMagic').hidden = !magicEvents.length;
        indexStateMonths();
        polN = new Int32Array(H.polities.length);
        ownedN = new Int32Array(H.polities.length);
        polCap = new Int32Array(H.polities.length);
        ticks=H.events.filter(isMajor);
        tickWidth=0;
        dirty = true;
    }
    const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    // ---------- 地名沿革：省与城在某年的叫法（[年份, 名字, 缘由, 当时的主人]） ----------
    const eraOf = (L, y, d) => { if (!L || !L.length)
        return d; let n = L[0][1]; for (const x of L) {
        if (x[0] > y)
            break;
        n = x[1];
    } return n; };
    const cityName = (i, y) => { const c = H.cities[i]; return c ? eraOf(c.names, y, c.name) : ''; };
    const provName = (v, y) => { const X = H.provinces[v]; return X ? eraOf(X.names, y, X.name) : ''; };
    const cultureDef = id => id >= 0 ? H.civs[id] : id <= -2 ? H.ancient[-2 - id] : null;
    const cultureOwner = c => H.human.species.find(s => s.id === c.species).label;
    function cultureName(id) {
        const c = cultureDef(id);
        if (!c) return '尚未形成文化';
        return H.human.species.length > 1 ? cultureOwner(c) + ' · ' + c.name : c.name;
    }
    const rulingCultureAt = (q, y) => eraOf(q.rulingCulture, y, -1);
    function rulingCultureText(p, y) {
        const q = H.polities[p];
        if (y < q.born)
            return '尚未建国';
        if (q.died !== null && q.died !== undefined && y > q.died)
            return '已亡';
        const c = cultureDef(rulingCultureAt(q, y));
        return c ? cultureName(rulingCultureAt(q, y)) + (c.lib ? ' · ' + c.lib : '') : '尚未形成';
    }
    const NM_WHY = { found: '建城', alien: '异族入主，改名', rename: '更名', restore: '恢复旧名', reform: '改制更名', establish: '初置', split: '析置', splitPop: '人丁繁盛，析置', 'from-state': '以国为省', redraw: '重划新设' };
    const AB_WHY = { empty: '土地尽失，八十年无人收复', redraw: '新主重划疆界', reform: '改行今制，并入今省' };
    // 浅纸色薄纱（让褪色后的地形更亮）直接合进着色：颜色叠在薄纱之上
    const VA = .46, VC = [250, 248, 240];
    const overVeil = (rgb, a) => { const ao = a + VA * (1 - a); return pack([0, 1, 2].map(k => (rgb[k] * a + VC[k] * VA * (1 - a)) / ao), ao); };
    const pack = (rgb, a) => ((Math.round(a * 255) & 255) << 24 | (rgb[2] & 255) << 16 | (rgb[1] & 255) << 8 | (rgb[0] & 255)) >>> 0;
    const VEIL = pack(VC, VA);
    const mix = (c, w, t) => [c[0] + (w[0] - c[0]) * t, c[1] + (w[1] - c[1]) * t, c[2] + (w[2] - c[2]) * t];
    const mapColor = p => mix(H.polities[p].color, VC, .135);
    // ---------- 查表：某区块在某年的状态 ----------
    function stageAt(r, y) { const NN = H.nR + 1, Y = H.Y; let s = 0; for (let k = 1; k <= 8; k++)
        if (Y[k * NN + r] <= y)
            s = k;
        else
            break; return s; }
    // 文化与宗教：按推演的变动记录查当年的值与“传入至今多久”（用于辐射圈的浓淡）
    function logAt(L, r, y) { let lo = L.off[r], hi = L.off[r + 1] - 1, v = -1, since = 0; while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (L.year[m] <= y) {
            v = L.val[m];
            since = L.year[m];
            lo = m + 1;
        }
        else
            hi = m - 1;
    } LOG_SINCE = since; return v; }
    let LOG_SINCE = 0;
    function cultureAt(r, y, s) {
        if (s < 1)
            return null;
        return logAt(H.cultLog, r, y);
    }
    function religionAt(r, y, cu) {
        if (cu === null)
            return null;
        return logAt(H.relLog, r, y);
    }
    const cuColor = cu => cu >= 0 ? civColor(cu) : cu <= -2 ? ancColor(-2 - cu) : FARMER;
    // ---------- 国家 ----------
    function ownerAt(r, y) { const O = H.own, a = O.off[r], b = O.off[r + 1]; let lo = a, hi = b - 1, o = -1; while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (O.year[m] <= y) {
            o = O.owner[m];
            lo = m + 1;
        }
        else
            hi = m - 1;
    } return o; }
    const OCC_YEARS = 30; // 易手三十年内、尚未设省的土地画作“新占领”
    function ownSince(r, y) { const O = H.own, a = O.off[r], b = O.off[r + 1]; let lo = a, hi = b - 1, t = -Infinity; while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (O.year[m] <= y) {
            t = O.year[m];
            lo = m + 1;
        }
        else
            hi = m - 1;
    } return t; } // 本区块落入现主人之手的年份
    function capAt(p, y) { const cs = H.polities[p].caps; let c = cs[0]; for (const x of cs) {
        if (x[0] > y)
            break;
        c = x;
    } return c; } // [year, city, region]
    const provAt = (r, y) => H.provLog ? logAt(H.provLog, r, y) : -1;
    function regionAtPoint(x, y) {
        const gx = ((Math.floor(x) % H.FW) + H.FW) % H.FW, gy = Math.floor(y);
        if (gy < 0 || gy >= H.FH) return 0;
        const f = app.historyShore ? app.historyShore(x,y) : gy*H.FW+gx;
        return f>=0 ? H.regionF[f] : 0;
    }
    const orgAt = (p, y) => { const o = H.polities[p].org; return o !== null && o !== undefined && y >= o; };
    function liegeAt(p, y) { return G.AdminSys.liegeAt(H.polities[p], y); }
    // 纸页卡头的插画角饰：城市、废墟、关堡、国家
    function vig(el, kind) { el.classList.add('has-vig'); el.style.setProperty('--vig', `url("${new URL(`app/ui/vig-${kind}.webp`, location.href).href}")`); }
    const countryName = p => polName(p, year, Math.max(1, ownedN[p]));
    const rivalColor = group => group.color[0] > group.color[1] + 15 ? [97, 145, 184] : [208, 116, 100];
    function showAlliance(id) {
        const group = diplomacy.at(year).active.find(a => a.id === id);
        if (!group) return;
        const map = app.map, seats = group.members.map(p => capAt(p, year)[2]);
        const origin = H.cx[seats[0]];
        // 在接缝两侧的都城也要同时落入画面。
        const xs = seats.map(r => H.cx[r] - Math.round((H.cx[r] - origin) / map.W) * map.W);
        const ys = seats.map(r => H.cy[r]);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        const scale = Math.min(map.vw * .42 / (x1 - x0 + 25), map.vh * .44 / (y1 - y0 + 25));
        setFocus(group.members[0], false);
        map.flyTo((x0 + x1) / 2, (y0 + y1) / 2, Math.max(1, Math.min(9, scale / map.fitScale())));
    }
    function realmAt(p, y) { let x = p; for (let g = 0; g < 8; g++) {
        const l = liegeAt(x, y);
        if (l < 0 || l === x)
            break;
        x = l;
    } return x; }
    // 行政制度：某国某年的统治方式（行政制 / 封建制 / 游牧制……），取自推演的政府组织沿革
    function govAt(p, y) { let entry = null; for (const g of H.polities[p].gov) {
        if (g[0] > y)
            break;
        entry = g;
    } return entry; }
    function sysAt(p, y) { const A = G.AdminSys; if (!A)
        return 'feudal'; if (isRebel(p, y))
        return 'rebel'; return A.mapClassAt(H.polities[p], y); }
    function govLabelAt(p, y) { const g = govAt(p, y); return g ? g[1] : ''; }
    // 制度图（参考 CK3 的政体地图）：一种制度一种颜色，不再按国家微调深浅——同制度的国家连成一片，国与国之间只靠国界区分；
    // 附庸沿用本国制度色（略浅），与宗主之间用虚线；部落酋邦与松散政体由中心向外渐淡、不画碎界
    const sysColor = cl => mix(G.AdminSys.COL[cl], [255, 255, 255], 0.3);
    let sysTally = null, armyTally = null, popTally = null;
    // ---------- 人口历史：各区块的城乡合计人口曲线；分档按「现在」定一把尺子，过去沿用同一把——越往前越浅，到现在正好对上人口分布图 ----------
    const POP_LUT = [[246, 241, 232], [244, 223, 180], [242, 180, 106], [224, 122, 70], [184, 64, 60], [110, 29, 60]]; // 与现在的人口分布图同一套色带
    const POP_BIN = ['人烟稀少', '人口稀疏', '人口中等', '人口稠密', '人口密集'];
    // 细采样的末个点位于终年，最后一段可能不足十年。
    function populationSample(values, id, year) {
        if (!values)
            return 0;
        const n = H.popN, offset = id * n;
        const disasters=H.human?.peoples?.disasters;
        if (disasters?.length) {
            const r=values===H.cityPop ? H.cities[id]?.r : id;
            for (const z of disasters) if (z.r===r) {
                if (year>=z.year && year<(z.reopened ?? Infinity)) return 0;
                // 灾变从当年生效。上一个十年采样不能提前降为空城。
                if (year<z.year && year>z.year-H.popStep) return values[offset+Math.max(0,z.year/H.popStep-1)];
            }
        }
        if (n === 1 || year >= H.E)
            return values[offset + n - 1];
        const y = Math.max(0, year), left = Math.min(n - 2, Math.floor(y / H.popStep));
        const from = left * H.popStep, to = left === n - 2 ? H.E : from + H.popStep;
        const f = (y - from) / (to - from);
        return values[offset + left] * (1 - f) + values[offset + left + 1] * f;
    }
    const regPopAt = (r, y) => populationSample(H.regionPop, r, y);
    // 人口账本里的非常之死（战乱、破城、饥荒、瘟疫、民变）：按年份排好，取一段时间、一片地方的合计
    let popNowV = null, popNowH = null;
    const popNow = () => { if (popNowH !== H) {
        popNowH = H;
        popNowV = 0;
        for (let r = 1; r <= H.nR; r++)
            popNowV += regPopAt(r, H.E);
    } return popNowV; };
    const SHOCK_NAME = { war: '战乱', sack: '破城', famine: '饥荒', plague: '瘟疫', revolt: '民变', persecution:'迫害', genocide:'种族灭绝', magic:'魔灾' };
    function shocksIn(regs, y0, y1) {
        const S = H.human && H.human.shocks, out = new Float64Array(S ? S.causes.length : 0);
        if (!S || !S.year.length)
            return [];
        let lo = 0, hi = S.year.length;
        while (lo < hi) {
            const m = (lo + hi) >> 1;
            if (S.year[m] <= y0)
                lo = m + 1;
            else
                hi = m;
        }
        const one = typeof regs === 'number';
        for (let i = lo; i < S.year.length && S.year[i] <= y1; i++)
            if (one ? S.region[i] === regs : regs.has(S.region[i]))
                out[S.cause[i]] += S.dead[i];
        return S.causes.map((k, c) => ({ k, name: SHOCK_NAME[k] || k, n: out[c] })).filter(x => x.n >= 1).sort((a, b) => b.n - a.n);
    }
    const fmtHead = n => n >= 1e8 ? (n / 1e8).toFixed(1).replace(/\.0$/, '') + ' 亿' : n >= 1e6 ? Math.round(n / 1e4) + ' 万' : n >= 1e4 ? (n / 1e4).toFixed(1).replace(/\.0$/, '') + ' 万' : n >= 1000 ? Math.round(n / 1000) + ' 千' : Math.max(1, Math.round(n / 100)) * 100 + ' 人'; // 与编年史同一种说法
    const shockText = L => L.map(x => `${x.name}${x.k === 'sack' ? '死伤' : '死者'}约 ${fmtHead(x.n)}`).join('、');
    let popScaleCache = null;
    function popScale() {
        if (popScaleCache && popScaleCache.H === H)
            return popScaleCache;
        const list = [];
        let tot = 0;
        for (let r = 1; r <= H.nR; r++) {
            const ar = H.area[r], p = regPopAt(r, H.E);
            if (ar > 0 && p > 0) {
                list.push([p / ar, ar]);
                tot += ar;
            }
        }
        list.sort((a, b) => a[0] - b[0]);
        const Q = [0.1, 0.35, 0.65, 0.9, 0.995], v = [];
        let acc = 0, k = 0;
        for (const [d, ar] of list) {
            acc += ar;
            while (k < Q.length && acc >= tot * Q[k]) {
                v.push(d);
                k++;
            }
        }
        const hi0 = list.length ? list[list.length - 1][0] : 1;
        while (v.length < 5)
            v.push(hi0);
        const breaks = v.slice(0, 4);
        for (let i = 2; i < 4; i++)
            breaks[i] = Math.max(breaks[i], breaks[i - 1] * 1.5); // 上面几档至少相差一半：与现在的人口图同一规则
        return popScaleCache = { H, breaks, high: Math.max(v[4], breaks[3] * 1.8) };
    }
    function popPos(d) {
        if (!(d > 0))
            return 0;
        const { breaks: c, high } = popScale();
        let i = 0;
        while (i < c.length && (i === 0 ? d > c[i] : d >= c[i]))
            i++;
        const lo = i ? c[i - 1] : 0, hi = i < c.length ? c[i] : high;
        return i + (hi > lo ? (lo > 0 ? Math.max(0, Math.min(1, Math.log(d / lo) / Math.log(hi / lo))) : Math.max(0, Math.min(1, (d - lo) / (hi - lo)))) : 0.5);
    }
    function popColor(ps) { const i = Math.max(0, Math.min(4, Math.floor(ps))), f = Math.max(0, Math.min(1, ps - i)), a = POP_LUT[i], b = POP_LUT[i + 1]; return [0, 1, 2].map(k => Math.round(a[k] + (b[k] - a[k]) * f)); }
    const fmtDen = n => n === 0 ? '0' : n < 0.001 ? n.toPrecision(2) : String(Number(n.toPrecision(3)));
    function popRange(i, unit = true) { const c = popScale().breaks.map(fmtDen); return (i === 0 ? `≤ ${c[0]}` : i === 4 ? `≥ ${c[3]}` : `${c[i - 1]}–${c[i]}`) + (unit ? ' 人/km²' : ''); }
    const isRebel = (p, y) => { const q = H.polities[p]; return !!q.rtype && y >= q.rebelSince && (q.rebelUntil === null || q.rebelUntil === undefined || y < q.rebelUntil); };
    const countryOf = (p, y) => { if (!isRebel(p, y))
        return p; let target = H.polities[p].rebelTargets[0][1]; for (const [at, to] of H.polities[p].rebelTargets) {
        if (at > y)
            break;
        target = to;
    } return target; };
    const belongsTo = (owner, p, y) => owner === p || (owner >= 0 && !isRebel(p, y) && countryOf(owner, y) === p);
    // 单国视角：当年仍奉本国（或本国统）为宗主的附庸——一同显示；一旦脱离就不再算
    const focusVassal = (owner, y) => { if (focusP < 0 || owner < 0 || isRebel(owner, y))
        return false; let x = countryOf(owner, y); for (let g = 0; g < 8; g++) {
        const l = liegeAt(x, y);
        if (l < 0 || l === x)
            return false;
        if (focusLin.has(l))
            return true;
        x = l;
    } return false; };
    const inFocus = (owner, y) => focusP < 0 || (owner >= 0 && (focusLin.has(owner) || (!isRebel(focusP, y) && focusLin.has(countryOf(owner, y)))));
    const nomadQ = q => q.nomad !== undefined ? !!q.nomad : q.type === 'pastoral'; // 游牧是政权自身的生计（文明类型只是倾向）；旧存档无此字段时按文明类型
    // 帝号是法理名分：称帝以后即为帝国，与当下疆土大小无关（旧存档没有帝统记录时，按旧规则看规模）
    function empAt(q, y, n, cs, p) { const L = q.emp; if (L === undefined)
        return n >= H.EMPN && cs >= 5 && liegeAt(p, y) < 0; if (!L)
        return false; for (let i = 0; i < L.length; i += 2)
        if (y >= L[i] && (L[i + 1] === null || L[i + 1] === undefined || y < L[i + 1]))
            return true; return false; }
    // 关闭前缀：后唐帝国 → 唐帝国、东法兰克王国 → 法兰克王国。国名、编年史、图例、世系图一并换；按国号本名整词替换
    let preRe = null, preFor = null;
    function buildPre() {
        preFor = H;
        const m = new Map();
        H.polities.forEach(q => { for (const [, short, bare] of q.names)
            if (bare && bare !== short && short)
                m.set(short, bare); });
        ((app.data && app.data.countries) || []).forEach(k => { const s0 = k._s0 || k.short; if (k.bare && s0 && k.bare !== s0)
            m.set(s0, k.bare); });
        const keys = [...m.keys()].sort((a, b) => b.length - a.length).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        preRe = keys.length ? { re: new RegExp(keys.join('|'), 'g'), map: m } : null;
    }
    function unpre(s) { if (!s || !app.noPrefix || !H)
        return s; if (preFor !== H)
        buildPre(); return preRe ? String(s).replace(preRe.re, x => preRe.map.get(x) || x) : s; }
    function polNameEntry(p, y) { const L = H.polities[p].names; let entry = L[0]; for (const x of L) {
        if (x[0] > y)
            break;
        entry = x;
    } return entry; }
    function polTitlesAt(p, y) { const L = H.polities[p].titlesLog; let titles = L[0][1]; for (const x of L) {
        if (x[0] > y)
            break;
        titles = x[1];
    } return titles; }
    function polName(p, y, n) { return unpre(polName0(p, y, n)); }
    // 松散政体：looseUntil 起出现城邑、诸部归一，成为有都城的国家
    const looseAtY = (q, y) => q.creationCurrent && y >= q.creationCurrent.year ? q.creationCurrent.loose : q.loose && !(q.looseUntil !== undefined && q.looseUntil !== null && y >= q.looseUntil) ? q.loose : null;
    function polName0(p, y, n) {
        const q = H.polities[p];
        if (q.creationCurrent && y >= q.creationCurrent.year)
            return q.creationCurrent.name;
        const short = polNameEntry(p, y)[1], T = polTitlesAt(p, y);
        if (isRebel(p, y))
            return q.rebelName;
        {
            const lo = looseAtY(q, y);
            if (lo === 'tribal' || lo === 'primitive')
                return short + (T[lo] || (lo === 'tribal' ? '部落联盟' : '诸部'));
        }
        if (q.republic)
            return short + T.republic;
        if (q.theo !== undefined && q.theo !== null && y >= q.theo)
            return short + T.theo;
        const c = capAt(p, y), cs = c ? stageAt(c[2], y) : 3;
        const f = empAt(q, y, n, cs, p) ? 'empire' : nomadQ(q) && !(q.settled !== undefined && q.settled !== null && y >= q.settled) ? (cs >= 3 || looseAtY(q, y) === 'nomadic' ? 'nomad' : 'chief') : n <= 2 && cs <= 3 ? 'city' : liegeAt(p, y) >= 0 && cs >= 3 && n > 2 && T.vassal ? 'vassal' : cs <= 2 ? 'chief' : 'kingdom';
        if (f === 'kingdom' && T.duchy && !(q.king !== undefined && q.king !== null && y >= q.king))
            return short + T.duchy;
        if (f === 'empire' && T.nomadEmpire && nomadQ(q) && !(q.settled !== undefined && q.settled !== null && y >= q.settled))
            return short + T.nomadEmpire;
        return short + T[f];
    } // 国号与统治文化都取所选年份；附庸不称帝
    // ---------- 法理 ----------
    const djNameAt = (X, y) => G.HistoryDejure.nameAt ? G.HistoryDejure.nameAt(X, y, false, !!app.noPrefix) : (app.noPrefix && X.bare ? X.bare + X.suffix : X.name); // 分治后旧帝国的余部称“西×”
    const djName = X => djNameAt(X, year);
    function djEventText(e) {
        const DJ = H.dejure, T = DJ.titles, y = e.y, nm = t => t >= 0 && T[t] ? djNameAt(T[t], y) : '', root = t => t >= 0 && T[t] ? (app.noPrefix && T[t].bare ? T[t].bare + T[t].suffix : T[t].name) : '', who = (p, yy) => p >= 0 && H.polities[p] ? polName(p, yy, Math.max(1, ownedN[p])) : '';
        let t = '';
        switch (e.kind) {
            case 'kingdom':
                t = `${who(e.p, e.y)}立${nm(e.t)}`;
                break;
            case 'empire':
                t = e.why === 'partition' ? `${root(e.host)}东西分治：${who(e.p, e.y)}据有的一半另立为${nm(e.t)}，法理上同出一统` : e.why === 'successor' ? `${who(e.p, e.y)}称帝，立${nm(e.t)}——立在${nm(e.host)}的旧法理上，法理上仍属${nm(e.host)}` : `${who(e.p, e.y)}称帝，立${nm(e.t)}，诸王国的法理归于帝国`;
                break;
            case 'claim':
                t = e.renovatio ? `${who(e.p, e.y)}光复整个法统，重登${root(e.t)}帝位` : e.restore ? `${who(e.p, e.y)}重建${nm(e.t)}的法统` : `${who(e.p, e.y)}承继${nm(e.t)}`;
                break;
            case 'usurp':
                t = `${who(e.p, e.y)}篡夺${nm(e.t)}`;
                break;
            case 'elect':
                t = e.q >= 0 ? `诸邦改奉${who(e.p, e.y)}为${nm(e.t)}的共主` : `诸邦推${who(e.p, e.y)}为${nm(e.t)}的共主`;
                break;
            case 'seize':
                t = e.foreign ? `${who(e.p, e.y)}入主帝都，承继${nm(e.t)}的宗主之位` : `${who(e.p, e.y)}据有帝都，成为${nm(e.t)}的宗主`;
                break;
            case 'khan':
                t = `${who(e.p, e.y)}号令草原诸部，登${nm(e.t)}大汗之位`;
                break;
            case 'reform':
                t = `${nm(e.t)}完成帝国改革：诸邦归于一统，由共主邦联转为大一统`;
                break;
            case 'reunify':
                t = `天下复归一统：${nm(e.t)}重光，分治的 ${e.n} 个帝国并回本统`;
                break;
            case 'drift':
                t = e.from >= 0 ? `${nm(e.from)}的 ${e.n} 片土地被洗入${nm(e.t)}` : `${e.n} 片无主之地归入${nm(e.t)}的法理`;
                break;
            case 'join':
                t = e.from >= 0 ? `${nm(e.t)}的法理由${nm(e.from)}转入${nm(e.e)}` : `${nm(e.t)}的法理并入${nm(e.e)}`;
                break;
            case 'fold':
                t = e.why === 'enclave' ? `${nm(e.from)}被${nm(e.t)}四面环抱，法理并入${nm(e.t)}` : `${nm(e.from)}式微，法理并入${nm(e.t)}`;
                break;
            case 'efold':
                t = `${nm(e.from)}久无承继，残存的法理并入${nm(e.t)}`;
                break;
            case 'detach':
                t = e.t >= 0 ? `${nm(e.from)}被割断的 ${e.n} 片法理并入${nm(e.t)}` : '';
                break;
            case 'secede':
                t = e.to >= 0 ? `${nm(e.t)}与${nm(e.e)}隔断，法理退回${nm(e.to)}` : `${nm(e.t)}与${nm(e.e)}隔断，脱离帝国法理`;
                break;
            case 'destroy':
                t = e.why === 'washed' ? `${nm(e.t)}的法理被洗尽` : e.why === 'lapse' ? `${nm(e.t)}久无承继，法统断绝` : e.why === 'empty' ? `${nm(e.t)}诸王国尽去，法统断绝` : '';
                break;
            case 'vacate':
                if (T[e.t] && T[e.t].rank === 'e')
                    t = `${nm(e.t)}帝位空缺`;
                break;
        }
        return t ? unpre(t) : '';
    }
    function djEvents(y, n) {
        const DJ = H.dejure, out = [];
        for (let i = DJ.events.length - 1; i >= 0 && out.length < n; i--) {
            const e = DJ.events[i];
            if (e.y > y)
                continue;
            if (e.y < y - 100)
                break;
            const t = djEventText(e);
            if (t)
                out.push({ y: e.y, text: t });
        }
        return out;
    }
    // ---------- 法理头衔卡：在法理图上点一片土地，右栏看它所属最高头衔的法理范围、持有者、下辖与沿革 ----------
    const FOCUS_LAYERS = new Set(['state', 'alliance', 'prov', 'sys', 'army']);
    const djLive = (X, y) => y >= X.created && (X.destroyed === null || X.destroyed === undefined || y < X.destroyed);
    function djIn(t, y) {
        if (!djCard || t < 0)
            return 0;
        if (!djMemo || djMemo.y !== y || djMemo.t !== djCard.t)
            djMemo = { y, t: djCard.t, m: new Map() };
        let v = djMemo.m.get(t);
        if (v !== undefined)
            return v;
        const DJ = H.dejure, HD = G.HistoryDejure;
        v = t === djCard.t ? 1 : DJ.titles[t].rank === 'e' && DJ.titles[djCard.t].rank === 'e' && HD.chainAt(DJ, t, y).includes(djCard.t) ? 2 : 0;
        djMemo.m.set(t, v);
        return v;
    }
    function djRegionsAt(t, y) {
        const DJ = H.dejure, HD = G.HistoryDejure, out = [[], []], memo = new Map();
        for (let r = 1; r <= H.nR; r++) {
            const x = HD.topAt(DJ, r, y);
            if (x < 0)
                continue;
            let m = memo.get(x);
            if (m === undefined)
                memo.set(x, m = x === t ? 1 : DJ.titles[x].rank === 'e' && DJ.titles[t].rank === 'e' && HD.chainAt(DJ, x, y).includes(t) ? 2 : 0);
            if (m)
                out[m - 1].push(r);
        }
        return out;
    }
    function openDj(t) {
        if (!H || !H.dejure || t < 0 || !H.dejure.titles[t])
            return closeDj();
        G.Person?.hide();
        $('tlCity').hidden = true;
        cardCity = -1;
        closeProv();
        if (focusP >= 0)
            clearFocus();
        djCard = { t };
        dirty = true;
        renderDjCard();
        app.map.draw();
    }
    function closeDj() { if (!djCard)
        return; djCard = null; djPath = null; djMemo = null; $('tlDj').hidden = true; dirty = true; }
    // ---------- 宗教卡：历史、现状、教义、信仰领袖、教区、异端 ----------
    function openRel(f) {
        if (!H || !H.religions[f])
            return closeRel();
        G.Person?.hide();
        $('tlCity').hidden = true;
        cardCity = -1;
        closeProv();
        closeDj();
        if (focusP >= 0)
            clearFocus();
        relCard = { f };
        dirty = true;
        renderRelCard();
        renderLegend();
        app.map.draw();
    }
    function closeRel() { if (!relCard)
        return; relCard = null; $('tlRel').hidden = true; dirty = true; }
    const relCtx = () => ({ H, esc, unpre, dateLabel, shortDate, ownerAt, countryOf, realmAt, capAt, provAt, provName, cityName, popAt, alive, djName: djNameAt,
        polName: (p, y, n) => polName(p, y, n || H.polities[p].peakN || 1), faithAt: (r, y) => { const s = stageAt(r, y); return religionAt(r, y, cultureAt(r, y, s)); } });
    function renderRelCard() {
        const el = $('tlRel');
        if (!relCard || !H || !G.ReligionCard) {
            el.hidden = true;
            return;
        }
        const F = H.religions[relCard.f];
        el.style.setProperty('--dj', relColor(relCard.f).join(','));
        el.innerHTML = G.ReligionCard.html(relCtx(), relCard.f, year);
        if (!foldOpen.has('rel:_init')) {
            foldOpen.add('rel:_init');
            foldOpen.add('rel:教义');
            foldOpen.add('rel:异端与教派');
            saveFold();
        }
        foldSubs(el, 'rel');
        sheetIn(el, 'rel' + relCard.f);
        vig(el, 'palace');
        el.hidden = false;
        void F;
        renderPontiffLife();
    }
    // 宗座的一生：属灵领袖在宗教卡里展开；由君主兼任的世俗领袖，转到那个国家看这位君主的一生
    let plifeMemo = null;
    function togglePontiffLife(k) {
        const CH = H.church && H.church[relCard.f], hd = CH && CH.heads[k];
        if (!hd)
            return;
        if (hd.polity !== undefined) {
            const p = hd.polity, R = H.polities[p].rulers || [];
            let i = -1;
            for (let j = 0; j < R.length; j++) {
                if (R[j][0] <= hd.from + 1e-6)
                    i = j;
                else
                    break;
            }
            closeRel();
            const lb = document.querySelector('#tlLayer [data-l=state]');
            if (lb)
                lb.click();
            setFocus(p);
            if (i < 0)
                return;
            showRulerLife(i);
            const rl = $('tlRulerLife');
            for (let d = rl && rl.closest('details'); d; d = d.parentElement && d.parentElement.closest('details'))
                d.open = true; // 君统一栏折叠时展开
            if (rl && !rl.hidden)
                rl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            return;
        }
        relCard.life = relCard.life === k ? null : k;
        renderRelCard();
        const el = $('tlPontiffLife');
        if (el && !el.hidden)
            el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    function renderPontiffLife() {
        const el = $('tlPontiffLife');
        if (!el || !relCard || relCard.life == null || !G.PontiffLife)
            return;
        const f = relCard.f, k = relCard.life;
        let L = plifeMemo && plifeMemo.H === H && plifeMemo.f === f && plifeMemo.k === k ? plifeMemo.L : null;
        if (!L) {
            L = G.PontiffLife.build(relCtx(), f, k);
            plifeMemo = { H, f, k, L };
        }
        if (!L) {
            relCard.life = null;
            return;
        }
        const GL = { birth: '生', youth: '学', vow: L.fate && /married/.test((H.religions[f].doctrines || {}).celibacy || '') ? '婚' : '誓', ordain: '铎', bishop: '牧', arch: '冠', elect: '位', see: '座', heresy: '异', war: '战', convert: '化', reign: '事',
            death: { reigning: '今', resign: '退', removed: '黜', last: '终' }[L.fate] || '卒' };
        const lo = H.religions[f].founded, hi = endTime();
        el.innerHTML = `<header><div><small>${esc(L.title)}生平 · ${esc(L.mark)}</small><b>${esc(L.who)}</b><span>${esc(L.faith)} · ${esc(L.electLabel)} · ${L.birth}—${L.death === null ? (L.alive ? '?' : '') : L.death} 年</span></div><button class="tl-icon" data-plife="${k}" title="收起"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
      <p class="tf-life-sum">${esc(L.summary)}</p>
      <ol class="tf-life-list">${L.events.map(e => `<li data-year="${Math.max(lo, Math.min(hi, e.year))}" class="k-${e.kind === 'elect' ? 'accession' : e.kind}"><i>${GL[e.kind] || '·'}</i><b>${G.HistoryDate.year(e.year)}<em>${e.month} 月</em></b><span>${esc(e.text)}</span></li>`).join('')}</ol>`;
        el.hidden = false;
        for (const b of el.parentElement.querySelectorAll('[data-plife]'))
            b.classList.toggle('on', +b.dataset.plife === k && !b.closest('#tlPontiffLife'));
    }
    function renderDjCard() {
        const el = $('tlDj');
        if (!djCard || !H || !H.dejure) {
            el.hidden = true;
            return;
        }
        const DJ = H.dejure, HD = G.HistoryDejure, T = DJ.titles, t = djCard.t, X = T[t], y = year, emp = X.rank === 'e';
        const gone = X.destroyed !== null && X.destroyed !== undefined ? X.destroyed : null, live = djLive(X, y);
        const yy = live ? y : y < X.created ? X.created : Math.max(X.created, gone - 1 / 12); // 不在世时看它最初 / 最后的样子
        const [dir, heir] = djRegionsAt(t, yy), all = dir.concat(heir);
        if (all.length) {
            const S = new Uint8Array(H.nR + 1);
            for (const r of all)
                S[r] = 1;
            const O = H.outline, p = new Path2D();
            for (let k = 0; k < O.segA.length; k++)
                if (S[O.segA[k]] !== S[O.segB[k]])
                    p.addPath(segPath[k]);
            djPath = { p, gone: !live };
        }
        else
            djPath = null;
        const nm = (k, at) => esc(djNameAt(T[k], at)), djl = (k, at) => `<a class="tl-link" data-dj="${k}" title="看这个头衔的法理">${nm(k, at)}</a>`;
        const plink = (p, at) => p >= 0 && H.polities[p] ? `<a class="tl-link" data-focus="${p}" title="单独看这个国家">${esc(polName(p, at, Math.max(1, countAt(p, at))))}</a>` : '—';
        const form = emp && HD.formAt ? HD.formAt(X, yy) : null, hd = live ? HD.holderAt(X, y) : -1;
        const kind = emp ? '法理帝国' + (form && HD.FORM_NAME[form] ? ' · ' + HD.FORM_NAME[form] : '') : '法理王国';
        const titleNow = djNameAt(X, yy), rootName = app.noPrefix && X.bare ? X.bare + X.suffix : X.name;
        // 当年法理之内的列国（按面积；附庸单列）
        const yc = live ? y : yy, m = new Map();
        let tot = 0, none = 0;
        for (const r of all) {
            const w = H.area[r] || 1;
            tot += w;
            const o = ownerAt(r, yc);
            if (o < 0) {
                none += w;
                continue;
            }
            const c = countryOf(o, yc);
            m.set(c, (m.get(c) || 0) + w);
        }
        const M = [...m].sort((a, b) => b[1] - a[1]), mx = Math.max(1e-9, ...M.map(x => x[1]));
        const hRealm = hd >= 0 ? realmAt(countryOf(hd, y), y) : -1;
        let held = 0;
        if (hRealm >= 0)
            for (const [c, w] of M)
                if (realmAt(c, yc) === hRealm)
                    held += w;
        const swatch = c => H.polities[c].color;
        const memHtml = M.length ? `<div class="tl-dj-mems">${M.slice(0, 8).map(([c, w]) => { const lg = liegeAt(c, yc); return `<a class="tl-dj-mem" data-focus="${c}" title="单独看这个国家"><i style="background:rgb(${swatch(c)})"></i><b>${esc(polName(c, yc, Math.max(1, countAt(c, yc))))}${c === hd || (hd >= 0 && countryOf(hd, y) === c) ? '<small>持有者</small>' : lg >= 0 && lg !== c ? '<small>附庸</small>' : ''}</b><span><s style="width:${(w / mx * 100).toFixed(1)}%;background:rgb(${swatch(c)})"></s></span><u>${pct(w, tot)}</u></a>`; }).join('')}${M.length > 8 ? `<p class="tl-none">另有 ${M.length - 8} 国</p>` : ''}${none > 0 ? `<p class="tl-none">无国家的部族之地 ${pct(none, tot)}</p>` : ''}</div>` : '<p class="tl-none">法理之内已没有国家。</p>';
        // 下辖王国、承继帝国、上层法统、所属帝国
        const kings = emp ? T.filter(K => K.rank === 'k' && djLive(K, yy) && HD.empAt(K, yy) === t) : [];
        const heirs = emp ? T.filter(C => C.rank === 'e' && C.id !== t && djLive(C, yy) && HD.parentAt(C, yy) === t) : [];
        const chain = emp ? HD.chainAt(DJ, t, yy).slice(1) : [], inEmp = !emp && HD.empAt(X, yy) >= 0 ? HD.empAt(X, yy) : -1;
        // 历代持有者（同一位连续的合并）
        const hs = [];
        for (const [a, p] of X.holders || []) {
            if (hs.length && hs[hs.length - 1][1] === p)
                continue;
            hs.push([a, p]);
        }
        const hEnd = k => k + 1 < hs.length ? hs[k + 1][0] : gone !== null ? gone : H.E + 1;
        const hsHtml = hs.length ? `<ol class="tl-names">${hs.slice(-16).map(([a, p], j, A) => { const k = hs.length - A.length + j; return `<li class="${y >= a && y < hEnd(k) ? 'cur' : ''}" data-year="${a}"><b>${shortDate(a)}</b><span>${p >= 0 && H.polities[p] ? esc(nameWhen(p, a)) : '<small>空缺</small>'}</span><small>${Math.max(1, Math.round(hEnd(k) - a))} 年</small></li>`; }).join('')}${hs.length > 16 ? `<li class="none">……更早还有 ${hs.length - 16} 任</li>` : ''}</ol>` : '<p class="tl-none">从未有人持有。</p>';
        // 法理变动：牵涉这个头衔的事
        const touch = e => e.t === t || e.from === t || e.e === t || e.host === t || e.to === t;
        const evs = [];
        for (const e of DJ.events)
            if (touch(e)) {
                const tx = djEventText(e);
                if (tx)
                    evs.push([e.y, tx]);
            }
        const evHtml = evs.length ? `<ol class="tl-names tl-dj-evs">${evs.slice(-30).map(([a, tx], j, A) => `<li class="${a <= y && (j + 1 >= A.length || A[j + 1][0] > y) ? 'cur' : ''}" data-year="${a}"><b>${shortDate(a)}</b><span>${esc(tx)}</span></li>`).join('')}${evs.length > 30 ? `<li class="none">……更早还有 ${evs.length - 30} 件</li>` : ''}</ol>` : '<p class="tl-none">没有记录。</p>';
        const aliases = [...new Set((X.alias || []).map(a => a[1]).filter(Boolean))];
        const vacSince = !live || hd >= 0 ? null : (() => { let s0 = X.created; for (const [a, p] of X.holders || []) {
            if (a > y)
                break;
            if (p < 0)
                s0 = a;
        } return s0; })();
        el.style.setProperty('--dj', (X.color || [180, 170, 150]).join(','));
        el.innerHTML = `<button class="tl-icon tl-city-x" data-act="x" title="关闭（Esc）"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <p class="tl-city-eyebrow"><i class="tl-dj-sw"></i>${kind}</p><h3>${esc(titleNow)}${!live ? `<small>${y < X.created ? '尚未创立' : '已消亡'}</small>` : hd < 0 ? '<small>空缺</small>' : ''}</h3>${titleNow !== rootName ? `<p class="tl-now">本名 ${esc(rootName)}</p>` : ''}
      <dl><div><dt>${dateLabel(y)}</dt><dd>${live ? `法理之地 ${dir.length} 片${heir.length ? ` · 连同承继帝国 ${all.length} 片` : ''}` : y < X.created ? `${dateLabel(X.created)}创立` : `${dateLabel(gone)}消亡`}</dd></div>
        <div><dt>持有</dt><dd>${live ? (hd >= 0 ? plink(hd, y) + (tot > 0 ? `<small class="mute"> · 实控 ${pct(held, tot)}</small>` : '') : `空缺${vacSince !== null ? `<small class="mute"> · ${shortDate(vacSince)}起</small>` : ''}`) : '—'}</dd></div>
        <div><dt>创立</dt><dd>${dateLabel(X.created)}${X.founder >= 0 && H.polities[X.founder] ? ' · ' + plink(X.founder, X.created) : ''}</dd></div>
        ${gone !== null ? `<div><dt>消亡</dt><dd>${dateLabel(gone)}</dd></div>` : ''}
        ${chain.length ? `<div><dt>法统</dt><dd>法理上仍属 ${chain.map(e => djl(e, yy)).join(' · ')}</dd></div>` : ''}
        ${inEmp >= 0 ? `<div><dt>所属帝国</dt><dd>${djl(inEmp, yy)}</dd></div>` : ''}
        ${aliases.length ? `<div><dt>别称</dt><dd>${aliases.slice(0, 3).map(esc).join('、')}</dd></div>` : ''}</dl>
      ${form && HD.FORM_DESC[form] ? `<p class="tl-dj-form">${esc(HD.FORM_DESC[form])}</p>` : ''}
      <h4 class="tl-sub">法理之内的国家<small>${live ? `${M.length} 国` : shortDate(yy) + ' 时'}</small></h4>${memHtml}
      ${emp ? `<h4 class="tl-sub">下辖法理王国<small>${kings.length ? kings.length + ' 个' : '无'}</small></h4>${kings.length ? `<ol class="tl-names tl-dj-kings">${kings.map(K => { const kh = HD.holderAt(K, yy); return `<li><span>${nm(K.id, yy)}</span><small>${kh >= 0 && H.polities[kh] ? esc(nameWhen(kh, yy)) : '空缺'}</small></li>`; }).join('')}</ol>` : '<p class="tl-none">诸王国的法理已直接并入帝国。</p>'}` : ''}
      ${heirs.length ? `<h4 class="tl-sub">立在其法理上的帝国<small>${heirs.length} 个</small></h4><p class="tl-dj-links">${heirs.map(C => djl(C.id, yy)).join('、')}</p>` : ''}
      <h4 class="tl-sub">历代持有者<small>${hs.filter(x => x[1] >= 0).length} 任</small></h4>${hsHtml}
      <h4 class="tl-sub">法理沿革<small>${evs.length} 件</small></h4>${evHtml}
      <div class="tl-city-acts"><button data-act="made">跳到创立</button>${gone !== null ? '<button data-act="gone">跳到消亡</button>' : ''}<button data-act="fly">定位</button></div>`;
        if (!foldOpen.has('dj:_init')) {
            foldOpen.add('dj:_init');
            foldOpen.add('dj:法理之内的国家');
            saveFold();
        } // 第一次打开：默认展开“法理之内的国家”
        foldSubs(el, 'dj');
        sheetIn(el, 'dj' + t);
        vig(el, 'palace');
        el.hidden = false;
    }
    // ---------- 城市 ----------
    function popAt(i, y) { return populationSample(H.cityPop, i, y); }
    const alive = (c, y) => y >= c.founded && !(c.ruined && y >= c.ruined);
    function orderAt(y) {
        if (cityOrder && cityOrderYear === y)
            return cityOrder;
        const list = [];
        H.cities.forEach((c, i) => { if (alive(c, y)) {
            const p = popAt(i, y);
            if (p > 0)
                list.push([i, p]);
        } });
        list.sort((a, b) => b[1] - a[1]);
        cityOrder = list;
        cityOrderYear = y;
        return list;
    }
    function roadPathEntry(rd, bySite) {
        const p = new Path2D();
        for (const line of rd.lines)
            app.map.addLine(p, line);
        return { year: rd.year, until: Math.min(bySite[rd.sa]?.ruined ?? Infinity, bySite[rd.sb]?.ruined ?? Infinity), imp: rd.imp, p };
    }
    // 航路：海运航线与内河航道（开通年代由港口建城与时代决定），按年代排序取前缀
    let lanePaths = [], laneDates = [], roadDates = [], laneCache = { n: -1 };
    function laneEntry(ln, bySite) {
        const p = new Path2D();
        for (const line of ln.lines)
            app.map.addLine(p, line);
        const spans = ln.kind === 'sea' ? [[ln.year, Math.min(bySite[ln.sa]?.ruined ?? Infinity, bySite[ln.sb]?.ruined ?? Infinity)]] :
            ln.sas.map(i => bySite[i]).filter(Boolean).map(c => [Math.max(ln.year, c.founded, H.Y[3 * (H.nR + 1) + c.r]), c.ruined ?? Infinity]);
        return { kind: ln.kind, imp: ln.imp, spans: spans.filter(([open, close]) => open < close), p };
    }
    function transportDate(dates, year) {
        let lo = 0, hi = dates.length;
        while (lo < hi) {
            const m = (lo + hi) >> 1;
            if (dates[m] <= year) lo = m + 1;
            else hi = m;
        }
        return lo;
    }
    function lanePathsAt(y) {
        const lo = transportDate(laneDates, y);
        if (laneCache.n !== lo) {
            const out = { sea: { trunk: new Path2D(), regional: new Path2D() }, river: { trunk: new Path2D(), regional: new Path2D() } };
            for (const ln of lanePaths) {
                if (!ln.spans.some(([open, close]) => y >= open && y < close)) continue;
                out[ln.kind === 'river' ? 'river' : 'sea'][ln.imp === 'trunk' ? 'trunk' : 'regional'].addPath(ln.p);
            }
            laneCache = { n: lo, paths: out };
        }
        return laneCache.paths;
    }
    function drawHistoryLanes(c, lp, s, lv) {
        if (!lv) return;
        c.setLineDash([4 / s, 4 / s]);
        c.strokeStyle = 'rgba(48,99,132,.45)';
        c.lineWidth = 1.2 / s;
        c.stroke(lp.sea.trunk);
        if (lv >= 2) {
            c.lineWidth = .95 / s;
            c.stroke(lp.sea.regional);
        }
        c.strokeStyle = 'rgba(25,69,105,.62)';
        c.lineWidth = 1.25 / s;
        c.stroke(lp.river.trunk);
        if (lv >= 2) c.stroke(lp.river.regional);
        c.setLineDash([]);
    }
    function roadPathsAt(y) {
        const lo = transportDate(roadDates, y);
        if (roadCache.n !== lo) {
            const paths = { trunk: new Path2D(), regional: new Path2D(), local: new Path2D() };
            for (const road of roadPaths)
                if (road.year <= y && y < road.until) paths[road.imp].addPath(road.p);
            roadCache = { n: lo, paths };
        }
        return roadCache.paths;
    }
    function drawHistoryRoads(c, rp, s, lv) {
        const levels = lv >= 2 ? ['local', 'regional', 'trunk'] : lv ? ['regional', 'trunk'] : [];
        c.setLineDash([]);
        for (const imp of levels) {
            const st = ROAD_STYLE[imp];
            c.strokeStyle = st[0];
            c.lineWidth = st[1] / s;
            c.stroke(rp[imp]);
        }
    }
    const METRO = 3e5; // 大都会：与现在的地图同一个门槛量级
    let holySet = null; // 圣城（与现在的地图同一批）：宗教创立以后才标
    function holyAt(i) { if (!holySet) {
        holySet = new Map();
        const D = app.data;
        (H.cities || []).forEach((c, k) => { const cc = c.idx >= 0 && D && D.cities ? D.cities[c.idx] : null; if (cc && cc.holy && cc.holy.length)
            holySet.set(k, Math.min(...cc.holy.map(f => H.religions[f] ? H.religions[f].founded : 0))); });
    } const y0 = holySet.get(i); return y0 !== undefined && year >= y0; }
    function drawTransport(c, map, ks, lv) {
        const { view: v, dpr, W } = map, s = v.s;
        if (!lv) return;
        const rp = roadPathsAt(year), lp = lanePathsAt(year);
        c.save();
        c.lineCap = c.lineJoin = 'round';
        c.globalAlpha = layer === 'state' || layer === 'prov' ? .88 : .55;
        for (const k of ks) {
            c.setTransform(dpr * s, 0, 0, dpr * s, dpr * (v.x + k * W * s), dpr * v.y);
            drawHistoryLanes(c, lp, s, lv);
            drawHistoryRoads(c, rp, s, lv);
        }
        c.restore();
    }
    function drawCities(c, map, ks, free) {
        const v = map.view, W = map.W, s = v.s, zr = map.zoomRel(), lv = zr < 2.5 ? 0 : zr < 7 ? 1 : 2;
        // 废墟
        dots = [];
        H.cities.forEach((ct, i) => {
            if (!ct.ruined || year < ct.ruined)
                return;
            if (i !== cardCity && lv < 2)
                return; /* 废墟：全图不画，区域级只在国家图上画 */
            for (const k of ks) {
                const sx = v.x + (k * W + ct.x) * s, sy = v.y + ct.y * s;
                if (sx < -30 || sx > map.vw + 30 || sy < -30 || sy > map.vh + 30)
                    continue;
                if (!free(sx - 7, sy - 6, sx + 7, sy + 6) && i !== cardCity) continue;
                G.MapIcons.drawRuin(c, sx, sy, 13);
                dots.push({ i, x: sx, y: sy, r: 8 });
                if (zr >= 12 || i === cardCity) {
                    c.font = `italic 11px ${SERIF}`;
                    c.textAlign = 'left';
                    const t = cityName(i, ct.ruined - 1 / 12) + '遗址', w = c.measureText(t).width;
                    if (free(sx + 8, sy - 6, sx + 10 + w, sy + 7)) {
                        c.strokeStyle = 'rgba(255,253,246,.9)';
                        c.lineWidth = 3;
                        c.strokeText(t, sx + 9, sy);
                        c.fillStyle = '#6f6150';
                        c.fillText(t, sx + 9, sy);
                    }
                    c.textAlign = 'center';
                }
            }
        });
        // 城市：按重要性（人口 × 都城所属国家的大小）排序，按屏幕面积给名额、保持最小间距；
        // 视角不同显示的也不同——单国视角只看本国城市，军制图只留都城与大营，省份/文明/宗教等专题图只留少数大城
        const PH = map.vw < 600, area = map.vw * map.vh, zrc = Math.max(1, zr);
        const ctx = focusP >= 0 ? 'focus' : layer === 'army' ? 'army' : layer === 'state' ? 'state' : layer === 'sys' ? 'state' : 'thematic';
        const mult = { focus: 1.5, state: 1, army: 0.35, thematic: 0.45 }[ctx];
        const dotSp = [240, 128, 92][lv] / Math.sqrt(zrc / [1, 2.5, 7][lv]) * (PH ? 1.25 : 1), nameSp = [450, 225, 140][lv] / Math.sqrt(zrc / [1, 2.5, 7][lv]) * (PH ? 1.2 : 1);
        const dotBudget = Math.max(4, Math.round(area / (dotSp * dotSp) * mult)), nameBudget = Math.max(3, Math.round(area / (nameSp * nameSp) * mult)), minSep = [55, 32, 19][lv] * (PH ? 1.3 : 1);
        // 各国都城（国家越大越优先）
        const capOf = new Map();
        let maxOwned = 1;
        for (let p = 0; p < polN.length; p++)
            if (ownedN[p] > maxOwned)
                maxOwned = ownedN[p];
        for (let p = 0; p < polN.length; p++)
            if (polN[p] > 0 && !isRebel(p, year)) {
                const c = capAt(p, year);
                if (c && c[1] >= 0 && alive(H.cities[c[1]], year)) {
                    const o = capOf.get(c[1]);
                    if (o === undefined || ownedN[p] > ownedN[o])
                        capOf.set(c[1], p);
                }
            }
        const { byCountry } = diplomacy.at(year), pact = byCountry.get(focusP)?.group;
        const inRealm = i => {
            const r = H.cities[i].r, o = r ? ownerAt(r, year) : -1;
            return o >= 0 && (inFocus(o, year) || (pact && pact.members.includes(o)));
        };
        const cand = [];
        for (const [i, p] of orderAt(year)) {
            const ct = H.cities[i], capP = capOf.get(i);
            if (layer === 'alliance' && i !== cardCity && (capP === undefined || (focusP < 0 ? !byCountry.has(capP) : !inRealm(i)))) continue;
            if (ctx === 'focus' && !inRealm(i) && i !== cardCity) {
                if (capP === undefined || ownedN[capP] < maxOwned * 0.25)
                    continue;
            }
            if (ctx === 'army' && capP === undefined && i !== cardCity && lv < 2)
                continue;
            let sx = null;
            const sy = v.y + ct.y * s;
            for (const k of ks) {
                const x = v.x + (k * W + ct.x) * s;
                if (x > -20 && x < map.vw + 20 && sy > -20 && sy < map.vh + 20) {
                    sx = x;
                    break;
                }
            }
            if (sx === null)
                continue;
            let sc = p * (capP !== undefined ? 2 + 6 * Math.sqrt(ownedN[capP] / maxOwned) : 1);
            if (ctx === 'focus' && inRealm(i))
                sc *= 50;
            if (i === cardCity)
                sc = 1e15;
            cand.push([sc, i, p, sx, sy, capP]);
        }
        cand.sort((a, b) => b[0] - a[0]);
        const kept = [], named = [];
        let nd = 0, nn = 0;
        for (const [sc, i, p, sx0, sy, capP0] of cand) {
            const pin = i === cardCity;
            if (nd >= dotBudget && !pin)
                break;
            if (!pin && kept.some(q => Math.abs(q[0] - sx0) < minSep && Math.abs(q[1] - sy) < minSep * 0.8))
                continue;
            kept.push([sx0, sy]);
            nd++;
            const ct = H.cities[i], capP = layer === 'state' || layer === 'alliance' || ctx === 'focus' || ctx === 'army' ? capP0 : undefined, dim = ctx === 'focus' && !inRealm(i) && !pin;
            const rad = Math.max(2.4, Math.min(6, 1.6 + Math.sqrt(p) / 160));
            for (const k of ks) {
                const sx = v.x + (k * W + ct.x) * s;
                if (sx < -20 || sx > map.vw + 20 || sy < -20 || sy > map.vh + 20)
                    continue;
                const size = capP !== undefined ? 6 : Math.ceil(rad);
                if (!free(sx - size - 2, sy - size - 2, sx + size + 2, sy + size + 2) && !pin) continue;
                if (dim)
                    c.globalAlpha = 0.45;
                // 与现在的地图同一套舆图符号：都城（朱印）、大都会（回字）、城市（方城）、城镇（实心小方）、古城（缺角赭城）
                const rr = G.MapIcons.drawCity(c, sx, sy, capP !== undefined ? 'capital' : ct.lost ? 'ancient' : p >= ((H.tiers && H.tiers.metropolis) || METRO) ? 'metro' : p >= ((H.tiers && H.tiers.city) || 2e4) ? 'city' : 'town', { r: capP !== undefined ? Math.max(lv === 2 ? 5.5 : lv ? 4.3 : G.MapIcons.R0.capital, rad * 0.88 + 0.6) : rad * 0.88, sel: pin, port: lv >= 2 && G.MapIcons.portOf(ct) });
                c.globalAlpha = 1;
                if (holyAt(i) && lv >= 1 && free(sx - rr - 10, sy - rr - 10, sx - rr, sy - rr))
                    G.MapIcons.drawHoly(c, sx - rr - 5, sy - rr - 5, null, 5);
                dots.push({ i, x: sx, y: sy, r: rr + 3 });
                if ((nn < nameBudget && !dim) || pin) {
                    named.push([i, sx, sy, rr, p, capP !== undefined]);
                    nn++;
                }
            }
        }
        return named;
    }
    // 军制图层：常备兵驻地（双框算子 + 兵力）与近十年的调防箭头；缩小时只画大营
    function drawArmies(c, map, ks, free) {
        const v = map.view, W = map.W, s = v.s, zr = map.zoomRel(), minN = zr < 1.5 ? 8000 : zr < 3 ? 2500 : 400, MU = G.MilitaryUI;
        const marks = [];
        for (const a of H.military.armies) {
            const p = a.p;
            if (!inFocus(p, year))
                continue;
            const row = MU.armyAt(H, p, year);
            if (!row)
                continue;
            const by = new Map();
            for (const st of row.stations)
                by.set(st.r, (by.get(st.r) || 0) + st.n);
            for (const [r, n] of by)
                if (n >= minN && ownerAt(r, year) === p)
                    marks.push({ p, r, n, cap: capAt(p, year)?.[2] === r });
            for (const m of MU.movesAt(H, p, year, zr >= 7 ? 5 : 1))
                if (m.n >= minN * .6)
                    for (const k of ks) {
                        const ax = v.x + (k * W + H.cx[m.from]) * s, ay = v.y + H.cy[m.from] * s, bx = v.x + (k * W + H.cx[m.to]) * s, by2 = v.y + H.cy[m.to] * s;
                        if (Math.max(ax, bx) < -20 || Math.min(ax, bx) > map.vw + 20 || Math.abs(bx - ax) > map.vw)
                            continue;
                        const ang = Math.atan2(by2 - ay, bx - ax), L = Math.hypot(bx - ax, by2 - ay);
                        if (L < 14)
                            continue;
                        const ex = bx - Math.cos(ang) * 12, ey = by2 - Math.sin(ang) * 12;
                        c.save();
                        c.strokeStyle = '#a3291e';
                        c.globalAlpha = Math.max(.2, .64 - (year - m.at) * .1);
                        c.lineWidth = 1.6;
                        c.setLineDash([4, 3]);
                        c.beginPath();
                        c.moveTo(ax, ay);
                        c.quadraticCurveTo((ax + ex) / 2 - Math.sin(ang) * L * .15, (ay + ey) / 2 + Math.cos(ang) * L * .15, ex, ey);
                        c.stroke();
                        c.setLineDash([]);
                        c.fillStyle = '#a3291e';
                        c.beginPath();
                        c.moveTo(ex + Math.cos(ang) * 6, ey + Math.sin(ang) * 6);
                        c.lineTo(ex + Math.cos(ang + 2.5) * 5, ey + Math.sin(ang + 2.5) * 5);
                        c.lineTo(ex + Math.cos(ang - 2.5) * 5, ey + Math.sin(ang - 2.5) * 5);
                        c.fill();
                        c.restore();
                    }
        }
        marks.sort((a, b) => b.n - a.n);
        c.font = '600 10.5px ' + (getComputedStyle(document.body).getPropertyValue('--num') || 'ui-monospace,monospace');
        c.textBaseline = 'middle';
        c.textAlign = 'left';
        for (const m of marks)
            for (const k of ks) {
                const sx = v.x + (k * W + H.cx[m.r]) * s, sy = v.y + H.cy[m.r] * s + (m.cap ? 12 : 0);
                if (sx < -40 || sx > map.vw + 40 || sy < -20 || sy > map.vh + 20)
                    continue;
                const t = (m.n >= 1e4 ? (m.n / 1e4).toFixed(m.n >= 1e5 ? 0 : 1) + '万' : Math.round(m.n).toLocaleString()), tw = c.measureText(t).width, w = tw + 22, h = 16, x0 = sx - w / 2, y0 = sy - h / 2;
                if (!free(x0, y0, x0 + w, y0 + h))
                    continue;
                const col = H.polities[m.p].color;
                c.save();
                c.shadowColor = 'rgba(20,16,10,.25)';
                c.shadowBlur = 3;
                c.shadowOffsetY = 1;
                c.fillStyle = '#fff';
                c.beginPath();
                c.roundRect ? c.roundRect(x0, y0, w, h, 3) : c.rect(x0, y0, w, h);
                c.fill();
                c.restore();
                c.fillStyle = `rgb(${col})`;
                c.fillRect(x0 + 1, y0 + 1, 13, h - 2);
                c.strokeStyle = '#2b2f34';
                c.lineWidth = 1;
                c.beginPath();
                c.roundRect ? c.roundRect(x0 + .5, y0 + .5, w - 1, h - 1, 3) : c.rect(x0, y0, w, h);
                c.stroke();
                c.lineWidth = .7;
                c.strokeRect(x0 + 2.5, y0 + 2.5, w - 5, h - 5);
                c.strokeStyle = '#fff';
                c.lineWidth = 1.1;
                c.beginPath();
                c.moveTo(x0 + 4, y0 + 4.5);
                c.lineTo(x0 + 11, y0 + h - 4.5);
                c.moveTo(x0 + 11, y0 + 4.5);
                c.lineTo(x0 + 4, y0 + h - 4.5);
                c.stroke();
                c.fillStyle = '#1d2024';
                c.fillText(t, x0 + 17, sy + .5);
                armyDots.push({ p: m.p, r: m.r, x: sx, y: sy, w, h });
            }
    }
    let armyDots = [];
    function drawCityNames(c, named, free) {
        c.textAlign = 'left';
        c.textBaseline = 'middle';
        for (const [i, sx, sy, rad, p, capital] of named) {
            const ct = H.cities[i], big = p >= 1e5, fs = capital ? 16 : big ? 14 : 12.5;
            c.font = `${ct.lost ? 'italic ' : ''}${capital || big ? 700 : 500} ${fs}px ${SERIF}`;
            const t = cityName(i, year), w = c.measureText(t).width, gap = Math.max(Math.ceil(rad), capital ? 6 : 4) + 6;
            for (const [x, y] of [[sx + gap, sy], [sx - gap - w, sy], [sx - w / 2, sy + gap + fs / 2], [sx - w / 2, sy - gap - fs / 2]]) {
                if (!free(x - 2, y - fs / 2 - 2, x + w + 2, y + fs / 2 + 2)) continue;
                c.strokeStyle = 'rgba(255,254,249,.96)';
                c.lineWidth = capital ? 4 : 3;
                c.strokeText(t, x, y);
                c.fillStyle = ct.lost ? '#705641' : capital ? '#281f1e' : '#383637';
                c.fillText(t, x, y);
                break;
            }
        }
        c.textAlign = 'center';
    }
    function click(sx, sy) {
        if (!H)
            return false;
        if (G.MilitaryMap?.hit(sx, sy))
            return true;
        // 优先命中当年历史奇观与重大工程
        for (const wd of wonderDots) {
            if (Math.hypot(wd.x - sx, wd.y - sy) <= wd.r + 5) {
                G.PoiUI && G.PoiUI.openWonder(app, wd.w);
                return true;
            }
        }
        if (tlWorkCache && G.PoiRender) {
            const mv = app.map.view;
            const hitW = G.PoiRender.hitWork(sx, sy, tlWorkCache, { W: app.map.W, vx: mv.x, vy: mv.y, s: mv.s }, 9);
            if (hitW) {
                G.PoiUI && G.PoiUI.openWork(app, hitW.work, hitW.seg);
                return true;
            }
        }
        let best = -1, bd = 1e9;
        if (showCities)
            for (const d of dots) {
                const dd = Math.hypot(d.x - sx, d.y - sy);
                if (dd < d.r + 4 && dd < bd) {
                    bd = dd;
                    best = d.i;
                }
            }
        if (best < 0) {
            $('tlCity').hidden = true;
            cardCity = -1;
            if (layer === 'dejure') {
                const g = app.map.toGrid(sx, sy), r = regionAtPoint(g[0], g[1]), t = r && H.dejure ? G.HistoryDejure.topAt(H.dejure, r, year) : -1; // 法理图层：点一片土地，看它所属的最高法理头衔
                if (t >= 0)
                    openDj(t);
                else {
                    closeDj();
                    renderLegend();
                }
                app.map.draw();
                return false;
            }
            if (layer === 'religion') {
                const g = app.map.toGrid(sx, sy), r = regionAtPoint(g[0], g[1]); // 宗教图层：点一片土地，看它当年所奉的宗教
                const f = r ? religionAt(r, year, cultureAt(r, year, stageAt(r, year))) : null;
                if (f !== null && f >= 0)
                    openRel(f);
                else {
                    closeRel();
                    renderLegend();
                }
                app.map.draw();
                return false;
            }
            if (layer === 'prov') {
                const g = app.map.toGrid(sx, sy), r = regionAtPoint(g[0], g[1]); // 省份图层按着色所用的全分辨率区块选取
                if (r)
                    openProv(r);
                else
                    closeProv();
                app.map.draw();
                return false;
            }
            if (FOCUS_LAYERS.has(layer)) {
                const g = app.map.toGrid(sx, sy), r = regionAtPoint(g[0], g[1]);
                const o = r ? ownerAt(r, year) : -1;
                if (o >= 0)
                    setFocus(o);
                else
                    clearFocus();
            }
            app.map.draw();
            return false;
        }
        G.Person?.hide();
        closeProv();
        closeDj();
        closeRel();
        cardCity = best;
        renderCityCard();
        app.map.draw();
        return true;
    }
    // ---------- 右栏折叠：二级标题可开可合，开合状态跨卡片记住 ----------
    const foldOpen = (() => { try {
        return new Set(JSON.parse(localStorage.getItem('tl-fold-open') || '[]'));
    }
    catch (e) {
        return new Set();
    } })();
    const saveFold = () => { try {
        localStorage.setItem('tl-fold-open', JSON.stringify([...foldOpen]));
    }
    catch (e) { } };
    const onFoldToggle = e => {
        const d = e.target;
        if (!d || !d.dataset || !d.dataset.fold)
            return;
        if (d.open)
            foldOpen.add(d.dataset.fold);
        else
            foldOpen.delete(d.dataset.fold);
        saveFold();
        if (d.open && d.classList.contains('tf-grp') && d.querySelector('#tlMilitary, #tlHumanPop'))
            renderFocusLive();
    };
    // 城市卡、省份卡：把每个 h4.tl-sub 与其后的内容收进一个可折叠的小节
    function foldSubs(el, scope) {
        for (const h of [...el.querySelectorAll(':scope > h4.tl-sub')]) {
            const key = scope + ':' + (h.firstChild ? h.firstChild.textContent : '').trim();
            const d = document.createElement('details');
            d.className = 'tl-fold';
            d.dataset.fold = key;
            if (foldOpen.has(key))
                d.open = true;
            const sm = document.createElement('summary');
            sm.innerHTML = h.innerHTML;
            d.appendChild(sm);
            const body = document.createElement('div');
            body.className = 'tl-fold-body';
            let n = h.nextElementSibling;
            while (n && !n.matches('h4.tl-sub, .tl-city-acts, .tl-foot')) {
                const nx = n.nextElementSibling;
                body.appendChild(n);
                n = nx;
            }
            d.appendChild(body);
            h.replaceWith(d);
        }
    }
    // 卡片从顶栏下“抽”出来：每次打开（或换了对象）重新播放一次
    // 由隐藏变为显示时 CSS 动画自动播放；已经开着、换了对象时在这里重播
    function sheetIn(el, key) { const k = String(key), same = el.dataset.sheet === k; el.dataset.sheet = k; if (el.hidden || same)
        return; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }
    const fmtPop = p => p >= 1e6 ? Number((p / 1e6).toFixed(p >= 1e7 ? 0 : 2)) + ' 百万' : p >= 1e4 ? (p / 1e4).toFixed(p >= 1e5 ? 0 : 1).replace(/\.0$/, '') + ' 万' : Math.round(p).toLocaleString();
    function renderCityCard() {
        const el = $('tlCity'), c = H.cities[cardCity];
        if (!c) {
            el.hidden = true;
            return;
        }
        const i = cardCity;
        const civAt = y => { const p = ownerAt(c.r, y); return cultureDef(p >= 0 ? rulingCultureAt(H.polities[p], y) : cultureAt(c.r, y, stageAt(c.r, y))); };
        const fc = civAt(c.founded), kind = c.lost ? `古城 · ${H.ancient[c.ancient] ? H.ancient[c.ancient].name : ''}` : { port: '海港', 'island-port': '岛港', 'lake-port': '湖港', 'river-city': '河港', oasis: '绿洲', market: '集镇' }[c.type] || '城市';
        const state = year < c.founded ? `尚未建城（${dateLabel(c.founded)}建城）` : c.ruined && year >= c.ruined ? `已是废墟（${dateLabel(c.ruined)}${esc(c.cause)}）` : '城市存在';
        const evs = H.events.filter(e => e.city === i || (e.kind === 'plague' && e.r === c.r)).slice(0, 6);
        const absorbed = G.FortLifecycle.linked(H.forts || [], i, year, true);
        el.innerHTML = `<button class="tl-icon tl-city-x" data-act="x" title="关闭"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <p class="tl-city-eyebrow">${esc(kind)}</p><h3>${esc(cityName(i, Math.max(c.founded, Math.min(year, c.ruined ? c.ruined - 1 / 12 : endTime()))))}${c.ruined && year >= c.ruined ? '<small>遗址</small>' : ''}</h3>${(() => { const nm = cityName(i, Math.max(c.founded, Math.min(year, c.ruined ? c.ruined - 1 / 12 : endTime()))); return c.names && nm !== c.name ? `<p class="tl-now">${c.ruined ? '末名' : '今名'} ${esc(c.name)}</p>` : ''; })()}
      <dl><div><dt>${dateLabel(year)}</dt><dd>${state}</dd></div>${(() => { if (!c.r || !alive(c, year))
            return ''; const p = ownerAt(c.r, year); if (p < 0)
            return '<div><dt>归属</dt><dd>部族地带</dd></div>'; const country = countryOf(p, year), n = countAt(country, year); const cp = capAt(country, year); return `<div><dt>归属</dt><dd><a class="tl-link" data-focus="${country}" title="单独看这个国家">${esc(polName(country, year, n))}</a>${isRebel(p, year) ? ' · ' + esc(polName(p, year, 1)) + '控制' : cp && cp[1] === i ? ' · 都城' : ''}</dd></div>`; })()}<div><dt>建城</dt><dd>${dateLabel(c.founded)}${fc ? ' · ' + esc(fc.name) : ''}</dd></div>
      ${(() => {
            if (!c.r || !alive(c, year) || !G.MilitaryUI || !H.military)
                return '';
            const p = ownerAt(c.r, year);
            if (p < 0)
                return '';
            const pop = popAt(i, year), cp = capAt(p, year), capital = !!cp && cp[1] === i, walls = stageAt(c.r, year) >= 3 && (pop >= 3000 || capital);
            const g = G.MilitaryUI.garrisonOf(H, { region: c.r, owner: p, pop, capital, time: year, walls });
            if (!g || !g.total)
                return `<div><dt>守军</dt><dd><span class="mute">无驻军${walls ? '' : ' · 无城墙'}</span></dd></div>`;
            const parts = [g.watch ? `城防兵 ${g.watch.toLocaleString('zh-CN')}` : '', ...g.standing.map(x => `${G.MilitaryUI.unitName(x.unit)} ${x.n.toLocaleString('zh-CN')}`), g.fort ? `关堡戍卒 ${g.fort.toLocaleString('zh-CN')}` : ''].filter(Boolean);
            return `<div><dt>守军</dt><dd><b class="tl-garrison">${g.total.toLocaleString('zh-CN')}</b> 人 · ${esc(G.MilitaryUI.sysName(g.sys))}${walls ? '' : ' · 无城墙'}<br><small class="mute">${esc(parts.join('、'))}</small></dd></div>`;
        })()}
      ${absorbed.map(([fort, st]) => `<div><dt>旧关沿革</dt><dd>${esc(app.nameOf('fort:' + fort.id, fort.name))} · ${dateLabel(fort.year)}建造，${dateLabel(st.since)}并入已有聚落</dd></div>`).join('')}<div title="城市规模按独立城市模型估算"><dt>鼎盛</dt><dd>${dateLabel(c.peakYear)}</dd></div>${c.lost ? `<div><dt>结局</dt><dd>${dateLabel(c.ruined)}${esc(c.cause)}</dd></div>` : ''}</dl>
      ${c.names ? `<h4 class="tl-sub">名称沿革<small>${new Set(c.names.map(x => x[1])).size} 个名字</small></h4>${namesHtml(c.names, c.ruined || H.E)}` : ''}
      ${evs.length ? `<h4 class="tl-sub">城中大事<small>${evs.length} 件</small></h4><ul>${evs.map(e => `<li><b>${shortDate(e.time)}</b>${esc(unpre(e.text))}</li>`).join('')}</ul>` : ''}
      ${(() => {
            if (!G.MilitaryUI)
                return '';
            const L = G.MilitaryUI.siegesOf(H, i).filter(x => x.startTime <= year + 1 / 12);
            if (!L.length)
                return '';
            const MU = G.MilitaryUI;
            return `<h4 class="tl-sub">攻守城<small>${L.length} 次</small></h4><ol class="tl-sieges">${L.slice(-6).reverse().map(x => { const won = x.status === 'won', live = x.resultTime > year; return `<li data-siege="${esc(x.id)}" title="查看战报"><b>${shortDate(x.startTime)}</b><span>${esc(MU.name(H, x.attacker, x.startTime))} 攻 · 守军 ${MU.short(x.siege.garrison.total)}<small>${esc(MU.POSTURE[x.siege.posture])}${x.siege.relief.n ? ' · 援军 ' + MU.short(x.siege.relief.n) : ''}</small></span><em class="${live ? 'live' : won ? 'win' : 'lose'}">${live ? '围城中' : esc(MU.SIEGE_OUT[x.siege.outcome])}</em></li>`; }).join('')}</ol>`;
        })()}
      <div class="tl-city-acts">${alive(c, year) ? '<button data-act="person">生成人物</button>' : ''}${absorbed.map(([fort]) => `<button data-act="fort" data-fort="${esc(fort.id)}">查看旧关</button>`).join('')}<button data-act="found">跳到建城</button><button data-act="peak">跳到鼎盛</button>${c.ruined ? '<button data-act="ruin">跳到毁弃</button>' : ''}<button data-act="fly">放大</button></div>`;
        foldSubs(el, 'city');
        sheetIn(el, 'c' + i);
        vig(el, c.fort ? 'fort' : (c.ruined > 0 && year >= c.ruined) || !alive(c, year) ? 'ruin' : 'city');
        el.hidden = false;
    }
    // 名称沿革列表（城市卡与省份卡共用）：当年用的那个名字高亮，点一行跳到那一年
    function namesHtml(L, endY) {
        return `<ol class="tl-names">${L.map((x, k) => {
            const b = k + 1 < L.length ? L[k + 1][0] : endY + 1, on = year >= x[0] && year < b, who = x[3] >= 0 && H.polities[x[3]] ? nameWhen(x[3], x[0]) : '';
            return `<li class="${on ? 'cur' : ''}" data-year="${x[0]}" title="跳到${dateLabel(x[0])}"><b>${shortDate(x[0])}</b><span>${esc(x[1])}</span><small>${esc(NM_WHY[x[2]] || '')}${who ? ' · ' + esc(who) : ''}</small></li>`;
        }).join('')}</ol>`;
    }
    // ---------- 省份卡：一个省的名字、设立、析置与撤销；这片土地历代所属的省（含已撤销的） ----------
    function provSeqOf(r) {
        const L = H.provLog, out = [];
        if (!L)
            return out;
        for (let k = L.off[r]; k < L.off[r + 1]; k++) {
            const y = L.year[k], v = L.val[k], last = out[out.length - 1];
            if (last && last[2] === null && last[1] === v)
                continue;
            if (last && last[2] === null)
                last[2] = y;
            if (v >= 0)
                out.push([y, v, null]);
        }
        return out.map(x => [x[0], x[1], x[2] === null ? (H.provinces[x[1]].abolished ?? H.E + 1) : x[2]]).filter(x => x[2] > x[0]); // 同一年设了又撤的过渡省略去
    }
    function openProv(r) {
        G.Person?.hide();
        const seq = provSeqOf(r);
        const now = provAt(r, year), o = ownerAt(r, year);
        let v = now >= 0 && o >= 0 ? now : -1;
        if (v < 0 && seq.length) {
            const before = seq.filter(x => x[0] <= year);
            v = (before.length ? before[before.length - 1] : seq[0])[1];
        }
        provCard = { r, v, seq };
        $('tlCity').hidden = true;
        cardCity = -1;
        renderProvCard();
    }
    function closeProv() { if (!provCard)
        return; provCard = null; provPath = null; $('tlProv').hidden = true; }
    function provRegionsAt(v, y) { const S = []; for (let k = 1; k <= H.nR; k++)
        if (provAt(k, y) === v && ownerAt(k, y) >= 0)
            S.push(k); return S; }
    function renderProvCard() {
        const el = $('tlProv');
        if (!provCard) {
            el.hidden = true;
            return;
        }
        const { r, v, seq } = provCard, ab = v => { const a = H.provinces[v].abolished; return a !== null && a !== undefined ? a : null; };
        if (v < 0) {
            provPath = null;
            el.innerHTML = `<button class="tl-icon tl-city-x" data-act="x" title="关闭"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button><p class="tl-city-eyebrow">省份</p><h3>未曾设省</h3><p class="tl-none">这片土地在整部历史上都没有编入过哪个省（部族地带、城邦或王国直辖）。</p>`;
            sheetIn(el, 'p-none' + r);
            el.hidden = false;
            return;
        }
        const X = H.provinces[v], a0 = X.created, a1 = ab(v), end = a1 !== null ? a1 : H.E + 1, live = year >= a0 && year < end;
        const yy = Math.max(a0, Math.min(year, end - 1 / 12)), regs = provRegionsAt(v, live ? year : yy);
        // 地图上描出这个省：今年还在就画当年的范围，否则画它最后（或最初）的样子，虚线
        if (regs.length) {
            const S = new Uint8Array(H.nR + 1);
            for (const k of regs)
                S[k] = 1;
            const O = H.outline, p = new Path2D();
            for (let k = 0; k < O.segA.length; k++)
                if (S[O.segA[k]] !== S[O.segB[k]])
                    p.addPath(segPath[k]);
            provPath = { p, gone: !live };
        }
        else
            provPath = null;
        const own = live && regs.length ? ownerAt(regs[0], year) : -1, nm = provName(v, yy);
        const seatR = (() => { let s = X.seats && X.seats.length ? X.seats[0][1] : -1; for (const x of X.seats || []) {
            if (x[0] > yy)
                break;
            s = x[1];
        } return s; })();
        const seatC = (() => { if (X.creationSeat && yy >= X.creationSeat[0])
            return X.creationSeat[1]; const L = seatR > 0 ? cityByRegion.get(seatR) : null; let b = -1, bp = 0; if (L)
            for (const i of L) {
                const c = H.cities[i];
                if (!alive(c, yy))
                    continue;
                const pp = popAt(i, yy);
                if (pp > bp) {
                    bp = pp;
                    b = i;
                }
            } return b; })();
        const first = X.hist[1], firstName = first >= 0 && H.polities[first] ? nameWhen(first, a0) : '';
        const plink = (p, y) => `<a class="tl-link" data-focus="${p}" title="单独看这个国家">${esc(nameWhen(p, y))}</a>`;
        const pvl = (w, y) => `<a class="tl-link" data-pv="${w}" data-y="${y}">${esc(provName(w, y))}</a>${ab(w) !== null && ab(w) <= year ? '<em class="tl-ab">已撤</em>' : ''}`;
        const kids = (X.children || []).filter(w => H.provinces[w]), heirs = a1 !== null ? kids.filter(w => H.provinces[w].created >= a1 - 1) : [], splits = kids.filter(w => !heirs.includes(w));
        // 历属：省的主人更替（同一主人连续的合并）
        const own2 = [];
        for (let i = 0; i < X.hist.length; i += 3) {
            const p = X.hist[i + 1], y = X.hist[i];
            if (y >= end)
                break;
            if (own2.length && own2[own2.length - 1][1] === p)
                continue;
            own2.push([y, p]);
        }
        const nOld = new Set((X.names || [[0, X.name]]).map(x => x[1])).size;
        el.innerHTML = `<button class="tl-icon tl-city-x" data-act="x" title="关闭"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <p class="tl-city-eyebrow">省份${own >= 0 ? ' · ' + esc(nameWhen(own, year)) : ''}</p><h3>${esc(nm)}${a1 !== null && year >= a1 ? '<small>已撤销</small>' : ''}</h3>${a1 === null && nm !== X.name ? `<p class="tl-now">今名 ${esc(X.name)}</p>` : ''}
      <dl><div><dt>${dateLabel(year)}</dt><dd>${live ? `辖 ${regs.length} 块疆土` : year < a0 ? `尚未设置（${dateLabel(a0)}设）` : `已撤销（${dateLabel(a1)}）`}</dd></div>
        <div><dt>设立</dt><dd>${dateLabel(a0)} · ${esc(NM_WHY[X.why === 'pop' ? 'splitPop' : X.kind] || '设置')}${firstName ? ' · ' + plink(first, a0) : ''}</dd></div>
        ${seatC >= 0 ? `<div><dt>治所</dt><dd>${esc(cityName(seatC, yy))}</dd></div>` : ''}
        ${a1 !== null ? `<div><dt>撤销</dt><dd>${dateLabel(a1)} · ${esc(AB_WHY[X.why] || '撤销')}</dd></div>` : ''}
        ${heirs.length ? `<div><dt>改置</dt><dd>${heirs.map(w => pvl(w, H.provinces[w].created)).join('、')}</dd></div>` : ''}
        ${X.parents && X.parents.length ? `<div><dt>前身</dt><dd>${X.parents.filter(w => H.provinces[w]).map(w => pvl(w, Math.max(H.provinces[w].created, a0 - 1))).join('、')}</dd></div>` : ''}
        ${splits.length ? `<div><dt>析出</dt><dd>${splits.slice(0, 6).map(w => pvl(w, H.provinces[w].created)).join('、')}${splits.length > 6 ? ` 等 ${splits.length} 省` : ''}</dd></div>` : ''}</dl>
      <h4 class="tl-sub">名称沿革<small>${nOld > 1 ? nOld + ' 个名字' : '未曾改名'}</small></h4>${namesHtml(X.names || [[a0, X.name, X.kind, first]], end)}
      ${own2.length > 1 ? `<h4 class="tl-sub">历属<small>${own2.length} 次易主</small></h4><ol class="tl-names">${own2.slice(0, 14).map(([y, p], k) => `<li class="${year >= y && year < (k + 1 < own2.length ? own2[k + 1][0] : end) ? 'cur' : ''}" data-year="${y}"><b>${shortDate(y)}</b><span>${p >= 0 && H.polities[p] ? esc(nameWhen(p, y)) : '—'}</span></li>`).join('')}${own2.length > 14 ? `<li class="none">……另有 ${own2.length - 14} 次</li>` : ''}</ol>` : ''}
      ${seq.length > 1 ? `<h4 class="tl-sub">此地历代所属<small>${new Set(seq.map(x => x[1])).size} 个省 · ${new Set(seq.filter(x => ab(x[1]) !== null && ab(x[1]) <= year).map(x => x[1])).size} 个已撤销</small></h4><ol class="tl-names tl-seq">${seq.map(x => `<li class="${x[1] === v ? 'sel' : ''}${year >= x[0] && year < x[2] ? ' cur' : ''}" data-pv="${x[1]}" data-y="${x[0]}"><b>${shortDate(x[0])}</b><span>${esc(provName(x[1], x[0]))}${provName(x[1], x[2] - 1) !== provName(x[1], x[0]) ? `<small> → ${esc(provName(x[1], x[2] - 1))}</small>` : ''}</span><small>${shortDate(x[0])}–${x[2] > H.E && ab(x[1]) === null ? '今' : shortDate(x[2])}${ab(x[1]) !== null ? ' · 撤' : ''}</small></li>`).join('')}</ol>` : ''}
      <div class="tl-city-acts">${live ? '<button data-act="person">生成人物</button>' : ''}<button data-act="made">跳到设立</button>${a1 !== null ? '<button data-act="gone">跳到撤销</button>' : ''}<button data-act="fly">定位</button></div>`;
        foldSubs(el, 'prov');
        sheetIn(el, 'p' + v);
        vig(el, 'city');
        el.hidden = false;
    }
    // ---------- 单国视角 ----------
    const lifeEnd = p => { const q = H.polities[p]; return q.died === null || q.died === undefined ? H.E : q.died; };
    const pct = (a, b) => { const v = b > 0 ? a / b * 100 : 0; return v >= 10 || v === 0 ? Math.round(v) + '%' : v >= 1 ? v.toFixed(1).replace(/\.0$/, '') + '%' : '<1%'; };
    let focusExt = null;
    function extSeries(set) {
        const O = H.own, d = [];
        for (let r = 1; r <= H.nR; r++) {
            const times = new Set();
            for (let k = O.off[r]; k < O.off[r + 1]; k++) {
                times.add(O.year[k]);
                const p = O.owner[k], q = p >= 0 ? H.polities[p] : null;
                if (q && q.rtype) {
                    times.add(q.rebelSince);
                    if (q.rebelUntil != null)
                        times.add(q.rebelUntil);
                    for (const [y] of q.rebelTargets)
                        times.add(y);
                }
            }
            let prev = new Set();
            for (const y of [...times].sort((a, b) => a - b)) {
                const o = ownerAt(r, y), current = new Set();
                if (o >= 0) {
                    current.add(countryOf(o, y));
                    if (o === focusP && isRebel(o, y))
                        current.add(o);
                }
                for (const p of prev)
                    if (!current.has(p) && set.has(p))
                        d.push(y, p, -1);
                for (const p of current)
                    if (!prev.has(p) && set.has(p))
                        d.push(y, p, 1);
                prev = current;
            }
        }
        const idx = Array.from({ length: d.length / 3 }, (_, k) => k * 3).sort((a, b) => d[a] - d[b]);
        const cnt = new Map(), m = new Map();
        for (const i of set) {
            cnt.set(i, 0);
            m.set(i, []);
        }
        for (const k of idx) {
            const y = d[k], p = d[k + 1], c = cnt.get(p) + d[k + 2];
            cnt.set(p, c);
            const a = m.get(p);
            if (a.length && a[a.length - 1][0] === y)
                a[a.length - 1][1] = c;
            else
                a.push([y, c]);
        }
        return m;
    }
    function countAt(p, y) { let n = 0; for (let r = 1; r <= H.nR; r++) {
        const o = ownerAt(r, y);
        if (belongsTo(o, p, y))
            n++;
    } return n; }
    const nameWhen = (p, y) => polName(p, y, countAt(p, y) || H.polities[p].peakN);
    function lineageOf(p) {
        const set = new Set([p]);
        if (!focusLinOn)
            return set;
        const P = H.polities, lins = new Set([P[p].lin]);
        for (let it = 0; it < 3; it++) {
            P.forEach((q, i) => { if (lins.has(q.lin))
                set.add(i); });
            for (const i of [...set]) {
                const q = P[i];
                if (q.restoreOf >= 0)
                    lins.add(P[q.restoreOf].lin);
            }
            P.forEach((q, i) => { if (q.restoreOf >= 0 && set.has(q.restoreOf))
                lins.add(q.lin); });
        }
        P.forEach((q, i) => { if (lins.has(q.lin))
            set.add(i); });
        return set;
    }
    function setFocus(p, fly = true) {
        feedSig = '';
        setTimeout(renderFeed, 0);
        if (!H || p < 0)
            return;
        G.Person?.hide();
        closeDj();
        focusP = p;
        focusLin = lineageOf(p);
        const q = H.polities[p];
        // 鼎盛与轮廓使用同一套国家归属；起义区仍保留其军事控制记录。
        focusExt = { H, set: focusLin, m: extSeries(focusLin) };
        focusPeak = { year: q.born, n: 0 };
        for (const [y, n] of focusExt.m.get(p))
            if (n > focusPeak.n)
                focusPeak = { year: y, n };
        const S = new Uint8Array(H.nR + 1);
        for (let r = 1; r <= H.nR; r++)
            if (belongsTo(ownerAt(r, focusPeak.year), p, focusPeak.year) || (ownerAt(r, focusPeak.year) === p && isRebel(p, focusPeak.year)))
                S[r] = 1;
        const O = H.outline;
        ghostPath = new Path2D();
        for (let k = 0; k < O.segA.length; k++)
            if (S[O.segA[k]] !== S[O.segB[k]])
                ghostPath.addPath(segPath[k]);
        if (year < q.born || year > lifeEnd(p))
            setYear(q.born);
        else
            setYear(year);
        $('tlCity').hidden = true;
        cardCity = -1;
        closeProv();
        renderFocus();
        dirty = true;
        const life = $('tlLife');
        life.hidden = false;
        life.style.left = (tOf(q.born) * 100) + '%';
        life.style.width = ((tOf(lifeEnd(p)) - tOf(q.born)) * 100) + '%';
        const c = capAt(p, Math.min(Math.max(year, q.born), lifeEnd(p)));
        if (fly && c)
            app.map.flyTo(H.cx[c[2]], H.cy[c[2]], Math.max(1.6, app.map.zoomRel()));
        renderLegend();
        app.map.draw();
        G.PowerRank?.onYear();
    }
    function clearFocus() { focusP = -1; focusLin = null; ghostPath = null; feedSig = ''; setTimeout(renderFeed, 0); $('tlFocus').hidden = true; $('tlLife').hidden = true; dirty = true; renderLegend(); app.map.draw(); G.PowerRank?.onYear(); }
    function clearDetails() { $('tlCity').hidden = true; cardCity = -1; closeProv(); closeDj(); closeRel(); if (feedAllOpen)
        toggleFeedAll(false); clearFocus(); }
    const PV_KIND = { establish: '初置', 'from-state': '以国为省', conquer: '攻取改隶', inherit: '承继', secede: '割据而得', reform: '改制', split: '析置' };
    const RTYPE = { monotheist: '一神天启', dualist: '光暗二元', polytheist: '多神信仰', dharmic: '轮回觉悟', ancestral: '祖灵礼教', shamanic: '萨满万灵', philosophy: '哲学教化' };
    const GOVS = { bureaucratic: '官僚制', feudal: '封建制', tribal: '部族制', mercantile: '商贸型', temple: '神庙型' };
    function focusOrigin(p, y) {
        const q = H.polities[p], nm = (i, at) => `<a class="tl-link" data-focus="${i}">${esc(nameWhen(i, at))}</a>`;
        const ORIG = { split: i => `由${nm(i, q.born - 1)}分裂而来`, secede: i => `脱离${nm(i, q.born - 1)}自立`, dynasty: i => `取代${nm(i, q.born - 1)}（改朝换代）`, revolt: i => `由反抗${nm(i, q.born)}的起义建立`, colony: i => `${nm(i, q.born)}的移民渡海所建的殖民城邦` };
        const origin = q.parents.filter(x => x.kind !== 'restore').map(x => (ORIG[x.kind] || (i => `承${nm(i, q.born - 1)}`))(x.id)).join('；') || (q.rtype ? '起义' : '自立建国');
        return origin + (q.restoreOf >= 0 && y >= q.restoreYear ? `；${dateLabel(q.restoreYear)}复兴${nm(q.restoreOf, Math.min(q.restoreYear - 1, H.polities[q.restoreOf].peakYear))}` : '')
            + (q.mandateOf >= 0 && q.mandateYear != null && y >= q.mandateYear ? `；${dateLabel(q.mandateYear)}据有${nm(q.mandateOf, Math.min(q.mandateYear - 1, H.polities[q.mandateOf].peakYear))}故地，承其法统` : '');
    }
    // 君主的一生：读历史里已有的世系与编年史，写成一份生平（出身、上位、在位大事、结局、史评）
    function showRulerLife(i) {
        const el = $('tlRulerLife');
        if (!el || focusP < 0)
            return;
        if (el.dataset.i === String(i) && !el.hidden) {
            el.hidden = true;
            el.dataset.i = '';
            return;
        }
        const L = G.RulerLife.build(H, focusP, i, { nameWhen, capAt, cityName, countAt, unpre });
        if (!L)
            return;
        const GL = { birth: '生', youth: '学', marry: '婚', accession: '位', rule: '政', reign: '事', war: '兵', revolt: '乱', idea: '思', child: '子', heir: '储', death: L.fate === 'reigning' ? '今' : '卒' };
        el.dataset.i = String(i);
        el.hidden = false;
        el.innerHTML = `<header><div><small>君主生平 · ${esc(L.mark)}</small><b>${esc(L.who)}</b><span>${esc(L.state)} · ${esc(L.title)} · ${esc(L.accLabel)} · ${L.birth}—${L.death === null ? '' : L.death} 年</span></div><button class="tl-icon" data-life="${i}" title="收起"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
      <p class="tf-life-sum">${esc(L.summary)}</p>
      <ol class="tf-life-list">${L.events.map(e => `<li data-year="${Math.max(H.polities[focusP].born, Math.min(lifeEnd(focusP), e.year))}" class="k-${e.kind}"><i>${GL[e.kind] || '·'}</i><b>${G.HistoryDate.year(e.year)}<em>${e.month} 月</em></b><span>${esc(e.text)}</span></li>`).join('')}</ol>`;
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    function renderFocus() {
        const el = $('tlFocus'), p = focusP, q = H.polities[p], end = lifeEnd(p), P = H.polities;
        const nm = (i, y) => `<a class="tl-link" data-focus="${i}">${esc(nameWhen(i, y))}</a>`;
        const ENDK = { conquer: i => `为${nm(i, end)}所灭`, dynasty: i => `被${nm(i, end)}取代`, overthrow: i => `被起义推翻，${nm(i, end)}代之`, restore: i => `${dateLabel(P[i].restoreYear)}由${nm(i, P[i].restoreYear)}复国` };
        const endTxt = q.died === null || q.died === undefined ? '延续至今' : (q.children.filter(x => ENDK[x.kind]).map(x => ENDK[x.kind](x.id)).join('；') || '消亡');
        // 帝号：法理上的最高名分，称帝以后国势再衰也还在，亡国或称臣才废
        const EL = q.emp || [], empTxt = EL.length ? Array.from({ length: EL.length / 2 }, (_, k) => { const a = EL[2 * k], b = EL[2 * k + 1]; return `${dateLabel(a)}称帝 — ${b === null || b === undefined ? (q.died === null || q.died === undefined ? '至今' : dateLabel(end)) : dateLabel(b)}`; }).join('；') : '';
        // 历代辖省
        const pv = [];
        H.provinces.forEach((X, v) => { const hh = X.hist; for (let i = 0; i < hh.length; i += 3)
            if (hh[i + 1] === p) {
                const a = hh[i], b = i + 3 < hh.length ? hh[i + 3] : (X.abolished !== null && X.abolished !== undefined ? Math.min(X.abolished, end) : end);
                pv.push([a, b, provName(v, a), PV_KIND[hh[i + 2]] || '', X.abolished !== null && X.abolished !== undefined && X.abolished <= b + 1]);
            } });
        pv.sort((a, b) => a[0] - b[0]);
        const revs = H.events.filter(e => e.kind === 'revolt' && e.q === p), OUT = { suppress: '被镇压', dissolve: '自行瓦解', state: '割据成国', overthrow: '推翻王朝' };
        const evAll = H.events.filter(e => e.kind !== 'revolt' && e.kind !== 'suppress' && (diplomacy.concerns(e, p) || e.p === p || e.q === p || e.paths?.some(t=>t.country===p) || (e.kids && e.kids.includes(p))));
        // 从兴起到衰亡都要看得到：事件多时先略去改隶、析置之类的琐事，再多就只保留开头、结尾各 30 件与中间的大事
        const MINOR = new Set(['transfer', 'provSplit', 'provRedraw', 'migrate', 'hordeJoin', 'disaster']);
        let evs = evAll.length > 40 ? evAll.filter(e => !MINOR.has(e.kind) || (e.kind === 'disaster' && e.dead >= 1e5)) : evAll; // 死人多的大灾仍是一国大事
        // 战争只是一国大事的一部分：只记有得失的战争，且至多占编年的三成（取得失最大的几场），过程与伤亡见“兵制与战史”
        {
            const wars = evs.filter(e => e.kind === 'campaign' && (e.major || e.gain >= 2 || (e.gain >= 1 && (e.p === p || e.q === p)))), other = evs.filter(e => e.kind !== 'campaign'), cap = Math.max(6, Math.round(other.length * 0.45));
            const keep = new Set(wars.slice().sort((a, b) => (b.major ? 1 : 0) - (a.major ? 1 : 0) || (b.gain || 0) - (a.gain || 0)).slice(0, cap));
            // 同一月里已有灭国、破都、称臣、归并的记载时，不再重复记那场战争
            const told = new Set(other.filter(e => ['annex', 'sack', 'vassal', 'nomad', 'union', 'uncrown', 'defeat'].includes(e.kind)).map(e => Math.round(e.time * 12) + ':' + [e.p, e.q].sort().join(',')));
            evs = evs.filter(e => e.kind !== 'campaign' || (keep.has(e) && !told.has(Math.round(e.time * 12) + ':' + [e.p, e.q].sort().join(','))));
        }
        // 君主的非常之死也是一国大事：战殁、遇弑、被废、国破被俘、殉国——与战史、政变、亡国同年对得上
        {
            const R = q.rulers || [], FATE = G.RulerLife ? G.RulerLife.FATE : {}, NOTE = new Set(['battle', 'murdered', 'deposed', 'captive', 'suicide', 'killed']);
            const wars = H.events.filter(e => e.kind === 'campaign' && (e.p === p || e.q === p));
            R.forEach((r, i) => {
                if (!NOTE.has(r[8]))
                    return;
                const t = i + 1 < R.length ? R[i + 1][0] : end;
                let why = '';
                if (r[8] === 'battle') {
                    let w = null, bd = 3;
                    for (const e of wars) {
                        const d = Math.abs(e.time - t);
                        if (d < bd) {
                            bd = d;
                            w = e;
                        }
                    }
                    if (w) {
                        const o = w.p === p ? w.q : w.p;
                        if (o >= 0 && H.polities[o])
                            why = `，死于与${nameWhen(o, t)}之战`;
                    }
                }
                evs.push({ kind: 'ruler', time: t, year: t, p, text: `${r[2] || '君主'}${r[1]}${FATE[r[8]] || ''}${why}（在位 ${Math.max(1, Math.round(t - r[0]))} 年）`, major: true });
            });
            evs.sort((a, b) => a.time - b.time);
        }
        const KEEP = new Set(['plague', 'depop', 'prosper', 'ruler', 'displacement', 'mageState', 'resettle']); // 户口的大起大落与君主的非常之死，事多时也不略去
        if (evs.length > 90)
            evs = evs.filter((e, i) => i < 30 || i >= evs.length - 30 || e.allianceId != null || e.major || KEEP.has(e.kind));
        const lin = [...focusLin].sort((a, b) => P[a].born - P[b].born);
        const pc = Array.isArray(q.color) ? q.color.join(',') : String(q.color), alive0 = q.died === null || q.died === undefined;
        const sec = (title, extra, body, cls = '') => `<section class="tf-sec ${cls}"><h4><span>${title}</span>${extra ? `<small>${extra}</small>` : ''}</h4>${body}</section>`;
        const ord = i => String(i + 1).padStart(2, '0');
        // 思潮与国力：两条国力刻度 + 思潮标签
        const ideasHtml = q.ideaAdopt && q.ideaAdopt.length && H.ideas ? (() => {
            const MIL = { iron: 1, feudal: 0.5, gunpowder: 1.5, manufactory: 0.5 }, ADM = { bureau: 1, law: 0.5, coin: 0.5, academy: 0.5, print: 0.5, mageGuild: 0.35 };
            let m = 0, a = 0;
            for (const [k] of q.ideaAdopt) {
                const id = H.ideas[k].id;
                m += MIL[id] || 0;
                a += ADM[id] || 0;
            }
            const meter = (cls, label, v, mx, desc) => { const k = Math.round(Math.min(1, v / mx) * 12); return `<div class="tf-meter ${cls}"><b>${label}</b><i>${Array.from({ length: 12 }, (_, j) => `<s${j < k ? ' class="on"' : ''}></s>`).join('')}</i><em>${Math.round(Math.min(1, v / mx) * 100)}</em><small>${v ? desc : '尚无'}</small></div>`; };
            const KIND = { mil: '军事', adm: '治理', sea: '可远洋殖民' }, seen = new Set();
            const tags = q.ideaAdopt.map(([k, t]) => { const I = H.ideas[k], kc = MIL[I.id] || I.mil ? 'mil' : ADM[I.id] ? 'adm' : I.id === 'navigation' ? 'sea' : ''; if (kc)
                seen.add(kc); return `<li class="${kc}" data-year="${t}"${I.arcane ? ` title="${esc(I.cause+' · '+I.desc)}"` : kc ? ` title="${KIND[kc]}"` : ''}><b>${shortDate(t)}</b>${I.arcane?'魔法 · ':''}${esc(I.name)}</li>`; }).join('');
            return sec('思潮与国力', `接纳 ${q.ideaAdopt.length} 条`, `<div class="tf-meters">${meter('mil', '军事', m, 3.5, '冶铁、骑士、火器……带来的战场优势')}${meter('adm', '治理', a, 3, '官僚、律法、货币……带来的赋税、管辖与稳定')}</div><ul class="tf-tags tf-fade">${tags}</ul>${seen.size ? `<p class="tf-key">${[...seen].map(k => `<span class="${k}">${KIND[k]}</span>`).join('')}</p>` : ''}`);
        })() : '';
        // 政府组织：分阶段的制度演进
        const steps = G.AdminSys.stages(q);
        const govHtml = steps.length ? sec('官制沿革', '<span id="tlFocusGovStyle"></span>', `<ol class="tf-steps">${steps.map((g, i) => `<li data-year="${g[0]}" data-end="${i + 1 < steps.length ? steps[i + 1][0] : end + 1}"><i>${ord(i)}</i><span>${esc(g[1])}</span><b>${shortDate(g[0])}</b></li>`).join('')}</ol>`) : '';
        // 君主世系：族谱竖线 + 在位长短
        const rulerChanged = !!q.creationCurrent?.rulerUnresolved;
        const R = q.rulers || [], RS = R.slice(0, 160), rEnd = i => i + 1 < R.length ? R[i + 1][0] : end, maxReign = Math.max(1, ...RS.map((r, i) => rEnd(i) - r[0]));
        const rName = s => { const t = String(s).split(' '); return t.length === 2 ? `<em>${esc(t[0])}</em>${esc(t[1])}` : esc(s); };
        const HS = q.houses, manyHouses = HS.length > 1; // 一个国家的历代统治家族
        // 君主世系：上面一条按年代排开的王朝色带（竖线为当前年份），下面按王朝分组，每组可展开看历代君主
        const HC = ['#8d6a3f', '#4f6d8f', '#8a4b5c', '#4f7a5a', '#7a5f9a', '#9a7a3a', '#5d7f86', '#94593c'];
        const houseEnd = k => k + 1 < HS.length ? HS[k + 1][0] : end + 1, span0 = Math.max(1, end + 1 - q.born);
        const enchanted=new Map(q.mageReigns?.map(m=>[m.i,m]));
        const rulersOf = k => R.map((r, i) => [r, i]).filter(([r]) => manyHouses ? r[3] === k : true);
        const rulersHtml = R.length ? sec('历代君主', `${HS.length} 朝 · ${R.length} 位${enchanted.size?` · 法师 ${enchanted.size} 位`:''}`, `<div class="tf-reign-now" id="tlReignNow"></div><div class="tf-life" id="tlRulerLife" hidden></div>
      <div class="tf-dyn-strip">${HS.map((x, k) => `<i data-year="${x[0]}" data-end="${houseEnd(k)}" title="${esc(x[1])} · ${shortDate(x[0])} 起" style="left:${(x[0] - q.born) / span0 * 100}%;width:${Math.max(.6, (houseEnd(k) - x[0]) / span0 * 100)}%;background:${HC[k % HC.length]}"></i>`).join('')}<u id="tlReignMark"></u></div>
      <div class="tf-dyns">${HS.map((x, k) => {
            const list = manyHouses ? rulersOf(k) : rulersOf(0), yrs = Math.max(0, houseEnd(k) - x[0]);
            return `<details class="tf-dyn" data-dy="${x[0]}" data-de="${houseEnd(k)}"><summary><i style="background:${HC[k % HC.length]}"></i><span><b>${esc(x[1])}</b><small>${shortDate(x[0])} — ${k + 1 < HS.length ? shortDate(HS[k + 1][0]) : (rulerChanged ? '终局调整前' : alive0 ? '至今' : shortDate(end))} · ${Math.round(yrs)} 年 · ${list.length} 位${k && x[2] ? ' · 政变夺位' : ''}</small></span></summary>
        <ol class="tf-reigns">${list.slice(0, 120).map(([r, i]) => { const last = i + 1 >= R.length, len = rEnd(i) - r[0]; return `<li data-year="${r[0]}" data-end="${last ? end + 1 : R[i + 1][0]}" title="${esc((G.RulerLife.ACC[r[6]] || '') + (r[8] && G.RulerLife.FATE[r[8]] ? ' · ' + G.RulerLife.FATE[r[8]] : ''))}"><em>${i + 1}</em><span>${rName(r[1])}<small>${enchanted.has(i)?'法师 · ':''}${esc(r[2])}</small></span><b>${shortDate(r[0])}</b><s>${last ? (rulerChanged ? '终局调整前' : alive0 ? '在位' : '末代') : Math.max(1, Math.round(len)) + ' 年'}</s><button class="tf-life-btn" data-life="${i}" title="生成这位君主的一生">生平</button></li>`; }).join('')}${list.length > 120 ? `<li class="none">……另有 ${list.length - 120} 位</li>` : ''}</ol></details>`;
        }).join('')}</div>`, 'tf-rulersec') : '';
        // 历代都城：迁都链
        const capName = c => c[1] >= 0 && H.cities[c[1]] ? esc(cityName(c[1], c[0])) : nomadQ(q) && !(q.settled != null && c[0] >= q.settled) ? '王庭<small>逐水草而居</small>' : stageAt(c[2], c[0]) <= 2 ? '部落中心' : '<small>尚无城邑</small>';
        const capsHtml = sec('都城', q.caps.length > 1 ? `迁都 ${q.caps.length - 1} 次` : '始终未迁', `<ol class="tf-chain">${q.caps.map((c, i) => `<li data-year="${c[0]}" data-end="${i + 1 < q.caps.length ? q.caps[i + 1][0] : end + 1}"><b>${shortDate(c[0])}</b><span>${capName(c)}</span>${q.settled != null && c[0] === q.settled && q.settled > q.born ? '<em>入主定居</em>' : ''}</li>`).join('')}</ol>`);
        // 历代辖省：行省格子
        const pvHtml = sec('行省', pv.length ? `${pv.length} 省` : '', pv.length ? `<ul class="tf-grid tf-fade">${pv.slice(0, 40).map(x => `<li data-year="${x[0]}" data-end="${x[1]}"><span>${esc(x[2])}</span><b>${shortDate(x[0])}–${shortDate(x[1])}</b>${x[3] || x[4] ? `<small>${x[3]}${x[4] ? (x[3] ? ' · ' : '') + '后撤销' : ''}</small>` : ''}</li>`).join('')}</ul>` : '<p class="tf-none">未设行省（城邦或王国时代以都城直辖）</p>');
        // 起义与民变：结局徽记
        const revHtml = sec('民变', revs.length ? `${revs.length} 起` : '', revs.length ? `<ul class="tf-revs tf-fade">${revs.map(e => { const o = P[e.p].outcome; return `<li data-year="${e.time}"><b>${shortDate(e.time)}</b><span>${esc(P[e.p].rebelName || '起义')}</span>${OUT[o] ? `<em class="o-${o}">${OUT[o]}</em>` : ''}</li>`; }).join('')}</ul>` : '<p class="tf-none">境内未发生起义</p>');
        // 大事：编年竖轴
        const evHtml = sec('大事', evs.length ? `${evs.length} 件` : '', `<ul class="tf-annals tf-fade">${evs.map(e => `<li data-year="${e.time}"><b>${shortDate(e.time)}</b><span>${esc(unpre(e.text))}</span></li>`).join('') || '<li class="none">—</li>'}</ul>`);
        const linNames = lin.map(i => { const y = Math.min(P[i].peakYear, lifeEnd(i)); let house = ''; for (const h of P[i].houses) {
            if (h[0] > y)
                break;
            house = h[1];
        } return { i, name: nameWhen(i, y), house }; });
        const linHtml = `<section class="tf-sec"><h4><span>国统传承</span><small>${lin.length} 朝 · 法统随土地相承</small><label class="tl-lin"><input type="checkbox" id="tlLinOn"${focusLinOn ? ' checked' : ''}>一并高亮</label></h4><div class="tl-linlist">${linNames.map(({ i, name, house }) => `<a class="tl-chipl${i === p ? ' on' : ''}" data-focus="${i}"><i style="background:rgb(${P[i].color})"></i>${esc(name)}${house && linNames.some(x => x.i !== i && x.name === name) ? `<small>${esc(house)}</small>` : ''}<small>${shortDate(P[i].born)}</small></a>`).join('')}</div></section>`;
        el.style.setProperty('--pc', pc);
        // 二级栏目：默认只展开基本信息，其余按需打开（开合状态记住）
        // 每一栏用一枚微图形作标记（人口=人首、兵制=爆点、制度=阶梯、君统=菱、疆土=准星、编年=刻痕），不再用壹贰叁
        const GLY = { people: 'head', army: 'burst', gov: 'steps', rulers: 'diamond', land: 'cross', annals: 'tally' };
        const grp = (id, title, hint, body) => body ? `<details class="tf-grp" data-fold="focus:${id}"${foldOpen.has('focus:' + id) ? ' open' : ''}><summary><i class="tf-gly g-${GLY[id] || 'dots'}" aria-hidden="true"></i><b>${title}</b><small${id === 'people' ? ' id="tlGrpPopHint"' : id === 'army' ? ' id="tlGrpArmyHint"' : ''}>${hint}</small><s aria-hidden="true"></s></summary><div class="tf-grp-body">${body}</div></details>` : '';
        const nIdeas = q.ideaAdopt ? q.ideaAdopt.length : 0;
        // 本朝营建：该国（或本国统）立项兴修的奇观与重大工程
        const myWonders = (app.data?.wonders || []).filter(w => w.builder && (w.builder.p === p || (w.builder.lin != null && w.builder.lin === q.lin)));
        const myWorks = (app.data?.works || []).filter(wk => wk.geom !== 'micro' && wk.builder && (wk.builder.p === p || (wk.builder.lin != null && wk.builder.lin === q.lin)));
        const worksHtml = (myWonders.length || myWorks.length) ? (
            (myWonders.length ? sec('营建奇观', `${myWonders.length} 座`, `<ul class="tf-annals tf-fade">${myWonders.map(w => `<li data-year="${w.done || w.start}"><b>${shortDate(w.start)}</b><span>◆ ${esc(w.name)} <small>${esc(w.form || '')}</small></span></li>`).join('')}</ul>`) : '')
            + (myWorks.length ? sec('重大工程', `${myWorks.length} 项`, `<ul class="tf-annals tf-fade">${myWorks.map(wk => `<li data-year="${wk.start}"><b>${shortDate(wk.start)}</b><span>▣ ${esc(wk.name)}${wk.lenKm ? ` <small>${wk.lenKm} km</small>` : ''}</span></li>`).join('')}</ul>`) : '')
        ) : '';
        // 与兵制、王朝记事共用逐年跳转。只收录参与过的迫害、安置与逐风迁徙。
        const episodes=evAll.filter(e=>['displacement','mageMigration','mageState','resettle','policyChange','mageDynasty','mageFall'].includes(e.kind));
        const ledgerHtml=episodes.length ? sec('国策与族群纪事',episodes.length+' 件',
            '<ul class="tf-annals tf-fade">'+episodes.map(e=>'<li data-year="'+e.time+'"><b>'+shortDate(e.time)+'</b><span>'+esc(unpre(e.text))+'</span></li>').join('')+'</ul>') : '';
        const groups = (H.human ? grp('people', '人口与族群', '', `<div id="tlHumanPop"></div>`+ledgerHtml) : '')
            + grp('army', '兵制与战史', '', `<div id="tlMilitary"></div>`)
            + (worksHtml ? grp('build', '本朝营建', [myWonders.length ? `奇观 ${myWonders.length}` : '', myWorks.length ? `大工 ${myWorks.length}` : ''].filter(Boolean).join(' · '), worksHtml) : '')
            + grp('gov', '制度与思潮', [steps.length ? `官制 ${steps.length} 阶段` : '', nIdeas ? `思潮 ${nIdeas} 条` : ''].filter(Boolean).join(' · '), govHtml + ideasHtml)
            + grp('rulers', '君统', [R.length ? `${R.length} 位君主` : '', lin.length > 1 ? `${lin.length} 朝相承` : ''].filter(Boolean).join(' · ') || '世系未详', rulersHtml + linHtml)
            + grp('land', '都城与行省', [q.caps.length > 1 ? `迁都 ${q.caps.length - 1} 次` : '未曾迁都', pv.length ? `${pv.length} 省` : ''].filter(Boolean).join(' · '), capsHtml + pvHtml)
            + grp('annals', '编年', [evs.length ? `大事 ${evs.length}` : '', revs.length ? `民变 ${revs.length}` : ''].filter(Boolean).join(' · '), evHtml + revHtml);
        el.innerHTML = `<button class="tl-icon tl-city-x" data-act="x" title="退出单国视角（Esc）"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <header class="tf-head"><p class="tf-eyebrow" id="tlFocusKind"></p><h3 id="tlFocusName"></h3><p class="tf-sub">${dateLabel(q.born)} 立国 · ${alive0 ? '国祚延续至今' : dateLabel(q.died) + ' 亡'}</p></header>
      <div class="tf-kpis" id="tlFocusNow"></div>
      <div class="tf-span" title="在整部历史中的位置"><em style="left:${tOf(q.born) * 100}%;width:${Math.max(0.6, (tOf(end) - tOf(q.born)) * 100)}%"></em><u id="tlFocusMark"></u></div>
      <dl class="tf-fate"><div><dt>立国</dt><dd id="tlFocusOrigin">${focusOrigin(p, year)}</dd></div><div><dt>国运</dt><dd>${endTxt}</dd></div><div><dt>都城</dt><dd id="tlFocusCap">—</dd></div><div id="tlFocusReligionRow" hidden><dt>国教</dt><dd id="tlFocusReligion"></dd></div><div id="tlFocusLiegeRow" hidden><dt>宗藩</dt><dd id="tlFocusLiege"></dd></div><div id="tlFocusDjRow" hidden><dt>法理</dt><dd id="tlFocusDj"></dd></div><div id="tlFocusAllyRow" hidden><dt>盟约</dt><dd id="tlFocusAlly"></dd></div>${empTxt ? `<div><dt>帝号</dt><dd>${empTxt}</dd></div>` : ''}</dl>
      <div class="tf-chart"><canvas id="tlFocusCurve"></canvas><p class="tf-chart-cap"><span>疆域与户口</span><small>色块疆域 · 黑线户口</small></p></div>
      <div class="tf-grps">${groups}</div>
      <div class="tl-city-acts tf-acts"><button data-act="play" class="pri"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>从建国播放</button><button data-act="peak">跳到鼎盛</button><button data-act="fly">定位</button></div>`;
        sheetIn(el, 'f' + p);
        vig(el, 'palace');
        el.hidden = false;
        el.querySelectorAll('.tf-fade').forEach(fadeEnd);
        renderFocusLive();
    }
    const fadeEnd = u => u.classList.toggle('end', u.scrollHeight - u.clientHeight - u.scrollTop < 2);
    function focusReligionAt(q, y) {
        if (y < q.born || (q.died != null && y > q.died))
            return null;
        const current = q.creationCurrent && y >= q.creationCurrent.year ? q.creationCurrent : null;
        if (current?.religion != null) return app.data.religions[current.religion]?.name ?? null;
        const faith = q.theo != null && y >= q.theo ? H.religions[q.theoRel] : null;
        return faith && Number.isFinite(faith.founded) && y >= faith.founded ? faith.name : null;
    }
    function renderFocusLive() {
        if (focusP < 0 || $('tlFocus').hidden)
            return;
        const p = focusP, q = H.polities[p], end = lifeEnd(p), alive = year >= q.born && year <= end;
        const n = alive ? countAt(p, year) : 0, c = alive ? capAt(p, year) : null;
        if ($('tlMilitary') && G.MilitaryUI) {
            const box = $('tlMilitary'), open = !box.closest('details') || box.closest('details').open;
            if (open)
                box.innerHTML = G.MilitaryUI.render(H, { polityId: p, year });
            else
                box.dataset.stale = '1';
            const hint = $('tlGrpArmyHint');
            if (hint) {
                const k = alive ? G.MilitaryUI.msysAt(H, p, year) : null;
                hint.textContent = k ? G.MilitaryUI.sysName(k) : '';
            }
        }
        const civ = cultureDef(rulingCultureAt(q, Math.max(q.born, Math.min(year, end))));
        $('tlFocusKind').innerHTML = '<i></i>' + (civ ? esc(civ.name) + ' · ' : '') + (isRebel(p, year) ? (q.rebelGoal === 'independence' ? '争取独立的起义军' : '意在推翻朝廷的起义军') : ({ pastoral: '游牧', maritime: '海洋', highland: '山地', tribal: '部族', agrarian: '农耕', 'new-world': '新大陆' }[q.type] || '') + '国家');
        const nm0 = alive ? polName(p, year, n || 1) : nameWhen(p, q.peakYear);
        $('tlFocusName').textContent = nm0;
        $('tlFocusOrigin').innerHTML = focusOrigin(p, year);
        const mk = $('tlFocusMark');
        if (mk)
            mk.style.left = (tOf(year) * 100) + '%';
        const capTxt = c && c[1] >= 0 && H.cities[c[1]] ? '都城 ' + esc(cityName(c[1], year)) : '';
        $('tlFocusNow').innerHTML = `<div><small>国祚</small><b>${Math.max(0, Math.floor(end - q.born))}<em>年</em></b></div><div title="${dateLabel(year)}的疆域"><small>现辖</small><b>${alive ? n + '<em>区</em>' : `<span>${year < q.born ? '尚未建国' : '已亡'}</span>`}</b></div><div class="${monthIndex(year) === monthIndex(focusPeak.year) ? 'hot' : ''}" title="${dateLabel(focusPeak.year)}疆域最广"><small>极盛 · ${Math.floor(focusPeak.year)} 年</small><b>${focusPeak.n}<em>区</em></b></div>`;
        $('tlFocusCap').innerHTML = alive ? (capTxt ? capTxt.replace('都城 ', '') : '<span class="mute">无定都</span>') : '<span class="mute">—</span>';
        const faith = focusReligionAt(q, year);
        $('tlFocusReligionRow').hidden = !faith;
        $('tlFocusReligion').textContent = faith || '';
        {
            const lg = alive ? liegeAt(p, year) : -1, vs = alive ? H.polities.map((_, i) => i).filter(i => i !== p && polN[i] > 0 && liegeAt(i, year) === p) : [];
            $('tlFocusLiegeRow').hidden = lg < 0 && !vs.length;
            $('tlFocusLiege').innerHTML = (lg >= 0 ? `奉<a class="tl-link" data-focus="${lg}">${esc(polName(lg, year, Math.max(1, ownedN[lg] || 1)))}</a>为宗主` : '') + (vs.length ? `${lg >= 0 ? '；' : ''}附庸 ${vs.slice(0, 4).map(i => `<a class="tl-link" data-focus="${i}">${esc(polName(i, year, Math.max(1, ownedN[i] || 1)))}</a>`).join('、')}${vs.length > 4 ? ` 等 ${vs.length} 国` : ''}<small class="mute"> · 地图上以虚线一并标出</small>` : '');
            {
                const DJ = H.dejure, own = DJ && alive ? DJ.titles.filter(X => djLive(X, year) && G.HistoryDejure.holderAt(X, year) === p).sort((a, b) => (a.rank === 'e' ? 0 : 1) - (b.rank === 'e' ? 0 : 1)) : [];
                $('tlFocusDjRow').hidden = !own.length;
                $('tlFocusDj').innerHTML = own.slice(0, 4).map(X => `<a class="tl-link" data-dj="${X.id}" title="在法理图上看它">${esc(djNameAt(X, year))}</a>`).join('、') + (own.length > 4 ? ` 等 ${own.length} 个` : '');
            }
            const ally = alive && diplomacy.at(year).byCountry.get(p);
            $('tlFocusAllyRow').hidden = !alive || (!ally && layer !== 'alliance');
            if (ally) {
                const { group, joined } = ally;
                const link = i => `<a class="tl-link" data-focus="${i}">${esc(nameWhen(i, year))}</a>`;
                const partners = group.members.filter(i => i !== p).map(link).join('、');
                const aim = group.against >= 0 ? '共抗' + link(group.against) : '相互驰援';
                $('tlFocusAlly').innerHTML = `与${partners}${aim} <a class="tl-link" data-year="${joined}">${dateLabel(joined)}入盟</a>`;
            } else $('tlFocusAlly').textContent = '本月未结盟';
        }
        const govStyle = $('tlFocusGovStyle'), gov = alive ? govAt(p, year) : null;
        if (govStyle)
            govStyle.textContent = gov ? G.AdminSys.NAME[sysAt(p,year)] : '';
        $('tlFocus').querySelectorAll('li[data-end]').forEach(li => li.classList.toggle('cur', year >= +li.dataset.year && year < +li.dataset.end));
        {
            const R = q.rulers || [], now = $('tlReignNow');
            if (now && R.length) {
                let i = -1;
                for (let k = 0; k < R.length; k++) {
                    if (R[k][0] > year)
                        break;
                    i = k;
                }
                const HS = q.houses;
                if (!alive || i < 0)
                    now.innerHTML = `<span class="mute">${year < q.born ? '尚未建国' : '国已不存'}</span>`;
                else if (q.creationCurrent?.rulerUnresolved && year >= q.creationCurrent.year)
                    now.innerHTML = '<span class="mute">终局政体已调整，现任统治者未推演</span>';
                else {
                    const r = R[i], h = HS[r[3]] ? HS[r[3]][1] : '';
                    const mage=q.mageReigns?.find(m=>m.i===i);
                    const age=Math.floor(r[7]+(year-r[0])*(r[11]??1));
                    const origin=H.human?.species?.[r[10]]?.label;
                    const rank=mage ? '法师君主 · '+esc(app.data.magic.schools[mage.wind].name) : '在位';
                    now.innerHTML = `<small>${dateLabel(year)} ${rank}</small><b>${esc(r[1])}</b><span>${esc(h)} · ${esc(r[2])} · 第 ${i + 1} 位 · 已在位 ${Math.max(0, Math.floor(year - r[0]))} 年${origin?' · '+esc(origin):''}${r[7] ? (mage?' · 生理年龄 ':' · ')+age+' 岁' : ''}</span>${r[6] ? `<span>上位：${esc(G.RulerLife.ACC[r[6]] || '')}${r[7] ? `（${r[7]} 岁即位）` : ''}</span>` : ''}<button class="tf-life-now" data-life="${i}">生成这位君主的一生</button>`;
                }
                const mk = $('tlReignMark');
                if (mk)
                    mk.style.left = Math.max(0, Math.min(100, (year - q.born) / Math.max(1, lifeEnd(p) + 1 - q.born) * 100)) + '%';
                $('tlFocus').querySelectorAll('.tf-dyn').forEach(d => { const c = year >= +d.dataset.dy && year < +d.dataset.de; d.classList.toggle('cur', c); if (c && !d.dataset.touched)
                    d.open = true; });
            }
        }
        // 疆域曲线：本国实线，同一国统的其他王朝淡色
        const cv = $('tlFocusCurve');
        const [x, w] = fitCanvas(cv, 74), Hh = 74;
        x.clearRect(0, 0, w, Hh);
        const lin = [...focusLin], a0 = Math.min(...lin.map(i => H.polities[i].born)), a1 = Math.max(...lin.map(i => lifeEnd(i))), span = Math.max(50, a1 - a0);
        // 疆土曲线：按每块疆土的易手记录逐次累计，每一次得失都在曲线上（与面板读数同源，末端就是今年 / 亡国时的实数）
        if (!focusExt || focusExt.H !== H || focusExt.set !== focusLin)
            focusExt = { H, set: focusLin, m: extSeries(focusLin) };
        let mx = 1;
        for (const i of lin)
            for (const v of focusExt.m.get(i))
                mx = Math.max(mx, v[1]);
        const X = yy => (yy - a0) / span * (w - 10) + 5, Yv = nn => Hh - 12 - nn / mx * (Hh - 18);
        for (const i of lin) {
            const Q = H.polities[i], pts = focusExt.m.get(i), b1 = lifeEnd(i);
            if (!pts.length)
                continue;
            x.beginPath();
            x.moveTo(X(Q.born), Yv(0));
            let last = 0;
            for (const [yy, nn] of pts) {
                if (yy > b1)
                    break;
                x.lineTo(X(Math.max(Q.born, yy)), Yv(nn));
                last = nn;
            }
            x.lineTo(X(b1), Yv(last));
            x.lineTo(X(b1), Yv(0));
            x.closePath();
            x.fillStyle = `rgba(${Q.color},${i === p ? 0.28 : 0.1})`;
            x.fill();
            if (i === p) {
                x.strokeStyle = `rgb(${Q.color})`;
                x.lineWidth = 1.5;
                x.stroke();
            }
        }
        x.fillStyle = '#8b96a0';
        x.font = '10px sans-serif';
        x.textBaseline = 'bottom';
        x.textAlign = 'left';
        x.fillText(String(Math.floor(a0)), 2, Hh);
        x.textAlign = 'right';
        x.fillText(a1 >= H.E ? '今' : String(Math.floor(a1)), w - 2, Hh);
        // 户口曲线：本朝逐十年按当年疆域合计的户口（与人口地图同一本账），按自己的极大值缩放
        {
            const L = q.pops || [];
            let pm = 0;
            for (let i = 1; i < L.length; i += 2)
                pm = Math.max(pm, L[i]);
            if (pm > 0 && L.length >= 4) {
                const Yp = v => Hh - 12 - v / pm * (Hh - 18);
                x.beginPath();
                for (let i = 0; i < L.length; i += 2) {
                    const px = X(L[i]), py = Yp(L[i + 1]);
                    if (i)
                        x.lineTo(px, py);
                    else
                        x.moveTo(px, py);
                }
                x.strokeStyle = 'rgba(15,17,20,.82)';
                x.lineWidth = 1.2;
                x.setLineDash([]);
                x.stroke();
                let pk = 0;
                for (let i = 1; i < L.length; i += 2)
                    if (L[i] === pm) {
                        pk = i - 1;
                        break;
                    }
                x.fillStyle = 'rgba(15,17,20,.75)';
                x.font = '10px sans-serif';
                x.textBaseline = 'top';
                x.textAlign = X(L[pk]) > w * 0.7 ? 'right' : 'left';
                x.fillText('户口极盛 ' + fmtHead(pm), Math.max(4, Math.min(w - 4, X(L[pk]) + (x.textAlign === 'left' ? 4 : -4))), 1);
            }
        }
        x.beginPath();
        x.arc(X(focusPeak.year), Yv(focusPeak.n), 4.5, 0, 7);
        x.fillStyle = '#fff';
        x.fill();
        x.beginPath();
        x.arc(X(focusPeak.year), Yv(focusPeak.n), 3, 0, 7);
        x.fillStyle = '#0f1114';
        x.fill();
        x.fillStyle = 'rgba(15,17,20,.1)';
        x.fillRect(0, Hh - 12, w, 1);
        if (year >= a0 && year <= a1) {
            x.fillStyle = '#0f1114';
            x.fillRect(X(year) - 0.5, 0, 1, Hh - 12);
        }
        renderHumanFocus();
    }
    // ---------- 渐变层：先在粗网格上把各区块的颜色按面积加权平均（预乘透明度），再双线性插值回半分辨率 ----------
    // 相邻两种颜色之间自然形成过渡地带；颜色的浓淡来自每个区块自己的强度（治理强度 / 传入久暂）
    const GB = 3;
    let gv = null, gctx = null, gimg = null, gbuf = null, gR, gG, gB, gA, crisp, prevGA = null, cR, cG, cB, cAa, cN, CW = 0, CH = 0, UXr, UYr, UZr;
    function prepGradient() {
        gv = document.createElement('canvas');
        gv.width = H.W;
        gv.height = H.H;
        gctx = gv.getContext('2d');
        gimg = gctx.createImageData(H.W, H.H);
        gbuf = gimg.data;
        const n = H.nR + 1;
        gR = new Float32Array(n);
        gG = new Float32Array(n);
        gB = new Float32Array(n);
        gA = new Float32Array(n);
        crisp = new Uint8Array(n);
        prevGA = null;
        CW = Math.ceil(H.W / GB);
        CH = Math.ceil(H.H / GB);
        cR = new Float32Array(CW * CH);
        cG = new Float32Array(CW * CH);
        cB = new Float32Array(CW * CH);
        cAa = new Float32Array(CW * CH);
        cN = new Float32Array(CW * CH);
        for (let i = 0; i < H.regionOf.length; i++)
            if (H.regionOf[i]) {
                const y = (i / H.W) | 0, x = i - y * H.W;
                cN[((y / GB) | 0) * CW + ((x / GB) | 0)]++;
            }
        UXr = new Float64Array(n);
        UYr = new Float64Array(n);
        UZr = new Float64Array(n);
        for (let r = 1; r < n; r++) {
            const lon = H.cx[r] / H.FW * 2 * Math.PI, lat = (0.5 - H.cy[r] / H.FH) * Math.PI;
            UXr[r] = Math.cos(lat) * Math.cos(lon);
            UYr[r] = Math.cos(lat) * Math.sin(lon);
            UZr[r] = Math.sin(lat);
        }
    }
    const kmR = (a, b) => { const dx = UXr[a] - UXr[b], dy = UYr[a] - UYr[b], dz = UZr[a] - UZr[b]; return Math.sqrt(dx * dx + dy * dy + dz * dz) * (H.Rkm || 6371); };
    let gradientKernel;
    function bindGradient(instance) {
        gradientKernel = instance.exports;
    }
    function bindGradientFallback() {
        gradientKernel = null; // JS 兜底即下方 buildGradientJs 原实现
    }
    function buildGradient() {
        const n = H.nR + 1;
        let changed = !prevGA;
        if (!changed)
            for (let r = 1; r < n; r++)
                if (gA[r] !== prevGA[r * 4] || (gA[r] && (gR[r] !== prevGA[r * 4 + 1] || gG[r] !== prevGA[r * 4 + 2] || gB[r] !== prevGA[r * 4 + 3]))) {
                    changed = true;
                    break;
                }
        if (!changed)
            return;
        if (!prevGA)
            prevGA = new Float32Array(n * 4);
        for (let r = 1; r < n; r++) {
            prevGA[r * 4] = gA[r];
            prevGA[r * 4 + 1] = gR[r];
            prevGA[r * 4 + 2] = gG[r];
            prevGA[r * 4 + 3] = gB[r];
        }
        const W = H.W, Hh = H.H, reg = H.regionOf;
        const own = layer === 'state' || layer === 'sys' || layer === 'prov' ? .74 : 0;
        if (gradientKernel && typeof gradientKernel.gradient_prepare === 'function') {
            const { memory, gradient_prepare, gradient_buffer, gradient_run } = gradientKernel;
            const cells = W * Hh, coarse = CW * CH;
            if (gradient_prepare(cells, n, coarse, cells * 4)) {
                let buffer = memory.buffer;
                new Uint32Array(buffer, gradient_buffer(0), cells).set(reg);
                new Float32Array(buffer, gradient_buffer(1), n).set(gR);
                new Float32Array(buffer, gradient_buffer(2), n).set(gG);
                new Float32Array(buffer, gradient_buffer(3), n).set(gB);
                new Float32Array(buffer, gradient_buffer(4), n).set(gA);
                new Uint8Array(buffer, gradient_buffer(5), n).set(crisp);
                new Float32Array(buffer, gradient_buffer(10), coarse).set(cN);
                gradient_run(W, Hh, GB, CW, CH, own);
                buffer = memory.buffer;
                cR.set(new Float32Array(buffer, gradient_buffer(6), coarse));
                cG.set(new Float32Array(buffer, gradient_buffer(7), coarse));
                cB.set(new Float32Array(buffer, gradient_buffer(8), coarse));
                cAa.set(new Float32Array(buffer, gradient_buffer(9), coarse));
                gbuf.set(new Float32Array(buffer, gradient_buffer(11), cells * 4));
            } else {
                buildGradientJs(W, Hh, reg, n, own);
            }
        } else {
            buildGradientJs(W, Hh, reg, n, own);
        }
        gctx.putImageData(gimg, 0, 0);
    }
    function buildGradientJs(W, Hh, reg, n, own) {
        cR.fill(0);
        cG.fill(0);
        cB.fill(0);
        cAa.fill(0);
        for (let y = 0; y < Hh; y++) {
            const cy = ((y / GB) | 0) * CW;
            for (let x = 0; x < W; x++) {
                const r = reg[y * W + x];
                if (!r)
                    continue;
                const a = gA[r];
                if (!a)
                    continue;
                const k = cy + ((x / GB) | 0);
                cR[k] += gR[r] * a;
                cG[k] += gG[r] * a;
                cB[k] += gB[r] * a;
                cAa[k] += a;
            }
        }
        for (let k = 0; k < cN.length; k++)
            if (cN[k]) {
                cR[k] /= cN[k];
                cG[k] /= cN[k];
                cB[k] /= cN[k];
                cAa[k] /= cN[k];
            }
        gbuf.fill(0);
        for (let y = 0; y < Hh; y++) {
            const v = (y + 0.5) / GB - 0.5, y0 = Math.max(0, Math.min(CH - 1, Math.floor(v))), y1 = Math.min(CH - 1, y0 + 1), fy = Math.max(0, Math.min(1, v - y0));
            for (let x = 0; x < W; x++) {
                const i = y * W + x, r = reg[i];
                if (!r || crisp[r])
                    continue;
                const u = (x + 0.5) / GB - 0.5, xf = Math.floor(u), fx = u - xf, x0 = ((xf % CW) + CW) % CW, x1 = (x0 + 1) % CW;
                let sw = 0, R0 = 0, G0 = 0, B0 = 0, A0 = 0;
                const acc = (k, w) => { if (!cN[k] || !w)
                    return; sw += w; R0 += cR[k] * w; G0 += cG[k] * w; B0 += cB[k] * w; A0 += cAa[k] * w; };
                acc(y0 * CW + x0, (1 - fx) * (1 - fy));
                acc(y0 * CW + x1, fx * (1 - fy));
                acc(y1 * CW + x0, (1 - fx) * fy);
                acc(y1 * CW + x1, fx * fy);
                if (!sw || A0 <= 0)
                    continue;
                // 松散政权仍按距离渐淡，但在区域内以当年的本国颜色为主，避免相邻诸部混成一片。
                const al = A0 / sw * (1 - own) + gA[r] * own, o = i * 4;
                gbuf[o] = R0 / A0 * (1 - own) + gR[r] * own;
                gbuf[o + 1] = G0 / A0 * (1 - own) + gG[r] * own;
                gbuf[o + 2] = B0 / A0 * (1 - own) + gB[r] * own;
                gbuf[o + 3] = al * 255;
            }
        }
    }
    // 凹形疆域、湖泊和飞地不能把国名或省名挤进邻国。
    function labelPoint(regs, x, y) {
        const W = H.FW, row = Math.floor(y), col = ((Math.floor(x) % W) + W) % W;
        const at = row >= 0 && row < H.FH ? H.regionF[row * W + col] : 0;
        if (at > 0 && regs.includes(at))
            return [x, y];
        let best = null, distance = Infinity;
        for (const r of regs) {
            if (!regionLabelPoints.has(r)) {
                let point = null, dmin = Infinity;
                for (let i = pxOff[r]; i < pxOff[r + 1]; i++) {
                    const f = pxList[i], py = Math.floor(f / W) + 0.5, px = f % W + 0.5;
                    let dx = Math.abs(px - H.cx[r]);
                    dx = Math.min(dx, W - dx);
                    const d = dx * dx + (py - H.cy[r]) ** 2;
                    if (d < dmin) {
                        dmin = d;
                        point = [px, py];
                    }
                }
                regionLabelPoints.set(r, point);
            }
            const point = regionLabelPoints.get(r);
            if (!point)
                continue;
            let dx = Math.abs(point[0] - x);
            dx = Math.min(dx, W - dx);
            const d = dx * dx + (point[1] - y) ** 2;
            if (d < distance) {
                distance = d;
                best = point;
            }
        }
        return best;
    }
    // ---------- 着色 ----------
    function recolor() {
        const nR = H.nR, y = year;
        const { byCountry } = diplomacy.at(y), pact = byCountry.get(focusP)?.group;
        const isAlly = p => pact && pact.members.includes(p) && p !== focusP;
        const opponent = layer === 'alliance' ? pact?.against : undefined;
        polN.fill(0);
        ownedN.fill(0);
        const labG = new Map();
        const addLab = (k, name, r, w, s) => {
            let g = labG.get(k);
            if (!g)
                labG.set(k, g = { key: k, name, cs: 0, sn: 0, sy: 0, w: 0, px: 0, regs: [], st: new Float64Array(9) });
            if (H.newW && H.newW[r] > 0.5)
                g.nw = true;
            if (k[0] === 'v' || k[0] === 'p')
                g.regs.push(r);
            g.px += pxOff[r + 1] - pxOff[r]; // 全分辨率像素数：换算成屏幕上的实际大小，决定缩放到哪一级才标名
            const ang = H.cx[r] / (H.W * 2) * 2 * Math.PI;
            g.cs += Math.cos(ang) * w;
            g.sn += Math.sin(ang) * w;
            g.sy += H.cy[r] * w;
            g.w += w;
            if (s)
                g.st[s] += w;
        };
        const provSeen = new Set();
        col[0] = 0;
        key[0] = -9;
        crisp[0] = 0;
        gA[0] = 0;
        if (!rkey || rkey.length !== nR + 1)
            rkey = new Int32Array(nR + 1);
        rkey.fill(-9);
        vasN = {};
        sysTally = { _w: 0, _tribal: 0 };
        const systems = layer==='sys' ? [] : null;
        armyTally = { _w: 0, _tribal: 0 };
        popTally = { sum: 0, area: 0, pop: [0, 0, 0, 0, 0], ar: [0, 0, 0, 0, 0] };
        for (let r = 1; r <= nR; r++) {
            const s = stageAt(r, y), cu = cultureAt(r, y, s), cuSince = LOG_SINCE;
            let rgb = null, a = 0, grad = false;
            key[r] = cu === null ? -9 : cu; // 发展阶段图层里，不同文明之间也画界线（国家图层按政权）
            let strp = 0;
            pkey[r] = -1;
            const fv = focusP >= 0 && layer !== 'alliance' && FOCUS_LAYERS.has(layer) ? (() => { const o = ownerAt(r, y); return o >= 0 && !inFocus(o, y) && focusVassal(o, y); })() : false;
            fvas[r] = fv ? 1 : 0;
            if (layer === 'alliance') {
                const p = ownerAt(r, y), country = p >= 0 ? countryOf(p, y) : -1;
                key[r] = country;
                if (country >= 0) {
                    polN[p]++;
                    ownedN[country]++;
                    const group = byCountry.get(country)?.group;
                    const target = country === opponent;
                    const selected = focusP >= 0 && inFocus(country, y);
                    // 同盟图由盟约着色，国界依然保留。只在聚焦后突出共同防范的对象。
                    const highlight = group && (focusP < 0 || isAlly(country) || selected);
                    rgb = target ? rivalColor(pact) : highlight ? group.color : selected ? mapColor(country) : [220, 214, 201];
                    a = target || highlight || selected ? .89 : .43;
                    rkey[r] = target ? -2 : highlight ? group.id : -1;
                    if (highlight || target || selected)
                        addLab('p' + country + ':' + H.landComp[r], '', r, H.area[r], s);
                }
            }
            else if (layer === 'state' || layer === 'prov') {
                const p = ownerAt(r, y), country = p >= 0 ? countryOf(p, y) : -1;
                key[r] = country >= 0 ? country : -9;
                rkey[r] = country >= 0 ? realmAt(country, y) : -9;
                if (p >= 0) {
                    rgb = mapColor(country);
                    if (layer === 'state' && (inFocus(p, y) || fv || isAlly(p)))
                        addLab('p' + p + ':' + H.landComp[r], '', r, H.area[r], s);
                    polN[p]++;
                    ownedN[countryOf(p, y)]++;
                    const cp = capAt(p, y), cs = cp ? stageAt(cp[2], y) : 4;
                    if (isRebel(p, y)) {
                        rgb = mix(rgb, [200, 40, 32], 0.55);
                        a = 0.8;
                        strp = 1;
                        pkey[r] = -2;
                    } // 起义军控制：红色斜纹
                    else if (cs <= 2 || looseAtY(H.polities[p], y)) {
                        grad = true;
                        a = (layer === 'prov' ? 0.4 : 0.88) * Math.max(0.3, Math.min(1, 1.25 - kmR(cp ? cp[2] : r, r) / (cs <= 3 ? 320 : 900)));
                    } // 只有游牧、部落、落后政体与酋邦画成由都城向外渐淡；城邦、王国已是成形的国家，画实色（古典时代的列国不是“落后文明”）
                    else {
                        a = layer === 'state' ? .85 : .74;
                        const v = orgAt(p, y) ? provAt(r, y) : -2;
                        pkey[r] = v;
                        if (v === -1) {
                            if (y - ownSince(r, y) < OCC_YEARS)
                                strp = 1;
                            else
                                a = 0.5;
                        } // 新占领、尚未建制：斜纹；久已据有却在行政所及之外的边地只淡涂，不算“被占领”
                        else if (layer === 'prov' && v >= 0) {
                            rgb = H.provinces[v].color;
                            addLab('v' + v, provName(v, y), r, H.area[r], 0);
                            provSeen.add(v);
                        }
                        else if (layer === 'prov')
                            a = 0.35;
                    }
                }
                else if (s >= 1) {
                    rgb = FARMER;
                    a = 0.2;
                    grad = true;
                }
            }
            else if (layer === 'sys') {
                const p = ownerAt(r, y), country = p >= 0 ? countryOf(p, y) : -1;
                key[r] = p >= 0 ? (isRebel(p, y) ? p : country) : -9;
                rkey[r] = country >= 0 && !isRebel(p, y) ? realmAt(country, y) : key[r];
                if (p >= 0) {
                    polN[p]++;
                    ownedN[country]++;
                    const top = rkey[r], cl = systems[p] ??= sysAt(p, y);
                    rgb = sysColor(cl);
                    a = 0.8;
                    if (top !== country && !isRebel(p, y))
                        rgb = mix(rgb, [255, 255, 255], 0.22);
                    if (cl === 'rebel')
                        strp = 1;
                    else if (cl === 'tribal' || cl === 'nomad' || cl==='arcane-tribal' || cl==='arcane-nomad' || looseAtY(H.polities[p], y)) {
                        const cp = capAt(p, y), cs = cp ? stageAt(cp[2], y) : 3;
                        grad = true;
                        a = 0.88 * Math.max(0.3, Math.min(1, 1.25 - kmR(cp ? cp[2] : r, r) / (cs <= 3 ? 320 : 900)));
                    }
                    const T = sysTally[cl] || (sysTally[cl] = { w: 0, ps: new Map() });
                    T.w += H.weight[r];
                    T.ps.set(country, (T.ps.get(country) || 0) + 1);
                    sysTally._w += H.weight[r];
                    if (inFocus(p, y) || fv)
                        addLab('p' + p + ':' + H.landComp[r], '', r, H.area[r], s);
                }
                else if (s >= 1) {
                    rgb = FARMER;
                    a = 0.2;
                    grad = true;
                    sysTally._w += H.weight[r];
                    sysTally._tribal += H.weight[r];
                }
            }
            else if (layer === 'army') {
                const p = ownerAt(r, y);
                key[r] = p >= 0 ? p : -9;
                if (p >= 0) {
                    polN[p]++;
                    ownedN[countryOf(p, y)]++;
                    const k = isRebel(p, y) ? 'levy' : (G.MilitaryUI.msysAt(H, p, y) || 'levy'), S = G.Military.SYSTEMS[k];
                    rgb = mix(S.color, [255, 255, 255], [0.42, 0.52, 0.34, 0.47][((p * 2654435761) >>> 0) % 4]);
                    a = 0.8;
                    if (isRebel(p, y))
                        strp = 1;
                    const T = armyTally[k] || (armyTally[k] = { w: 0, ps: new Map() });
                    T.w += H.weight[r];
                    T.ps.set(countryOf(p, y), (T.ps.get(countryOf(p, y)) || 0) + 1);
                    armyTally._w += H.weight[r];
                    if (inFocus(p, y) || fv)
                        addLab('p' + p + ':' + H.landComp[r], '', r, H.area[r], s);
                }
                else if (s >= 1) {
                    rgb = FARMER;
                    a = 0.2;
                    grad = true;
                    armyTally._w += H.weight[r];
                    armyTally._tribal += H.weight[r];
                }
            }
            else if (layer === 'stage') {
                if (ideaSel >= 0 && H.ideas) {
                    const t = ideaAt(ideaSel, r);
                    if (t <= y) {
                        rgb = STAGE_COL[H.ideas[ideaSel].s];
                        a = 0.42 + 0.4 * Math.min(1, (y - t) / 200);
                        key[r] = 1;
                    }
                    else if (s >= 1) {
                        rgb = [176, 170, 160];
                        a = 0.5;
                        key[r] = 0;
                    }
                }
                else if (s >= 1) {
                    rgb = STAGE_COL[s];
                    a = s >= 3 ? 0.74 : 0.5;
                }
            } /* 思潮：默认按接纳到的阶段着色；选中一条思潮则看它的传播 */
            else if (layer === 'dejure') {
                const DJ = H.dejure, t = DJ ? G.HistoryDejure.topAt(DJ, r, y) : -1, p = ownerAt(r, y);
                key[r] = t >= 0 ? t : -9; // 法理：最高法理头衔；被他国占据的法理之地画斜纹
                if (p >= 0) {
                    polN[p]++;
                    ownedN[countryOf(p, y)]++;
                }
                if (t >= 0) {
                    const X = DJ.titles[t], h = G.HistoryDejure.holderAt(X, y);
                    rgb = X.color;
                    a = h < 0 ? 0.4 : X.rank === 'e' ? 0.82 : 0.74;
                    if (!djCard || djIn(t, y))
                        addLab('j' + t, djName(X), r, H.area[r], 0);
                    if (h >= 0 && p >= 0 && realmAt(countryOf(p, y), y) !== realmAt(h, y))
                        strp = 1;
                }
                if (djCard && rgb) {
                    if (!djIn(t, y)) {
                        rgb = mix(rgb, [208, 203, 194], 0.85);
                        a = Math.min(a, 0.26);
                        strp = 0;
                    }
                    else
                        a = Math.max(a, 0.66);
                } // 选中一个头衔：其法理之外变灰，之内（含空缺）画足
                if (!rgb && s >= 1) {
                    rgb = FARMER;
                    a = 0.2;
                    grad = true;
                }
            } // 只有尚无法理的人居之地才画部族底色（以前未选头衔时会把所有头衔的颜色盖掉）
            else if (layer === 'pop') {
                const pp = regPopAt(r, y), ar = H.area[r];
                if (pp >= 1 && ar > 0) {
                    const ps = popPos(pp / ar), b = Math.min(4, Math.floor(ps));
                    rgb = popColor(ps);
                    a = 0.55 + 0.35 * Math.min(1, ps / 4);
                    grad = true;
                    popTally.sum += pp;
                    popTally.area += ar;
                    popTally.pop[b] += pp;
                    popTally.ar[b] += ar;
                }
            } // 人口：当年的区块人口密度
            else if (layer === 'culture') {
                if (cu !== null) {
                    rgb = cuColor(cu);
                    a = cu === -1 ? 0.25 : 0.32 + 0.5 * Math.min(1, (y - cuSince) / 700);
                    grad = true;
                }
            } // 辐射圈：传入越久越浓
            else {
                const f = religionAt(r, y, cu), fSince = LOG_SINCE;
                key[r] = f === null ? -9 : f >= 0 ? f : -100 + (cu || 0);
                if (f === null) { }
                else if (f >= 0) {
                    rgb = relColor(f);
                    a = 0.32 + 0.5 * Math.min(1, (y - fSince) / 500);
                    if (!relCard || relCard.f === f)
                        addLab('r' + f, H.religions[f].name, r, H.area[r], 0);
                }
                else {
                    rgb = mix(cuColor(cu), [250, 246, 236], 0.55);
                    a = 0.32;
                }
                if (relCard && rgb && f !== relCard.f) {
                    rgb = mix(rgb, [208, 203, 194], 0.82);
                    a = Math.min(a, 0.3);
                }
                else if (relCard && rgb)
                    a = Math.max(a, 0.7); // 选中一个宗教：其余信仰变灰
                grad = f !== null;
            }
            if (layer !== 'alliance' && focusP >= 0 && FOCUS_LAYERS.has(layer) && !fv) {
                const o = ownerAt(r, y);
                if (!inFocus(o, y) && !(layer === 'state' && isAlly(o)) && rgb) {
                    rgb = mix(rgb, [208, 203, 194], 0.82);
                    a = Math.min(a, 0.32);
                    strp = 0;
                }
            } // 单国视角：其他国家变灰
            if (grad) {
                crisp[r] = 0;
                col[r] = VEIL;
                gR[r] = rgb[0];
                gG[r] = rgb[1];
                gB[r] = rgb[2];
                gA[r] = Math.round(a * 16) / 16;
            }
            else {
                crisp[r] = rgb ? 1 : 0;
                col[r] = rgb ? overVeil(rgb, a) : VEIL;
                gA[r] = 0;
            }
            if (strp)
                col[r] = (col[r] & 0x00ffffff) | (((col[r] >>> 24) - 1) << 24) >>> 0;
            stripe[r] = strp; // 斜纹区块颜色略作区分以便增量重涂
            if (layer !== 'pop' && layer !== 'religion' && layer !== 'state' && layer !== 'alliance' && layer !== 'sys' && layer !== 'army' && layer !== 'dejure' && cu !== null && cu !== -1)
                addLab(cu >= 0 ? 'c' + cu : 'a' + (-2 - cu), cu >= 0 ? H.civs[cu].name : H.ancient[-2 - cu].name, r, H.area[r], s);
        }
        // 清晰层：全分辨率区块编号图查色，只重涂变了颜色的区块
        {
            let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, first = prevCol[0] === 1;
            for (let r = 1; r <= nR; r++) {
                const c = col[r];
                if (c === prevCol[r])
                    continue;
                prevCol[r] = c;
                if (stripe[r]) {
                    const c2 = overVeil([c & 255, (c >> 8) & 255, (c >> 16) & 255], .72), FW = H.FW;
                    for (let i = pxOff[r]; i < pxOff[r + 1]; i++) {
                        const px = pxList[i], yy = (px / FW) | 0;
                        buf[px] = (px - yy * FW + yy) % 4 === 0 ? c2 : c;
                    }
                }
                else
                    for (let i = pxOff[r]; i < pxOff[r + 1]; i++)
                        buf[pxList[i]] = c;
                const b = 4 * r;
                if (pxBox[b + 2] < 0)
                    continue;
                if (pxBox[b] < x0)
                    x0 = pxBox[b];
                if (pxBox[b + 1] < y0)
                    y0 = pxBox[b + 1];
                if (pxBox[b + 2] > x1)
                    x1 = pxBox[b + 2];
                if (pxBox[b + 3] > y1)
                    y1 = pxBox[b + 3];
            }
            prevCol[0] = 0;
            if (first)
                ovCtx.putImageData(img, 0, 0);
            else if (x1 >= 0)
                ovCtx.putImageData(img, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
        }
        buildGradient();
        // 界线只画在清晰层上（古典时代以后的国家、发展阶段）
        const O = H.outline;
        edgePath = new Path2D();
        vasEdgePath = new Path2D();
        fvEdgePath = new Path2D();
        fvEdgePath.segs = [];
        provEdgePath = new Path2D();
        edgePath.segs = [];
        vasEdgePath.segs = [];
        provEdgePath.segs = [];
        for (let k = 0; k < O.segA.length; k++) {
            const a = O.segA[k], b = O.segB[k];
            if ((fvas[a] || fvas[b]) && a && b && key[a] !== key[b]) {
                fvEdgePath.addPath(segPath[k]);
                fvEdgePath.segs.push(k);
                continue;
            } // 单国视角：附庸一圈虚线（与宗主之间、与外国之间都是）
            if (!crisp[a] && !crisp[b])
                continue;
            if (layer === 'alliance') {
                if (key[a] === key[b]) continue;
                const samePact = rkey[a] >= 0 && rkey[a] === rkey[b];
                const neutral = (rkey[a] === -1 || rkey[a] === -9) && (rkey[b] === -1 || rkey[b] === -9);
                const path = samePact ? vasEdgePath : neutral ? provEdgePath : edgePath;
                path.addPath(segPath[k]);
                path.segs.push(k);
            }
            else if (key[a] !== key[b] && (layer === 'state' || layer === 'prov' || layer === 'sys') && rkey[a] >= 0 && rkey[a] === rkey[b]) {
                vasEdgePath.addPath(segPath[k]);
                vasEdgePath.segs.push(k);
            } // 宗主与附庸之间：虚线（同一宗藩体系）
            else if (layer === 'sys' && key[a] !== key[b] && crisp[a] && crisp[b] && col[a] === col[b] && !stripe[a] && !stripe[b]) {
                provEdgePath.addPath(segPath[k]);
                provEdgePath.segs.push(k);
            } // 制度图：同一制度的邻国之间只画细线，制度连成一片
            else if (key[a] !== key[b] || (layer !== 'state' && layer !== 'prov' && col[a] !== col[b])) {
                edgePath.addPath(segPath[k]);
                edgePath.segs.push(k);
            }
            else if ((layer === 'state' || layer === 'prov') && pkey[a] !== pkey[b] && pkey[a] !== -2 && pkey[b] !== -2) {
                provEdgePath.addPath(segPath[k]);
                provEdgePath.segs.push(k);
            }
        } // 国界粗线，国内省界细虚线
        labels = [];
        for (const g of labG.values()) {
            if (g.w <= 0)
                continue;
            let ang = Math.atan2(g.sn, g.cs);
            if (ang < 0)
                ang += 2 * Math.PI;
            let name = g.name, tribal = false;
            if (g.key[0] === 'p') {
                {
                    const pp = +g.key.slice(1).split(':')[0], cq = capAt(pp, y);
                    tribal = !!looseAtY(H.polities[pp], y) || !cq || stageAt(cq[2], y) <= 2;
                } /* 部落、游牧与松散政体：全图时让位给成形的国家 */
                const [ps, lcs] = g.key.slice(1).split(':'), p = +ps;
                name = polName(p, y, isRebel(p, y) ? polN[p] : ownedN[p]);
                if (p === opponent)
                    g.sub = '共同对手';
                else if (isAlly(p) && (layer === 'state' || layer === 'alliance'))
                    g.sub = '盟国';
                else if (layer === 'alliance' && p === focusP)
                    g.sub = '本国';
                else if (isRebel(p, y))
                    g.rebel = true;
                else {
                    const lg = liegeAt(p, y);
                    if (lg >= 0 && lg !== p)
                        g.sub = '附庸 · 奉' + polName(lg, y, Math.max(1, ownedN[lg] || 1)) + '为宗主';
                }
                const cp = capAt(p, y);
                if (lcs !== undefined && cp && String(H.landComp[cp[2]]) !== lcs) {
                    if (g.w < 40000 || (layer === 'alliance' && focusP >= 0))
                        continue;
                    if (g.nw && !(H.newW[cp[2]] > 0.5))
                        name = unpre(polNameEntry(p, y)[1] + polTitlesAt(p, y).colony);
                }
            } // 跨海的部分：另标“某国殖民地”
            else if (layer === 'stage' && g.key[0] !== 'r') {
                let bs = 0, bw = 0;
                for (let s = 1; s <= 8; s++)
                    if (g.st[s] > bw) {
                        bw = g.st[s];
                        bs = s;
                    }
                const names = g.key[0] === 'c' ? H.civs[+g.key.slice(1)].stageNames : H.ancient[+g.key.slice(1)].stageNames;
                if (bs)
                    name = name.replace(/文明$/, '') + ' · ' + names[bs];
            }
            const isV = g.key[0] === 'v';
            const point = g.regs.length ? labelPoint(g.regs, ang / (2 * Math.PI) * H.FW, g.sy / g.w) : [ang / (2 * Math.PI) * H.FW, g.sy / g.w];
            if (!point)
                continue;
            // 聚焦盟约时，狭小的盟国可能夹在两个长国名之间。次选位置仍须在本国境内。
            const sites = layer === 'alliance' && focusP >= 0
                ? g.regs.map(r => labelPoint([r], H.cx[r], H.cy[r])).filter(Boolean)
                    .sort((a, b) => Math.hypot(a[0] - point[0], a[1] - point[1]) - Math.hypot(b[0] - point[0], b[1] - point[1]))
                : null;
            labels.push({ name, sites, x: point[0], y: point[1], px: g.px, prov: isV, tribal, ancient: g.key[0] === 'a', state: g.key[0] === 'p', rebel: !!g.rebel, sub: g.sub });
        }
        labels.sort((a, b) => b.px - a.px);
        provCount = provSeen.size;
        shownYear = y;
        shownLayer = layer;
        dirty = false;
        if (layer === 'state' || layer === 'alliance' || layer === 'prov' || layer === 'sys' || layer === 'army' || layer === 'dejure' || layer === 'pop')
            renderLegend();
    }
    // ---------- 国名分级 ----------
    // 全图只标大国：按疆域在屏幕上的实际大小排名并限额，部落、游牧与附庸往后排；放大一级放出中等国家，再放大才标小国、部落与宗主注记。
    // 名字比疆域还宽的不标，等放大后再出现，免得一片字压着一片字。
    const labFont = (l, fs) => `${l.ancient ? 'italic ' : ''}${fs >= 17 && !l.tribal ? 700 : 500} ${fs}px ${SERIF}`;
    function labTier(map) { const zr = map.zoomRel(); return focusP >= 0 ? 2 : zr < 1.6 ? 0 : zr < 3.2 ? 1 : 2; }
    function placeLabels(c, map, ks, free) {
        const v = map.view, W = map.W, s = v.s, unit = W / H.FW * s, tier = labTier(map), area = map.vw * map.vh;
        const budget = Math.max(8, Math.round(area / [85000, 40000, 21500][tier]));
        const fit = [1.55, 1.65, 1.85][tier], hasSpace = 'letterSpacing' in c;
        const cand = [];
        for (const l of labels) {
            const span = Math.sqrt(l.px) * unit;
            if (layer !== 'alliance' && span < (l.tribal ? 33 : l.prov ? 21 : 26))
                continue;
            cand.push([span * (l.tribal ? (tier === 0 ? 0.45 : 0.7) : 1) * (l.sub ? 0.75 : 1) * (l.rebel ? 0.8 : 1), span, l]);
        }
        cand.sort((a, b) => b[0] - a[0]);
        const out = [];
        let n = 0;
        for (const [, span, l] of cand) {
            if (n >= budget)
                break;
            const maxSize = l.prov ? 15 : l.tribal ? 17 : tier ? 23 : 19;
            let fs = Math.round(Math.max(11.5, Math.min(maxSize, 8 + span / 10)) * 2) / 2, ls = 0, w = 0;
            for (let tries = 0; tries < 3; tries++) { // 放不下就先缩小字号、去掉字距，再放不下才留到下一级
                ls = hasSpace && !l.prov && fs >= 17 && [...l.name].length <= 7 && !/[·\s]/.test(l.name) ? Math.round(fs * 0.16) : 0;
                c.font = labFont(l, fs);
                if (ls)
                    c.letterSpacing = ls + 'px';
                w = c.measureText(l.name).width;
                if (ls)
                    c.letterSpacing = '0px';
                if (w <= span * fit || fs <= 11)
                    break;
                fs = Math.max(11, Math.floor(fs * span * fit / w * 2) / 2);
            }
            if (!(layer === 'alliance' && focusP >= 0) && w > span * fit && !(tier === 2 && span > 60))
                continue;
            let hit = false;
            for (const k of ks) {
                let sx = v.x + (k * W + l.x) * s, sy = v.y + l.y * s;
                if (sx < -200 || sx > map.vw + 200 || sy < -40 || sy > map.vh + 40)
                    continue;
                const room = (x, y) => free(x - w / 2 - 7, y - fs / 2 - 5, x + w / 2 + 7, y + fs / 2 + 5);
                if (!room(sx, sy)) {
                    const site = l.sites?.find(([x, y]) => room(v.x + (k * W + x) * s, v.y + y * s));
                    if (!site) continue;
                    sx = v.x + (k * W + site[0]) * s;
                    sy = v.y + site[1] * s;
                }
                const o = { l, sx, sy, fs, ls, w, sub: null };
                if (l.sub && tier === 2 && (fs >= 15 || layer === 'alliance') && (focusP >= 0 || map.zoomRel() >= 7)) {
                    const f2 = Math.max(9.5, Math.min(12, fs * 0.58)), sy2 = sy + fs / 2 + f2 / 2 + 7;
                    c.font = `600 ${f2}px ${SERIF}`;
                    const w2 = c.measureText(l.sub).width;
                    if (free(sx - w2 / 2 - 2, sy2 - f2 / 2 - 1, sx + w2 / 2 + 2, sy2 + f2 / 2 + 1))
                        o.sub = [f2, sy2];
                } // 附庸：放大后在国名下注明宗主
                out.push(o);
                hit = true;
            }
            if (hit)
                n++;
        }
        return out;
    }
    function drawLabels(c, placed) {
        for (const { l, sx, sy, fs, ls, sub } of placed) {
            c.font = labFont(l, fs);
            if (ls)
                c.letterSpacing = ls + 'px';
            const x = sx + ls / 2; // 字距会在末尾多出半格，往回挪齐
            c.strokeStyle = 'rgba(255,253,246,.94)';
            c.lineWidth = fs >= 17 ? 4 : 3.2;
            c.strokeText(l.name, x, sy);
            c.fillStyle = l.rebel ? '#a01e14' : l.tribal ? '#63544a' : l.ancient ? '#5a4632' : fs >= 17 ? '#1d1a17' : '#2b2622';
            c.fillText(l.name, x, sy);
            if (ls)
                c.letterSpacing = '0px';
            if (sub) {
                c.font = `600 ${sub[0]}px ${SERIF}`;
                c.lineWidth = 3;
                c.strokeText(l.sub, sx, sub[1]);
                c.fillStyle = l.sub === '盟国' ? '#075952' : l.sub === '共同对手' ? '#982e22' : '#7a5a2a';
                c.fillText(l.sub, sx, sub[1]);
            }
        }
    }
    let shoreOverlay;
    function drawOverlay(c, map, ks) {
        if (!on || !H || !ov)
            return;
        if (dirty || Math.floor(shownYear) !== Math.floor(year) || stateRevision(shownYear) !== stateRevision(year) || shownLayer !== layer)
            recolor();
        const v = map.view, dpr = map.dpr, W = map.W, Hh = map.H, s = v.s;
        c.save();
        c.imageSmoothingEnabled = true;
        c.imageSmoothingQuality = map.motionFrame ? 'low' : 'high';
        const each = (x, fn) => { for (const k of ks) {
            x.setTransform(dpr * s, 0, 0, dpr * s, dpr * (v.x + k * W * s), dpr * v.y);
            fn(k);
        } };
        const canvas = app.historyShore ? (shoreOverlay ||= document.createElement('canvas')) : null;
        if (canvas && (canvas.width !== c.canvas.width || canvas.height !== c.canvas.height)) {
            canvas.width = c.canvas.width;
            canvas.height = c.canvas.height;
        }
        const paint = canvas ? canvas.getContext('2d') : c;
        if (canvas) {
            paint.setTransform(1, 0, 0, 1, 0, 0);
            paint.clearRect(0, 0, canvas.width, canvas.height);
            paint.imageSmoothingQuality = c.imageSmoothingQuality;
        }
        each(paint, () => {
            paint.drawImage(ov, 0, 0, W, Hh);
            paint.drawImage(gv, 0, 0, W, Hh);
        });
        each(paint, k => {
            const c = paint;
            const edgePath_ = culledEdges(edgePath, map, k), vasEdgePath_ = culledEdges(vasEdgePath, map, k), provEdgePath_ = culledEdges(provEdgePath, map, k);
            c.lineJoin = 'round';
            c.lineCap = 'round';
            const zr = map.zoomRel();
            if (provEdgePath && (layer === 'prov' || layer === 'alliance' || zr >= 3.5)) {
                c.strokeStyle = layer === 'prov' ? 'rgba(69,54,49,.55)' : layer === 'alliance' ? 'rgba(89,78,68,.26)' : 'rgba(72,61,59,.30)';
                c.lineWidth = (layer === 'prov' ? 1.05 : .77) / s;
                c.setLineDash(layer === 'sys' || layer === 'alliance' ? [] : [3 / s, 2.5 / s]);
                c.stroke(provEdgePath_);
                c.setLineDash([]);
            }
            const border = (path, width, color, dash) => {
                c.setLineDash(dash);
                if (zr >= 1.8) {
                    c.strokeStyle = 'rgba(255,253,246,.83)';
                    c.lineWidth = (width + 2.1) / s;
                    c.stroke(path);
                }
                c.strokeStyle = color;
                c.lineWidth = width / s;
                c.stroke(path);
                c.setLineDash([]);
            };
            // 沿边界压一层浅墨，再落细线。全图阶段不描宽边，避免小国挤成黑块。
            if ((layer === 'state' || layer === 'alliance') && zr >= 2.2) {
                c.strokeStyle = 'rgba(79,48,41,.075)';
                c.lineWidth = Math.min(10, 3 + zr) / s;
                c.stroke(edgePath_);
            }
            if (layer === 'alliance')
                border(vasEdgePath_, 1, 'rgba(75,54,55,.55)', []);
            else
                border(vasEdgePath_, zr >= 3 ? 1.55 : 1, 'rgba(79,53,58,.80)', [7 / s, 4 / s]);
            border(edgePath_, zr < 1.8 ? .82 : zr < 5 ? 1.25 : 1.75, 'rgba(64,45,50,.83)', []);
            if (provPath) {
                c.strokeStyle = 'rgba(255,255,255,.95)';
                c.lineWidth = 4.5 / s;
                c.setLineDash(provPath.gone ? [5 / s, 4 / s] : []);
                c.stroke(provPath.p);
                c.strokeStyle = provPath.gone ? 'rgba(120,96,70,.9)' : 'rgba(176,58,46,.95)';
                c.lineWidth = 2.2 / s;
                c.stroke(provPath.p);
                c.setLineDash([]);
            }
            if (fvEdgePath && fvEdgePath.segs.length) {
                const fp = culledEdges(fvEdgePath, map, k);
                c.strokeStyle = 'rgba(255,253,246,.9)';
                c.lineWidth = 3.4 / s;
                c.stroke(fp);
                c.strokeStyle = 'rgba(112,64,18,.95)';
                c.lineWidth = 1.7 / s;
                c.setLineDash([6 / s, 4 / s]);
                c.stroke(fp);
                c.setLineDash([]);
            }
            if (djPath) {
                c.strokeStyle = 'rgba(255,253,246,.95)';
                c.lineWidth = 4.5 / s;
                c.setLineDash(djPath.gone ? [5 / s, 4 / s] : []);
                c.stroke(djPath.p);
                c.strokeStyle = djPath.gone ? 'rgba(120,96,70,.9)' : 'rgba(38,30,24,.92)';
                c.lineWidth = 2.2 / s;
                c.stroke(djPath.p);
                c.setLineDash([]);
            }
            if (ghostPath && layer !== 'alliance') {
                c.strokeStyle = 'rgba(26,90,200,.85)';
                c.lineWidth = 2 / s;
                c.setLineDash([6 / s, 4 / s]);
                c.stroke(ghostPath);
                c.setLineDash([]);
            }
        }); // 单国视角：鼎盛时的疆域
        if (canvas) {
            paint.setTransform(1, 0, 0, 1, 0, 0);
            paint.globalCompositeOperation = 'destination-in';
            const masked = map.drawSurfaceMask(paint, canvas.width, canvas.height);
            paint.globalCompositeOperation = 'source-over';
            if (masked) {
                c.setTransform(1, 0, 0, 1, 0, 0);
                c.drawImage(canvas, 0, 0);
            }
        }
        c.restore();
    }
    function drawAllianceLinks(c, map, ks) {
        const { active, byCountry } = diplomacy.at(year), chosen = byCountry.get(focusP)?.group;
        const { x, y, s } = map.view, W = map.W;
        const seat = p => {
            const [, i, r] = capAt(p, year), ct = H.cities[i];
            return ct && alive(ct, year) ? [ct.x, ct.y] : [H.cx[r], H.cy[r]];
        };
        c.save();
        c.lineCap = 'round';
        for (const group of active) {
            if (focusP >= 0 && chosen !== group) continue;
            const p = chosen ? focusP : group.members[0];
            const [cx, cy] = seat(p);
            const line = new Path2D(), ends = new Path2D();
            for (const other of group.members) {
                if (other === p) continue;
                const [tx, ty] = seat(other);
                const dx = (tx - cx - Math.round((tx - cx) / W) * W) * s, dy = (ty - cy) * s;
                const d = Math.hypot(dx, dy), bend = Math.min(.19, 62 / d);
                if (d < 14) continue;
                for (const k of ks) {
                    const ax = x + (cx + k * W) * s, ay = y + cy * s;
                    line.moveTo(ax, ay);
                    line.quadraticCurveTo(ax + dx / 2 - dy * bend, ay + dy / 2 + dx * bend, ax + dx, ay + dy);
                    for (const [u, v] of [[ax, ay], [ax + dx, ay + dy]]) {
                        ends.moveTo(u + 3.3, v);
                        ends.arc(u, v, 3.3, 0, Math.PI * 2);
                    }
                }
            }
            c.strokeStyle = 'rgba(255,254,245,.9)';
            c.lineWidth = chosen ? 4 : 3;
            c.stroke(line);
            c.strokeStyle = 'rgb(' + group.color.map(v => Math.round(v * .45)) + ')';
            c.lineWidth = chosen ? 2 : 1.5;
            c.setLineDash([4, 4]);
            c.stroke(line);
            c.setLineDash([]);
            c.fillStyle = '#fffdf4';
            c.fill(ends);
            c.stroke(ends);
        }
        c.restore();
    }
    function drawTop(c, map, ks, free, reserve, overlaps) {
        if (!on || !H)
            return;
        const v = map.view, dpr = map.dpr, W = map.W, s = v.s;
        c.save();
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.lineJoin = 'round';
        const zr = map.zoomRel();
        const military = layer === 'army' || ((layer === 'state' || layer === 'sys' || layer === 'alliance') && (zr >= 2.5 || focusP >= 0));
        const involved = cp => {
            if (layer === 'alliance' && !cp.allies?.attacker?.length && !cp.allies?.defender?.length) return false;
            return focusP < 0 || G.MilitaryUI.involves(cp, p => inFocus(p, year));
        };
        G.MilitaryMap?.layout(map, H, year, military && involved, reserve, overlaps);
        if (layer === 'alliance') drawAllianceLinks(c, map, ks);
        else if (showCities) drawTransport(c, map, ks, zr < 2.5 ? 0 : zr < 7 ? 1 : 2);
        // 重大工程历史回放：按当前年份逐段墨线生长、落成泥金余辉
        tlWorkCache = null;
        if (layer !== 'alliance' && G.PoiRender && app.data?.works?.length) {
            tlWorkCache = G.PoiRender.drawWorks(c, { W, vx: v.x, vy: v.y, s, vw: map.vw, vh: map.vh, lv: map.level(), zr, copies: ks }, app.data.works, { year, detailed: zr >= 7 });
        }
        if (layer === 'stage' && H.ideas)
            H.ideas.forEach((I, k) => {
                if (I.born === null || year < I.born)
                    return; /* 思潮兴起之地：兴起后三百年内标出；选中的思潮一直标出 */
                for (const [ox, oy, orr] of I.origins) {
                    const localYear = ideaAt(k, orr);
                    if (year < localYear || (ideaSel !== k && year > localYear + 300))
                        continue;
                    for (const kk of ks) {
                        const sx = v.x + (kk * W + ox) * s, sy = v.y + oy * s;
                        if (sx < -60 || sx > map.vw + 60 || sy < -30 || sy > map.vh + 30)
                            continue;
                        const col = `rgb(${STAGE_COL[I.s]})`;
                        G.MapIcons.drawBadge(c, sx, sy, 'idea', col, 9, true);
                        free(sx - 10, sy - 10, sx + 10, sy + 10);
                        c.font = `600 12px ${SERIF}`;
                        const t = I.name + ' · 兴起', w = c.measureText(t).width;
                        if (free(sx + 12, sy - 9, sx + 16 + w, sy + 9)) {
                            c.textAlign = 'left';
                            c.strokeStyle = 'rgba(255,255,255,.92)';
                            c.lineWidth = 3.5;
                            c.strokeText(t, sx + 13, sy);
                            c.fillStyle = col;
                            c.fillText(t, sx + 13, sy);
                            c.textAlign = 'center';
                        }
                    }
                }
            });
        H.cradles.forEach(cr => {
            if (year < cr.year || eraIdx(year) > 3 || (layer !== 'stage' && layer !== 'culture' && year - cr.year > 300))
                return; /* 摇篮只在史前与城邦时代标出 */
            for (const k of ks) {
                const sx = v.x + (k * W + cr.x) * s, sy = v.y + cr.y * s;
                if (sx < -60 || sx > map.vw + 60 || sy < -30 || sy > map.vh + 30)
                    continue;
                G.MapIcons.drawBadge(c, sx, sy, 'cradle', G.MapView.HER_COL.culture, 9);
                c.font = `600 12px ${SERIF}`;
                const t = cr.name + ' · 摇篮', w = c.measureText(t).width;
                free(sx - 10, sy - 10, sx + 10, sy + 10);
                if (free(sx + 11, sy - 9, sx + 15 + w, sy + 9)) {
                    c.textAlign = 'left';
                    c.strokeStyle = 'rgba(255,255,255,.92)';
                    c.lineWidth = 3.5;
                    c.strokeText(t, sx + 13, sy);
                    c.fillStyle = G.MapView.HER_COL.culture;
                    c.fillText(t, sx + 12, sy);
                    c.textAlign = 'center';
                }
            }
        });
        if (layer === 'religion')
            H.religions.forEach((rg, f) => {
                if (year < rg.founded)
                    return;
                for (const k of ks) {
                    const sx = v.x + (k * W + rg.x) * s, sy = v.y + rg.y * s;
                    if (sx < -20 || sx > map.vw + 20 || sy < -20 || sy > map.vh + 20)
                        continue;
                    G.MapIcons.drawBadge(c, sx, sy, 'holy', rg.color ? `rgb(${rg.color})` : G.MapView.HER_COL.religious, 8);
                    free(sx - 9, sy - 9, sx + 9, sy + 9);
                }
            }); // 宗教发源地：与遗迹图的“圣地”同一枚徽章，取宗教自己的颜色
        fortDots = [];
        armyDots = [];
        if (layer !== 'alliance' && showCities && map.zoomRel() >= 2.5 && (layer === 'army' || map.zoomRel() >= 7))
            for (const fort of H.forts || []) { /* 关塞：军制图在区域级显示，其他图层到地方级才显示 */
                const fortKind = G.FortLifecycle.kind(fort, year, map.level());
                if (!fortKind)
                    continue;
                for (const k of ks) {
                    const sx = v.x + (k * W + fort.x) * s, sy = v.y + fort.y * s;
                    if (sx < 0 || sx > map.vw || sy < 0 || sy > map.vh || !free(sx - 5, sy - 5, sx + 5, sy + 5))
                        continue;
                    if (fortKind === 'fort')
                        G.MapIcons.drawFort(c, sx, sy, 'fort', 4.2);
                    else
                        G.MapIcons.drawRuin(c, sx, sy, 12);
                    const dot = { fort, x: sx, y: sy, labelBox: null };
                    fortDots.push(dot);
                    if (zr < 10 && layer !== 'army') continue;
                    const label = app.nameOf('fort:' + fort.id, fort.name);
                    c.font = `600 11px ${SERIF}`;
                    const width = c.measureText(label).width;
                    if (free(sx + 8, sy - 7, sx + 10 + width, sy + 7)) {
                        dot.labelBox = [sx + 8, sy - 7, sx + 10 + width, sy + 7];
                        c.textAlign = 'left';
                        c.strokeStyle = 'rgba(255,253,246,.94)';
                        c.lineWidth = 3;
                        c.strokeText(label, sx + 9, sy);
                        c.fillStyle = '#5a3f30';
                        c.fillText(label, sx + 9, sy);
                        c.textAlign = 'center';
                    }
                }
            }
        if (layer === 'army' && H.military?.armies)
            drawArmies(c, map, ks, free);
        // 历史奇观回放：在建金色进度环 + 建成泥金菱印 + 随劫难变残损/废墟
        wonderDots = [];
        if (layer !== 'alliance' && app.data?.wonders?.length && G.MapIcons?.drawWonder) {
            const zRel = map.zoomRel();
            const wonderStateAt = (w, y) => {
                if (y < w.start) return null;
                if (w.done > w.start && y < w.done) return { state: 'building', prog: Math.max(0.05, Math.min(0.99, (y - w.start) / (w.done - w.start))) };
                let st = 'whole';
                for (const ev of w.log || []) {
                    if (ev[0] > y) break;
                    if (ev[1] === 'hurt') st = 'damaged';
                    else if (ev[1] === 'ruin') st = 'ruin';
                    else if (ev[1] === 'lost') st = 'lost';
                    else if (ev[1] === 'rebuild') st = 'rebuilt';
                    else if (ev[1] === 'convert') st = 'converted';
                    else if (ev[1] === 'unfinished') st = 'unfinished';
                    else if (ev[1] === 'done') st = 'whole';
                }
                return { state: st, prog: 1 };
            };
            for (const w of app.data.wonders) {
                if (zRel < 2.5 && (w.base === 'city' || zRel < 1.6)) continue;
                const ws = wonderStateAt(w, year);
                if (!ws) continue;
                if (ws.state === 'lost' && zRel < 2.2) continue;
                const sz = zRel >= 7 ? 9 : 7;
                for (const k of ks) {
                    const sx = v.x + (k * W + w.x) * s, sy = v.y + w.y * s;
                    if (sx < -24 || sx > map.vw + 24 || sy < -24 || sy > map.vh + 24) continue;
                    if (!free(sx - sz - 3, sy - sz - 3, sx + sz + 3, sy + sz + 3)) continue;
                    const fake = ws.state === 'building' ? { ...w, now: 'whole' } : { ...w, now: ws.state };
                    G.MapIcons.drawWonder(c, sx, sy, fake, { size: sz, building: ws.state === 'building' ? ws.prog : 0 });
                    wonderDots.push({ w, x: sx, y: sy, r: sz });
                    if (zRel >= 7 || (ws.state === 'building' && zRel >= 3.5)) {
                        const nm = ws.state === 'building' ? `${w.name}（营建中）` : w.name;
                        c.font = `600 11px ${SERIF}`;
                        const tw = c.measureText(nm).width;
                        if (free(sx + sz + 4, sy - 7, sx + sz + 8 + tw, sy + 7)) {
                            c.textAlign = 'left';
                            c.strokeStyle = 'rgba(255,252,244,.94)';
                            c.lineWidth = 3.2;
                            c.strokeText(nm, sx + sz + 5, sy);
                            c.fillStyle = ws.state === 'ruin' || ws.state === 'lost' ? '#705e45' : '#7b4c0d';
                            c.fillText(nm, sx + sz + 5, sy);
                            c.textAlign = 'center';
                        }
                    }
                }
            }
        }
        const placed = placeLabels(c, map, ks, free); // 先给国名占位：城市名让开国名，而不是反过来
        const named = showCities && H.cities ? drawCities(c, map, ks, free) : (dots = [], []);
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        drawLabels(c, placed);
        drawCityNames(c, named, free);
        c.restore();
    }
    function drawDynamic(c, map, ks) {
        if (!on || !H)
            return;
        c.save();
        c.setTransform(map.dpr, 0, 0, map.dpr, 0, 0);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        drawPulses(c, map, ks);
        G.MilitaryMap?.draw(c, map);
        drawEvHi(c, map, ks);
        if (G.Person)
            G.Person.draw(c, map, ks, year);
        c.restore();
    }
    // ---------- 时间 ----------
    // 事件、归属与军队按月查询；人口继续使用已有的年度采样。
    const monthIndex = y => Math.floor(y * 12 + 1e-7);
    function setYear(y, force = false) {
        if (!H || !Number.isFinite(y))
            return;
        const d = deep();
        if (d) {
            const next = Math.max(G.DeepMap.startYear, Math.min(d.year, Math.floor(y)));
            if (!force && next === year) return;
            year = next;
            dirty = true;
            $('tip').hidden = true;
            $('tlYear').textContent = '第 ' + year + ' 年';
            $('tlThumb').style.left = (G.DeepMap.position(year) * 100) + '%';
            G.DeepMap.historyYear(year);
            app.map.draw();
            return;
        }
        const y0 = year, next = Math.max(0, Math.min(H.E * 12 + 11, monthIndex(y))) / 12;
        if (!force && next === year)
            return;
        year = next;
        $('tip').hidden = true;
        const annual = force || Math.floor(y0) !== Math.floor(year);
        const changed = annual || stateRevision(y0) !== stateRevision(year);
        $('tlYear').textContent = `第 ${Math.floor(year)} 年 · ${monthIndex(year) % 12 + 1} 月`;
        $('tlThumb').style.left = (tOf(year) * 100) + '%';
        spawnPulses(y0, year);
        renderFeed();
        if (changed) {
            dirty = true;
            $('tlEra').textContent = eraName(year);
            if (eraIdx(year) !== bandEra)
                drawBand();
            const search = $('q'), results = $('results');
            if (search && results && !results.hidden && search.value.trim())
                search.dispatchEvent(new Event('input'));
            if (layer === 'religion' || layer === 'stage' || layer === 'culture')
                renderLegend();
            if (!$('tlDrawer').hidden)
                drawRows();
            if (cardCity >= 0)
                renderCityCard();
            if (provCard)
                renderProvCard();
            if (djCard)
                renderDjCard();
            if (relCard)
                renderRelCard();
            if (!$('tlRiver').hidden)
                drawRiver();
        }
        if (focusP >= 0)
            renderFocusLive();
        G.MilitaryMap?.onTime(year, { animate: playing, duration: Math.min(420, 900 / speed) });
        G.Person?.onYear(year);
        G.PowerRank?.onYear();
        if (changed)
            app.map.draw();
        else
            app.map.drawDynamic();
    }
    // 近事：最近一段时间里各地发生的几件事（播放越快，回看的年数越长），地图上同时以涟漪标出发生地
    // ---------- 事件简报：战斗只说结果（谁、在哪、胜负），伤亡与过程留在战事簿 ----------
    const NOISE_FEED = new Set(['fortStatus', 'frontierAffiliation', 'territoryIntegrate', 'tribalFree']); // 关塞撤守、边地归附之类：只记在关塞与城市卡里
    const MINOR_FEED = new Set(['fort', 'fortStatus', 'territoryIntegrate', 'frontierAffiliation', 'tribalFree', 'provSplit', 'transfer', 'organize', 'house', 'stage', 'exclave']);
    function placeOf(r, y) {
        if (!r)
            return '';
        const L = cityByRegion && cityByRegion.get(r);
        let best = -1, bp = -1;
        if (L)
            for (const i of L) {
                const c = H.cities[i];
                if (!alive(c, y))
                    continue;
                const pp = popAt(i, y);
                if (pp > bp) {
                    bp = pp;
                    best = i;
                }
            }
        if (best >= 0)
            return cityName(best, y);
        const v = provAt(r, y);
        return v >= 0 ? provName(v, y) : '';
    }
    // 战事在编年史里已按“一场战争一条”合并（谁与谁、几战、得失几地），近事条只取它的简称
    function briefText(e) {
        const text = unpre(e.kind === 'campaign' && e.brief ? e.brief : e.text);
        return e.unlocatedReason ? text + '（工程未单独落图，' + e.unlocatedReason + '）' : text;
    }
    function feedWindow() { const t = tOf(year), back = yOf(Math.max(0, t - 4 * Math.max(1, playing ? speed : 1) / 180)); return Math.max(25, Math.min(160, year - back)); }
    // 近事条只留三条：先政局大事，再是有得失的战争；边塞与行政琐事只进“查看全部”
    function feedList() {
        const L = capEvents, win = feedWindow();
        let hi = lastEventIdx();
        const big = [], wars = [];
        let total = 0;
        for (let i = hi; i >= 0 && L[i].time > year - win; i--) {
            const e = L[i];
            if (!feedFocusOk(e))
                continue;
            total++;
            if (e.kind === 'campaign') {
                if (e.gain > 0 || e.major)
                    wars.push(i);
                continue;
            }
            if (MINOR_FEED.has(e.kind))
                continue;
            const key = e.p !== undefined ? 'p' + e.p : 'r' + e.r;
            if (!big.some(x => x.key === key))
                big.push({ i, key });
        }
        if (layer === 'alliance') big.sort((a, b) => Number(L[b.i].allianceId != null) - Number(L[a.i].allianceId != null));
        const rows = big.slice(0, 3).map(x => ({ i: x.i }));
        wars.sort((a, b) => (L[b].major ? 1 : 0) - (L[a].major ? 1 : 0) || (L[b].gain || 0) - (L[a].gain || 0) || b - a);
        for (const i of wars) {
            if (rows.length >= 3)
                break;
            rows.push({ i });
        }
        rows.sort((a, b) => a.i - b.i);
        return { rows, idx: rows.map(r => r.i), more: total - rows.length, win };
    }
    function feedRowText(row) { return briefText(capEvents[row.i]); }
    let feedSig = '', feedAllOpen = false, faLock = false, legMore = false;
    let legMin;
    try {
        const choice = localStorage.getItem('terrain-tlleg-min');
        if (choice != null) legMin = choice === '1';
    }
    catch (e) { /* */ }
    // 单国视角：近事只看本国（及同一国统）牵涉的事
    const feedFocusOk = e => focusP < 0 || e.paths?.some(t=>t.country===focusP) || diplomacy.concerns(e, focusP) || [e.p, e.q].some(x => x !== undefined && x >= 0 && focusLin && focusLin.has(x)) || (e.r && ownerAt(e.r, e.time) >= 0 && inFocus(ownerAt(e.r, e.time), e.time));
    const EV_CAT = (() => {
        const m = {}, put = (cat, ks) => ks.split(' ').forEach(k => m[k] = cat);
        put('war', 'campaign militaryMarch militaryEncounter militaryTactic militaryAttack militaryResult militaryRetreat militarySupply fortStatus holyWarStart holyWarWon holyWarFail annex sack nomad fromState horde hordeFall defeat');
        put('state', 'territoryIntegrate crown uncrown regal wane decay perish eraCrisis hegemony imperium imperialFall subjugate apoikia looseForm looseRise looseJoin islandSettle');
        put('state', 'hordeJoin steppeHome steppeRevolt unify split dynasty house restore secede rise rebelState overthrow coup revolution independence vassal vassalFree vassalAnnex settle sedent organize provSecede capital mandate partition union exclave islandAnnex');
        put('pact', 'alliance allianceJoin allianceLeave allianceEnd');
        put('revolt', 'revolt suppress rebelDisperse');
        put('idea', 'idea adopt');
        put('faith', 'religion convert schism theocracy heresy heresyEnd heresyRevive heresyMajor faithEnd seeMove seeReturn seeVacant headTransfer investiture');
        put('city', 'city found ruin milestone leader colonyCity colony discovery nwLane migrate');
        put('woe', 'plague disaster');
        put('people', 'depop prosper displacement mageMigration resettle');
        put('state', 'mageState');
        put('civ', 'cradle civ stage kingdom empire fall');
        put('wonder', 'wonderStart wonderDone wonderHurt wonderRuin wonderRebuild wonderConvert wonderLegend wonderRediscover wonderList wonderFall wonderLost wonderFix workSeg workRepair workStart workDone workExtend workDecay workBreach workAbandon workRebuild');
        return m;
    })();
    const CAT_NAME = { war: '征战', state: '政权', pact: '盟约', wonder: '奇观大工', revolt: '民变', idea: '思潮', faith: '宗教', city: '城市', woe: '灾异', people: '户口', civ: '文明' };
    function renderFeed() {
        const cap = $('tlTicker'), f = feedList(), sig = f.rows.map(r => r.i).join(',') + '|' + f.more;
        if (feedAllOpen && !faLock)
            renderFeedAll();
        if (sig === feedSig)
            return;
        const prev = new Set(feedSig.split('|')[0].split(','));
        feedSig = sig;
        if (!f.idx.length) {
            cap.hidden = true;
            cap.innerHTML = '';
            return;
        }
        cap.hidden = feedAllOpen;
        cap.innerHTML = f.rows.map(row => { const i = row.i, e = capEvents[i], age = (year - e.time) / f.win, cat = EV_CAT[e.kind] || 'state'; return `<button class="tl-feed-row c-${cat}${prev.has(String(i)) ? '' : ' flash'}" data-e="${i}" title="${esc(unpre(e.text))}" style="opacity:${(1 - 0.5 * Math.min(1, age)).toFixed(2)}"><i class="tl-feed-dot"></i><small>${shortDate(e.time)}</small><span>${esc(feedRowText(row))}</span></button>`; }).join('')
            + (f.rows.length + f.more > 3 ? `<button class="tl-feed-more" data-all="1" title="展开这段时间各地发生的全部大事">同期 ${f.rows.length + f.more} 件<b>全部</b><svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg></button>` : '');
    }
    // 同期大事的完整列表：按时间倒序，带类别；点一条跳过去
    function feedAllList() { const L = capEvents, win = feedWindow(), out = []; for (let i = lastEventIdx(); i >= 0 && L[i].time > year - win; i--)
        if (feedFocusOk(L[i]) && !NOISE_FEED.has(L[i].kind))
            out.push(i); return { out, win }; }
    let feedAllSig = '';
    let magicEvents = [], magicFeed = false, magicFilter='', magicPage=0;
    const feedClose = '<button class="tl-icon" data-x="1" title="收起"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></button>';
    function renderFeedAll() {
        const el = $('tlFeedAll');
        if (!el)
            return;
        // 魔潮纪事覆盖全部年代，展开时不受当前月份的简报窗口限制。
        if (magicFeed) {
            if (feedAllSig === 'magic')
                return;
            feedAllSig = 'magic';
            const kinds=[['','全部'],['crown','法师王朝'],['mages','战争'],['idea','魔法思潮'],['people','迁徙与立国'],['disaster','魔灾与收成']];
            const indexes=magicFilter ? magicEvents.filter(i=>{
                const k=H.events[i].arcane;
                return magicFilter===(k==='mages'||k==='crown'||k==='idea'?k:k==='wind'||k==='college'?'people':'disaster');
            }):magicEvents;
            const size=80, pages=Math.max(1,Math.ceil(indexes.length/size));
            const pick=kinds.map(([k,v])=>`<button data-arcane-filter="${k}" aria-pressed="${k===magicFilter}">${v}</button>`).join('');
            const pager=pages<2?'':`<div class="tl-arc-nav"><button data-arcane-page="${magicPage-1}" ${magicPage?'':'disabled'}>上一页</button><span>${magicPage+1} / ${pages}</span><button data-arcane-page="${magicPage+1}" ${magicPage+1===pages?'disabled':''}>下一页</button></div>`;
            const rows = indexes.slice(magicPage*size,magicPage*size+size).map(i => {
                const e = H.events[i];
                if (e.arcane) {
                    const [mark,title]=e.arcane==='idea'?['思',esc(H.ideas[e.k].name)+(e.kind==='idea'?'兴起':'获接纳')]:
                        e.arcane==='winter'?['冬','冰缘越冬']:
                        e.arcane==='rift'?['裂','裂隙爆发']:e.arcane==='mages'?['战','法师战争']:
                        e.arcane==='wind'?['风','法师迁徙']:e.arcane==='college'?['法','法师国家']:
                        e.arcane==='crown'?['冠',e.kind==='mageDynasty'?'法师王朝百年':e.kind==='mageFall'?'护国术中断':'法师登基']:
                        e.arcane==='recovery'?['复','灾后安置']:['记','魔法纪事'];
                    return `<li class="tl-magic-event" data-e="${i}" role="button" tabindex="0"><i class="c-woe">${mark}</i><b>${shortDate(e.time)} · ${title}</b><span>${esc(briefText(e))}</span></li>`;
                }
                const { percent, before, after } = e.magic;
                const population = before.toLocaleString('zh-CN') + ' → ' + after.toLocaleString('zh-CN');
                return `<li class="tl-magic-event" data-e="${i}" role="button" tabindex="0"><i class="${percent > 0 ? 'c-idea' : 'c-woe'}">${percent > 0 ? '涨' : '落'}</i><b>${shortDate(e.time)} · 人口 ${population}</b><span>${esc(briefText(e))}</span></li>`;
            }).join('');
            el.innerHTML = `<header><div><b>魔潮纪事</b><small>共 ${indexes.length} 件 · 点选可回到当年</small></div>${feedClose}</header><div class="tl-arc-filter">${pick}</div><ul>${rows||'<li>本世界没有这类事件</li>'}</ul>${pager}`;
            return;
        }
        const { out, win } = feedAllList(), sig = out.length + ':' + (out[0] ?? -1) + ':' + monthIndex(year);
        if (sig === feedAllSig)
            return;
        feedAllSig = sig;
        const n = {};
        out.forEach(i => { const c = EV_CAT[capEvents[i].kind] || 'state'; n[c] = (n[c] || 0) + 1; });
        const sum = Object.keys(CAT_NAME).filter(c => n[c]).map(c => `<span class="c-${c}${feedCatFilter === c ? ' on' : ''}" data-cat="${c}" title="点击只看「${CAT_NAME[c]}」类别">${CAT_NAME[c]} ${n[c]}</span>`).join('');
        const filtered = feedCatFilter ? out.filter(i => (EV_CAT[capEvents[i].kind] || 'state') === feedCatFilter) : out;
        let lastY = null;
        const rows = filtered.map(i => {
            const e = capEvents[i], c = EV_CAT[e.kind] || 'state', head = e.time !== lastY ? `<b>${shortDate(e.time)}</b>` : '<b class="same"></b>';
            lastY = e.time;
            return `<li data-e="${i}" title="${esc(unpre(e.text))}">${head}<i class="c-${c}">${CAT_NAME[c]}</i><span>${esc(briefText(e))}</span></li>`;
        }).join('');
        el.innerHTML = `<header><div><b>第 ${Math.max(0, Math.round(year - win))}–${Math.floor(year)} 年 · 各地大事${feedCatFilter ? ` · ${CAT_NAME[feedCatFilter]}` : ''}</b><small>${filtered.length} 件 · 点分类筛选，点一件事地图飞到那里</small></div>${feedClose}</header><div class="tl-fa-sum">${sum}</div><ul>${rows || '<li class="none">这段时间暂无此类大事</li>'}</ul>`;
    }
    function toggleFeedAll(force, magic = false) {
        feedAllOpen = force === undefined ? !feedAllOpen : force;
        magicFeed = feedAllOpen && magic;
        if(magicFeed){magicFilter='';magicPage=0;}
        $('tlMagic').setAttribute('aria-expanded', String(magicFeed));
        $('tlMagic').classList.toggle('on', magicFeed);
        const el = $('tlFeedAll');
        el.hidden = !feedAllOpen;
        $('tlTicker').hidden = feedAllOpen || !feedSig.split('|')[0];
        if (feedAllOpen) {
            G.Person?.hide();
            G.PowerRank?.hide();
            setPlaying(false);
            $('tlCity').hidden = true;
            cardCity = -1;
            feedAllSig = '';
            renderFeedAll();
            el.querySelector('ul').scrollTop = 0;
        }
    }
    /* 事件发生地的涟漪：时间走到一件事时在那里荡开一圈，一秒多就消失；暂停时不会停在地图上 */
    let pulses = [], pulseRaf = 0;
    const PULSE_MS = 1250, PULSE_MAX = 8;
    function spawnPulses(y0, y1) {
        if (!H || !capEvents.length || !(y1 > y0))
            return;
        const L = capEvents, now = performance.now(), fresh = [];
        for (let i = lastEventIdx(); i >= 0 && L[i].time > y0 && fresh.length < 10; i--) {
            const e = L[i];
            if (e.r && H.cx[e.r] !== undefined)
                fresh.push(e);
        } // 一次跳得很远：只荡开最近的几件
        fresh.slice(0, 4).reverse().forEach((e, k) => pulses.push({ r: e.r, col: KIND_COL[e.kind] || '#c0392b', t0: now + k * 70 }));
        if (pulses.length > PULSE_MAX)
            pulses.splice(0, pulses.length - PULSE_MAX);
        if (!pulseRaf)
            pulseRaf = requestAnimationFrame(pulseLoop);
    }
    function pulseLoop() { pulseRaf = 0; const now = performance.now(); pulses = pulses.filter(p => now - p.t0 < PULSE_MS); if (!on) {
        pulses = [];
        return;
    } app.map.drawDynamic(); if (pulses.length)
        pulseRaf = requestAnimationFrame(pulseLoop); }
    function drawPulses(c, map, ks) {
        if (!pulses.length)
            return;
        const v = map.view, s = v.s, W = map.W, now = performance.now();
        for (const p of pulses) {
            const a = (now - p.t0) / PULSE_MS;
            if (a < 0 || a >= 1)
                continue;
            const ease = 1 - Math.pow(1 - a, 3);
            for (const k of ks) {
                const sx = v.x + (k * W + H.cx[p.r]) * s, sy = v.y + H.cy[p.r] * s;
                if (sx < -40 || sx > map.vw + 40 || sy < -40 || sy > map.vh + 40)
                    continue;
                c.globalAlpha = 0.85 * Math.pow(1 - a, 1.4);
                c.beginPath();
                c.arc(sx, sy, 4 + 18 * ease, 0, 7);
                c.strokeStyle = p.col;
                c.lineWidth = 2.2 * (1 - 0.5 * a);
                c.stroke();
                if (a < 0.6) {
                    c.globalAlpha = 1 - a / 0.6;
                    c.beginPath();
                    c.arc(sx, sy, 3, 0, 7);
                    c.fillStyle = p.col;
                    c.fill();
                    c.strokeStyle = 'rgba(255,255,255,.9)';
                    c.lineWidth = 1.2;
                    c.stroke();
                }
            }
        }
        c.globalAlpha = 1;
    }
    function lastEventIdx() { const L = capEvents; let lo = 0, hi = L.length - 1, best = -1; while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (L[m].time <= year) {
            best = m;
            lo = m + 1;
        }
        else
            hi = m - 1;
    } return best; }
    function lastEvent() { if (!H)
        return null; const L = capEvents; let lo = 0, hi = L.length - 1, best = -1; while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (L[m].time <= year) {
            best = m;
            lo = m + 1;
        }
        else
            hi = m - 1;
    } return best >= 0 ? L[best] : null; }
    /* 点一件事：跳到那一年，镜头按牵涉疆域的大小拉近，钉上标记并描出当事国（或起义军）的疆域 */
    let evHi = null, evRaf = 0;
    function focusEvent(e) {
        setPlaying(false);
        setYear(e.time);
        if (e.arcane==='idea') {
            ideaSel=e.k;
            if(layer!=='stage') G.Timeline.setLayer('stage');
            dirty=true;
            renderLegend();
            app.map.draw();
        }
        if (e.allianceId != null && (e.kind === 'alliance' || e.kind === 'allianceJoin')) {
            G.Timeline.setLayer('alliance');
            showAlliance(e.allianceId);
            return;
        }
        const r = e.r;
        if (!r)
            return;
        let path = null, n = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        const who = (e.kind === 'vassal' || e.kind === 'vassalFree') && e.q >= 0 ? e.q : e.p; // 称臣、脱离：圈出附庸自己，而不是宗主
        if (who !== undefined && who >= 0) {
            const S = new Uint8Array(H.nR + 1);
            for (let k = 1; k <= H.nR; k++)
                if (ownerAt(k, e.time) === who) {
                    S[k] = 1;
                    n++;
                    let dx = H.cx[k] - H.cx[r];
                    dx -= Math.round(dx / (H.W * 2)) * H.W * 2;
                    x0 = Math.min(x0, dx);
                    x1 = Math.max(x1, dx);
                    y0 = Math.min(y0, H.cy[k]);
                    y1 = Math.max(y1, H.cy[k]);
                }
            if (n) {
                const O = H.outline;
                path = new Path2D();
                for (let k = 0; k < O.segA.length; k++)
                    if (S[O.segA[k]] !== S[O.segB[k]])
                        path.addPath(segPath[k]);
            }
        }
        const ext = n ? Math.max(x1 - x0, y1 - y0) : 0, rel = Math.max(2.5, Math.min(8, 7 - ext / 45));
        evHi = { r, year: e.time, text: briefText(e), path, col: KIND_COL[e.kind] || '#c0392b', t0: performance.now() };
        app.map.flyTo(H.cx[r], H.cy[r], rel);
        if(e.arcane==='crown' && H.polities[e.p]) setFocus(e.p,false);
        if (e.arcane==='mages' && e.campaign) {
            evHi=null;
            G.MilitaryMap.openCampaign(e.campaign);
            return;
        }
        cancelAnimationFrame(evRaf);
        const anim = () => { if (!evHi || performance.now() - evHi.t0 > 3200) {
            app.map.drawDynamic();
            return;
        } app.map.drawDynamic(); evRaf = requestAnimationFrame(anim); };
        evRaf = requestAnimationFrame(anim);
    }
    function drawEvHi(c, map, ks) {
        if (!evHi)
            return;
        if (Math.abs(year - evHi.year) > 40 || playing) {
            evHi = null;
            return;
        }
        const v = map.view, s = v.s, W = map.W, dpr = map.dpr, ph = ((performance.now() - evHi.t0) % 1400) / 1400, live = performance.now() - evHi.t0 < 3200;
        if (evHi.path)
            for (const k of ks) {
                c.save();
                c.setTransform(dpr * s, 0, 0, dpr * s, dpr * (v.x + k * W * s), dpr * v.y);
                c.lineJoin = 'round';
                c.strokeStyle = 'rgba(255,255,255,.95)';
                c.lineWidth = 5 / s;
                c.stroke(evHi.path);
                c.strokeStyle = evHi.col;
                c.lineWidth = 2.6 / s;
                c.stroke(evHi.path);
                c.restore();
            }
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        for (const k of ks) {
            const sx = v.x + (k * W + H.cx[evHi.r]) * s, sy = v.y + H.cy[evHi.r] * s;
            if (sx < -100 || sx > map.vw + 100 || sy < -60 || sy > map.vh + 60)
                continue;
            if (live) {
                c.globalAlpha = 1 - ph;
                c.beginPath();
                c.arc(sx, sy, 8 + 26 * ph, 0, 7);
                c.strokeStyle = evHi.col;
                c.lineWidth = 3;
                c.stroke();
                c.globalAlpha = 1;
            }
            c.beginPath();
            c.arc(sx, sy, 7, 0, 7);
            c.fillStyle = evHi.col;
            c.fill();
            c.strokeStyle = '#fff';
            c.lineWidth = 2.5;
            c.stroke();
            // 方角标牌：近黑底、左缘一道工作区色，细引线连到发生地（与界面同一套）
            const cs = getComputedStyle(document.documentElement), sig = cs.getPropertyValue('--signal').trim() || '#6fc3b5', coal = cs.getPropertyValue('--coal').trim() || '#191919', ink = cs.getPropertyValue('--type').trim() || '#fffaee';
            c.font = `500 13px ${SANS_UI}`;
            const t = evHi.text.length > 26 ? evHi.text.slice(0, 25) + '…' : evHi.text, tw = c.measureText(t).width, bx = sx + 18, by = sy - 34;
            c.strokeStyle = coal;
            c.lineWidth = 1.5;
            c.beginPath();
            c.moveTo(sx + 6, sy - 6);
            c.lineTo(bx, by + 26);
            c.stroke();
            c.fillStyle = coal;
            c.fillRect(bx, by, tw + 22, 26);
            c.fillStyle = sig;
            c.fillRect(bx, by, 3, 26);
            c.fillStyle = ink;
            c.textAlign = 'left';
            c.textBaseline = 'middle';
            c.fillText(t, bx + 12, by + 13.5);
            c.textAlign = 'center';
        }
    }
    function setPlaying(p) {
        if (!H)
            return;
        playing = p;
        $('tlPlay').innerHTML = p ? '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
        if (p && feedAllOpen)
            toggleFeedAll(false);
        if (p) {
            if (year >= (deep()?.year ?? endTime()))
                setYear(0);
            monthClock = 0;
            lastT = performance.now();
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(tick);
        }
        else
            cancelAnimationFrame(raf);
    }
    function tick(t) {
        if (!playing || !on)
            return;
        // 后台恢复时丢弃等待时间，避免补跑数百个月。
        const elapsed = Math.max(0, t - lastT);
        lastT = t;
        if (elapsed <= 1000)
            monthClock += elapsed * speed;
        if (monthClock >= 1000) {
            const months = Math.floor(monthClock / 1000);
            monthClock %= 1000;
            const d = deep();
            const limit = d ? d.year : focusP >= 0 ? Math.min(endTime(), (H.polities[focusP].died == null ? endTime() : lifeEnd(focusP))) : endTime();
            const next = Math.min(limit, d ? year + months : (monthIndex(year) + months) / 12);
            setYear(next);
            if (next >= limit) {
                setPlaying(false);
                return;
            }
        }
        raf = requestAnimationFrame(tick);
    }
    // ---------- 图例、时代色带、脉络 ----------
    // 图例条形图：按人居权重统计某一年各文明 / 宗教的份额，前几名列出，其余并作“其他”
    function shareOf(fn) { const m = new Map(); let tot = 0; for (let r = 1; r <= H.nR; r++) {
        const w = H.weight[r];
        if (!(w > 0))
            continue;
        const cu = cultureAt(r, year, stageAt(r, year));
        if (cu === null)
            continue;
        const k = fn(r, cu);
        if (k === null || k === undefined)
            continue;
        m.set(k, (m.get(k) || 0) + w);
        tot += w;
    } return [m, tot]; }
    function barRows(list, tot) {
        list.sort((a, b) => b[0] - a[0]);
        const n = legMore ? 10 : 6, top = list.slice(0, n), rest = list.slice(n).reduce((a, x) => a + x[0], 0);
        if (rest > 0)
            top.push([rest, `其他 ${list.length - n} 种`, '#ddd3c1', '', '']);
        const mx = Math.max(1e-9, ...top.map(x => x[0]));
        return '<div class="lg-rows">' + top.map(([v, name, bg, tag, title, dj, rp]) => `<span class="lg-row${dj !== undefined ? ' tl-pick' + (djCard && djCard.t === dj ? ' on' : '') : ''}${rp !== undefined ? ' tl-pick' + (relCard && relCard.f === rp ? ' on' : '') : ''}"${dj !== undefined ? ` data-dj="${dj}"` : ''}${rp !== undefined ? ` data-relpick="${rp}"` : ''} title="${esc((title ? name + ' · ' + title : name) + ' · ' + pct(v, tot))}"><i style="background:${bg}"></i><b>${esc(name)}${tag}</b><span class="lg-bar"><s style="width:${(v / mx * 100).toFixed(1)}%;background:${bg}"></s></span><u>${pct(v, tot)}</u></span>`).join('') + '</div>';
    }
    function allianceLegend() {
        const { active, byCountry } = diplomacy.at(year);
        if (!active.length) {
            const next = diplomacy.ordered.find(a => a.from > year) || diplomacy.ordered.at(-1);
            return '<div class="tl-pacts-empty">当月暂无同盟</div>' + (next
                ? `<button class="tl-pact-jump" data-pact="${next.id}" data-year="${next.from}">查看${dateLabel(next.from)}的盟约 ›</button>` : '');
        }
        const chosen = byCountry.get(focusP)?.group;
        if (chosen) {
            const row = (p, role, color) => `<button data-focus="${p}" class="tl-pact-row" title="${esc(countryName(p))}">
                <i style="background:rgb(${color})"></i><b>${esc(countryName(p))}</b><u>${role}</u></button>`;
            const partners = chosen.members.map(p => row(p, p === focusP ? '本国' : '盟国', chosen.color)).join('');
            const rival = chosen.against >= 0 ? row(chosen.against, '共同对手', rivalColor(chosen)) : '';
            return `<div class="tl-pacts-stat">${chosen.members.length} 国${rival ? '同盟' : '互保'} · ${Math.floor(chosen.from)} 年起<button data-unfocus>全部盟约</button></div>
                <div class="tl-pacts">${partners}${rival}</div><em>虚线连接盟国都城，参战部队按本国国色标记。</em>`;
        }
        const ranked = active.map(a => ({ a, n: a.members.reduce((s, p) => s + ownedN[p], 0) }));
        ranked.sort((a, b) => b.n - a.n || a.a.id - b.a.id);
        const list = ranked.map(({ a }) => {
            const members = a.members.map(countryName).join('、');
            const purpose = a.against >= 0 ? '共抗' + countryName(a.against) : '互助';
            const title = members + ' · ' + purpose + ' · ' + dateLabel(a.from) + '缔结';
            return `<button class="tl-pact-row" data-pact="${a.id}" title="${esc(title)}">
                <i style="background:rgb(${a.color})"></i><b>${esc(members)}</b><u>${a.members.length} 国</u>
                <span>${Math.floor(a.from)} 年起 · ${esc(purpose)}</span></button>`;
        }).join('');
        return `<div class="tl-pacts-stat">${active.length} 份盟约 · ${byCountry.size} 国${focusP >= 0 ? '<button data-unfocus>全部盟约</button>' : ''}</div>
            <div class="tl-pacts">${list}</div>
            <em>按盟约着色，虚线连接盟国都城。选择一份盟约，查看成员与共同对手。</em>`;
    }
    function renderLegend() {
        if (!H)
            return;
        let h = '';
        if (layer === 'state') {
            const top = [], nV = {}, lg = {};
            let vs = 0;
            for (let p = 0; p < polN.length; p++)
                if (polN[p] > 0 && !isRebel(p, year)) {
                    top.push(p);
                    const L = liegeAt(p, year);
                    if (L >= 0 && L !== p) {
                        lg[p] = L;
                        nV[L] = (nV[L] || 0) + 1;
                        vs++;
                    }
                }
            top.sort((a, b) => ownedN[b] - ownedN[a] || a - b); // 附庸也是独立的国家：单独列出
            const swatch = p => mapColor(p).map(Math.round);
            const shown = top.slice(0, legMore ? 8 : 6), totO = Math.max(1, top.reduce((n, p) => n + ownedN[p], 0)), mxO = Math.max(1, ...shown.map(p => ownedN[p])); // 条形图：各国疆域占天下的份额
            h = '<div class="lg-rows">' + shown.map(p => `<span class="tl-pick lg-row${p === focusP ? ' on' : ''}" data-focus="${p}" title="${lg[p] !== undefined ? esc('附庸 · 奉' + polName(lg[p], year, Math.max(1, ownedN[lg[p]])) + '为宗主') : '单独看这个国家'} · 占当世诸国疆域 ${pct(ownedN[p], totO)}"><i style="background:rgb(${swatch(p)})"></i><b>${esc(polName(p, year, ownedN[p]))}${lg[p] !== undefined ? '<small>附庸</small>' : nV[p] ? `<small>${nV[p]} 附庸</small>` : ''}</b><span class="lg-bar"><s style="width:${(ownedN[p] / mxO * 100).toFixed(1)}%;background:rgb(${swatch(p)})"></s></span><u>${pct(ownedN[p], totO)}</u></span>`).join('') + '</div>' + `<span><i style="background:rgb(${FARMER})"></i>部族地带</span><em>当世 ${top.length} 国${vs ? `（其中 ${vs} 个附庸）` : ''} · <span style="display:inline-flex;align-items:center;gap:2px;white-space:nowrap">${G.MapIcons.svgCity('capital')}都城</span> · 各国沿用自己的国色，附庸与宗主以虚线相隔，国名下注明宗主 · 城邦与王国时代按实际治理由都城向外渐淡 · 红色斜纹为起义军</em>`;
            const total = diplomacy.at(year).active.length;
            if (total) h += `<button class="tl-pact-jump" data-pact="">同盟 ${total} 组 ›</button>`;
        }
        else if (layer === 'alliance') h = allianceLegend();
        else if (layer === 'sys') {
            if (!G.AdminSys || !sysTally)
                h = '';
            else {
                const A = G.AdminSys, tot = Math.max(1e-9, sysTally._w);
                const magic=A.MAGIC_KEYS.filter(c=>sysTally[c]);
                const count=magic.reduce((sum,c)=>sum+sysTally[c].ps.size,0);
                const order=A.ORDER.filter(c=>sysTally[c]).sort((a,b)=>Number(magic.includes(b))-Number(magic.includes(a)) || sysTally[b].w-sysTally[a].w);
                h = (count?'<b style="color:#e5baf1">法师参政 · '+count+' 国</b>':'')+'<div class="lg-rows">' + order.map(c => { const T = sysTally[c], top = [...T.ps].sort((a, b) => b[1] - a[1]).slice(0, 2).map(x => polName(x[0], year, ownedN[x[0]])); const sw = A.COL[c].map(v => Math.round(v * 0.72 + 255 * 0.28)); const bg = c === 'rebel' ? `repeating-linear-gradient(45deg,rgb(${sw}) 0 3px,#f4efe6 3px 6px)` : `rgb(${sw})`; return `<span class="tl-pick lg-row" data-focus="${[...T.ps].sort((a, b) => b[1] - a[1])[0][0]}" title="${esc(A.DESC[c] + (top.length ? ' · 如 ' + top.join('、') : ''))}"><i style="background:${bg}"></i><b>${A.NAME[c]}<small>${T.ps.size} 国</small></b><span class="lg-bar"><s style="width:${(T.w / tot * 100).toFixed(1)}%;background:${bg}"></s></span><u>${pct(T.w, tot)}</u></span>`; }).join('')
                    + (sysTally._tribal ? `<span class="lg-row"><i style="background:rgb(${FARMER})"></i><b>无国家的部族</b><span class="lg-bar"><s style="width:${(sysTally._tribal / tot * 100).toFixed(1)}%;background:rgb(${FARMER})"></s></span><u>${pct(sysTally._tribal, tot)}</u></span>` : '')
                    + '</div>' + '<em>按当年制度着色，附庸的颜色较浅。百分比表示有人地区的份额。点击一种制度可定位到其中最大的国家。'+(count?'法师参政的国家按本国权力结构区分，失去法师强国地位后恢复原制度颜色。':'')+'</em>';
            }
        }
        else if (layer === 'army') {
            if (!armyTally)
                h = '';
            else {
                const SY = G.Military.SYSTEMS, tot = Math.max(1e-9, armyTally._w);
                h = '<div class="lg-rows">' + G.Military.SYSTEM_ORDER.filter(c => armyTally[c]).sort((a, b) => armyTally[b].w - armyTally[a].w).map(c => { const T = armyTally[c], best = [...T.ps].sort((a, b) => b[1] - a[1]); const sw = mix(SY[c].color, [255, 255, 255], 0.42); return `<span class="tl-pick lg-row" data-focus="${best[0][0]}" title="${esc(SY[c].desc + ' · 如 ' + best.slice(0, 2).map(x => polName(x[0], year, ownedN[x[0]])).join('、'))}"><i style="background:rgb(${sw})"></i><b>${SY[c].name}<small>${T.ps.size} 国</small></b><span class="lg-bar"><s style="width:${(T.w / tot * 100).toFixed(1)}%;background:rgb(${sw})"></s></span><u>${pct(T.w, tot)}</u></span>`; }).join('')
                    + (armyTally._tribal ? `<span class="lg-row"><i style="background:rgb(${FARMER})"></i><b>无国家的部族</b><span class="lg-bar"><s style="width:${(armyTally._tribal / tot * 100).toFixed(1)}%;background:rgb(${FARMER})"></s></span><u>${pct(armyTally._tribal, tot)}</u></span>` : '') + '</div>'
                    + `<span class="tl-armykey"><svg viewBox="0 0 26 14" width="24" height="13"><rect x=".5" y=".5" width="25" height="13" rx="2.5" fill="#fff" stroke="#3d4248"/><rect x="2" y="2" width="22" height="10" rx="1.5" fill="none" stroke="#3d4248" stroke-width=".7"/></svg>常备兵驻地</span><span class="tl-armykey"><svg viewBox="0 0 26 10" width="24" height="10"><path d="M2 5h18" stroke="#a3291e" stroke-width="1.6" stroke-dasharray="3 2"/><path d="M19 1.5 24 5l-5 3.5z" fill="#a3291e"/></svg>近十年调防</span>`
                    + `<em>按各国当年的军制着色：军制由都城接纳的军事思潮决定（编户征兵、府兵制、募兵与禁军、火药与常备军……）。农兵、封建兵役只在战时集结；禁军、边军、常备军领饷在营，驻守都城与边地，并随边境战事调防。点一个国家看它的军制沿革与驻军。</em>`;
            }
        }
        else if (layer === 'dejure') {
            const DJ = H.dejure;
            if (!DJ)
                h = '<em>这个世界的历史推演没有法理记录，请重新推演世界。</em>';
            else {
                const m = new Map();
                let tot = 0;
                for (let r = 1; r <= H.nR; r++) {
                    const w = H.weight[r];
                    if (!(w > 0) || stageAt(r, year) < 1)
                        continue;
                    tot += w;
                    const t = G.HistoryDejure.topAt(DJ, r, year);
                    m.set(t, (m.get(t) || 0) + w);
                }
                const rows = [...m].map(([t, n]) => {
                    if (t < 0)
                        return [n, '尚无法理归属', `rgb(${FARMER})`, '', '部落、城邦与未称王之国的土地'];
                    const X = DJ.titles[t], hd = G.HistoryDejure.holderAt(X, year);
                    return [n, djName(X), `rgb(${X.color})`, `<small>${hd < 0 ? '空缺' : X.rank === 'e' ? ((G.HistoryDejure.formAt && G.HistoryDejure.FORM_NAME[G.HistoryDejure.formAt(X, year)]) || '帝国') : '王国'}</small>`, dateLabel(X.created) + '立' + (hd >= 0 ? ' · 持有者 ' + polName(hd, year, Math.max(1, ownedN[hd])) : ' · 无人承继') + ' · 点开看它的法理', t];
                });
                const recent = djEvents(year, legMore ? 10 : 5);
                h = barRows(rows, tot).replace(/其他 (\d+) 种/, '其他 $1 个头衔') + `<span><i style="background:repeating-linear-gradient(45deg,#c9b8a0 0 3px,#f4efe6 3px 6px)"></i>被他国占据的法理之地</span><span><i style="background:rgba(170,160,150,.35)"></i>空缺头衔</span>`
                    + (recent.length ? `<div class="tl-dj-feed"><b>近百年法理变动</b>${recent.map(e => `<p><u>${dateLabel(e.y)}</u>${esc(e.text)}</p>`).join('')}</div>` : '');
            }
        }
        else if (layer === 'pop') {
            const T = popTally;
            if (!T || !(T.sum > 0))
                h = '<em>这个世界的历史推演没有人口曲线，请重新推演世界。</em>';
            else {
                const mx = Math.max(1e-9, ...T.pop);
                h = '<div class="lg-rows">' + [4, 3, 2, 1, 0].map(i => { const sw = `rgb(${popColor(i + 0.5)})`; return `<span class="lg-row${T.ar[i] ? '' : ' dim'}" title="${esc(POP_BIN[i] + ' · ' + popRange(i) + ' · 约 ' + fmtPop(T.pop[i]) + ' 人，占人居之地 ' + pct(T.ar[i], T.area))}"><i style="background:${sw}"></i><b>${POP_BIN[i]}<small>${esc(popRange(i, false))}</small></b><span class="lg-bar"><s style="width:${(T.pop[i] / mx * 100).toFixed(1)}%;background:${sw}"></s></span><u>${pct(T.pop[i], T.sum)}</u></span>`; }).join('') + '</div>'
                    + `<em>密度单位：人/km² · 当年世界人口约 ${fmtPop(T.sum)}（现在 ${fmtPop(popNow())}） · 分档按现在的人口格局划定（与人口分布图同一套分位规则，密度按区块平均），过去沿用同一把尺子。人口逐十年记账：出生与死亡受时代的承载之限、治理与民怨左右，太平年间向上限滋长，大河流域与久治之地先稠密起来；战乱、破城、饥荒、瘟疫、民变直接减员，留下低谷再慢慢恢复。百分比为各档所居人口的份额</em>${(() => { const L = shocksIn({ has: () => true }, year - 50, year); return L.length ? `<em>近五十年天下：${esc(shockText(L.slice(0, 5)))}</em>` : ''; })()}`;
            }
        }
        else if (layer === 'prov') {
            let ab = 0;
            for (const X of H.provinces)
                if (X.abolished !== null && X.abolished !== undefined && X.abolished <= year)
                    ab++;
            h = `<span><i style="background:repeating-linear-gradient(45deg,#c9b8a0 0 3px,#f4efe6 3px 6px)"></i>新占领、尚未建制（军管）</span><span><i style="background:rgba(120,110,100,.25)"></i>尚未设省的国家</span><em>当世 ${provCount} 省 · 至今已撤销 ${ab} 省。粗线为国界，细线为省界；同一个省跨越朝代保持同一色调。点一个省，看它的曾用名、设立、析置与撤销</em>`;
        }
        else if (layer === 'stage' && H.ideas) {
            let tot = 0;
            for (let r = 1; r <= H.nR; r++)
                if (H.weight[r] > 0)
                    tot += H.weight[r];
            const share = k => { let w = 0; for (let r = 1; r <= H.nR; r++)
                if (ideaAt(k, r) <= year)
                    w += H.weight[r]; return w / Math.max(1e-9, tot) * 100; };
            h = '<div class="lg-rows">' + H.ideas.map((I, k) => { if (I.born === null)
                return ''; const sh = year < I.born ? 0 : share(k), pct=sh>0 && sh<1 ? '不足 1%' : Math.round(sh)+'%'; return `<span class="tl-pick lg-row${ideaSel === k ? ' on' : ''}${year < I.born ? ' dim' : ''}" data-idea="${k}" title="${esc((I.arcane ? I.cause + " · " : "") + I.desc + (year < I.born ? ' · ' + dateLabel(I.born) + '兴起' : ' · 已传到 ' + pct + ' 的人居之地'))}"><i style="background:rgb(${STAGE_COL[I.s]})"></i><b>${esc(I.name)}${I.arcane ? '<small>魔法</small>' : I.mil ? '<small>军制</small>' : I.opt ? '<small>殖民</small>' : ''}</b><span class="lg-bar"><s style="width:${sh}%;background:rgb(${STAGE_COL[I.s]})"></s></span><u>${year < I.born ? '未兴' : (sh>0 && sh<1 ? '&lt;1%' : pct)}</u></span>`; }).join('') + '</div>' + `<em>${ideaSel >= 0 ? `${H.ideas[ideaSel].arcane ? esc(H.ideas[ideaSel].cause+'。'+H.ideas[ideaSel].desc)+' ' : ''}正在看「${esc(H.ideas[ideaSel].name)}」的传播：彩色为已接纳，灰色为未接纳。再点一次回到总览。` : '思潮在世界某处兴起，向四周传播；同一文明之内传得快，各类文明接纳的快慢不同。各阶段只要求相应的必需思潮。只有接纳了“远洋航海”的国家才能殖民新大陆。标“军制”的是军事思潮：不决定阶段，但决定一国怎样募兵、有没有常备军、能不能强攻城池。点一条思潮看它的传播；百分比按地区承载权重估算，并非实际人口占比。'}</em>`;
        }
        else if (layer === 'stage')
            h = `<span><i style="background:rgb(${STAGE_COL[2]})"></i>部落 · 酋邦</span>` + STAGE_GENERIC.slice(3, H.maxStage + 1).map((n, k) => `<span><i style="background:rgb(${STAGE_COL[k + 3]})"></i>${n}</span>`).join('');
        else if (layer === 'culture') {
            const [m, tot] = shareOf((r, cu) => cu);
            h = barRows([...m].map(([cu, n]) => [n, cultureName(cu), `rgb(${cuColor(cu)})`, cu <= -2 ? '<small>古</small>' : '', cu === -1 ? '早期农人：尚未归入任何文明' : '']), tot) + `<em>条形为各文明在人居之地所占的份额。辐射圈：传入越久颜色越浓，文明之间是过渡地带</em>`;
        }
        else {
            const [m, tot] = shareOf((r, cu) => religionAt(r, year, cu));
            const FOLK = 'repeating-linear-gradient(45deg,#efe8d8 0 3px,#d8cdb5 3px 5px)';
            h = barRows([...m].map(([f, n]) => { if (f < 0)
                return [n, '原始宗教', FOLK, '', '各地自古相传的祖灵、自然与部族信仰']; const r = H.religions[f]; return [n, (r.symbol ? r.symbol + ' ' : '') + r.name, `rgb(${relColor(f)})`, r.kind === 'heresy' ? '<small>异</small>' : r.parent >= 0 ? '<small>派</small>' : '', (RTYPE[r.type] || '') + (r.parent >= 0 ? (r.kind === 'heresy' ? ' · 出自' : ' · 自') + H.religions[r.parent].name + (r.kind === 'heresy' ? '的异端' : '分出') : '') + (r.holy ? ' · 圣地 ' + r.holy : ''), undefined, f]; }), tot) + `<em>条形为各宗教在人居之地所占的份额。点一个宗教（或地图上它的土地）看它的历史、教义、信仰领袖、教区与异端</em>`;
        }
        const MI = G.MapIcons, sym = (svg, t) => `<span>${svg}${t}</span>`;
        const LNAME = { state: '国家', alliance: '同盟', prov: '省份', dejure: '法理', sys: '制度', army: '军制', stage: '思潮', pop: '人口', culture: '文明', religion: '宗教' }[layer] || '';
        const collapsed = legMin ?? (app.map.vw < 620);
        $('tlLegend').classList.toggle('more', legMore && !collapsed);
        $('tlLegend').classList.toggle('min', collapsed);
        $('tlLegend').innerHTML = `<div class="tl-leg-head"><b${collapsed ? ' data-legmin="1" title="展开图例"' : ''}>${LNAME}图例</b><span class="tl-leg-acts">${collapsed ? '' : `<button class="tl-leg-more" data-legmore="1" title="${legMore ? '收起说明与符号' : '展开说明与符号'}">${legMore ? '收起' : '说明'}<svg viewBox="0 0 24 24"><path d="${legMore ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'}"/></svg></button>`}<button class="tl-leg-min" data-legmin="1" title="${collapsed ? '展开图例' : '隐藏图例'}" aria-label="${collapsed ? '展开图例' : '隐藏图例'}"><svg viewBox="0 0 24 24"><path d="${collapsed ? 'm6 15 6-6 6 6' : 'M5 12h14'}"/></svg></button></span></div>` + h + `<label class="tl-toggle"><input type="checkbox" id="tlCityToggle"${showCities ? ' checked' : ''}>${layer === 'alliance' ? '盟国都城' : '城市、道路与废墟'}</label>`
            + (G.MilitaryMap && ['state', 'alliance', 'army', 'sys'].includes(layer) ? `<label class="tl-toggle"><input type="checkbox" id="tlMilitaryToggle"${G.MilitaryMap.enabled ? ' checked' : ''}>${layer === 'alliance' ? '盟军参战' : '当月行军与战事'}</label><em>箭身随出兵国着色。白色短划标出渡海航道，反向虚箭表示撤退。战火标出交战地点，点箭头或战火可查看战报。国家与制度图放大至 2.5 倍显示。</em>` : '')
            + (showCities && layer !== 'alliance' ? `<div class="tl-syms">${sym(MI.svgCity('capital'), '都城')}${sym(MI.svgCity('metro'), '大都会')}${sym(MI.svgCity('city'), '城市')}${sym(MI.svgCity('ancient'), '古城')}${sym(MI.svgRuin(), '废墟')}${sym(MI.svgHoly(), '圣城')}${layer === 'stage' ? sym(MI.svgBadge('idea', '#b8860b', 15, true), '思潮兴起') : ''}${layer === 'religion' ? sym(MI.svgBadge('holy', G.MapView.HER_COL.religious, 15), '宗教发源') : ''}${eraIdx(year) <= 3 ? sym(MI.svgBadge('cradle', G.MapView.HER_COL.culture, 15), '文明摇篮') : ''}</div>` : '');
    }
    function fitCanvas(cv, h) { const pe = cv.parentElement, r = pe.getBoundingClientRect(), cs = getComputedStyle(pe), dpr = (devicePixelRatio || 1) * UZ(cv); const inset = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) + (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0); const w = Math.max(10, r.width / UZ(cv) - inset); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = w + 'px'; cv.style.height = h + 'px'; const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); return [x, w]; }
    // 时间轴：上排时代名，中间一条细色带，下排年份；所有文字按实际宽度避让，绝不叠在一起
    // 事件按时间排列。只在数据、宽度或像素比变化时重画，命中取指针附近最近的原事件。
    let ticks=[], tickWidth=0;
    function tickAt(ev) {
        if (!ticks.length || deep()) return;
        const rect=ev.target.getBoundingClientRect(), u=(ev.clientX-rect.left)/rect.width;
        let a=0, b=ticks.length;
        while (a<b) {
            const m=(a+b)>>>1;
            if (tOf(ticks[m].time)<=u) a=m+1;
            else b=m;
        }
        const dist=e=>Math.abs(tOf(e.time)-u)*rect.width;
        const e=a===0 || a<ticks.length && dist(ticks[a])<dist(ticks[a-1]) ? ticks[a] : ticks[a-1];
        return dist(e)<=4 ? e : null;
    }
    function drawTicks(w) {
        const cv=$('tlTicks'), dpr=(devicePixelRatio||1)*UZ(cv);
        cv.hidden=!!deep();
        if (cv.hidden || tickWidth===Math.round(w*dpr) && cv.height===Math.round(9*dpr)) return;
        cv.width=tickWidth=Math.round(w*dpr);
        cv.height=Math.round(9*dpr);
        const ctx=cv.getContext('2d');
        ctx.scale(dpr,dpr);
        ctx.strokeStyle='#fbf6ea';
        for (const e of ticks) {
            ctx.fillStyle=KIND_COL[e.kind] || '#888';
            ctx.beginPath();
            ctx.arc(tOf(e.time)*w,4,e.kind==='stage'?2:3,0,2*Math.PI);
            ctx.fill();ctx.stroke();
        }
    }
    let bandEra = -1;
    function drawBand() {
        if (!H)
            return;
        const BH = 46, [x, w] = fitCanvas($('tlBand'), BH);
        drawTicks(w);
        x.clearRect(0, 0, w, BH);
        if (deep()) return G.DeepMap.band(x, w, BH);
        const css = getComputedStyle(document.documentElement), tok = (k, d) => css.getPropertyValue(k).trim() || d;
        const cType = tok('--type', '#fffaee'), cSec = tok('--secondary', '#c9c5b9'), cMuted = tok('--muted', '#8a877e'), cRule = tok('--rule', '#4a4a46'), cRaised = tok('--raised', '#2a2a2a');
        const sans = tok('--font', 'sans-serif'), mono = tok('--mono', 'monospace');
        const segs = [];
        const n = H.eraAt.length;
        for (let k = 0; k < n; k++) {
            const e = Math.max(2, H.eraAt[k]), y0 = k * H.eraStep, y1 = Math.min(H.E, (k + 1) * H.eraStep);
            const last = segs[segs.length - 1];
            if (last && last.e === e)
                last.y1 = y1;
            else
                segs.push({ e, y0, y1 });
        }
        const cur = eraIdx(year);
        bandEra = cur;
        const BAND_Y = 16, BAND_H = 6;
        // 底线
        x.fillStyle = cRule;
        x.fillRect(0, BAND_Y + BAND_H / 2 - .5, w, 1);
        x.textBaseline = 'alphabetic';
        x.textAlign = 'left';
        let labelRight = -Infinity;
        for (const sg of segs) {
            const a = Math.round(tOf(sg.y0) * w), b = Math.round(tOf(sg.y1) * w), live = year >= sg.y0 && (year < sg.y1 || sg.y1 >= H.E);
            x.fillStyle = sg.e <= 2 ? cRaised : `rgb(${STAGE_COL[sg.e]})`;
            x.fillRect(a + (a > 0 ? 1 : 0), BAND_Y, Math.max(1, b - a - (a > 0 ? 1 : 0)), BAND_H);
            // 时代起点的竖向标记
            x.fillStyle = cRule;
            if (a > 0)
                x.fillRect(a, 1, 1, BAND_Y + BAND_H - 1);
            const t = sg.e <= 2 ? '史前' : H.eraNames[sg.e];
            x.font = (live ? '700 ' : '500 ') + '11px ' + sans;
            const tw = x.measureText(t).width, lx = a + (a > 0 ? 5 : 0);
            if (lx >= labelRight + 6 && lx + tw <= b - 3) {
                x.fillStyle = live ? cType : cSec;
                x.fillText(t, lx, 11);
                labelRight = lx + tw;
            }
        }
        // 年份：起点、城邦时代起点、每 500 年、终点；按文字实宽排布，终点优先
        x.font = '400 10px ' + mono;
        x.textBaseline = 'top';
        const marks = [0, Math.round(Y0)];
        for (let yy = Math.ceil(Y0 / 500) * 500; yy < H.E; yy += 500)
            marks.push(yy);
        const box = yy => { const px = tOf(yy) * w, tw = x.measureText(String(yy)).width; const left = yy === 0 ? px : Math.min(w - tw, Math.max(0, px - tw / 2)); return { yy, px, left, right: left + tw }; };
        const placed = [];
        const end = box(H.E);
        end.left = Math.max(0, w - (end.right - end.left));
        end.right = w;
        for (const yy of [...new Set(marks)].sort((p, q) => p - q)) {
            if (yy >= H.E)
                continue;
            const bx = box(yy);
            const prev = placed[placed.length - 1];
            if (prev && bx.left < prev.right + 10)
                continue;
            if (bx.right > end.left - 10)
                continue;
            placed.push(bx);
        }
        placed.push(end);
        for (const bx of placed) {
            x.fillStyle = cRule;
            x.fillRect(Math.min(w - 1, Math.round(bx.px)), 30, 1, 3);
            x.fillStyle = bx.yy === H.E ? cSec : cMuted;
            x.fillText(String(bx.yy), bx.left, 34);
        }
    }
    // ---------- 世系河流图 ----------
    const RIV = { data: null, cache: null, geo: null };
    function toggleRiver(force) { const el = $('tlRiver'); el.hidden = force === undefined ? !el.hidden : !force; $('tlRiverBtn').classList.toggle('on', !el.hidden); if (!el.hidden) {
        G.PowerRank?.hide();
        if (!RIV.data)
            RIV.data = buildRiver();
        RIV.cache = null;
        drawRiver();
    } }
    function buildRiver() {
        const P = H.polities, nP = P.length, O = H.own;
        let minB = H.E;
        for (const q of P)
            if (q.born < minB)
                minB = q.born;
        const STEP = 25, S = [], t0 = Math.max(0, Math.floor((minB - 60) / STEP) * STEP);
        for (let t = t0; t < H.E; t += STEP)
            S.push(t);
        S.push(H.E);
        const nS = S.length; /* 从第一个国家兴起前不久开始：史前不占画面 */
        // 每个政权在各采样年份的疆域面积
        const A = new Float32Array(nP * nS);
        let land = 0;
        for (let r = 1; r <= H.nR; r++) {
            if (H.weight[r] > 0)
                land += H.area[r];
            const a = O.off[r], b = O.off[r + 1];
            if (a === b)
                continue;
            const w = H.area[r];
            let i = a;
            for (let k = 0; k < nS; k++) {
                while (i < b && O.year[i] <= S[k])
                    i++;
                const o = i > a ? O.owner[i - 1] : -1;
                if (o >= 0)
                    A[countryOf(o, S[k]) * nS + k] += w;
            }
        }
        // 国统：改朝换代、起义建立的新朝共享国统
        const linIdx = new Map(), L = [];
        P.forEach((q, i) => { let li = linIdx.get(q.lin); if (li === undefined) {
            li = L.length;
            linIdx.set(q.lin, li);
            L.push({ members: [], area: new Float32Array(nS), peak: 0, born: q.born, died: 0 });
        } const g = L[li]; g.members.push(i); g.born = Math.min(g.born, q.born); g.died = Math.max(g.died, q.died === null || q.died === undefined ? H.E : q.died); for (let k = 0; k < nS; k++)
            g.area[k] += A[i * nS + k]; });
        for (const g of L) {
            let pk = 0, pp = g.members[0];
            for (let k = 0; k < nS; k++)
                if (g.area[k] > pk)
                    pk = g.area[k];
            g.peak = pk;
            for (const m of g.members)
                if (P[m].peakN > P[pp].peakN)
                    pp = m;
            g.color = P[pp].color;
            g.first = g.members.reduce((a, b) => P[a].born <= P[b].born ? a : b);
            g.civ = P[g.first].civ;
            g.last = g.members.reduce((a, b) => (P[a].died ?? H.E) >= (P[b].died ?? H.E) ? a : b);
        }
        // 选出成过气候的国统（其余并成“诸小国”）
        const ranked = L.map((g, i) => i).filter(i => L[i].peak >= land * 0.0025).sort((a, b) => L[b].peak - L[a].peak).slice(0, 120);
        const shown = new Set(ranked);
        const others = new Float32Array(nS);
        L.forEach((g, i) => { if (!shown.has(i))
            for (let k = 0; k < nS; k++)
                others[k] += g.area[k]; });
        // 排序：按文明分组；分裂、割据、起义而来的国统紧挨母国（看上去就是分叉）
        const parentOf = i => { const q = P[L[i].first]; const pa = q.parents.find(x => x.kind === 'split' || x.kind === 'secede' || x.kind === 'revolt'); if (!pa)
            return -1; const li = linIdx.get(P[pa.id].lin); return shown.has(li) && li !== i ? li : -1; };
        const kids = new Map(), roots = [];
        for (const i of ranked) {
            const pa = parentOf(i);
            if (pa >= 0) {
                if (!kids.has(pa))
                    kids.set(pa, []);
                kids.get(pa).push(i);
            }
            else
                roots.push(i);
        }
        const civOrder = new Map();
        [...ranked].sort((a, b) => L[a].born - L[b].born).forEach(i => { const c = L[i].civ; if (!civOrder.has(c))
            civOrder.set(c, civOrder.size); });
        roots.sort((a, b) => civOrder.get(L[a].civ) - civOrder.get(L[b].civ) || L[a].born - L[b].born);
        const order = [];
        const dfs = i => { order.push(i); for (const c of (kids.get(i) || []).sort((a, b) => L[a].born - L[b].born))
            dfs(c); };
        roots.forEach(dfs);
        // 汇流：国统终结时被谁吞并；复国：虚线连回故国
        const merges = [], restores = [];
        for (const i of order) {
            const lq = P[L[i].last];
            if (lq.died === null || lq.died === undefined)
                continue;
            const ch = lq.children.find(x => x.kind === 'conquer');
            if (ch) {
                const lj = linIdx.get(P[ch.id].lin);
                if (shown.has(lj) && lj !== i)
                    merges.push([i, lj, lq.died]);
            }
        }
        for (const i of order)
            for (const m of L[i].members) {
                const q = P[m];
                if (q.restoreOf >= 0) {
                    const lj = linIdx.get(P[q.restoreOf].lin);
                    if (shown.has(lj) && lj !== i)
                        restores.push([lj, i, q.restoreYear]);
                }
            }
        /* 起点：国家疆域合计达到最大值的 3% 前一百年（此前只是零星城邦，不占画面） */
        let mxT = 0;
        const totK = new Float32Array(nS);
        for (let k = 0; k < nS; k++) {
            let a = others[k];
            for (const i of order)
                a += L[i].area[k];
            totK[k] = a;
            if (a > mxT)
                mxT = a;
        }
        let kf = 0;
        while (kf < nS - 1 && totK[kf] < mxT * 0.03)
            kf++;
        const tStart = Math.max(t0, S[kf] - 100);
        return { S, nS, A, L, order, others, land, merges, restores, linIdx, t0: tStart };
    }
    function riverX(t, w) { const t0 = RIV.data ? RIV.data.t0 : 0; return 16 + Math.max(0, Math.min(1, (t - t0) / Math.max(1, H.E - t0))) * (w - 32); }
    function drawRiver() {
        const el = $('tlRiver');
        if (el.hidden || !RIV.data)
            return;
        const D = RIV.data, cv = $('tlRiverCv');
        const box = cv.parentElement.getBoundingClientRect(), z = UZ(cv), dpr = (devicePixelRatio || 1) * z, w = Math.max(200, box.width / z), hh = Math.max(160, box.height / z);
        if (!RIV.cache || RIV.cache.w !== w || RIV.cache.h !== hh) {
            const off = document.createElement('canvas');
            off.width = Math.round(w * dpr);
            off.height = Math.round(hh * dpr);
            const x = off.getContext('2d');
            x.setTransform(dpr, 0, 0, dpr, 0, 0);
            const top = 24, bot = hh - 20, plotH = bot - top, P = H.polities, gap = 0.8;
            x.fillStyle = '#fbfaf6';
            x.fillRect(0, 0, w, hh);
            // 时代色带
            {
                const n = H.eraAt.length;
                let k0 = 0;
                x.font = '600 10px sans-serif';
                x.textBaseline = 'middle';
                x.textAlign = 'center';
                for (let k = 1; k <= n; k++)
                    if (k === n || Math.max(2, H.eraAt[k]) !== Math.max(2, H.eraAt[k0])) {
                        const e = Math.max(2, H.eraAt[k0]), a = riverX(k0 * H.eraStep, w), b = riverX(Math.min(H.E, k * H.eraStep), w);
                        x.fillStyle = e <= 2 ? '#e8e2d0' : `rgb(${STAGE_COL[e]})`;
                        x.globalAlpha = 0.5;
                        x.fillRect(a, 4, b - a, 13);
                        x.globalAlpha = 1;
                        const t = e <= 2 ? '史前' : H.eraNames[e];
                        if (b - a > x.measureText(t).width + 6) {
                            x.fillStyle = e <= 2 ? '#7a6e58' : '#fff';
                            x.fillText(t, (a + b) / 2, 10.5);
                        }
                        k0 = k;
                    }
            }
            // 堆叠：每个采样年份，按顺序从上往下排各国统，底部为诸小国与部族之地
            const Y0 = D.order.map(() => new Float32Array(D.nS)), Y1 = D.order.map(() => new Float32Array(D.nS));
            /* 上下对称居中的流图：按整段历史里国家疆域总和的最大值撑满高度 */
            let mxTot = 1e-9;
            const tot = new Float32Array(D.nS);
            for (let k = 0; k < D.nS; k++) {
                let a = D.others[k];
                D.order.forEach(li => { a += D.L[li].area[k]; });
                tot[k] = a;
                if (a > mxTot)
                    mxTot = a;
            }
            const nGap = new Float32Array(D.nS);
            for (let k = 0; k < D.nS; k++)
                D.order.forEach(li => { if (D.L[li].area[k] > 0)
                    nGap[k]++; });
            let mxGap = 0;
            for (let k = 0; k < D.nS; k++)
                mxGap = Math.max(mxGap, nGap[k]);
            const gp = Math.min(gap, plotH * 0.12 / Math.max(1, mxGap)), sc = (plotH * 0.95 - gp * mxGap) / mxTot;
            for (let k = 0; k < D.nS; k++) {
                let acc = top + (plotH - tot[k] * sc - gp * nGap[k]) / 2;
                D.order.forEach((li, j) => { const hgt = D.L[li].area[k] * sc; Y0[j][k] = acc; Y1[j][k] = acc + hgt; acc += hgt + (hgt > 0 ? gp : 0); });
            }
            RIV.sc = sc;
            const X = D.S.map(t => riverX(t, w));
            const strip = (ya, yb, k0, k1, fill) => { x.beginPath(); x.moveTo(X[k0], ya[k0]); for (let k = k0 + 1; k <= k1; k++) {
                const xm = (X[k - 1] + X[k]) / 2;
                x.bezierCurveTo(xm, ya[k - 1], xm, ya[k], X[k], ya[k]);
            } x.lineTo(X[k1], yb[k1]); for (let k = k1 - 1; k >= k0; k--) {
                const xm = (X[k + 1] + X[k]) / 2;
                x.bezierCurveTo(xm, yb[k + 1], xm, yb[k], X[k], yb[k]);
            } x.closePath(); x.fillStyle = fill; x.fill(); x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 0.6; x.stroke(); };
            D.order.forEach((li, j) => {
                const g = D.L[li];
                let k0 = -1, k1 = -1;
                for (let k = 0; k < D.nS; k++)
                    if (g.area[k] > 0) {
                        if (k0 < 0)
                            k0 = k;
                        k1 = k;
                    }
                if (k0 < 0)
                    return;
                k0 = Math.max(0, k0 - 1);
                k1 = Math.min(D.nS - 1, k1 + 1);
                strip(Y0[j], Y1[j], k0, k1, `rgb(${g.color})`);
                // 改朝换代：在河上画一道细缝
                let lastSeam = -1e9;
                for (const m of g.members) {
                    if (m === g.first)
                        continue;
                    const t = P[m].born, k = D.S.findIndex(s0 => s0 >= t);
                    if (k < 0 || Y1[j][k] - Y0[j][k] < 5 || X[k] - lastSeam < 14)
                        continue;
                    lastSeam = X[k];
                    x.strokeStyle = 'rgba(255,255,255,.6)';
                    x.lineWidth = 1;
                    x.beginPath();
                    x.moveTo(X[k], Y0[j][k] + 1);
                    x.lineTo(X[k], Y1[j][k] - 1);
                    x.stroke();
                }
            });
            // 诸小国与部族之地
            {
                const ya = new Float32Array(D.nS), yb = new Float32Array(D.nS);
                for (let k = 0; k < D.nS; k++) {
                    let last = top + (plotH - tot[k] * sc - gp * nGap[k]) / 2;
                    D.order.forEach((li, j) => { if (Y1[j][k] > last)
                        last = Y1[j][k]; });
                    ya[k] = last + (D.others[k] > 0 ? gp : 0);
                    yb[k] = ya[k] + D.others[k] * sc;
                }
                strip(ya, yb, 0, D.nS - 1, 'rgba(176,170,160,.45)');
                {
                    let bk = 0, bw = 0;
                    for (let k = 0; k < D.nS; k++)
                        if (yb[k] - ya[k] > bw) {
                            bw = yb[k] - ya[k];
                            bk = k;
                        }
                    if (bw > 12) {
                        x.font = '11px sans-serif';
                        x.fillStyle = '#6f6a62';
                        x.textAlign = 'center';
                        x.textBaseline = 'middle';
                        x.fillText('诸小国', X[bk], (ya[bk] + yb[bk]) / 2);
                    }
                }
            }
            // 汇流与复国的连线
            const mid = (j, k) => (Y0[j][k] + Y1[j][k]) / 2, posOf = new Map(D.order.map((li, j) => [li, j])), kAt = t => Math.max(0, Math.min(D.nS - 1, D.S.findIndex(s0 => s0 >= t)));
            x.lineWidth = 1.2;
            for (const [a, b, t] of D.merges) {
                const ja = posOf.get(a), jb = posOf.get(b), k = kAt(t), kp = Math.max(0, k - 1);
                const xa = X[kp], ya = mid(ja, kp), xb = X[Math.min(D.nS - 1, k + 1)], yb = mid(jb, Math.min(D.nS - 1, k + 1));
                x.strokeStyle = 'rgba(60,52,44,.28)';
                x.beginPath();
                x.moveTo(xa, ya);
                x.bezierCurveTo((xa + xb) / 2, ya, (xa + xb) / 2, yb, xb, yb);
                x.stroke();
            }
            x.setLineDash([3, 3]);
            for (const [a, b, t] of D.restores) {
                const ja = posOf.get(a), jb = posOf.get(b), k = kAt(t), kp = Math.max(0, k - 1), ka = Math.max(0, k - 2), xb = riverX(t, w), f = k === kp ? 0 : (t - D.S[kp]) / (D.S[k] - D.S[kp]), yb = mid(jb, kp) + (mid(jb, k) - mid(jb, kp)) * f;
                x.strokeStyle = `rgba(${D.L[b].color},.8)`;
                x.beginPath();
                x.moveTo(X[ka], mid(ja, ka));
                x.bezierCurveTo((X[ka] + xb) / 2, mid(ja, ka), (X[ka] + xb) / 2, yb, xb, yb);
                x.stroke();
            }
            x.setLineDash([]);
            // 国名：每个政权在它最宽处标名
            x.textAlign = 'center';
            x.textBaseline = 'middle';
            D.order.forEach((li, j) => {
                for (const m of D.L[li].members) {
                    let bk = -1, bw = 0;
                    for (let k = 0; k < D.nS; k++)
                        if (D.A[m * D.nS + k] > 0) {
                            const ww = Y1[j][k] - Y0[j][k];
                            if (ww > bw) {
                                bw = ww;
                                bk = k;
                            }
                        }
                    if (bk < 0 || bw < 7)
                        continue;
                    const t = D.S[bk], n = Math.round(D.A[m * D.nS + bk] / Math.max(1, D.land) * H.nR), name = polName(m, t, Math.max(1, countAt(m, t))), fs = Math.max(9, Math.min(15, bw * 0.62));
                    x.font = `600 ${fs}px "Songti SC","STSong","Noto Serif SC",serif`;
                    const tw = x.measureText(name).width;
                    let a = bk, b = bk;
                    while (a > 0 && D.A[m * D.nS + a - 1] > 0 && X[bk] - X[a - 1] < tw / 2 + 4)
                        a--;
                    while (b < D.nS - 1 && D.A[m * D.nS + b + 1] > 0 && X[b + 1] - X[bk] < tw / 2 + 4)
                        b++;
                    if (X[b] - X[a] < tw * 0.7)
                        continue;
                    void n;
                    x.lineWidth = 3;
                    x.strokeStyle = 'rgba(255,255,255,.55)';
                    x.strokeText(name, X[bk], (Y0[j][bk] + Y1[j][bk]) / 2);
                    x.fillStyle = '#2a241f';
                    x.fillText(name, X[bk], (Y0[j][bk] + Y1[j][bk]) / 2);
                }
            });
            // 年份刻度
            x.fillStyle = '#8b96a0';
            x.font = '10px sans-serif';
            x.textBaseline = 'top';
            let lastX = -99;
            for (let t = Math.ceil(D.t0 / 250) * 250; t <= H.E; t += 250) {
                const px = riverX(t, w);
                if (px - lastX < 44)
                    continue;
                x.textAlign = 'center';
                x.fillText(String(t), px, bot + 4);
                x.fillRect(px, bot, 1, 3);
                lastX = px;
            }
            RIV.cache = { w, h: hh, off, Y0, Y1, X, top, bot };
        }
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(hh * dpr);
        cv.style.width = w + 'px';
        cv.style.height = hh + 'px';
        const x = cv.getContext('2d');
        x.setTransform(1, 0, 0, 1, 0, 0);
        x.drawImage(RIV.cache.off, 0, 0);
        x.setTransform(dpr, 0, 0, dpr, 0, 0);
        const cx = riverX(year, w);
        x.fillStyle = 'rgba(26,115,232,.9)';
        x.fillRect(cx - 0.75, RIV.cache.top, 1.5, RIV.cache.bot - RIV.cache.top);
        if (focusP >= 0 && RIV.data) {
            const li = RIV.data.linIdx.get(H.polities[focusP].lin), j = RIV.data.order.indexOf(li);
            if (j >= 0) {
                const c = RIV.cache;
                x.strokeStyle = '#1a73e8';
                x.lineWidth = 2;
                x.beginPath();
                for (let k = 0; k < RIV.data.nS; k++) {
                    if (c.Y1[j][k] - c.Y0[j][k] <= 0)
                        continue;
                    x.rect(c.X[k] - 1, c.Y0[j][k], 2, c.Y1[j][k] - c.Y0[j][k]);
                }
                x.stroke();
            }
        }
    }
    function riverAt(ev) {
        const c = RIV.cache, D = RIV.data;
        if (!c || !D)
            return null;
        const r = $('tlRiverCv').getBoundingClientRect(), z = UZ($('tlRiverCv')), mx = (ev.clientX - r.left) / z, my = (ev.clientY - r.top) / z;
        let k = 0, bd = 1e9;
        c.X.forEach((xx, i) => { const d = Math.abs(xx - mx); if (d < bd) {
            bd = d;
            k = i;
        } });
        for (let j = 0; j < D.order.length; j++)
            if (my >= c.Y0[j][k] && my <= c.Y1[j][k] && c.Y1[j][k] > c.Y0[j][k]) {
                const g = D.L[D.order[j]];
                let m = -1, ma = 0;
                for (const p of g.members)
                    if (D.A[p * D.nS + k] > ma) {
                        ma = D.A[p * D.nS + k];
                        m = p;
                    }
                return { k, t: D.S[k], m, share: ma / D.land, mx, my };
            }
        return { k, t: D.S[k], m: -1, mx, my };
    }
    function riverHover(ev) {
        const h0 = riverAt(ev), tip = $('tlRiverTip');
        if (!h0 || h0.m < 0) {
            tip.hidden = true;
            return;
        }
        const q = H.polities[h0.m];
        tip.innerHTML = `<b>${esc(polName(h0.m, h0.t, Math.max(1, countAt(h0.m, h0.t))))}</b><span>${dateLabel(q.born)} — ${q.died === null || q.died === undefined ? '至今' : dateLabel(q.died)}</span><span>${dateLabel(h0.t)} · 占世界陆地 ${(h0.share * 100).toFixed(1)}%</span><span style="color:#c9c2b3">点击：跳到这一年并查看该国</span>`;
        tip.hidden = false;
        tip.style.left = Math.min(h0.mx + 14, $('tlRiverCv').clientWidth - 200) + 'px';
        tip.style.top = (h0.my + 12) + 'px';
    }
    function riverClick(ev) { const h0 = riverAt(ev); if (!h0)
        return; setPlaying(false); setYear(h0.t); if (h0.m >= 0)
        setFocus(h0.m); drawRiver(); }
    const ROW_H = 15;
    function drawRows() {
        if (!H || $('tlDrawer').hidden)
            return;
        const h = rows.length * ROW_H + 6, [x, w] = fitCanvas($('tlRowsCv'), h), bw = w - NAME_W - 8, X = yy => NAME_W + tOf(yy) * bw;
        x.clearRect(0, 0, w, h);
        x.textBaseline = 'middle';
        x.fillStyle = '#f4f1ea';
        x.fillRect(NAME_W, 0, PRE * bw, h); // 史前段
        rows.forEach((row, i) => {
            const y0 = 3 + i * ROW_H;
            x.fillStyle = `rgb(${row.color})`;
            x.fillRect(2, y0 + 3, 9, 9);
            x.font = (row.kind === 'ancient' ? 'italic ' : '') + '12px ' + SERIF;
            x.fillStyle = row.kind === 'ancient' ? '#6b5a48' : '#2e2a26';
            x.textAlign = 'left';
            let nm = row.name;
            while (x.measureText(nm).width > NAME_W - 20 && nm.length > 2)
                nm = nm.slice(0, -1);
            x.fillText(nm, 16, y0 + ROW_H / 2);
            for (let s = 1; s <= 8; s++) {
                const a = row.ages[s];
                if (a == null || a >= row.end)
                    continue;
                let b = row.end;
                for (let t = s + 1; t <= 8; t++)
                    if (row.ages[t] != null) {
                        b = Math.min(b, row.ages[t]);
                        break;
                    }
                x.fillStyle = `rgb(${STAGE_COL[s]})`;
                x.fillRect(X(a), y0 + 3, Math.max(1, X(b) - X(a)), ROW_H - 6);
            }
            if (row.kind === 'ancient') {
                x.font = '10px sans-serif';
                x.fillStyle = '#8b7f70';
                x.fillText('亡', X(row.end) + 4, y0 + ROW_H / 2);
            }
        });
        x.fillStyle = 'rgba(26,115,232,.9)';
        x.fillRect(X(year) - 0.75, 0, 1.5, h);
    }
    function rowAt(ev) { const r = $('tlRowsCv').getBoundingClientRect(); const i = Math.floor(((ev.clientY - r.top) / UZ(rc0()) - 3) / ROW_H); return rows[i] || null; }
    function rowTitle(row) {
        const ages = [];
        for (let s = 1; s <= 8; s++)
            if (row.ages[s] != null && row.ages[s] < row.end)
                ages.push(`${row.stageNames[s]} ${row.ages[s]}`);
        return `${row.name}（${cultureOwner(row)} · ${row.type}文明 · 文化库：${row.lib}）\n${ages.join(' → ')}${row.kind === 'ancient' ? `\n约${dateLabel(row.end)}衰亡，故地并入${row.succ >= 0 ? H.civs[row.succ].name : '后来者'}` : ''}${row.titles ? `\n政体称谓：${[row.titles[2], row.titles[3], row.titles[4], row.titles[5]].filter(Boolean).join(' → ')}` : ''}`;
    }
    // 人口只读最近一个不晚于当前年份的采样，不插值也不借用未来数据。
    function humanSnapshotAt(y) {
        const list = H.human && H.human.snapshots;
        if (!list || !list.length)
            return null;
        let lo = 0, hi = list.length;
        while (lo < hi) {
            const m = (lo + hi) >>> 1;
            if (list[m].year <= y)
                lo = m + 1;
            else
                hi = m;
        }
        return lo ? list[lo - 1] : null;
    }
    function humanGroupRows(regions, snap) {
        const groups = [new Map(), new Map(), new Map()];
        let total = 0;
        for (const r of regions)
            for (let i = snap.offsets[r]; i < snap.offsets[r + 1]; i++) {
                const n = snap.population[i];
                if (!(n > 0))
                    continue;
                total += n;
                [snap.species[i], snap.culture[i], snap.religion[i]].forEach((id, k) => groups[k].set(id, (groups[k].get(id) || 0) + n));
            }
        const name = [id => H.human.species[id] ? H.human.species[id].label : '未知种族', cultureName,
            id => id >= 0 ? (H.religions[id] ? H.religions[id].name : '未知信仰') : '原始宗教'];
        const fmt = map => {
            const sorted = [...map].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
            return sorted;
        };
        const pct = value => { const p = value * 100 / total; return p < 0.1 ? '<0.1%' : p.toFixed(1) + '%'; };
        const rows = [['人口记录', `第 ${snap.year} 年 · ${Math.round(total).toLocaleString('zh-CN')} 人`]];
        if (snap.calculatedThroughYear < snap.year)
            rows.push(['人口步进', `演算至第 ${snap.calculatedThroughYear} 年，其后不足十年沿用该人口状态`]);
        if (total > 0)
            groups.forEach((map, k) => {
                const values = fmt(map), visible = values.slice(0, 3).map(([id, n]) => `${name[k](id)} ${pct(n)}`);
                const rest = values.slice(3).reduce((n, item) => n + item[1], 0);
                if (rest)
                    visible.push(`其他 ${pct(rest)}`);
                rows.push([['种族', '文化构成', '信仰构成'][k], visible.join('、')]);
            });
        return rows;
    }
    // 人口组取最近采样；模板和地方采用词条只展示所选年份已存在的内容。
    function humanTraitRows(r, snap, y) {
        const ids = [new Set(), new Set(), new Set()];
        for (let i = snap.offsets[r]; i < snap.offsets[r + 1]; i++)
            if (snap.population[i] > 0) {
                ids[0].add(snap.species[i]);
                ids[1].add(snap.culture[i]);
                ids[2].add(snap.religion[i]);
            }
        const catalog = new Map(G.HumanRules.TRAITS.map(t => [t.id, t]));
        const fmt = (def, local) => {
            const traits = new Map((def.traits || []).map(t => [t.id, t.strength]));
            for (const e of local || [])
                traits.set(e.trait, Math.max(traits.get(e.trait) || 0, e.strength));
            return [...traits].map(([id, strength]) => { const t = catalog.get(id); return `${t ? t.label : id}${strength < 1 ? `（${Math.round(strength * 100)}%）` : ''}`; }).join('、') || '无';
        };
        const rows = [], specs = [...ids[0]].sort((a, b) => a - b).map(id => H.human.species[id]).filter(Boolean);
        if (specs.length)
            rows.push(['种族天赋', specs.map(def => `${def.label}：${fmt(def)}`).join('；')]);
        const cultures = [...ids[1]].sort((a, b) => a - b).map(id => {
            const def = id >= 0 ? H.civs[id] : id <= -2 ? H.ancient[-2 - id] : null;
            if (!def)
                return null;
            const local = (H.human.exchange || []).filter(e => e.region === r && e.targetCulture === id && e.year <= y);
            return `${def.name}：${fmt(def, local)}`;
        }).filter(Boolean);
        if (cultures.length)
            rows.push(['文化理念', cultures.join('；')]);
        const faiths = [...ids[2]].sort((a, b) => a - b).map(id => id >= 0 ? H.religions[id] : null)
            .filter(def => def && Number.isFinite(def.founded) && def.founded <= y);
        if (faiths.length)
            rows.push(['宗教信条', faiths.map(def => `${def.name}：${fmt(def)}`).join('；')]);
        if (rows.length)
            rows.unshift(['词条日期', `${dateLabel(y)}；关联人口取第 ${snap.year} 年采样`]);
        return rows;
    }
    function humanRows(r, y) {
        if (!H.human)
            return [];
        const snap = humanSnapshotAt(y);
        if (!snap)
            return [['人口记录', '该年份之前暂无采样']];
        if (snap.offsets[r] === undefined || snap.offsets[r + 1] === undefined)
            return [['人口记录', `第 ${snap.year} 年 · 无此地区数据`]];
        const peoples=H.human.peoples;
        const empty=peoples?.disasters.find(z=>z.r===r && z.year<=y && y<(z.reopened ?? Infinity));
        if(empty) return [['人口记录','魔灾封闭区 · 无人居住'],['灾变记录',dateLabel(empty.year)+'有 '+empty.moved.toLocaleString('zh-CN')+' 人撤离，'+empty.dead.toLocaleString('zh-CN')+' 人遇难']];
        const rows = humanGroupRows([r], snap), changes = H.human.exchange || [];
        if(peoples?.initial[r]>0) rows.push(['最早居民', H.human.species[peoples.founder[r]].label+' · '+peoples.initial[r].toLocaleString('zh-CN')+' 人']);
        const state=H.polities[ownerAt(r,y)]?.community?.findLast(a=>a.year<=y);
        if(state && (app.data.magic || H.human.species.length>1))
            rows.push(['族群政策',state.policy]);
        rows[0] = ['人口记录', `${dateLabel(y)}约 ${Math.round(regPopAt(r, y)).toLocaleString('zh-CN')} 人（户口逐十年记账）· 族群构成取第 ${snap.year} 年采样`];
        rows.push(...humanTraitRows(r, snap, y));
        let latest = null;
        for (const e of changes)
            if (e.region === r && e.year <= y && (!latest || e.year > latest.year))
                latest = e;
        if (latest) {
            const trait = G.HumanRules.TRAITS.find(t => t.id === latest.trait);
            rows.push(['文化交流', `第 ${latest.year} 年 · 部分居民由${cultureName(latest.targetCulture)}转向${cultureName(latest.sourceCulture)}；当地吸收${trait ? trait.label : latest.trait}词条`]);
        }
        let migration = null;
        for (const e of H.human.migration || [])
            if ((e.from === r || e.to === r) && e.year <= y && (!migration || e.year > migration.year))
                migration = e;
        if (migration) {
            const who = H.human.species[migration.species];
            const route = migration.to === r ? '迁入' : '迁出';
            rows.push(['迁徙记录', `第 ${migration.year} 年 · ${who ? who.label : '未知种族'}${route} ${Math.round(migration.population).toLocaleString('zh-CN')} 人（每期仅保留部分记录）`]);
            rows.push(['迁徙条件', `路程 ${migration.travelDays.toFixed(1)} 天 · 折算成本 ${migration.costDays.toFixed(1)} 天 · ${migration.reason}`]);
        }
        const economy = H.human.economy;
        if (economy && y >= H.E && snap.year === H.E) {
            const demand = economy.foodDemand[r], available = economy.foodAvailable[r], cost = economy.unitCost[r];
            if (Number.isFinite(demand) && Number.isFinite(available))
                rows.push(['终局粮食估计', `需求 ${Math.round(demand).toLocaleString('zh-CN')} · 可用 ${Math.round(available).toLocaleString('zh-CN')} 人年粮（不含库存和海贸）`]);
            if (economy.foodProduction && economy.foodImport && economy.foodExport) {
                const f = v => Math.round(v).toLocaleString('zh-CN');
                rows.push(['粮食来源', `当地生产 ${f(economy.foodProduction[r])} + 输入 ${f(economy.foodImport[r])} − 输出 ${f(economy.foodExport[r])} 人年粮`]);
            }
            if (Number.isFinite(cost))
                rows.push(['供粮成本估计', `${cost.toFixed(1)} 劳动小时/人年粮（非交易价格）`]);
            if (economy.guards[r] > 0)
                rows.push(['要塞供养', `${economy.guards[r].toLocaleString('zh-CN')} 人年粮/年 · 供养后余粮 ${Math.round(economy.foodAfterFort[r] - demand).toLocaleString('zh-CN')} 人年粮`]);
        }
        rows.push(['推演条件', '适温、食物、时代承载之限、治理与民怨参与人口变化；战乱、破城、饥荒、瘟疫、民变直接减员；粮食不含库存和海贸']);
        return rows;
    }
    // 环形图：构成比例一眼可见；中心写最大一项的占比
    function donut(rows, total, center, sub) {
        const R = 32, C = 2 * Math.PI * R, tot = Math.max(1, total);
        let off = 0;
        const arcs = rows.map(r => { const len = r.n / tot * C, gap = rows.length > 1 && len > 2.5 ? 1.2 : 0, a = `<circle r="${R}" cx="40" cy="40" fill="none" stroke="${r.color}" stroke-width="9" stroke-dasharray="${Math.max(0.01, len - gap).toFixed(2)} ${(C - Math.max(0.01, len - gap)).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"><title>${esc(r.name)} ${(r.n / tot * 100).toFixed(1)}%</title></circle>`; off += len; return a; }).join('');
        return `<svg class="tp-donut" viewBox="0 0 80 80" aria-hidden="true"><g transform="rotate(-90 40 40)"><circle r="${R}" cx="40" cy="40" fill="none" stroke="rgba(19,17,14,.06)" stroke-width="9"/>${arcs}</g><text x="40" y="39" text-anchor="middle" class="tp-donut-v">${center}</text><text x="40" y="52" text-anchor="middle" class="tp-donut-s">${esc([...sub].slice(0, 4).join(''))}</text></svg>`;
    }
    // 单国视角的人口：总量 + 种族 / 文化 / 信仰三条构成色带（前四名列出，余者并入“其他”）
    const MIX_PAL = ['#b0754a', '#4f7a8a', '#8a6aa0', '#6f8f4e', '#b39345', '#9a5a5a', '#5f6f9a', '#8c8172'];
    function renderHumanFocus() {
        const el = $('tlHumanPop');
        if (!el || !H.human)
            return;
        const snap = humanSnapshotAt(year), hint = $('tlGrpPopHint');
        const regions = [];
        if (snap)
            for (let r = 1; r <= H.nR; r++) {
                const p = ownerAt(r, year);
                if (belongsTo(p, focusP, year))
                    regions.push(r);
            }
        const big = n => n >= 1e8 ? [(n / 1e8).toFixed(2), '亿'] : n >= 1e4 ? [(n / 1e4).toFixed(n >= 1e6 ? 0 : 1), '万'] : [Math.round(n).toLocaleString('zh-CN'), '人'];
        if (!snap || !regions.length) {
            if (hint)
                hint.textContent = '';
            el.innerHTML = `<p class="tf-none">${!snap ? '这一年之前还没有人口记录。' : `第 ${snap.year} 年记录人口时，本国尚无疆土。`}</p>`;
            return;
        }
        const maps = [new Map(), new Map(), new Map()], ethnic=new Map();
        let total = 0;
        for (const r of regions)
            if (regPopAt(r,year)>0) for (let i = snap.offsets[r]; i < snap.offsets[r + 1]; i++) {
                const n = snap.population[i];
                if (!(n > 0))
                    continue;
                total += n;
                [snap.species[i], snap.culture[i], snap.religion[i]].forEach((id, k) => maps[k].set(id, (maps[k].get(id) || 0) + n));
                if(snap.culture[i]!==-1){
                    const key=snap.species[i]+','+snap.culture[i];
                    ethnic.set(key,(ethnic.get(key)||0)+n);
                }
            }
        const NAME = [id => H.human.species[id] ? H.human.species[id].label : '未知种族', cultureName, id => id >= 0 ? (H.religions[id] ? H.religions[id].name : '未知信仰') : '原始宗教'];
        const COLOR = [id => { const c = H.human.species[id] && H.human.species[id].color; return Array.isArray(c) ? `rgb(${c.join(',')})` : null; }, () => null, id => { const c = id >= 0 && H.religions[id] && H.religions[id].color; return Array.isArray(c) ? `rgb(${c.join(',')})` : null; }];
        const pct = v => { const x = v * 100 / Math.max(1, total); return x < 0.1 ? '<0.1' : x >= 99.95 ? '100' : x.toFixed(1); };
        const block = (k, label) => {
            const list = [...maps[k]].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
            if (!list.length)
                return '';
            const top = list.slice(0, 4), rest = list.slice(4).reduce((n, x) => n + x[1], 0);
            const rows = top.map(([id, n], j) => ({ name: NAME[k](id), n, color: (id < 0 && k > 0) ? '#cfc4b0' : COLOR[k](id) || MIX_PAL[j % MIX_PAL.length] }));
            if (rest)
                rows.push({ name: '其他', n: rest, color: '#ddd3c1' });
            const lead = rows[0], lp = pct(lead.n);
            return `<div class="tp-block tp-pie"><h5>${label}<small>${list.length > 1 ? list.length + ' 种' : '单一'}</small></h5><div class="tp-pie-row">${donut(rows, total, lp + '%', lead.name)}
        <ul class="tp-list">${rows.map(r => `<li title="${esc(r.name)} · ${big(r.n).join(' ')}"><i style="background:${r.color}"></i><span>${esc(r.name)}</span><b>${pct(r.n)}%</b></li>`).join('')}</ul></div></div>`;
        };
        // 总数读户口账本当年的记录（与人口地图、国力榜同一本账）；族群构成按最近一次采样的比例
        const sampled = total;
        total = 0;
        for (const r of regions)
            total += regPopAt(r, year);
        if (sampled > 0)
            for (const m of maps)
                for (const [k, v] of m)
                    m.set(k, v / sampled * total);
        const lossTxt = (() => { const L = shocksIn(new Set(regions), year - 50, year); return L.length ? `近五十年境内${shockText(L.slice(0, 4))}。` : ''; })();
        const state=H.polities[focusP].community?.findLast(a=>a.year<=year);
        const count=n=>n.toLocaleString('zh-CN'), tally=(title,body)=>'<div><dt>'+title+'</dt><dd>'+body+'</dd></div>';
        let community='';
        if(state && (app.data.magic || H.human.species.length>1)) {
            community='<div class="tp-block"><h5>族群与施政<small>第 '+state.year+' 年</small></h5><dl class="tp-kv">'+
                tally('族群政策',esc(state.policy))+(state.policyReason?tally('施政缘由',esc(state.policyReason)):'')+
                (Number.isFinite(state.pressure)?tally('社会压力',state.pressure+' / 100'):'')+tally('境内居民',state.speciesCount+' 个种族 · '+state.ethnicCount+' 个民族')+
                (app.data.magic && state.mages?tally('境内法师',app.mageCount(state)):'')+
                (state.immigrantMages?tally('跨境迁入法师',count(state.immigrantMages)+' 人次'):'')+
                tally('迫害遇害',count(state.victims)+' 人')+tally('外逃难民',count(state.refugees)+' 人次')+
                tally('接纳难民',count(state.asylum)+' 人次')+'</dl>'+
                '<p class="tp-note">遇害、外逃及接纳数自本国建立起累计。'+(state.mageState?'法师参与施政，人口承载力和国力各提高 8%。':'')+'</p></div>';
        }
        if(ethnic.size){
            const heads=[...ethnic].sort((a,b)=>b[1]-a[1]).map(([key,n])=>{
                const [s,c]=key.split(',').map(Number);
                return '<li><i style="background:'+(COLOR[0](s)||MIX_PAL[0])+'"></i><span>'+esc(NAME[0](s)+' · '+NAME[1](c))+'</span><b>'+count(n)+' 人</b></li>';
            });
            community+='<details class="tp-block"><summary style="cursor:pointer">民族构成 · '+heads.length+' 支</summary>'+
                '<p class="tp-note">第 '+snap.year+' 年采样，按种族和文化认同合计，未形成文化的居民另计。</p><ul class="tp-list">'+heads.join('')+'</ul></details>';
        }
        const [num, unit] = big(total);
        if (hint)
            hint.textContent = num + ' ' + unit;
        el.innerHTML = `<div class="tp-head"><div class="tp-big"><small>${Math.floor(year)} 年户口</small><b>${num}<em>${unit}</em></b></div><dl class="tp-kv"><div><dt>统治文化</dt><dd>${esc(rulingCultureText(focusP, year))}</dd></div><div><dt>辖区</dt><dd>${regions.length}<small> 区</small></dd></div></dl></div>
      ${community}${block(0, '种族')}${block(1, '文化')}${block(2, '信仰')}
      <p class="tp-note">${lossTxt}以${dateLabel(year)}的疆域合计户口（与人口地图同一本账，逐十年记）；种族、文化、信仰的比例取第 ${snap.year} 年采样；统治文化取当年。</p>`;
    }
    // 悬浮信息：该处在当年的情况，按条目分组（国家与宗藩、省份、法理、人口构成……）；
    // 显示哪几组由「悬浮信息」面板按历史图层决定，默认只显示与当前图层相关的几项
    const HUMAN_KEY = { 最早居民:'speciesMix', 族群政策:'speciesMix', 灾变记录:'pop', 人口记录: 'pop', 人口步进: 'pop', 种族: 'speciesMix', 文化构成: 'cultureMix', 信仰构成: 'religionMix', 词条日期: 'traits', 种族天赋: 'traits', 文化理念: 'traits', 宗教信条: 'traits', 文化交流: 'exchange', 迁徙记录: 'exchange', 迁徙条件: 'exchange', 终局粮食估计: 'food', 粮食来源: 'food', 供粮成本估计: 'food', 要塞供养: 'food', 推演条件: 'food' };
    function tip(g) {
        if (!H)
            return null;
        const r = regionAtPoint(g[0], g[1]);
        if (!r)
            return null;
        const y = year, s = stageAt(r, y), cu = cultureAt(r, y, s), f = religionAt(r, y, cu);
        const civ = cu >= 0 ? H.civs[cu] : cu !== null && cu <= -2 ? H.ancient[-2 - cu] : null;
        const names = civ ? civ.stageNames : STAGE_GENERIC;
        const civTitle = civ ? civ.name : s >= 1 ? '早期农人' : (H.weight[r] > 0 ? '采集游群' : '无人荒野');
        const F = {}, put = (k, a, b) => { (F[k] || (F[k] = [])).push([a, b]); };
        const p = ownerAt(r, y);
        let stateName = '';
        if (p >= 0) {
            const c = capAt(p, y);
            if (isRebel(p, y)) {
                const target = countryOf(p, y);
                stateName = polName(target, y, Math.max(1, countAt(target, y)));
                put('polity', '国家', stateName);
                let n = 0;
                for (let k = 1; k <= H.nR; k++)
                    if (ownerAt(k, y) === p)
                        n++;
                put('polity', '控制', polName(p, y, n));
            }
            else {
                stateName = polName(p, y, countAt(p, y));
                put('polity', '国家', stateName);
            }
            const membership = diplomacy.at(y).byCountry.get(p);
            if (membership) {
                const { group, joined } = membership;
                put('polity', '盟国', group.members.filter(i => i !== p).map(countryName).join('、'));
                if (layer === 'alliance') {
                    put('polity', '入盟', dateLabel(joined));
                    put('polity', '盟约', group.against >= 0 ? '共抗' + countryName(group.against) : '相互驰援');
                }
            } else if (layer === 'alliance') put('polity', '盟约', '本月未结盟');
            {
                const L = liegeAt(p, y);
                if (L >= 0)
                    put('polity', '宗主', polName(L, y, Math.max(1, countAt(L, y))) + ' · 附庸');
                else {
                    let nv = 0;
                    for (let q = 0; q < H.polities.length; q++)
                        if (polN[q] > 0 && q !== p && liegeAt(q, y) === p)
                            nv++;
                    if (nv)
                        put('polity', '附庸', nv + ' 国');
                }
            }
            if (c && c[1] >= 0)
                put('polity', '都城', cityName(c[1], y));
            if (G.AdminSys) {
                const gl = govLabelAt(p, y);
                put('admin', '制度', G.AdminSys.NAME[sysAt(p, y)] + (gl && !isRebel(p, y) ? ' · ' + gl : ''));
            }
            if (G.MilitaryUI) {
                const k = isRebel(p, y) ? null : G.MilitaryUI.msysAt(H, p, y);
                put('army', '军制', k ? G.MilitaryUI.sysName(k) : '征召兵');
            }
            if (orgAt(p, y)) {
                const v = provAt(r, y);
                if (v >= 0) {
                    const X = H.provinces[v];
                    let sr = X.seats[0][1];
                    for (const t of X.seats)
                        if (t[0] <= y)
                            sr = t[1];
                    const sc = (() => { if (X.creationSeat && y >= X.creationSeat[0])
                        return X.creationSeat[1]; let b = -1, bp = 0; for (const i of (cityByRegion.get(sr) || [])) {
                        if (!alive(H.cities[i], y))
                            continue;
                        const pp = popAt(i, y);
                        if (pp > bp) {
                            bp = pp;
                            b = i;
                        }
                    } return b; })();
                    put('province', '省份', provName(v, y) + (sc >= 0 ? ' · 治所' + cityName(sc, y) : ''));
                }
                else
                    put('province', '省份', y - ownSince(r, y) < OCC_YEARS ? '军管（新占领，尚未建制）' : '未设省的边地（行政所不及）');
            }
            {
                const rc = rulingCultureText(p, y);
                if (!civ || !String(rc).startsWith(civ.name))
                    put('culture', '统治文化', rc);
            }
        } // 统治者与当地同一文明时不重复
        else if (s >= 1)
            put('polity', '国家', '无国家的部族地带');
        put('stage', '发展阶段', names[s]);
        {
            const nx = H.Y[(s + 1) * (H.nR + 1) + r];
            if (s < 8 && nx < INF)
                put('stage', '下一阶段', `${names[s + 1]} · ${dateLabel(nx)}`);
        }
        if (H.ideas) {
            const got = ideasOf(r, y), nb = H.ideas.filter(I => I.born !== null && I.born <= y).length;
            if (got.length)
                put('ideas', '思潮', `已接纳 ${got.length} / ${nb}：${got.slice(-3).map(k => H.ideas[k].name).reverse().join('、')}${got.length > 3 ? '……' : ''}`);
            let nk = -1, nt = 1e9;
            H.ideas.forEach((I, k) => { const t = ideaAt(k, r); if (t > y && t < nt && I.born !== null) {
                nt = t;
                nk = k;
            } });
            if (nk >= 0 && nt < 1e8)
                put('ideas', '下一思潮', `${H.ideas[nk].name} · ${dateLabel(nt)}传到`);
        }
        if (civ) {
            put('culture', '文明', civ.name + ' · ' + civ.typeLabel + (cu <= -2 ? ' · 古文明' : ''));
            put('culture', '所属种族', cultureOwner(civ));
            put('culture', '地区文化库', civ.lib);
        }
        if (f !== null && f >= 0) {
            const RG = H.religions[f];
            put('religion', '信仰', RG.name + (RTYPE[RG.type] ? ' · ' + RTYPE[RG.type] : ''));
            if (RG.parent >= 0)
                put('religion', '教派', '自' + H.religions[RG.parent].name + '分出');
            if (RG.holy)
                put('religion', '圣地', RG.holy);
        }
        else
            put('religion', '信仰', f === null ? '—' : civ ? civ.name.replace(/文明$/, '') + '原始宗教' : '原始宗教');
        {
            const pp = regPopAt(r, y), ar = H.area[r];
            if (pp >= 1 && ar > 0) {
                const d = pp / ar, b = Math.min(4, Math.floor(popPos(d))), now = regPopAt(r, H.E);
                put('density', '人口', `约 ${fmtPop(pp)} · ${POP_BIN[b]}`);
                put('density', '密度', `${fmtDen(d)} 人/km²${y < H.E && now > 0 ? ' · 现在的 ' + pct(pp, now) : ''}`);
                {
                    const p50 = regPopAt(r, y - 50);
                    if (y >= 50 && p50 > 0 && Math.abs(pp / p50 - 1) >= 0.05)
                        put('density', '五十年来', `${pp > p50 ? '增' : '减'} ${pct(Math.abs(pp - p50), p50)}（由约 ${fmtPop(p50)}）`);
                }
                {
                    const L = shocksIn(r, y - 50, y);
                    if (L.length)
                        put('density', '近五十年变故', shockText(L.slice(0, 3)));
                }
            }
            else {
                const loss=H.human?.peoples?.disasters.find(z=>z.r===r&&y>=z.year&&y<(z.reopened??Infinity));
                put('density','人口',loss?'魔灾封闭区 · 无人居住':'无人居住');
                if(loss) put('density','魔灾撤离',dateLabel(loss.year)+' · 撤离 '+loss.moved.toLocaleString('zh-CN')+' 人，遇难 '+loss.dead.toLocaleString('zh-CN')+' 人');
            }
        }
        if (cityByRegion && cityByRegion.has(r)) {
            let b = -1, bp = 0;
            for (const i of cityByRegion.get(r)) {
                if (!alive(H.cities[i], y))
                    continue;
                const pp = popAt(i, y);
                if (pp > bp) {
                    bp = pp;
                    b = i;
                }
            }
            if (b >= 0)
                put('city', '主要城市', cityName(b, y));
        }
        for (const [a, b] of humanRows(r, y))
            put(HUMAN_KEY[a] || 'pop', a, b);
        let djTitle = '';
        if (H.dejure) {
            const DJ = H.dejure, t = G.HistoryDejure.topAt(DJ, r, y);
            if (t >= 0) {
                const X = DJ.titles[t], hd = G.HistoryDejure.holderAt(X, y), since = G.HistoryDejure.sinceAt(DJ, r, y);
                djTitle = djNameAt(X, y);
                put('dejure', '法理', djTitle + (X.rank === 'e' ? ' · 帝国' : ' · 王国') + (since !== null && since > DJ.start ? ' · ' + dateLabel(since) + '起' : ''));
                put('dejure', '法理持有', hd >= 0 ? polName(hd, y, Math.max(1, countAt(hd, y))) : '空缺');
                if (X.rank === 'e' && G.HistoryDejure.formAt) {
                    const fm = G.HistoryDejure.formAt(X, y);
                    if (fm)
                        put('dejure', '帝位', G.HistoryDejure.FORM_NAME[fm]);
                }
                if (G.HistoryDejure.chainAt) {
                    const ch = G.HistoryDejure.chainAt(DJ, t, y).slice(1);
                    if (ch.length)
                        put('dejure', '法统', '法理上仍属' + ch.map(e => djNameAt(DJ.titles[e], y)).join(' · '));
                }
                if (hd >= 0 && p >= 0 && realmAt(countryOf(p, y), y) !== realmAt(hd, y))
                    put('dejure', '实控', stateName + '（法理不属其国）');
            }
            else if (p >= 0)
                put('dejure', '法理', '尚无法理归属');
        }
        {
            const k = H.country[r];
            put('today', '如今', k >= 0 && app.data.countries[k] ? app.data.countries[k].name + (H.prov[r] >= 0 && app.data.provinces[H.prov[r]] ? ' · ' + app.data.provinces[H.prov[r]].name : '') : '边疆部族地带');
        }
        // 标题随图层：国家类图层先说是哪国，法理图说是哪个头衔，其余说是哪个文明
        const title = layer === 'dejure' && djTitle ? djTitle : FOCUS_LAYERS.has(layer) && stateName ? stateName : civTitle;
        return { title, sub: `${dateLabel(y)} · ${eraName(y)}`, F, layer };
    }
    // 前缀开关改变后：重画国名、图例、单国卡片、近事
    function prefixChanged() {
        const b = $('tlPrefix');
        if (b) {
            b.classList.toggle('on', !!app.noPrefix);
            b.textContent = app.noPrefix ? '前缀已关' : '去前缀';
        }
        if (!H || !on)
            return;
        preFor = null;
        dirty = true;
        feedSig = '';
        feedAllSig = '';
        RIV.cache = null;
        renderLegend();
        renderFeed();
        G.PowerRank?.on && G.PowerRank.refresh();
        if (focusP >= 0)
            renderFocus();
        if (djCard)
            renderDjCard();
        if (relCard)
            renderRelCard();
        if (cardCity >= 0)
            renderCityCard();
        if (!$('tlRiver').hidden)
            drawRiver();
        app.map.draw();
    }
    // 人物一生在时间轴上的一段（出生 → 去世 / 推演终点），圆点为人生事件
    function personBand(span) {
        const el = $('tlPLife');
        if (!el)
            return;
        if (!span || !H) {
            el.hidden = true;
            el.innerHTML = '';
            return;
        }
        const a = tOf(span.from), b = tOf(Math.max(span.from, span.to)), w = Math.max(0.004, b - a);
        el.style.left = (a * 100) + '%';
        el.style.width = (w * 100) + '%';
        el.hidden = false;
        el.innerHTML = `<b>${esc(span.name)}</b>` + (span.marks || []).map(t => `<i style="left:${Math.max(0, Math.min(100, (tOf(t) - a) / w * 100))}%"></i>`).join('');
    }
    G.Timeline = { bindGradient, bindGradientFallback, syncAtlas, redraw: () => { if (on && H) {
            drawBand();
            drawRows();
        } }, openReligion: f => openRel(f), closeReligion: () => { closeRel(); renderLegend(); app.map.draw(); }, get playing() { return playing; }, cancelLoading, personBand, prefixChanged, fortAt, clearDetails, pause: () => setPlaying(false), setFocus: p => setFocus(p), clearFocus: () => clearFocus(), flyTo: r => app.map.flyTo(H.cx[r], H.cy[r], 3), dots: () => dots, click, tip, init, open, close, toggle, reset, progress, get on() { return on; }, get layer() { return layer; }, get data() { return H; }, get pulses() { return pulses.length; }, setYear: y => setYear(y), get year() { return year; }, get month() { return monthIndex(year) % 12 + 1; }, setLayer: l => { const b = document.querySelector(`#tlLayer [data-l=${l}]`); if (b)
            b.click(); }, toggleDrawer };
})(window);
