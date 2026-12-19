    function openDj(t: number) {
        if (!H || !H.dejure || t < 0 || !H.dejure.titles[t])
            return closeDj();
        G.Person?.hide();
        tlDollar('tlCity').hidden = true;
        cardCity = -1;
        closeProv();
        closeRel();
        if (focusP >= 0)
            clearFocus();
        djCard = { t };
        dirty = true;
        renderDjCard();
        tlApp.map.draw();
    }
    function closeDj() { if (!djCard)
        return; djCard = null; djPath = null; djMemo = null; tlDollar('tlDj').hidden = true; dirty = true; }
    // ---------- 宗教卡：历史、现状、教义、信仰领袖、教区、异端 ----------
    function openRel(f: any) {
        if (!H || !H.religions[f])
            return closeRel();
        G.Person?.hide();
        tlDollar('tlCity').hidden = true;
        cardCity = -1;
        closeProv();
        closeDj();
        if (focusP >= 0)
            clearFocus();
        relCard = { f };
        dirty = true;
        renderRelCard();
        renderLegendTl();
        tlApp.map.draw();
    }
    function closeRel() { if (!relCard)
        return; relCard = null; tlDollar('tlRel').hidden = true; dirty = true; }
    const relCtx = () => ({ H, esc: escTl, unpre, dateLabel, shortDate, ownerAt, countryOf, realmAt, capAt, provAt, provName, cityName, popAt, alive, djName: djNameAt,
        polName: (p: any, y: any, n: any) => polName(p, y, n || H.polities[p].peakN || 1), faithAt: (r: any, y: any) => { const s = stageAt(r, y); return religionAt(r, y, cultureAt(r, y, s)); } });
    function renderRelCard() {
        const el = tlDollar('tlRel');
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
    let plifeMemo: any = null;
    function togglePontiffLife(k: number) {
        if (!relCard) return;
        const CH = H.church && H.church[relCard.f], hd = CH && CH.heads[k];
        if (!hd)
            return;
        if (hd.polity !== undefined) {
            const p = hd.polity, R = H.polities[p].rulers || [];
            let i = -1;
            for (let j: any = 0; j < R.length; j++) {
                if (R[j][0] <= hd.from + 1e-6)
                    i = j;
                else
                    break;
            }
            closeRel();
            const lb: any = document.querySelector('#tlLayer [data-l=state]');
            if (lb)
                lb.click();
            setFocus(p);
            if (i < 0)
                return;
            showRulerLife(i);
            const rl = tlDollar('tlRulerLife');
            for (let d: any = rl && rl.closest('details'); d; d = d.parentElement && d.parentElement.closest('details'))
                d.open = true; // 君统一栏折叠时展开
            if (rl && !rl.hidden)
                rl.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
            return;
        }
        relCard.life = relCard.life === k ? null : k;
        renderRelCard();
        const el = tlDollar('tlPontiffLife');
        if (el && !el.hidden)
            el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    function renderPontiffLife() {
        const el = tlDollar('tlPontiffLife');
        if (!el || !relCard || relCard.life == null || !G.PontiffLife)
            return;
        const f = relCard.f, k = relCard.life;
        let L: any = plifeMemo && plifeMemo.H === H && plifeMemo.f === f && plifeMemo.k === k ? plifeMemo.L : null;
        if (!L) {
            L = G.PontiffLife.build(relCtx(), f, k);
            plifeMemo = { H, f, k, L };
        }
        if (!L) {
            relCard.life = null;
            return;
        }
        const GL: any = { birth: '生', youth: '学', vow: L.fate && /married/.test((H.religions[f].doctrines || {}).celibacy || '') ? '婚' : '誓', ordain: '铎', bishop: '牧', arch: '冠', elect: '位', see: '座', heresy: '异', war: '战', convert: '化', reign: '事',
            death: ({ reigning: '今', resign: '退', removed: '黜', last: '终' } as Record<string, string>)[L.fate] || '卒' };
        const lo = H.religions[f].founded, hi = endTime();
        el.innerHTML = `<header><div><small>${escTl(L.title)}生平 · ${escTl(L.mark)}</small><b>${escTl(L.who)}</b><span>${escTl(L.faith)} · ${escTl(L.electLabel)} · ${L.birth}—${L.death === null ? (L.alive ? '?' : '') : L.death} 年</span></div><button class="tl-icon" data-plife="${k}" title="收起"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
      <p class="tf-life-sum">${escTl(L.summary)}</p>
      <ol class="tf-life-list">${L.events.map((e: any) => `<li data-year="${Math.max(lo, Math.min(hi, e.year))}" class="k-${e.kind === 'elect' ? 'accession' : e.kind}"><i>${GL[e.kind] || '·'}</i><b>${G.HistoryDate.year(e.year)}<em>${e.month} 月</em></b><span>${escTl(e.text)}</span></li>`).join('')}</ol>`;
        el.hidden = false;
        for (const b of el.parentElement.querySelectorAll('[data-plife]'))
            b.classList.toggle('on', +b.dataset.plife === k && !b.closest('#tlPontiffLife'));
    }
    function renderDjCard() {
        const el = tlDollar('tlDj');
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
            for (let k: any = 0; k < O.segA.length; k++)
                if (S[O.segA[k]] !== S[O.segB[k]])
                    p.addPath(segPath[k]);
            djPath = { p, gone: !live };
        }
        else
            djPath = null;
        const nm = (k: any, at: any) => escTl(djNameAt(T[k], at)), djl = (k: any, at: any) => `<a class="tl-link" data-dj="${k}" title="看这个头衔的法理">${nm(k, at)}</a>`;
        const plink = (p: any, at: any) => p >= 0 && H.polities[p] ? `<a class="tl-link" data-focus="${p}" title="单独看这个国家">${escTl(polName(p, at, Math.max(1, countAt(p, at))))}</a>` : '—';
        const form = emp && HD.formAt ? HD.formAt(X, yy) : null, hd = live ? HD.holderAt(X, y) : -1;
        const kind = emp ? '法理帝国' + (form && HD.FORM_NAME[form] ? ' · ' + HD.FORM_NAME[form] : '') : '法理王国';
        const titleNow = djNameAt(X, yy), rootName = tlApp.noPrefix && X.bare ? X.bare + X.suffix : X.name;
        // 当年法理之内的列国（按面积；附庸单列）
        const yc = live ? y : yy, m = new Map();
        let tot: any = 0, none: any = 0;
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
        const M = [...m].sort((a: any, b: any) => b[1] - a[1]), mx = Math.max(1e-9, ...M.map((x: any) => x[1]));
        const hRealm = hd >= 0 ? realmAt(countryOf(hd, y), y) : -1;
        let held: any = 0;
        if (hRealm >= 0)
            for (const [c, w] of M)
                if (realmAt(c, yc) === hRealm)
                    held += w;
        const swatch = (c: any) => H.polities[c].color;
        const memHtml = M.length ? `<div class="tl-dj-mems">${M.slice(0, 8).map(([c, w]: any) => { const lg = liegeAt(c, yc); return `<a class="tl-dj-mem" data-focus="${c}" title="单独看这个国家"><i style="background:rgb(${swatch(c)})"></i><b>${escTl(polName(c, yc, Math.max(1, countAt(c, yc))))}${c === hd || (hd >= 0 && countryOf(hd, y) === c) ? '<small>持有者</small>' : lg >= 0 && lg !== c ? '<small>附庸</small>' : ''}</b><span><s style="width:${(w / mx * 100).toFixed(1)}%;background:rgb(${swatch(c)})"></s></span><u>${pct(w, tot)}</u></a>`; }).join('')}${M.length > 8 ? `<p class="tl-none">另有 ${M.length - 8} 国</p>` : ''}${none > 0 ? `<p class="tl-none">无国家的部族之地 ${pct(none, tot)}</p>` : ''}</div>` : '<p class="tl-none">法理之内已没有国家。</p>';
        // 下辖王国、承继帝国、上层法统、所属帝国
        const kings = emp ? T.filter((K: any) => K.rank === 'k' && djLive(K, yy) && HD.empAt(K, yy) === t) : [];
        const heirs = emp ? T.filter((C: any) => C.rank === 'e' && C.id !== t && djLive(C, yy) && HD.parentAt(C, yy) === t) : [];
        const chain = emp ? HD.chainAt(DJ, t, yy).slice(1) : [], inEmp = !emp && HD.empAt(X, yy) >= 0 ? HD.empAt(X, yy) : -1;
        // 历代持有者（同一位连续的合并）
        const hs: any = [];
        for (const [a, p] of X.holders || []) {
            if (hs.length && hs[hs.length - 1][1] === p)
                continue;
            hs.push([a, p]);
        }
        const hEnd = (k: any) => k + 1 < hs.length ? hs[k + 1][0] : gone !== null ? gone : H.E + 1;
        const hsHtml = hs.length ? `<ol class="tl-names">${hs.slice(-16).map(([a, p]: any, j: any, A: any) => { const k = hs.length - A.length + j; return `<li class="${y >= a && y < hEnd(k) ? 'cur' : ''}" data-year="${a}"><b>${shortDate(a)}</b><span>${p >= 0 && H.polities[p] ? escTl(nameWhen(p, a)) : '<small>空缺</small>'}</span><small>${Math.max(1, Math.round(hEnd(k) - a))} 年</small></li>`; }).join('')}${hs.length > 16 ? `<li class="none">……更早还有 ${hs.length - 16} 任</li>` : ''}</ol>` : '<p class="tl-none">从未有人持有。</p>';
        // 法理变动：牵涉这个头衔的事
        const touch = (e: any) => e.t === t || e.from === t || e.e === t || e.host === t || e.to === t;
        const evs = [];
        for (const e of DJ.events)
            if (touch(e)) {
                const tx = djEventText(e);
                if (tx)
                    evs.push([e.y, tx]);
            }
        const evHtml = evs.length ? `<ol class="tl-names tl-dj-evs">${evs.slice(-30).map(([a, tx]: any, j: any, A: any) => `<li class="${a <= y && (j + 1 >= A.length || A[j + 1][0] > y) ? 'cur' : ''}" data-year="${a}"><b>${shortDate(a)}</b><span>${escTl(tx)}</span></li>`).join('')}${evs.length > 30 ? `<li class="none">……更早还有 ${evs.length - 30} 件</li>` : ''}</ol>` : '<p class="tl-none">没有记录。</p>';
        const aliases = [...new Set((X.alias || []).map((a: any) => a[1]).filter(Boolean))];
        const vacSince = !live || hd >= 0 ? null : (() => { let s0: any = X.created; for (const [a, p] of X.holders || []) {
            if (a > y)
                break;
            if (p < 0)
                s0 = a;
        } return s0; })();
        el.style.setProperty('--dj', (X.color || [180, 170, 150]).join(','));
        el.innerHTML = `<button class="tl-icon tl-city-x" data-act="x" title="关闭（Esc）"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <p class="tl-city-eyebrow"><i class="tl-dj-sw"></i>${kind}</p><h3>${escTl(titleNow)}${!live ? `<small>${y < X.created ? '尚未创立' : '已消亡'}</small>` : hd < 0 ? '<small>空缺</small>' : ''}</h3>${titleNow !== rootName ? `<p class="tl-now">本名 ${escTl(rootName)}</p>` : ''}
      <dl><div><dt>${dateLabel(y)}</dt><dd>${live ? `法理之地 ${dir.length} 片${heir.length ? ` · 连同承继帝国 ${all.length} 片` : ''}` : y < X.created ? `${dateLabel(X.created)}创立` : `${dateLabel(gone)}消亡`}</dd></div>
        <div><dt>持有</dt><dd>${live ? (hd >= 0 ? plink(hd, y) + (tot > 0 ? `<small class="mute"> · 实控 ${pct(held, tot)}</small>` : '') : `空缺${vacSince !== null ? `<small class="mute"> · ${shortDate(vacSince)}起</small>` : ''}`) : '—'}</dd></div>
        <div><dt>创立</dt><dd>${dateLabel(X.created)}${X.founder >= 0 && H.polities[X.founder] ? ' · ' + plink(X.founder, X.created) : ''}</dd></div>
        ${gone !== null ? `<div><dt>消亡</dt><dd>${dateLabel(gone)}</dd></div>` : ''}
        ${chain.length ? `<div><dt>法统</dt><dd>法理上仍属 ${chain.map((e: any) => djl(e, yy)).join(' · ')}</dd></div>` : ''}
        ${inEmp >= 0 ? `<div><dt>所属帝国</dt><dd>${djl(inEmp, yy)}</dd></div>` : ''}
        ${aliases.length ? `<div><dt>别称</dt><dd>${aliases.slice(0, 3).map(escTl).join('、')}</dd></div>` : ''}</dl>
      ${form && HD.FORM_DESC[form] ? `<p class="tl-dj-form">${escTl(HD.FORM_DESC[form])}</p>` : ''}
      <h4 class="tl-sub">法理之内的国家<small>${live ? `${M.length} 国` : shortDate(yy) + ' 时'}</small></h4>${memHtml}
      ${emp ? `<h4 class="tl-sub">下辖法理王国<small>${kings.length ? kings.length + ' 个' : '无'}</small></h4>${kings.length ? `<ol class="tl-names tl-dj-kings">${kings.map((K: any) => { const kh = HD.holderAt(K, yy); return `<li><span>${nm(K.id, yy)}</span><small>${kh >= 0 && H.polities[kh] ? escTl(nameWhen(kh, yy)) : '空缺'}</small></li>`; }).join('')}</ol>` : '<p class="tl-none">诸王国的法理已直接并入帝国。</p>'}` : ''}
      ${heirs.length ? `<h4 class="tl-sub">立在其法理上的帝国<small>${heirs.length} 个</small></h4><p class="tl-dj-links">${heirs.map((C: any) => djl(C.id, yy)).join('、')}</p>` : ''}
      <h4 class="tl-sub">历代持有者<small>${hs.filter((x: any) => x[1] >= 0).length} 任</small></h4>${hsHtml}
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
    function popAt(i: any, y: any) { return populationSample(H.cityPop, i, y); }
    const alive = (c: any, y: any) => y >= c.founded && !(c.ruined && y >= c.ruined);
    function orderAt(y: any) {
        if (cityOrder && cityOrderYear === y)
            return cityOrder;
        const list: any = [];
        H.cities.forEach((c: any, i: any) => { if (alive(c, y)) {
            const p = popAt(i, y);
            if (p > 0)
                list.push([i, p]);
        } });
        list.sort((a: any, b: any) => b[1] - a[1]);
        cityOrder = list;
        cityOrderYear = y;
        return list;
    }
    function roadPathEntry(rd: any, bySite: any) {
        const p = new Path2D();
        for (const line of rd.lines)
            tlApp.map.addLine(p, line);
        return { year: rd.year, until: Math.min(bySite[rd.sa]?.ruined ?? Infinity, bySite[rd.sb]?.ruined ?? Infinity), imp: rd.imp, p };
    }
    // 航路：海运航线与内河航道（开通年代由港口建城与时代决定），按年代排序取前缀
    let lanePaths: any = [], laneDates: any = [], roadDates: any = [], laneCache: any = { n: -1 };
    function laneEntry(ln: any, bySite: any) {
        const p = new Path2D();
        for (const line of ln.lines)
            tlApp.map.addLine(p, line);
        const spans = ln.kind === 'sea' ? [[ln.year, Math.min(bySite[ln.sa]?.ruined ?? Infinity, bySite[ln.sb]?.ruined ?? Infinity)]] :
            ln.sas.map((i: any) => bySite[i]).filter(Boolean).map((c: any) => [Math.max(ln.year, c.founded, H.Y[3 * (H.nR + 1) + c.r]), c.ruined ?? Infinity]);
        return { kind: ln.kind, imp: ln.imp, spans: spans.filter(([open, close]: any) => open < close), p };
    }
    function transportDate(dates: any, year: any) {
        let lo: any = 0, hi: any = dates.length;
        while (lo < hi) {
            const m = (lo + hi) >> 1;
            if (dates[m] <= year) lo = m + 1;
            else hi = m;
        }
        return lo;
    }
    function lanePathsAt(y: any) {
        const lo = transportDate(laneDates, y);
        if (laneCache.n !== lo) {
            const out = { sea: { trunk: new Path2D(), regional: new Path2D() }, river: { trunk: new Path2D(), regional: new Path2D() } };
            for (const ln of lanePaths) {
                if (!ln.spans.some(([open, close]: any) => y >= open && y < close)) continue;
                out[ln.kind === 'river' ? 'river' : 'sea'][ln.imp === 'trunk' ? 'trunk' : 'regional'].addPath(ln.p);
            }
            laneCache = { n: lo, paths: out };
        }
        return laneCache.paths;
    }
    function drawHistoryLanes(c: any, lp: any, s: any, lv: any) {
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
    function roadPathsAt(y: any) {
        const lo = transportDate(roadDates, y);
        if (roadCache.n !== lo) {
            const paths: any = { trunk: new Path2D(), regional: new Path2D(), local: new Path2D() };
            for (const road of tlRoadPaths)
                if (road.year <= y && y < road.until) paths[road.imp].addPath(road.p);
            roadCache = { n: lo, paths };
        }
        return roadCache.paths;
    }
    function drawHistoryRoads(c: any, rp: any, s: any, lv: any) {
        const levels = lv >= 2 ? ['local', 'regional', 'trunk'] : lv ? ['regional', 'trunk'] : [];
        c.setLineDash([]);
        for (const imp of levels) {
            const st = TL_ROAD_STYLE[imp];
            c.strokeStyle = st[0];
            c.lineWidth = st[1] / s;
            c.stroke(rp[imp]);
        }
    }
    const METRO = 3e5; // 大都会：与现在的地图同一个门槛量级
    let holySet: any = null; // 圣城（与现在的地图同一批）：宗教创立以后才标
    function holyAt(i: any) { if (!holySet) {
        holySet = new Map();
        const D = tlApp.data;
        (H.cities || []).forEach((c: any, k: any) => { const cc = c.idx >= 0 && D && D.cities ? D.cities[c.idx] : null; if (cc && cc.holy && cc.holy.length)
            holySet.set(k, Math.min(...cc.holy.map((f: any) => H.religions[f] ? H.religions[f].founded : 0))); });
    } const y0 = holySet.get(i); return y0 !== undefined && year >= y0; }
    function drawTransport(c: any, map: any, ks: any, lv: any) {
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
    function drawCities(c: any, map: any, ks: any, free: any) {
        const v = map.view, W = map.W, s = v.s, zr = map.zoomRel(), lv = zr < 2.5 ? 0 : zr < 7 ? 1 : 2;
        // 废墟
        dots = [];
        H.cities.forEach((ct: any, i: any) => {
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
        let maxOwned: any = 1;
        for (let p: any = 0; p < polN.length; p++)
            if (ownedN[p] > maxOwned)
                maxOwned = ownedN[p];
        for (let p: any = 0; p < polN.length; p++)
            if (polN[p] > 0 && !isRebel(p, year)) {
                const c = capAt(p, year);
                if (c && c[1] >= 0 && alive(H.cities[c[1]], year)) {
                    const o = capOf.get(c[1]);
                    if (o === undefined || ownedN[p] > ownedN[o])
                        capOf.set(c[1], p);
                }
            }
        const { byCountry } = diplomacy.at(year), pact = byCountry.get(focusP)?.group;
        const inRealm = (i: any) => {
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
            let sx: any = null;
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
            let sc: any = p * (capP !== undefined ? 2 + 6 * Math.sqrt(ownedN[capP] / maxOwned) : 1);
            if (ctx === 'focus' && inRealm(i))
                sc *= 50;
            if (i === cardCity)
                sc = 1e15;
            cand.push([sc, i, p, sx, sy, capP]);
        }
        cand.sort((a: any, b: any) => b[0] - a[0]);
        const kept: any = [], named = [];
        let nd: any = 0, nn: any = 0;
        for (const [, i, p, sx0, sy, capP0] of cand) {
            const pin = i === cardCity;
            if (nd >= dotBudget && !pin)
                break;
            if (!pin && kept.some((q: any) => Math.abs(q[0] - sx0) < minSep && Math.abs(q[1] - sy) < minSep * 0.8))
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
    function drawArmies(c: any, map: any, ks: any, free: any) {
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
        marks.sort((a: any, b: any) => b.n - a.n);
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
    let armyDots: any = [];
    function drawCityNames(c: any, named: any, free: any) {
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
    function click(sx: any, sy: any) {
        if (!H)
            return false;
        if (G.MilitaryMap?.hit(sx, sy))
            return true;
        // 优先命中当年历史奇观与重大工程
        for (const wd of wonderDots) {
            if (Math.hypot(wd.x - sx, wd.y - sy) <= wd.r + 5) {
                G.PoiUI && G.PoiUI.openWonder(tlApp, wd.w);
                return true;
            }
        }
        if (tlWorkCache && G.PoiRender) {
            const mv = tlApp.map.view;
            const hitW = G.PoiRender.hitWork(sx, sy, tlWorkCache, { W: tlApp.map.W, vx: mv.x, vy: mv.y, s: mv.s }, 9);
            if (hitW) {
                G.PoiUI && G.PoiUI.openWork(tlApp, hitW.work, hitW.seg);
                return true;
            }
        }
        let best: any = -1, bd: any = 1e9;
        if (showCities)
            for (const d of dots) {
                const dd = Math.hypot(d.x - sx, d.y - sy);
                if (dd < d.r + 4 && dd < bd) {
                    bd = dd;
                    best = d.i;
                }
            }
        if (best < 0) {
            tlDollar('tlCity').hidden = true;
            cardCity = -1;
            if (layer === 'dejure') {
                const g = tlApp.map.toGrid(sx, sy), r = regionAtPoint(g[0], g[1]), t = r && H.dejure ? G.HistoryDejure.topAt(H.dejure, r, year) : -1; // 法理图层：点一片土地，看它所属的最高法理头衔
                if (t >= 0)
                    openDj(t);
                else {
                    closeDj();
                    renderLegendTl();
                }
                tlApp.map.draw();
                return false;
            }
            if (layer === 'religion') {
                const g = tlApp.map.toGrid(sx, sy), r = regionAtPoint(g[0], g[1]); // 宗教图层：点一片土地，看它当年所奉的宗教
                const f = r ? religionAt(r, year, cultureAt(r, year, stageAt(r, year))) : null;
                if (f !== null && f >= 0)
                    openRel(f);
                else {
                    closeRel();
                    renderLegendTl();
                }
                tlApp.map.draw();
                return false;
            }
            if (layer === 'prov') {
                const g = tlApp.map.toGrid(sx, sy), r = regionAtPoint(g[0], g[1]); // 省份图层按着色所用的全分辨率区块选取
                if (r)
                    openProv(r);
                else
                    closeProv();
                tlApp.map.draw();
                return false;
            }
            if (FOCUS_LAYERS.has(layer)) {
                const g = tlApp.map.toGrid(sx, sy), r = regionAtPoint(g[0], g[1]);
                const o = r ? ownerAt(r, year) : -1;
                if (o >= 0)
                    setFocus(o);
                else
                    clearFocus();
            }
            tlApp.map.draw();
            return false;
        }
        G.Person?.hide();
        closeProv();
        closeDj();
        closeRel();
        cardCity = best;
        renderCityCard();
        tlApp.map.draw();
        return true;
    }
    // ---------- 右栏折叠：二级标题可开可合，开合状态跨卡片记住 ----------
    const foldOpen = (() => { try {
        return new Set(JSON.parse(localStorage.getItem('tl-fold-open') || '[]'));
    }
    catch (e: any) {
        return new Set();
    } })();
    const saveFold = () => { try {
        localStorage.setItem('tl-fold-open', JSON.stringify([...foldOpen]));
    }
    catch (e: any) { } };
    const onFoldToggle = (e: any) => {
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
    function foldSubs(el: any, scope: any) {
        for (const h of [...el.querySelectorAll(':scope > h4.tl-sub')]) {
            const key = scope + ':' + (h.firstChild ? h.firstChild.textContent : '').trim();
            const d = document.createElement('details');
            d.className = 'tl-fold';
            d.dataset['fold'] = key;
            if (foldOpen.has(key))
                d.open = true;
            const sm = document.createElement('summary');
            sm.innerHTML = h.innerHTML;
            d.appendChild(sm);
            const body = document.createElement('div');
            body.className = 'tl-fold-body';
            let n: any = h.nextElementSibling;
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
    function sheetIn(el: any, key: any) { const k = String(key), same = el.dataset.sheet === k; el.dataset.sheet = k; if (el.hidden || same)
        return; el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }
    const fmtPop = (p: any) => p >= 1e6 ? Number((p / 1e6).toFixed(p >= 1e7 ? 0 : 2)) + ' 百万' : p >= 1e4 ? (p / 1e4).toFixed(p >= 1e5 ? 0 : 1).replace(/\.0$/, '') + ' 万' : Math.round(p).toLocaleString();
    function renderCityCard() {
        const el = tlDollar('tlCity'), c = H.cities[cardCity];
        if (!c) {
            el.hidden = true;
            return;
        }
        const i = cardCity;
        const civAt = (y: any) => { const p = ownerAt(c.r, y); return cultureDef(p >= 0 ? rulingCultureAt(H.polities[p], y) : cultureAt(c.r, y, stageAt(c.r, y))); };
        const fc = civAt(c.founded), kind = c.lost ? `古城 · ${H.ancient[c.ancient] ? H.ancient[c.ancient].name : ''}` : ({ port: '海港', 'island-port': '岛港', 'lake-port': '湖港', 'river-city': '河港', oasis: '绿洲', market: '集镇' } as Record<string, string>)[c.type] || '城市';
        const state = year < c.founded ? `尚未建城（${dateLabel(c.founded)}建城）` : c.ruined && year >= c.ruined ? `已是废墟（${dateLabel(c.ruined)}${escTl(c.cause)}）` : '城市存在';
        const evs = H.events.filter((e: any) => e.city === i || (e.kind === 'plague' && e.r === c.r)).slice(0, 6);
        const absorbed = G.FortLifecycle.linked(H.forts || [], i, year, true);
        el.innerHTML = `<button class="tl-icon tl-city-x" data-act="x" title="关闭"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <p class="tl-city-eyebrow">${escTl(kind)}</p><h3>${escTl(cityName(i, Math.max(c.founded, Math.min(year, c.ruined ? c.ruined - 1 / 12 : endTime()))))}${c.ruined && year >= c.ruined ? '<small>遗址</small>' : ''}</h3>${(() => { const nm = cityName(i, Math.max(c.founded, Math.min(year, c.ruined ? c.ruined - 1 / 12 : endTime()))); return c.names && nm !== c.name ? `<p class="tl-now">${c.ruined ? '末名' : '今名'} ${escTl(c.name)}</p>` : ''; })()}
      <dl><div><dt>${dateLabel(year)}</dt><dd>${state}</dd></div>${(() => { if (!c.r || !alive(c, year))
            return ''; const p = ownerAt(c.r, year); if (p < 0)
            return '<div><dt>归属</dt><dd>部族地带</dd></div>'; const country = countryOf(p, year), n = countAt(country, year); const cp = capAt(country, year); return `<div><dt>归属</dt><dd><a class="tl-link" data-focus="${country}" title="单独看这个国家">${escTl(polName(country, year, n))}</a>${isRebel(p, year) ? ' · ' + escTl(polName(p, year, 1)) + '控制' : cp && cp[1] === i ? ' · 都城' : ''}</dd></div>`; })()}<div><dt>建城</dt><dd>${dateLabel(c.founded)}${fc ? ' · ' + escTl(fc.name) : ''}</dd></div>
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
            const parts = [g.watch ? `城防兵 ${g.watch.toLocaleString('zh-CN')}` : '', ...g.standing.map((x: any) => `${G.MilitaryUI.unitName(x.unit)} ${x.n.toLocaleString('zh-CN')}`), g.fort ? `关堡戍卒 ${g.fort.toLocaleString('zh-CN')}` : ''].filter(Boolean);
            return `<div><dt>守军</dt><dd><b class="tl-garrison">${g.total.toLocaleString('zh-CN')}</b> 人 · ${escTl(G.MilitaryUI.sysName(g.sys))}${walls ? '' : ' · 无城墙'}<br><small class="mute">${escTl(parts.join('、'))}</small></dd></div>`;
        })()}
      ${absorbed.map(([fort, st]: any) => `<div><dt>旧关沿革</dt><dd>${escTl(tlApp.nameOf('fort:' + fort.id, fort.name))} · ${dateLabel(fort.year)}建造，${dateLabel(st.since)}并入已有聚落</dd></div>`).join('')}<div title="城市规模按独立城市模型估算"><dt>鼎盛</dt><dd>${dateLabel(c.peakYear)}</dd></div>${c.lost ? `<div><dt>结局</dt><dd>${dateLabel(c.ruined)}${escTl(c.cause)}</dd></div>` : ''}</dl>
      ${c.names ? `<h4 class="tl-sub">名称沿革<small>${new Set(c.names.map((x: any) => x[1])).size} 个名字</small></h4>${namesHtml(c.names, c.ruined || H.E)}` : ''}
      ${evs.length ? `<h4 class="tl-sub">城中大事<small>${evs.length} 件</small></h4><ul>${evs.map((e: any) => `<li><b>${shortDate(e.time)}</b>${escTl(unpre(e.text))}</li>`).join('')}</ul>` : ''}
      ${(() => {
            if (!G.MilitaryUI)
                return '';
            const L = G.MilitaryUI.siegesOf(H, i).filter((x: any) => x.startTime <= year + 1 / 12);
            if (!L.length)
                return '';
            const MU = G.MilitaryUI;
            return `<h4 class="tl-sub">攻守城<small>${L.length} 次</small></h4><ol class="tl-sieges">${L.slice(-6).reverse().map((x: any) => { const won = x.status === 'won', live = x.resultTime > year; return `<li data-siege="${escTl(x.id)}" title="查看战报"><b>${shortDate(x.startTime)}</b><span>${escTl(MU.name(H, x.attacker, x.startTime))} 攻 · 守军 ${MU.short(x.siege.garrison.total)}<small>${escTl(MU.POSTURE[x.siege.posture])}${x.siege.relief.n ? ' · 援军 ' + MU.short(x.siege.relief.n) : ''}</small></span><em class="${live ? 'live' : won ? 'win' : 'lose'}">${live ? '围城中' : escTl(MU.SIEGE_OUT[x.siege.outcome])}</em></li>`; }).join('')}</ol>`;
        })()}
      <div class="tl-city-acts">${alive(c, year) ? '<button data-act="person">生成人物</button>' : ''}${absorbed.map(([fort]: any) => `<button data-act="fort" data-fort="${escTl(fort.id)}">查看旧关</button>`).join('')}<button data-act="found">跳到建城</button><button data-act="peak">跳到鼎盛</button>${c.ruined ? '<button data-act="ruin">跳到毁弃</button>' : ''}<button data-act="fly">放大</button></div>`;
        foldSubs(el, 'city');
        sheetIn(el, 'c' + i);
        vig(el, c.fort ? 'fort' : (c.ruined > 0 && year >= c.ruined) || !alive(c, year) ? 'ruin' : 'city');
        el.hidden = false;
    }
    // 名称沿革列表（城市卡与省份卡共用）：当年用的那个名字高亮，点一行跳到那一年
    function namesHtml(L: any, endY: any) {
        return `<ol class="tl-names">${L.map((x: any, k: any) => {
            const b = k + 1 < L.length ? L[k + 1][0] : endY + 1, on = year >= x[0] && year < b, who = x[3] >= 0 && H.polities[x[3]] ? nameWhen(x[3], x[0]) : '';
            return `<li class="${on ? 'cur' : ''}" data-year="${x[0]}" title="跳到${dateLabel(x[0])}"><b>${shortDate(x[0])}</b><span>${escTl(x[1])}</span><small>${escTl(NM_WHY[x[2]] || '')}${who ? ' · ' + escTl(who) : ''}</small></li>`;
        }).join('')}</ol>`;
    }
    // ---------- 省份卡：一个省的名字、设立、析置与撤销；这片土地历代所属的省（含已撤销的） ----------
    function provSeqOf(r: any) {
        const L = H.provLog, out: any = [];
        if (!L)
            return out;
        for (let k: any = L.off[r]; k < L.off[r + 1]; k++) {
            const y = L.year[k], v = L.val[k], last = out[out.length - 1];
            if (last && last[2] === null && last[1] === v)
                continue;
            if (last && last[2] === null)
                last[2] = y;
            if (v >= 0)
                out.push([y, v, null]);
        }
        return out.map((x: any) => [x[0], x[1], x[2] === null ? (H.provinces[x[1]].abolished ?? H.E + 1) : x[2]]).filter((x: any) => x[2] > x[0]); // 同一年设了又撤的过渡省略去
    }
    function openProv(r: number) {
        G.Person?.hide();
        closeDj();
        closeRel();
        if (focusP >= 0) clearFocus();
        const seq = provSeqOf(r);
        const now = provAt(r, year), o = ownerAt(r, year);
        let v: any = now >= 0 && o >= 0 ? now : -1;
        if (v < 0 && seq.length) {
            const before = seq.filter((x: any) => x[0] <= year);
            v = (before.length ? before[before.length - 1] : seq[0])[1];
        }
        provCard = { r, v, seq };
        tlDollar('tlCity').hidden = true;
        cardCity = -1;
        renderProvCard();
    }
    function closeProv() { if (!provCard)
        return; provCard = null; provPath = null; tlDollar('tlProv').hidden = true; }
    function provRegionsAt(v: any, y: any) { const S = []; for (let k: any = 1; k <= H.nR; k++)
        if (provAt(k, y) === v && ownerAt(k, y) >= 0)
            S.push(k); return S; }
    function renderProvCard() {
        const el = tlDollar('tlProv');
        if (!provCard) {
            el.hidden = true;
            return;
        }
        const { r, v, seq } = provCard, ab = (v: any) => { const a = H.provinces[v].abolished; return a !== null && a !== undefined ? a : null; };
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
            for (let k: any = 0; k < O.segA.length; k++)
                if (S[O.segA[k]] !== S[O.segB[k]])
                    p.addPath(segPath[k]);
            provPath = { p, gone: !live };
        }
        else
            provPath = null;
        const own = live && regs.length ? ownerAt(regs[0], year) : -1, nm = provName(v, yy);
        const seatR = (() => { let s: any = X.seats && X.seats.length ? X.seats[0][1] : -1; for (const x of X.seats || []) {
            if (x[0] > yy)
                break;
            s = x[1];
        } return s; })();
        const seatC = (() => { if (X.creationSeat && yy >= X.creationSeat[0])
            return X.creationSeat[1]; const L = seatR > 0 ? cityByRegion.get(seatR) : null; let b: any = -1, bp: any = 0; if (L)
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
        const plink = (p: any, y: any) => `<a class="tl-link" data-focus="${p}" title="单独看这个国家">${escTl(nameWhen(p, y))}</a>`;
        const pvl = (w: any, y: any) => `<a class="tl-link" data-pv="${w}" data-y="${y}">${escTl(provName(w, y))}</a>${ab(w) !== null && ab(w) <= year ? '<em class="tl-ab">已撤</em>' : ''}`;
        const kids = (X.children || []).filter((w: any) => H.provinces[w]), heirs = a1 !== null ? kids.filter((w: any) => H.provinces[w].created >= a1 - 1) : [], splits = kids.filter((w: any) => !heirs.includes(w));
        // 历属：省的主人更替（同一主人连续的合并）
        const own2: any = [];
        for (let i: any = 0; i < X.hist.length; i += 3) {
            const p = X.hist[i + 1], y = X.hist[i];
            if (y >= end)
                break;
            if (own2.length && own2[own2.length - 1][1] === p)
                continue;
            own2.push([y, p]);
        }
        const nOld = new Set((X.names || [[0, X.name]]).map((x: any) => x[1])).size;
        el.innerHTML = `<button class="tl-icon tl-city-x" data-act="x" title="关闭"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
      <p class="tl-city-eyebrow">省份${own >= 0 ? ' · ' + escTl(nameWhen(own, year)) : ''}</p><h3>${escTl(nm)}${a1 !== null && year >= a1 ? '<small>已撤销</small>' : ''}</h3>${a1 === null && nm !== X.name ? `<p class="tl-now">今名 ${escTl(X.name)}</p>` : ''}
      <dl><div><dt>${dateLabel(year)}</dt><dd>${live ? `辖 ${regs.length} 块疆土` : year < a0 ? `尚未设置（${dateLabel(a0)}设）` : `已撤销（${dateLabel(a1)}）`}</dd></div>
        <div><dt>设立</dt><dd>${dateLabel(a0)} · ${escTl(NM_WHY[X.why === 'pop' ? 'splitPop' : X.kind] || '设置')}${firstName ? ' · ' + plink(first, a0) : ''}</dd></div>
        ${seatC >= 0 ? `<div><dt>治所</dt><dd>${escTl(cityName(seatC, yy))}</dd></div>` : ''}
        ${a1 !== null ? `<div><dt>撤销</dt><dd>${dateLabel(a1)} · ${escTl(AB_WHY[X.why] || '撤销')}</dd></div>` : ''}
        ${heirs.length ? `<div><dt>改置</dt><dd>${heirs.map((w: any) => pvl(w, H.provinces[w].created)).join('、')}</dd></div>` : ''}
        ${X.parents && X.parents.length ? `<div><dt>前身</dt><dd>${X.parents.filter((w: any) => H.provinces[w]).map((w: any) => pvl(w, Math.max(H.provinces[w].created, a0 - 1))).join('、')}</dd></div>` : ''}
        ${splits.length ? `<div><dt>析出</dt><dd>${splits.slice(0, 6).map((w: any) => pvl(w, H.provinces[w].created)).join('、')}${splits.length > 6 ? ` 等 ${splits.length} 省` : ''}</dd></div>` : ''}</dl>
      <h4 class="tl-sub">名称沿革<small>${nOld > 1 ? nOld + ' 个名字' : '未曾改名'}</small></h4>${namesHtml(X.names || [[a0, X.name, X.kind, first]], end)}
      ${own2.length > 1 ? `<h4 class="tl-sub">历属<small>${own2.length} 次易主</small></h4><ol class="tl-names">${own2.slice(0, 14).map(([y, p]: any, k: any) => `<li class="${year >= y && year < (k + 1 < own2.length ? own2[k + 1][0] : end) ? 'cur' : ''}" data-year="${y}"><b>${shortDate(y)}</b><span>${p >= 0 && H.polities[p] ? escTl(nameWhen(p, y)) : '—'}</span></li>`).join('')}${own2.length > 14 ? `<li class="none">……另有 ${own2.length - 14} 次</li>` : ''}</ol>` : ''}
      ${seq.length > 1 ? `<h4 class="tl-sub">此地历代所属<small>${new Set(seq.map((x: any) => x[1])).size} 个省 · ${new Set(seq.filter((x: any) => ab(x[1]) !== null && ab(x[1]) <= year).map((x: any) => x[1])).size} 个已撤销</small></h4><ol class="tl-names tl-seq">${seq.map((x: any) => `<li class="${x[1] === v ? 'sel' : ''}${year >= x[0] && year < x[2] ? ' cur' : ''}" data-pv="${x[1]}" data-y="${x[0]}"><b>${shortDate(x[0])}</b><span>${escTl(provName(x[1], x[0]))}${provName(x[1], x[2] - 1) !== provName(x[1], x[0]) ? `<small> → ${escTl(provName(x[1], x[2] - 1))}</small>` : ''}</span><small>${shortDate(x[0])}–${x[2] > H.E && ab(x[1]) === null ? '今' : shortDate(x[2])}${ab(x[1]) !== null ? ' · 撤' : ''}</small></li>`).join('')}</ol>` : ''}
      <div class="tl-city-acts">${live ? '<button data-act="person">生成人物</button>' : ''}<button data-act="made">跳到设立</button>${a1 !== null ? '<button data-act="gone">跳到撤销</button>' : ''}<button data-act="fly">定位</button></div>`;
        foldSubs(el, 'prov');
        sheetIn(el, 'p' + v);
        vig(el, 'city');
        el.hidden = false;
    }
    // ---------- 单国视角 ----------
    const lifeEnd = (p: any) => { const q = H.polities[p]; return q.died === null || q.died === undefined ? H.E : q.died; };
    const pct = (a: any, b: any) => { const v = b > 0 ? a / b * 100 : 0; return v >= 10 || v === 0 ? Math.round(v) + '%' : v >= 1 ? v.toFixed(1).replace(/\.0$/, '') + '%' : '<1%'; };
    let focusExt: any = null;
    function extSeries(set: any) {
        const O = H.own, d: any = [];
        for (let r: any = 1; r <= H.nR; r++) {
            const times = new Set();
            for (let k: any = O.off[r]; k < O.off[r + 1]; k++) {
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
            let prev: any = new Set();
            for (const y of [...times].sort((a: any, b: any) => a - b)) {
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
        const idx = Array.from({ length: d.length / 3 }, (_: any, k: any) => k * 3).sort((a: any, b: any) => d[a] - d[b]);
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
    function countAt(p: any, y: any) { let n: any = 0; for (let r: any = 1; r <= H.nR; r++) {
        const o = ownerAt(r, y);
        if (belongsTo(o, p, y))
            n++;
    } return n; }
    const nameWhen = (p: any, y: any) => polName(p, y, countAt(p, y) || H.polities[p].peakN);
    function lineageOf(p: any) {
        const set = new Set([p]);
        if (!focusLinOn)
            return set;
        const P = H.polities, lins = new Set([P[p].lin]);
        for (let it: any = 0; it < 3; it++) {
            P.forEach((q: any, i: any) => { if (lins.has(q.lin))
                set.add(i); });
            for (const i of [...set]) {
                const q = P[i];
                if (q.restoreOf >= 0)
                    lins.add(P[q.restoreOf].lin);
            }
            P.forEach((q: any, _i: any) => { if (q.restoreOf >= 0 && set.has(q.restoreOf))
                lins.add(q.lin); });
        }
        P.forEach((q: any, i: any) => { if (lins.has(q.lin))
            set.add(i); });
        return set;
    }
    function setFocus(p: any, fly: any = true) {
        feedSig = '';
        setTimeout(renderFeed, 0);
        if (!H || p < 0)
            return;
        G.Person?.hide();
        closeDj();
        closeRel();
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
        for (let r: any = 1; r <= H.nR; r++)
            if (belongsTo(ownerAt(r, focusPeak.year), p, focusPeak.year) || (ownerAt(r, focusPeak.year) === p && isRebel(p, focusPeak.year)))
                S[r] = 1;
        const O = H.outline;
        ghostPath = new Path2D();
        for (let k: any = 0; k < O.segA.length; k++)
            if (S[O.segA[k]] !== S[O.segB[k]])
                ghostPath.addPath(segPath[k]);
        if (year < q.born || (q.died != null && year > q.died))
            setYear(q.born);
        else
            setYear(year);
        tlDollar('tlCity').hidden = true;
        cardCity = -1;
        closeProv();
        renderFocus();
        dirty = true;
        const life = tlDollar('tlLife');
        life.hidden = false;
        life.style.left = (tOf(q.born) * 100) + '%';
        life.style.width = ((tOf(lifeEnd(p)) - tOf(q.born)) * 100) + '%';
        const c = capAt(p, Math.min(Math.max(year, q.born), lifeEnd(p)));
        if (fly && c)
            tlApp.map.flyTo(H.cx[c[2]], H.cy[c[2]], Math.max(1.6, tlApp.map.zoomRel()));
        renderLegendTl();
        tlApp.map.draw();
        G.PowerRank?.onYear();
    }
    function clearFocus() { focusP = -1; focusLin = null; ghostPath = null; feedSig = ''; setTimeout(renderFeed, 0); tlDollar('tlFocus').hidden = true; tlDollar('tlLife').hidden = true; dirty = true; renderLegendTl(); tlApp.map.draw(); G.PowerRank?.onYear(); }
    function clearDetails() { tlDollar('tlCity').hidden = true; cardCity = -1; closeProv(); closeDj(); closeRel(); if (feedAllOpen)
        toggleFeedAll(false); clearFocus(); }
    const PV_KIND: any = { establish: '初置', 'from-state': '以国为省', conquer: '攻取改隶', inherit: '承继', secede: '割据而得', reform: '改制', split: '析置' };
    const RTYPE: Record<string, string> = { monotheist: '一神天启', dualist: '光暗二元', polytheist: '多神信仰', dharmic: '轮回觉悟', ancestral: '祖灵礼教', shamanic: '萨满万灵', philosophy: '哲学教化' };
    const GOVS = { bureaucratic: '官僚制', feudal: '封建制', tribal: '部族制', mercantile: '商贸型', temple: '神庙型' };
    function focusOrigin(p: any, y: any) {
        const q = H.polities[p], nm = (i: any, at: any) => `<a class="tl-link" data-focus="${i}">${escTl(nameWhen(i, at))}</a>`;
        const ORIG: any = { split: (i: any) => `由${nm(i, q.born - 1)}分裂而来`, secede: (i: any) => `脱离${nm(i, q.born - 1)}自立`, dynasty: (i: any) => `取代${nm(i, q.born - 1)}（改朝换代）`, revolt: (i: any) => `由反抗${nm(i, q.born)}的起义建立`, colony: (i: any) => `${nm(i, q.born)}的移民渡海所建的殖民城邦` };
        const origin = q.parents.filter((x: any) => x.kind !== 'restore').map((x: any) => (ORIG[x.kind] || ((i: any) => `承${nm(i, q.born - 1)}`))(x.id)).join('；') || (q.rtype ? '起义' : '自立建国');
        return origin + (q.restoreOf >= 0 && y >= q.restoreYear ? `；${dateLabel(q.restoreYear)}复兴${nm(q.restoreOf, Math.min(q.restoreYear - 1, H.polities[q.restoreOf].peakYear))}` : '')
            + (q.mandateOf >= 0 && q.mandateYear != null && y >= q.mandateYear ? `；${dateLabel(q.mandateYear)}据有${nm(q.mandateOf, Math.min(q.mandateYear - 1, H.polities[q.mandateOf].peakYear))}故地，承其法统` : '');
    }
    // 君主的一生：读历史里已有的世系与编年史，写成一份生平（出身、上位、在位大事、结局、史评）
    function showRulerLife(i: any) {
        const el = tlDollar('tlRulerLife');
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
        const GL: any = { birth: '生', youth: '学', marry: '婚', accession: '位', rule: '政', reign: '事', war: '兵', revolt: '乱', idea: '思', child: '子', heir: '储', death: L.fate === 'reigning' ? '今' : '卒' };
        el.dataset.i = String(i);
        el.hidden = false;
        el.innerHTML = `<header><div><small>君主生平 · ${escTl(L.mark)}</small><b>${escTl(L.who)}</b><span>${escTl(L.state)} · ${escTl(L.title)} · ${escTl(L.accLabel)} · ${L.birth}—${L.death === null ? '' : L.death} 年</span></div><button class="tl-icon" data-life="${i}" title="收起"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></header>
      <p class="tf-life-sum">${escTl(L.summary)}</p>
      <ol class="tf-life-list">${L.events.map((e: any) => `<li data-year="${Math.max(H.polities[focusP].born, Math.min(lifeEnd(focusP), e.year))}" class="k-${e.kind}"><i>${GL[e.kind] || '·'}</i><b>${G.HistoryDate.year(e.year)}<em>${e.month} 月</em></b><span>${escTl(e.text)}</span></li>`).join('')}</ol>`;
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    function renderFocus() {
        const el = tlDollar('tlFocus'), p = focusP, q = H.polities[p], end = lifeEnd(p), P = H.polities;
        const nm = (i: any, y: any) => `<a class="tl-link" data-focus="${i}">${escTl(nameWhen(i, y))}</a>`;
        const ENDK: any = { conquer: (i: any) => `为${nm(i, end)}所灭`, dynasty: (i: any) => `被${nm(i, end)}取代`, overthrow: (i: any) => `被起义推翻，${nm(i, end)}代之`, restore: (i: any) => `${dateLabel(P[i].restoreYear)}由${nm(i, P[i].restoreYear)}复国` };
        const endTxt = q.died === null || q.died === undefined ? '延续至今' : (q.children.filter((x: any) => ENDK[x.kind]).map((x: any) => ENDK[x.kind](x.id)).join('；') || '消亡');
        // 帝号：法理上的最高名分，称帝以后国势再衰也还在，亡国或称臣才废
        const EL = q.emp || [], empTxt = EL.length ? Array.from({ length: EL.length / 2 }, (_: any, k: any) => { const a = EL[2 * k], b = EL[2 * k + 1]; return `${dateLabel(a)}称帝 — ${b === null || b === undefined ? (q.died === null || q.died === undefined ? '至今' : dateLabel(end)) : dateLabel(b)}`; }).join('；') : '';
        // 历代辖省
        const pv: any = [];
        H.provinces.forEach((X: any, v: any) => { const hh = X.hist; for (let i: any = 0; i < hh.length; i += 3)
            if (hh[i + 1] === p) {
                const a = hh[i], b = i + 3 < hh.length ? hh[i + 3] : (X.abolished !== null && X.abolished !== undefined ? Math.min(X.abolished, end) : end);
                pv.push([a, b, provName(v, a), PV_KIND[hh[i + 2]] || '', X.abolished !== null && X.abolished !== undefined && X.abolished <= b + 1]);
            } });
        pv.sort((a: any, b: any) => a[0] - b[0]);
        const revs = H.events.filter((e: any) => e.kind === 'revolt' && e.q === p), OUT: any = { suppress: '被镇压', dissolve: '自行瓦解', state: '割据成国', overthrow: '推翻王朝' };
        const evAll = H.events.filter((e: any) => e.kind !== 'revolt' && e.kind !== 'suppress' && (diplomacy.concerns(e, p) || e.p === p || e.q === p || e.paths?.some((t: any)=>t.country===p) || (e.kids && e.kids.includes(p))));
        // 从兴起到衰亡都要看得到：事件多时先略去改隶、析置之类的琐事，再多就只保留开头、结尾各 30 件与中间的大事
        const MINOR = new Set(['transfer', 'provSplit', 'provRedraw', 'migrate', 'hordeJoin', 'disaster']);
        let evs: any = evAll.length > 40 ? evAll.filter((e: any) => !MINOR.has(e.kind) || (e.kind === 'disaster' && e.dead >= 1e5)) : evAll; // 死人多的大灾仍是一国大事
        // 战争只是一国大事的一部分：只记有得失的战争，且至多占编年的三成（取得失最大的几场），过程与伤亡见“兵制与战史”
        {
            const wars = evs.filter((e: any) => e.kind === 'campaign' && (e.major || e.gain >= 2 || (e.gain >= 1 && (e.p === p || e.q === p)))), other = evs.filter((e: any) => e.kind !== 'campaign'), cap = Math.max(6, Math.round(other.length * 0.45));
            const keep = new Set(wars.slice().sort((a: any, b: any) => (b.major ? 1 : 0) - (a.major ? 1 : 0) || (b.gain || 0) - (a.gain || 0)).slice(0, cap));
            // 同一月里已有灭国、破都、称臣、归并的记载时，不再重复记那场战争
            const told = new Set(other.filter((e: any) => ['annex', 'sack', 'vassal', 'nomad', 'union', 'uncrown', 'defeat'].includes(e.kind)).map((e: any) => Math.round(e.time * 12) + ':' + [e.p, e.q].sort().join(',')));
            evs = evs.filter((e: any) => e.kind !== 'campaign' || (keep.has(e) && !told.has(Math.round(e.time * 12) + ':' + [e.p, e.q].sort().join(','))));
        }
        // 君主的非常之死也是一国大事：战殁、遇弑、被废、国破被俘、殉国——与战史、政变、亡国同年对得上
        {
            const R = q.rulers || [], FATE = G.RulerLife ? G.RulerLife.FATE : {}, NOTE = new Set(['battle', 'murdered', 'deposed', 'captive', 'suicide', 'killed']);
            const wars = H.events.filter((e: any) => e.kind === 'campaign' && (e.p === p || e.q === p));
            R.forEach((r: any, i: any) => {
                if (!NOTE.has(r[8]))
                    return;
                const t = i + 1 < R.length ? R[i + 1][0] : end;
                let why: any = '';
                if (r[8] === 'battle') {
                    let w: any = null, bd: any = 3;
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
                evs.push({ kind: 'ruler', time: t, year: t, p, text: `${r[2] || '君主'}${r[1]}${FATE[r[8]] || ''}${why}（在位 ${G.HistoryDate.duration(r[0], t)}）`, major: true });
            });
            evs.sort((a: any, b: any) => a.time - b.time);
        }
        const KEEP = new Set(['plague', 'depop', 'prosper', 'ruler', 'displacement', 'mageState', 'resettle']); // 户口的大起大落与君主的非常之死，事多时也不略去
        if (evs.length > 90)
            evs = evs.filter((e: any, i: any) => i < 30 || i >= evs.length - 30 || e.allianceId != null || e.major || KEEP.has(e.kind));
        const lin = [...focusLin].sort((a: any, b: any) => P[a].born - P[b].born);
        const pc = Array.isArray(q.color) ? q.color.join(',') : String(q.color), alive0 = q.died === null || q.died === undefined;
        const sec = (title: any, extra: any, body: any, cls: any = '') => `<section class="tf-sec ${cls}"><h4><span>${title}</span>${extra ? `<small>${extra}</small>` : ''}</h4>${body}</section>`;
        const ord = (i: any) => String(i + 1).padStart(2, '0');
        // 思潮与国力：两条国力刻度 + 思潮标签
        const ideasHtml = q.ideaAdopt && q.ideaAdopt.length && H.ideas ? (() => {
            const MIL: any = { iron: 1, feudal: 0.5, gunpowder: 1.5, manufactory: 0.5 }, ADM: any = { bureau: 1, law: 0.5, coin: 0.5, academy: 0.5, print: 0.5, mageGuild: 0.35 };
            let m: any = 0, a: any = 0;
            for (const [k] of q.ideaAdopt) {
                const idea = H.ideas[k];
                if (!idea) continue;
                m += MIL[idea.id] || 0;
                a += ADM[idea.id] || 0;
            }
            const meter = (cls: any, label: any, v: any, mx: any, desc: any) => { const k = Math.round(Math.min(1, v / mx) * 12); return `<div class="tf-meter ${cls}"><b>${label}</b><i>${Array.from({ length: 12 }, (_: any, j: any) => `<s${j < k ? ' class="on"' : ''}></s>`).join('')}</i><em>${Math.round(Math.min(1, v / mx) * 100)}</em><small>${v ? desc : '尚无'}</small></div>`; };
            const KIND: any = { mil: '军事', adm: '治理', sea: '可远洋殖民' }, seen = new Set();
            const tags = q.ideaAdopt.map(([k, t]: [number, number]) => { const I = H.ideas[k]; if (!I) return ''; const kc = MIL[I.id] || I.mil ? 'mil' : ADM[I.id] ? 'adm' : I.id === 'navigation' ? 'sea' : ''; if (kc)
                seen.add(kc); return `<li class="${kc}" data-year="${t}"${I.arcane ? ` title="${escTl(I.cause+' · '+I.desc)}"` : kc ? ` title="${KIND[kc]}"` : ''}><b>${shortDate(t)}</b>${I.arcane?'魔法 · ':''}${escTl(I.name)}</li>`; }).join('');
            return sec('思潮与国力', `接纳 ${q.ideaAdopt.length} 条`, `<div class="tf-meters">${meter('mil', '军事', m, 3.5, '冶铁、骑士、火器……带来的战场优势')}${meter('adm', '治理', a, 3, '官僚、律法、货币……带来的赋税、管辖与稳定')}</div><ul class="tf-tags tf-fade">${tags}</ul>${seen.size ? `<p class="tf-key">${[...seen].map((k: any) => `<span class="${k}">${KIND[k]}</span>`).join('')}</p>` : ''}`);
        })() : '';
        // 政府组织：分阶段的制度演进
        const steps = G.AdminSys.stages(q);
        const govHtml = steps.length ? sec('官制沿革', '<span id="tlFocusGovStyle"></span>', `<ol class="tf-steps">${steps.map((g: any, i: any) => `<li data-year="${g[0]}" data-end="${i + 1 < steps.length ? steps[i + 1][0] : end + 1}"><i>${ord(i)}</i><span>${escTl(g[1])}</span><b>${shortDate(g[0])}</b></li>`).join('')}</ol>`) : '';
        // 君主世系：族谱竖线 + 在位长短
        const rulerChanged = !!q.creationCurrent?.rulerUnresolved;
        const R = q.rulers || [], rEnd = (i: any) => i + 1 < R.length ? R[i + 1][0] : end;
        const rName = (s: any) => { const t = String(s).split(' '); return t.length === 2 ? `<em>${escTl(t[0])}</em>${escTl(t[1])}` : escTl(s); };
        const HS = q.houses || [], manyHouses = HS.length > 1; // 一个国家的历代统治家族
        // 君主世系：上面一条按年代排开的王朝色带（竖线为当前年份），下面按王朝分组，每组可展开看历代君主
        const HC = ['#8d6a3f', '#4f6d8f', '#8a4b5c', '#4f7a5a', '#7a5f9a', '#9a7a3a', '#5d7f86', '#94593c'];
        const houseEnd = (k: any) => k + 1 < HS.length ? HS[k + 1][0] : end + 1, span0 = Math.max(1, end + 1 - q.born);
        const enchanted=new Map(q.mageReigns?.map((m: any)=>[m.i,m]));
        const rulersOf = (k: any) => R.map((r: any, i: any) => [r, i]).filter(([r]: any) => manyHouses ? r[3] === k : true);
        const rulersHtml = R.length ? sec('历代君主', `${HS.length} 朝 · ${R.length} 位${enchanted.size?` · 法师 ${enchanted.size} 位`:''}`, `<div class="tf-reign-now" id="tlReignNow"></div><div class="tf-life" id="tlRulerLife" hidden></div>
      <div class="tf-dyn-strip">${HS.map((x: any, k: any) => `<i data-year="${x[0]}" data-end="${houseEnd(k)}" title="${escTl(x[1])} · ${shortDate(x[0])} 起" style="left:${(x[0] - q.born) / span0 * 100}%;width:${Math.max(.6, (houseEnd(k) - x[0]) / span0 * 100)}%;background:${HC[k % HC.length]}"></i>`).join('')}<u id="tlReignMark"></u></div>
      <div class="tf-dyns">${HS.map((x: any, k: any) => {
            const list = manyHouses ? rulersOf(k) : rulersOf(0), yrs = Math.max(0, houseEnd(k) - x[0]);
            return `<details class="tf-dyn" data-dy="${x[0]}" data-de="${houseEnd(k)}"><summary><i style="background:${HC[k % HC.length]}"></i><span><b>${escTl(x[1])}</b><small>${shortDate(x[0])} — ${k + 1 < HS.length ? shortDate(HS[k + 1][0]) : (rulerChanged ? '终局调整前' : alive0 ? '至今' : shortDate(end))} · ${Math.round(yrs)} 年 · ${list.length} 位${k && x[2] ? ' · 政变夺位' : ''}</small></span></summary>
        <ol class="tf-reigns">${list.slice(0, 120).map(([r, i]: any) => { const last = i + 1 >= R.length; return `<li data-year="${r[0]}" data-end="${last ? end + 1 : R[i + 1][0]}" title="${escTl((G.RulerLife.ACC[G.RulerLife.accession(H, p, i)] || '') + (r[8] && G.RulerLife.FATE[r[8]] ? ' · ' + G.RulerLife.FATE[r[8]] : ''))}"><em>${i + 1}</em><span>${rName(r[1])}<small>${enchanted.has(i)?'法师 · ':''}${escTl(r[2])}</small></span><b>${shortDate(r[0])}</b><s>${last ? (rulerChanged ? '终局调整前' : alive0 ? '在位' : '末代') : G.HistoryDate.duration(r[0], rEnd(i), true)}</s><button class="tf-life-btn" data-life="${i}" title="生成这位君主的一生">生平</button></li>`; }).join('')}${list.length > 120 ? `<li class="none">……另有 ${list.length - 120} 位</li>` : ''}</ol></details>`;
        }).join('')}</div>`, 'tf-rulersec') : '';
        // 历代都城：迁都链
        const capName = (c: any) => c[1] >= 0 && H.cities[c[1]] ? escTl(cityName(c[1], c[0])) : nomadQ(q) && !(q.settled != null && c[0] >= q.settled) ? '王庭<small>逐水草而居</small>' : stageAt(c[2], c[0]) <= 2 ? '部落中心' : '<small>尚无城邑</small>';
        const capsHtml = sec('都城', q.caps.length > 1 ? `迁都 ${q.caps.length - 1} 次` : '始终未迁', `<ol class="tf-chain">${q.caps.map((c: any, i: any) => `<li data-year="${c[0]}" data-end="${i + 1 < q.caps.length ? q.caps[i + 1][0] : end + 1}"><b>${shortDate(c[0])}</b><span>${capName(c)}</span>${q.settled != null && c[0] === q.settled && q.settled > q.born ? '<em>入主定居</em>' : ''}</li>`).join('')}</ol>`);
        // 历代辖省：行省格子
        const pvHtml = sec('行省', pv.length ? `${pv.length} 省` : '', pv.length ? `<ul class="tf-grid tf-fade">${pv.slice(0, 40).map((x: any) => `<li data-year="${x[0]}" data-end="${x[1]}"><span>${escTl(x[2])}</span><b>${shortDate(x[0])}–${shortDate(x[1])}</b>${x[3] || x[4] ? `<small>${x[3]}${x[4] ? (x[3] ? ' · ' : '') + '后撤销' : ''}</small>` : ''}</li>`).join('')}</ul>` : '<p class="tf-none">未设行省（城邦或王国时代以都城直辖）</p>');
        // 起义与民变：结局徽记
        const revHtml = sec('民变', revs.length ? `${revs.length} 起` : '', revs.length ? `<ul class="tf-revs tf-fade">${revs.map((e: any) => { const o = P[e.p].outcome; return `<li data-year="${e.time}"><b>${shortDate(e.time)}</b><span>${escTl(P[e.p].rebelName || '起义')}</span>${OUT[o] ? `<em class="o-${o}">${OUT[o]}</em>` : ''}</li>`; }).join('')}</ul>` : '<p class="tf-none">境内未发生起义</p>');
        // 大事：编年竖轴
        const evHtml = sec('大事', evs.length ? `${evs.length} 件` : '', `<ul class="tf-annals tf-fade">${evs.map((e: any) => `<li data-year="${e.time}"><b>${shortDate(e.time)}</b><span>${escTl(unpre(e.text))}</span></li>`).join('') || '<li class="none">—</li>'}</ul>`);
        const linNames = lin.map((i: any) => { const y = Math.min(P[i].peakYear, lifeEnd(i)); let house: any = ''; for (const h of P[i].houses) {
            if (h[0] > y)
                break;
            house = h[1];
        } return { i, name: nameWhen(i, y), house }; });
        const linHtml = `<section class="tf-sec"><h4><span>国统传承</span><small>${lin.length} 朝 · 法统随土地相承</small><label class="tl-lin"><input type="checkbox" id="tlLinOn"${focusLinOn ? ' checked' : ''}>一并高亮</label></h4><div class="tl-linlist">${linNames.map(({ i, name, house }: any) => `<a class="tl-chipl${i === p ? ' on' : ''}" data-focus="${i}"><i style="background:rgb(${P[i].color})"></i>${escTl(name)}${house && linNames.some((x: any) => x.i !== i && x.name === name) ? `<small>${escTl(house)}</small>` : ''}<small>${shortDate(P[i].born)}</small></a>`).join('')}</div></section>`;
        el.style.setProperty('--pc', pc);
        // 二级栏目：默认只展开基本信息，其余按需打开（开合状态记住）
        // 每一栏用一枚微图形作标记（人口=人首、兵制=爆点、制度=阶梯、君统=菱、疆土=准星、编年=刻痕），不再用壹贰叁
        const GLY: any = { people: 'head', army: 'burst', gov: 'steps', rulers: 'diamond', land: 'cross', annals: 'tally' };
        const grp = (id: any, title: any, hint: any, body: any) => body ? `<details class="tf-grp" data-fold="focus:${id}"${foldOpen.has('focus:' + id) ? ' open' : ''}><summary><i class="tf-gly g-${GLY[id] || 'dots'}" aria-hidden="true"></i><b>${title}</b><small${id === 'people' ? ' id="tlGrpPopHint"' : id === 'army' ? ' id="tlGrpArmyHint"' : ''}>${hint}</small><s aria-hidden="true"></s></summary><div class="tf-grp-body">${body}</div></details>` : '';
        const nIdeas = q.ideaAdopt ? q.ideaAdopt.length : 0;
        // 本朝营建：该国（或本国统）立项兴修的奇观与重大工程
        const myWonders = (tlApp.data?.wonders || []).filter((w: any) => w.builder && (w.builder.p === p || (w.builder.lin != null && w.builder.lin === q.lin)));
        const myWorks: any[] = [];
        for (const wk of (tlApp.data?.works || [])) {
            if (!wk || wk.geom === 'micro') continue;
            const segs = Array.isArray(wk.segs) ? wk.segs : [];
            const matched = segs.filter((s: any) => s?.builder && (s.builder.q === p || s.builder.p === p || (s.builder.lin != null && s.builder.lin === q.lin)));
            if (matched.length) {
                const startYear = matched.reduce((mn: number, s: any) => Math.min(mn, s.start), Infinity);
                myWorks.push({ wk, start: startYear });
            } else if (!segs.length && wk.builder && (wk.builder.q === p || wk.builder.p === p || (wk.builder.lin != null && wk.builder.lin === q.lin))) {
                myWorks.push({ wk, start: wk.start });
            }
        }
        const worksHtml = (myWonders.length || myWorks.length) ? (
            (myWonders.length ? sec('营建奇观', `${myWonders.length} 座`, `<ul class="tf-annals tf-fade">${myWonders.map((w: any) => `<li data-year="${w.done || w.start}"><b>${shortDate(w.start)}</b><span>◆ ${escTl(tlApp.nameOf ? tlApp.nameOf('wonder:' + w.id, w.name) : w.name)} <small>${escTl(w.form || '')}</small></span></li>`).join('')}</ul>`) : '')
            + (myWorks.length ? sec('重大工程', `${myWorks.length} 项`, `<ul class="tf-annals tf-fade">${myWorks.map(({ wk, start: wkStart }: any) => `<li data-year="${wkStart}"><b>${shortDate(wkStart)}</b><span>▣ ${escTl(tlApp.nameOf ? tlApp.nameOf('work:' + wk.id, wk.name) : wk.name)}${wk.lenKm ? ` <small>${wk.lenKm} km</small>` : ''}</span></li>`).join('')}</ul>`) : '')
        ) : '';
        // 与兵制、王朝记事共用逐年跳转。只收录参与过的迫害、安置与逐风迁徙。
        const episodes=evAll.filter((e: any)=>['displacement','mageMigration','mageState','resettle','policyChange','mageDynasty','mageFall'].includes(e.kind));
        const ledgerHtml=episodes.length ? sec('国策与族群纪事',episodes.length+' 件',
            '<ul class="tf-annals tf-fade">'+episodes.map((e: any)=>'<li data-year="'+e.time+'"><b>'+shortDate(e.time)+'</b><span>'+escTl(unpre(e.text))+'</span></li>').join('')+'</ul>') : '';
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
    const fadeEnd = (u: any) => u.classList.toggle('end', u.scrollHeight - u.clientHeight - u.scrollTop < 2);
    function focusReligionAt(q: any, y: any) {
        if (!polityAlive(q, y))
            return null;
        const current = q.creationCurrent && y >= q.creationCurrent.year ? q.creationCurrent : null;
        if (current?.religion != null) return tlApp.data.religions[current.religion]?.name ?? null;
        const faith = q.theo != null && y >= q.theo ? H.religions[q.theoRel] : null;
        return faith && Number.isFinite(faith.founded) && y >= faith.founded ? faith.name : null;
    }
    function renderFocusLive() {
        if (focusP < 0 || tlDollar('tlFocus').hidden)
            return;
        const p = focusP, q = H.polities[p], end = lifeEnd(p), alive = polityAlive(q, year);
        const n = alive ? countAt(p, year) : 0, c = alive ? capAt(p, year) : null;
        if (tlDollar('tlMilitary') && G.MilitaryUI) {
            const box = tlDollar('tlMilitary'), open = !box.closest('details') || box.closest('details').open;
            if (open)
                box.innerHTML = G.MilitaryUI.render(H, { polityId: p, year });
            else
                box.dataset.stale = '1';
            const hint = tlDollar('tlGrpArmyHint');
            if (hint) {
                const k = alive ? G.MilitaryUI.msysAt(H, p, year) : null;
                hint.textContent = k ? G.MilitaryUI.sysName(k) : '';
            }
        }
        const civ = cultureDef(rulingCultureAt(q, Math.max(q.born, Math.min(year, end))));
        tlDollar('tlFocusKind').innerHTML = '<i></i>' + (civ ? escTl(civ.name) + ' · ' : '') + (isRebel(p, year) ? (q.rebelGoal === 'independence' ? '争取独立的起义军' : '意在推翻朝廷的起义军') : (({ pastoral: '游牧', maritime: '海洋', highland: '山地', tribal: '部族', agrarian: '农耕', 'new-world': '新大陆' } as Record<string, string>)[q.type] || '') + '国家');
        const nm0 = alive ? polName(p, year, n || 1) : nameWhen(p, q.peakYear);
        tlDollar('tlFocusName').textContent = nm0;
        tlDollar('tlFocusOrigin').innerHTML = focusOrigin(p, year);
        const mk = tlDollar('tlFocusMark');
        if (mk)
            mk.style.left = (tOf(year) * 100) + '%';
        const capTxt = c && c[1] >= 0 && H.cities[c[1]] ? '都城 ' + escTl(cityName(c[1], year)) : '';
        tlDollar('tlFocusNow').innerHTML = `<div><small>国祚</small><b>${Math.max(0, Math.floor(end - q.born))}<em>年</em></b></div><div title="${dateLabel(year)}的疆域"><small>现辖</small><b>${alive ? n + '<em>区</em>' : `<span>${year < q.born ? '尚未建国' : '已亡'}</span>`}</b></div><div class="${monthIndex(year) === monthIndex(focusPeak.year) ? 'hot' : ''}" title="${dateLabel(focusPeak.year)}疆域最广"><small>极盛 · ${Math.floor(focusPeak.year)} 年</small><b>${focusPeak.n}<em>区</em></b></div>`;
        tlDollar('tlFocusCap').innerHTML = alive ? (capTxt ? capTxt.replace('都城 ', '') : '<span class="mute">无定都</span>') : '<span class="mute">—</span>';
        const faith = focusReligionAt(q, year);
        tlDollar('tlFocusReligionRow').hidden = !faith;
        tlDollar('tlFocusReligion').textContent = faith || '';
        {
            const lg = alive ? liegeAt(p, year) : -1, vs = alive ? H.polities.map((_: any, i: any) => i).filter((i: any) => i !== p && polN[i] > 0 && liegeAt(i, year) === p) : [];
            tlDollar('tlFocusLiegeRow').hidden = lg < 0 && !vs.length;
            tlDollar('tlFocusLiege').innerHTML = (lg >= 0 ? `奉<a class="tl-link" data-focus="${lg}">${escTl(polName(lg, year, Math.max(1, ownedN[lg] || 1)))}</a>为宗主` : '') + (vs.length ? `${lg >= 0 ? '；' : ''}附庸 ${vs.slice(0, 4).map((i: any) => `<a class="tl-link" data-focus="${i}">${escTl(polName(i, year, Math.max(1, ownedN[i] || 1)))}</a>`).join('、')}${vs.length > 4 ? ` 等 ${vs.length} 国` : ''}<small class="mute"> · 地图上以虚线一并标出</small>` : '');
            {
                const DJ = H.dejure, own = DJ && alive ? DJ.titles.filter((X: any) => djLive(X, year) && G.HistoryDejure.holderAt(X, year) === p).sort((a: any, b: any) => (a.rank === 'e' ? 0 : 1) - (b.rank === 'e' ? 0 : 1)) : [];
                tlDollar('tlFocusDjRow').hidden = !own.length;
                tlDollar('tlFocusDj').innerHTML = own.slice(0, 4).map((X: any) => `<a class="tl-link" data-dj="${X.id}" title="在法理图上看它">${escTl(djNameAt(X, year))}</a>`).join('、') + (own.length > 4 ? ` 等 ${own.length} 个` : '');
            }
            const ally = alive && diplomacy.at(year).byCountry.get(p);
            tlDollar('tlFocusAllyRow').hidden = !alive || (!ally && layer !== 'alliance');
            if (ally) {
                const { group, joined } = ally;
                const link = (i: any) => `<a class="tl-link" data-focus="${i}">${escTl(nameWhen(i, year))}</a>`;
                const partners = group.members.filter((i: any) => i !== p).map(link).join('、');
                const aim = group.against >= 0 ? '共抗' + link(group.against) : '相互驰援';
                tlDollar('tlFocusAlly').innerHTML = `与${partners}${aim} <a class="tl-link" data-year="${joined}">${dateLabel(joined)}入盟</a>`;
            } else tlDollar('tlFocusAlly').textContent = '本月未结盟';
        }
        const govStyle = tlDollar('tlFocusGovStyle'), gov = alive ? govAt(p, year) : null;
        if (govStyle)
            govStyle.textContent = gov ? G.AdminSys.NAME[sysAt(p,year)] : '';
        tlDollar('tlFocus').querySelectorAll('li[data-end]').forEach((li: any) => li.classList.toggle('cur', year >= +li.dataset.year && year < +li.dataset.end));
        {
            const R = q.rulers || [], now = tlDollar('tlReignNow');
            if (now && R.length) {
                let i: any = -1;
                for (let k: any = 0; k < R.length; k++) {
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
                    const mage=q.mageReigns?.find((m: any)=>m.i===i);
                    const age=Math.floor(r[7]+(year-r[0])*(r[11]??1));
                    const origin=H.human?.species?.[r[10]]?.label;
                    const rank = mage ? '法师君主 · ' + escTl(tlApp.data.magic?.schools?.[mage.wind]?.name || mage.wind) : '在位';
                    now.innerHTML = `<small>${dateLabel(year)} ${rank}</small><b>${escTl(r[1])}</b><span>${escTl(h)} · ${escTl(r[2])} · 第 ${i + 1} 位 · 已在位 ${G.HistoryDate.duration(r[0], year)}${origin?' · '+escTl(origin):''}${r[7] ? (mage?' · 生理年龄 ':' · ')+age+' 岁' : ''}</span>${r[6] ? `<span>上位：${escTl(G.RulerLife.ACC[G.RulerLife.accession(H, p, i)] || '')}${r[7] ? `（${r[7]} 岁即位）` : ''}</span>` : ''}<button class="tf-life-now" data-life="${i}">生成这位君主的一生</button>`;
                }
                const mk = tlDollar('tlReignMark');
                if (mk)
                    mk.style.left = Math.max(0, Math.min(100, (year - q.born) / Math.max(1, lifeEnd(p) + 1 - q.born) * 100)) + '%';
                tlDollar('tlFocus').querySelectorAll('.tf-dyn').forEach((d: any) => { const c = year >= +d.dataset.dy && year < +d.dataset.de; d.classList.toggle('cur', c); if (c && !d.dataset.touched)
                    d.open = true; });
            }
        }
        // 疆域曲线：本国实线，同一国统的其他王朝淡色
        const cv = tlDollar('tlFocusCurve');
        const [x, w] = fitCanvas(cv, 74), Hh = 74;
        x.clearRect(0, 0, w, Hh);
        const lin = [...focusLin], a0 = Math.min(...lin.map((i: any) => H.polities[i].born)), a1 = Math.max(...lin.map((i: any) => lifeEnd(i))), span = Math.max(50, a1 - a0);
        // 疆土曲线：按每块疆土的易手记录逐次累计，每一次得失都在曲线上（与面板读数同源，末端就是今年 / 亡国时的实数）
        if (!focusExt || focusExt.H !== H || focusExt.set !== focusLin)
            focusExt = { H, set: focusLin, m: extSeries(focusLin) };
        let mx: any = 1;
        for (const i of lin)
            for (const v of focusExt.m.get(i))
                mx = Math.max(mx, v[1]);
        const X = (yy: any) => (yy - a0) / span * (w - 10) + 5, Yv = (nn: any) => Hh - 12 - nn / mx * (Hh - 18);
        for (const i of lin) {
            const Q = H.polities[i], pts = focusExt.m.get(i), b1 = lifeEnd(i);
            if (!pts.length)
                continue;
            x.beginPath();
            x.moveTo(X(Q.born), Yv(0));
            let last: any = 0;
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
            let pm: any = 0;
            for (let i: any = 1; i < L.length; i += 2)
                pm = Math.max(pm, L[i]);
            if (pm > 0 && L.length >= 4) {
                const Yp = (v: any) => Hh - 12 - v / pm * (Hh - 18);
                x.beginPath();
                for (let i: any = 0; i < L.length; i += 2) {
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
                let pk: any = 0;
                for (let i: any = 1; i < L.length; i += 2)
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
