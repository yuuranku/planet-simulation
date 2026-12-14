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
