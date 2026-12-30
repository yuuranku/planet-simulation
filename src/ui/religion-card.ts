/* 历史地图 · 宗教卡：在宗教图层上点一片土地，看它所奉宗教的历史、当年现状、教义、信仰领袖、教区与异端。
 * 只读历史推演的结果（H）；教区按“当年”的政治（国家、行政省）与法理（法理王国 / 帝国）现算。 */
(function (G: any) {
    'use strict';
    const RTYPE: any = { monotheist: '一神天启', dualist: '光暗二元', polytheist: '多神信仰', dharmic: '轮回觉悟', ancestral: '祖灵礼教', shamanic: '萨满万灵', philosophy: '哲学教化' };
    const KIND: Record<string, string> = { root: '宗教', branch: '教派', heresy: '异端' };
    const FAITH_EVENTS = new Set(['religion', 'schism', 'theocracy', 'heresy', 'heresyEnd', 'faithEnd', 'heresyRevive', 'heresyMajor', 'seeMove', 'seeReturn', 'seeVacant', 'headTransfer', 'investiture', 'holyWarStart', 'holyWarWon', 'holyWarFail', 'holyWarConquest']);
    const HR = () => G.HumanRules;
    const docLabel = (id: any) => (HR().DOCTRINES.find((d: any) => d.id === id) || {}).label || id;
    const optLabel = (id: any, v: any) => { const d = HR().DOCTRINES.find((x: any) => x.id === id), o = d && d.options.find((x: any) => x.id === v); return o ? o.label : v; };
    const tenet = (id: any) => (HR().TRAITS.find((t: any) => t.id === id) || {}).label || id;
    function diffText(F: any) { return (F.diff || []).map((x: any) => x.kind === 'doctrine' ? `${docLabel(x.id)}：${optLabel(x.id, x.from)} → ${optLabel(x.id, x.to)}` : x.kind === 'tenetAdd' ? `新立教条「${tenet(x.id)}」` : `废弃教条「${tenet(x.id)}」`); }
    const STRUCT_TXT: any = { diocesan: '教区制', patriarchal: '牧首制', congregational: '会众制', monastic: '寺院宗门制', folk: '民间祭祀' };
    let cityIn: any = null, cityFor: any = null;
    function citiesOf(H: any, r: any) { if (cityFor !== H) {
        cityFor = H;
        cityIn = new Map();
        H.cities.forEach((c: any, i: any) => { if (c.r > 0)
            (cityIn.get(c.r) || cityIn.set(c.r, []).get(c.r)).push(i); });
    } return cityIn.get(r) || []; }
    function bigCity(X: any, regs: any, y: any) { let b = -1, bp = -1; for (const r of regs)
        for (const i of citiesOf(X.H, r)) {
            const c = X.H.cities[i];
            if (!X.alive(c, y))
                continue;
            const p = X.popAt(i, y);
            if (p > bp) {
                bp = p;
                b = i;
            }
        } return b; }
    // 当年的信众分布：区块、份额、各国
    function survey(X: any, f: any, y: any) {
        const H = X.H, regs = [], byFaith = new Map();
        let tot = 0, mine = 0;
        for (let r = 1; r <= H.nR; r++) {
            const g = X.faithAt(r, y);
            if (g === null)
                continue;
            const w = H.weight[r] || 0;
            tot += w;
            byFaith.set(g, (byFaith.get(g) || 0) + 1);
            if (g === f) {
                regs.push(r);
                mine += w;
            }
        }
        return { regs, share: tot > 0 ? mine / tot : 0, byFaith };
    }
    function stateRel(X: any, p: any, y: any) { const q = X.H.polities[p]; if (!q) return -1; if (q.theo !== undefined && q.theo !== null && y >= q.theo && q.theoRel >= 0)
        return q.theoRel; const c = X.capAt(p, y); return c ? X.faithAt(c[2], y) : -1; }
    // 教区：按教会制度分层
    function dioceses(X: any, F: any, f: any, regs: any, y: any, see: any) {
        const H = X.H, d = F.doctrines || {}, cl = F.clergy || {}, arch = cl.archbishop || (d.structure === 'patriarchal' ? '都主教' : '总主教'), bish = cl.bishop || '主教';
        if (!regs.length)
            return { html: '<p class="tl-none">这一年没有信众。</p>', n: 0 };
        const owner = (r: any) => X.ownerAt(r, y), country = (r: any) => { const o = owner(r); return o >= 0 ? X.countryOf(o, y) : -1; };
        const lowGroups = (list: any) => {
            const m = new Map();
            for (const r of list) {
                const o = owner(r), v = o >= 0 ? X.provAt(r, y) : -1, k = v >= 0 ? 'v' + v : o >= 0 ? 'p' + X.countryOf(o, y) : 'm';
                (m.get(k) || m.set(k, []).get(k)).push(r);
            }
            return [...m].map(([k, rs]) => {
                const c = bigCity(X, rs, y), seat = c >= 0 ? X.cityName(c, y) : '';
                const name = k[0] === 'v' ? `${seat || X.provName(+k.slice(1), y)}${bish}区` : k[0] === 'p' ? `${seat || X.polName(+k.slice(1), y)}${bish}区` : `${seat ? seat + '' : ''}传教区`;
                return { name, sub: k[0] === 'v' ? X.provName(+k.slice(1), y) + '省' : k[0] === 'p' ? X.polName(+k.slice(1), y) + '直辖之地' : '无国家的部族之地', n: rs.length };
            }).sort((a, b) => b.n - a.n);
        };
        const tree = (groups: any) => `<ol class="tl-rel-dio">${groups.map((g: any) => `<li><b>${X.esc(g.name)}</b><small>${X.esc(g.sub)} · ${g.n} 地${g.kids ? ` · 下辖 ${g.kids.length} 区` : ''}</small>${g.kids && g.kids.length ? `<ul>${g.kids.slice(0, 12).map((k: any) => `<li><span>${X.esc(k.name)}</span><small>${X.esc(k.sub)} · ${k.n} 地</small></li>`).join('')}${g.kids.length > 12 ? `<li class="none">另有 ${g.kids.length - 12} 区</li>` : ''}</ul>` : ''}</li>`).join('')}</ol>`;
        if (d.structure === 'diocesan') {
            const DJ = H.dejure, m = new Map();
            for (const r of regs) {
                const t = DJ ? G.HistoryDejure.topAt(DJ, r, y) : -1, k = t >= 0 ? 't' + t : 'c' + country(r);
                (m.get(k) || m.set(k, []).get(k)).push(r);
            }
            const groups = [...m].map(([k, rs]) => {
                const c = bigCity(X, rs, y), seat = c >= 0 ? X.cityName(c, y) : '', t = k[0] === 't' ? +k.slice(1) : -1, p = k[0] === 'c' ? +k.slice(1) : -1;
                const sub = t >= 0 ? '法理 ' + X.djName(DJ.titles[t], y) : p >= 0 ? X.polName(p, y) + '（无法理头衔）' : '部族之地';
                return { name: `${seat || (t >= 0 ? (DJ.titles[t].bare || DJ.titles[t].short || DJ.titles[t].name) : p >= 0 ? X.polName(p, y) : '边地')}${arch}区`, sub, n: rs.length, kids: lowGroups(rs) };
            }).sort((a, b) => b.n - a.n);
            const top = see && see.seat > 0 ? `<p class="tl-rel-see">${X.esc(see.title)}驻跸 <b>${X.esc(see.city || '—')}</b>${see.exile ? '（流亡）' : ''}，统辖 ${groups.length} 个${X.esc(arch)}区</p>` : d.head !== 'none' ? `<p class="tl-rel-see">${X.esc((see && see.title) || (F.clergy && F.clergy.head) || '宗座')}之位虚悬，各${X.esc(arch)}区暂自治</p>` : `<p class="tl-rel-see">没有信仰领袖：${groups.length} 个${X.esc(arch)}区各自为政</p>`;
            return { html: top + tree(groups) + '<p class="tl-none">总主教区按当年的法理头衔划分，主教区按行政省划分；无省之地按国家直辖，无国之地为传教区。</p>', n: groups.length };
        }
        if (d.structure === 'patriarchal') {
            const m = new Map();
            for (const r of regs) {
                const c = country(r), k = c >= 0 ? X.realmAt(c, y) : -1;
                (m.get(k) || m.set(k, []).get(k)).push(r);
            }
            const big = [...m].filter(([k, rs]) => k >= 0 && rs.length >= 3), small = [...m].filter(([k, rs]) => !(k >= 0 && rs.length >= 3)).flatMap(x => x[1]);
            const groups = big.map(([k, rs]) => { const cap = X.capAt(k, y), seat = cap ? X.cityName(cap[1], y) : ''; return { name: `${X.polName(k, y)}牧首区`, sub: `牧首驻 ${seat || '都城'}${stateRel(X, k, y) === f ? ' · 国教' : ''}`, n: rs.length, kids: lowGroups(rs) }; });
            if (small.length) {
                const c = F.origin ? bigCity(X, [F.origin], y) : -1;
                groups.push({ name: '首席牧首直辖', sub: `圣城${c >= 0 ? ' ' + X.cityName(c, y) : ''} · 小邦与无国之地`, n: small.length, kids: lowGroups(small) });
            }
            groups.sort((a, b) => b.n - a.n);
            return { html: `<p class="tl-rel-see">各大国自设牧首区（自主教会），牧首彼此平等${d.head === 'spiritual' && see && see.seat > 0 ? `；${X.esc(see.title)}驻 ${X.esc(see.city || '')}，居首席之尊` : ''}</p>` + tree(groups) + '<p class="tl-none">牧首区按当年的国家（含附庸）划分；不足三地的小邦归首席牧首直辖。下设教区按行政省划分。</p>', n: groups.length };
        }
        // 会众、寺院、民间：没有上级教区，列出最大的几处中心
        const label = ({ congregational: '会堂 / 神庙', monastic: '大寺院', folk: '祠庙' } as any)[d.structure] || '中心';
        const cs = [];
        for (const r of regs)
            for (const i of citiesOf(H, r)) {
                const c = H.cities[i];
                if (X.alive(c, y))
                    cs.push([X.popAt(i, y), i]);
            }
        cs.sort((a, b) => b[0] - a[0]);
        return { html: `<p class="tl-rel-see">${X.esc(STRUCT_TXT[d.structure] || '')}：没有上级教区，各地${label}自治。${d.structure === 'monastic' ? '大寺院各传法脉，领有田产。' : ''}</p>` + (cs.length ? `<ol class="tl-rel-dio">${cs.slice(0, 10).map(([, i]) => `<li><b>${X.esc(X.cityName(i, y))}${label.split(' / ')[0]}</b><small>${X.esc((() => { const o = X.ownerAt(H.cities[i].r, y); return o >= 0 ? X.polName(X.countryOf(o, y), y) : '部族之地'; })())}</small></li>`).join('')}</ol>` : ''), n: 0 };
    }
    function html(X: any, f: any, y: any) {
        const H = X.H, F = H.religions[f], esc = X.esc, CH = H.church && H.church[f], d = F.doctrines;
        const sv = survey(X, f, y), born = y >= F.founded, gone = F.extinct != null && y >= F.extinct;
        const rlink = (g: any) => `<a class="tl-link" data-rel="${g}" title="看这个宗教">${esc((H.religions[g].symbol || '') + ' ' + H.religions[g].name)}</a>`;
        // 奉为国教的国家
        const states = new Map();
        for (let r = 1; r <= H.nR; r++) {
            const o = X.ownerAt(r, y);
            if (o < 0)
                continue;
            const c = X.countryOf(o, y);
            states.set(c, (states.get(c) || 0) + 1);
        }
        const faithful = [...states].filter(([c]) => stateRel(X, c, y) === f).sort((a, b) => b[1] - a[1]);
        const plink = (p: any, n?: any) => `<a class="tl-link" data-focus="${p}" title="单独看这个国家">${esc(X.polName(p, y, n))}</a>`;
        // 信仰领袖与宗座
        let see = null, head = null;
        if (CH) {
            let s = null;
            for (const x of CH.see) {
                if (x[0] > y)
                    break;
                s = x;
            }
            if (s && s[1] > 0) {
                const c = bigCity(X, [s[1]], y);
                see = { seat: s[1], city: c >= 0 ? X.cityName(c, y) : '', exile: d?.head === 'spiritual' && s[1] !== F.origin, title: CH.headTitle };
            }
            else if (s)
                see = { seat: -1, title: CH.headTitle };
            head = CH.heads.find((h: { from: number; to: number | null }) => h.from <= y && (h.to === null || h.to > y)) || null;
            if (d?.head === 'temporal' && see && see.seat > 0 && head && head.polity !== undefined) {
                const c = X.capAt(head.polity, y);
                if (c)
                    see = { seat: c[2], city: X.cityName(c[1], y), exile: false, title: CH.headTitle };
            }
        } // 世俗领袖驻在兼任君主的都城
        const origin = F.origin ? bigCity(X, [F.origin], Math.max(y, F.founded)) : -1;
        const parent = F.parent >= 0 ? H.religions[F.parent] : null;
        // 教义
        const docHtml = d ? `<dl class="tl-rel-doc">${HR().DOCTRINES.map((D: any) => { const changed = (F.diff || []).some((x: any) => x.kind === 'doctrine' && x.id === D.id); return `<div class="${changed ? 'chg' : ''}"><dt>${esc(D.label)}</dt><dd>${esc(optLabel(D.id, d[D.id]))}${changed ? '<small>改</small>' : ''}</dd></div>`; }).join('')}</dl>` : '<p class="tl-none">这个宗教来自旧存档，没有写教义；按旧规则推演（无异端、无宗座）。</p>';
        const tenets = (F.traits || []).map((t: any) => `<span class="${((F.diff || []).some((x: any) => x.kind === 'tenetAdd' && x.id === t.id)) ? 'new' : ''}">${esc(tenet(t.id))}</span>`).join('') || '<span class="none">无</span>';
        // 历代领袖
        let headsHtml = '';
        if (CH) {
            const L = CH.heads, cur = L.findIndex((h: any) => h === head);
            const lo = Math.max(0, (cur >= 0 ? cur : L.filter((h: any) => h.from <= y).length) - 10), shown = L.slice(lo, lo + 18);
            headsHtml = L.length ? `<ol class="tl-names">${lo > 0 ? `<li class="none">……更早还有 ${lo} 任</li>` : ''}${shown.map((h: any) => { const on = h === head; const seatC = h.seat > 0 ? bigCity(X, [h.seat], h.from) : -1; const k = L.indexOf(h); return `<li class="has-life ${on ? 'cur' : ''}" data-year="${h.from}" title="跳到即位那年"><b>${X.shortDate(h.from)}</b><span>${esc(h.name)}</span><small>${h.to === null ? '在位至今' : Math.max(1, Math.round(h.to - h.from)) + ' 年'}${h.polity !== undefined ? ' · ' + esc(X.polName(h.polity, h.from)) : seatC >= 0 ? ' · 驻 ' + esc(X.cityName(seatC, h.from)) : ''}</small><button class="tf-life-btn" data-plife="${k}" title="${h.polity !== undefined ? '看这位兼任君主的一生' : '生成这位' + esc(CH.headTitle) + '的一生'}">生平</button></li>`; }).join('')}${lo + 18 < L.length ? `<li class="none">……之后还有 ${L.length - lo - 18} 任</li>` : ''}</ol>` : '<p class="tl-none">名号一直虚悬。</p>';
        }
        const dio = d && born && !gone ? dioceses(X, F, f, sv.regs, y, see) : null;
        // 异端与教派：同一源流里的所有分支
        const kids = H.religions.map((g: any, i: any) => [g, i]).filter(([g]: any) => g.parent === f);
        const statusOf = (g: any) => { const G0 = H.religions[g]; if (y < G0.founded)
            return `<em class="wait">${X.shortDate(G0.founded)}出现</em>`; if (G0.extinct != null && y >= G0.extinct)
            return `<em class="dead">${X.shortDate(G0.extinct)}湮灭</em>`; const n = sv.byFaith.get(g) || 0; return G0.overtook != null && y >= G0.overtook ? `<em class="big">蔚为大宗 · ${n} 地</em>` : `<em class="live">存续 · ${n} 地</em>`; };
        const kidsHtml = kids.length ? `<ol class="tl-rel-kids">${kids.map(([g, i]: any) => `<li><b>${rlink(i)}<i class="${g.kind}">${KIND[g.kind] || '分支'}</i>${statusOf(i)}</b><small>${X.shortDate(g.founded)} · ${esc(diffText(g).join('；') || '另立门户')}</small></li>`).join('')}</ol>` : '<p class="tl-none">迄今没有分出教派或异端。</p>';
        // 编年
        const evs = H.events.filter((e: any) => FAITH_EVENTS.has(e.kind) && (e.religion === f || e.religion2 === f) && e.text);
        const evHtml = evs.length ? `<ol class="tl-names tl-dj-evs">${evs.slice(-40).map((e: any, j: any, A: any) => `<li class="${e.time <= y && (j + 1 >= A.length || A[j + 1].time > y) ? 'cur' : ''}" data-year="${e.time}"><b>${X.shortDate(e.time)}</b><span>${esc(X.unpre(e.text))}</span></li>`).join('')}${evs.length > 40 ? `<li class="none">……更早还有 ${evs.length - 40} 件</li>` : ''}</ol>` : '<p class="tl-none">没有记录。</p>';
        const now = !born ? `尚未创立（${X.dateLabel(F.founded)}）` : gone ? `${F.kind === 'heresy' ? '已湮灭' : '已断绝'}（${X.dateLabel(F.extinct)}）` : `信众 ${sv.regs.length} 地 · 占人居之地 ${sv.share > 0 && sv.share < 0.001 ? '不足 0.1' : (sv.share * 100).toFixed(sv.share >= 0.1 ? 0 : 1)}%`;
        const eyebrow = `${KIND[F.kind] || '宗教'} · ${RTYPE[F.type] || ''}${d ? ' · ' + (STRUCT_TXT[d.structure] || '') : ''}`;
        return `<button class="tl-icon tl-city-x" data-act="x" title="关闭（Esc）"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <p class="tl-city-eyebrow"><i class="tl-dj-sw"></i>${esc(eyebrow)}</p><h3>${esc((F.symbol || '') + ' ' + F.name)}${!born ? '<small>尚未创立</small>' : gone ? `<small>${F.kind === 'heresy' ? '已湮灭' : '已断绝'}</small>` : ''}</h3>
      ${parent ? `<p class="tl-now">${F.kind === 'heresy' ? '异端，出自' : '教派，分自'} ${rlink(F.parent)}</p>` : ''}
      <dl><div><dt>${X.dateLabel(y)}</dt><dd>${now}</dd></div>
        <div><dt>创立</dt><dd>${X.dateLabel(F.founded)}${origin >= 0 ? ' · ' + esc(X.cityName(origin, F.founded)) : ''}</dd></div>
        ${F.holy && F.kind === 'root' ? `<div><dt>圣地</dt><dd>${esc(F.holy)}${origin >= 0 ? `（${esc(X.cityName(origin, y))}）` : ''}${F.relic ? ' · 圣物 ' + esc(F.relic) : ''}</dd></div>` : ''}
        ${d && d.head !== 'none' ? `<div><dt>信仰领袖</dt><dd>${CH ? (head && born && !gone ? `${esc(CH.headTitle)} <b>${esc(head.name)}</b>${head.polity !== undefined ? ' · ' + plink(head.polity) + '君主兼任' : ''} <button class="tf-life-btn tl-plife-now" data-plife="${CH.heads.indexOf(head)}">生平</button>` : `${esc(CH.headTitle)}之位虚悬`) : '—'}</dd></div>` : d ? `<div><dt>信仰领袖</dt><dd>无（${esc(optLabel('structure', d.structure))}）</dd></div>` : ''}
        ${see && see.seat > 0 && d?.head === 'spiritual' ? `<div><dt>宗座所在</dt><dd>${esc(see.city || '—')}${see.exile ? ' <small class="mute">流亡中</small>' : ''}</dd></div>` : ''}
        ${born && !gone ? `<div><dt>奉为国教</dt><dd>${faithful.length ? faithful.slice(0, 6).map(([c, n]) => plink(c, n)).join('、') + (faithful.length > 6 ? ` 等 ${faithful.length} 国` : '') : '<span class="mute">没有国家奉为国教</span>'}</dd></div>` : ''}</dl>
      ${CH ? '<div class="tf-life tl-pontiff-life" id="tlPontiffLife" hidden></div>' : ''}
      <h4 class="tl-sub">教义<small>${d ? (F.diff && F.diff.length ? `改写 ${F.diff.length} 处` : '9 类') : '旧规则'}</small></h4>${docHtml}<div class="tchips tl-rel-tenets">${tenets}</div>
      ${CH ? `<h4 class="tl-sub">历代${esc(CH.headTitle)}<small>${CH.heads.length} 任</small></h4>${headsHtml}` : ''}
      ${dio ? `<h4 class="tl-sub">教区<small>${dio.n ? dio.n + ' 个上级教区' : '自治'}</small></h4>${dio.html}` : ''}
      <h4 class="tl-sub">异端与教派<small>${kids.length ? kids.length + ' 支' : '无'}</small></h4>${kidsHtml}
      <h4 class="tl-sub">宗教编年<small>${evs.length} 件</small></h4>${evHtml}
      <div class="tl-city-acts"><button data-act="made">跳到创立</button>${F.extinct != null ? '<button data-act="gone">跳到湮灭</button>' : ''}<button data-act="fly">定位圣地</button></div>`;
    }
    G.ReligionCard = { html, diffText, survey, bigCity, stateRel };
})(window);
