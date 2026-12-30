/* 魔法是可选设定，关闭时不向世界写入任何新字段。 */
interface MagicSettingsScope {
    DataNaturals: any;
    SpeciesLib: {snapshot(): {libraries: PlanetSpecies[]}};
    HumanRules: any;
    MagicSettings: any;
    [key: string]: any;
}

(function (G: MagicSettingsScope) {
    'use strict';
    const winds = [
        ['炽焰之风', '#f27245'], ['潮汐之风', '#27c2dc'], ['苍穹之风', '#92d9ff'], ['磐石之风', '#d69b54'],
        ['翠生之风', '#53ce8e'], ['霜寂之风', '#e1f5ff'], ['辉光之风', '#ffda61'], ['幽影之风', '#ad86ee']
    ];
    function schoolsFor(system: string) {
        if (system === 'ether') return [{ name: '以太', color: '#91dacf' }];
        if (system === 'four') return ['火', '水', '气', '地'].map((name, i) => ({ name: name + '之风', color: winds[i][1] }));
        return winds.map(([name, color]) => ({ name, color }));
    }
    function defaults(): any {
        return {
            enabled: true, intensity: 1, source: 'ley', system: 'eight', schools: schoolsFor('eight'),
            flow: 'tide', society: 1, danger: 1, era: 0, terrain: true, ancient: 'rare', cave:false, seabed:false, aquatic:false, nodes: 24, density: 0.5, storms: 0.35, seed: 0
        };
    }
    // 每项为实际参数、短标题、选项说明、详细影响。
    const questions: any = [
        ['intensity', '魔力浓度', [
            [0.55, '稀薄', '低魔 · 0.55 倍', '魔法师较少，主要集中在魔源附近。'],
            [1, '适中', '中魔 · 1 倍', '这是基准浓度。人口相近、传授方式相同时，魔力充足的地方通常有更多魔法师。'],
            [1.55, '充沛', '高魔 · 1.55 倍', '当地魔力增强。同样多的居民中，能成为魔法师的人通常更多。'],
            [2.4, '狂潮', '高魔 · 2.4 倍', '强风带覆盖更广。即使远离魔源，城镇也更容易聚集魔法师。']
        ]],
        ['source', '魔力源头', [
            ['ley', '地脉', '山脊与板块边缘', '魔源更常沿构造带出现，随山系分布。'],
            ['poles', '两极裂隙', '南北两极', '魔源向两极聚集。'],
            ['north', '北极裂隙', '北半球高纬', '魔源向北极一侧集中。'],
            ['south', '南极裂隙', '南半球高纬', '魔源向南极一侧集中。'],
            ['sky', '天体', '卫星与星环', '天体条件影响魔力分布。开启特殊地貌后，还可能出现星陨坑。'],
            ['scattered', '散布魔源', '陆海各处', '魔源不偏向山系或极地，可以出现在远洋。'],
            ['random', '随机', '按种子确定', '由魔法种子选定源头，同一组设定可重现。']
        ]],
        ['system', '魔法之风体系', [
            ['ether', '单一以太', '一道风', '只追踪总体强弱和流向。'],
            ['four', '四元素', '火、水、气、地', '将相近的自然力量合并为四系。'],
            ['eight', '八风', '八种自然力量', '火山易生炽焰，冰原盛行霜寂，森林滋养翠生。'],
            ['custom', '自定义', '命名与配色', '可设 1 至 8 种风。地图和图例使用你指定的名字与颜色。']
        ]],
        ['flow', '风的形态', [
            ['steady', '平稳灵脉', '流向平缓', '适合观察魔源之间的长期流动。'],
            ['tide', '季节潮汐', '四季涨落', '在「魔法之风」专题中切换季节，查看不同地区的涨落。'],
            ['storm', '狂暴风暴', '局地激流', '风暴扰动流场，局部风向变化更剧烈。']
        ]],
        ['society', '魔法与文明', [
            [0, '稀有秘传', '少数人掌握', '只有少数城镇会出现施法者聚居的街区。'],
            [1, '学院体制', '集中传授', '人口稠密的城市更有条件设立魔法学院。'],
            [2, '日常普及', '融入城镇生活', '更多聚落能利用身边的魔力。'],
            [3, '魔法神权', '崇奉魔源', '汇聚灵脉的地点可能成为朝圣之地。']
        ]],
        ['danger', '魔域与危险', [
            [0, '宁静', '避开魔灾', '降低危险魔域对定居的影响。'],
            [1, '少量魔域', '险地零星', '只有少数地区容易形成危险魔域。'],
            [2, '多处魔域', '险地增多', '危险魔域更常出现，影响聚落选址。'],
            [3, '魔灾遍地', '险地广布', '更大范围的聚落需要应对魔灾。']
        ]],
        ['era', '魔法纪元走向', [
            [0, '稳定', '魔力长存', '魔力随岁月推移大致保持稳定。'],
            [1, '逐渐衰退', '古强今弱', '古老的魔法文明可能留下更多遗迹。'],
            [2, '正在复苏', '古弱今强', '后期兴起的城镇更有机会利用魔法。'],
            [3, '曾有大灾变', '魔潮冲击', '强烈的魔潮曾经打断文明的发展。']
        ]],
        ['terrain', '魔法特殊地貌', [
            [false, '关闭', '保留自然地貌', '保留魔法之风及其对文明的影响，跳过特殊地貌。'],
            [true, '开启', '生成魔法地貌', '火原、冰原等会改变地势、气候、水系和植被。创作台也可以手动放置。原始导入图与地球实测底图保留原高程。']
        ]],
        ['ancient', '远古地貌', [
            ['mixed', '随机组合', '可指定种数', '按世界种子抽取不同种类。可以指定种数，也可以将数量交给种子决定。'],
            ['rare', '罕见', '随种子与魔力决定', '远古地貌偶尔出现。没有适宜地点时沿用原有地形。'],
            ['both', '母树与环海', '海岬与岛弧', '在不同海岸为望海母树和神陨环海选址。找不到适宜海岸时保留原地貌。'],
            ['none', '不生成', '保留原海陆边界', '继续生成火原、冰原等常规魔法地貌。']
        ]]
    ];
    // 类型和名称由 DataNaturals 提供，向导只维护短说明。脚本加载完毕后再读取地貌表。
    const landforms: Record<string, [string, string]> = {
        tree: ['巨冠下的根谷', '板根抬升海岬，中空的树干里建有一座城。地形图和综合地图可看树冠，进入树中城可俯瞰树腔。'],
        ring: ['海峡与中央岛', '山弧环抱内海，海峡接通外洋。河流沿山脊两侧汇入海湾。'],
        basin: ['内流水系', '保留环形分水岭，降水与蒸发决定盆底积水。'],
        rift: ['断层与支谷', '沿断层发育深谷，地势和排水方向决定哪些地方形成海湾、湖泊或干谷。'],
        shatter: ['残岛与沉降', '将大陆分离为错动的地块。隔着海峡也能辨认原来的山脊。'],
        spine: ['脊柱与肋骨', '沿巨兽遗骸延伸的长脊，寻找从两侧伸展的肋骨。'],
        terrace: ['层叠台地', '高原边缘逐级降低。沿等高线观察台面与陡坎。'],
        pearls: ['成串湖泊', '沿星落留下的洼地寻找湖群。地势与水源决定各处积水的范围。'],
        sails: ['石帆与风道', '成排的石脊之间留出狭长通道。放大查看石帆的朝向。'],
        skywater: ['湿润山口', '魔风托起水带，在湿润山口上空越过分水岭。'],
        tortoise: ['温暖大陆架', '浅海中能看到巨龟背甲上的群峰和伸向海湾的前鳍。'],
        tidewall: ['深海强潮', '外海水壁卷成一道悬浪，缺口两侧可见潮水的高度差。'],
        amber: ['无霜密林', '琥珀封住古林，在外壳的裂口可以看到封存的树木。'],
        veil: ['高纬风带', '高纬大陆上垂落的光幕随风向转折。'],
        belfry: ['山间鞍部', '两侧岩壁之间悬着一口巨大的石钟。']
    };
    const allForms = ():string[] => [...G.DataNaturals.ancientKinds, ...G.DataNaturals.giantKinds];
    function selectedLandforms(m: {ancient:string; ancientKinds?:string[]}) {
        if (m.ancient === 'custom') return m.ancientKinds!;
        if (m.ancient === 'both') return ['tree','ring'];
        return G.DataNaturals.ancientKinds.includes(m.ancient) ? [m.ancient] : [];
    }
    const fields: any = {
        intensity: ['强度系数', 0.2, 3, 0.01],
        nodes: ['魔力节点', 4, 64, 1],
        density: ['灵脉密度', 0, 1, 0.01],
        storms: ['魔暴频率', 0, 1, 0.01],
        seed: ['魔法种子', 0, 2147483647, 1]
    };
    function validSchool(s: any) {
        return s && typeof s.name === 'string' && s.name === s.name.trim() && /^[\p{L}\p{N}\p{M} ·・-]{1,12}$/u.test(s.name)
            && typeof s.color === 'string' && /^#[\da-fA-F]{6}$/.test(s.color);
    }
    function validate(m: any) {
        if (!m || m.enabled !== true) throw new Error('魔法设置无效');
        const kinds = G.DataNaturals.ancientKinds;
        if (m.places !== undefined && (!Array.isArray(m.places) || m.ancient!=='none' ||
            !m.places.every((p: any)=>p && typeof p.kind==='string' && G.DataNaturals.BY_ID['magic-'+p.kind]?.cat==='magic' && !G.DataNaturals.BY_ID['magic-'+p.kind].kit
                && [p.x,p.y,p.radius].every(Number.isFinite) && p.x>=0 && p.y>=0 && p.radius>=1)))
            throw Error('魔法地貌的类型、位置或半径无效，请回到创作台检查。');
        for (const [key, title, opts] of questions) {
            if (key === 'ancient' && (m.ancient === 'custom' || kinds.includes(m.ancient))) continue;
            if (key !== 'intensity' && !opts.some(([v]: any) => v === m[key])) throw new Error('魔法选项无效：' + title);
        }
        if (m.ancient === 'custom') {
            const selected = m.ancientKinds;
            if (!Array.isArray(selected) || !selected.length || new Set(selected).size !== selected.length ||
                !selected.every(k => allForms().includes(k))) throw new Error('请选择至少一种远古地貌，且不能重复');
        } else if (m.ancientKinds !== undefined) throw new Error('仅指定组合可填写地貌种类');
        if (m.ancientCount !== undefined && (m.ancient !== 'mixed' || !Number.isInteger(m.ancientCount) ||
            m.ancientCount < 1 || m.ancientCount > kinds.length)) throw new Error('随机组合种数应在 1 至 ' + kinds.length + ' 之间');
        for (const [key, [label, min, max, step]] of Object.entries(fields) as any[]) {
            const v = m[key];
            if (!Number.isFinite(v) || v < min || v > max || (step === 1 && !Number.isInteger(v)))
                throw new Error(label + '应在 ' + min + ' 至 ' + max + ' 之间');
        }
        if ([m.cave,m.seabed,m.aquatic].some(v=>typeof v!=='boolean')) throw new Error('独立地图选项无效');
        const list = m.schools;
        if (!Array.isArray(list) || list.length < 1 || list.length > 8 || !list.every(validSchool))
            throw new Error('风系名称或颜色无效');
        if (m.system !== 'custom') {
            const preset = schoolsFor(m.system);
            if (list.length !== preset.length || list.some((s, i) => s.name !== preset[i].name || s.color !== preset[i].color))
                throw new Error('预设风系与魔法体系不符');
        }
        return m;
    }
    // 独立 URL 参数 m，预设风系可直接还原，不占用世界码。
    function encode(m: any) {
        validate(m);
        const { intensity, source, system, flow, society, danger, era, terrain, nodes, density, storms, seed, ancient, cave, seabed, aquatic } = m;
        const choice = m.places ? {places:m.places} : ancient === 'custom' ? [ancient, ...m.ancientKinds] :
            m.ancientCount !== undefined ? [ancient, m.ancientCount] : ancient;
        const values = [intensity, source, system, flow, society, danger, era, terrain, nodes, density, storms, seed, choice, cave, seabed, aquatic];
        if (system === 'custom') values.push(m.schools.map((s: any) => [s.name, s.color]));
        return JSON.stringify(values);
    }
    function decode(str: string) {
        const values = JSON.parse(str);
        if (!Array.isArray(values) || values.length !== (values[2] === 'custom' ? 17 : 16)) throw new Error('魔法世界码无效');
        const [intensity, source, system, flow, society, danger, era, terrain, nodes, density, storms, seed, choice, cave, seabed, aquatic, custom] = values;
        const schools = system === 'custom' ? custom.map(([name, color]: any) => ({ name, color })) : schoolsFor(system);
        const m: any = { enabled: true, intensity, source, system, schools, flow, society, danger, era, terrain, nodes, density, storms, seed, ancient:choice, cave, seabed, aquatic };
        if (choice?.places) { m.ancient='none'; m.places=choice.places; }
        else if (Array.isArray(choice)) {
            m.ancient = choice[0];
            if (m.ancient === 'custom') m.ancientKinds = choice.slice(1);
            else if (m.ancient === 'mixed' && choice.length === 2) m.ancientCount = choice[1];
            else throw new Error('远古地貌世界码无效');
        }
        return validate(m);
    }
    function randomize(st: any) {
        // 随机只重掷规则。用户开启的地图层和创作台指定的位置随世界保留。
        const {terrain, cave, seabed, aquatic, ancient, places, ancientKinds, ancientCount} = st.magic;
        const m = { ...defaults(), terrain, cave, seabed, aquatic };
        const specified = places || ancientKinds || ancientCount;
        if (specified) Object.assign(m, {ancient, places, ancientKinds, ancientCount});
        for (const [key, , opts] of questions) {
            if (key === 'terrain' || (key === 'ancient' && specified)) continue;
            const choices = opts.filter(([v]: any) => v !== 'custom' && v !== 'random');
            m[key] = choices[Math.floor(Math.random() * choices.length)][0];
        }
        m.schools = schoolsFor(m.system);
        m.nodes = 8 + Math.floor(Math.random() * 41);
        m.density = Math.round(Math.random() * 100) / 100;
        m.storms = Math.round(Math.random() * 100) / 100;
        st.magic = m;
    }
    function hintOf(key: any, i: any) {
        if (key === 'landform') return [[G.DataNaturals.ancientNames[i], '·', landforms[i][1]]];
        const [, title, options] = questions.find(([k]: any) => k === key);
        return [[title.slice(0, 2), '·', options[i][3]]];
    }
    function label(m: any, key: any) {
        if (key === 'ancient') {
            if (m.places) return '手动放置 ' + m.places.length + ' 处';
            if (m.ancient === 'custom') return '指定 ' + m.ancientKinds.length + ' 种';
            if (m.ancientCount !== undefined) return '随机 ' + m.ancientCount + ' 种';
            if (G.DataNaturals.ancientKinds.includes(m.ancient)) return G.DataNaturals.ancientNames[m.ancient];
        }
        const opts = questions.find(([k]: any) => k === key)[2];
        return opts.find(([v]: any) => m[key] === v)?.[1] || '自定义';
    }

    const esc = (s: unknown) =>
        String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
    const safeColor = (c: unknown, fallback = '#91dacf') =>
        typeof c === 'string' && /^#[\da-fA-F]{6}$/.test(c) ? c : fallback;
    // 风玫瑰的每一道叶片对应一系，用实际配色预览图例。
    function rose(schools: any) {
        const list = Array.isArray(schools) && schools.length ? schools : schoolsFor('eight');
        const petals = Array.from({ length: 8 }, (_, i) => {
            const school = list[i % list.length];
            const color = safeColor(school?.color);
            return `<g transform="rotate(${i * 45})">
              <path d="M0 -8L-6 -17L0 -40L6 -17Z" stroke="${color}" fill="${color}" fill-opacity=".2"/>
              <path d="M0 -9L-5 -17L0 -39Z" fill="${color}"/>
              <circle cy="-45" r="1.7" fill="${color}"/></g>`;
        });
        return `<svg viewBox="-50 -50 100 100" role="img" aria-label="风系配色">
          <g fill="none" stroke="currentColor" stroke-width=".6"><circle r="44"/><circle r="32"/><circle r="37" stroke-dasharray="1 2"/>
          <path d="M-42 0H42M0 -42V42M-30 -30L30 30M-30 30L30 -30"/></g>
          ${petals.join('')}<circle fill="none" stroke="currentColor" r="7"/><path fill="currentColor" d="M0 -6L2 -2L6 0L2 2L0 6L-2 2L-6 0L-2 -2Z"/></svg>`;
    }
    function numberField(m: any, key: any) {
        const [label, min, max, step] = fields[key];
        return `<label>${label}<input type="number" data-magic-number="${key}" min="${min}" max="${max}" step="${step}" value="${m[key]}" title="${min}–${max}"></label>`;
    }
    function legend(m: any) {
        if (m.system === 'custom') {
            return `<div class="extra magic-custom"><label>风系数量<select data-magic-count>${winds.map((_, i) =>
                `<option ${m.schools.length === i + 1 ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>
                <small>输入名字，点色块选颜色。每个名字最多 12 字。</small>
                <div>${m.schools.map((s: any, i: any) => `<label>
                    <input type="color" aria-label="第 ${i + 1} 风颜色" data-magic-color="${i}" value="${safeColor(s.color)}">
                    <input type="text" aria-label="第 ${i + 1} 风名称" data-magic-name="${i}" value="${esc(s.name)}" maxlength="12" required>
                </label>`).join('')}</div></div>`;
        }
        return `<div class="extra magic-legend">${m.schools.map((s: any) =>
            `<span><i style="background:${safeColor(s.color)}"></i>${esc(s.name)}</span>`).join('')}</div>`;
    }
    function landformOptions(m: any) {
        const { ancientKinds:kinds, ancientNames:names } = G.DataNaturals;
        const selected = selectedLandforms(m);
        const count = m.ancient === 'mixed' ? `<label>随机种数<select data-ancient-count><option value="">自动</option>${kinds.map((_: any,i: any) =>
            `<option value="${i+1}"${m.ancientCount === i+1 ? ' selected' : ''}>${i+1} 种</option>`).join('')}</select></label>` : '';
        const cards=(label:string,items:readonly string[])=>`<div class="opts ancient-options" role="group" aria-label="${label}">${items.map(kind=>{
            const checked = selected.includes(kind);
            return `<button type="button" class="opt has-hint${checked ? ' on' : ''}" role="checkbox" aria-checked="${checked}" data-ancient-kind="${kind}">
                <span class="k" aria-hidden="true">${checked ? '✓' : '□'}</span><b>${names[kind]}</b><small>${landforms[kind][0]}</small>
                <span class="hint" data-hq="magic:landform" data-hv="${kind}" role="note" aria-label="地貌说明">i</span></button>`;
        }).join('')}</div>`;
        return `<div class="extra">${count}<small>按地形安排位置。合适的地点不足时，实际种数会减少。</small></div>
            <div class="ancient-choice">指定地貌 · 可多选${selected.length ? '　共选 '+selected.length+' 种' : ''}</div>
            ${cards('指定远古地貌',kinds)}
            <div class="ancient-choice">巨型胜景 · 在适宜的地形上生成</div>
            ${cards('指定巨型胜景',G.DataNaturals.giantKinds)}`;
    }
    function extras(m: any, key: any) {
        if (key === 'terrain' && m.terrain && !m.places) {
            return '<p>除火原、冰原外，湿润山坡可形成雾海山脉，干热内陆可形成吞雨沙海，' +
                '冷凉河谷可形成长春谷地，高地可形成雷鸣高原。每类只在适宜的地方出现。</p>';
        }
        if (key === 'ancient') return landformOptions(m);
        if (key === 'system') return legend(m);
        if (key === 'intensity') return `<div class="extra">${numberField(m, 'intensity')}${numberField(m, 'seed')}<button class="btn ghost" type="button" data-magic-seed>换魔法种子</button></div>`;
        if (key === 'source') return `<div class="extra">${numberField(m, 'nodes')}${numberField(m, 'density')}<small>密度为 0 时不连接节点</small></div>`;
        if (key === 'flow' && m.flow === 'storm') return `<div class="extra">${numberField(m, 'storms')}<small>频率为 0 时不生成魔暴</small></div>`;
        return '';
    }
    function html(st: any, opts?: { hideSpecies?: boolean }) {
        const m = st.magic;
        const header = `<div class="q magic-intro"><h4>是否加入魔法元素</h4>
            <div class="opts">${['关闭', '开启'].map((title, i) => `<button type="button" data-magic-on="${i}" class="opt${i === +!!m ? ' on' : ''}" aria-pressed="${i === +!!m}">
                <b>${title}</b><small>${i ? '推演魔法之风、灵脉与城镇' : '沿用自然与文明设定'}</small></button>`).join('')}</div>
            <div class="magic-compass">${rose(m ? m.schools : schoolsFor('eight'))}
            <div>${m ? `<b>${esc(label(m, 'system'))} · ${esc(label(m, 'source'))} · ${esc(label(m, 'flow'))}</b>
                <p>魔法会影响聚落、奇观和历代收成。在综合地图寻找特殊地貌，或到「魔法之风」查看风向与节点。</p>` :
                `<b>山脉、河海和冰原会吹来不同的风</b>
                <p>开启后可以让火山孕育炽焰，让森林滋养翠生。选择魔法对城镇的影响，也可以保留原有的自然地貌。</p>`}
            </div></div></div>`;
        if (!m) return header;
        const layers = [['cave','地下文明','洞厅、地下水与岩河城镇'],['seabed','海底文明','陆架、穹顶城市与海床通道']];
        if(m.seabed) layers.push(['aquatic','允许水生居民','部分海底居民可以在开放礁城定居']);
        const independent = `<div class="q magic-question"><h4><em>M10</em>独立地图</h4>
            <div class="opts">${layers.map(([key,name,note])=>`<button type="button" class="opt${m[key]?' on':''}" aria-pressed="${m[key]}" data-magic-layer="${key}"><b>${name} · ${m[key]?'开':'关'}</b><small>${note}</small></button>`).join('')}</div>
            <div class="extra"><small>地图上方可切换。各层单独推演居民、疆域与历史，首次查看时计算。</small></div></div>`;
        let choices: PlanetSpecies[] = [];
        let speciesErr = '';
        try {
            const snap = (G.SpeciesLib.snapshot as (magic?: boolean) => { libraries: PlanetSpecies[] })(!!m);
            choices = (st.slibs || snap).libraries.filter((s: PlanetSpecies) => s.intelligent);
        } catch (err: unknown) {
            speciesErr = err instanceof Error ? err.message : String(err);
        }
        const namesHtml = esc(speciesErr ? ('配置冲突：' + speciesErr + '（点击此处修正）') : choices.map(s=>s.label+'（'+G.HumanRules.spaces(s).map((k: any)=>G.HumanRules.SPACES[k]).join('、')+'）').join('、'));
        const groups = opts?.hideSpecies ? '' : '<div class="q magic-question"><h4>文明起源 · 本次世界的种族</h4>'+
          '<button type="button" class="opt" data-magic-species style="width:100%;height:auto;overflow-wrap:anywhere"><b>'+(speciesErr ? '物种库配置异常 · 点击修正' : '物种库 · 智慧物种 '+choices.length+' 种')+'</b><small'+(speciesErr ? ' style="color:#b0231c"' : '')+'>'+namesHtml+'</small></button>'+
          '<div class="extra"><small>编辑种族可勾选地表、地下和海底。各层只允许适合该空间的种族定居，地下和海底还需开启对应的独立地图。</small></div></div>';
        return header + groups + questions.map(([key, title, opts]: any, n: any) => {
            if (key === 'ancient' && !m.terrain) return '';
            if (key === 'ancient' && m.places) return '<div class="q magic-question"><h4><em>M9</em>手动放置 · '+m.places.length+' 处</h4><p>按创作台「魔法地貌」中指定的位置生成。要更改位置或恢复自动选址，请回到创作台。</p></div>';
            const buttons = opts.map(([v, name, note]: any, i: any) => `<button type="button" class="opt has-hint${m[key] === v ? ' on' : ''}" aria-pressed="${m[key] === v}" data-magic-key="${key}" data-magic-opt="${i}">
                <span class="k">${String.fromCharCode(65+i)}</span><b>${name}</b><small>${note}</small>
                <span class="hint" data-hq="magic:${key}" data-hv="${i}" role="note" aria-label="大致影响">i</span></button>`);
            return `<div class="q magic-question"><h4><em>M${n + 1}</em>${title}</h4><div class="opts">${buttons.join('')}</div>${extras(m, key)}</div>`;
        }).join('') + independent;
    }
    const saved = new WeakMap();
    function click(target: any, st: any) {
        const toggle = target.closest('[data-magic-on]');
        if (toggle) {
            if (toggle.dataset.magicOn === '1') {
                st.magic ||= saved.get(st) || defaults();
            } else if (st.magic) {
                saved.set(st, st.magic);
                delete st.magic;
            }
            return true;
        }
        if (target.closest('[data-magic-seed]')) {
            st.magic.seed = Math.floor(Math.random() * 1e9);
            return true;
        }
         const layer=target.closest('[data-magic-layer]')?.dataset.magicLayer;
        if (layer) {
            st.magic[layer]=!st.magic[layer];
            if(!st.magic.seabed) st.magic.aquatic=false;
            return true;
        }
        const kind = target.closest('[data-ancient-kind]')?.dataset.ancientKind;
        if (kind) {
            const m = st.magic, selected = new Set(selectedLandforms(m));
            if (selected.has(kind)) selected.delete(kind);
            else selected.add(kind);
            delete m.ancientCount;
            m.ancient = selected.size ? 'custom' : 'none';
            if (selected.size) m.ancientKinds = allForms().filter(k => selected.has(k));
            else delete m.ancientKinds;
            return true;
        }
        const b = target.closest('[data-magic-key]');
        if (!b) return false;
        const key = b.dataset.magicKey, m = st.magic;
        const value = questions.find(([k]: any) => k === key)[2][b.dataset.magicOpt][0];
        if (key === 'ancient' && value !== m.ancient) {
            delete m.ancientCount;
            delete m.ancientKinds;
        }
        if (key === 'system' && value !== m.system && value !== 'custom') m.schools = schoolsFor(value);
        m[key] = value;
        return true;
    }
    function change(input: any, st: any) {
        const m = st.magic;
        const { magicNumber, magicCount, magicColor, magicName } = input.dataset;
        if (input.dataset.ancientCount !== undefined) {
            if (input.value === '') delete m.ancientCount;
            else m.ancientCount = +input.value;
            return true;
        }
        if (magicNumber) {
            const [, min, max, step] = fields[magicNumber];
            const value = input.valueAsNumber;
            if (Number.isFinite(value)) m[magicNumber] = Math.max(min, Math.min(max, step === 1 ? Math.round(value) : +value.toFixed(2)));
            input.value = m[magicNumber];
            if (magicNumber === 'intensity') {
                for (const b of input.closest('.magic-question').querySelectorAll('[data-magic-opt]')) {
                    const active = m.intensity === questions[0][2][b.dataset.magicOpt][0];
                    b.classList.toggle('on', active);
                    b.setAttribute('aria-pressed', active);
                }
            }
        }
        if (magicCount !== undefined) {
            m.schools = schoolsFor('eight').slice(0, +input.value).map((s, i) => m.schools[i] || s);
            return true;
        }
        if (magicName !== undefined) {
            const school = m.schools[magicName];
            const name = input.value.trim();
            if (validSchool({ name, color: school.color })) {
                school.name = name;
            } else {
                input.setCustomValidity('请填 1 至 12 字，可用文字、数字、空格、间隔号与短横线。');
                input.reportValidity();
                input.setCustomValidity('');
            }
            input.value = school.name;
        }
        if (magicColor !== undefined) {
            const school = m.schools[magicColor];
            if (school) {
                school.color = safeColor(input.value, safeColor(school.color));
                input.value = school.color;
            }
            return true;
        }
        return false;
    }
    function summary(st: any) {
        const m = st.magic;
        if (!m) return [{ n: '◇', t: '魔法与奥秘', b: '关闭', s: '保留自然与文明设定' }];
        const detail: any = {
            terrain: m.terrain ? (m.places ? '按指定地点生成' : '火原、冰原等按地形选址') : undefined,
            ancient: m.places ? '创作台指定位置' : m.ancient === 'custom' ? m.ancientKinds.map((k: any) => G.DataNaturals.ancientNames[k]).join('、') :
                landforms[m.ancient]?.[0] || (m.ancient === 'mixed' && !m.ancientCount ? '自动决定种数' : undefined),
            intensity: m.intensity + ' 倍 · 种子 ' + m.seed,
            source: m.nodes + ' 个节点 · 密度 ' + m.density,
            system: m.schools.length + ' 种风', flow: m.flow === 'storm' ? '魔暴频率 ' + m.storms : undefined
        };
        return questions.filter(([key]: any) => key !== 'ancient' || m.terrain).map(([key, title, opts]: any, i: any) => ({ n: 'M' + (i + 1), t: title, b: label(m, key), s: detail[key] || opts.find(([v]: any) => m[key] === v)[2] })).concat({n:'M10',t:'独立地图',b:[m.cave?'地下':'',m.seabed?'海底':''].filter(Boolean).join(' · ')||'关闭',s:m.aquatic?'允许水生居民':'独立人口与疆域'});
    }
    function trend(st: any, fact: any) {
        const m = st.magic;
        return fact('魔力', m.intensity > 1 ? '↑' : m.intensity < 1 ? '↓' : '·', m.intensity > 1 ? 'up' : m.intensity < 1 ? 'dn' : 'mid', label(m, 'system'), m.intensity + ' 倍 · ' + label(m, 'flow'))
            + fact('魔源', '·', 'mid', label(m, 'source'), m.nodes + ' 个节点 · 灵脉密度 ' + m.density)
            + fact('文明', '·', 'mid', label(m, 'society'), label(m, 'era') + ' · ' + label(m, 'danger'))
            + fact('地貌', '·', 'mid', m.terrain ? '魔法胜景' : '自然地貌', m.terrain ? (m.places ? label(m, 'ancient') : '随地势形成 · 远古地貌' + (m.ancient === 'none' ? '关闭' : '开启')) : '保留自然地形');
    }
    G.MagicSettings = { encodeKey:(m: any)=>m?encode(m):'', defaults, validate, encode, decode, randomize, hintOf, html, click, change, summary, trend };
})(window as unknown as MagicSettingsScope);
