/* 推演向导：星球、文明、气候与可选魔法设置。 */
interface WizardScope {
    Config: any;
    NameGen: any;
    CULTURE_LIBRARIES: any;
    MapImport: any;
    MilitarySettings: any;
    MagicSettings: any;
    SpeciesLib: any;
    Home: any;
    RelLib: any;
    Studio: any;
    MapLib?: {
        selectedCount(): number;
        list?(): Array<{ id: string; name: string }>;
        show(opts?: { selectedId?: string; allowPick?: boolean; onPick?: (tpl: { id: string; name: string }) => void; onClose?: (info: { addedId: string | null; pickedId: string | null }) => void }): void;
        mountManager?(container: Element | null, opts?: {
            mode?: 'upload' | 'manage';
            selectedId?: string;
            onSelect?: (tpl: { id: string; name: string } | null) => void;
            onUseProcedural?: (tpl: { id: string; name: string }) => void;
            onUseBlank?: (tpl: { id: string; name: string }) => void;
            onPick?: (tpl: { id: string; name: string }) => void;
        }): () => void;
        openSaveFromImport?(terrainInput: unknown, worldName?: string, radius?: string): void;
        desk?: { setEnabled(id: string, on: boolean): string };
        loadBlankGeography(settings: unknown, onStatus?: (msg: string) => void): Promise<Record<string, unknown>>;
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
    interface WizardStep {
        t: string;
        q: number[];
        military?: boolean;
        magic?: boolean;
        final?: boolean;
    }
    interface WizardPriorGeo {
        res?: unknown;
        tv?: unknown;
        sv?: unknown;
        cv?: unknown;
        a: Record<string, string>;
        custom?: Record<string, unknown>;
        climateCustom?: unknown;
        tempBias?: unknown;
        moisture?: unknown;
        magicTerrain?: boolean;
        magicPlaces?: unknown;
        rollT?: unknown;
        soloPlates?: unknown;
    }
    let blankState: any, blankPrior: WizardPriorGeo | null = null, priorGeography: WizardPriorGeo | null = null, geographyOnly = false;
    let procFixedOpen = false, blankFixedOpen = false, lastProceduralTpl = '', lastBlankTpl = '';
    let uploadTab: 'single' | 'templates' = 'single';
    let uploadSelectedTpl: { id: string; name: string } | null = null;
    let unmountMapMgr: (() => void) | null = null;
    function clearMapMgr() {
        unmountMapMgr?.();
        unmountMapMgr = null;
    }
    const TPL_KIND_NAME: Record<string, string> = { surveyed: '实测底图', heightmap: '图纸模板', procedural: '种子地形' };
    function pagesFor(st2: any): WizardStep[] {
        if (!G.Config.usesTemplate(st2))
            return PAGES;
        const locked: Set<string> = G.Config.templateFields(st2);
        const out: WizardStep[] = [];
        const extraHumanQ: number[] = [];
        for (const p of PAGES) {
            const q = p.q.filter((qi: number) => !locked.has(Q[qi].id));
            if (!p.military && !p.magic && !p.final && q.length === 1 && Q[q[0]].id === 'newWorld') {
                extraHumanQ.push(q[0]);
                continue;
            }
            if (q.length || p.military || p.magic || p.final)
                out.push({ ...p, q: q.slice() });
        }
        if (extraHumanQ.length) {
            const hum = out.find(p => p.military) || out[0];
            if (hum) {
                hum.q.push(...extraHumanQ);
                hum.t = '文明、军事与人文';
            }
        }
        return out;
    }
    function templateDiffersFromLive(stateObj: unknown, id: string): boolean {
        if (!id) return false;
        const live = G.Config.getTemplate(id);
        const curTpl = G.Config.templateOf(stateObj);
        if (!live || !curTpl || live.builtin) return false;
        return JSON.stringify(G.Config.templateSnapshot(curTpl)) !== JSON.stringify(G.Config.templateSnapshot(live));
    }
    function setProceduralTemplate(tplId: string) {
        const cur = st.mapTemplate || '';
        const next = tplId || '';
        if (cur === next && !templateDiffersFromLive(st, next))
            return;
        if (next) {
            if (!cur) {
                priorGeography = {
                    res: st.res,
                    tv: st.tv,
                    sv: st.sv,
                    cv: st.cv,
                    a: { ...st.a },
                    custom: JSON.parse(JSON.stringify(st.custom || {})),
                    climateCustom: st.climateCustom,
                    tempBias: st.tempBias,
                    moisture: st.moisture,
                    magicTerrain: st.magic?.terrain,
                    magicPlaces: st.magic?.places ? JSON.parse(JSON.stringify(st.magic.places)) : undefined,
                    rollT: st.rolls?.t,
                    soloPlates: st.soloRolls?.plates
                };
            }
            delete st.templateId;
            delete st.terrainInput;
            delete st.rivers;
            delete st.mapTemplateMeta;
            G.Config.applyTemplate(st, next);
            lastProceduralTpl = next;
            procFixedOpen = true;
        }
        else {
            G.Config.applyTemplate(st, null);
            procFixedOpen = false;
            if (priorGeography) {
                st.res = priorGeography.res;
                st.tv = priorGeography.tv;
                st.sv = priorGeography.sv;
                st.cv = priorGeography.cv;
                for (const k of [...G.Config.GEO_KEYS, 'newWorld']) {
                    if (k in priorGeography.a)
                        st.a[k] = priorGeography.a[k];
                    if (priorGeography.custom?.[k])
                        (st.custom ||= {})[k] = priorGeography.custom[k];
                    else if (st.custom)
                        delete st.custom[k];
                }
                st.climateCustom = priorGeography.climateCustom;
                st.tempBias = priorGeography.tempBias;
                st.moisture = priorGeography.moisture;
                if (priorGeography.rollT)
                    (st.rolls ||= {}).t = priorGeography.rollT;
                if (priorGeography.soloPlates)
                    (st.soloRolls ||= {}).plates = priorGeography.soloPlates;
                if (st.magic) {
                    st.magic.terrain = priorGeography.magicTerrain ?? true;
                    if (priorGeography.magicPlaces)
                        st.magic.places = priorGeography.magicPlaces;
                }
                priorGeography = null;
            }
        }
        page = 0;
    }
    function setBlankTemplate(tplId: string) {
        const cur = blankState.mapTemplate || '';
        const next = tplId || '';
        if (cur === next && !templateDiffersFromLive(blankState, next))
            return;
        if (next) {
            if (!cur) {
                blankPrior = {
                    a: { ...blankState.a },
                    custom: JSON.parse(JSON.stringify(blankState.custom || {})),
                    climateCustom: blankState.climateCustom,
                    tempBias: blankState.tempBias,
                    moisture: blankState.moisture,
                    res: blankState.res,
                    tv: blankState.tv,
                    sv: blankState.sv,
                    cv: blankState.cv,
                    magicTerrain: blankState.magic?.terrain,
                    magicPlaces: blankState.magic?.places ? JSON.parse(JSON.stringify(blankState.magic.places)) : undefined
                };
            }
            delete blankState.templateId;
            delete blankState.terrainInput;
            delete blankState.rivers;
            delete blankState.mapTemplateMeta;
            G.Config.applyTemplate(blankState, next);
            lastBlankTpl = next;
            blankFixedOpen = true;
        }
        else {
            G.Config.applyTemplate(blankState, null);
            blankFixedOpen = false;
            if (blankPrior) {
                for (const k of [...G.Config.GEO_KEYS, 'newWorld']) {
                    if (k in blankPrior.a)
                        blankState.a[k] = blankPrior.a[k];
                    if (blankPrior.custom?.[k])
                        (blankState.custom ||= {})[k] = blankPrior.custom[k];
                    else if (blankState.custom)
                        delete blankState.custom[k];
                }
                blankState.climateCustom = blankPrior.climateCustom;
                blankState.tempBias = blankPrior.tempBias;
                blankState.moisture = blankPrior.moisture;
                blankState.res = blankPrior.res;
                blankState.tv = blankPrior.tv;
                blankState.sv = blankPrior.sv;
                blankState.cv = blankPrior.cv;
                if (blankState.magic) {
                    blankState.magic.terrain = blankPrior.magicTerrain ?? true;
                    if (blankPrior.magicPlaces)
                        blankState.magic.places = blankPrior.magicPlaces;
                }
                blankPrior = null;
            }
        }
    }
    function pickDefaultTemplate(remembered: string): string {
        const enabled: Array<{ id: string }> = G.Config.enabledTemplates();
        if (!enabled.length) return '';
        if (remembered && enabled.some(t => t.id === remembered)) return remembered;
        return enabled[0].id;
    }
    function templateBlock(st2: any, isBlank: boolean) {
        const tpl = G.Config.templateOf(st2);
        const cur = tpl ? tpl.id : '';
        const fixedOn = isBlank ? blankFixedOpen || !!cur : procFixedOpen || !!cur;
        const templates: Array<{ id: string; name: string; kind: string; res: number; desc?: string; thumb?: string; terrainSeed?: number; terrainInput?: { intervention?: number } }> = G.Config.enabledTemplates();
        const grid = G.Config.gridOf(st2);
        const lockedItems = tpl ? Q.filter((q: { id: string }) => Object.hasOwn(tpl.fixed, q.id)).map((q: { id: string; t: string }) => {
            const o = summaryChoice(st2, q);
            return `<div class="tpl-lock-item"><span>${esc(q.t)}</span><b>${esc(o[1])}</b></div>`;
        }).join('') : '';
        const kindDesc = !tpl ? '' : tpl.kind === 'surveyed' ? '52 块实测板块与完整实测山河湖海' : tpl.kind === 'heightmap' ? `固定高度图底图（算法介入 ${Number(tpl.terrainInput?.intervention ?? 0)}/100）` : `固定程序地形（地形种子 ${Number(tpl.terrainSeed ?? 0)}）`;
        const lockedSummary = !tpl ? '' : isBlank
            ? `<div class="tpl-lock-note"><b>已按「${esc(tpl.name)}」模板锁定全部地理选项</b><span>星球半径 ${esc(st2.a.radius)} 公里 · 固定网格 ${grid.W} × ${grid.H}（赤道每格约 ${grid.km.toFixed(1)} 公里）· ${esc(kindDesc)}已固定。进入空世界后地理图层不可修改，文明、语言、宗教、国家、省份与城市可自由绘制或自动补全。</span></div>`
            : `<details class="tpl-locked-details"><summary><span>已按「${esc(tpl.name)}」模板锁定 ${Object.keys(tpl.fixed).length} 项地理与自然参数（网格 ${grid.W} × ${grid.H} · 只读）</span><small>展开查看</small></summary><div class="tpl-lock-grid">${lockedItems}</div></details>`;
        const drawer = !fixedOn ? '' : `<div class="tpl-drawer" role="region" aria-label="已导入的固定地图模板">
      <div class="tpl-drawer-head">
        <span>选择固定地图模板 <small>共 ${templates.length} 个可用</small></span>
        <button type="button" class="btn ghost tpl-manage-btn" data-act="maplib">＋ 导入 / 管理地图模板</button>
      </div>
      ${templates.length ? `<div class="tpl-pick-grid">${templates.map(t => {
            const on = cur === t.id;
            return `<button type="button" class="tpl-pick-card${on ? ' on' : ''}" aria-pressed="${on}" data-map-template="${esc(t.id)}">
          <div class="tpl-pick-media">${t.thumb ? `<img class="tpl-pick-thumb" src="${esc(t.thumb)}" alt="">` : `<div class="tpl-pick-ph">${esc(TPL_KIND_NAME[t.kind] || '固定地图')}</div>`}${on ? `<span class="tpl-pick-check">✓ 已选</span>` : ''}</div>
          <div class="tpl-pick-info">
            <div class="tpl-pick-title"><b>${esc(t.name)}</b><span class="tpl-pick-badge">${esc(TPL_KIND_NAME[t.kind] || '地图')} · ${t.res}×${t.res / 2}</span></div>
            <small>${esc(t.desc || (t.kind === 'procedural' ? `锁定地形种子 ${t.terrainSeed}` : '锁定全部地理与自然选项'))}</small>
          </div>
        </button>`;
        }).join('')}</div>` : `<div class="tpl-empty"><span>当前没有已启用的地图模板。</span><button type="button" class="btn ghost" data-act="maplib">打开地图模板库导入或启用</button></div>`}
      ${lockedSummary}
    </div>`;
        return `<div class="q tpl-box"><h4><em>🗺</em>固定地图模板 <small class="trend-sub">选择固定模板后，地理相关选项按模板全部锁定，人文选项仍可正常编辑</small></h4>
      <div class="opts tpl-opts" role="group" aria-label="是否使用固定地图模板">
        <button type="button" class="opt tpl-mode${!fixedOn ? ' on' : ''}" aria-pressed="${!fixedOn}" data-tpl-mode="none">
          <span class="k">A</span>
          <b>不使用模板</b>
          <small>${isBlank ? '从空白海洋开始，自由设定星球大小与绘图网格并亲手绘制大陆、山脉与水系。' : '开放全部星球、大陆、板块与气候参数，由程序按设定推演全新的星球地形。'}</small>
        </button>
        <button type="button" class="opt tpl-mode${fixedOn ? ' on' : ''}" aria-pressed="${fixedOn}" aria-expanded="${fixedOn}" data-tpl-mode="fixed">
          <span class="k">B</span>
          <b>固定模板${tpl ? ` · ${esc(tpl.name)}` : ''}<i class="tpl-mode-cnt">${templates.length} 个可选</i></b>
          <small>点选后展开地球及已导入的全部固定地图模板，自由选择底图并锁定地理参数。</small>
        </button>
      </div>${drawer}</div>`;
    }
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
            if (G.Config.usesTemplate(candidate)) {
                G.Config.pinTemplateGeography(candidate);
            }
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
        selectMods = chooseMods;
        clearMapMgr();
        G.MapImport.cancel(st);
        blankState = null;
        blankPrior = null;
        priorGeography = null;
        geographyOnly = false;
        uploadTab = 'single';
        uploadSelectedTpl = null;
        st = JSON.parse(JSON.stringify(state));
        const enabledIds = new Set<string>(G.Config.enabledTemplates().map((t: { id: string }) => t.id));
        if (st.mapTemplate && (!G.Config.getTemplate(st.mapTemplate) || !enabledIds.has(st.mapTemplate))) {
            G.Config.applyTemplate(st, null);
        }
        else if (!resume && st.mapTemplate) {
            delete st.templateId;
            G.Config.applyTemplate(st, st.mapTemplate);
        }
        procFixedOpen = G.Config.usesTemplate(st);
        blankFixedOpen = false;
        if (procFixedOpen) lastProceduralTpl = st.mapTemplate;
        onDone = done;
        page = resume ? 0 : -2;
        mapMode = !!st.terrainInput && !G.Config.usesTemplate(st);
        if (!resume || typeof st.worldName !== 'string')
            st.worldName = randomWorldName(); // 新建时先随机一个；“修改设置”回来时保留刚才的名字
        preparing(false);
        $('wizClose').hidden = false;
        $('wizard').hidden = false;
        draw();
    }
    function close() { clearMapMgr(); G.MapImport.cancel(st); preparing(false); hideTip(); $('wizard').hidden = true; }
    function optBtn(st: any, q: any, o: any, i: number) {
        const on = st.a[q.id] === o[0] && !st.custom?.[q.id]?.on && !(q.id === 'climate' && st.climateCustom);
        const h = G.Config.hintOf(q.id, o[0]);
        return `<button class="opt${on ? ' on' : ''}${h ? ' has-hint' : ''}" aria-pressed="${on}" data-q="${q.id}" data-v="${o[0]}"><span class="k">${'ABCDE'[i]}</span><b>${o[1]}</b>${o[2] ? `<small>${o[2]}</small>` : ''}${h ? `<span class="hint" data-hq="${q.id}" data-hv="${o[0]}" role="note" aria-label="大致影响">i</span>` : ''}</button>`;
    }
    // 选项影响提示：悬浮（触屏点按）灰色小标记显示，浮层挂在 body 上，避免被滚动区裁切
    let tipEl: any = null, tipFor: any = null;
    const ARR: Record<string, string> = { '+': '↑', '-': '↓', '·': '·' }, ARC: Record<string, string> = { '+': 'up', '-': 'dn', '·': 'mid' };
    // 最后一步的整体倾向：用实际推演参数（含自定义数值）粗略叠加。温度、水汽、季节等是参数直接给出的量；
    // 其余各项是按推演机制给每个参数打的方向分，只代表倾向，具体分布由种子与推演决定。
    function trends(st: any) {
        const c = G.Config.toCfg(st), a = st.a, cl = (v: number, m: number) => Math.max(-m, Math.min(m, v));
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
        const lv = (v: number): [string, string, string] => v >= 1.6 ? ['↑↑', 'up', '明显偏多'] : v >= 0.6 ? ['↑', 'up', '偏多'] : v <= -1.6 ? ['↓↓', 'dn', '明显偏少'] : v <= -0.6 ? ['↓', 'dn', '偏少'] : ['·', 'mid', '接近类地'];
        const row = (k: string, v: number, note?: string) => { const [ar, cls, t] = lv(v); return `<div><span>${k}</span><i class="ar ${cls}">${ar}</i><b>${t}</b>${note ? `<small>${note}</small>` : ''}</div>`; };
        const fact = (k: string, ar: string, cls: string, t: string, note?: string) => `<div><span>${esc(k)}</span><i class="ar ${esc(cls)}">${esc(ar)}</i><b>${esc(t)}</b>${note ? `<small>${esc(note)}</small>` : ''}</div>`;
        const t1 = Math.abs(dT) < 1 ? fact('温度', '·', 'mid', '接近类地', `约 ${dT >= 0 ? '+' : '−'}${Math.abs(dT).toFixed(1)} °C`) : fact('温度', dT > 0 ? (dT >= 4 ? '↑↑' : '↑') : (dT <= -4 ? '↓↓' : '↓'), dT > 0 ? 'up' : 'dn', dT > 0 ? '整体偏热' : '整体偏冷', `约 ${dT > 0 ? '+' : '−'}${Math.abs(dT).toFixed(1)} °C（恒星 + 气候调节）`);
        const w1 = Math.abs(m - 1) < 0.03 ? fact('水汽', '·', 'mid', '接近类地', `${m.toFixed(2)}×`) : fact('水汽', m > 1 ? '↑' : '↓', m > 1 ? 'up' : 'dn', m > 1 ? '偏湿润' : '偏干燥', `相对类地水汽 ${m.toFixed(2)}×`);
        const s1 = c.tilt < 15 ? fact('季节', '↓', 'dn', '四季平缓', `轴倾角 ${c.tilt}°`) : c.tilt > 24 ? fact('季节', '↑', 'up', '季节强烈', `轴倾角 ${c.tilt}°`) : fact('季节', '·', 'mid', '接近类地', `轴倾角 ${c.tilt}°${ring ? ' · 星环让低纬冬季更冷' : ''}`);
        const hE = Math.max(18, Math.min(42, 30 + (c.day - 24) * 4 / 6));
        const b1 = fact('风带', '·', 'mid', `副热带高压约 ${hE.toFixed(0)}°`, (c.retro ? '自转逆行：' : '') + (c.retro ? '东西两岸气候对调' : '与地球同向') + (a.spin === 'random' ? '（随机，本种子结果）' : ''));
        const tide = ({ one: '潮滩湿地多、三角洲少', many: '潮滩与三角洲都有', none: '三角洲多、无潮滩', ring: '三角洲多、潮滩少' } as Record<string, string>)[c.moons] || '';
        const lakes: [string, string, string] = c.lakeFactor < 0.8 ? ['↓', 'dn', '湖泊偏少'] : c.lakeFactor > 1.5 ? ['↑', 'up', '湖泊偏多'] : ['·', 'mid', '接近类地'];
        const nw = c.newWorld === true ? '有' : c.newWorld === false ? '无' : '随机';
        const contact = c.newWorld === false ? '' : c.endYear >= 4780 ? '早期工业时代：蒸汽远洋轮与铁路连通全球，新大陆多已被深入开发' : c.endYear >= 4450 ? '前工业时代：若有，可能已被远洋航海接触' : '远洋航海尚未出现：若有，仍与旧大陆隔绝';
        const age = G.Config.ageLabel(c.endYear), M = G.MilitarySettings;
        const yr = G.Config.CUSTOM && st.custom && st.custom.age && st.custom.age.on ? `第 ${c.endYear} 年` : `约第 ${(G.Config.AGE[a.age] || G.Config.AGE.preind).join('–')} 年`;
        const pop = st.popMode === 'range' && c.popRange ? `${(c.popRange[0] / 1e8).toFixed(1)}–${(c.popRange[1] / 1e8).toFixed(1)} 亿` : `参考 ${G.Config.ERA_RANGE[c.popIdx].join('–')} 亿`;
        const step3 = (v: number, lo: number, hi: number): [string, string] => v < lo ? ['↓', 'dn'] : v > hi ? ['↑', 'up'] : ['·', 'mid'];
        const ageTech = c.endYear >= 4780 ? ' · 已有蒸汽远洋轮船与铁路，跨洋直航全球枢纽港' : c.endYear >= 4450 ? ' · 已有火药与远洋帆船航海' : c.endYear >= 3500 ? ' · 区域商帆船航运，尚无远洋航海与火药' : c.endYear >= 2500 ? ' · 古典近海桨帆船，尚无封建契约与远洋航海' : ' · 青铜近岸桨帆艇，仅限近岸航行';
        const civ = fact('时代', '·', 'mid', age, yr + ageTech)
            + fact('人口基线', ...step3(c.popIdx, 1, 1), ['较低', '中等', '较高'][c.popIdx], pop + '，实际人口随历史演化')
            + fact('文化', ...step3(c.cultures, 11, 17), c.cultures > 17 ? '多元细碎' : c.cultures < 11 ? '大文化圈' : '中等', `${c.cultures} 个文化圈 · ${c.languages} 种语言 · ${c.religions} 个宗教`)
            + fact('国家', ...step3(c.countries, 160, 260), c.countries > 260 ? '列国林立' : c.countries < 160 ? '少数大国' : '列国并立', `约 ${c.countries} 国（其中约 ${Math.round((c.nomadShare || 0) * 100)}% 为游牧、部落等松散政体）`)
            + fact('城镇', '·', 'mid', '自动选址', '城镇数随人口与宜居面积变化');
        const geoSection = (() => {
            const tpl2 = G.Config.templateOf(st);
            if (tpl2) {
                const intVal = Number(tpl2.terrainInput?.intervention ?? 0);
                const baseDesc = tpl2.kind === 'surveyed' ? '海岸、高程与河湖水系按实测底图锁定' : tpl2.kind === 'heightmap' ? `固定高度图底图（算法介入 ${intVal} / 100）` : `锁定地形种子 ${Number(tpl2.terrainSeed ?? 0)} 与原始地质设置`;
                const plateVal = tpl2.kind === 'surveyed' ? '52 块实测板块' : tpl2.kind === 'heightmap' ? (intVal > 50 ? '受图纸约束的假想构造' : '依固定图纸地形') : '模板固定板块';
                return fact('底图', '·', 'mid', tpl2.label || tpl2.name, baseDesc) + fact('板块', '·', 'mid', plateVal, tpl2.kind === 'surveyed' ? '含微板块，PB2002' : '不可单独重摇') + row('冰盖苔原', sc.cold) + row('热带雨林', sc.tropic);
            }
            return st.terrainInput ? fact('地形', '·', 'mid', '以导入图纸为准', `介入 ${Number(st.terrainInput.intervention)} / 100，保护规则优先`) + fact('板块', '·', 'mid', Number(st.terrainInput.intervention) > 50 ? '受图纸约束的假想构造' : '未生成') : row('冰盖苔原', sc.cold) + row('热带雨林', sc.tropic) + row('荒漠草原', sc.arid) + row('山地高原', sc.mount) + row('海岸与群岛', sc.coast) + fact('河口', '·', 'mid', tide) + fact('湖泊', ...lakes);
        })();
        return `<div class="q"><h4><em>≈</em>世界总结 <small class="trend-sub">这些选择叠加出的整体倾向</small></h4><div class="trend">
      <section><h6>气候</h6>${t1}${w1}${s1}${b1}</section>
      <section><h6>地貌与群系</h6>${geoSection}</section>
      <section><h6>文明生计</h6>${G.Config.usesTemplate(st) ? fact('分布', '·', 'mid', '按模板地形推演', '由固定山河气候与人文设置共同决定') + fact('新大陆', '·', 'mid', G.Config.usesAmericas(st) ? (a.newWorld === 'random' ? '随机' : c.newWorld ? '美洲' : '无') : nw, G.Config.usesAmericas(st) ? (a.newWorld === 'random' ? '由种子决定美洲是否晚接触' : c.newWorld ? contact.replace('若有，', '') : '所有大陆同属旧世界') : '已按地图模板设定') : st.terrainInput ? fact('分布', '·', 'mid', '由图纸地形及气候推演', '图纸未标注旧／新大陆，不按问卷随机指定') : row('游牧', sc.arid) + row('高地', sc.mount) + row('沿海航海', sc.coast) + row('农耕', -(sc.cold + sc.arid) / 2) + fact('新大陆', '·', 'mid', st.earthReference ? '美洲' : nw, contact)}</section>
      <section><h6>文明格局</h6>${civ}</section>
      ${M ? `<section><h6>军事</h6>${M.trend(st, fact)}</section>` : ''}
      ${st.magic ? `<section><h6>魔法与奥秘</h6>${G.MagicSettings.trend(st, fact)}</section>` : ''}
    </div><p class="trend-note">${G.Config.usesTemplate(st) ? '已选择固定地图模板：地理参数全部锁定，更换种子仅改变人文与历史推演结果，另存为独立新世界。' : st.terrainInput ? '导入图纸替代问卷中的海陆比例、极地与大陆布局；天文、气候和人文设置继续生效。' : '按所选参数（含自定义数值）粗略叠加出的倾向，用来对照各选项的提示；具体分布由种子与推演决定。'}</p></div>`;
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
      if (G.Config.usesAmericas(st) && !st.earthReference && q.id === 'newWorld') {
        if (st.a.newWorld === 'random') return ['', '随机', '由种子决定'];
        return ['', st.a.newWorld === 'yes' ? '美洲为新大陆' : '没有新大陆', '仅影响文明接触'];
      }
      if (G.Config.usesSurveyed(st) && q.id === 'plates') return ['', '52 块实测板块', '含微板块，PB2002'];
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
        let html = P.q.map((qi: number) => {
            const q = Q[qi];
            const americas = G.Config.usesAmericas(st) && !st.earthReference && q.id === 'newWorld';
            const options = americas
                ? [['yes', '美洲为新大陆', '文明较晚跨洋接触'], ['no', '没有新大陆', '所有大陆同属旧世界'], ['random', '随机', '由种子决定']]
                : optionOrder[q.id]?.map((value: string) => G.Config.optOf(q, value)) || q.o;
            return `<div class="q"><h4><em>${qi + 1}</em>${americas ? '是否将美洲视作新大陆' : q.t}</h4><div class="opts">${options.map((o: any, i: number) => optBtn(st, q, o, i)).join('')}</div>${extra(st, q)}${customBlock(st, q)}</div>`;
        }).join('');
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
                window.addEventListener('library-close', () => {
                    st.slibs=G.SpeciesLib.snapshot();
                    redraw();
                }, {once:true});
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
                let v = +t.value;
                const f = G.Config.CUSTOM[t.dataset.cq].find((x: any) => x.key === t.dataset.ck);
                v = Math.max(f.min, Math.min(f.max, isFinite(v) ? v : f.def));
                o.v[t.dataset.ck] = v;
                t.value = v;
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
                    st.seed = parseInt(t.value, 10) || 0;
                } else if (t.dataset.f === 'popLo' || t.dataset.f === 'popHi') {
                    const r = G.Config.ERA_RANGE[({ A: 0, B: 1, C: 2 } as Record<string, number>)[st.a.era] ?? 1];
                    const parsed = Number(t.value);
                    const fallback = t.dataset.f === 'popLo' ? r[0] : r[1];
                    const clamped = Number.isFinite(parsed) ? Math.max(r[0], Math.min(r[1], parsed)) : fallback;
                    st[t.dataset.f] = clamped;
                    t.value = String(clamped);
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
        const page2 = PAGES.find((p: any) => p.military);
        const redraw = () => {
            const q = G.Config.usesAmericas(state) && !state.earthReference && !page2.q.includes(17) ? [...page2.q, 17] : page2.q;
            root.innerHTML = questions(state, { ...page2, q, magic: true });
        };
        bindQuestions(root, () => state, redraw);
        redraw();
    }
    function syncUploadTabMeta() {
        const cntEl = $('wizTplTabCnt');
        if (cntEl) {
            const total = G.MapLib?.list ? G.MapLib.list().length : G.Config.listTemplates().length;
            const enabled = G.MapLib ? G.MapLib.selectedCount() : G.Config.enabledTemplates().length;
            cntEl.textContent = `${enabled}/${total}`;
        }
        if (page === -1 && uploadTab === 'templates') {
            const nextBtn = $('wizNext');
            if (nextBtn) {
                nextBtn.disabled = !uploadSelectedTpl;
                nextBtn.textContent = uploadSelectedTpl ? `使用「${uploadSelectedTpl.name}」继续设置` : '请先选择地图模板';
            }
        }
    }
    function useUploadTemplate(tplId: string, target: 'procedural' | 'blank') {
        const enabled: Array<{ id: string }> = G.Config.enabledTemplates();
        if (!enabled.some(t => t.id === tplId) && G.MapLib?.desk) {
            const err = G.MapLib.desk.setEnabled(tplId, true);
            if (err) {
                const t = $('toast');
                if (t) { t.textContent = err; t.hidden = false; }
                else if (typeof alert === 'function') alert(err);
                return;
            }
        }
        if (target === 'blank') {
            if (!blankState) {
                const candidate: unknown = G.Config.defaults();
                if (!applyModSelection(candidate)) return;
                blankState = candidate;
            }
            setBlankTemplate(tplId);
            page = BLANK_SIZE;
            draw();
            $('wizBody').scrollTop = 0;
            return;
        }
        G.MapImport.cancel(st);
        delete st.terrainInput;
        mapMode = false;
        setProceduralTemplate(tplId);
        page = 0;
        draw();
        $('wizBody').scrollTop = 0;
    }
    function draw() {
        clearMapMgr();
        const sourceStep = page < 0;
        const tpl = st ? G.Config.templateOf(st) : null;
        $('wizard').classList.toggle('source-step', sourceStep);
        $('wizard').classList.toggle('tpl-mgr-step', page === -1 && uploadTab === 'templates');
        $('wizSteps').hidden = sourceStep;
        $('wizDots').hidden = sourceStep;
        $('wizRandom').hidden = sourceStep;
        $('wizRandom').textContent = tpl ? '随机人文设置' : '全部随机';
        $('wizPrev').hidden = page === -2;
        $('wizNext').hidden = page === -2;
        $('wizPrev').disabled = false;
        $('wizNext').disabled = false;
        $('wizPrev').textContent = page <= 0 ? '返回选择' : '上一步';
        $('wizTitle').textContent = page === -2 ? '创建世界' : page === -1 ? '上传世界地图' : tpl ? `${tpl.name}模板 · 自定义人文世界` : '自定义你的世界';
        if (page === BLANK_SIZE) {
            hideTip();
            const radius = Q.find((q: any) => q.id === 'radius'), grid = G.Config.gridOf(blankState);
            const magicOpen = $('wizBody').querySelector('#blankMagic')?.open;
            const blankTpl = G.Config.templateOf(blankState);
            $('wizTitle').textContent = blankTpl ? `空世界 · ${blankTpl.name}模板` : '创建空世界';
            $('wizSub').textContent = blankTpl ? '地理与板块已按模板全部锁定，进入后直接绘制和编辑人文内容。' : '选择固定地图模板，或确定星球半径与网格后从空白海洋开始绘制。';
            const sizeControls = blankTpl ? '' : `<div class="q"><h4 id="blankSizeLabel">星球大小</h4><div class="opts" role="group" aria-labelledby="blankSizeLabel">${radius.o.map(([value, name, detail]: string[]) => `<button type="button" class="opt${blankState.a.radius === value ? ' on' : ''}" data-q="radius" data-v="${value}" aria-pressed="${blankState.a.radius === value}"><b>${esc(name)}</b><small>${esc(detail)}</small></button>`).join('')}</div></div>
        <div class="q"><h4><label for="blankGrid">绘图网格</label></h4><div class="extra"><select id="blankGrid"><option value="">随星球大小</option>${G.Config.GRID_WIDTHS.map((w: number) => `<option value="${w}" ${blankState.res === w ? 'selected' : ''}>${w} × ${w / 2}</option>`).join('')}</select>
          <span class="gridinfo" aria-live="polite">${grid.W} × ${grid.H} 格 · 赤道每格约 ${grid.km.toFixed(1)} 公里</span></div></div>`;
            $('wizBody').innerHTML = nameBlock() + templateBlock(blankState, true) + `<p data-map-message role="status" aria-live="polite"></p>` + sizeControls + `<details id="blankMagic" ${magicOpen ? 'open' : ''}><summary>魔法与奥秘 · ${blankState.magic ? (blankTpl ? '已开启（地形已锁定）' : '已开启') : '关闭'}</summary>${G.MagicSettings.html(blankState)}</details>`;
            $('wizNext').textContent = blankTpl ? `进入空世界（${blankTpl.name}模板）` : '进入空世界';
            return;
        }
        if (sourceStep) {
            hideTip();
            if (page === -2) {
                $('wizSub').textContent = '交给程序生成、选用固定地图模板、上传图纸，或者进入空世界亲手创作。';
                $('wizBody').innerHTML = '<div class="world-source-options"><button class="opt src-card" data-world-source="procedural"><span class="src-art proc has-img"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="22"/><path d="M14 26c8 4 14-6 22-2s10 10 16 8M12 40c10-3 14 4 24 1s12-8 18-6"/><circle cx="48" cy="14" r="4"/></svg></span><b>程序生成</b><small>随机生成星球或选用固定地图模板（如地球），自定义文明、军事、魔法，再推演历史与城市。</small><em>推荐 · 支持固定地图模板</em></button><button class="opt src-card" data-world-source="upload"><span class="src-art up has-img"><svg viewBox="0 0 64 64"><rect x="10" y="14" width="44" height="34" rx="4"/><path d="M10 40l12-12 10 9 8-6 14 11"/><path d="M32 6v14M26 12l6-6 6 6"/></svg></span><b>上传世界地图</b><small>单次上传地图图片或高度图，或导入与管理可复用的固定地图模板（图片 / 模板包 / 本机世界提取）。</small><em>单次底图 · 模板库管理</em></button><button class="opt src-card src-mini" data-world-source="blank"><span class="src-art2 blank"></span><b>空世界</b><small>从空白海洋画起，或直接选用地球等固定地图模板锁定山河，亲手绘制文明、国家与城市。</small><em>空白画布 · 支持固定地图模板</em></button></div>';
                $('wizNext').textContent = '继续设置世界';
                return;
            }
            const totalTpl = G.MapLib?.list ? G.MapLib.list().length : G.Config.listTemplates().length;
            const enabledTpl = G.MapLib ? G.MapLib.selectedCount() : G.Config.enabledTemplates().length;
            const tabsHtml = `<div class="mu-tabs" role="tablist" aria-label="上传世界地图方式">
              <button type="button" role="tab" aria-selected="${uploadTab === 'single'}" data-upload-tab="single"><b>单次上传底图</b><small>上传一次图纸，生成或编辑当前世界</small></button>
              <button type="button" role="tab" aria-selected="${uploadTab === 'templates'}" data-upload-tab="templates"><b>固定地图模板库 <i class="mu-tab-cnt" id="wizTplTabCnt">${enabledTpl}/${totalTpl}</i></b><small>浏览、启停、编辑、导入/导出或直接选用可复用底图</small></button>
            </div>`;
            if (uploadTab === 'templates') {
                $('wizSub').textContent = '管理固定地图模板（浏览、启停、编辑、导入图片/模板包/本机世界与导出），或直接选用模板创建世界。';
                $('wizBody').innerHTML = tabsHtml + '<div id="wizMapMgr"></div>';
                if (G.MapLib?.mountManager) {
                    unmountMapMgr = G.MapLib.mountManager($('wizMapMgr'), {
                        mode: 'upload',
                        selectedId: uploadSelectedTpl?.id || lastProceduralTpl || '',
                        onSelect: tpl => {
                            uploadSelectedTpl = tpl ? { id: tpl.id, name: tpl.name } : null;
                            syncUploadTabMeta();
                        },
                        onUseProcedural: tpl => useUploadTemplate(tpl.id, 'procedural'),
                        onUseBlank: tpl => useUploadTemplate(tpl.id, 'blank')
                    });
                }
                syncUploadTabMeta();
                return;
            }
            $('wizSub').textContent = '上传单次底图后，可以继续设置世界，也可以直接编辑；或切到「固定地图模板库」管理可复用底图。';
            $('wizBody').innerHTML = tabsHtml + nameBlock() + `<div class="extra mu-single-opts"><label><input type="checkbox" data-geography-only ${geographyOnly ? 'checked' : ''}> 仅导入地理</label><button type="button" class="btn ghost mu-save-tpl" data-act="save-upload-tpl" ${st.terrainInput ? '' : 'hidden'}>存为固定地图模板</button></div>` + G.MapImport.html(st);
            G.MapImport.bind($('wizBody'), st);
            $('wizNext').textContent = geographyOnly ? '进入编辑' : '继续设置世界';
            return;
        }
        const steps = pagesFor(st);
        if (page >= steps.length)
            page = steps.length - 1;
        const P = steps[page];
        const lockedSet: Set<string> = G.Config.templateFields(st);
        $('wizSteps').innerHTML = steps.map((p, i: number) => `<button data-p="${i}" class="${i === page ? 'on' : ''} ${i < page ? 'done' : ''}"><i>${i < page ? '✓' : i + 1}</i><span><b>${p.t}</b><small>${p.final ? '总览倾向 · 开始推演' : p.magic ? (st.magic ? (tpl ? '已开启 · 地形已锁定' : '已开启 · M1–M10') : '可选 · 已关闭') : p.q.map((qi: number) => qi + 1).join('、') + (p.military && G.MilitarySettings ? `、${G.MilitarySettings.first}–${G.MilitarySettings.first + G.MilitarySettings.count - 1}` : '') + ' 题'}</small></span></button>`).join('') + `<div class="wiz-steps-note">${tpl ? `已启用「${esc(tpl.name)}」固定地图模板：全部地理参数已锁定（网格 ${tpl.res}×${tpl.res / 2}），可在第 1 步更换模板。` : '新世界预选类地天文与海陆条件。在世界总结中可查看温度和水汽相对地球的偏移。'}</div>`;
        let html = (page === 0 && !mapMode ? nameBlock() + templateBlock(st, false) : '') + questions(st, P);
        if (P.final) {
            html += trends(st);
            html += tpl
                ? `<div class="q"><h4><em>▧</em>地图来源</h4><p>固定地图模板：<b>${esc(tpl.label || tpl.name)}</b>（地理参数已全部锁定）</p><div class="extra" style="margin-top:6px"><button type="button" class="btn ghost" data-act="tpl-settings">更换地图模板</button><button type="button" class="btn ghost" data-act="map-source">改用上传地图</button></div><p data-map-message role="status"></p></div>`
                : `<div class="q"><h4><em>▧</em>地图来源</h4><p>${st.terrainInput ? esc((st.terrainInput.source?.asset || st.terrainInput.asset).name) + ' · 介入 ' + Number(st.terrainInput.intervention) + ' / 100' : '按生成设置推演海陆与地形'}</p><div class="extra" style="margin-top:6px"><button type="button" class="btn ghost" data-act="tpl-settings">选用固定地图模板</button><button type="button" class="btn ghost" data-act="map-source">${st.terrainInput ? '修改上传图纸' : '改用上传地图'}</button></div><p data-map-message role="status"></p></div>`;
            html += `<div class="q"><h4><em>⚙</em>推演参数</h4><div class="extra" style="margin-top:0">
        <label>种子 <input class="seedin" style="width:130px" data-f="seed" value="${st.seed}"></label>
        <button class="btn ghost" data-act="dice" style="height:32px;font-size:12px">换个种子</button>
        <span class="gridinfo">网格 ${(g => `${g.W}×${g.H} · 每格约 ${g.km.toFixed(1)} km`)(G.Config.gridOf(st))}<small>${tpl ? '由地图模板锁定' : '由星球大小决定'}</small></span>
      </div>
      <div class="wz-libs">
        <button type="button" data-act="libs"><b>文化库</b><span>已选 ${G.Home ? G.Home.selectedCount() : ''} 个</span><small>人名、地名、国号与制度，按文明生计大类匹配</small></button>
        <button type="button" data-act="rlibs"><b>宗教库</b><span>已选 ${G.RelLib ? G.RelLib.selectedCount() : ''} 个</span><small>按发源地文明匹配；类型与传播方式影响推演</small></button>
        <button type="button" data-act="slibs"><b>种族库</b><span>已选 ${G.SpeciesLib ? G.SpeciesLib.selectedCount() : 0} 个</span><small>体质、寿命与天赋词条</small></button>
      </div>
      <h5 class="wz-sumtitle">设定一览 <small>${tpl ? '人文项点击可跳回修改；地理项已按模板锁定' : '点任意一项回到那一步修改'}</small></h5><div class="summary">${Q.map((q: any, i: number) => {
                const o = summaryChoice(st, q);
                if (lockedSet.has(q.id)) {
                    return `<button type="button" class="is-locked" disabled title="已按固定地图模板锁定"><span>${i + 1}. ${q.t}</span><b>${o[1]}</b><small>模板锁定</small></button>`;
                }
                return `<button type="button" data-p="${steps.findIndex(pg => pg.q.includes(i))}"><span>${i + 1}. ${q.t}</span><b>${o[1]}</b>${o[2] && o[2].length < 18 ? `<small>${o[2]}</small>` : ''}</button>`;
            }).join('')}${G.MilitarySettings ? G.MilitarySettings.summary(st).map((m: any) => `<button type="button" data-p="${steps.findIndex(pg => pg.military)}"><span>${m.n}. ${m.t}</span><b>${m.b}</b><small>${m.s}</small></button>`).join('') : ''}
      ${G.MagicSettings.summary(st).map((m: any) => `<button type="button" data-p="${steps.findIndex(pg => pg.magic)}"><span>${m.n}. ${m.t}</span><b>${m.b}</b>${m.s ? `<small>${m.s}</small>` : ''}</button>`).join('')}</div></div>`;
        }
        hideTip();
        $('wizBody').innerHTML = html;
        $('wizNext').textContent = P.final ? '开始推演' : page === steps.length - 2 ? '查看世界总结' : '下一步';
        $('wizSub').textContent = `第 ${page + 1} / ${steps.length} 步 · ${P.t}`;
        $('wizDots').innerHTML = `<span class="wz-prog"><i style="width:${(page + 1) / steps.length * 100}%"></i></span>`;
    }
    document.addEventListener('DOMContentLoaded', () => {
        $('wizBody').addEventListener('mapinputchanged', (e: any) => { if (e.detail?.source === 'procedural') {
            mapMode = false;
            page = 0;
        } draw(); });
        $('wizBody').addEventListener('mapinputstate', (e: Event) => {
            const detail = (e as CustomEvent<{ hasInput?: boolean; pending?: boolean }>).detail;
            const saveBtn = $('wizBody')?.querySelector('[data-act="save-upload-tpl"]') as HTMLElement | null;
            if (saveBtn) saveBtn.hidden = !detail?.hasInput || !!detail?.pending;
        });
        if (typeof window.addEventListener === 'function') {
            window.addEventListener('maplib-change', (ev: Event) => {
                const detail = (ev as CustomEvent<{ addedId?: string }>).detail;
                if (detail?.addedId) {
                    const added = G.Config.getTemplate(detail.addedId);
                    if (added) uploadSelectedTpl = { id: added.id, name: added.name };
                }
                if (!$('wizard')?.hidden && page === -1) syncUploadTabMeta();
            });
        }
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
            const modeBtn = e.target.closest<HTMLElement>('[data-tpl-mode]');
            if (modeBtn) {
                const mode = modeBtn.dataset['tplMode'];
                if (page === BLANK_SIZE) {
                    if (mode === 'none') {
                        blankFixedOpen = false;
                        setBlankTemplate('');
                    }
                    else {
                        blankFixedOpen = true;
                        if (!G.Config.usesTemplate(blankState)) {
                            const pick = pickDefaultTemplate(lastBlankTpl);
                            if (pick) setBlankTemplate(pick);
                        }
                    }
                }
                else {
                    if (mode === 'none') {
                        procFixedOpen = false;
                        setProceduralTemplate('');
                    }
                    else {
                        procFixedOpen = true;
                        if (!G.Config.usesTemplate(st)) {
                            const pick = pickDefaultTemplate(lastProceduralTpl);
                            if (pick) setProceduralTemplate(pick);
                        }
                    }
                }
                draw();
                return;
            }
            const tplBtn = e.target.closest<HTMLElement>('[data-map-template]');
            if (tplBtn) {
                const tplId = tplBtn.dataset['mapTemplate'] || '';
                if (page === BLANK_SIZE)
                    setBlankTemplate(tplId);
                else
                    setProceduralTemplate(tplId);
                draw();
                return;
            }
            const upTab = e.target.closest<HTMLElement>('[data-upload-tab]');
            if (upTab) {
                const nextTab = upTab.dataset['uploadTab'] === 'templates' ? 'templates' : 'single';
                if (nextTab !== uploadTab) {
                    if (uploadTab === 'single') G.MapImport.cancel(st);
                    uploadTab = nextTab;
                    draw();
                    $('wizBody').scrollTop = 0;
                }
                return;
            }
            if (e.target.closest('[data-act="save-upload-tpl"]')) {
                if (!st?.terrainInput || !G.MapImport.validateForGenerate(st, $('wizBody'))) return;
                G.MapLib?.openSaveFromImport?.(st.terrainInput, chosenName(), st.a?.radius || '6400');
                return;
            }
            if (e.target.closest('[data-act="maplib"]')) {
                let addedId: string | null = null;
                let finished = false;
                const onMapChange = (ev: Event) => {
                    const detail = (ev as CustomEvent<{ addedId?: string }>).detail;
                    if (detail?.addedId) addedId = detail.addedId;
                };
                const finish = (info?: { addedId?: string | null; pickedId?: string | null }) => {
                    if (finished) return;
                    finished = true;
                    window.removeEventListener('maplib-change', onMapChange);
                    window.removeEventListener('maplib-close', onMapClose);
                    const targetId = info?.pickedId || info?.addedId || addedId;
                    const enabled: Array<{ id: string }> = G.Config.enabledTemplates();
                    if (page === BLANK_SIZE && blankState) {
                        if (targetId && blankFixedOpen && enabled.some(t => t.id === targetId))
                            setBlankTemplate(targetId);
                        else if (blankState.mapTemplate && !enabled.some(t => t.id === blankState.mapTemplate))
                            setBlankTemplate(blankFixedOpen ? pickDefaultTemplate('') : '');
                        else if (blankState.mapTemplate && G.Config.getTemplate(blankState.mapTemplate))
                            G.Config.applyTemplate(blankState, blankState.mapTemplate);
                    }
                    else if (st) {
                        if (targetId && procFixedOpen && enabled.some(t => t.id === targetId))
                            setProceduralTemplate(targetId);
                        else if (st.mapTemplate && !enabled.some(t => t.id === st.mapTemplate))
                            setProceduralTemplate(procFixedOpen ? pickDefaultTemplate('') : '');
                        else if (st.mapTemplate && G.Config.getTemplate(st.mapTemplate))
                            G.Config.applyTemplate(st, st.mapTemplate);
                    }
                    draw();
                };
                const onMapClose = (ev: Event) => {
                    const detail = (ev as CustomEvent<{ addedId?: string | null; pickedId?: string | null }>).detail;
                    finish(detail);
                };
                window.addEventListener('maplib-change', onMapChange);
                window.addEventListener('maplib-close', onMapClose, { once: true });
                const curId = page === BLANK_SIZE ? (blankState?.mapTemplate || '') : (st?.mapTemplate || '');
                G.MapLib?.show({ selectedId: curId, allowPick: true, onClose: finish });
                return;
            }
            const source = e.target.closest<HTMLElement>('[data-world-source]');
            if (source) {
                if (source.dataset['worldSource'] === 'blank') {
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
                mapMode = source.dataset['worldSource'] === 'upload';
                if (mapMode) {
                    uploadTab = 'single';
                    setProceduralTemplate('');
                }
                else {
                    G.MapImport.cancel(st);
                    st = { ...st };
                    delete st.terrainInput;
                    delete st.creation;
                }
                page = mapMode ? -1 : 0;
                draw();
                $('wizBody').scrollTop = 0;
                return;
            }
            if (e.target.closest('[data-act="tpl-settings"]')) {
                if (mapMode) {
                    G.MapImport.cancel(st);
                    delete st.terrainInput;
                    mapMode = false;
                }
                page = 0;
                draw();
                $('wizBody').scrollTop = 0;
                return;
            }
            if (e.target.closest('[data-act="map-source"]')) {
                uploadTab = 'single';
                setProceduralTemplate('');
                mapMode = true;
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
            if (e.target.closest('[data-act=libs]')) {
                G.Home.showLibrary();
            }
            if (e.target.closest('[data-act=rlibs]')) {
                G.RelLib.show();
            }
            if (e.target.closest('[data-act=slibs]')) {
                window.addEventListener('library-close', () => {
                    st.slibs=G.SpeciesLib.snapshot();
                    draw();
                }, {once:true});
                G.SpeciesLib.show();
            }
        });
        $('wizSteps').addEventListener('click', (e: any) => { const b = e.target.closest('button'); if (b) {
            page = +b.dataset.p;
            draw();
            $('wizBody').scrollTop = 0;
        } });
        $('wizPrev').addEventListener('click', () => { page = page > 0 ? page - 1 : page === 0 && mapMode ? -1 : -2; draw(); $('wizBody').scrollTop = 0; });
        $('wizNext').addEventListener('click', async () => {
            if (page === BLANK_SIZE) {
                const name = chosenName(), settings = blankState;
                if (G.Config.usesTemplate(settings)) {
                    if ($('wizBody').inert)
                        return;
                    const active = () => settings === blankState && !$('wizard').hidden && page === BLANK_SIZE;
                    const status = $('wizBody').querySelector('[data-map-message]');
                    preparing(true);
                    if (status)
                        status.textContent = '正在校验并载入地图模板底图…';
                    try {
                        const geo = await G.MapLib!.loadBlankGeography(settings, (msg: string) => {
                            if (active() && status) status.textContent = msg;
                        });
                        if (!active())
                            return;
                        await G.Studio.blank(settings, name, { ...geo, active });
                        if (settings === blankState && G.Studio.isOpen)
                            close();
                    }
                    catch (error: unknown) {
                        if (active() && status)
                            status.textContent = '模板载入失败：' + (error instanceof Error ? error.message : String(error));
                    }
                    finally {
                        if (settings === blankState)
                            preparing(false);
                    }
                    return;
                }
                close();
                G.Studio.blank(settings, name);
                return;
            }
            if (page === -1) {
                if (uploadTab === 'templates') {
                    if (!uploadSelectedTpl) return;
                    useUploadTemplate(uploadSelectedTpl.id, 'procedural');
                    return;
                }
                if (!G.MapImport.validateForGenerate(st, $('wizBody')))
                    return;
                if (!st.terrainInput) {
                    $('wizBody').querySelector('[data-map-message]').textContent = '请先上传一张世界地图。';
                    return;
                }
                if (geographyOnly) {
                    const current = st, name = chosenName() || '导入的世界';
                    const active = () => current === st && !$('wizard').hidden && page === -1;
                    const status = $('wizBody').querySelector('[data-map-message]');
                    preparing(true);
                    try {
                        await G.MapImport.ensureGrid(current);
                        if (!active())
                            return;
                        status.textContent = '正在导入地理…';
                        const { terrainInput, ...settings } = current;
                        const terrainRaster = await G.MapImport.prepare(terrainInput);
                        if (!active())
                            return;
                        const { data } = await G.app.call('creationTerrain', { cfg: G.Config.toCfg(current), terrainRaster });
                        if (!active())
                            return;
                        G.Studio.blank(settings, name, data);
                        close();
                    }
                    catch (error: any) {
                        if (active() && error.name !== 'AbortError')
                            status.textContent = error.message;
                    }
                    finally {
                        if (current === st)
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
            const steps = pagesFor(st);
            if (steps[page].final) {
                if (!G.MapImport.validateForGenerate(st, $('wizBody')))
                    return;
                if (G.Config.usesTemplate(st))
                    G.Config.pinTemplateGeography(st);
                const name = chosenName();
                if (name)
                    st.worldName = name;
                else
                    delete st.worldName;
                const current = st;
                preparing(true);
                try {
                    if (!G.Config.usesTemplate(current))
                        await G.MapImport.ensureGrid(current);
                    if (current !== st || $('wizard').hidden)
                        return;
                    close();
                    onDone && onDone(current);
                }
                catch (error: any) {
                    if (current === st && error.name !== 'AbortError') {
                        const el = $('wizBody').querySelector('[data-map-message]');
                        if (el)
                            el.textContent = error.message;
                    }
                }
                finally {
                    if (current === st)
                        preparing(false);
                }
                return;
            }
            page++;
            draw();
            $('wizBody').scrollTop = 0;
        });
        $('wizRandom').addEventListener('click', () => { G.Config.randomize(st); page = pagesFor(st).length - 1; draw(); $('wizBody').scrollTop = 0; });
        $('wizClose').addEventListener('click', () => { close(); if (!G.app || !G.app.data)
            G.Home.show(); });
    });
    function editMagic(root: any,state: any) {
        const redraw=()=>{root.innerHTML=G.MagicSettings.html(state);};
        bindQuestions(root,()=>state,redraw);
        redraw();
    }
    G.Wizard = { open, close, editCivilization, editEarth, editMagic };
})(window as unknown as WizardScope);
