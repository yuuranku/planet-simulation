    let evHi: {
        r: number; year: number; text: string; path: Path2D | null;
        col: string; disaster: RecordedDisaster | null; t0: number;
    } | null = null, evRaf = 0;
    function focusEvent(e: any) {
        if (!e || !H) return;
        setPlaying(false);
        setYear(e.time);
        if(deep()){
            if(feedAllOpen)toggleFeedAll(false);
            G.DeepMap.locate(e.city,false);
            if(e.campaign)G.MilitaryMap.openCampaign(e.campaign);
            else if(e.reign!==undefined){
                setFocus(e.p,false);
                const group=tlDollar('tlReignNow')?.closest('.tf-grp');
                if(group)group.open=true;
                showRulerLife(e.reign);
            }else inspectCity(e.city);
            return;
        }
        if (e.arcane==='idea') {
            ideaSel=e.k;
            if(layer!=='stage') G.Timeline.setLayer('stage');
            dirty=true;
            renderLegendTl();
            tlApp.map.draw();
        }
        if (e.allianceId != null && (e.kind === 'alliance' || e.kind === 'allianceJoin')) {
            G.Timeline.setLayer('alliance');
            showAlliance(e.allianceId);
            return;
        }
        const r = e.sourceRegion || e.r;
        if (!r)
            return;
        let path: Path2D | null = null, n = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        const who = (e.kind === 'vassal' || e.kind === 'vassalFree') && e.q >= 0 ? e.q : e.p; // 称臣、脱离：圈出附庸自己，而不是宗主
        if (e.kind !== 'disaster' && who !== undefined && who >= 0) {
            const S = new Uint8Array(H.nR + 1);
            for (let k: any = 1; k <= H.nR; k++)
                if (ownerAt(k, e.time) === who) {
                    S[k] = 1;
                    n++;
                    let dx: any = H.cx[k] - H.cx[r];
                    dx -= Math.round(dx / (H.W * 2)) * H.W * 2;
                    x0 = Math.min(x0, dx);
                    x1 = Math.max(x1, dx);
                    y0 = Math.min(y0, H.cy[k]);
                    y1 = Math.max(y1, H.cy[k]);
                }
            if (n) {
                const O = H.outline;
                path = new Path2D();
                for (let k: any = 0; k < O.segA.length; k++)
                    if (S[O.segA[k]] !== S[O.segB[k]])
                        path.addPath(segPath[k]);
            }
        }
        const ext = n ? Math.max(x1 - x0, y1 - y0) : 0, rel = Math.max(2.5, Math.min(8, 7 - ext / 45));
        const disaster: RecordedDisaster | null = e.kind === 'disaster' ? e : null;
        const col = disaster ? disasterArt[disaster.dk ?? 'unknown'][0] : KIND_COL[e.kind] || '#c0392b';
        evHi = { r, year: e.time, text: briefText(e), path, col, disaster, t0: performance.now() };
        tlApp.map.flyTo(H.cx[r], H.cy[r], rel);
        if(e.arcane==='crown' && H.polities[e.p]) setFocus(e.p,false);
        if (e.arcane==='mages' && e.campaign) {
            evHi=null;
            G.MilitaryMap.openCampaign(e.campaign);
            return;
        }
        cancelAnimationFrame(evRaf);
        const anim = () => { if (!tlOn || !H || !evHi || performance.now() - evHi.t0 > 3200) {
            evRaf = 0;
            if (tlOn && H) tlApp.map.drawDynamic();
            return;
        } tlApp.map.drawDynamic(); evRaf = requestAnimationFrame(anim); };
        evRaf = requestAnimationFrame(anim);
    }
    function drawEvHi(c: CanvasRenderingContext2D, map: {
        view: { x: number; y: number; s: number }; W: number; dpr: number; vw: number; vh: number;
    }, ks: readonly number[]) {
        if (!evHi)
            return;
        if ((layer === 'disaster' && monthIndex(year) !== monthIndex(evHi.year)) || Math.abs(year - evHi.year) > 40 || playing) {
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
            if (!evHi.disaster) {
                c.beginPath();
                c.arc(sx, sy, 7, 0, 7);
                c.fillStyle = evHi.col;
                c.fill();
                c.strokeStyle = '#fff';
                c.lineWidth = 2.5;
                c.stroke();
            }
            // 方角标牌：近黑底、左缘一道工作区色，细引线连到发生地（与界面同一套）
            const cs = getComputedStyle(document.documentElement), sig = cs.getPropertyValue('--signal').trim() || '#6fc3b5', coal = cs.getPropertyValue('--coal').trim() || '#191919', ink = cs.getPropertyValue('--type').trim() || '#fffaee';
            c.font = `500 13px ${SANS_UI}`;
            // 按画布实际字宽换行，数字与标点跟随前文。短标牌仍保持原来的高度。
            const maxText = Math.max(1, Math.min(304, map.vw - 38));
            const lines: string[] = [];
            let line = '';
            // 先按分句排版，避免把伤亡数的单位单独留在下一行。
            for (const clause of evHi.text.split(/(?<=[，。！？；])/u)) {
                const tokens = c.measureText(clause).width <= maxText ? [clause] : Array.from(clause);
                for (const token of tokens) {
                    if (line && c.measureText(line + token).width > maxText) {
                        lines.push(line);
                        line = '';
                    }
                    line += token;
                }
            }
            if (line) lines.push(line);
            const w = Math.ceil(Math.max(...lines.map(t => c.measureText(t).width))) + 22, h = lines.length * 18 + 8;
            const left = sx + 18 + w > map.vw - 8 && sx >= map.vw / 2;
            const bx = Math.max(8, Math.min(map.vw - w - 8, left ? sx - 18 - w : sx + 18));
            const by = Math.max(8, Math.min(map.vh - h - 8, sy >= h + 16 ? sy - h - 8 : sy + 8));
            c.strokeStyle = coal;
            c.lineWidth = 1.5;
            c.beginPath();
            c.moveTo(sx, sy);
            c.lineTo(Math.max(bx, Math.min(sx, bx + w)), by > sy ? by : by + h);
            c.stroke();
            if (evHi.disaster) paintDisaster(c, evHi.disaster, sx, sy, 29);
            c.fillStyle = coal;
            c.fillRect(bx, by, w, h);
            c.fillStyle = sig;
            c.fillRect(bx, by, 3, h);
            c.fillStyle = ink;
            c.textAlign = 'left';
            c.textBaseline = 'middle';
            for (let i = 0; i < lines.length; i++)
                c.fillText(lines[i], bx + 12, by + 13.5 + i * 18);
            c.textAlign = 'center';
        }
    }
    function setPlaying(p: boolean) {
        if (p && !H)
            return;
        playing = p;
        tlDollar('tlPlay').innerHTML = p ? '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
        if (p && feedAllOpen)
            toggleFeedAll(false);
        if (p) {
            const d = deep();
            const periods = layer === 'trade' && !d && tradePanelTl?.years;
            if (periods && periods.length && year >= periods[periods.length - 1])
                setYear(periods[0]);
            else if (!d && focusP >= 0 && H.polities?.[focusP]) {
                const fq = H.polities[focusP];
                const fLimit = fq.died == null ? endTime() : Math.min(endTime(), lifeEnd(focusP));
                if (year >= fLimit || year < fq.born) setYear(fq.born);
            } else if (year >= (d ? d.year+11/12 : endTime()))
                setYear(0);
            monthClock = 0;
            lastT = performance.now();
            cancelAnimationFrame(tlRaf);
            tlRaf = requestAnimationFrame(tick);
        }
        else
            cancelAnimationFrame(tlRaf);
    }
    function tick(t: number) {
        if (!playing || !tlOn)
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
            const periods = !d && layer === 'trade' ? tradePanelTl?.years : undefined;
            const limit = periods?.at(-1) ?? (d ? d.year+11/12 : focusP >= 0 ? Math.min(endTime(), (H.polities?.[focusP]?.died == null ? endTime() : lifeEnd(focusP))) : endTime());
            const period = periods && tradeNextYearTl(periods, year, months);
            const next = Math.min(limit, period ?? (monthIndex(year) + months) / 12);
            setYear(next);
            if (next >= limit) {
                setPlaying(false);
                return;
            }
        }
        tlRaf = requestAnimationFrame(tick);
    }
    // ---------- 图例、时代色带、脉络 ----------
    // 图例条形图：按人居权重统计某一年各文明 / 宗教的份额，前几名列出，其余并作“其他”
    function shareOf(fn: any) { const m = new Map(); let tot: any = 0; for (let r: any = 1; r <= H.nR; r++) {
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
    function barRows(list: any, tot: any) {
        list.sort((a: any, b: any) => b[0] - a[0]);
        const n = legMore ? 10 : 6, top = list.slice(0, n), rest = list.slice(n).reduce((a: any, x: any) => a + x[0], 0);
        if (rest > 0)
            top.push([rest, `其他 ${list.length - n} 种`, '#ddd3c1', '', '']);
        const mx = Math.max(1e-9, ...top.map((x: any) => x[0]));
        return '<div class="lg-rows">' + top.map(([v, name, bg, tag, title, dj, rp]: any) => `<span class="lg-row${dj !== undefined ? ' tl-pick' + (djCard && djCard.t === dj ? ' on' : '') : ''}${rp !== undefined ? ' tl-pick' + (relCard && relCard.f === rp ? ' on' : '') : ''}"${dj !== undefined ? ` data-dj="${dj}"` : ''}${rp !== undefined ? ` data-relpick="${rp}"` : ''} title="${escTl((title ? name + ' · ' + title : name) + ' · ' + pct(v, tot))}"><i style="background:${bg}"></i><b>${escTl(name)}${tag}</b><span class="lg-bar"><s style="width:${(v / mx * 100).toFixed(1)}%;background:${bg}"></s></span><u>${pct(v, tot)}</u></span>`).join('') + '</div>';
    }
    function allianceLegend() {
        const { active, byCountry } = diplomacy.at(year);
        if (!active.length) {
            const next = diplomacy.ordered.find((a: any) => a.from > year) || diplomacy.ordered.at(-1);
            return '<div class="tl-pacts-empty">当月暂无同盟</div>' + (next
                ? `<button class="tl-pact-jump" data-pact="${next.id}" data-year="${next.from}">查看${dateLabel(next.from)}的盟约 ›</button>` : '');
        }
        const chosen = byCountry.get(focusP)?.group;
        if (chosen) {
            const row = (p: any, role: any, color: any) => `<button data-focus="${p}" class="tl-pact-row" title="${escTl(countryName(p))}">
                <i style="background:rgb(${color})"></i><b>${escTl(countryName(p))}</b><u>${role}</u></button>`;
            const partners = chosen.members.map((p: any) => row(p, p === focusP ? '本国' : '盟国', chosen.color)).join('');
            const rival = chosen.against >= 0 ? row(chosen.against, '共同对手', rivalColor(chosen)) : '';
            return `<div class="tl-pacts-stat">${chosen.members.length} 国${rival ? '同盟' : '互保'} · ${Math.floor(chosen.from)} 年起<button data-unfocus>全部盟约</button></div>
                <div class="tl-pacts">${partners}${rival}</div><em>虚线连接盟国都城，参战部队按本国国色标记。</em>`;
        }
        const ranked = active.map((a: any) => ({ a, n: a.members.reduce((s: any, p: any) => s + (deep()?countAt(p,year):ownedN[p]), 0) }));
        ranked.sort((a: any, b: any) => b.n - a.n || a.a.id - b.a.id);
        const list = ranked.map(({ a }: any) => {
            const members = a.members.map(countryName).join('、');
            const purpose = a.against >= 0 ? '共抗' + countryName(a.against) : '互助';
            const title = members + ' · ' + purpose + ' · ' + dateLabel(a.from) + '缔结';
            return `<button class="tl-pact-row" data-pact="${a.id}" title="${escTl(title)}">
                <i style="background:rgb(${a.color})"></i><b>${escTl(members)}</b><u>${a.members.length} 国</u>
                <span>${Math.floor(a.from)} 年起 · ${escTl(purpose)}</span></button>`;
        }).join('');
        return `<div class="tl-pacts-stat">${active.length} 份盟约 · ${byCountry.size} 国${focusP >= 0 ? '<button data-unfocus>全部盟约</button>' : ''}</div>
            <div class="tl-pacts">${list}</div>
            <em>按盟约着色，虚线连接盟国都城。选择一份盟约，查看成员与共同对手。</em>`;
    }
    function atlasLegend(){
        const d=deep(), bands=new Map<string,[number,string,string,string]>();
        let sum=0;
        for(const c of d.cities){
            const s=G.DeepMap.atDate(c);
            if(!s)continue;
            const country=d.countries[s.country-1],civ=d.cultures[s.dominant],province=d.provinces[c.province-1];
            let name='',color='',value=s.pop;
            switch(layer){
                case 'culture':name=civ.name;break;
                case 'religion':name=civ.religion;break;
                case 'sys':name=G.DeepMap.atDate(country).system;break;
                case 'army':{
                    const k=G.MilitaryUI.msysAt(H,s.country-1,year);
                    name=G.MilitaryUI.sysName(k);
                    color='rgb('+G.DeepRelief.categoryColor(k)+')';
                    break;
                }
                case 'dejure':{
                    const owner=d.countries[province.origin-1];
                    name=owner.name;color=owner.color;value=c.area;
                    break;
                }
                case 'trade':value=s.exports;name=country.name;color=country.color;break;
            }
            sum+=value;
            if(!name||!value)continue;
            if(!bands.has(name))bands.set(name,[0,name,color||'rgb('+G.DeepRelief.categoryColor(name)+')','']);
            bands.get(name)![0]+=value;
        }
        if(layer==='pop')return '<span><i style="background:linear-gradient(90deg,#fedea3,#902637)"></i>城市人口 · 少到多</span><em>当年世界人口 '+fmtPop(sum)+' 人</em>';
        if(layer==='trade'&&!sum)return '<em>本期暂无粮食运送</em>';
        return barRows([...bands.values()],sum)+'<em>'+(layer==='trade'?'各国粮食调出量占比 · 金线表示运粮路线':layer==='dejure'?'按建省时的所属国家统计':'按当年人口统计')+'</em>';
    }
    function renderLegendTl() {
        if (!H)
            return;
        let h = '';
        if(deep()&&!['state','prov','alliance'].includes(layer))h=atlasLegend();
        else if (layer === 'trade') h = tradeLegendTl();
        else if (layer === 'disaster') h = disasterLegend();
        else if (layer === 'state') {
            const top: number[] = [], nV: Record<number, number> = {}, lg: Record<number, number> = {};
            let vs = 0;
            const areas=deep()?H.polities.map((q:{id:number})=>G.DeepMap.atDate(deep().countries[q.id])?.area||0):ownedN;
            for (let p = 0; p < areas.length; p++)
                if ((deep()?polityAlive(H.polities[p],year)&&areas[p]>0:polN[p]>0) && !isRebel(p, year)) {
                    top.push(p);
                    const L = liegeAt(p, year);
                    if (L >= 0 && L !== p) {
                        lg[p] = L;
                        nV[L] = (nV[L] || 0) + 1;
                        vs++;
                    }
                }
            top.sort((a: number, b: number) => areas[b] - areas[a] || a - b); // 附庸也是独立的国家：单独列出
            const swatch = (p: number) => deep()?H.polities[p].color:mapColor(p, year).map(Math.round);
            const shown = top.slice(0, legMore ? 8 : 6), totO = Math.max(1, top.reduce((n: number, p: number) => n + areas[p], 0)), mxO = Math.max(1, ...shown.map((p: number) => areas[p])); // 条形图：各国疆域占天下的份额
            h = '<div class="lg-rows">' + shown.map((p: number) => `<span class="tl-pick lg-row${p === focusP ? ' on' : ''}" data-focus="${p}" title="${lg[p] !== undefined ? escTl('附庸 · 奉' + polName(lg[p], year, Math.max(1, areas[lg[p]])) + '为宗主') : '单独看这个国家'} · 占当世诸国疆域 ${pct(areas[p], totO)}"><i style="background:rgb(${swatch(p)})"></i><b>${escTl(polName(p, year, areas[p]))}${lg[p] !== undefined ? '<small>附庸</small>' : nV[p] ? `<small>${nV[p]} 附庸</small>` : ''}</b><span class="lg-bar"><s style="width:${(areas[p] / mxO * 100).toFixed(1)}%;background:rgb(${swatch(p)})"></s></span><u>${pct(areas[p], totO)}</u></span>`).join('') + '</div>' + (deep()?`<em>当世 ${top.length} 国 · 点选国名查看国家档案</em>`:`<span><i style="background:rgb(${FARMER})"></i>部族地带</span><em>当世 ${top.length} 国${vs ? `（其中 ${vs} 个附庸）` : ''} · <span style="display:inline-flex;align-items:center;gap:2px;white-space:nowrap">${G.MapIcons.svgCity('capital')}都城</span> · 附庸随宗主同色系（略浅），与宗主以虚线相隔，国名下注明宗主 · 城邦与王国时代按实际治理由都城向外渐淡 · 红色斜纹为起义军</em>`);
            const total = diplomacy.at(year).active.length;
            if (total) h += `<button class="tl-pact-jump" data-pact="">同盟 ${total} 组 ›</button>`;
        }
        else if (layer === 'alliance') h = allianceLegend();
        else if (layer === 'sys') {
            if (!G.AdminSys || !sysTally)
                h = '';
            else {
                const A = G.AdminSys, tot = Math.max(1e-9, sysTally._w);
                const magic=A.MAGIC_KEYS.filter((c: any)=>sysTally[c]);
                const count=magic.reduce((sum: any,c: any)=>sum+sysTally[c].ps.size,0);
                const order=A.ORDER.filter((c: any)=>sysTally[c]).sort((a: any,b: any)=>Number(magic.includes(b))-Number(magic.includes(a)) || sysTally[b].w-sysTally[a].w);
                h = (count?'<b style="color:#e5baf1">法师参政 · '+count+' 国</b>':'')+'<div class="lg-rows">' + order.map((c: any) => { const T = sysTally[c], top = [...T.ps].sort((a: any, b: any) => b[1] - a[1]).slice(0, 2).map((x: any) => polName(x[0], year, ownedN[x[0]])); const sw = A.COL[c].map((v: any) => Math.round(v * 0.72 + 255 * 0.28)); const bg = c === 'rebel' ? `repeating-linear-gradient(45deg,rgb(${sw}) 0 3px,#f4efe6 3px 6px)` : `rgb(${sw})`; return `<span class="tl-pick lg-row" data-focus="${[...T.ps].sort((a: any, b: any) => b[1] - a[1])[0][0]}" title="${escTl(A.DESC[c] + (top.length ? ' · 如 ' + top.join('、') : ''))}"><i style="background:${bg}"></i><b>${A.NAME[c]}<small>${T.ps.size} 国</small></b><span class="lg-bar"><s style="width:${(T.w / tot * 100).toFixed(1)}%;background:${bg}"></s></span><u>${pct(T.w, tot)}</u></span>`; }).join('')
                    + (sysTally._tribal ? `<span class="lg-row"><i style="background:rgb(${FARMER})"></i><b>无国家的部族</b><span class="lg-bar"><s style="width:${(sysTally._tribal / tot * 100).toFixed(1)}%;background:rgb(${FARMER})"></s></span><u>${pct(sysTally._tribal, tot)}</u></span>` : '')
                    + '</div>' + '<em>按当年制度着色，附庸的颜色较浅。百分比表示有人地区的份额。点击一种制度可定位到其中最大的国家。'+(count?'法师参政的国家按本国权力结构区分，失去法师强国地位后恢复原制度颜色。':'')+'</em>';
            }
        }
        else if (layer === 'army') {
            if (!armyTally)
                h = '';
            else {
                const SY = G.Military.SYSTEMS, tot = Math.max(1e-9, armyTally._w);
                h = '<div class="lg-rows">' + G.Military.SYSTEM_ORDER.filter((c: any) => armyTally[c]).sort((a: any, b: any) => armyTally[b].w - armyTally[a].w).map((c: any) => { const T = armyTally[c], best = [...T.ps].sort((a: any, b: any) => b[1] - a[1]); const sw = mixTl(SY[c].color, [255, 255, 255], 0.42); return `<span class="tl-pick lg-row" data-focus="${best[0][0]}" title="${escTl(SY[c].desc + ' · 如 ' + best.slice(0, 2).map((x: any) => polName(x[0], year, ownedN[x[0]])).join('、'))}"><i style="background:rgb(${sw})"></i><b>${SY[c].name}<small>${T.ps.size} 国</small></b><span class="lg-bar"><s style="width:${(T.w / tot * 100).toFixed(1)}%;background:rgb(${sw})"></s></span><u>${pct(T.w, tot)}</u></span>`; }).join('')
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
                let tot: any = 0;
                for (let r: any = 1; r <= H.nR; r++) {
                    const w = H.weight[r];
                    if (!(w > 0) || stageAt(r, year) < 1)
                        continue;
                    tot += w;
                    const t = G.HistoryDejure.topAt(DJ, r, year);
                    m.set(t, (m.get(t) || 0) + w);
                }
                const rows = [...m].map(([t, n]: any) => {
                    if (t < 0)
                        return [n, '尚无法理归属', `rgb(${FARMER})`, '', '部落、城邦与未称王之国的土地'];
                    const X = DJ.titles[t], hd = G.HistoryDejure.holderAt(X, year);
                    return [n, djName(X), `rgb(${X.color})`, `<small>${hd < 0 ? '空缺' : X.rank === 'e' ? ((G.HistoryDejure.formAt && G.HistoryDejure.FORM_NAME[G.HistoryDejure.formAt(X, year)]) || '帝国') : '王国'}</small>`, dateLabel(X.created) + '立' + (hd >= 0 ? ' · 持有者 ' + polName(hd, year, Math.max(1, ownedN[hd])) : ' · 无人承继') + ' · 点开看它的法理', t];
                });
                const recent = djEvents(year, legMore ? 10 : 5);
                h = barRows(rows, tot).replace(/其他 (\d+) 种/, '其他 $1 个头衔') + `<span><i style="background:repeating-linear-gradient(45deg,#c9b8a0 0 3px,#f4efe6 3px 6px)"></i>被他国占据的法理之地</span><span><i style="background:rgba(170,160,150,.35)"></i>空缺头衔</span>`
                    + (recent.length ? `<div class="tl-dj-feed"><b>近百年法理变动</b>${recent.map((e: any) => `<p><u>${dateLabel(e.y)}</u>${escTl(e.text)}</p>`).join('')}</div>` : '');
            }
        }
        else if (layer === 'pop') {
            const T = popTally;
            if (!T || !(T.sum > 0))
                h = '<em>这个世界的历史推演没有人口曲线，请重新推演世界。</em>';
            else {
                const mx = Math.max(1e-9, ...T.pop);
                h = '<div class="lg-rows">' + [4, 3, 2, 1, 0].map((i: any) => { const sw = `rgb(${popColor(i + 0.5)})`; return `<span class="lg-row${T.ar[i] ? '' : ' dim'}" title="${escTl(POP_BIN[i] + ' · ' + popRange(i) + ' · 约 ' + fmtPop(T.pop[i]) + ' 人，占人居之地 ' + pct(T.ar[i], T.area))}"><i style="background:${sw}"></i><b>${POP_BIN[i]}<small>${escTl(popRange(i, false))}</small></b><span class="lg-bar"><s style="width:${(T.pop[i] / mx * 100).toFixed(1)}%;background:${sw}"></s></span><u>${pct(T.pop[i], T.sum)}</u></span>`; }).join('') + '</div>'
                    + `<em>密度单位：人/km² · 当年世界人口约 ${fmtPop(T.sum)}（现在 ${fmtPop(popNow())}） · 分档按现在的人口格局划定（与人口分布图同一套分位规则，密度按区块平均），过去沿用同一把尺子。人口逐十年记账：出生与死亡受时代的承载之限、治理与民怨左右，太平年间向上限滋长，大河流域与久治之地先稠密起来；战乱、破城、饥荒、瘟疫、民变直接减员，留下低谷再慢慢恢复。百分比为各档所居人口的份额</em>${(() => { const L = shocksIn({ has: () => true }, year - 50, year); return L.length ? `<em>近五十年天下：${escTl(shockText(L.slice(0, 5)))}</em>` : ''; })()}`;
            }
        }
        else if (layer === 'prov') {
            const dl = deep();
            if (dl) {
                const activeProv = (dl.provinces || []).filter((p: { year: number }) => p.year <= year).length;
                h = `<em>当世 ${activeProv} 省 · 粗线为国界，细线为省界，点击行省查看档案</em>`;
            } else {
                let ab: any = 0;
                for (const X of (H.provinces || []))
                    if (X.abolished !== null && X.abolished !== undefined && X.abolished <= year)
                        ab++;
                h = `<span><i style="background:repeating-linear-gradient(45deg,#c9b8a0 0 3px,#f4efe6 3px 6px)"></i>新占领、尚未建制（军管）</span><span><i style="background:rgba(120,110,100,.25)"></i>尚未设省的国家</span><em>当世 ${provCount} 省 · 至今已撤销 ${ab} 省。粗线为国界，细线为省界；同一个省跨越朝代保持同一色调。点一个省，看它的曾用名、设立、析置与撤销</em>`;
            }
        }
        else if (layer === 'stage' && H.ideas) {
            let tot: any = 0;
            for (let r: any = 1; r <= H.nR; r++)
                if (H.weight[r] > 0)
                    tot += H.weight[r];
            const share = (k: any) => { let w: any = 0; for (let r: any = 1; r <= H.nR; r++)
                if (ideaAt(k, r) <= year)
                    w += H.weight[r]; return w / Math.max(1e-9, tot) * 100; };
            h = '<div class="lg-rows">' + H.ideas.map((I: any, k: any) => { if (I.born === null)
                return ''; const sh = year < I.born ? 0 : share(k), pct=sh>0 && sh<1 ? '不足 1%' : Math.round(sh)+'%'; return `<span class="tl-pick lg-row${ideaSel === k ? ' on' : ''}${year < I.born ? ' dim' : ''}" data-idea="${k}" title="${escTl((I.arcane ? I.cause + " · " : "") + I.desc + (year < I.born ? ' · ' + dateLabel(I.born) + '兴起' : ' · 已传到 ' + pct + ' 的人居之地'))}"><i style="background:rgb(${STAGE_COL[I.s]})"></i><b>${escTl(I.name)}${I.arcane ? '<small>魔法</small>' : I.mil ? '<small>军制</small>' : I.opt ? '<small>殖民</small>' : ''}</b><span class="lg-bar"><s style="width:${sh}%;background:rgb(${STAGE_COL[I.s]})"></s></span><u>${year < I.born ? '未兴' : (sh>0 && sh<1 ? '&lt;1%' : pct)}</u></span>`; }).join('') + '</div>' + `<em>${ideaSel >= 0 ? `${H.ideas[ideaSel].arcane ? escTl(H.ideas[ideaSel].cause+'。'+H.ideas[ideaSel].desc)+' ' : ''}正在看「${escTl(H.ideas[ideaSel].name)}」的传播：彩色为已接纳，灰色为未接纳。再点一次回到总览。` : '思潮在世界某处兴起，向四周传播；同一文明之内传得快，各类文明接纳的快慢不同。各阶段只要求相应的必需思潮。只有接纳了“远洋航海”的国家才能殖民新大陆。标“军制”的是军事思潮：不决定阶段，但决定一国怎样募兵、有没有常备军、能不能强攻城池。点一条思潮看它的传播；百分比按地区承载权重估算，并非实际人口占比。'}</em>`;
        }
        else if (layer === 'stage')
            h = `<span><i style="background:rgb(${STAGE_COL[2]})"></i>部落 · 酋邦</span>` + STAGE_GENERIC.slice(3, H.maxStage + 1).map((n: any, k: any) => `<span><i style="background:rgb(${STAGE_COL[k + 3]})"></i>${n}</span>`).join('');
        else if (layer === 'culture') {
            const [m, tot] = shareOf((_r: unknown, cu: any) => cu);
            h = barRows([...m].map(([cu, n]: any) => [n, cultureName(cu), `rgb(${cuColor(cu)})`, cu <= -2 ? '<small>古</small>' : '', cu === -1 ? '早期农人：尚未归入任何文明' : '']), tot) + `<em>条形为各文明在人居之地所占的份额。辐射圈：传入越久颜色越浓，文明之间是过渡地带</em>`;
        }
        else {
            const [m, tot] = shareOf((r: any, cu: any) => religionAt(r, year, cu));
            const FOLK = 'repeating-linear-gradient(45deg,#efe8d8 0 3px,#d8cdb5 3px 5px)';
            h = barRows([...m].map(([f, n]: any) => { if (f < 0)
                return [n, '原始宗教', FOLK, '', '各地自古相传的祖灵、自然与部族信仰']; const r = H.religions[f]; return [n, (r.symbol ? r.symbol + ' ' : '') + r.name, `rgb(${relColor(f)})`, r.kind === 'heresy' ? '<small>异</small>' : r.parent >= 0 ? '<small>派</small>' : '', (RTYPE[r.type] || '') + (r.parent >= 0 && H.religions[r.parent] ? (r.kind === 'heresy' ? ' · 出自' : ' · 自') + H.religions[r.parent].name + (r.kind === 'heresy' ? '的异端' : '分出') : '') + (r.holy ? ' · 圣地 ' + r.holy : ''), undefined, f]; }), tot) + `<em>条形为各宗教在人居之地所占的份额。点一个宗教（或地图上它的土地）看它的历史、教义、信仰领袖、教区与异端</em>`;
        }
        const MI = G.MapIcons, sym = (svg: any, t: any) => `<span>${svg}${t}</span>`;
        const LNAME = ({ state: '国家', alliance: '同盟', prov: '省份', dejure: '法理', sys: '制度', army: '军制', stage: '思潮', pop: '人口', culture: '文明', religion: '宗教', disaster: '灾害与气候', trade: '跨国贸易' } as Record<string, string>)[layer] || '';
        const collapsed = legMin ?? (tlApp.map.vw < 620);
        tlDollar('tlLegend').classList.toggle('more', legMore && !collapsed);
        tlDollar('tlLegend').classList.toggle('min', collapsed);
        tlDollar('tlLegend').innerHTML = `<div class="tl-leg-head"><b${collapsed ? ' data-legmin="1" title="展开图例"' : ''}>${LNAME}图例</b><span class="tl-leg-acts">${collapsed ? '' : `<button class="tl-leg-more" data-legmore="1" title="${legMore ? '收起说明与符号' : '展开说明与符号'}">${legMore ? '收起' : '说明'}<svg viewBox="0 0 24 24"><path d="${legMore ? 'm6 15 6-6 6 6' : 'm6 9 6 6 6-6'}"/></svg></button>`}<button class="tl-leg-min" data-legmin="1" title="${collapsed ? '展开图例' : '隐藏图例'}" aria-label="${collapsed ? '展开图例' : '隐藏图例'}"><svg viewBox="0 0 24 24"><path d="${collapsed ? 'm6 15 6-6 6 6' : 'M5 12h14'}"/></svg></button></span></div>` + h + (layer === 'trade' ? '' : `<label class="tl-toggle"><input type="checkbox" id="tlCityToggle"${showCities ? ' checked' : ''}>${layer === 'alliance' ? '盟国都城' : '城市、道路与废墟'}</label>`)
            + (G.MilitaryMap && ['state', 'alliance', 'army', 'sys'].includes(layer) ? `<label class="tl-toggle"><input type="checkbox" id="tlMilitaryToggle"${G.MilitaryMap.enabled ? ' checked' : ''}>${layer === 'alliance' ? '盟军参战' : '当月行军与战事'}</label><em>箭身随出兵国着色。白色短划标出渡海航道，反向虚箭表示撤退。战火标出交战地点，点箭头或战火可查看战报。国家与制度图放大至 2.5 倍显示。</em>` : '')
            + (showCities && layer !== 'trade' && layer !== 'alliance' ? `<div class="tl-syms">${sym(MI.svgCity('capital'), '都城')}${sym(MI.svgCity('metro'), '大都会')}${sym(MI.svgCity('city'), '城市')}${sym(MI.svgCity('ancient'), '古城')}${sym(MI.svgRuin(), '废墟')}${sym(MI.svgHoly(), '圣城')}${layer === 'stage' ? sym(MI.svgBadge('idea', '#b8860b', 15, true), '思潮兴起') : ''}${layer === 'religion' ? sym(MI.svgBadge('holy', G.MapView.HER_COL.religious, 15), '宗教发源') : ''}${eraIdx(year) <= 3 ? sym(MI.svgBadge('cradle', G.MapView.HER_COL.culture, 15), '文明摇篮') : ''}</div>` : '');
    }
    function fitCanvas(cv: HTMLCanvasElement, h: number): [CanvasRenderingContext2D, number] { const pe = cv.parentElement!, r = pe.getBoundingClientRect(), cs = getComputedStyle(pe), dpr = (devicePixelRatio || 1) * UZ(cv); const inset = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0) + (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0); const w = Math.max(10, r.width / UZ(cv) - inset); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = w + 'px'; cv.style.height = h + 'px'; const x = cv.getContext('2d')!; x.setTransform(dpr, 0, 0, dpr, 0, 0); return [x, w]; }
    // 时间轴：上排时代名，中间一条细色带，下排年份；所有文字按实际宽度避让，绝不叠在一起
    // 事件按时间排列。只在数据、宽度或像素比变化时重画，命中取指针附近最近的原事件。
    let ticks: any=[], tickWidth: any=0;
    function tickAt(ev: any) {
        if (!ticks.length) return;
        const rect=ev.target.getBoundingClientRect(), u=(ev.clientX-rect.left)/rect.width;
        let a: any=0, b: any=ticks.length;
        while (a<b) {
            const m=(a+b)>>>1;
            if (tOf(ticks[m].time)<=u) a=m+1;
            else b=m;
        }
        const dist=(e: any)=>Math.abs(tOf(e.time)-u)*rect.width;
        const e=a===0 || a<ticks.length && dist(ticks[a])<dist(ticks[a-1]) ? ticks[a] : ticks[a-1];
        return dist(e)<=4 ? e : null;
    }
    function drawTicks(w: any) {
        const cv=tlDollar('tlTicks'), dpr=(devicePixelRatio||1)*UZ(cv);
        cv.hidden=false;
        if (cv.hidden || tickWidth===Math.round(w*dpr) && cv.height===Math.round(9*dpr)) return;
        cv.width=tickWidth=Math.round(w*dpr);
        cv.height=Math.round(9*dpr);
        const ctx=cv.getContext('2d');
        ctx.scale(dpr,dpr);
        ctx.strokeStyle='#fbf6ea';
        for (const e of ticks) {
            ctx.fillStyle = layer === 'disaster' ? disasterArt[(e as RecordedDisaster).dk ?? 'unknown'][0] : KIND_COL[e.kind] || '#888';
            ctx.beginPath();
            ctx.arc(tOf(e.time)*w,4,e.kind==='stage'?2:3,0,2*Math.PI);
            ctx.fill();ctx.stroke();
        }
    }
    // 与纪元带共用 tOf 和 fitCanvas。刻度、史事与缩放都遵守同一段非线性映射。
    function drawClimateTl(): void {
        const geo: GeoDisplay | undefined = tlApp.data?.geo;
        const button: HTMLButtonElement = tlDollar('tlWeather'), cv: HTMLCanvasElement = tlDollar('tlClimate');
        const enabled = !!geo && geo.geoV >= 2 && !deep();
        button.hidden = !enabled;
        cv.hidden = !enabled || button.getAttribute('aria-expanded') !== 'true';
        tlDollar('timeline').classList.toggle('tl-has-weather', !cv.hidden);
        button.textContent = cv.hidden ? '天时 ▾' : '天时 ▴';
        if (cv.hidden || !geo) {
            tlDollar('tlForecast').hidden = true;
            return;
        }
        const [ctx, width] = fitCanvas(cv, 18);
        const p = geo.pulse, tide = !!tlApp.data.magic;
        if (!p?.dT?.length) return;
        const h = tide ? 14 : 18;
        let right = 0;
        for (let i = 0; i < p.dT.length; i++) {
            const next = i === p.dT.length - 1 ? width : Math.round(tOf(Math.min(p.endYear, (i + 1) * 10)) * width);
            const v = Math.min(1, Math.abs(p.dT[i]) / 2.1);
            const rgb = p.dT[i] < 0 ? [48, 109, 145] : [193, 92, 39];
            ctx.fillStyle = 'rgb(' + rgb.map((c: number, k: number) => Math.round([227, 211, 174][k] * (1 - v) + c * v)).join(',') + ')';
            ctx.fillRect(right, 0, next - right, h);
            if (tide) {
                ctx.fillStyle = 'rgb(' + Math.round(67 + 119 * p.magicTrend[i]) + ',83,' + Math.round(83 + 148 * p.magicTrend[i]) + ')';
                ctx.fillRect(right, h, next - right, 4);
            }
            if (p.volcanicShock[i] > 0) {
                ctx.fillStyle = '#252430';
                ctx.fillRect(right, 0, Math.max(2, next - right), h);
            }
            right = next;
        }
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = 'bold 10px sans-serif';
        let last = -32;
        for (let i = 0; i < H.eraAt.length; i++) {
            if (i && H.eraAt[i] === H.eraAt[i - 1]) continue;
            const x = Math.round(tOf(i * H.eraStep) * width);
            if (x < last + 18 || x + 14 > width) continue;
            ctx.fillStyle = '#262b30';
            ctx.fillRect(x, 0, 14, h);
            ctx.fillStyle = '#fff2ce';
            ctx.fillText(String(H.eraAt[i]), x + 7, h / 2 + .5);
            last = x;
        }
    }
    let bandEra = -1;
    function eraCaptionTl(ctx: CanvasRenderingContext2D, stage: number, width: number): string {
        const name: string = H.eraNames[stage] || '';
        if (ctx.measureText(name).width <= width) return name;
        const short = name.replace(/时代$/, '');
        return ctx.measureText(short).width <= width ? short : '';
    }
    function drawBand() {
        if (!H)
            return;
        drawClimateTl();
        const BH = 46, [x, w] = fitCanvas(tlDollar('tlBand'), BH);
        drawTicks(w);
        x.clearRect(0, 0, w, BH);
        const css = getComputedStyle(document.documentElement), tok = (k: any, d: any) => css.getPropertyValue(k).trim() || d;
        const cType = tok('--type', '#fffaee'), cSec = tok('--secondary', '#c9c5b9'), cMuted = tok('--muted', '#8a877e'), cRule = tok('--rule', '#4a4a46'), cRaised = tok('--raised', '#2a2a2a');
        const sans = tok('--font', 'sans-serif'), mono = tok('--mono', 'monospace');
        const segs: { e: number; y0: number; y1: number }[] = [];
        const n = H.eraAt.length;
        for (let k = 0; k < n; k++) {
            const e = H.eraAt[k], y0 = k * H.eraStep, y1 = Math.min(H.E, (k + 1) * H.eraStep);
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
            const a = Math.min(w - 2, Math.round(tOf(sg.y0) * w)), b = Math.round(tOf(sg.y1) * w), live = sg.e === cur;
            x.fillStyle = sg.e === 0 ? cRaised : `rgb(${STAGE_COL[sg.e]})`;
            x.fillRect(a + (a > 0 ? 1 : 0), BAND_Y, Math.max(1, b - a - (a > 0 ? 1 : 0)), BAND_H);
            // 时代起点的竖向标记
            x.fillStyle = cRule;
            if (a > 0)
                x.fillRect(a, 1, 1, BAND_Y + BAND_H - 1);
            x.font = (live ? '700 ' : '500 ') + '11px ' + sans;
            const lx = a + (a > 0 ? 5 : 0), t = eraCaptionTl(x, sg.e, b - lx - 3);
            if (t && lx >= labelRight + 6) {
                x.fillStyle = live ? cType : cSec;
                x.fillText(t, lx, 11);
                labelRight = lx + x.measureText(t).width;
            }
        }
        // 年份：起点、城邦时代起点、每 500 年、终点；按文字实宽排布，终点优先
        x.font = '400 10px ' + mono;
        x.textBaseline = 'top';
        const marks = deep()?[1]:[0, Math.round(Y0)];
        for (let yy = deep()?500:Math.ceil(Y0 / 500) * 500; yy < H.E; yy += 500)
            marks.push(yy);
        const box = (yy: any) => { const px = tOf(yy) * w, tw = x.measureText(String(yy)).width; const left = yy === 0 ? px : Math.min(w - tw, Math.max(0, px - tw / 2)); return { yy, px, left, right: left + tw }; };
        const placed = [];
        const end = box(H.E);
        end.left = Math.max(0, w - (end.right - end.left));
        end.right = w;
        for (const yy of [...new Set(marks)].sort((p: any, q: any) => p - q)) {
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
    const RIV: any = { data: null, cache: null, geo: null, forH: null };
    function toggleRiver(force?: any) {
        const el = tlDollar('tlRiver');
        const nextOpen = force === undefined ? el.hidden : !!force;
        if (!H) {
            el.hidden = true;
            tlDollar('tlRiverBtn').classList.remove('on');
            return;
        }
        el.hidden = !nextOpen;
        tlDollar('tlRiverBtn').classList.toggle('on', !el.hidden);
        if (!el.hidden) {
            G.PowerRank?.hide();
            if (!RIV.data || RIV.forH !== H) {
                RIV.data = buildRiver();
                RIV.forH = H;
            }
            RIV.cache = null;
            drawRiver();
        }
    }
    function buildRiver() {
        const P = H.polities, nP = P.length, O = H.own;
        let minB: any = H.E;
        for (const q of P)
            if (q.born < minB)
                minB = q.born;
        const STEP = 25, S = [], t0 = Math.max(0, Math.floor((minB - 60) / STEP) * STEP);
        for (let t: any = t0; t < H.E; t += STEP)
            S.push(t);
        S.push(H.E);
        const nS = S.length; /* 从第一个国家兴起前不久开始：史前不占画面 */
        // 每个政权在各采样年份的疆域面积
        const A = new Float32Array(nP * nS);
        let land: any = 0;
        for (let r: any = 1; r <= H.nR; r++) {
            if (H.weight[r] > 0)
                land += H.area[r];
            const a = O.off[r], b = O.off[r + 1];
            if (a === b)
                continue;
            const w = H.area[r];
            let i: any = a;
            for (let k: any = 0; k < nS; k++) {
                while (i < b && O.year[i] <= S[k])
                    i++;
                const o = i > a ? O.owner[i - 1] : -1;
                if (o >= 0)
                    A[countryOf(o, S[k]) * nS + k] += w;
            }
        }
        // 国统：改朝换代、起义建立的新朝共享国统
        const linIdx = new Map(), L: any = [];
        P.forEach((q: any, i: any) => { let li: any = linIdx.get(q.lin); if (li === undefined) {
            li = L.length;
            linIdx.set(q.lin, li);
            L.push({ members: [], area: new Float32Array(nS), peak: 0, born: q.born, died: 0 });
        } const g = L[li]; g.members.push(i); g.born = Math.min(g.born, q.born); g.died = Math.max(g.died, q.died === null || q.died === undefined ? H.E : q.died); for (let k: any = 0; k < nS; k++)
            g.area[k] += A[i * nS + k]; });
        for (const g of L) {
            let pk: any = 0, pp: any = g.members[0];
            for (let k: any = 0; k < nS; k++)
                if (g.area[k] > pk)
                    pk = g.area[k];
            g.peak = pk;
            for (const m of g.members)
                if (P[m].peakN > P[pp].peakN)
                    pp = m;
            g.color = P[pp].color;
            g.first = g.members.reduce((a: any, b: any) => P[a].born <= P[b].born ? a : b);
            g.civ = P[g.first].civ;
            g.last = g.members.reduce((a: any, b: any) => (P[a].died ?? H.E) >= (P[b].died ?? H.E) ? a : b);
        }
        // 选出成过气候的国统（其余并成“诸小国”）
        const ranked = L.map((_g: any, i: any) => i).filter((i: any) => L[i].peak >= land * 0.0025).sort((a: any, b: any) => L[b].peak - L[a].peak).slice(0, 120);
        const shown = new Set(ranked);
        const others = new Float32Array(nS);
        L.forEach((g: any, i: any) => { if (!shown.has(i))
            for (let k: any = 0; k < nS; k++)
                others[k] += g.area[k]; });
        // 排序：按文明分组；分裂、割据、起义而来的国统紧挨母国（看上去就是分叉）
        const parentOf = (i: any) => { const q = P[L[i].first]; const pa = q.parents.find((x: any) => x.kind === 'split' || x.kind === 'secede' || x.kind === 'revolt'); if (!pa)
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
        [...ranked].sort((a: any, b: any) => L[a].born - L[b].born).forEach((i: any) => { const c = L[i].civ; if (!civOrder.has(c))
            civOrder.set(c, civOrder.size); });
        roots.sort((a: any, b: any) => civOrder.get(L[a].civ) - civOrder.get(L[b].civ) || L[a].born - L[b].born);
        const order: any = [];
        const dfs = (i: any) => { order.push(i); for (const c of (kids.get(i) || []).sort((a: any, b: any) => L[a].born - L[b].born))
            dfs(c); };
        roots.forEach(dfs);
        // 汇流：国统终结时被谁吞并；复国：虚线连回故国
        const merges = [], restores = [];
        for (const i of order) {
            const lq = P[L[i].last];
            if (lq.died === null || lq.died === undefined)
                continue;
            const ch = lq.children.find((x: any) => x.kind === 'conquer');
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
        let mxT: any = 0;
        const totK = new Float32Array(nS);
        for (let k: any = 0; k < nS; k++) {
            let a: any = others[k];
            for (const i of order)
                a += L[i].area[k];
            totK[k] = a;
            if (a > mxT)
                mxT = a;
        }
        let kf: any = 0;
        while (kf < nS - 1 && totK[kf] < mxT * 0.03)
            kf++;
        const tStart = Math.max(t0, S[kf] - 100);
        return { S, nS, A, L, order, others, land, merges, restores, linIdx, t0: tStart };
    }
    function riverX(t: any, w: any) { const t0 = RIV.data ? RIV.data.t0 : 0; return 16 + Math.max(0, Math.min(1, (t - t0) / Math.max(1, H.E - t0))) * (w - 32); }
    function drawRiver() {
        const el = tlDollar('tlRiver');
        if (el.hidden || !RIV.data)
            return;
        const D: any = RIV.data, cv = tlDollar('tlRiverCv');
        const box = cv.parentElement.getBoundingClientRect(), z = UZ(cv), dpr = (devicePixelRatio || 1) * z, w = Math.max(200, box.width / z), hh = Math.max(160, box.height / z);
        if (!RIV.cache || RIV.cache.w !== w || RIV.cache.h !== hh) {
            const off = document.createElement('canvas');
            off.width = Math.round(w * dpr);
            off.height = Math.round(hh * dpr);
            const x: any = off.getContext('2d');
            x.setTransform(dpr, 0, 0, dpr, 0, 0);
            const top = 24, bot = hh - 20, plotH = bot - top, P = H.polities, gap = 0.8;
            x.fillStyle = '#fbfaf6';
            x.fillRect(0, 0, w, hh);
            // 时代色带
            {
                const n = H.eraAt.length;
                let k0: any = 0;
                x.font = '600 10px sans-serif';
                x.textBaseline = 'middle';
                x.textAlign = 'center';
                for (let k: any = 1; k <= n; k++)
                    if (k === n || H.eraAt[k] !== H.eraAt[k0]) {
                        const e = H.eraAt[k0], a = riverX(k0 * H.eraStep, w), b = riverX(Math.min(H.E, k * H.eraStep), w);
                        x.fillStyle = e === 0 ? '#e8e2d0' : `rgb(${STAGE_COL[e]})`;
                        x.globalAlpha = 0.5;
                        x.fillRect(a, 4, b - a, 13);
                        x.globalAlpha = 1;
                        const t = eraCaptionTl(x, e, b - a - 6);
                        if (t) {
                            x.fillStyle = e <= 2 ? '#7a6e58' : '#fff';
                            x.fillText(t, (a + b) / 2, 10.5);
                        }
                        k0 = k;
                    }
            }
            // 堆叠：每个采样年份，按顺序从上往下排各国统，底部为诸小国与部族之地
            const Y0 = D.order.map(() => new Float32Array(D.nS)), Y1 = D.order.map(() => new Float32Array(D.nS));
            /* 上下对称居中的流图：按整段历史里国家疆域总和的最大值撑满高度 */
            let mxTot: any = 1e-9;
            const tot = new Float32Array(D.nS);
            for (let k: any = 0; k < D.nS; k++) {
                let a: any = D.others[k];
                D.order.forEach((li: any) => { a += D.L[li].area[k]; });
                tot[k] = a;
                if (a > mxTot)
                    mxTot = a;
            }
            const nGap = new Float32Array(D.nS);
            for (let k: any = 0; k < D.nS; k++)
                D.order.forEach((li: any) => { if (D.L[li].area[k] > 0)
                    nGap[k]++; });
            let mxGap: any = 0;
            for (let k: any = 0; k < D.nS; k++)
                mxGap = Math.max(mxGap, nGap[k]);
            const gp = Math.min(gap, plotH * 0.12 / Math.max(1, mxGap)), sc = (plotH * 0.95 - gp * mxGap) / mxTot;
            for (let k: any = 0; k < D.nS; k++) {
                let acc: any = top + (plotH - tot[k] * sc - gp * nGap[k]) / 2;
                D.order.forEach((li: any, j: any) => { const hgt = D.L[li].area[k] * sc; Y0[j][k] = acc; Y1[j][k] = acc + hgt; acc += hgt + (hgt > 0 ? gp : 0); });
            }
            RIV.sc = sc;
            const X = D.S.map((t: any) => riverX(t, w));
            const strip = (ya: any, yb: any, k0: any, k1: any, fill: any) => { x.beginPath(); x.moveTo(X[k0], ya[k0]); for (let k: any = k0 + 1; k <= k1; k++) {
                const xm = (X[k - 1] + X[k]) / 2;
                x.bezierCurveTo(xm, ya[k - 1], xm, ya[k], X[k], ya[k]);
            } x.lineTo(X[k1], yb[k1]); for (let k: any = k1 - 1; k >= k0; k--) {
                const xm = (X[k + 1] + X[k]) / 2;
                x.bezierCurveTo(xm, yb[k + 1], xm, yb[k], X[k], yb[k]);
            } x.closePath(); x.fillStyle = fill; x.fill(); x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = 0.6; x.stroke(); };
            D.order.forEach((li: any, j: any) => {
                const g = D.L[li];
                let k0: any = -1, k1: any = -1;
                for (let k: any = 0; k < D.nS; k++)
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
                let lastSeam: any = -1e9;
                for (const m of g.members) {
                    if (m === g.first)
                        continue;
                    const t = P[m].born, k = D.S.findIndex((s0: any) => s0 >= t);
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
                for (let k: any = 0; k < D.nS; k++) {
                    let last: any = top + (plotH - tot[k] * sc - gp * nGap[k]) / 2;
                    D.order.forEach((_li: any, j: any) => { if (Y1[j][k] > last)
                        last = Y1[j][k]; });
                    ya[k] = last + (D.others[k] > 0 ? gp : 0);
                    yb[k] = ya[k] + D.others[k] * sc;
                }
                strip(ya, yb, 0, D.nS - 1, 'rgba(176,170,160,.45)');
                {
                    let bk: any = 0, bw: any = 0;
                    for (let k: any = 0; k < D.nS; k++)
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
            const mid = (j: number, k: number) => (Y0[j][k] + Y1[j][k]) / 2, posOf = new Map<number, number>(D.order.map((li: number, j: number) => [li, j]));
            const kAt = (t: number) => {
                const idx = D.S.findIndex((s0: number) => s0 >= t);
                return idx < 0 ? Math.max(0, D.nS - 1) : Math.max(0, Math.min(D.nS - 1, idx));
            };
            x.lineWidth = 1.2;
            for (const [a, b, t] of D.merges) {
                const ja = posOf.get(a), jb = posOf.get(b);
                if (ja === undefined || jb === undefined) continue;
                const k = kAt(t), kp = Math.max(0, k - 1);
                const xa = X[kp], ya = mid(ja, kp), xb = X[Math.min(D.nS - 1, k + 1)], yb = mid(jb, Math.min(D.nS - 1, k + 1));
                x.strokeStyle = 'rgba(60,52,44,.28)';
                x.beginPath();
                x.moveTo(xa, ya);
                x.bezierCurveTo((xa + xb) / 2, ya, (xa + xb) / 2, yb, xb, yb);
                x.stroke();
            }
            x.setLineDash([3, 3]);
            for (const [a, b, t] of D.restores) {
                const ja = posOf.get(a), jb = posOf.get(b);
                if (ja === undefined || jb === undefined || !D.L[b]) continue;
                const k = kAt(t), kp = Math.max(0, k - 1), ka = Math.max(0, k - 2), xb = riverX(t, w), f = k === kp || D.S[k] === D.S[kp] ? 0 : (t - D.S[kp]) / (D.S[k] - D.S[kp]), yb = mid(jb, kp) + (mid(jb, k) - mid(jb, kp)) * f;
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
            D.order.forEach((li: any, j: any) => {
                for (const m of D.L[li].members) {
                    let bk: any = -1, bw: any = 0;
                    for (let k: any = 0; k < D.nS; k++)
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
                    let a: any = bk, b: any = bk;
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
            let lastX: any = -99;
            for (let t: any = Math.ceil(D.t0 / 250) * 250; t <= H.E; t += 250) {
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
                const c: any = RIV.cache;
                x.strokeStyle = '#1a73e8';
                x.lineWidth = 2;
                x.beginPath();
                for (let k: any = 0; k < RIV.data.nS; k++) {
                    if (c.Y1[j][k] - c.Y0[j][k] <= 0)
                        continue;
                    x.rect(c.X[k] - 1, c.Y0[j][k], 2, c.Y1[j][k] - c.Y0[j][k]);
                }
                x.stroke();
            }
        }
    }
    function riverAtTl(ev: any) {
        const c: any = RIV.cache, D: any = RIV.data;
        if (!c || !D)
            return null;
        const r = tlDollar('tlRiverCv').getBoundingClientRect(), z = UZ(tlDollar('tlRiverCv')), mx = (ev.clientX - r.left) / z, my = (ev.clientY - r.top) / z;
        let k: any = 0, bd: any = 1e9;
        c.X.forEach((xx: any, i: any) => { const d = Math.abs(xx - mx); if (d < bd) {
            bd = d;
            k = i;
        } });
        for (let j: any = 0; j < D.order.length; j++)
            if (my >= c.Y0[j][k] && my <= c.Y1[j][k] && c.Y1[j][k] > c.Y0[j][k]) {
                const g = D.L[D.order[j]];
                let m: any = -1, ma: any = 0;
                for (const p of g.members)
                    if (D.A[p * D.nS + k] > ma) {
                        ma = D.A[p * D.nS + k];
                        m = p;
                    }
                return { k, t: D.S[k], m, share: ma / D.land, mx, my };
            }
        return { k, t: D.S[k], m: -1, mx, my };
    }
    function riverHover(ev: any) {
        const h0: any = riverAtTl(ev), tip = tlDollar('tlRiverTip');
        if (!h0 || h0.m < 0) {
            tip.hidden = true;
            return;
        }
        const q = H.polities[h0.m];
        tip.innerHTML = `<b>${escTl(polName(h0.m, h0.t, Math.max(1, countAt(h0.m, h0.t))))}</b><span>${dateLabel(q.born)} — ${q.died === null || q.died === undefined ? '至今' : dateLabel(q.died)}</span><span>${dateLabel(h0.t)} · 占世界陆地 ${(h0.share * 100).toFixed(1)}%</span><span style="color:#c9c2b3">点击：跳到这一年并查看该国</span>`;
        tip.hidden = false;
        tip.style.left = Math.min(h0.mx + 14, tlDollar('tlRiverCv').clientWidth - 200) + 'px';
        tip.style.top = (h0.my + 12) + 'px';
    }
    function riverClick(ev: any) { const h0 = riverAtTl(ev); if (!h0)
        return; setPlaying(false); setYear(h0.t); if (h0.m >= 0)
        setFocus(h0.m); drawRiver(); }
    const ROW_H = 15;
    function drawRows() {
        if (!H || tlDollar('tlDrawer').hidden)
            return;
        const h = rows.length * ROW_H + 6, [x, w] = fitCanvas(tlDollar('tlRowsCv'), h), bw = w - NAME_W - 8, X = (yy: any) => NAME_W + tOf(yy) * bw;
        x.clearRect(0, 0, w, h);
        x.textBaseline = 'middle';
        x.fillStyle = '#f4f1ea';
        x.fillRect(NAME_W, 0, PRE * bw, h); // 史前段
        rows.forEach((row: any, i: any) => {
            const y0 = 3 + i * ROW_H;
            x.fillStyle = `rgb(${row.color})`;
            x.fillRect(2, y0 + 3, 9, 9);
            x.font = (row.kind === 'ancient' ? 'italic ' : '') + '12px ' + SERIF;
            x.fillStyle = row.kind === 'ancient' ? '#6b5a48' : '#2e2a26';
            x.textAlign = 'left';
            let nm: any = row.name;
            while (x.measureText(nm).width > NAME_W - 20 && nm.length > 2)
                nm = nm.slice(0, -1);
            x.fillText(nm, 16, y0 + ROW_H / 2);
            for (let s: any = 1; s <= 8; s++) {
                const a = row.ages[s];
                if (a == null || a >= row.end)
                    continue;
                let b: any = row.end;
                for (let t: any = s + 1; t <= 8; t++)
                    if (row.ages[t] != null) {
                        b = Math.min(b, row.ages[t]);
                        break;
                    }
                x.fillStyle = `rgb(${STAGE_COL[s]})`;
                x.fillRect(X(a), y0 + 3, Math.max(1, X(b) - X(a)), ROW_H - 6);
            }
            if (row.fallen) {
                x.font = '10px sans-serif';
                x.fillStyle = '#8b7f70';
                x.fillText('亡', X(row.end) + 4, y0 + ROW_H / 2);
            }
        });
        x.fillStyle = 'rgba(26,115,232,.9)';
        x.fillRect(X(year) - 0.75, 0, 1.5, h);
    }
    function rowAt(ev: any) { const r = tlDollar('tlRowsCv').getBoundingClientRect(); const i = Math.floor(((ev.clientY - r.top) / UZ(rc0()) - 3) / ROW_H); return rows[i] || null; }
    function rowTitle(row: any) {
        const ages = [];
        for (let s: any = 1; s <= 8; s++)
            if (row.ages[s] != null && row.ages[s] < row.end)
                ages.push(`${row.stageNames[s]} ${row.ages[s]}`);
        return `${row.name}（${cultureOwner(row)} · ${row.type}文明 · 文化库：${row.lib}）\n${ages.join(' → ')}${row.fallen ? `\n约${dateLabel(row.end)}衰亡，故地并入${row.succ >= 0 && H.civs[row.succ] ? H.civs[row.succ].name : '后来者'}` : ''}${row.titles ? `\n政体称谓：${[row.titles[2], row.titles[3], row.titles[4], row.titles[5]].filter(Boolean).join(' → ')}` : ''}`;
    }
    // 人口只读最近一个不晚于当前年份的采样，不插值也不借用未来数据。
    function humanSnapshotAt(y: any) {
        const list = H.human && H.human.snapshots;
        if (!list || !list.length)
            return null;
        let lo: any = 0, hi: any = list.length;
        while (lo < hi) {
            const m = (lo + hi) >>> 1;
            if (list[m].year <= y)
                lo = m + 1;
            else
                hi = m;
        }
        return lo ? list[lo - 1] : null;
    }
    function humanGroupRows(regions: any, snap: any) {
        const groups = [new Map(), new Map(), new Map()];
        let total: any = 0;
        for (const r of regions)
            for (let i: any = snap.offsets[r]; i < snap.offsets[r + 1]; i++) {
                const n = snap.population[i];
                if (!(n > 0))
                    continue;
                total += n;
                [snap.species[i], snap.culture[i], snap.religion[i]].forEach((id: any, k: any) => groups[k].set(id, (groups[k].get(id) || 0) + n));
            }
        const name = [(id: any) => H.human.species[id] ? H.human.species[id].label : '未知种族', cultureName,
            (id: any) => id >= 0 ? (H.religions[id] ? H.religions[id].name : '未知信仰') : '原始宗教'];
        const fmt = (map: any) => {
            const sorted = [...map].sort((a: any, b: any) => b[1] - a[1] || a[0] - b[0]);
            return sorted;
        };
        const pct = (value: any) => { const p = value * 100 / total; return p < 0.1 ? '<0.1%' : p.toFixed(1) + '%'; };
        const rows = [['人口记录', `第 ${snap.year} 年 · ${Math.round(total).toLocaleString('zh-CN')} 人`]];
        if (snap.calculatedThroughYear < snap.year)
            rows.push(['人口步进', `演算至第 ${snap.calculatedThroughYear} 年，其后不足十年沿用该人口状态`]);
        if (total > 0)
            groups.forEach((map: any, k: any) => {
                const values = fmt(map), visible = values.slice(0, 3).map(([id, n]: any) => `${name[k](id)} ${pct(n)}`);
                const rest = values.slice(3).reduce((n: any, item: any) => n + item[1], 0);
                if (rest)
                    visible.push(`其他 ${pct(rest)}`);
                rows.push([['种族', '文化构成', '信仰构成'][k], visible.join('、')]);
            });
        return rows;
    }
    // 人口组取最近采样；模板和地方采用词条只展示所选年份已存在的内容。
    function humanTraitRows(r: any, snap: any, y: any) {
        const ids = [new Set(), new Set(), new Set()];
        for (let i: any = snap.offsets[r]; i < snap.offsets[r + 1]; i++)
            if (snap.population[i] > 0) {
                ids[0].add(snap.species[i]);
                ids[1].add(snap.culture[i]);
                ids[2].add(snap.religion[i]);
            }
        const catalog = new Map(G.HumanRules.TRAITS.map((t: any) => [t.id, t]));
        const fmt = (def: any, local?: any) => {
            const traits: any = new Map((def.traits || []).map((t: any) => [t.id, t.strength]));
            for (const e of local || [])
                traits.set(e.trait, Math.max(traits.get(e.trait) || 0, e.strength));
            return [...traits].map(([id, strength]: any) => { const t: any = catalog.get(id); return `${t ? t.label : id}${strength < 1 ? `（${Math.round(strength * 100)}%）` : ''}`; }).join('、') || '无';
        };
        const rows = [], specs = [...ids[0]].sort((a: any, b: any) => a - b).map((id: any) => H.human.species[id]).filter(Boolean);
        if (specs.length)
            rows.push(['种族天赋', specs.map((def: any) => `${def.label}：${fmt(def)}`).join('；')]);
        const cultures = [...ids[1]].sort((a: any, b: any) => a - b).map((id: any) => {
            const def = id >= 0 ? H.civs[id] : id <= -2 ? H.ancient[-2 - id] : null;
            if (!def)
                return null;
            const local = (H.human.exchange || []).filter((e: any) => e.region === r && e.targetCulture === id && e.year <= y);
            return `${def.name}：${fmt(def, local)}`;
        }).filter(Boolean);
        if (cultures.length)
            rows.push(['文化理念', cultures.join('；')]);
        const faiths = [...ids[2]].sort((a: any, b: any) => a - b).map((id: any) => id >= 0 ? H.religions[id] : null)
            .filter((def: any) => def && Number.isFinite(def.founded) && def.founded <= y);
        if (faiths.length)
            rows.push(['宗教信条', faiths.map((def: any) => `${def.name}：${fmt(def)}`).join('；')]);
        if (rows.length)
            rows.unshift(['词条日期', `${dateLabel(y)}；关联人口取第 ${snap.year} 年采样`]);
        return rows;
    }
    function latestLocal(records: any, r: any, y: any, migration: any = false) {
        const hits: any[] = [];
        let latest = -Infinity;
        for (const e of records || []) {
            if (e.year > y || e.year < latest || (migration ? e.from !== r && e.to !== r : e.region !== r)) continue;
            if (e.year > latest) { latest = e.year; hits.length = 0; }
            hits.push(e);
        }
        return hits;
    }
    function humanRows(r: any, y: any) {
        if (!H.human)
            return [];
        const snap = humanSnapshotAt(y);
        if (!snap)
            return [['人口记录', '该年份之前暂无采样']];
        if (snap.offsets[r] === undefined || snap.offsets[r + 1] === undefined)
            return [['人口记录', `第 ${snap.year} 年 · 无此地区数据`]];
        const peoples=H.human.peoples;
        const disaster=peoples?.disasters?.findLast((z: any)=>z.r===r && z.year<=y);
        const empty=disaster && y<(disaster.reopened ?? Infinity) ? disaster : null;
        if(empty) return [['人口记录','魔灾封闭区 · 无人居住'],['灾变记录',dateLabel(empty.year)+'有 '+empty.moved.toLocaleString('zh-CN')+' 人撤离，'+empty.dead.toLocaleString('zh-CN')+' 人遇难']];
        const rows = humanGroupRows([r], snap), changes = H.human.exchange || [];
        if(disaster && disaster.reopened<=y) rows.push(['灾变记录', `${dateLabel(disaster.year)}撤离 ${disaster.moved.toLocaleString('zh-CN')} 人、遇难 ${disaster.dead.toLocaleString('zh-CN')} 人；${dateLabel(disaster.reopened)}恢复宜居，首批迁入 ${(disaster.resettled ?? 0).toLocaleString('zh-CN')} 人`]);
        const founderLabel = peoples?.founder?.[r] >= 0 ? H.human?.species?.[peoples.founder[r]]?.label : '';
        if (peoples?.initial?.[r] > 0 && founderLabel) rows.push(['最早居民', founderLabel + ' · ' + peoples.initial[r].toLocaleString('zh-CN') + ' 人']);
        const state=H.polities[ownerAt(r,y)]?.community?.findLast((a: any)=>a.year<=y);
        if(state && (tlApp.data.magic || (H.human?.species?.length || 0) > 1))
            rows.push(['族群政策',state.policy]);
        rows[0] = ['人口记录', `${dateLabel(y)}约 ${Math.round(regPopAt(r, y)).toLocaleString('zh-CN')} 人（户口逐十年记账）· 族群构成取第 ${snap.year} 年采样`];
        rows.push(...humanTraitRows(r, snap, y));
        const exchanges = latestLocal(changes, r, y);
        if (exchanges.length) {
            const text = exchanges.map((e: any) => {
                const trait = G.HumanRules.TRAITS.find((t: any) => t.id === e.trait);
                return `${cultureName(e.targetCulture)}部分居民转向${cultureName(e.sourceCulture)}，当地吸收${trait?.label || e.trait}词条`;
            });
            rows.push(['文化交流', `第 ${exchanges[0].year} 年 · ${text.join('；')}`]);
        }
        const moves = latestLocal(H.human.migration, r, y, true);
        if (moves.length) {
            const prefix = (i: any) => moves.length > 1 ? `${i+1}. ` : '';
            const records = moves.map((e: any, i: any) => `${prefix(i)}${H.human.species[e.species]?.label || '未知种族'}${e.to===r?'迁入':'迁出'} ${e.population.toLocaleString('zh-CN')} 人`);
            const costs = moves.map((e: any, i: any) => `${prefix(i)}路程 ${e.travelDays.toFixed(1)} 天 · 折算成本 ${e.costDays.toFixed(1)} 天 · ${e.reason}`);
            const inbound = moves.reduce((n: any, e: any)=>n+(e.to===r?e.population:0),0);
            const outbound = moves.reduce((n: any, e: any)=>n+(e.from===r?e.population:0),0);
            const subtotal = moves.length>1 ? `样本合计迁入 ${inbound.toLocaleString('zh-CN')} 人、迁出 ${outbound.toLocaleString('zh-CN')} 人 · ` : '';
            rows.push(['迁徙记录', `第 ${moves[0].year} 年 · ${subtotal}${records.join('；')}（仅列该期留存样本）`]);
            rows.push(['迁徙条件', costs.join('；')]);
        }
        const economy = H.human.economy;
        if (economy && y >= H.E && snap.year === H.E) {
            const demand = economy.foodDemand[r], available = economy.foodAvailable[r], cost = economy.unitCost[r];
            if (Number.isFinite(demand) && Number.isFinite(available))
                rows.push(['终局粮食估计', `需求 ${Math.round(demand).toLocaleString('zh-CN')} · 可用 ${Math.round(available).toLocaleString('zh-CN')} 人年粮（不计库存）`]);
            if (economy.foodProduction && economy.foodImport && economy.foodExport) {
                const f = (v: number) => Math.round(v).toLocaleString('zh-CN');
                rows.push(['粮食来源', `本地净产 ${f(economy.foodProduction[r])} + 输入 ${f(economy.foodImport[r])} − 输出 ${f(economy.foodExport[r])}${economy.militaryExtra?.[r] > 0 ? ` − 驻军加餐 ${f(economy.militaryExtra[r])}` : ''} 人年粮`]);
            }
            if (Number.isFinite(cost))
                rows.push(['供粮成本估计', `${cost.toFixed(1)} 劳动小时/人年粮（非交易价格）`]);
            if (economy.guards[r] > 0)
                rows.push(['要塞供养', `驻军 ${economy.guards[r].toLocaleString('zh-CN')} 人${economy.militaryLaborLoss?.[r] > 0 ? ` · 净产已扣除驻守减产 ${Math.round(economy.militaryLaborLoss[r]).toLocaleString('zh-CN')} 人年粮` : ''} · 供养后余粮 ${Math.round(economy.foodAfterFort[r] - demand).toLocaleString('zh-CN')} 人年粮`]);
        }
        rows.push(['推演条件', '适温、食物、时代承载之限、治理与民怨参与人口变化；战乱、破城、饥荒、瘟疫、民变直接减员；粮食不计库存；水运调粮需要两岸港镇和当年通航的河道或海路']);
        return rows;
    }
    // 环形图：构成比例一眼可见；中心写最大一项的占比
    function donut(rows: any, total: any, center: any, sub: any) {
        const R = 32, C = 2 * Math.PI * R, tot = Math.max(1, total);
        let off: any = 0;
        const arcs = rows.map((r: any) => { const len = r.n / tot * C, gap = rows.length > 1 && len > 2.5 ? 1.2 : 0, a = `<circle r="${R}" cx="40" cy="40" fill="none" stroke="${r.color}" stroke-width="9" stroke-dasharray="${Math.max(0.01, len - gap).toFixed(2)} ${(C - Math.max(0.01, len - gap)).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}"><title>${escTl(r.name)} ${(r.n / tot * 100).toFixed(1)}%</title></circle>`; off += len; return a; }).join('');
        return `<svg class="tp-donut" viewBox="0 0 80 80" aria-hidden="true"><g transform="rotate(-90 40 40)"><circle r="${R}" cx="40" cy="40" fill="none" stroke="rgba(19,17,14,.06)" stroke-width="9"/>${arcs}</g><text x="40" y="39" text-anchor="middle" class="tp-donut-v">${center}</text><text x="40" y="52" text-anchor="middle" class="tp-donut-s">${escTl([...sub].slice(0, 4).join(''))}</text></svg>`;
    }
    // 单国视角的人口：总量 + 种族 / 文化 / 信仰三条构成色带（前四名列出，余者并入“其他”）
    const MIX_PAL = ['#b0754a', '#4f7a8a', '#8a6aa0', '#6f8f4e', '#b39345', '#9a5a5a', '#5f6f9a', '#8c8172'];
    function renderHumanFocus() {
        const el = tlDollar('tlHumanPop');
        if (!el || !H.human)
            return;
        const snap = humanSnapshotAt(year), hint = tlDollar('tlGrpPopHint');
        const regions = [];
        if (snap)
            for (let r: any = 1; r <= H.nR; r++) {
                const p = ownerAt(r, year);
                if (belongsTo(p, focusP, year))
                    regions.push(r);
            }
        const big = (n: any) => n >= 1e8 ? [(n / 1e8).toFixed(2), '亿'] : n >= 1e4 ? [(n / 1e4).toFixed(n >= 1e6 ? 0 : 1), '万'] : [Math.round(n).toLocaleString('zh-CN'), '人'];
        if (!snap || !regions.length) {
            if (hint)
                hint.textContent = '';
            el.innerHTML = `<p class="tf-none">${!snap ? '这一年之前还没有人口记录。' : `第 ${snap.year} 年记录人口时，本国尚无疆土。`}</p>`;
            return;
        }
        const maps = [new Map(), new Map(), new Map()], ethnic=new Map();
        let total: any = 0;
        for (const r of regions)
            if (regPopAt(r,year)>0) for (let i: any = snap.offsets[r]; i < snap.offsets[r + 1]; i++) {
                const n = snap.population[i];
                if (!(n > 0))
                    continue;
                total += n;
                [snap.species[i], snap.culture[i], snap.religion[i]].forEach((id: any, k: any) => maps[k].set(id, (maps[k].get(id) || 0) + n));
                if(snap.culture[i]!==-1){
                    const key=snap.species[i]+','+snap.culture[i];
                    ethnic.set(key,(ethnic.get(key)||0)+n);
                }
            }
        const NAME = [(id: any) => H.human.species[id] ? H.human.species[id].label : '未知种族', cultureName, (id: any) => id >= 0 ? (H.religions[id] ? H.religions[id].name : '未知信仰') : '原始宗教'];
        const COLOR = [(id: any) => { const c = H.human.species[id] && H.human.species[id].color; return Array.isArray(c) ? `rgb(${c.join(',')})` : null; }, () => null, (id: any) => { const c = id >= 0 && H.religions[id] && H.religions[id].color; return Array.isArray(c) ? `rgb(${c.join(',')})` : null; }];
        const pct = (v: any) => { const x = v * 100 / Math.max(1, total); return x < 0.1 ? '<0.1' : x >= 99.95 ? '100' : x.toFixed(1); };
        const block = (k: any, label: any) => {
            const list = [...maps[k]].sort((a: any, b: any) => b[1] - a[1] || a[0] - b[0]);
            if (!list.length)
                return '';
            const top = list.slice(0, 4), rest = list.slice(4).reduce((n: any, x: any) => n + x[1], 0);
            const rows = top.map(([id, n]: any, j: any) => ({ name: NAME[k](id), n, color: (id < 0 && k > 0) ? '#cfc4b0' : COLOR[k](id) || MIX_PAL[j % MIX_PAL.length] }));
            if (rest)
                rows.push({ name: '其他', n: rest, color: '#ddd3c1' });
            const lead = rows[0], lp = pct(lead.n);
            return `<div class="tp-block tp-pie"><h5>${label}<small>${list.length > 1 ? list.length + ' 种' : '单一'}</small></h5><div class="tp-pie-row">${donut(rows, total, lp + '%', lead.name)}
        <ul class="tp-list">${rows.map((r: any) => `<li title="${escTl(r.name)} · ${big(r.n).join(' ')}"><i style="background:${r.color}"></i><span>${escTl(r.name)}</span><b>${pct(r.n)}%</b></li>`).join('')}</ul></div></div>`;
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
        const state=H.polities[focusP].community?.findLast((a: any)=>a.year<=year);
        const count=(n: any)=>n.toLocaleString('zh-CN'), tally=(title: any,body: any)=>'<div><dt>'+title+'</dt><dd>'+body+'</dd></div>';
        let community='';
        if(state && (tlApp.data.magic || H.human.species.length>1)) {
            community='<div class="tp-block"><h5>族群与施政<small>第 '+state.year+' 年</small></h5><dl class="tp-kv">'+
                tally('族群政策',escTl(state.policy))+(state.policyReason?tally('施政缘由',escTl(state.policyReason)):'')+
                (Number.isFinite(state.pressure)?tally('社会压力',state.pressure+' / 100'):'')+tally('境内居民',state.speciesCount+' 个种族 · '+state.ethnicCount+' 个民族')+
                (tlApp.data.magic && state.mages?tally('境内法师',tlApp.mageCount(state)):'')+
                (state.immigrantMages?tally('跨境迁入法师',count(state.immigrantMages)+' 人次'):'')+
                tally('迫害遇害',count(state.victims)+' 人')+tally('外逃难民',count(state.refugees)+' 人次')+
                tally('接纳难民',count(state.asylum)+' 人次')+'</dl>'+
                '<p class="tp-note">遇害、外逃及接纳数自本国建立起累计。'+(state.mageState?'法师参与施政，人口承载力和国力各提高 8%。':'')+'</p></div>';
        }
        if(ethnic.size){
            const heads=[...ethnic].sort((a: [string, number], b: [string, number]) => b[1] - a[1]).map(([key, n]: [string, number]) => {
                const [s, c] = key.split(',').map(Number);
                const cObj = cultureDef(c);
                const cLabel = cObj ? cObj.name : '尚未形成文化';
                return '<li><i style="background:' + (COLOR[0](s) || MIX_PAL[0]) + '"></i><span>' + escTl(NAME[0](s) + ' · ' + cLabel) + '</span><b>' + count(n) + ' 人</b></li>';
            });
            community+='<details class="tp-block"><summary style="cursor:pointer">民族构成 · '+heads.length+' 支</summary>'+
                '<p class="tp-note">第 '+snap.year+' 年采样，按种族和文化认同合计，未形成文化的居民另计。</p><ul class="tp-list">'+heads.join('')+'</ul></details>';
        }
        const [num, unit] = big(total);
        if (hint)
            hint.textContent = num + ' ' + unit;
        el.innerHTML = `<div class="tp-head"><div class="tp-big"><small>${Math.floor(year)} 年户口</small><b>${num}<em>${unit}</em></b></div><dl class="tp-kv"><div><dt>统治文化</dt><dd>${escTl(rulingCultureText(focusP, year))}</dd></div><div><dt>辖区</dt><dd>${regions.length}<small> 区</small></dd></div></dl></div>
      ${community}${block(0, '种族')}${block(1, '文化')}${block(2, '信仰')}
      <p class="tp-note">${lossTxt}以${dateLabel(year)}的疆域合计户口（与人口地图同一本账，逐十年记）；种族、文化、信仰的比例取第 ${snap.year} 年采样；统治文化取当年。</p>`;
    }
    // 悬浮信息：该处在当年的情况，按条目分组（国家与宗藩、省份、法理、人口构成……）；
    // 显示哪几组由「悬浮信息」面板按历史图层决定，默认只显示与当前图层相关的几项
    const HUMAN_KEY: any = { 最早居民:'speciesMix', 族群政策:'speciesMix', 灾变记录:'pop', 人口记录: 'pop', 人口步进: 'pop', 种族: 'speciesMix', 文化构成: 'cultureMix', 信仰构成: 'religionMix', 词条日期: 'traits', 种族天赋: 'traits', 文化理念: 'traits', 宗教信条: 'traits', 文化交流: 'exchange', 迁徙记录: 'exchange', 迁徙条件: 'exchange', 终局粮食估计: 'food', 粮食来源: 'food', 供粮成本估计: 'food', 要塞供养: 'food', 推演条件: 'food' };
    function tip(g: ArrayLike<number>) {
        if (!H)
            return null;
        const r = regionAtPoint(g[0], g[1]);
        if (!r)
            return null;
        const y = year, s = stageAt(r, y), cu = cultureAt(r, y, s), f = religionAt(r, y, cu);
        const civ = cu !== null && cu >= 0 ? H.civs[cu] : cu !== null && cu <= -2 ? H.ancient[-2 - cu] : null;
        const names = civ ? civ.stageNames : STAGE_GENERIC;
        const civTitle = civ ? civ.name : s >= 1 ? '早期农人' : (H.weight[r] > 0 ? '采集游群' : '无人荒野');
        const F: any = {}, put = (k: string, a: string, b: unknown) => { (F[k] || (F[k] = [])).push([a, b]); };
        const p = ownerAt(r, y);
        if (layer === 'disaster') {
            const hit = impacts.get(r);
            put('disaster', disasterSpan ? '近 ' + disasterSpan + ' 年' : '历年至今', hit ? '受灾 ' + hit.count + ' 次' : '未见灾情记录');
            if (hit) {
                put('disaster', '最近灾害', dateLabel(hit.event.time) + ' · ' + disasterName(hit.event));
                if (hit.peak) put('disaster', '当地峰值', Math.round(hit.peak * 100) + '%');
                const shield = hit.event.protection?.find(a => a.r === r);
                if (shield) {
                    const names = shield.protos.map(id => G.DataWorks.BY_ID[id].name).join('、');
                    put('disaster', '最近一次工程防护', names + ' · 直接灾损减轻 ' + Math.round(shield.reduction * 100) + '%');
                }
            }
            if (tlApp.data.geo?.geoV >= 2) put('disaster', '天时', weatherTextTl(y));
        }
        let stateName = '';
        let tradeTitle = '';
        if (layer === 'trade') {
            tradeTitle = '跨国贸易';
            if (tradeFrameTl && tradePanelTl) {
                const id = tradeFrameTl.owners[r];
                const country = tradeCountriesTl.get(id);
                const details = TradeView.tip(tradePanelTl, country);
                put('trade', '贸易记录', '第 ' + tradeFrameTl.year + ' 年');
                if (country) {
                    tradeTitle = unpre(details.title);
                    for (const [label, value] of details.rows) put('trade', unpre(label), unpre(value));
                } else {
                    tradeTitle = id >= 0 ? unpre(polNameEntry(id, tradeFrameTl.year)[1]) : '无主地';
                    put('trade', '跨国贸易', '本期无符合筛选的成交');
                }
            } else put('trade', '贸易记录', tradePanelTl ? '尚未到首期' : '暂无记录');
        }
        if (p >= 0) {
            const c = capAt(p, y);
            if (isRebel(p, y)) {
                const target = countryOf(p, y);
                stateName = polName(target, y, Math.max(1, countAt(target, y)));
                put('polity', '国家', stateName);
                let n: any = 0;
                for (let k: any = 1; k <= H.nR; k++)
                    if (ownerAt(k, y) === p)
                        n++;
                put('polity', '控制', polName(p, y, n));
            }
            else {
                stateName = polName(p, y, countAt(p, y));
                put('polity', '国家', stateName);
            }
            const stateId = isRebel(p, y) ? countryOf(p, y) : p;
            const ore = H.polities[p].minerals?.findLast((a: MineralRecord) => a[0] <= y);
            if (ore) for (const [label,value] of G.GeoAtlas.mineralRows(ore)) put('mineralTrade', label, value);
            const membership = diplomacy.at(y).byCountry.get(stateId);
            if (membership) {
                const { group, joined } = membership;
                put('polity', '盟国', group.members.filter((i: number) => i !== stateId).map(countryName).join('、'));
                if (layer === 'alliance') {
                    put('polity', '入盟', dateLabel(joined));
                    put('polity', '盟约', group.against >= 0 ? '共抗' + countryName(group.against) : '相互驰援');
                }
            } else if (layer === 'alliance') put('polity', '盟约', '本月未结盟');
            {
                const L = liegeAt(stateId, y);
                if (L >= 0)
                    put('polity', '宗主', polName(L, y, Math.max(1, countAt(L, y))) + ' · 附庸');
                else {
                    let nv = 0;
                    for (let q = 0; q < H.polities.length; q++)
                        if (q !== stateId && liegeAt(q, y) === stateId && countAt(q, y) > 0)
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
                    let sr: any = X.seats[0][1];
                    for (const t of X.seats)
                        if (t[0] <= y)
                            sr = t[1];
                    const sc = (() => { if (X.creationSeat && y >= X.creationSeat[0])
                        return X.creationSeat[1]; let b: any = -1, bp: any = 0; for (const i of (cityByRegion.get(sr) || [])) {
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
            const got = ideasOf(r, y), nb = H.ideas.filter((I: any) => I.born !== null && I.born <= y).length;
            if (got.length)
                put('ideas', '思潮', `已接纳 ${got.length} / ${nb}：${got.slice(-3).map((k: any) => H.ideas[k].name).reverse().join('、')}${got.length > 3 ? '……' : ''}`);
            let nk: any = -1, nt: any = 1e9;
            H.ideas.forEach((I: any, k: any) => { const t = ideaAt(k, r); if (t > y && t < nt && I.born !== null) {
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
                const loss = H.human?.peoples?.disasters?.find((z: { r: number; year: number; reopened?: number; moved: number; dead: number }) => z.r === r && y >= z.year && y < (z.reopened ?? Infinity));
                put('density','人口',loss?'魔灾封闭区 · 无人居住':'无人居住');
                if(loss) put('density','魔灾撤离',dateLabel(loss.year)+' · 撤离 '+loss.moved.toLocaleString('zh-CN')+' 人，遇难 '+loss.dead.toLocaleString('zh-CN')+' 人');
            }
        }
        if (cityByRegion && cityByRegion.has(r)) {
            let b: any = -1, bp: any = 0;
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
        let djTitle: any = '';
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
                        put('dejure', '法统', '法理上仍属' + ch.map((e: any) => djNameAt(DJ.titles[e], y)).join(' · '));
                }
                if (hd >= 0 && p >= 0 && realmAt(countryOf(p, y), y) !== realmAt(hd, y))
                    put('dejure', '实控', stateName + '（法理不属其国）');
            }
            else if (p >= 0)
                put('dejure', '法理', '尚无法理归属');
        }
        {
            const k = H.country[r];
            put('today', '如今', k >= 0 && tlApp.data.countries[k] ? tlApp.data.countries[k].name + (H.prov[r] >= 0 && tlApp.data.provinces[H.prov[r]] ? ' · ' + tlApp.data.provinces[H.prov[r]].name : '') : '边疆部族地带');
        }
        // 标题随图层：国家类图层先说是哪国，法理图说是哪个头衔，其余说是哪个文明
        const title = tradeTitle || (layer === 'dejure' && djTitle ? djTitle : FOCUS_LAYERS.has(layer) && stateName ? stateName : civTitle);
        return { title, sub: `${dateLabel(y)} · ${eraName(y)}`, F, layer };
    }
    // 前缀开关改变后：重画国名、图例、单国卡片、近事
    function prefixChanged() {
        const b = tlDollar('tlPrefix');
        if (b) {
            b.classList.toggle('on', !!tlApp.noPrefix);
            b.textContent = tlApp.noPrefix ? '前缀已关' : '去前缀';
        }
        if (!H || !tlOn)
            return;
        preFor = null;
        dirty = true;
        feedSig = '';
        feedAllSig = '';
        RIV.cache = null;
        renderLegendTl();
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
        if (!tlDollar('tlRiver').hidden)
            drawRiver();
        tlApp.map.draw();
    }
    // 人物一生在时间轴上的一段（出生 → 去世 / 推演终点），圆点为人生事件
    function personBand(span: any) {
        const el = tlDollar('tlPLife');
        if (!el)
            return;
        if (!span || (!H)) {
            el.hidden = true;
            el.innerHTML = '';
            return;
        }
        const scale=tOf;
        const a = scale(span.from), b = scale(Math.max(span.from, span.to)), w = Math.max(0.004, b - a);
        el.style.left = (a * 100) + '%';
        el.style.width = (w * 100) + '%';
        el.hidden = false;
        el.innerHTML = `<b>${escTl(span.name)}</b>` + (span.marks || []).map((t: number) => `<i style="left:${Math.max(0, Math.min(100, (scale(t) - a) / w * 100))}%"></i>`).join('');
    }
    G.Timeline = { drawAllianceLinks,openProv,get selectedCity(){return cardCity},inspectCity,inspectRegion,get showCities(){return showCities},get alliances(){return diplomacy.at(year).byCountry},get focus(){return focusP},bindGradient, bindGradientFallback, syncAtlas, redraw: () => { if (tlOn && H) {
            drawBand();
            drawRows();
        } }, openReligion: (f: any) => openRel(f), closeReligion: () => { closeRel(); renderLegendTl(); tlApp.map.draw(); }, get playing() { return playing; }, cancelLoading, personBand, prefixChanged, fortAt, clearDetails, pause: () => setPlaying(false), setFocus: (p: any) => setFocus(p), clearFocus: () => clearFocus(), flyTo: (r: any) => tlApp.map.flyTo(H.cx[r], H.cy[r], 3), dots: () => dots, click, tip, init, open: openTl, close: closeTl, toggle, reset, progress: progressTl, get on() { return tlOn; }, get layer() { return layer; }, get data() { return H; }, get pulses() { return pulses.length; }, setYear: (y: number) => setYear(y), get year() { return year; }, get month() { return monthIndex(year) % 12 + 1; }, setLayer: (l: any) => { const b: any = document.querySelector(`#tlLayer [data-l=${l}]`); if (b)
            b.click(); }, toggleDrawer };
