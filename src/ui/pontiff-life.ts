/* 宗座的一生：由历史推演里已有的历代宗座、宗座驻地与迁徙、宗教编年，写出一位属灵领袖从出生、修道、晋升、当选、在位到身后的生平。
 * 只读历史，不改写任何事件；同一位宗座每次生成的生平都相同（以宗教与任次为种子）。
 * 世俗领袖（由君主兼任）没有单独的宗座生平，看那位君主的一生即可。 */
(function (G: any) {
    'use strict';
    const HD = G.HistoryDate, mon = (y: any) => HD.time(y), D = (y: any) => HD.label(y);
    const CN = '〇一二三四五六七八九';
    const cnNum = (n: any) => { n = Math.round(n); if (n < 10)
        return CN[n]; if (n < 20)
        return '十' + (n % 10 ? CN[n % 10] : ''); if (n < 100)
        return CN[Math.floor(n / 10)] + '十' + (n % 10 ? CN[n % 10] : ''); return String(n); };
    function rng(seed: any) { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    const pick = (r: any, a: any) => a[Math.floor(r() * a.length) % a.length];
    const same = (a: any, b: any) => Math.abs(a - b) < 1e-6;
    const FATE: any = { died: '逝世', resign: '辞位', removed: '被罢免', exiled: '流亡中逝世', last: '末代', reigning: '在位' };
    // 一任宗座怎样离任：单独的随机流，前任与后任读到的是同一个结局
    function fateOf(H: any, f: any, F: any, CH: any, k: any) {
        const h = CH.heads[k], d = F.doctrines || {}, E = H.E + 11 / 12;
        if (!h)
            return null;
        if (h.to === null)
            return { fate: 'reigning', death: null };
        const r = rng((f + 1) * 2654435761 + k * 40503 + (H.W || 0) + 7), x = r(), later = (y: any) => { const t = mon(y); return t <= E ? t : null; };
        if (F.extinct != null && same(F.extinct, h.to))
            return { fate: 'last', death: later(h.to + r() * 2) };
        if (CH.see.some((s: any) => same(s[0], h.to) && s[1] < 0))
            return { fate: 'exiled', death: mon(h.to) };
        if (d.tenure === 'revocable' && x < 0.12)
            return { fate: 'removed', death: later(h.to + 1 + Math.floor(r() * 6) + r()) };
        if (x > 0.94)
            return { fate: 'resign', death: later(h.to + 1 + Math.floor(r() * 6) + r()) };
        return { fate: 'died', death: mon(h.to) };
    }
    // X：宗教卡的上下文（国名、城名、归属、信仰、人口），k：在历代宗座中的序号
    function build(X: any, f: any, k: any) {
        const H = X.H, F = H.religions[f], CH = H.church && H.church[f];
        if (!F || !CH)
            return null;
        const L = CH.heads, h = L[k];
        if (!h || h.polity !== undefined)
            return null;
        const RC = G.ReligionCard, d = F.doctrines || {}, cl = F.clergy || {}, title = CH.headTitle || cl.head || '宗座';
        const priest = cl.priest || '司铎', bish = cl.bishop || '主教', arch = cl.archbishop || (d.structure === 'patriarchal' ? '都主教' : '总主教');
        const rand = rng((f + 1) * 7919 + k * 104729 + (H.W || 0) * 31 + 17);
        const E = H.E + 11 / 12, from = h.from, to = h.to, stop = to === null ? E : to, len = Math.max(0, stop - from);
        const prev = k ? L[k - 1] : null, next = L[k + 1] || null, FT: any = fateOf(H, f, F, CH, k), fate = FT.fate, death = FT.death;
        const cityAt = (r: any, y: any) => { const c = r > 0 ? RC.bigCity(X, [r], y) : -1; return c >= 0 ? X.cityName(c, y) : ''; };
        const seatAt = (y: number) => {
            if (!CH.see?.length) return null;
            let s = CH.see[0];
            for (const x of CH.see) {
                if (x[0] > y + 1e-6) break;
                s = x;
            }
            return s;
        };
        const sr = (p: any, y: any) => RC.stateRel(X, p, y), live = (q: any, y: any) => y >= q.born && (q.died === null || q.died === undefined || y < q.died);
        // 年龄：当选时多在四五十岁以上；在位长的当选得早些，免得活过百岁
        const calRate = H.calendar ? ((H.calendar.yearDays ?? 365.25) * (H.calendar.dayHours ?? 24)) / (365.25 * 24) : 1;
        const safeRate = Number.isFinite(calRate) && calRate > 0 ? calRate : 1;
        const after = death === null ? (to === null ? 0 : E - to) : Math.max(0, death - stop);
        const rawAccAge = Math.max(30, Math.min(Math.round(44 + rand() * 26), Math.floor(88 - (len + after) * safeRate - rand() * 6)));
        const accAge = Math.min(rawAccAge, Math.floor(Math.max(0, from) * safeRate));
        const birth = mon(Math.max(0, from - (accAge + rand() * 0.9) / safeRate));
        const ageAt = (y: number) => Math.max(0, Math.floor((y - birth) * safeRate));
        const out: any = [], ev = (year: any, kind: any, text: any) => out.push({ year, kind, text });
        // 一、出身：宗座驻地之主，或当年奉本教为国教的某一国
        const y20 = Math.min(from, birth + 20 / safeRate), so = h.seat > 0 ? X.ownerAt(h.seat, from) : -1, c0 = so >= 0 ? X.countryOf(so, from) : -1;
        const cands: any = [];
        H.polities.forEach((q: any, p: any) => { if (live(q, y20) && sr(p, y20) === f)
            cands.push(p); });
        const home = c0 >= 0 && live(H.polities[c0], y20) && sr(c0, y20) === f && rand() < 0.45 ? c0 : cands.length ? pick(rand, cands) : -1;
        const yb = home >= 0 ? Math.max(birth, H.polities[home].born) : birth, homeName = home >= 0 ? X.polName(home, yb) : '';
        const towns: any = [];
        if (home >= 0)
            H.cities.forEach((c: any, i: any) => { if (!(c.r > 0) || !X.alive(c, yb))
                return; const o = X.ownerAt(c.r, yb); if (o >= 0 && X.countryOf(o, yb) === home)
                towns.push([X.popAt(i, yb), i]); });
        towns.sort((a: any, b: any) => b[0] - a[0]);
        const big = towns.slice(0, 12);
        const town = big.length ? X.cityName(pick(rand, big)[1], yb) : cityAt(F.origin, Math.max(birth, F.founded));
        const fam = pick(rand, d.celibacy === 'married' ? ['祭司世家', '乡绅', '农夫', '商贾', '工匠', '没落贵族'] : ['乡绅', '农夫', '商贾', '工匠', '没落贵族', '渔夫', '小吏', '牧人']);
        ev(birth, 'birth', `${D(birth)}生于${homeName ? homeName + '的' : ''}${town || (home < 0 ? '圣地附近的乡间' : '乡间')}，出身${fam}之家。`);
        // 二、修道与晋升
        const school = d.structure === 'monastic' ? '寺院' : d.structure === 'folk' ? '祠庙' : '修院';
        const mo = () => rand() * 0.9; // 各事落在年内不同的月份，岁数不变
        const yY = birth + (14 + Math.floor(rand() * 4) + mo()) / safeRate;
        if (yY < from)
            ev(yY, 'youth', `${ageAt(yY)} 岁入${town ? town + '的' : ''}${school}，研习经卷与教规。`);
        const yV = birth + (19 + Math.floor(rand() * 5) + mo()) / safeRate;
        if (yV < from) {
            if (d.celibacy === 'married')
                ev(yV, 'vow', `${ageAt(yV)} 岁成婚；本教神职者可以成家。`);
            else
                ev(yV, 'vow', `${ageAt(yV)} 岁立誓守贞，终身不娶。`);
        }
        const yO = birth + (Math.max(Math.floor((yV - birth) * safeRate) + 1, 22 + Math.floor(rand() * 4)) + mo()) / safeRate;
        if (yO < from)
            ev(yO, 'ordain', `${ageAt(yO)} 岁受祝圣为${priest}，在${town || '家乡'}一带牧养信众。`);
        const other = () => big.length > 1 ? X.cityName(pick(rand, big)[1], yb) : town;
        const yB = birth + (33 + Math.floor(rand() * 10) + mo()) / safeRate;
        if (yB < from - 4 / safeRate && d.structure !== 'folk') {
            const c = other();
            ev(yB, 'bishop', `${ageAt(yB)} 岁升任${c ? c : ''}${bish}。`);
            const yA = birth + (Math.floor((yB - birth) * safeRate) + 4 + Math.floor(rand() * 7) + mo()) / safeRate;
            if (yA < from - 1 / safeRate)
                ev(yA, 'arch', `${ageAt(yA)} 岁晋为${other() || c}${arch}，跻身教会高层。`);
        }
        // 三、当选
        const wasVacant = prev && prev.to !== null && CH.see.some((x: any) => x[1] < 0 && x[0] >= prev.to - 1e-6 && x[0] < from);
        const gapM = prev && prev.to !== null ? Math.round((from - prev.to) * 12) : 0, pf = prev ? fateOf(H, f, F, CH, k - 1) : null;
        const prevPart = !prev ? `${F.name}初创` : wasVacant ? `${title}之位虚悬之后，${F.name}重得信众国家庇护` : `前任${prev.name}${pf ? FATE[pf.fate] || '离任' : '离任'}${gapM > 0 ? `，${title}空位 ${gapM} 个月` : ''}`;
        const chooser = d.appointment === 'temporal' && c0 >= 0 ? `由${X.polName(c0, from)}君主提名` : `经诸${arch}集会选举`;
        const seatC = cityAt(h.seat, from), exileAtStart = h.seat > 0 && h.seat !== F.origin;
        ev(from, 'elect', `${prevPart}；${D(from)}${chooser}，当选为第 ${k + 1} 任${title}，取尊号${h.name}，时年 ${accAge} 岁${seatC ? `，${exileAtStart ? '流亡驻跸' : '驻跸'}${seatC}` : ''}。`);
        // 四、在位大事：本教编年里任内的事
        const endT = to === null ? E + 1 : to;
        const evs = H.events.filter((e: any) => e.text && e.time >= from && e.time < endT && (e.religion === f || e.religion2 === f));
        const CHURCH = new Set(['seeMove', 'seeReturn', 'seeVacant', 'investiture']);
        const react = (e: any) => {
            if (e.kind === 'heresy' && e.religion2 === f)
                return `；${h.name}${pick(rand, ['斥其为异端，绝罚其首领', '召开公会议驳斥其说', '遣使劝谕，未能弥合', '下诏各地严查其信徒'])}`;
            if (e.kind === 'schism')
                return `；${h.name}${pick(rand, ['与对方互相绝罚', '力图弥合，终未成功'])}`;
            if (e.kind === 'holyWarStart' && e.religion === f)
                return `；${h.name}为出征的军队祝圣`;
            if (e.kind === 'convert' && e.religion === f)
                return `；${h.name}遣使致贺，${pick(rand, ['赐以圣物', '为其君主行加冕礼', `在其都城设立新的${bish}区`])}`;
            if (e.kind === 'heresyEnd' && e.religion2 === f)
                return `；${title}宣告正信得胜`;
            return '';
        };
        const church = evs.filter((e: any) => CHURCH.has(e.kind) && e.religion === f);
        const heres = evs.filter((e: any) => (e.kind === 'heresy' || e.kind === 'heresyMajor' || e.kind === 'heresyEnd') && e.religion2 === f);
        const schisms = evs.filter((e: any) => e.kind === 'schism');
        const converts = evs.filter((e: any) => e.kind === 'convert' && e.religion === f);
        const wars = evs.filter((e: any) => /^holyWar/.test(e.kind) && e.religion === f);
        const theo = evs.filter((e: any) => e.kind === 'theocracy' && e.religion === f);
        const rest = [...heres, ...schisms, ...theo, ...converts.slice(0, 3), ...wars.filter((e: any) => e.kind !== 'holyWarConquest')]
            .sort((a, b) => (b.major ? 1 : 0) - (a.major ? 1 : 0) || a.time - b.time).slice(0, Math.max(3, 9 - church.length));
        const KIND = (e: any) => CHURCH.has(e.kind) ? 'see' : /^heresy|schism/.test(e.kind) ? 'heresy' : /^holyWar/.test(e.kind) ? 'war' : e.kind === 'convert' || e.kind === 'theocracy' ? 'convert' : 'reign';
        for (const e of [...church, ...rest])
            ev(e.time, KIND(e), `${ageAt(e.time)} 岁，${X.unpre(e.text)}${react(e)}。`);
        // 任内落成的本教圣所类奇观（1.6.6）
        const isSurface = H === G.app?.history;
        const allWonders = H.wonders || (isSurface ? G.app?.data?.wonders : null) || [];
        const holyWonders = allWonders.filter((w: { base?: string; proto?: string; done?: number | null; now?: string; builder?: { p?: number }; id?: string; name?: string }) =>
            (w.base === 'sanctuary' || w.proto === 'city-temples') &&
            typeof w.done === 'number' && Number.isFinite(w.done) &&
            w.now !== 'build' && w.now !== 'unfinished' &&
            w.done >= from && w.done < endT &&
            w.builder && (w.builder.p ?? -1) >= 0 && sr(w.builder.p, w.done) === f);
        const nameOf = (k: string, fb: string) => G.app && typeof G.app.nameOf === 'function' ? G.app.nameOf(k, fb) : fb;
        for (const w of holyWonders.slice(0, 2)) {
            ev(w.done, 'reign', `${ageAt(w.done)} 岁，圣所奇观「${nameOf('wonder:' + w.id, w.name)}」落成，${h.name}遣使祝圣，教声大振。`);
        }
        // 五、身后
        const lastSee = seatAt(Math.max(from, stop - 1 / 12));
        const lastSeat = lastSee ? cityAt(lastSee[1], stop) : '', age = (y: number) => `享年 ${ageAt(y)} 岁`;
        const succ = next ? `；${next.name}继任` : '';
        const tail = death === null ? '，至今仍在世' : `，${D(death)}去世，${age(death)}`;
        const deathText: any = ({
            reigning: `至${D(E)}仍在位，已 ${Math.floor(E - from)} 年，时年 ${ageAt(E)} 岁。`,
            died: `${D(stop)}于${lastSeat || '驻地'}逝世，${age(stop)}${succ}。`,
            resign: `${D(stop)}以年迈辞位，退隐${school}${tail}${succ}。`,
            removed: `${D(stop)}遭诸${arch}联名罢免，幽居${school}${tail}${succ}。`,
            exiled: `${D(stop)}${F.name}失去一切信众国家的庇护，${h.name}在流亡中逝世，${age(stop)}；${title}之位自此虚悬。`,
            last: `${D(stop)}${F.name}信众散尽，${h.name}成为末代${title}${tail}。`
        } as any)[fate];
        ev(fate === 'reigning' ? E : stop, 'death', deathText); // 辞位、罢免记在离任那个月，去世的年月写在文中
        for (const e of out) {
            e.year = mon(e.year);
            e.month = HD.month(e.year);
        }
        const rank = (e: any) => e.kind === 'birth' ? -1 : e.kind === 'death' ? 1 : 0;
        out.sort((a: any, b: any) => HD.index(a.year) - HD.index(b.year) || rank(a) - rank(b));
        // 六、史评
        const inv = church.filter((e: any) => e.kind === 'investiture'), invWin = inv.some((e: any) => /君主屈服/.test(e.text)), invLose = inv.some((e: any) => /被迫让步/.test(e.text));
        const exiled = fate === 'exiled' || church.some((e: any) => e.kind === 'seeMove' && e.major), returned = church.some((e: any) => e.kind === 'seeReturn');
        const nSplit = heres.filter((e: any) => e.kind === 'heresy').length + schisms.length;
        let mark;
        if (fate === 'last')
            mark = ['末代' + title, `${F.name}断绝于其任上`];
        else if (exiled)
            mark = ['流亡' + title, '任内宗座流离，寄居他国'];
        else if (returned)
            mark = ['还驾圣城', '任内宗座重归圣地'];
        else if (invWin)
            mark = ['教权鼎盛', '叙任权之争中迫使君主屈服'];
        else if (invLose)
            mark = ['屈从王权', '叙任权之争中被迫让步'];
        else if (nSplit >= 2)
            mark = ['分裂之世', `任内出现${cnNum(nSplit)}起异端与分裂`];
        else if (converts.length >= 2)
            mark = ['广传圣教', `任内${cnNum(converts.length)}国奉本教为国教`];
        else if (len >= 25)
            mark = ['享位长久', `在位 ${Math.round(len)} 年，教会平稳`];
        else if (len < 2)
            mark = ['在位短暂', '未及有所作为'];
        else
            mark = ['守成', '谨守教规，教会大体如旧'];
        const electLabel = d.appointment === 'temporal' ? '君主提名' : '教会选立';
        const summary = `${h.name}，${homeName ? homeName + '人，' : ''}${F.name}第 ${k + 1} 任${title}。${electLabel}，在位 ${to === null ? Math.floor(len) : Math.max(0, Math.round(len))} 年${to === null ? '（至今）' : ''}；${mark[1]}。`;
        return { who: h.name, title, faith: F.name, birth: HD.year(birth), death: fate === 'reigning' ? null : death === null ? null : HD.year(death), alive: fate !== 'reigning' && death === null, fate, fateLabel: FATE[fate], mark: mark[0], electLabel, summary, events: out, from, to };
    }
    G.PontiffLife = { build, FATE };
})(window);
