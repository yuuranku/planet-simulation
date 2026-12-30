/* 推演向导：星球、文明、气候与可选魔法设置。 */
interface WizardScope {
    Config: any;
    NameGen: any;
    CULTURE_LIBRARIES: any;
    MapImport: any;
    MilitarySettings: any;
    MagicSettings: any;
    SpeciesLib: {snapshot(magic?: boolean): {libraries: PlanetSpecies[]}; show(): void; selectedCount(): number};
    ResourceLib: {snapshot(): {libraries: ResourceItem[]}; show(): void; selectedCount(): number};
    Home: any;
    RelLib: any;
    Studio: {
        readonly isOpen: boolean;
        startDialog(): void;
        blank(settings: Record<string, unknown>, name: string, geography: unknown, signal: AbortSignal): Promise<void>;
    };
    app: any;
    Wizard: any;
    [key: string]: any;
}

(function (G: WizardScope) {
    'use strict';
    const { Q, PAGES } = G.Config;
    const $ = (id: string): any => document.getElementById(id);
    const esc = (value: unknown) => String(value).replace(/[&<>"']/g, (c: string) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
    let st: any = null, page = -2, mapMode = false, onDone: any = null;
    const BLANK_SIZE = -3;
    let selectMods: ((state: typeof st) => void) | undefined;
    let blankState: any, geographyOnly = false;
    let resumeWorld = false;
    let session: AbortController;
    // 世界名字：三种起点的界面最上面都有一栏，可自己填，也可点骰子从文化库的地名里随机抽一个；留空则沿用推演自动起的名字
    const NAME_TRIM = /(地区|平原|高原|山地|盆地|河谷|谷地|草原|荒原|半岛|海岸|湿地|荒野|峡地|旷原|牧野|林原|戈壁|沙海|沙漠|荒漠|环礁|丘陵|台地|高地|低地|山脉|雨林|森林|冰原|峡湾|海峡|海湾|三角洲|绿洲|林地|冻原|苔原|火山|雪原|沼泽|群岛|列岛|诸岛|岛|湾|岬)$/;
    function randomWorldName() {
        let libs = [];
        try {
            libs = G.NameGen && G.CULTURE_LIBRARIES ? G.NameGen.libraries({}) : [];
        }
        catch (_) {
            libs = [];
        }
        for (let i = 0; i < 40 && libs.length; i++) {
            const lib = libs[Math.floor(Math.random() * libs.length)], list = (lib.n && lib.n.regions) || [];
            if (!list.length)
                continue;
            const base = String(list[Math.floor(Math.random() * list.length)] || '').replace(NAME_TRIM, '');
            if (base && !base.includes('星') && [...base].length >= 2 && [...base].length <= 4)
                return base + '星';
        }
        const A = ['苍', '澜', '岚', '昭', '玄', '溟', '曜', '汐', '辰', '琅', '赤', '霁', '璃', '烬', '翎'], B = ['渊', '垣', '洲', '穹', '原', '野', '岭', '屿', '川', '野', '墟', '庭'];
        return A[Math.floor(Math.random() * A.length)] + B[Math.floor(Math.random() * B.length)] + '星';
    }
    const nameBlock = () => `<div class="q wz-name"><h4><label for="wizWorldName">世界名字</label></h4><div class="extra">
      <input id="wizWorldName" class="wz-namein" data-wname type="text" maxlength="40" autocomplete="off" spellcheck="false" placeholder="留空则由推演自动起名" value="${esc(st.worldName || '')}">
      <button type="button" class="btn ghost wz-namedice" data-act="wname-dice" title="从文化库的地名里随机抽一个">随机</button></div></div>`;
    const chosenName = () => String(st.worldName || '').trim().slice(0, 40);
    function applyModSelection(candidate: unknown): boolean {
        try {
            selectMods?.(candidate);
            return true;
        } catch (error) {
            const reason = error instanceof Error ? error.message : String(error);
            $('wizSub').textContent = reason + '。请重新选择来源并取消预设，或返回模组管理调整组合。';
            return false;
        }
    }
    function preparing(value: boolean) {
        $('wizBody').inert = value;
        $('wizSteps').inert = value;
        for (const id of ['wizNext', 'wizPrev', 'wizRandom', 'wizSaved'])
            $(id).disabled = value;
    }
    function open(state: any, done: any, _closable: unknown, resume: boolean, chooseMods?: typeof selectMods) {
        session?.abort();
        session = new AbortController();
        clearLibClose();
        resumeWorld = resume;
        selectMods = chooseMods;
        G.MapImport.cancel(st);
        blankState = null;
        geographyOnly = false;
        st = JSON.parse(JSON.stringify(state));
        onDone = done;
        page = resume ? 0 : -2;
        mapMode = !!st.terrainInput;
        if (resume && st.terrainInput)
            G.MapImport.warm?.(st);
        if (!resume || typeof st.worldName !== 'string')
            st.worldName = randomWorldName(); // 新建时先随机一个；“修改设置”回来时保留刚才的名字
        preparing(false);
        $('wizClose').hidden = false;
        $('wizard').hidden = false;
        draw();
    }
    let pendingLibClose: (() => void) | null = null;
    function clearLibClose() {
        if (pendingLibClose) {
            window.removeEventListener('library-close', pendingLibClose);
            pendingLibClose = null;
        }
    }
    function onLibClose(fn: () => void) {
        clearLibClose();
        const wrapped = () => {
            if (pendingLibClose === wrapped) pendingLibClose = null;
            fn();
        };
        pendingLibClose = wrapped;
        window.addEventListener('library-close', wrapped, { once: true });
    }
    function close() {
        session?.abort();
        clearLibClose();
        G.MapImport.cancel(st);
        preparing(false);
        hideTip();
        $('wizard').hidden = true;
    }
    function optBtn(st: any, q: any, o: any, i: any) {
        const on = st.a[q.id] === o[0] && !st.custom?.[q.id]?.on && !(q.id === 'climate' && st.climateCustom);
        const h = G.Config.hintOf(q.id, o[0]);
        return `<button class="opt${on ? ' on' : ''}${h ? ' has-hint' : ''}" aria-pressed="${on}" data-q="${q.id}" data-v="${o[0]}"><span class="k">${'ABCDE'[i]}</span><b>${o[1]}</b>${o[2] ? `<small>${o[2]}</small>` : ''}${h ? `<span class="hint" data-hq="${q.id}" data-hv="${o[0]}" role="note" aria-label="大致影响">i</span>` : ''}</button>`;
    }
    // 选项影响提示：悬浮（触屏点按）灰色小标记显示，浮层挂在 body 上，避免被滚动区裁切
    let tipEl: any = null, tipFor: any = null;
    const ARR: any = { '+': '↑', '-': '↓', '·': '·' }, ARC: any = { '+': 'up', '-': 'dn', '·': 'mid' };
    // 最后一步的整体倾向：用实际推演参数（含自定义数值）粗略叠加。温度、水汽、季节等是参数直接给出的量；
    // 其余各项是按推演机制给每个参数打的方向分，只代表倾向，具体分布由种子与推演决定。
    function trends(st: any) {
        const c = G.Config.toCfg(st), a = st.a, cl = (v: any, m: any) => Math.max(-m, Math.min(m, v));
        const dT = (c.flux / 1361 - 1) * 80 + c.tempBias, m = c.moisture;
        const coreMean = (c.cores[0] + c.cores[1]) / 2;
        const polarIce = ['north', 'south'].reduce((s, k) => s + (a[k] === 'land' || a[k] === 'separate' ? 1 : a[k] === 'random' ? 0.67 : 0), 0);
        const ring = c.moons === 'ring';
        const sc = {
            cold: -dT / 3 + 0.3 * (polarIce - 1) + (23.4 - c.tilt) / 10 * 0.6 + (ring ? 0.3 : 0),
            tropic: dT / 3 + (m - 1) * 5,
            arid: (c.land - 0.29) * 10 + cl((7 - coreMean) / 3, 1.2) + (c.radius - 6371) / 3200 + (1 - m) * 10 - dT / 8,
            mount: (c.activity - 1) * 4 + (c.interior - 1) + (6371 - c.radius) / 6371,
            coast: (0.29 - c.land) * 10 + cl((coreMean - 7) / 3, 1.2) + (c.coast - 1)
        };
        const lv = (v: any) => v >= 1.6 ? ['↑↑', 'up', '明显偏多'] : v >= 0.6 ? ['↑', 'up', '偏多'] : v <= -1.6 ? ['↓↓', 'dn', '明显偏少'] : v <= -0.6 ? ['↓', 'dn', '偏少'] : ['·', 'mid', '接近类地'];
        const row = (k: any, v: any, note?: any) => { const [ar, cls, t] = lv(v); return `<div><span>${k}</span><i class="ar ${cls}">${ar}</i><b>${t}</b>${note ? `<small>${note}</small>` : ''}</div>`; };
        const fact = (k: any, ar: any, cls: any, t: any, note?: any) => `<div><span>${k}</span><i class="ar ${cls}">${ar}</i><b>${t}</b>${note ? `<small>${note}</small>` : ''}</div>`;
        const t1 = Math.abs(dT) < 1 ? fact('温度', '·', 'mid', '接近类地', `约 ${dT >= 0 ? '+' : '−'}${Math.abs(dT).toFixed(1)} °C`) : fact('温度', dT > 0 ? (dT >= 4 ? '↑↑' : '↑') : (dT <= -4 ? '↓↓' : '↓'), dT > 0 ? 'up' : 'dn', dT > 0 ? '整体偏热' : '整体偏冷', `约 ${dT > 0 ? '+' : '−'}${Math.abs(dT).toFixed(1)} °C（恒星 + 气候调节）`);
        const w1 = Math.abs(m - 1) < 0.03 ? fact('水汽', '·', 'mid', '接近类地', `${m.toFixed(2)}×`) : fact('水汽', m > 1 ? '↑' : '↓', m > 1 ? 'up' : 'dn', m > 1 ? '偏湿润' : '偏干燥', `相对类地水汽 ${m.toFixed(2)}×`);
        const s1 = c.tilt < 15 ? fact('季节', '↓', 'dn', '四季平缓', `轴倾角 ${c.tilt}°`) : c.tilt > 24 ? fact('季节', '↑', 'up', '季节强烈', `轴倾角 ${c.tilt}°`) : fact('季节', '·', 'mid', '接近类地', `轴倾角 ${c.tilt}°${ring ? ' · 星环让低纬冬季更冷' : ''}`);
        const hE = Math.max(18, Math.min(42, 30 + (c.day - 24) * 4 / 6));
        const b1 = fact('风带', '·', 'mid', `副热带高压约 ${hE.toFixed(0)}°`, (c.retro ? '自转逆行：' : '') + (c.retro ? '东西两岸气候对调' : '与地球同向') + (a.spin === 'random' ? '（随机，本种子结果）' : ''));
        const tide = ({ one: '潮滩湿地多、三角洲少', many: '潮滩与三角洲都有', none: '三角洲多、无潮滩', ring: '三角洲多、潮滩少' } as Record<string, string>)[c.moons] || '';
        const lakes = c.lakeFactor < 0.8 ? ['↓', 'dn', '湖泊偏少'] : c.lakeFactor > 1.5 ? ['↑', 'up', '湖泊偏多'] : ['·', 'mid', '接近类地'];
        const nw = c.newWorld === true ? '有' : c.newWorld === false ? '无' : '随机';
        const contact = c.newWorld === false ? '' : c.endYear >= 4780 ? '早期工业时代：蒸汽远洋轮与铁路连通全球，新大陆多已被深入开发' : c.endYear >= 4450 ? '前工业时代：若有，可能已被远洋航海接触' : '远洋航海尚未出现：若有，仍与旧大陆隔绝';
        const age = G.Config.ageLabel(c.endYear), M = G.MilitarySettings;
        const yr = G.Config.CUSTOM && st.custom && st.custom.age && st.custom.age.on ? `第 ${c.endYear} 年` : `约第 ${(G.Config.AGE[a.age] || G.Config.AGE.preind).join('–')} 年`;
        const pop = st.popMode === 'range' && c.popRange ? `${(c.popRange[0] / 1e8).toFixed(1)}–${(c.popRange[1] / 1e8).toFixed(1)} 亿` : `参考 ${G.Config.ERA_RANGE[c.popIdx].join('–')} 亿`;
        const step3 = (v: any, lo: any, hi: any): any => v < lo ? ['↓', 'dn'] : v > hi ? ['↑', 'up'] : ['·', 'mid'];
        const ageTech = c.endYear >= 4780 ? ' · 已有蒸汽远洋轮船与铁路，跨洋直航全球枢纽港' : c.endYear >= 4450 ? ' · 已有火药与远洋帆船航海' : c.endYear >= 3500 ? ' · 区域商帆船航运，尚无远洋航海与火药' : c.endYear >= 2500 ? ' · 古典近海桨帆船，尚无封建契约与远洋航海' : ' · 青铜近岸桨帆艇，仅限近岸航行';
        const civ = fact('时代', '·', 'mid', age, yr + ageTech)
            + fact('人口基线', ...(step3(c.popIdx, 1, 1) as [any, any]), ['较低', '中等', '较高'][c.popIdx], pop + '，实际人口随历史演化')
            + fact('文化', ...(step3(c.cultures, 11, 17) as [any, any]), c.cultures > 17 ? '多元细碎' : c.cultures < 11 ? '大文化圈' : '中等', `${c.cultures} 个文化圈 · ${c.languages} 种语言 · ${c.religions} 个宗教`)
            + fact('国家', ...(step3(c.countries, 160, 260) as [any, any]), c.countries > 260 ? '列国林立' : c.countries < 160 ? '少数大国' : '列国并立', `约 ${c.countries} 国（其中约 ${Math.round((c.nomadShare || 0) * 100)}% 为游牧、部落等松散政体）`)
            + fact('城镇', '·', 'mid', '自动选址', '城镇数随人口与宜居面积变化');
        return `<div class="q"><h4><em>≈</em>世界总结 <small class="trend-sub">这些选择叠加出的整体倾向</small></h4><div class="trend">
      <section><h6>气候</h6>${t1}${w1}${s1}${b1}</section>
      <section><h6>地貌与群系</h6>${st.terrainInput ? fact('地形', '·', 'mid', '以导入图纸为准', `介入 ${st.terrainInput.intervention} / 100，保护规则优先`) + fact('板块', '·', 'mid', st.terrainInput.intervention > 50 ? '受图纸约束的假想构造' : '未生成') : row('冰盖苔原', sc.cold) + row('热带雨林', sc.tropic) + row('荒漠草原', sc.arid) + row('山地高原', sc.mount) + row('海岸与群岛', sc.coast) + fact('河口', '·', 'mid', tide) + fact('湖泊', ...(lakes as [any, any, any]))}</section>
      <section><h6>文明生计</h6>${st.terrainInput ? fact('分布', '·', 'mid', '由图纸地形及气候推演', '图纸未标注旧／新大陆，不按问卷随机指定') : row('游牧', sc.arid) + row('高地', sc.mount) + row('沿海航海', sc.coast) + row('农耕', -(sc.cold + sc.arid) / 2) + fact('新大陆', '·', 'mid', st.earthReference ? '美洲' : nw, contact)}</section>
      <section><h6>文明格局</h6>${civ}</section>
      ${M ? `<section><h6>军事</h6>${M.trend(st, fact)}</section>` : ''}
      ${st.magic ? `<section><h6>魔法与奥秘</h6>${G.MagicSettings.trend(st, fact)}</section>` : ''}
    </div><p class="trend-note">${st.terrainInput ? '导入图纸替代问卷中的海陆比例、极地与大陆布局；天文、气候和人文设置继续生效。' : '按所选参数（含自定义数值）粗略叠加出的倾向，用来对照各选项的提示；具体分布由种子与推演决定。'}</p></div>`;
    }
    function showTip(mark: any) {
        const hq = mark.dataset.hq, h = hq.startsWith('mil:') ? G.MilitarySettings.hintOf(hq.slice(4), mark.dataset.hv) :
            hq.startsWith('magic:') ? G.MagicSettings.hintOf(hq.slice(6), mark.dataset.hv) : G.Config.hintOf(hq, mark.dataset.hv);
        if (!h)
            return;
        if (!tipEl) {
            tipEl = document.createElement('div');
            tipEl.className = 'opt-tip';
            document.body.appendChild(tipEl);
        }
        const opt = mark.closest('.opt'), title = opt ? opt.querySelector('b').textContent : '';
        tipEl.innerHTML = `<h5>${title} · 大致影响</h5>` + h.map(([k, d, v]: any, i: any) => `<div><span class="lb">${i && h[i - 1][0] === k ? '' : k}</span><i class="ar ${ARC[d]}">${ARR[d]}</i><span class="tx">${v}</span></div>`).join('') + '<p><i class="ar up">↑</i>变多 / 变强　<i class="ar dn">↓</i>变少 / 变弱　<i class="ar mid">·</i>说明</p>';
        tipEl.classList.add('show');
        tipFor = mark;
        const r = mark.getBoundingClientRect(), tw = tipEl.offsetWidth, th = tipEl.offsetHeight, vw = innerWidth, vh = innerHeight, gap = 8;
        let x = r.right + gap, y = r.top + r.height / 2 - th / 2;
        if (x + tw > vw - 8)
            x = Math.max(8, r.left - gap - tw); // 右侧放不下就放左侧
        if (x < 8) {
            x = Math.max(8, Math.min(vw - tw - 8, r.left + r.width / 2 - tw / 2));
            y = r.bottom + gap;
            if (y + th > vh - 8)
                y = r.top - gap - th;
        }
        tipEl.style.left = x + 'px';
        tipEl.style.top = Math.max(8, Math.min(vh - th - 8, y)) + 'px';
    }
    function hideTip() { if (tipEl)
        tipEl.classList.remove('show'); tipFor = null; }
    function customBlock(st: any, q: any) {
        const fields = G.Config.CUSTOM[q.id];
        if (!fields)
            return '';
        const o = (st.custom && st.custom[q.id]) || { on: false, v: {} };
        return `<div class="extra"><label><input type="checkbox" data-cu="${q.id}" ${o.on ? 'checked' : ''}> 自定义数值</label>
      ${o.on ? fields.map((f: any) => `<label>${f.label} <input type="number" data-cq="${q.id}" data-ck="${f.key}" min="${f.min}" max="${f.max}" step="${f.step}" value="${o.v[f.key] ?? f.def}" style="width:96px"></label>`).join('') : ''}</div>`;
    }
    function extra(st: any, q: any) {
        if (q.extra === 'pop') {
            const r = G.Config.ERA_RANGE[({ A: 0, B: 1, C: 2 } as Record<string, number>)[st.a.era]];
            return `<div class="extra">承载基线方式
        <span class="seg2" data-x="popMode"><button data-v="env" class="${st.popMode === 'env' ? 'on' : ''}">按环境估算基线</button><button data-v="range" class="${st.popMode === 'range' ? 'on' : ''}">按指定基线区间</button></span>
        ${st.popMode === 'range' ? `<label>下限 <input type="number" step="0.1" data-f="popLo" value="${st.popLo ?? r[0]}" min="${r[0]}" max="${r[1]}"> 亿</label><label>上限 <input type="number" step="0.1" data-f="popHi" value="${st.popHi ?? r[1]}" min="${r[0]}" max="${r[1]}"> 亿</label>` : ''}
        <span style="width:100%;font-size:12px;color:#8b96a0">基线参数不超过本档上限（${r[1]} 亿）；实际人口会随历史演化。</span></div>`;
        }
        if (q.extra === 'climate') {
            return `<div class="extra"><label><input type="checkbox" data-c="climateCustom" ${st.climateCustom ? 'checked' : ''}> 分别调节冷热与水汽（类地基准 0 °C、1.00×）</label>
        ${st.climateCustom ? `<label>冷热偏置 <input type="range" data-f="tempBias" min="-6" max="6" step="0.1" value="${st.tempBias}"> <b>${st.tempBias > 0 ? '+' : ''}${st.tempBias} °C</b></label>
        <label>水汽倍率 <input type="range" data-f="moisture" min="0.8" max="1.2" step="0.01" value="${st.moisture}"> <b>${(+st.moisture).toFixed(2)}×</b></label>` : ''}</div>`;
        }
        return '';
    }
    const optionOrder: Record<string, string[]> = {
      radius: ['5200', '6371', '6400', '8000'],
      day: ['20', '24', '26', '32'],
      land: ['0.25', '0.29', '0.35', '0.45'],
      orbit: ['A', 'B', 'earth', 'C'],
      climate: ['E', 'D', 'A', 'B', 'C']
    };
    function summaryChoice(st: any, q: any) {
      if (st.earthReference && q.id === 'plates') return ['', '52 块实测板块', '含微板块，PB2002'];
      if (st.earthReference && q.id === 'newWorld') return ['', '美洲为新大陆', '北美洲、南美洲及其附属岛屿'];
      if (q.id === 'climate' && st.climateCustom)
        return ['', '自定义冷热与水汽', `${Number(st.tempBias) >= 0 ? '+' : ''}${Number(st.tempBias)} °C · ${Number(st.moisture).toFixed(2)}×`];
      if (st.custom?.[q.id]?.on) {
        const values = G.Config.CUSTOM[q.id].map((f: any) => Number(st.custom[q.id].v[f.key] ?? f.def));
        return ['', '自定义数值', values.join(' / ')];
      }
      return G.Config.optOf(q, st.a[q.id]) || q.o[0];
    }
    function questions(st: any, P: any) {
        let html = P.q.map((qi: any) => { const q = Q[qi];
            const options = optionOrder[q.id]?.map((value: any) => G.Config.optOf(q, value)) || q.o;
            return `<div class="q"><h4><em>${qi + 1}</em>${q.t}</h4><div class="opts">${options.map((o: any, i: any) => optBtn(st, q, o, i)).join('')}</div>${extra(st, q)}${customBlock(st, q)}</div>`; }).join('');
        if (P.military && G.MilitarySettings)
            html += G.MilitarySettings.html(st);
        if (P.military && G.Config && G.Config.POI_OPTS) {
            const p = G.Config.normalizePoi(st.poi);
            const labels = { workScale: '重大工程规模（实时影响历史）', wonderDensity: '奇观密度', wonderSurvival: '奇观与工程留存率', wonderMyth: '传说与神异度' };
            html += `<div class="poi-wiz-box"><h4>奇观与重大工程</h4><div class="poi-wiz-grid">` +
                Object.entries(labels).map(([k, title]) => `<div class="poi-wiz-item"><label>${title}</label><div class="poi-wiz-chips">` +
                    (k === 'wonderMyth' && st.magic ? '<span>魔法（随「魔法与奥秘」开启）</span>' : G.Config.POI_OPTS[k].map(([val, lab, tip]: any) => `<button type="button" class="${p[k] === val ? 'on' : ''}" data-poik="${k}" data-poiv="${val}" title="${tip}">${lab}</button>`).join('')) +
                    `</div></div>`).join('') + `</div></div>`;
        }
        if (P.magic)
            html += G.MagicSettings.html(st);
        return html;
    }
    // 问卷由按钮直接跳页，不经过表单提交。把控件的数值范围和步长同时落实到推演参数。
    function fieldValue(raw: string, min: number, max: number, step: number, fallback: number): number {
        const value = raw.trim() === '' ? NaN : Number(raw);
        if (!Number.isFinite(value)) return fallback;
        const scale = 1 / step;
        return Math.round(Math.max(min, Math.min(max, value)) * scale) / scale;
    }
    function bindQuestions(root: any, state: any, redraw: any) {
        root.addEventListener('mouseover', (e: any) => { const m = e.target.closest('.hint'); if (m && m !== tipFor)
            showTip(m); });
        root.addEventListener('mouseout', (e: any) => { const m = e.target.closest('.hint'); if (m && !m.contains(e.relatedTarget))
            hideTip(); });
        root.addEventListener('scroll', hideTip, { passive: true });
        root.addEventListener('click', (e: any) => {
            const st = state();
            const m = e.target.closest('.hint');
            if (m) {
                e.preventDefault();
                e.stopPropagation();
                showTip(m);
                return;
            } // 点标记只看说明，不改选项
            if (e.target.closest('[data-magic-species]')) {
                onLibClose(() => {
                    if ($('wizard').hidden && !root.isConnected) return;
                    try {
                        st.slibs = G.SpeciesLib.snapshot(!!st.magic);
                        st.resourceLib = G.ResourceLib.snapshot();
                    } catch (err: unknown) {
                        alert('物种或资源库配置冲突：' + (err instanceof Error ? err.message : String(err)));
                    }
                    redraw();
                });
                G.SpeciesLib.show();
                return;
            }
            if (G.MagicSettings.click(e.target, st) || (G.MilitarySettings && G.MilitarySettings.click(e.target, st))) {
                redraw();
                return;
            }
            const pb = e.target.closest('[data-poik]');
            if (pb) {
                st.poi = G.Config.normalizePoi(st.poi);
                st.poi[pb.dataset.poik] = pb.dataset.poiv;
                redraw();
                return;
            }
            const o = e.target.closest('[data-q]');
            if (o) {
                st.a[o.dataset.q] = o.dataset.v;
                if (st.custom?.[o.dataset.q])
                  delete st.custom[o.dataset.q];
                if (o.dataset.q === 'climate')
                  st.climateCustom = false;
                if (o.dataset.q === 'era' && st.popMode === 'range') {
                    const r = G.Config.ERA_RANGE[({ A: 0, B: 1, C: 2 } as Record<string, number>)[st.a.era] ?? 1];
                    const lo = Number.isFinite(+st.popLo) && st.popLo !== null && st.popLo !== '' ? Math.max(r[0], Math.min(r[1], +st.popLo)) : r[0];
                    const hi = Number.isFinite(+st.popHi) && st.popHi !== null && st.popHi !== '' ? Math.max(lo, Math.min(r[1], +st.popHi)) : r[1];
                    st.popLo = lo;
                    st.popHi = hi;
                }
                redraw();
                return;
            }
            const sg = e.target.closest('.seg2 button');
            if (sg) {
                const k = sg.parentElement.dataset.x;
                st[k] = k === 'res' ? +sg.dataset.v : sg.dataset.v;
                if (k === 'popMode' && st.popMode === 'range') {
                    const r = G.Config.ERA_RANGE[({ A: 0, B: 1, C: 2 } as Record<string, number>)[st.a.era] ?? 1];
                    if (st.popLo == null || st.popLo === '' || !Number.isFinite(+st.popLo)) st.popLo = r[0];
                    if (st.popHi == null || st.popHi === '' || !Number.isFinite(+st.popHi)) st.popHi = r[1];
                }
                redraw();
                return;
            }
        });
        root.addEventListener('change', (e: any) => {
            const t = e.target, st = state();
            if (G.MagicSettings.change(t, st)) {
                redraw();
                return;
            }
            if (t.dataset.milcu || t.dataset.military) {
                if (G.MilitarySettings.change(t, st))
                    redraw();
                return;
            }
            if (t.dataset.cu) {
                st.custom = st.custom || {};
                const q = t.dataset.cu, fields = G.Config.CUSTOM[q];
                const o = st.custom[q] || { on: false, v: {} };
                if (t.checked && !Object.keys(o.v).length) {
                  const c = G.Config.toCfg(st);
                  const selected: any = {
                    solarConstantWm2: c.flux, radiusKm: c.radius, rotationPeriodHours: c.day,
                    orbitalPeriodDays: c.yearDays, axialTiltDegrees: c.tilt, landPercent: Math.round(c.land * 100),
                    plateCount: c.plates, tectonicActivity: +((c.activity - 0.55) / 1.3).toFixed(2),
                    moonCount: c.moons === 'one' ? 1 : c.moons === 'many' ? 3 : 0
                  };
                  for (const field of fields)
                    o.v[field.key] = selected[field.key] ?? field.def;
                }
                o.on = t.checked;
                st.custom[q] = o;
                redraw();
                return;
            }
            if (t.dataset.cq) {
                const o = st.custom[t.dataset.cq];
                const f = G.Config.CUSTOM[t.dataset.cq].find((x: { key: string }) => x.key === t.dataset.ck);
                if (!o || !f) return;
                const v = fieldValue(t.value, f.min, f.max, f.step, f.def);
                o.v[t.dataset.ck] = v;
                t.value = String(v);
                return;
            }
            if (t.dataset.c) {
                if (t.dataset.c === 'climateCustom' && t.checked)
                  [st.tempBias, st.moisture] = G.Config.CLIMATE[st.a.climate];
                st[t.dataset.c] = t.checked;
                redraw();
            }
            else if (t.dataset.f) {
                if (t.dataset.f === 'seed') {
                    const parsed = parseInt(String(t.value ?? '').trim(), 10);
                    const clamped = Number.isFinite(parsed)
                        ? Math.max(-2147483648, Math.min(2147483647, Math.trunc(parsed)))
                        : 0;
                    st.seed = clamped;
                    t.value = String(clamped);
                } else if (t.dataset.f === 'popLo' || t.dataset.f === 'popHi') {
                    const r = G.Config.ERA_RANGE[({ A: 0, B: 1, C: 2 } as Record<string, number>)[st.a.era] ?? 1];
                    const fallback = t.dataset.f === 'popLo' ? r[0] : r[1];
                    const clamped = fieldValue(t.value, r[0], r[1], 0.1, fallback);
                    st[t.dataset.f] = clamped;
                    t.value = String(clamped);
                    const curLo = Number.isFinite(Number(st.popLo)) ? Number(st.popLo) : r[0];
                    const curHi = Number.isFinite(Number(st.popHi)) ? Number(st.popHi) : r[1];
                    if (t.dataset.f === 'popLo' && curLo > curHi) {
                        st.popHi = curLo;
                        const hiInput = root.querySelector('input[data-f="popHi"]') as HTMLInputElement | null;
                        if (hiInput) hiInput.value = String(curLo);
                    } else if (t.dataset.f === 'popHi' && curHi < curLo) {
                        st.popLo = curHi;
                        const loInput = root.querySelector('input[data-f="popLo"]') as HTMLInputElement | null;
                        if (loInput) loInput.value = String(curHi);
                    }
                } else {
                    st[t.dataset.f] = t.value;
                }
                if (t.type === 'range')
                    redraw();
            }
        });
        root.addEventListener('input', (e: any) => { const t = e.target, st = state(); if (t.type === 'range' && t.dataset.f) {
            st[t.dataset.f] = +t.value;
            t.nextElementSibling.textContent = t.dataset.f === 'tempBias' ? `${t.value > 0 ? '+' : ''}${t.value} °C` : `${(+t.value).toFixed(2)}×`;
        } });
    }
    function editEarth(root: any, state: any) {
        const fixed = new Set(['north', 'south', 'radius', 'plates', 'land', 'structure', 'coast', 'interior', 'lakes']);
        const climate = Q.findIndex((q: any) => q.id === 'climate');
        const q = [climate, ...Q.map((_: any, i: any) => i).filter((i: any) => i !== climate && !fixed.has(Q[i].id))];
        const redraw = () => { root.innerHTML = questions(state, { q, military: true, magic: true }); };
        bindQuestions(root, () => state, redraw);
        redraw();
    }
    function editCivilization(root: any, state: any) {
        const page = PAGES.find((p: any) => p.military);
        const redraw = () => { root.innerHTML = questions(state, { ...page, magic: true }); };
        bindQuestions(root, () => state, redraw);
        redraw();
    }
    function draw() {
        const sourceStep = page < 0;
        $('wizard').classList.toggle('source-step', sourceStep);
        $('wizSteps').hidden = sourceStep;
        $('wizDots').hidden = sourceStep;
        $('wizRandom').hidden = sourceStep;
        $('wizPrev').hidden = page === -2;
        $('wizNext').hidden = page === -2;
        $('wizPrev').disabled = false;
        $('wizPrev').textContent = page <= 0 ? '返回选择' : '上一步';
        $('wizTitle').textContent = page === -2 ? '创建世界' : page === -1 ? '上传世界地图' : '自定义你的世界';
        if (page === BLANK_SIZE) {
            hideTip();
            const radius = Q.find((q: any) => q.id === 'radius'), grid = G.Config.gridOf(blankState);
            const magicOpen = $('wizBody').querySelector('#blankMagic')?.open;
            $('wizTitle').textContent = '选择世界大小';
            $('wizSub').textContent = '确定星球半径和网格后，从空白海洋开始绘制。';
            $('wizBody').innerHTML = nameBlock() + `<div class="q"><h4 id="blankSizeLabel">星球大小</h4><div class="opts" role="group" aria-labelledby="blankSizeLabel">${radius.o.map(([value, name, detail]: any) => `<button type="button" class="opt${blankState.a.radius === value ? ' on' : ''}" data-q="radius" data-v="${value}" aria-pressed="${blankState.a.radius === value}"><b>${esc(name)}</b><small>${esc(detail)}</small></button>`).join('')}</div></div>
        <div class="q"><h4><label for="blankGrid">绘图网格</label></h4><div class="extra"><select id="blankGrid"><option value="">随星球大小</option>${G.Config.GRID_WIDTHS.map((w: any) => `<option value="${w}" ${blankState.res === w ? 'selected' : ''}>${w} × ${w / 2}</option>`).join('')}</select>
          <span class="gridinfo" aria-live="polite">${grid.W} × ${grid.H} 格 · 赤道每格约 ${grid.km.toFixed(1)} 公里</span></div></div>
            <details id="blankMagic" ${magicOpen?'open':''}><summary>魔法与地貌 · ${blankState.magic?'已开启':'关闭'}</summary>${G.MagicSettings.html(blankState)}</details>`;
            $('wizNext').textContent = '进入空世界';
            return;
        }
        if (sourceStep) {
            hideTip();
            $('wizSub').textContent = page === -2 ? '交给程序生成、用自己的图纸，或者亲手创作。' : '上传图片后，可以继续设置世界，也可以直接编辑。';
            $('wizBody').innerHTML = page === -2
                ? '<div class="world-source-options"><button class="opt src-card" data-world-source="procedural"><span class="src-art proc has-img"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="22"/><path d="M14 26c8 4 14-6 22-2s10 10 16 8M12 40c10-3 14 4 24 1s12-8 18-6"/><circle cx="48" cy="14" r="4"/></svg></span><b>程序生成</b><small>调整星球、大陆、气候与文明，也可以加入魔法元素，再推演地形、历史与城市。</small><em>推荐 · 从零开始</em></button><button class="opt src-card" data-world-source="upload"><span class="src-art up has-img"><svg viewBox="0 0 64 64"><rect x="10" y="14" width="44" height="34" rx="4"/><path d="M10 40l12-12 10 9 8-6 14 11"/><path d="M32 6v14M26 12l6-6 6 6"/></svg></span><b>上传世界地图</b><small>用你画好的地图或高度图。自动识别海陆、估算高程，再接着设定气候、种族与文明。</small><em>保留你的大陆轮廓</em></button><button class="opt src-card src-mini" data-world-source="blank"><span class="src-art2 blank"></span><b>空世界</b><small>一片汪洋。从画第一块大陆开始，所有内容都由你来画，没画的部分可以随时自动补全。</small><em>从空白画布开始</em></button></div>'
                : nameBlock() + `<div class="extra"><label><input type="checkbox" data-geography-only ${geographyOnly ? 'checked' : ''}> 仅导入地理</label></div>` + G.MapImport.html(st);
            if (page === -1)
                G.MapImport.bind($('wizBody'), st);
            $('wizNext').textContent = geographyOnly ? '进入编辑' : '继续设置世界';
            return;
        }
        const P = PAGES[page];
        $('wizSteps').innerHTML = PAGES.map((p: any, i: any) => `<button data-p="${i}" class="${i === page ? 'on' : ''} ${i < page ? 'done' : ''}"><i>${i < page ? '✓' : i + 1}</i><span><b>${p.t}</b><small>${p.final ? '总览倾向 · 开始推演' : p.magic ? (st.magic ? '已开启 · M1–M10' : '可选 · 已关闭') : p.q.map((qi: any) => qi + 1).join('、') + (p.military && G.MilitarySettings ? `、${G.MilitarySettings.first}–${G.MilitarySettings.first + G.MilitarySettings.count - 1}` : '') + ' 题'}</small></span></button>`).join('') + `<div class="wiz-steps-note">新世界预选类地天文与海陆条件。在世界总结中可查看温度和水汽相对地球的偏移。</div>`;
        let html = (page === 0 && !mapMode ? nameBlock() : '') + questions(st, P);
        if (P.final) {
            let speciesCount = 0, resourceCount = 0, policy = '';
            try {
                html += trends(st);
                const species = resumeWorld && st.slibs ? st.slibs : G.SpeciesLib.snapshot(!!st.magic);
                const resources = resumeWorld && st.resourceLib ? st.resourceLib : G.ResourceLib.snapshot();
                const active = G.Config.worldLibraries({ slibs: species, resourceLib: resources, magic: st.magic });
                speciesCount = active.speciesLibraries.length;
                resourceCount = active.resourceLibraries.length;
                if (!st.magic && (speciesCount < species.libraries.length || resourceCount < resources.libraries.length))
                    policy = '本世界未开启魔法，已排除魔法造物及其专属产物。';
            } catch (error) {
                // 失败后修改设置时，保留总结页与修正入口，避免步骤条和正文停在不同页面。
                html += `<p class="mi-msg bad" role="alert">${esc(error instanceof Error ? error.message : String(error))}</p>`;
            }
            html += `<div class="q"><h4><em>▧</em>地图来源</h4><p>${st.terrainInput ? esc((st.terrainInput.source?.asset || st.terrainInput.asset).name) + ' · 介入 ' + st.terrainInput.intervention + ' / 100' : '按生成设置推演海陆与地形'}</p><button type="button" class="btn ghost" data-act="map-source">${st.terrainInput ? '修改上传图纸' : '改用上传地图'}</button><p data-map-message role="status"></p></div>`;
            html += `<div class="q"><h4><em>⚙</em>推演参数</h4><div class="extra" style="margin-top:0">
        <label>种子 <input class="seedin" style="width:130px" data-f="seed" value="${st.seed}"></label>
        <button class="btn ghost" data-act="dice" style="height:32px;font-size:12px">换个种子</button>
        <span class="gridinfo">网格 ${(g => `${g.W}×${g.H} · 每格约 ${g.km.toFixed(1)} km`)(G.Config.gridOf(st))}<small>由星球大小决定</small></span>
      </div>
      <div class="wz-libs">
        <button type="button" data-act="libs"><b>文化库</b><span>已选 ${G.Home ? G.Home.selectedCount() : ''} 个</span><small>人名、地名、国号与制度，按文明生计大类匹配</small></button>
        <button type="button" data-act="rlibs"><b>宗教库</b><span>已选 ${G.RelLib ? G.RelLib.selectedCount() : ''} 个</span><small>按发源地文明匹配；类型与传播方式影响推演</small></button>
        <button type="button" data-act="slibs"><b>物种库</b><span>本世界 ${speciesCount} 种</span><small>分类、文化与初始信仰</small></button>
        <button type="button" data-act="resources"><b>资源库</b><span>本世界 ${resourceCount} 种</span><small>物品、产地与生物来源</small></button>
      </div>
      ${policy ? '<p role="status">' + esc(policy) + '</p>' : ''}
      <h5 class="wz-sumtitle">设定一览 <small>点任意一项回到那一步修改</small></h5><div class="summary">${Q.map((q: any, i: any) => { const o = summaryChoice(st, q); return `<button type="button" data-p="${PAGES.findIndex((pg: any) => pg.q.includes(i))}"><span>${i + 1}. ${q.t}</span><b>${o[1]}</b>${o[2] && o[2].length < 18 ? `<small>${o[2]}</small>` : ''}</button>`; }).join('')}${G.MilitarySettings ? G.MilitarySettings.summary(st).map((m: any) => `<button type="button" data-p="${PAGES.findIndex((pg: any) => pg.military)}"><span>${m.n}. ${m.t}</span><b>${m.b}</b><small>${m.s}</small></button>`).join('') : ''}
      ${G.MagicSettings.summary(st).map((m: any) => `<button type="button" data-p="${PAGES.findIndex((pg: any) => pg.magic)}"><span>${m.n}. ${m.t}</span><b>${m.b}</b>${m.s ? `<small>${m.s}</small>` : ''}</button>`).join('')}</div></div>`;
        }
        hideTip();
        $('wizBody').innerHTML = html;
        $('wizNext').textContent = P.final ? '开始推演' : page === PAGES.length - 2 ? '查看世界总结' : '下一步';
        $('wizSub').textContent = `第 ${page + 1} / ${PAGES.length} 步 · ${P.t}`;
        $('wizDots').innerHTML = `<span class="wz-prog"><i style="width:${(page + 1) / PAGES.length * 100}%"></i></span>`;
    }
    document.addEventListener('DOMContentLoaded', () => {
        $('wizBody').addEventListener('mapinputchanged', (e: CustomEvent<{ source?: string }>) => { if (e.detail?.source === 'procedural') {
            mapMode = false;
            geographyOnly = false;
            page = 0;
        } draw(); });
        bindQuestions($('wizBody'), () => page === BLANK_SIZE ? blankState : st, draw);
        $('wizBody').addEventListener('change', (e: any) => {
            if (e.target.matches('[data-geography-only]')) {
                geographyOnly = e.target.checked;
                $('wizNext').textContent = geographyOnly ? '进入编辑' : '继续设置世界';
                return;
            }
            if (e.target.id !== 'blankGrid')
                return;
            blankState.res = e.target.value ? Number(e.target.value) : null;
            draw();
            $('blankGrid').focus();
        });
        $('wizBody').addEventListener('input', (e: any) => { if (e.target.matches('[data-wname]'))
            st.worldName = e.target.value; });
        document.addEventListener('pointerdown', (e: any) => { if (tipFor && !e.target.closest('.hint'))
            hideTip(); });
        $('wizBody').addEventListener('click', (e: MouseEvent) => {
            if (!(e.target instanceof Element)) return;
            if (e.target.closest('[data-act="wname-dice"]')) {
                st.worldName = randomWorldName();
                const box = $('wizWorldName');
                if (box)
                    box.value = st.worldName;
                return;
            }
            const source = e.target.closest<HTMLElement>('[data-world-source]');
            if (source) {
                if (source.dataset['worldSource'] === 'blank') {
                    geographyOnly = false;
                    if (!blankState) {
                        const candidate: unknown = G.Config.defaults();
                        if (!applyModSelection(candidate)) return;
                        blankState = candidate;
                    }
                    page = BLANK_SIZE;
                    draw();
                    $('wizBody').scrollTop = 0;
                    return;
                }
                if (source.dataset['worldSource'] === 'studio') {
                    close();
                    G.Studio.startDialog();
                    return;
                }
                if (!applyModSelection(st)) return;
                // 必须在浅拷贝替换 st 之前先取消旧状态在途的图片处理 Worker，避免旧 Worker 劫持新 DOM。
                G.MapImport.cancel(st);
                mapMode = source.dataset['worldSource'] === 'upload';
                resumeWorld = false;
                st = { ...st };
                delete st.earthReference;
                delete st.humanEdit;
                delete st.rivers;
                delete st.rolls;
                delete st.soloRolls;
                if (!mapMode) {
                    geographyOnly = false;
                    delete st.terrainInput;
                    delete st.creation;
                }
                page = mapMode ? -1 : 0;
                draw();
                $('wizBody').scrollTop = 0;
                return;
            }
            if (e.target.closest('[data-act="map-source"]')) {
                mapMode = true;
                geographyOnly = false;
                page = -1;
                draw();
                $('wizBody').scrollTop = 0;
                return;
            }
            const jump = e.target.closest<HTMLElement>('.summary [data-p]');
            if (jump) {
                page = Number(jump.dataset['p']);
                draw();
                $('wizBody').scrollTop = 0;
                return;
            }
            if (e.target.closest('[data-act=dice]')) {
                st.seed = (Math.random() * 1e9) | 0;
                draw();
            }
            const library = e.target.closest('[data-act]')?.getAttribute('data-act') ?? '';
            if (['libs', 'rlibs', 'slibs', 'resources'].includes(library)) {
                onLibClose(() => {
                    if ($('wizard').hidden) return;
                    try {
                        if (resumeWorld) {
                            st.slibs = G.SpeciesLib.snapshot(!!st.magic);
                            st.resourceLib = G.ResourceLib.snapshot();
                        } else {
                            delete st.slibs;
                            delete st.resourceLib;
                        }
                    } catch (err: unknown) {
                        alert('素材库配置冲突：' + (err instanceof Error ? err.message : String(err)));
                    }
                    draw();
                });
                if (library === 'libs') G.Home.showLibrary();
                else if (library === 'rlibs') G.RelLib.show();
                else if (library === 'resources') G.ResourceLib.show();
                else G.SpeciesLib.show();
            }
        });
        $('wizSteps').addEventListener('click', (e: MouseEvent) => { const target = e.target; const b = target instanceof Element ? target.closest<HTMLElement>('button') : null; if (b) {
            page = +(b.dataset['p'] || 0);
            draw();
            $('wizBody').scrollTop = 0;
        } });
        // 页脚按钮换页后仍在原位并保有焦点。一次双击或按住 Enter 不能越过总结页直接开始推演。
        $('wizard').addEventListener('keydown', (e: KeyboardEvent) => {
            if (e.repeat && e.key === 'Enter' && e.target instanceof HTMLButtonElement) e.preventDefault();
        });
        $('wizPrev').addEventListener('click', (e: MouseEvent) => {
            if (e.detail > 1 || $('wizard').hidden) return;
            if (page === -1) G.MapImport.cancel(st);
            page = page > 0 ? page - 1 : page === 0 && mapMode ? -1 : -2;
            draw();
            $('wizBody').scrollTop = 0;
        });
        $('wizNext').addEventListener('click', async (e: MouseEvent) => {
            if (e.detail > 1 || $('wizard').hidden) return;
            const { signal } = session;
            if (page === BLANK_SIZE) {
                const name = chosenName();
                const currentBlank = blankState;
                preparing(true);
                try {
                    currentBlank.slibs = G.SpeciesLib.snapshot(!!currentBlank.magic);
                    currentBlank.resourceLib = G.ResourceLib.snapshot();
                    const payload = structuredClone(currentBlank);
                    await G.Studio.blank(payload, name, undefined, signal);
                    if (signal.aborted) return;
                    if (G.Studio.isOpen) {
                        close();
                    } else if (!$('wizard').hidden) {
                        preparing(false);
                    }
                } catch (err: unknown) {
                    if (signal.aborted) return;
                    preparing(false);
                    alert('进入空世界失败：' + (err instanceof Error ? err.message : String(err)));
                }
                return;
            }
            if (page === -1) {
                if (!G.MapImport.validateForGenerate(st, $('wizBody')))
                    return;
                if (!st.terrainInput) {
                    const msg = $('wizBody').querySelector('[data-map-message]');
                    if (msg) {
                        msg.classList.add('bad');
                        msg.textContent = '请先上传一张世界地图。';
                    }
                    return;
                }
                if (geographyOnly) {
                    const current = st, name = chosenName() || '导入的世界';
                    const active = () => !signal.aborted && current === st && !$('wizard').hidden && page === -1;
                    const status = $('wizBody').querySelector('[data-map-message]');
                    preparing(true);
                    try {
                        await G.MapImport.ensureGrid(current);
                        if (!active())
                            return;
                        if (status) {
                            status.classList.remove('bad');
                            status.textContent = '正在导入地理…';
                        }
                        const { terrainInput, ...settings } = current;
                        const terrainRaster = await G.MapImport.prepare(terrainInput);
                        if (!active())
                            return;
                        const { data } = await G.app.call('creationTerrain', { cfg: G.Config.toCfg(current), terrainRaster });
                        if (!active())
                            return;
                        await G.Studio.blank(settings, name, data, signal);
                        if (!signal.aborted && G.Studio.isOpen)
                            close();
                        else if (active() && status) {
                            status.classList.add('bad');
                            status.textContent = '未能进入编辑，请检查设置后重试。';
                        }
                    }
                    catch (error: unknown) {
                        if (active() && !(error instanceof Error && error.name === 'AbortError')) {
                            if (status) {
                                status.classList.add('bad');
                                status.textContent = error instanceof Error ? error.message : String(error);
                            }
                        }
                    }
                    finally {
                        if (!signal.aborted && current === st)
                            preparing(false);
                    }
                    return;
                }
                page = 0;
                draw();
                $('wizBody').scrollTop = 0;
                return;
            }
            if (page < 0)
                return;
            if (PAGES[page].final) {
                if (!G.MapImport.validateForGenerate(st, $('wizBody')))
                    return;
                const name = chosenName();
                if (name)
                    st.worldName = name;
                else
                    delete st.worldName;
                const current = st;
                preparing(true);
                try {
                    await G.MapImport.ensureGrid(current);
                    if (signal.aborted || current !== st || $('wizard').hidden)
                        return;
                    if (!resumeWorld) {
                        current.slibs = G.SpeciesLib.snapshot(!!current.magic);
                        current.resourceLib = G.ResourceLib.snapshot();
                    }
                    G.Config.toCfg(current);
                    if (onDone) onDone(current);
                    if (!signal.aborted) close();
                }
                catch (error: unknown) {
                    if (!signal.aborted && current === st && !(error instanceof Error && error.name === 'AbortError')) {
                        const msg = error instanceof Error && error.message ? error.message : String(error);
                        let el = $('wizBody').querySelector('[data-map-message]');
                        if (!el) {
                            el = document.createElement('p');
                            el.setAttribute('data-map-message', '');
                            el.setAttribute('role', 'alert');
                            el.className = 'mi-msg bad';
                            $('wizBody').prepend(el);
                            $('wizBody').scrollTop = 0;
                        }
                        el.classList.add('bad');
                        el.textContent = msg;
                        el.scrollIntoView?.({ block: 'nearest' });
                    }
                }
                finally {
                    if (!signal.aborted && current === st)
                        preparing(false);
                }
                return;
            }
            page++;
            draw();
            $('wizBody').scrollTop = 0;
        });
        $('wizRandom').addEventListener('click', () => { G.Config.randomize(st); page = PAGES.length - 1; draw(); $('wizBody').scrollTop = 0; });
        $('wizClose').addEventListener('click', () => { close(); if (!G.app || !G.app.data)
            G.Home.show(); });
    });
    function editMagic(root: HTMLElement, state: Record<string, unknown>, opts?: { hideSpecies?: boolean }) {
        const redraw=()=>{root.innerHTML=G.MagicSettings.html(state, opts);};
        bindQuestions(root,()=>state,redraw);
        redraw();
    }
    G.Wizard = { open, close, editCivilization, editEarth, editMagic };
})(window as unknown as WizardScope);
