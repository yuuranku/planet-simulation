declare const G: any;
    'use strict';
    const tlDollar = (id: string): any => document.getElementById(id);
    const INF = 1e8;
    // 发展阶段配色：部落与酋邦为浅褐（不抢眼），城邦以后每个阶段一个分明的色相
    const STAGE_COL = [null, [222, 214, 186], [204, 190, 148], [240, 168, 52], [221, 78, 58], [158, 44, 122], [88, 76, 172], [36, 126, 192], [24, 150, 118]];
    const STAGE_GENERIC = ['游群采集', '农业村落', '酋邦', '城邦', '王国', '古典帝国', '封建', '集权', '早期工业'];
    const FARMER = [214, 206, 182];
    let ideaSel: number = -1; // 思潮图层：选中一条思潮时，只看它的传播（接纳 / 未接纳）
    const ideaAt = (k: number, r: number) => H.ideaA ? H.ideaA[k * (H.nR + 1) + r] : 1e9;
    const ideasOf = (r: any, y: any) => { const out: any = []; if (!H.ideas)
        return out; H.ideas.forEach((I: any, k: any) => { if (I.born !== null && ideaAt(k, r) <= y)
        out.push(k); }); return out; };
    const KIND_COL: Record<string, string> = {
        institution: '#426799', restoreOrder: '#3e8067', revival: '#278063', reunionWon: '#287f7c', tradeImport: '#247b83',
        stockPressure: '#b16336', disasterRecovery: '#5a7d3a', eraCrisis: '#7a3b2e', hegemony: '#b8860b', imperium: '#b8860b', imperialFall: '#7a3b2e', subjugate: '#8a6d1f', apoikia: '#1f6f8b', looseForm: '#8a6a4a', looseRise: '#b07a3a', looseJoin: '#8a6a4a', islandSettle: '#1f6f8b', islandAnnex: '#1f6f8b', alliance: '#2f6f8f', allianceJoin: '#2f6f8f', allianceLeave: '#6b7d86', allianceEnd: '#6b7d86', fortStatus: '#8a5a00', holyWarStart: '#9e4c36', holyWarWon: '#9e4c36', holyWarFail: '#795b5b', heresy: '#7b3f8c', heresyMajor: '#7b3f8c', heresyEnd: '#8a7a8e', heresyRevive: '#8a7a8e', faithEnd: '#7a3b2e', seeMove: '#5a4a9a', seeReturn: '#5a4a9a', seeVacant: '#8a7a8e', headTransfer: '#5a4a9a', investiture: '#6b3fa0', idea: '#c08a00', adopt: '#b9a26a', settle: '#8a5a00', theocracy: '#6b3fa0', vassal: '#8a6d2f', vassalFree: '#5d7d3a', vassalAnnex: '#7b3b2a', colonyCity: '#1f6f8b', nwLane: '#1f6f8b', cradle: '#2f7d4f', city: '#e0a030', kingdom: '#d54e3a', empire: '#9e2c7a', fall: '#555', civ: '#3b6ea8', stage: '#9aa3ab', religion: '#7a4fa0', found: '#b07a3a', ruin: '#7a6a58', plague: '#3d3d3d', milestone: '#c08a00', leader: '#c08a00', unify: '#d54e3a', annex: '#7b3b2a', sack: '#b03030', nomad: '#8a5a00', split: '#6a4c93', dynasty: '#4a6fa5', house: '#4a6fa5', restore: '#2e8b57', capital: '#888', secede: '#3b6ea8', rise: '#3b6ea8', revolt: '#c0392b', suppress: '#7f8c8d', rebelState: '#d35400', overthrow: '#8e1b1b', coup: '#5d6d7e', revolution: '#b03a2e', disaster: '#9a7d0a', depop: '#6b4a3a', prosper: '#5a7d3a', provRedraw: '#8a6d2f', provSplit: '#8a6d2f', transfer: '#8a6d2f', migrate: '#8a5a00', convert: '#7a4fa0', organize: '#4a6fa5', fromState: '#4a6fa5', provSecede: '#d35400', crown: '#9e2c7a', uncrown: '#6d4c63', regal: '#d54e3a', wane: '#7d6b5a', decay: '#8c6d46', defeat: '#a04030', perish: '#444', wonderStart: '#c8942e', wonderDone: '#b8831d', wonderHurt: '#a64d36', wonderRuin: '#7a6852', wonderRebuild: '#c8942e', wonderConvert: '#8459a8', wonderLegend: '#9c7e4e', wonderRediscover: '#3f7c74', wonderList: '#c48f22', workStart: '#3d7488', workDone: '#2d687d', workExtend: '#3d7488', workDecay: '#8a7355', workBreach: '#b03a2e', workAbandon: '#7a6c5d', workRebuild: '#2e7d5b' };
    const TL_ROAD_STYLE: Record<string, [string, number]> = { trunk: ['rgba(133,90,52,.62)', 1.35], regional: ['rgba(130,91,56,.44)', 1], local: ['rgba(129,98,68,.34)', .75] };
    const SERIF = '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "Noto Serif CJK SC", "SimSun", serif';
    const SANS_UI = '"Microsoft YaHei UI", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
    const PRE = 0.12; // 史前在时间轴上所占的宽度
    const SPEEDS = [1, 3, 10];
    const dateLabel = (time: number) => G.HistoryDate.label(time);
    const shortDate = (time: number) => G.HistoryDate.shortLabel(time);
    const durationLabel = (span: any) => { const m = Math.max(0, Math.round(span * 12)); return `${Math.floor(m / 12)} 年${m % 12 ? ` ${m % 12} 个月` : ''}`; };
    let stateMonths: any = new Uint32Array(0);
    // Index changes once; months with only marching armies reuse the static map.
    function indexStateMonths() {
        const marks = new Uint32Array(Math.ceil(H.E * 12) + 13);
        const mark = (time: any) => { const m = G.HistoryDate.index(time); if (m >= 0 && m < marks.length)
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
            for (const key of ['names', 'caps', 'gov', 'rulingCulture'])
                for (const x of p[key] || [])
                    mark(x[0]);
            for (let i = 0; p.vas && i < p.vas.length; i += 2)
                mark(p.vas[i]);
        }
        for (let i: any = 1; i < marks.length; i++)
            marks[i] += marks[i - 1];
        stateMonths = marks;
    }
    const stateRevision = (time: any) => stateMonths[Math.max(0, Math.min(stateMonths.length - 1, G.HistoryDate.index(time)))] || 0;
    let tlApp: any = null, H: any = null, hFor: any = null, loading: any = null, tlOn: any = false, saved: any = null;
    let year = 0, layer: any = 'state', playing = false, speed: any = 1, lastT = 0, monthClock = 0, tlRaf: any = 0, dirty: any = true, Y0: any = 1000, lastEv: any = null;
    let fortDots: any = [], wonderDots: any = [], tlWorkCache: any = null, feedCatFilter = '';
    let diplomacy: any;
    function fortAt(sx: any, sy: any) { let best: any = null, bd: any = 11; for (const d of fortDots) {
        const distance = Math.hypot(sx - d.x, sy - d.y);
        if (distance < bd) {
            bd = distance;
            best = d.fort;
        }
    } if (best)
        return best; const hit = fortDots.find((d: any) => d.labelBox && sx >= d.labelBox[0] && sy >= d.labelBox[1] && sx <= d.labelBox[2] && sy <= d.labelBox[3]); return hit ? hit.fort : null; }
    let ov: any = null, col: any = null, key: any = null, tlLabels: any = [], shownYear: any = -1, shownLayer: any = '';
    let civPal: any = [], ancPal: any = [], relPal: any = [];
    // 放大时只描视口附近的界线段（每段整段保留，一次描边，虚线与半透明效果不变）
    let segBox: any = null;
    function culledEdges(P: any, map: any, k: any) {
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
    let rkey: any = null, vasN: any = {}, vasEdgePath: any = null, confedEdgePath: (Path2D & { segs?: number[] }) | null = null, provEdgePath: any = null, stripe: any = null, pkey: any = null, segPath: any = [], edgePath: any = null, ovCtx: any = null, img: any = null, buf: any = null, pxOff: any = null, pxList: any = null, pxBox: any = null, prevCol: any = null; // 全分辨率区块编号图着色 + 矢量界线
    let djCard: any = null, djPath: any = null, djMemo: any = null, fvas: any = null, fvEdgePath: any = null; // 法理头衔卡：{ t }；单国视角下与本国同显的附庸区块
    let relCard: any = null; // 宗教卡：{ f }
    let provCard: any = null, provPath: any = null, provCount: any = 0; // 省份卡：{ r: 点到的区块, v: 正在看的省 }
    let regionLabelPoints: any = new Map();
    let focusP: any = -1, focusLin: any = null, focusLinOn: any = true, ghostPath: any = null, capEvents: any = [], polN: any = null, ownedN: any = null, focusPeak: any = null, polCap: any = null, showCities: any = true, tlRoadPaths: any = [], roadCache: any = { n: -1 }, cityOrder: any = null, cityOrderYear: any = -1, dots: any = [], cityByRegion: any = null, cardCity: any = -1;
    // ---------- 非均匀时间轴 ----------
    const endTime = () => H.E + 11 / 12;
    const tOf = (y: number) => !H?0:deep()?(y-1)/Math.max(1,endTime()-1): y <= Y0 ? (y / Math.max(1/12, Y0)) * PRE : PRE + (y - Y0) / Math.max(1/12, endTime() - Y0) * (1 - PRE);
    const yOf = (t: number) => !H?0:deep()?1+t*(endTime()-1): t <= PRE ? t / PRE * Y0 : Y0 + (t - PRE) / (1 - PRE) * Math.max(1/12, endTime() - Y0);
    let cancelDragTl: (() => void) | null = null;
    let feedTimerTl = 0;
    // 深层只在其独立记账区间内回放，沿用地表时间轴的拖动、播放与键盘入口。
    const deep = () => tlOn && G.DeepMap?.layer;
    const seekYear = (t: number) => deep()?Math.round(yOf(t)*12)/12:Math.floor(yOf(t));
    // 面板、时间轴和纪事只读当前历史。地表地理索引留给地表绘制，切层不重新推演。
    let surfaceLayer:string|null=null;
    function selectAtlas(){
        const d=deep();
        if(d){
            surfaceLayer??=layer;
            H=d.history;
            const match=Object.entries(G.DeepMap.historyTopics).find(([,topic])=>topic===G.DeepMap.topic);
            layer=match?.[0]??'state';
        }else if(surfaceLayer!==null){
            H=tlApp.history;
            layer=surfaceLayer;
            surfaceLayer=null;
        }
        for(const b of tlDollar('tlLayer').querySelectorAll('button')){
            b.hidden=!!d&&!Object.hasOwn(G.DeepMap.historyTopics,b.dataset.l);
            b.classList.toggle('on',b.dataset.l===layer);
        }
        tlDollar('tlMagic').hidden=!!d||!magicEvents.length;
        const rowsBtn = tlDollar('tlRows');
        if (rowsBtn) rowsBtn.hidden = !!d;
        if(!H)return;
        cityByRegion = new Map();
        (H.cities || []).forEach((c: { r?: number }, i: number) => {
            if (!c?.r) return;
            if (!cityByRegion.has(c.r)) cityByRegion.set(c.r, []);
            cityByRegion.get(c.r).push(i);
        });
        diplomacy=G.HistoryAlliances.create(H.alliances,(p:number,y:number)=>capAt(p,y)?.[2] ?? 0,d?G.DeepMap.distance:kmR);
        selectTimelineEvents();
    }
    let openToken = 0;
    function syncAtlas() {
        if(!tlOn)return;
        ++openToken;
        setPlaying(false);
        G.Person?.reset();
        G.MilitaryMap?.reset();
        G.PowerRank?.hide();
        if(feedAllOpen)toggleFeedAll(false);
        toggleDrawer(false);
        toggleRiver(false);
        cardCity=focusP=-1;
        focusLin=ghostPath=provCard=provPath=djCard=djPath=relCard=null;
        for(const id of ['tlCity','tlFocus','tlProv','tlDj','tlRel','tlLife','tip'])tlDollar(id).hidden=true;
        pulses=[];
        const d=deep();
        selectAtlas();
        tlDollar('tlLoading').hidden=true;
        G.DeepMap.historyMode(!!d);
        if(!d&&(!H||hFor!==tlApp.data)){
            if(tlApp.data.info?.hasHistory===false)closeTl(true);
            else void openTl(year);
            return;
        }
        if(d)G.DeepMap.setTopic(G.DeepMap.historyTopics[layer]);
        tlDollar('tlLegend').hidden=false;
        drawBand();
        setYear(d&&year<G.DeepMap.startYear?d.year:year,true);
        renderLegendTl();
    }
    const eraIdx = (y: number): number => H.eraAt[Math.min(H.eraAt.length - 1, Math.max(0, Math.floor(y / H.eraStep)))];
    const eraName = (y: number): string => H.eraNames[eraIdx(y)] || '';
    const UZ = (el: any) => ((window as any).uiZoom ? (window as any).uiZoom(el) : 1), rc0 = () => tlDollar('tlRowsCv');
    function init(a: any) {
        tlApp = a;
        const bar = document.createElement('section');
        bar.className = 'card tl-bar';
        bar.id = 'timeline';
        bar.hidden = true;
        bar.innerHTML = `
      <div class="tl-main">
        <button class="tl-play" id="tlPlay" title="播放 / 暂停（空格）"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></button>
        <div class="tl-year"><button type="button" class="tl-weather" id="tlWeather" aria-expanded="true" aria-controls="tlClimate" hidden>天时</button><b id="tlYear">第 0 年 · 1 月</b>
          <button type="button" id="tlEraBtn" aria-expanded="false" aria-controls="tlFeedAll"><strong id="tlEra"></strong><em id="tlEraTopic"></em><small id="tlEraCount"></small></button>
        </div>
        <div class="tl-track" id="tlTrack"><canvas id="tlClimate" role="img" aria-label="十年冷暖与魔潮" hidden></canvas><output id="tlForecast" hidden></output><div class="tl-band-stack"><canvas id="tlBand"></canvas><i class="tl-life" id="tlLife" hidden></i><div class="tl-plife" id="tlPLife" hidden></div><canvas class="tl-ticks" id="tlTicks"></canvas><i class="tl-thumb" id="tlThumb"></i></div></div>
      </div>
      <div class="tl-tools">
        <div class="tl-seg" id="tlLayer"><button data-l="state" class="on" title="国家疆域的历史">国家</button><button data-l="alliance" title="查看当月的同盟、成员与共同对手">同盟</button><button data-l="prov" title="省份疆域的历史">省份</button><button data-l="dejure" title="法理疆域的历史">法理</button><button data-l="sys" title="行政制度的历史">制度</button><button data-l="army" title="军制的历史（仅历史视角）">军制</button><button data-l="stage" title="思潮传播（仅历史视角）">思潮</button><button data-l="pop" title="人口分布的历史">人口</button><button data-l="culture" title="文明影响范围的历史">文明</button><button data-l="religion" title="宗教影响范围的历史">宗教</button><button data-l="disaster" title="按月份查看灾害、受灾地域和气候变化">灾害与气候</button><button data-l="trade" title="沿时间轴查看各国的贸易收支与伙伴">跨国贸易</button></div>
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
      <div class="tl-loading" id="tlLoading" hidden><span id="tlLoadText">正在推演历史…</span><div class="bar"><i id="tlLoadBar"></i></div><div class="tl-load-acts" id="tlLoadActs" hidden><button type="button" class="tl-chip" id="tlLoadRetry">重试</button><button type="button" class="tl-chip" id="tlLoadClose">关闭</button></div></div>`;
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
        pc.addEventListener('click', (e: any) => {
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
                tlApp.map.draw();
            }
            else if (a === 'made' && X)
                setYear(X.created);
            else if (a === 'gone' && X)
                setYear(X.abolished - 1);
            else if (a === 'fly') {
                const S = X ? provRegionsAt(provCard.v, Math.max(X.created, Math.min(year, (X.abolished ?? H.E + 1) - 1))) : [];
                const k = S[0] || provCard.r;
                tlApp.map.flyTo(H.cx[k], H.cy[k], Math.max(3, tlApp.map.zoomRel()));
            }
        });
        const dc = document.createElement('section');
        dc.className = 'card tl-city tl-prov tl-dj';
        dc.id = 'tlDj';
        dc.hidden = true;
        document.body.appendChild(dc);
        dc.addEventListener('click', (e: any) => {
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
                const lb: any = document.querySelector('#tlLayer [data-l=state]');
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
                renderLegendTl();
                tlApp.map.draw();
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
                    tlApp.map.flyTo(H.cx[k], H.cy[k], Math.max(1.6, Math.min(tlApp.map.zoomRel(), 2.5)));
            }
        });
        dc.addEventListener('toggle', (e: any) => onFoldToggle(e), true);
        const rlc = document.createElement('section');
        rlc.className = 'card tl-city tl-prov tl-dj tl-rel';
        rlc.id = 'tlRel';
        rlc.hidden = true;
        document.body.appendChild(rlc);
        rlc.addEventListener('toggle', (e: any) => onFoldToggle(e), true);
        rlc.addEventListener('click', (e: any) => {
            const b = e.target.closest('[data-plife],[data-act],[data-focus],[data-rel],[data-year]');
            if (!b || !relCard || !H)
                return;
            const F = H.religions?.[relCard.f];
            if (!F && b.dataset.act !== 'x')
                return;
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
                const lb: any = document.querySelector('#tlLayer [data-l=state]');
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
                renderLegendTl();
                tlApp.map.draw();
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
                tlApp.map.flyTo(H.cx[F.origin], H.cy[F.origin], Math.max(2, Math.min(tlApp.map.zoomRel(), 3)));
        });
        const fc = document.createElement('section');
        fc.className = 'card tl-focus';
        fc.id = 'tlFocus';
        fc.hidden = true;
        document.body.appendChild(fc);
        fc.addEventListener('click', (e: any) => {
            const sm = e.target.closest('.tf-dyn > summary');
            if (sm) {
                sm.parentElement.dataset.touched = '1';
                return;
            }
            const b = e.target.closest('[data-life],[data-act],[data-focus],[data-dj],[data-year]');
            if (!b || !H)
                return;
            const q = focusP >= 0 ? H.polities[focusP] : null;
            if (!q && b.dataset.dj === undefined && b.dataset.focus === undefined && b.dataset.year === undefined && b.dataset.act !== 'x')
                return;
            if (b.dataset.dj !== undefined) {
                const t = +b.dataset.dj, lb: any = document.querySelector('#tlLayer [data-l=dejure]');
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
                    tlApp.map.flyTo(H.cx[c[2]], H.cy[c[2]], 2.5);
            }
        });
        for (const x of [cc, pc, fc])
            x.addEventListener('toggle', onFoldToggle, true);
        fc.addEventListener('scroll', (e: any) => { if (e.target.classList && e.target.classList.contains('tf-fade'))
            fadeEnd(e.target); }, true);
        fc.addEventListener('change', (e: any) => { if (e.target.id === 'tlLinOn') {
            focusLinOn = e.target.checked;
            focusLin = lineageOf(focusP);
            dirty = true;
            tlApp.map.draw();
        } });
        leg.addEventListener('click', (e: any) => {
            const trade = e.target.closest('[data-tl-trade]');
            if (trade) return changeTradeTl(trade.dataset.tlTrade, true);
            const period = e.target.closest('[data-trade-jump]');
            if (period && !period.disabled) {
                setPlaying(false);
                setYear(Number(period.dataset.tradeJump));
                return;
            }
            const span = e.target.closest('[data-span-years]');
            if (span) {
                disasterSpan = Number(span.dataset.spanYears);
                updateImpacts(year);
                feedAllSig = '';
                renderFeed();
                dirty = true;
                renderLegendTl();
                tlApp.map.draw();
                return;
            }
            const event = e.target.closest('[data-disaster]');
            if (event) return focusEvent(disasters[Number(event.dataset.disaster)]);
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
            legMin = !tlDollar('tlLegend').classList.contains('min');
            try {
                localStorage.setItem('terrain-tlleg-min', legMin ? '1' : '0');
            }
            catch (er: any) { /* */ }
            renderLegendTl();
            return;
        } if (e.target.closest('[data-legmore]')) {
            legMore = !legMore;
            renderLegendTl();
            return;
        } const id = e.target.closest('[data-idea]'); if (id) {
            const k = +id.dataset.idea;
            ideaSel = ideaSel === k ? -1 : k;
            dirty = true;
            renderLegendTl();
            tlApp.map.draw();
            return;
        } const dj = e.target.closest('[data-dj]'); if (dj) {
            openDj(+dj.dataset.dj);
            renderLegendTl();
            return;
        } const rp = e.target.closest('[data-relpick]'); if (rp) {
            const f = +rp.dataset.relpick;
            if (relCard && relCard.f === f) {
                closeRel();
                renderLegendTl();
                tlApp.map.draw();
            }
            else
                openRel(f);
            return;
        } const b = e.target.closest('[data-focus]'); if (b)
            setFocus(+b.dataset.focus); });
        document.addEventListener('keydown', (ev: any) => {
            if (!tlOn || ev.defaultPrevented || ev.isComposing || ev.key !== 'Escape') return;
            const t = ev.target as HTMLElement | null;
            if (t && (t.isContentEditable || t.closest?.('input,textarea,select,[contenteditable="true"],[contenteditable=""]'))) return;
            if (focusP >= 0) {
                clearFocus();
                ev.preventDefault();
                ev.stopImmediatePropagation();
            }
            else if (djCard) {
                closeDj();
                tlApp.map.draw();
                ev.preventDefault();
                ev.stopImmediatePropagation();
            }
            else if (relCard) {
                closeRel();
                renderLegendTl();
                tlApp.map.draw();
                ev.preventDefault();
                ev.stopImmediatePropagation();
            }
        });
        cc.addEventListener('click', (e: any) => {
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
            if (b.dataset.act === 'province') {openProv(c.r);return;}
            if (b.dataset.act === 'fort') {
                const fort = (H.forts || []).find((f: any) => f.id === b.dataset.fort);
                if (fort)
                    G.City.openFort(fort, year);
            }
            else if (b.dataset.act === 'x') {
                cc.hidden = true;
                cardCity = -1;
                tlApp.map.draw();
            }
            else if (b.dataset.act === 'found')
                setYear(c.founded);
            else if (b.dataset.act === 'peak')
                setYear(c.peakYear);
            else if (b.dataset.act === 'ruin')
                setYear(c.ruined);
            else if (b.dataset.act === 'fly')
                tlApp.map.flyTo(c.x, c.y, 8);
        });
        leg.addEventListener('change', (e: any) => {
            if (e.target.hasAttribute('data-trade-good')) return changeTradeTl('good:' + e.target.value);
            if (e.target.id === 'tlMilitaryToggle') {
            G.MilitaryMap?.setEnabled(e.target.checked);
            return;
        } if (e.target.id === 'tlCityToggle') {
            showCities = e.target.checked;
            renderLegendTl();
            tlApp.map.draw();
        } });
        tlDollar('tlPlay').onclick = () => setPlaying(!playing);
        tlDollar('tlClose').onclick = closeTl;
        tlDollar('tlLoadClose').onclick = () => closeTl();
        tlDollar('tlLoadRetry').onclick = () => { void openTl(); };
        tlDollar('tlRows').onclick = () => toggleDrawer();
        for (const [button, mode] of [['tlMagic', 'magic'], ['tlEraBtn', 'year']] as const) {
            tlDollar(button).onclick = () => {
                if (!tlOn || !H || !tlDollar('tlLoading').hidden) return;
                if (feedMode === mode) return toggleFeedAll(false);
                clearDetails();
                toggleFeedAll(true, mode);
            };
        }
        tlDollar('tlWonders').onclick = () => { if (G.PoiUI) G.PoiUI.openWonderLists(tlApp); };
        tlDollar('tlPeople').onclick = () => G.Person.list();
        tlDollar('tlWar').onclick = () => { if (G.MilitaryMap?.open)
            G.MilitaryMap.hide();
        else G.MilitaryMap?.openLog('month'); };
        tlDollar('tlRiverBtn').onclick = () => toggleRiver();
        tlDollar('tlPowerBtn').onclick = () => G.PowerRank && G.PowerRank.toggle();
        if (G.PowerRank)
            G.PowerRank.init({ get H() { return H; }, get year() { return year; }, get focus() { return focusP; }, regPopAt, ownerAt, countryOf, isRebel, capAt, stageAt, alive, popAt, liegeAt, realmAt, subjectOffice: subjectOfficeTl, polName, dateLabel, snapshotAt: humanSnapshotAt, setFocus: (p: any) => setFocus(p), closeOthers: () => { if (feedAllOpen)
                    toggleFeedAll(false); toggleRiver(false); } });
        const rv = document.createElement('section');
        rv.className = 'card tl-river';
        rv.id = 'tlRiver';
        rv.hidden = true;
        rv.innerHTML = `<header><b>世系河流图</b><small>河宽为当时所占世界陆地的份额；同一国统的改朝换代连成一条河，分裂者紧挨母国分出，被吞并者以弧线汇入吞并者，虚线为复国。点一条河进入单国视角</small><button class="tl-icon" id="tlRiverX" title="关闭"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header><div class="tl-river-body"><canvas id="tlRiverCv"></canvas><div class="tl-river-tip" id="tlRiverTip" hidden></div></div>`;
        document.body.appendChild(rv);
        tlDollar('tlRiverX').onclick = () => toggleRiver(false);
        const rcv = tlDollar('tlRiverCv');
        rcv.addEventListener('mousemove', (ev: any) => riverHover(ev));
        rcv.addEventListener('mouseleave', () => { tlDollar('tlRiverTip').hidden = true; });
        rcv.addEventListener('click', (ev: any) => riverClick(ev));
        new ResizeObserver(() => { if (!rv.hidden) {
            RIV.cache = null;
            drawRiver();
        } }).observe(rv);
        tlDollar('tlDrawerX').onclick = () => toggleDrawer(false);
        tlDollar('tlLayer').onclick = (e: any) => {
            const b = e.target.closest('[data-l]');
            if (!b) return;
            if(deep()){
                const topic=G.DeepMap.historyTopics[b.dataset.l];
                if(!topic)return;
                layer=b.dataset.l;
                if(layer!=='prov')closeProv();
                for(const item of tlDollar('tlLayer').children)item.classList.toggle('on',item===b);
                G.DeepMap.setTopic(topic);
                renderLegendTl();
                renderFeed();
                return;
            }
            const changeMarks = (layer === 'disaster') !== (b.dataset.l === 'disaster');
            layer = b.dataset.l;
            if (layer !== 'prov') closeProv();
            if (layer !== 'dejure') closeDj();
            if (layer !== 'religion') closeRel();
            feedCatFilter = '';
            feedAllSig = '';
            if (H) {
                if (changeMarks) {
                    selectTimelineEvents();
                    drawBand();
                }
                renderFeed();
                if (focusP >= 0) renderFocusLive();
            }
            tlDollar('tlLayer').querySelectorAll('button').forEach((x: any) => x.classList.toggle('on', x === b));
            tlApp.onHistoryLayer?.(layer);
            dirty = true;
            renderLegendTl();
            tlApp.map.draw();
            tlApp.renderTipPanel?.();
            tlDollar('tip').hidden = true;
        };
        tlDollar('tlPrefix').onclick = () => tlApp.setNoPrefix && tlApp.setNoPrefix(!tlApp.noPrefix);
        tlDollar('tlSpeed').onclick = () => { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; tlDollar('tlSpeed').textContent = speed + '×'; };
        cap.onclick = (ev: any) => { if (ev.target.closest('[data-all]'))
            return toggleFeedAll(true); const b = ev.target.closest('[data-e]'); if (b) {
            const evItem = capEvents[+b.dataset.e];
            if (evItem) focusEvent(evItem);
        } };
        const fa = document.createElement('section');
        fa.className = 'card tl-feedall';
        fa.id = 'tlFeedAll';
        fa.hidden = true;
        document.body.appendChild(fa);
        fa.addEventListener('keydown', (ev: any) => {
            if (feedMode !== 'recent' && ev.target.matches('[data-e],[data-cat]') && (ev.key === 'Enter' || ev.key === ' ')) {
                ev.preventDefault();
                ev.stopPropagation();
                ev.target.click();
            }
        });
        fa.addEventListener('click', (ev: any) => { if (ev.target.closest('[data-x]'))
            return toggleFeedAll(false);
            const filter=ev.target.closest('[data-arcane-filter]'), page=ev.target.closest('[data-arcane-page]');
            if (feedMode === 'magic' && (filter || page)) {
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
            if (!H) return;
            if (feedMode !== 'recent') {
                const evItem = H.events?.[+b.dataset.e];
                toggleFeedAll(false);
                if (evItem) focusEvent(evItem);
                return;
            }
            const evItem = capEvents[+b.dataset.e];
            if (!evItem) return;
            fa.querySelectorAll('li.on').forEach((x: any) => x.classList.remove('on'));
            b.classList.add('on');
            faLock = true;
            try {
                focusEvent(evItem);
            }
            finally {
                faLock = false;
            }
        } });
        document.addEventListener('keydown', (ev: any) => {
            if (!tlOn || !feedAllOpen || ev.defaultPrevented || ev.isComposing || ev.key !== 'Escape') return;
            toggleFeedAll(false);
            ev.preventDefault();
            ev.stopImmediatePropagation();
        });
        // 拖动时间轴（按非均匀刻度换算年份）
        const track = tlDollar('tlTrack');
        const marks = tlDollar('tlTicks');
        const climate: HTMLCanvasElement = tlDollar('tlClimate'), forecast: HTMLOutputElement = tlDollar('tlForecast');
        const toggle: HTMLButtonElement = tlDollar('tlWeather');
        toggle.onclick = () => {
            toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'));
            forecast.hidden = true;
            drawBand();
        };
        climate.onpointermove = (ev) => {
            if (!H) return;
            const rect = climate.getBoundingClientRect();
            if (!(rect.width > 0)) return;
            const t = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
            forecast.textContent = weatherTextTl(Math.min(H.E, Math.floor(yOf(t))));
            forecast.hidden = false;
            forecast.style.left = Math.max(0, Math.min(track.clientWidth - forecast.offsetWidth,
                t * track.clientWidth - forecast.offsetWidth / 2)) + 'px';
        };
        climate.onpointerleave = () => { forecast.hidden = true; };
        track.addEventListener('lostpointercapture', () => { forecast.hidden = true; });
        let dragBox: any, pendingSeek: any=0, targetYear: any, dragPointerId: number | null = null;
        const seek = () => { pendingSeek=0; if (tlOn && H && Number.isFinite(targetYear)) setYear(targetYear); };
        const move = (ev: any) => {
            if (!dragBox || !(dragBox.width > 0) || !H) return;
            targetYear = seekYear(Math.max(0, Math.min(1,(ev.clientX-dragBox.left)/dragBox.width)));
            if (!pendingSeek) pendingSeek=requestAnimationFrame(seek);
        };
        const cancelDrag = () => {
            if (pendingSeek) { cancelAnimationFrame(pendingSeek); pendingSeek = 0; }
            dragBox = null;
            dragPointerId = null;
            track.onpointermove = null;
        };
        cancelDragTl = cancelDrag;
        const end = (ev: any) => {
            if (!dragBox || (dragPointerId !== null && ev.pointerId != null && ev.pointerId !== dragPointerId)) return;
            if (ev.type==='pointerup') move(ev);
            if (pendingSeek) { cancelAnimationFrame(pendingSeek); seek(); }
            dragBox=null;
            dragPointerId = null;
            track.onpointermove=null;
        };
        track.addEventListener('pointerdown', (ev: any) => {
            if (!H || dragBox) return;
            setPlaying(false);
            const e=ev.target===marks && tickAt(ev);
            if (e) { focusEvent(e); return; }
            dragBox=track.getBoundingClientRect();
            dragPointerId = ev.pointerId ?? null;
            try { track.setPointerCapture(ev.pointerId); } catch (_err) { /* ignore */ }
            move(ev);
            track.onpointermove=(mvEv: PointerEvent) => {
                if (dragPointerId !== null && mvEv.pointerId != null && mvEv.pointerId !== dragPointerId) return;
                move(mvEv);
            };
        });
        track.addEventListener('pointerup', end);
        track.addEventListener('lostpointercapture', end);
        track.addEventListener('pointercancel', end);
        marks.onpointermove = (ev: any) => {
            const e=tickAt(ev);
            marks.title=e ? dateLabel(e.time)+' · '+unpre(e.text) : '';
            marks.style.cursor=e?'pointer':'';
        };
        const rc = tlDollar('tlRowsCv');
        rc.addEventListener('mousemove', (ev: any) => { const row = rowAt(ev); rc.title = row ? rowTitle(row) : ''; rc.style.cursor = row ? 'pointer' : ''; });
        rc.addEventListener('click', (ev: any) => { const row = rowAt(ev); if (!row)
            return; const r = rc.getBoundingClientRect(), z = UZ(rc), x = (ev.clientX - r.left) / z; setYear(Math.floor(x > NAME_W ? yOf((x - NAME_W) / (r.width / z - NAME_W - 8)) : (row.start || 0))); if (row.x)
            tlApp.map.flyTo(row.x, row.y, 3); });
        document.addEventListener('keydown', (ev: any) => {
            if (!tlOn || !H || ev.defaultPrevented || ev.isComposing || ev.keyCode === 229) return;
            const t = ev.target as HTMLElement | null;
            if (t && (t.isContentEditable || t.closest?.('input,textarea,select,button,[contenteditable="true"],[contenteditable=""]'))) return;
            if (document.querySelector('dialog[open]') || document.body.classList.contains('city-open')) return;
            for (const id of ['wonderListsModal', 'personPanel', 'rollDialog', 'wizard', 'libDesk']) {
                const el = document.getElementById(id);
                if (el && !el.hidden) return;
            }
            if (ev.code === 'Space') {
                if (ev.repeat) { ev.preventDefault(); return; }
                ev.preventDefault();
                setPlaying(!playing);
            }
            if (ev.key === 'ArrowRight')
                setYear(deep() ? year + 1/12 : seekYear(Math.min(1, tOf(year) + 0.005)));
            if (ev.key === 'ArrowLeft')
                setYear(deep() ? year - 1/12 : seekYear(Math.max(0, tOf(year) - 0.005)));
        });
        const sync = () => { const root = document.documentElement.style; root.setProperty('--tlh', (bar.hidden ? 0 : bar.offsetHeight) + 'px'); root.setProperty('--tld', (dr.hidden ? 0 : dr.offsetHeight + 10) + 'px'); };
        const ro = new ResizeObserver(() => { sync(); if (tlOn && H) {
            drawBand();
            drawRows();
        } });
        ro.observe(bar);
        ro.observe(dr);
        tlApp.drawHistory = drawOverlay;
        tlApp.drawHistoryTop = drawTop;
        tlApp.drawHistoryDynamic = drawDynamic;
    }
    function toggleDrawer(force?: any) { const dr = tlDollar('tlDrawer'); dr.hidden = force === undefined ? !dr.hidden : !force; tlDollar('tlRows').classList.toggle('on', !dr.hidden); if (!dr.hidden)
        drawRows(); }
    // ---------- 打开 / 关闭 ----------
    async function openTl(syncYear?:number) {
        if (!tlApp.data || (!G.DeepMap?.layer && tlApp.data.info?.hasHistory === false))
            return;
        const fromTrade: TradePanel | undefined = !tlOn ? tlApp.tradePanel?.() : undefined;
        // 打开历史时间线前关闭 3D 球体、城图浮窗与 3D 地形，并提前触发主线程 WASM 绑定使 gradient 内核生效。
        tlApp.leaveGlobe?.();
        G.City?.close?.();
        tlApp.map.terrain3d?.stop?.();
        tlApp.map.detail?.menu(false);
        tlApp.map.detail?.exit();
        G.TerrainAnalysis?.ready?.();
        if (!tlOn && tlApp.onHistory)
            tlApp.onHistory(true);
        if (!tlOn && tlApp.historyLayerFor) {
            const l = tlApp.historyLayerFor();
            if (l && l !== layer && document.querySelector(`#tlLayer [data-l=${l}]`)) {
                layer = l;
                tlDollar('tlLayer').querySelectorAll('button').forEach((x: any) => x.classList.toggle('on', x.dataset.l === l));
                dirty = true;
            }
        } // 当前人文专题图进入它自己的历史视角
        tlOn = true;
        if (tlApp.historyShore) tlApp.map.setSurfaceMaskEnabled(true);
        tlDollar('timeline').hidden = false;
        document.body.classList.add('tl-on');
        const btn = document.querySelector('[data-tool=history]');
        if (btn)
            btn.classList.add('on');
        // 时间线期间：底图换成地形，隐藏现代国界、城市与道路（它们属于“现在”）
        if (!saved) {
            saved = { tab: tlApp.tab, geo: tlApp.topics.geo, aux: { grid: tlApp.aux.grid, polar: tlApp.aux.polar, landform: tlApp.aux.landform, borders: tlApp.aux.borders, cities: tlApp.aux.cities, roads: tlApp.aux.roads, nominal: tlApp.aux.nominal, gray: tlApp.aux.gray } };
            tlApp.tab = 'geo';
            tlApp.topics.geo = 'terrain';
            Object.assign(tlApp.aux, { grid: false, polar: false, landform: false, borders: false, cities: false, roads: false, nominal: false, gray: true }); // 地形改为灰度渲染
            tlApp.ui && tlApp.ui.refresh();
        }
        // 各层已随图载入年表，首次打开也不必等待地表历史。
        if (deep()) {
            if(!year)year=deep().year;
            tlDollar('tlLoading').hidden=true;
            syncAtlas();
            return;
        }
        const myToken = ++openToken;
        if (!H || hFor !== tlApp.data) {
            tlDollar('tlMagic').hidden = true;
            tlDollar('tlLoading').hidden = false;
            const loadActs = tlDollar('tlLoadActs');
            if (loadActs) loadActs.hidden = true;
            tlDollar('tlLoadText').textContent = '正在推演历史…';
            tlDollar('tlLoadBar').style.width = '5%';
            const d = tlApp.data, job = loading = loading || tlApp.call('history', {});
            let m: { data?: any } | null;
            try {
                m = await job;
            }
            catch (error: unknown) {
                if (loading === job)
                    loading = null;
                const isAbort = error instanceof Error && error.name === 'AbortError';
                if (!isAbort && myToken === openToken && tlOn && tlApp.data === d) {
                    tlDollar('tlLoadText').textContent = '历史加载失败，请重试或关闭';
                    if (loadActs) loadActs.hidden = false;
                }
                return;
            }
            if (loading === job)
                loading = null;
            if (tlApp.data === d && m && m.data) {
                H = m.data;
                resetTradeTl();
                tlApp.history = H;
                hFor = d;
                prepare();
            }
            if (myToken !== openToken || !tlOn || tlApp.data !== d || deep())
                return;
            if (!m || !m.data) {
                tlDollar('tlLoadText').textContent = '历史推演失败，请重新推演世界后再试';
                if (loadActs) loadActs.hidden = false;
                return;
            }
            year = typeof syncYear==='number'?Math.max(0, Math.min(syncYear,endTime())):layer === 'trade' ? H.E : 0;
        }
        else if (typeof syncYear === 'number') {
            year = Math.max(0, Math.min(syncYear, endTime()));
        }
        if (layer === 'trade' && fromTrade) {
            tradeFilterTl = { tradeGroup: fromTrade.group, tradeMode: fromTrade.mode, tradeGood: fromTrade.good };
            if (fromTrade.focus) tradeFilterTl.tradeCountry = fromTrade.focus.id;
            tradePanelTl = undefined;
        }
        tlDollar('tlLoading').hidden = true;
        if (tlDollar('tlLoadActs')) tlDollar('tlLoadActs').hidden = true;
        tlDollar('tlLegend').hidden = false;
        selectTimelineEvents();
        prefixChanged();
        renderLegendTl();
        drawBand();
        setYear(year, true);
    }
    function cancelLoading() {
        if (!loading)
            return;
        const job = loading;
        loading = null;
        tlApp.cancelHistory(job.requestId);
        if (tlOn) {
            tlDollar('tlLoadText').textContent = '历史加载已取消，请重试或关闭';
            if (tlDollar('tlLoadActs')) tlDollar('tlLoadActs').hidden = false;
        } else {
            tlDollar('tlLoading').hidden = true;
            if (tlDollar('tlLoadActs')) tlDollar('tlLoadActs').hidden = true;
        }
    }
    function closeTl(keepTab?: unknown) {
        ++openToken;
        cancelLoading();
        cancelDragTl?.();
        if (feedTimerTl) { clearTimeout(feedTimerTl); feedTimerTl = 0; }
        if (evRaf) { cancelAnimationFrame(evRaf); evRaf = 0; }
        if (pulseRaf) { cancelAnimationFrame(pulseRaf); pulseRaf = 0; }
        evHi = null;
        tlOn = false;
        if(surfaceLayer!==null)selectAtlas();
        G.DeepMap.historyMode(false);
        setPlaying(false);
        G.Person?.hide();
        G.MilitaryMap?.hide();
        G.PowerRank?.hide();
        if (feedAllOpen)
            toggleFeedAll(false);
        for (const id of ['timeline', 'tlTicker', 'tlLegend', 'tlDrawer', 'tlCity', 'tlProv', 'tlDj', 'tlRel', 'tlFocus', 'tlFeedAll'])
            tlDollar(id).hidden = true;
        relCard = null;
        provCard = null;
        provPath = null;
        djCard = null;
        djPath = null;
        djMemo = null;
        pulses = [];
        tlDollar('tlRiver').hidden = true;
        cardCity = -1;
        focusP = -1;
        ghostPath = null;
        document.body.classList.remove('tl-on');
        tlApp.map.setSurfaceMaskEnabled(false);
        tlApp.onHistory && tlApp.onHistory(false);
        const root = document.documentElement.style;
        root.setProperty('--tlh', '0px');
        root.setProperty('--tld', '0px');
        const b = document.querySelector('[data-tool=history]');
        if (b)
            b.classList.remove('on');
        if (saved) {
            tlApp.tab = keepTab === true ? saved.tab : 'human';
            tlApp.topics.geo = saved.geo;
            Object.assign(tlApp.aux, saved.aux);
            saved = null;
            tlApp.ui && tlApp.ui.refresh();
        } // 历史是人文图的视角：回到现在时落在同一张人文专题图上
        tlApp.map.draw();
    }
    const toggle = () => tlOn ? closeTl() : openTl();
    function reset() {
        cancelLoading();
        cancelDragTl?.();
        if (feedTimerTl) { clearTimeout(feedTimerTl); feedTimerTl = 0; }
        if (tlOn) closeTl(true);
        if (evRaf) { cancelAnimationFrame(evRaf); evRaf = 0; }
        if (pulseRaf) { cancelAnimationFrame(pulseRaf); pulseRaf = 0; }
        surfaceLayer = null;
        year = 0;
        lastEv = null;
        feedAllOpen = false;
        faLock = false;
        relCard = null;
        provCard = null;
        provPath = null;
        djCard = null;
        djPath = null;
        djMemo = null;
        focusP = -1;
        focusLin = null;
        ghostPath = null;
        cardCity = -1;
        pulses = [];
        evHi = null;
        plifeMemo = null;
        popScaleCache = null;
        feedMode = 'recent';
        magicFilter = '';
        magicPage = 0;
        feedSig = '';
        feedAllSig = '';
        saved = null;
        for (const id of ['tlRel', 'tlProv', 'tlDj', 'tlFocus', 'tlCity', 'tlLife']) {
            const el = tlDollar(id);
            if (el) el.hidden = true;
        }
        if (typeof RIV !== 'undefined') { RIV.data = null; RIV.cache = null; RIV.geo = null; RIV.forH = null; }
        G.PowerRank?.reset();
        G.MilitaryMap?.reset();
        G.Person && G.Person.reset();
        tlApp.history = null;
        confedCacheH = null;
        H = null;
        resetTradeTl();
        indexDisasters([]);
        ticks = [];
        capEvents = [];
        magicEvents = [];
        ideaSel = -1;
        diplomacy = null;
        hFor = null;
        loading = null;
        ov = null;
    }
    function progressTl(m: any) { if (!tlOn)
        return; tlDollar('tlLoadText').textContent = '正在推演历史 · ' + m.stage; tlDollar('tlLoadBar').style.width = Math.round(m.f * 100) + '%'; }
    // ---------- 配色：相邻者不同色 ----------
    function historyColors(adjacency: any, fixedColors?: any) {
        const order = Array.from(adjacency.keys()).sort((a: any, b: any) => adjacency[b].size - adjacency[a].size || a - b);
        return G.Render.assignCountryColors(adjacency, order, fixedColors);
    }
    function buildPalettes() {
        const nC = H.civs.length, nA = H.ancient.length, nRel = H.religions.length;
        const cAdj = Array.from({ length: nC + nA }, () => new Set()), rAdj = Array.from({ length: nRel }, () => new Set());
        const nodeC = (r: any) => H.civ[r] >= 0 ? H.civ[r] : -1, nodeA = (r: any) => H.ancientOf[r] >= 0 ? nC + H.ancientOf[r] : -1;
        const link = (S: any, a: any, b: any) => { if (a >= 0 && b >= 0 && a !== b) {
            S[a].add(b);
            S[b].add(a);
        } };
        const W = H.W, Hh = H.H, reg = H.regionOf, seen = new Set(), regStride = Math.max(65536, H.nR + 1);
        for (let y: any = 0; y < Hh; y++)
            for (let x: any = 0; x < W; x++) {
                const a = reg[y * W + x];
                if (!a)
                    continue;
                for (const b of [reg[y * W + (x + 1) % W], y + 1 < Hh ? reg[(y + 1) * W + x] : 0]) {
                    if (!b || b === a)
                        continue;
                    const k = a < b ? a * regStride + b : b * regStride + a;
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
        for (let r: any = 1; r <= H.nR; r++)
            link(cAdj, nodeA(r), nodeC(r)); // 古文明与继承它故地的文明前后相接，也要分得开
        const cp = historyColors(cAdj);
        civPal = cp.slice(0, nC);
        ancPal = cp.slice(nC);
        const fixed = H.religions.map((r: any) => r.color?.map((v: any) => Math.round(v * 0.8 + 255 * 0.2)));
        relPal = historyColors(rAdj, fixed);
    }
    const civColor = (c: any) => civPal[c] || [180, 170, 150];
    const ancColor = (a: any) => ancPal[a] || [160, 130, 100];
    const relColor = (f: any) => relPal[f] || [150, 130, 170];
    // ---------- 数据准备 ----------
    let rows: any = [], NAME_W: any = 120;
    function prepare() {
        if (typeof RIV !== 'undefined') { RIV.data = null; RIV.cache = null; RIV.geo = null; RIV.forH = null; }
        // 当代编辑可单独改国色。按政权身份映射到已生成的历史快照，选年无需重新配色。
        const edited = new Map();
        for (const country of tlApp.data.countries) {
            const p = H.polities[country.fromHistory];
            if (p && country.color && p.color.some((v: any, i: any) => v !== country.color[i]))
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
            for (let i: any=0;i<(H.shoreRegions?.length || 0);i+=2) F[H.shoreRegions[i]]=H.shoreRegions[i+1];
            for (let i: any = 0; i < F.length; i++)
                cnt[F[i]]++;
            pxOff = new Int32Array(n + 1);
            for (let r: any = 1; r <= n; r++)
                pxOff[r] = pxOff[r - 1] + cnt[r - 1];
            const at = pxOff.slice();
            pxList = new Int32Array(F.length);
            for (let i: any = 0; i < F.length; i++)
                pxList[at[F[i]]++] = i;
            pxBox = new Int32Array(n * 4);
            for (let r: any = 0; r < n; r++) {
                pxBox[4 * r] = 1e9;
                pxBox[4 * r + 1] = 1e9;
                pxBox[4 * r + 2] = -1;
                pxBox[4 * r + 3] = -1;
            }
            for (let i: any = 0; i < F.length; i++) {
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
            for (let i: any = pxOff[0]; i < pxOff[1]; i++) {
                const p = pxList[i];
                buf[p] = LF[p] ? VEIL : 0;
            }
        }
        const O = H.outline;
        segPath = new Array(O.segA.length);
        segBox = new Float32Array(4 * O.segA.length);
        for (let k: any = 0; k < O.segA.length; k++) {
            const a = O.segOff[k], b = O.segOff[k + 1], p = new Path2D();
            p.moveTo(O.segPts[a], O.segPts[a + 1]);
            let x0: any = O.segPts[a], y0: any = O.segPts[a + 1], x1: any = x0, y1: any = y0;
            for (let i: any = a + 2; i < b; i += 2) {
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
            tlApp.map.lineWest = Math.min(tlApp.map.lineWest, x0);
            tlApp.map.lineEast = Math.max(tlApp.map.lineEast, x1);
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
        Y0 = Math.max(1, Math.min(H.E * 0.6, Math.max(Math.min(200, H.E * 0.4), Y0)));
        buildPalettes();
        const bySite: any = [];
        for (const c of H.cities) if (c.idx >= 0) bySite[c.idx] = c;
        tlRoadPaths = (H.roads || []).map((rd: any) => roadPathEntry(rd, bySite));
        lanePaths = (H.lanes || []).map((ln: any) => laneEntry(ln, bySite));
        laneDates = [...new Set(lanePaths.flatMap((ln: any) => ln.spans.flat()).filter(Number.isFinite))].sort((a: any, b: any) => a - b);
        roadDates = [...new Set(tlRoadPaths.flatMap((rd: any) => [rd.year, rd.until]).filter(Number.isFinite))].sort((a: any, b: any) => a - b);
        laneCache = { n: -1 };
        roadCache = { n: -1 };
        cityOrder = null;
        cityOrderYear = -1;
        holySet = null;
        cityByRegion = new Map();
        (H.cities || []).forEach((c: any, i: any) => { if (!c.r)
            return; if (!cityByRegion.has(c.r))
            cityByRegion.set(c.r, []); cityByRegion.get(c.r).push(i); });
        rows = [];
        H.ancient.forEach((a: any, i: any) => { const cr = H.cradles[a.cradle]; rows.push({ kind: 'ancient', i, name: a.name, species:a.species, type: a.typeLabel, lib: a.lib, ages: a.ages, end: Math.min(endTime(), a.fall), fallen: a.fall <= endTime(), start: a.ages[1] || 0, x: cr.x, y: cr.y, color: ancColor(i), stageNames: a.stageNames, succ: a.successor }); });
        H.civs.forEach((c: any, i: any) => rows.push({ kind: 'civ', i, name: c.name, species:c.species, type: c.typeLabel, lib: c.lib, ages: c.ages, end: H.E, start: c.start || 0, x: c.hx, y: c.hy, color: civColor(i), stageNames: c.stageNames, titles: c.titles }));
        rows.sort((a: any, b: any) => (a.kind === b.kind ? 0 : a.kind === 'ancient' ? -1 : 1) || a.start - b.start);
        diplomacy = G.HistoryAlliances.create(H.alliances, (p: any, y: any) => capAt(p, y)?.[2] ?? 0, kmR);
        indexDisasters(H.events);
        magicEvents = [];
        H.events.forEach((e: any, i: any) => { if (e.magic || e.arcane) magicEvents.push(i); });
        tlDollar('tlMagic').hidden = !magicEvents.length;
        indexStateMonths();
        polN = new Int32Array(H.polities.length);
        ownedN = new Int32Array(H.polities.length);
        polCap = new Int32Array(H.polities.length);
        dirty = true;
    }
    function selectTimelineEvents() {
        tickWidth = 0;
        feedSig = feedAllSig = feedCatFilter = '';
        evHi = null;
        if (layer === 'disaster') {
            updateImpacts(year);
            ticks = capEvents = disasters;
            return;
        }
        type News = { kind: string; stage: number; major?: boolean; allianceId?: number };
        const isMajor = (e: News) => e.major ?? (e.kind !== 'stage' || (e.stage >= 4 && e.stage <= 5));
        ticks = H.events.filter(isMajor);
        capEvents = H.events.filter((e: News) => isMajor(e) || e.allianceId != null);
    }
    const escTl = (s: any) => String(s).replace(/[&<>"]/g, (c: any) => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]));
    // ---------- 地名沿革：省与城在某年的叫法（[年份, 名字, 缘由, 当时的主人]） ----------
    const eraOf = (L: any, y: any, d: any) => { if (!L || !L.length)
        return d; let n: any = L[0][1]; for (const x of L) {
        if (x[0] > y)
            break;
        n = x[1];
    } return n; };
    const cityName = (i:number,y:number) => { const c = H.cities[i]; if(deep()&&c)return tlApp.nameOf('deep:'+G.DeepMap.kind+':'+i,c.name); return c ? eraOf(c.names, y, c.name) : ''; };
    const provName = (v: any, y: any) => { const X = H.provinces[v]; return X ? eraOf(X.names, y, X.name) : ''; };
    const cultureDef = (id: any) => id >= 0 ? H.civs[id] : id <= -2 ? H.ancient[-2 - id] : null;
    const cultureOwner = (c: { species?: string }) => H.human?.species?.find((s: { id: string; label?: string }) => s.id === c.species)?.label || '';
    function cultureName(id: number) {
        const c = cultureDef(id);
        if (!c) return '尚未形成文化';
        return (H.human?.species?.length || 0) > 1 && cultureOwner(c) ? cultureOwner(c) + ' · ' + c.name : c.name;
    }
    const rulingCultureAt = (q: any, y: any) => eraOf(q.rulingCulture, y, -1);
    const polityAlive = (q: any, y: any) => !!q && y >= q.born && (q.died == null || y < q.died);
    function rulingCultureText(p: any, y: any) {
        const q = H.polities[p];
        if (y < q.born)
            return '尚未建国';
        if (!polityAlive(q, y))
            return '已亡';
        const c = cultureDef(rulingCultureAt(q, y));
        return c ? cultureName(rulingCultureAt(q, y)) + (c.lib ? ' · ' + c.lib : '') : '尚未形成';
    }
    const NM_WHY: Record<string, string> = { found: '建城', alien: '异族入主，改名', rename: '更名', restore: '恢复旧名', reform: '改制更名', establish: '初置', split: '析置', splitPop: '人丁繁盛，析置', 'from-state': '以国为省', redraw: '重划新设' };
    const AB_WHY: Record<string, string> = { empty: '土地尽失，八十年无人收复', redraw: '新主重划疆界', reform: '改行今制，并入今省' };
    // 浅纸色薄纱（让褪色后的地形更亮）直接合进着色：颜色叠在薄纱之上
    const VA = .46, VC = [250, 248, 240];
    const overVeil = (rgb: any, a: any) => { const ao = a + VA * (1 - a); return pack([0, 1, 2].map((k: any) => (rgb[k] * a + VC[k] * VA * (1 - a)) / ao), ao); };
    const pack = (rgb: any, a: any) => ((Math.round(a * 255) & 255) << 24 | (rgb[2] & 255) << 16 | (rgb[1] & 255) << 8 | (rgb[0] & 255)) >>> 0;
    const VEIL = pack(VC, VA);
    const mixTl = (c: readonly number[], w: readonly number[], t: number): [number, number, number] => [c[0] + (w[0] - c[0]) * t, c[1] + (w[1] - c[1]) * t, c[2] + (w[2] - c[2]) * t];
    let confedCacheY = -1e9, confedCacheH: unknown = null;
    const confedHeadsAt = new Set<number>(), unionHeadsAt = new Set<number>(), excludedSubjectsTl = new Set<number>();
    function eligibleMemberTl(p: number, y: number) {
        const term = G.AdminSys.subjectAt(H.polities[p], y);
        return G.AdminSys.canJoinConfederation({ vassalKind: term?.kind, protectorate: term?.protectorate });
    }
    function subjectOfficeTl(p: number, y: number) {
        const q = H.polities[p], lord = liegeAt(p, y), term = G.AdminSys.subjectAt(q, y);
        const confederation = isConfedAt(lord, y);
        return G.AdminSys.subjectOffice({
            vassalKind: term?.kind, protectorate: term?.protectorate,
            isElector: confederation && G.AdminSys.electorAt(q, y, H.E) === lord
        }, { confederation, personalUnion: unionHeadsAt.has(lord) });
    }
    const isConfedAt = (top: number, y: number): boolean => {
        if (!H || top < 0 || !H.polities[top]) return false;
        if (confedCacheH !== H || confedCacheY !== y) {
            confedCacheH = H;
            confedCacheY = y;
            confedHeadsAt.clear();
            unionHeadsAt.clear();
            excludedSubjectsTl.clear();
            const counts = new Map<number, number>();
            for (let i = 0; i < H.polities.length; i++) {
                if (!H.polities[i]) continue;
                const l = liegeAt(i, y);
                if (l >= 0 && countAt(i, y) > 0) {
                    if (!eligibleMemberTl(i, y)) {
                        excludedSubjectsTl.add(i);
                        continue;
                    }
                    const rt = realmAt(i, y);
                    if (rt >= 0 && rt !== i) counts.set(rt, (counts.get(rt) || 0) + 1);
                }
            }
            for (const [rt, cnt] of counts) {
                const gv = govAt(rt, y);
                if (G.Institutions.isConfederation(gv?.[4]))
                    (cnt >= 4 ? confedHeadsAt : unionHeadsAt).add(rt);
            }
        }
        return confedHeadsAt.has(top);
    };
    const inConfedTl = (p: number, top: number, y: number): boolean =>
        p >= 0 && top >= 0 && isConfedAt(top, y) && !excludedSubjectsTl.has(p);
    const mapColor = (p: number, y: number = year): [number, number, number] => {
        const top = H && p >= 0 && H.polities[p] ? realmAt(p, y) : p;
        const confedMember = top !== p && inConfedTl(p, top, y);
        const base = top >= 0 && top !== p && H?.polities[top]
            ? (confedMember
                ? (G.Render?.confedMemberColor ? G.Render.confedMemberColor(H.polities[top].color, p) : mixTl(H.polities[top].color, VC, 0.14))
                : (G.Render?.vassalColor ? G.Render.vassalColor(H.polities[top].color, p) : mixTl(H.polities[top].color, VC, 0.24)))
            : H.polities[p].color;
        return mixTl(base, VC, .135);
    };
    // ---------- 查表：某区块在某年的状态 ----------
    function stageAt(r:number,y:number){ if(deep())return eraIdx(y); const NN = H.nR + 1, Y = H.Y; let s: any = 0; for (let k: any = 1; k <= 8; k++)
        if (Y[k * NN + r] <= y)
            s = k;
        else
            break; return s; }
    // 文化与宗教：按推演的变动记录查当年的值与“传入至今多久”（用于辐射圈的浓淡）
    function logAt(L: any, r: any, y: any) { let lo: any = L.off[r], hi: any = L.off[r + 1] - 1, v: any = -1, since: any = 0; while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (L.year[m] <= y) {
            v = L.val[m];
            since = L.year[m];
            lo = m + 1;
        }
        else
            hi = m - 1;
    } LOG_SINCE = since; return v; }
    let LOG_SINCE: any = 0;
    function cultureAt(r: any, y: any, s: any) {
        if (s < 1)
            return null;
        return logAt(H.cultLog, r, y);
    }
    function religionAt(r: any, y: any, cu: any) {
        if (cu === null)
            return null;
        return logAt(H.relLog, r, y);
    }
    const cuColor = (cu: any) => cu >= 0 ? civColor(cu) : cu <= -2 ? ancColor(-2 - cu) : FARMER;
    // ---------- 国家 ----------
    function ownerAt(r: any, y: any) { const O = H.own, a = O.off[r], b = O.off[r + 1]; let lo: any = a, hi: any = b - 1, o: any = -1; while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (O.year[m] <= y) {
            o = O.owner[m];
            lo = m + 1;
        }
        else
            hi = m - 1;
    } return o; }
    const OCC_YEARS = 30; // 易手三十年内、尚未设省的土地画作“新占领”
    function ownSince(r: any, y: any) { const O = H.own, a = O.off[r], b = O.off[r + 1]; let lo: any = a, hi: any = b - 1, t: any = -Infinity; while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (O.year[m] <= y) {
            t = O.year[m];
            lo = m + 1;
        }
        else
            hi = m - 1;
    } return t; } // 本区块落入现主人之手的年份
    function capAt(p: any, y: any) { const cs = H.polities[p].caps; let c: any = cs[0]; for (const x of cs) {
        if (x[0] > y)
            break;
        c = x;
    } return c; } // [year, city, region]
    const provAt = (r: any, y: any) => H.provLog ? logAt(H.provLog, r, y) : -1;
    function regionAtPoint(x: any, y: any) {
        const gx = ((Math.floor(x) % H.FW) + H.FW) % H.FW, gy = Math.floor(y);
        if (gy < 0 || gy >= H.FH) return 0;
        const f = tlApp.historyShore ? tlApp.historyShore(x,y) : gy*H.FW+gx;
        return f>=0 ? H.regionF[f] : 0;
    }
    const orgAt = (p: any, y: any) => { const o = H.polities[p].org; return o !== null && o !== undefined && y >= o; };
    function liegeAt(p: number, y: number) {
        const q = H.polities[p];
        if (!polityAlive(q, y)) return -1;
        const lord = G.AdminSys.liegeAt(q, y);
        return lord >= 0 && lord !== p && polityAlive(H.polities[lord], y) ? lord : -1;
    }
    // 纸页卡头的插画角饰：城市、废墟、关堡、国家
    function vig(el: any, kind: any) { el.classList.add('has-vig'); el.style.setProperty('--vig', `url("${new URL(`app/ui/vig-${kind}.webp`, location.href).href}")`); }
    const countryName = (p: any) => polName(p, year, Math.max(1, deep()?countAt(p,year):ownedN[p]));
    const rivalColor = (group: any) => group.color[0] > group.color[1] + 15 ? [97, 145, 184] : [208, 116, 100];
    function showAlliance(id: any) {
        const group = diplomacy.at(year).active.find((a: any) => a.id === id);
        if (!group) return;
        const map = tlApp.map, seats = group.members.map((p: any) => capAt(p, year)[2]);
        const origin = H.cx[seats[0]];
        // 在接缝两侧的都城也要同时落入画面。
        const xs = seats.map((r: any) => H.cx[r] - Math.round((H.cx[r] - origin) / map.W) * map.W);
        const ys = seats.map((r: any) => H.cy[r]);
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
        const scale = Math.min(map.vw * .42 / (x1 - x0 + 25), map.vh * .44 / (y1 - y0 + 25));
        setFocus(group.members[0], false);
        map.flyTo((x0 + x1) / 2, (y0 + y1) / 2, Math.max(1, Math.min(9, scale / map.fitScale())));
    }
    function realmAt(p: number, y: number): number { let x = p; for (let g = 0; g < 8; g++) {
        const l = liegeAt(x, y);
        if (l < 0 || l === x)
            break;
        x = l;
    } return x; }
    // 行政制度：某国某年的统治方式（行政制 / 封建制 / 游牧制……），取自推演的政府组织沿革
    function govAt(p: number, y: number) { let entry: any = null; for (const g of H.polities[p].gov) {
        if (g[0] > y)
            break;
        entry = g;
    } return entry; }
    function sysAt(p: any, y: any) { const A = G.AdminSys; if (!A)
        return 'feudal'; if (isRebel(p, y))
        return 'rebel'; return A.mapClassAt(H.polities[p], y); }
    function govLabelAt(p: any, y: any) { const g = govAt(p, y); return g ? g[1] : ''; }
    // 制度图（参考 CK3 的政体地图）：一种制度一种颜色，不再按国家微调深浅——同制度的国家连成一片，国与国之间只靠国界区分；
    // 附庸沿用本国制度色（略浅），与宗主之间用虚线；部落酋邦与松散政体由中心向外渐淡、不画碎界
    const sysColor = (cl: any) => mixTl(G.AdminSys.COL[cl], [255, 255, 255], 0.3);
    let sysTally: any = null, armyTally: any = null, popTally: any = null;
    // ---------- 人口历史：各区块的城乡合计人口曲线；分档按「现在」定一把尺子，过去沿用同一把——越往前越浅，到现在正好对上人口分布图 ----------
    const POP_LUT = [[246, 241, 232], [244, 223, 180], [242, 180, 106], [224, 122, 70], [184, 64, 60], [110, 29, 60]]; // 与现在的人口分布图同一套色带
    const POP_BIN = ['人烟稀少', '人口稀疏', '人口中等', '人口稠密', '人口密集'];
    // 细采样的末个点位于终年，最后一段可能不足十年。
    function populationSample(values: any, id: any, year: any) {
        const n = H.popN;
        if (!values || !(n > 0))
            return 0;
        const offset = id * n;
        const disasters=H.human?.peoples?.disasters;
        if (disasters?.length) {
            const r=values===H.cityPop ? H.cities[id]?.r : id;
            for (const z of disasters) if (z.r===r) {
                if (year>=z.year && year<(z.reopened ?? Infinity)) return 0;
                // 灾变从当年生效。上一个采样下标须取整并钳制，避免 popStep=50 时浮点下标读出 undefined 传播 NaN。
                if (year<z.year && year>z.year-H.popStep) {
                    const prevIdx = Math.min(n - 1, Math.max(0, Math.floor(z.year / H.popStep) - 1));
                    return values[offset + prevIdx] ?? 0;
                }
            }
        }
        if (n === 1 || year >= H.E)
            return values[offset + n - 1] ?? 0;
        const y = Math.max(0, year), left = Math.min(n - 2, Math.floor(y / H.popStep));
        const from = left * H.popStep, to = left === n - 2 ? H.E : from + H.popStep;
        const f = (y - from) / (to - from);
        return values[offset + left] * (1 - f) + values[offset + left + 1] * f;
    }
    const regPopAt = (r:number,y:number) => deep() ? G.DeepMap.atDate(deep().cities[r-1],y)?.pop??0 : populationSample(H.regionPop,r,y);
    // 人口账本里的非常之死（战乱、破城、饥荒、瘟疫、民变）：按年份排好，取一段时间、一片地方的合计
    let popNowV: any = null, popNowH: any = null;
    const popNow = () => { if (popNowH !== H) {
        popNowH = H;
        popNowV = 0;
        for (let r: any = 1; r <= H.nR; r++)
            popNowV += regPopAt(r, H.E);
    } return popNowV; };
    const SHOCK_NAME: Record<string, string> = { disaster: '灾异', war: '战乱', sack: '破城', famine: '饥荒', plague: '瘟疫', revolt: '民变', persecution:'迫害', genocide:'种族灭绝', magic:'魔灾' };
    function shocksIn(regs: number | { has(r: number): boolean }, y0: number, y1: number) {
        const S = H.human && H.human.shocks, out = new Float64Array(S ? S.causes.length : 0);
        if (!S || !S.year.length)
            return [];
        // 同年不同灾种逐行锁月。二分只按整年找候选，再按事实月裁剪窗口两端。
        let lo = 0, hi: number = S.year.length;
        while (lo < hi) {
            const m = (lo + hi) >> 1;
            if (S.year[m] < Math.floor(y0))
                lo = m + 1;
            else
                hi = m;
        }
        const one = typeof regs === 'number';
        for (let i = lo; i < S.year.length && S.year[i] <= y1; i++) {
            const time = S.occurredAt?.[i] ?? S.year[i];
            if (time <= y0 || time > y1) continue;
            if (one ? S.region[i] === regs : regs.has(S.region[i]))
                out[S.cause[i]] += S.dead[i];
        }
        return S.causes.map((k: any, c: any) => ({ k, name: SHOCK_NAME[k] || k, n: out[c] })).filter((x: any) => x.n >= 1).sort((a: any, b: any) => b.n - a.n);
    }
    const fmtHead = (n: any) => n >= 1e8 ? (n / 1e8).toFixed(1).replace(/\.0$/, '') + ' 亿' : n >= 1e6 ? Math.round(n / 1e4) + ' 万' : n >= 1e4 ? (n / 1e4).toFixed(1).replace(/\.0$/, '') + ' 万' : n >= 1000 ? Math.round(n / 1000) + ' 千' : Math.max(1, Math.round(n / 100)) * 100 + ' 人'; // 与编年史同一种说法
    const shockText = (L: any) => L.map((x: any) => `${x.name}${x.k === 'sack' ? '死伤' : '死者'}约 ${fmtHead(x.n)}`).join('、');
    let popScaleCache: any = null;
    function popScale() {
        if (popScaleCache && popScaleCache.H === H)
            return popScaleCache;
        const list = [];
        let tot: any = 0;
        for (let r: any = 1; r <= H.nR; r++) {
            const ar = H.area[r], p = regPopAt(r, H.E);
            if (ar > 0 && p > 0) {
                list.push([p / ar, ar]);
                tot += ar;
            }
        }
        list.sort((a: any, b: any) => a[0] - b[0]);
        const Q = [0.1, 0.35, 0.65, 0.9, 0.995], v = [];
        let acc: any = 0, k: any = 0;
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
        for (let i: any = 2; i < 4; i++)
            breaks[i] = Math.max(breaks[i], breaks[i - 1] * 1.5); // 上面几档至少相差一半：与现在的人口图同一规则
        return popScaleCache = { H, breaks, high: Math.max(v[4], breaks[3] * 1.8) };
    }
    function popPos(d: any) {
        if (!(d > 0))
            return 0;
        const { breaks: c, high } = popScale();
        let i: any = 0;
        while (i < c.length && (i === 0 ? d > c[i] : d >= c[i]))
            i++;
        const lo = i ? c[i - 1] : 0, hi = i < c.length ? c[i] : high;
        return i + (hi > lo ? (lo > 0 ? Math.max(0, Math.min(1, Math.log(d / lo) / Math.log(hi / lo))) : Math.max(0, Math.min(1, (d - lo) / (hi - lo)))) : 0.5);
    }
    function popColor(ps: any) { const i = Math.max(0, Math.min(4, Math.floor(ps))), f = Math.max(0, Math.min(1, ps - i)), a = POP_LUT[i], b = POP_LUT[i + 1]; return [0, 1, 2].map((k: any) => Math.round(a[k] + (b[k] - a[k]) * f)); }
    const fmtDen = (n: any) => n === 0 ? '0' : n < 0.001 ? n.toPrecision(2) : String(Number(n.toPrecision(3)));
    function popRange(i: any, unit: any = true) { const c = popScale().breaks.map(fmtDen); return (i === 0 ? `≤ ${c[0]}` : i === 4 ? `≥ ${c[3]}` : `${c[i - 1]}–${c[i]}`) + (unit ? ' 人/km²' : ''); }
    const isRebel = (p: any, y: any) => { const q = H.polities[p]; return !!q.rtype && y >= q.rebelSince && (q.rebelUntil === null || q.rebelUntil === undefined || y < q.rebelUntil); };
    const countryOf = (p: any, y: any) => { if (!isRebel(p, y))
        return p; let target: any = H.polities[p].rebelTargets[0][1]; for (const [at, to] of H.polities[p].rebelTargets) {
        if (at > y)
            break;
        target = to;
    } return target; };
    const belongsTo = (owner: any, p: any, y: any) => owner === p || (owner >= 0 && !isRebel(p, y) && countryOf(owner, y) === p);
    // 单国视角：当年仍奉本国（或本国统）为宗主的附庸——一同显示；一旦脱离就不再算
    const focusVassal = (owner: any, y: any) => { if (focusP < 0 || owner < 0 || isRebel(owner, y))
        return false; let x: any = countryOf(owner, y); for (let g: any = 0; g < 8; g++) {
        const l = liegeAt(x, y);
        if (l < 0 || l === x)
            return false;
        if (focusLin.has(l))
            return true;
        x = l;
    } return false; };
    const inFocus = (owner: any, y: any) => focusP < 0 || (owner >= 0 && (focusLin.has(owner) || (!isRebel(focusP, y) && focusLin.has(countryOf(owner, y)))));
    const nomadAtY = (q: { nomad?: boolean; settled?: number | null }, y: number) => !!q.nomad && (q.settled == null || y < q.settled);
    // 帝号是法理名分：称帝以后即为帝国，与当下疆土大小无关（旧存档没有帝统记录时，按旧规则看规模）
    function empAt(q: any, y: any, n: any, cs: any, p: any) { const L = q.emp; if (L === undefined)
        return n >= H.EMPN && cs >= 5 && liegeAt(p, y) < 0; if (!L)
        return false; for (let i: any = 0; i < L.length; i += 2)
        if (y >= L[i] && (L[i + 1] === null || L[i + 1] === undefined || y < L[i + 1]))
            return true; return false; }
    // 关闭前缀：后唐帝国 → 唐帝国、东法兰克王国 → 法兰克王国。国名、编年史、图例、世系图一并换；按国号本名整词替换
    let preRe: any = null, preFor: any = null;
    function buildPre() {
        preFor = H;
        const m = new Map();
        H.polities.forEach((q: any) => { for (const [, short, bare] of q.names)
            if (bare && bare !== short && short)
                m.set(short, bare); });
        ((tlApp.data && tlApp.data.countries) || []).forEach((k: any) => { const s0 = k._s0 || k.short; if (k.bare && s0 && k.bare !== s0)
            m.set(s0, k.bare); });
        const keys = [...m.keys()].sort((a: any, b: any) => b.length - a.length).map((x: any) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
        preRe = keys.length ? { re: new RegExp(keys.join('|'), 'g'), map: m } : null;
    }
    function unpre(s:string) { if (deep()||!s || !tlApp.noPrefix || !H)
        return s; if (preFor !== H)
        buildPre(); return preRe ? String(s).replace(preRe.re, (x: any) => preRe.map.get(x) || x) : s; }
    function polNameEntry(p: any, y: any) { const L = H.polities[p].names; let entry: any = L[0]; for (const x of L) {
        if (x[0] > y)
            break;
        entry = x;
    } return entry; }
    function polTitlesAt(p: any, y: any) { const L = H.polities[p].titlesLog; let titles: any = L[0][1]; for (const x of L) {
        if (x[0] > y)
            break;
        titles = x[1];
    } return titles; }
    function polName(p: any, y: any, n: any) { return unpre(polName0(p, y, n)); }
    // 松散政体：looseUntil 起出现城邑、诸部归一，成为有都城的国家
    const looseAtY = (q: any, y: any) => q.creationCurrent && y >= q.creationCurrent.year ? q.creationCurrent.loose : q.loose && !(q.looseUntil !== undefined && q.looseUntil !== null && y >= q.looseUntil) ? q.loose : null;
    function polName0(p:number,y:number,n:number) {
        if(deep())return polNameEntry(p,y)[1];
        const q = H.polities[p];
        if (q.creationCurrent && y >= q.creationCurrent.year)
            return q.creationCurrent.name;
        const short = polNameEntry(p, y)[1], T = polTitlesAt(p, y);
        if (isRebel(p, y))
            return q.rebelName;
        const term = G.AdminSys.subjectAt(q, y);
        if (term?.protectorate && liegeAt(p, y) >= 0) return G.AdminSys.frontierName(short, term);
        {
            const lo = looseAtY(q, y);
            if (lo === 'tribal' || lo === 'primitive')
                return short + (T[lo] || (lo === 'tribal' ? '部落联盟' : '诸部'));
        }
        if (govAt(p,y)?.[2]==='republic')
            return short + T.republic;
        if (q.theo !== undefined && q.theo !== null && y >= q.theo)
            return short + T.theo;
        const c = capAt(p, y), cs = c ? stageAt(c[2], y) : 3;
        const f = empAt(q, y, n, cs, p) ? 'empire' : nomadAtY(q, y) ? (cs >= 3 || looseAtY(q, y) === 'nomadic' ? 'nomad' : 'chief') : n <= 2 && cs <= 3 ? 'city' : liegeAt(p, y) >= 0 && cs >= 3 && T.vassal ? 'vassal' : cs <= 2 ? 'chief' : 'kingdom';
        if (f === 'kingdom' && T.duchy && !(q.king !== undefined && q.king !== null && y >= q.king))
            return short + T.duchy;
        if (f === 'empire' && T.nomadEmpire && nomadAtY(q, y))
            return short + T.nomadEmpire;
        return short + T[f];
    } // 国号与统治文化都取所选年份；附庸不称帝
    // ---------- 法理 ----------
    const djNameAt = (X: any, y: any) => G.HistoryDejure.nameAt ? G.HistoryDejure.nameAt(X, y, false, !!tlApp.noPrefix) : (tlApp.noPrefix && X.bare ? X.bare + X.suffix : X.name); // 分治后旧帝国的余部称“西×”
    const djName = (X: any) => djNameAt(X, year);
    function djEventText(e: any) {
        const DJ = H.dejure, T = DJ.titles, y = e.y, nm = (t: any) => t >= 0 && T[t] ? djNameAt(T[t], y) : '', root = (t: any) => t >= 0 && T[t] ? (tlApp.noPrefix && T[t].bare ? T[t].bare + T[t].suffix : T[t].name) : '', who = (p: any, yy: any) => p >= 0 && H.polities[p] ? polName(p, yy, Math.max(1, ownedN[p])) : '';
        let t: any = '';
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
    function djEvents(y: any, n: any) {
        const DJ = H.dejure, out = [];
        for (let i: any = DJ.events.length - 1; i >= 0 && out.length < n; i--) {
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
    const djLive = (X: any, y: any) => y >= X.created && (X.destroyed === null || X.destroyed === undefined || y < X.destroyed);
    function djIn(t: any, y: any) {
        if (!djCard || t < 0)
            return 0;
        if (!djMemo || djMemo.y !== y || djMemo.t !== djCard.t)
            djMemo = { y, t: djCard.t, m: new Map() };
        let v: any = djMemo.m.get(t);
        if (v !== undefined)
            return v;
        const DJ = H.dejure, HD = G.HistoryDejure;
        v = t === djCard.t ? 1 : DJ.titles[t].rank === 'e' && DJ.titles[djCard.t].rank === 'e' && HD.chainAt(DJ, t, y).includes(djCard.t) ? 2 : 0;
        djMemo.m.set(t, v);
        return v;
    }
    function djRegionsAt(t: any, y: any) {
        const DJ = H.dejure, HD = G.HistoryDejure, out: any = [[], []], memo = new Map();
        for (let r: any = 1; r <= H.nR; r++) {
            const x = HD.topAt(DJ, r, y);
            if (x < 0)
                continue;
            let m: any = memo.get(x);
            if (m === undefined)
                memo.set(x, m = x === t ? 1 : DJ.titles[x].rank === 'e' && DJ.titles[t].rank === 'e' && HD.chainAt(DJ, x, y).includes(t) ? 2 : 0);
            if (m)
                out[m - 1].push(r);
        }
        return out;
    }
