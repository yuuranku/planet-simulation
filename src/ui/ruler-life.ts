/* 君主的一生：由历史推演里已有的世系、上位方式、结局与编年史，写出一位君主从出生、即位、在位到身后的生平。
 * 只读历史，不改写任何事件；同一位君主每次生成的生平都相同（以国与序号为种子）。 */
(function (G: any) {
    'use strict';
    const ACC: Record<string, string> = {
        found: '开国称尊', unite: '统一诸部', secede: '割据自立', usurp: '代前朝而立', coup: '政变夺位', revolution: '革命建政', rebel: '起义称王', rebel2: '众推为首领',
        restore: '复国即位', independence: '领导独立', holy: '教团推举', elect: '当选执政', theo: '教团选立', kurultai: '诸部大会推举', inherit: '旁支入继', adopt: '外戚入继',
        succession: '继位', transfer: '受禅继位', son: '子承父位', son2: '庶子继位', brother: '兄终弟及', nephew: '侄承叔位', grandson: '孙承祖位', cousin: '宗亲入继', regency: '幼主即位', abdicated: '受禅继位'
    };
    const FATE: Record<string, string> = { ill: '病逝', old: '寿终', young: '早夭', battle: '战殁', murdered: '遇弑', accident: '意外身亡', abdicate: '退位', deposed: '被废', captive: '国破被俘', suicide: '殉国', killed: '为乱军所杀', term: '任满卸任', reigning: '在位' };
    const CN = '〇一二三四五六七八九';
    const cnNum = (n: number): string => { n = Math.round(n); if (n < 10)
        return CN[n]; if (n < 20)
        return '十' + (n % 10 ? CN[n % 10] : ''); if (n < 100)
        return CN[Math.floor(n / 10)] + '十' + (n % 10 ? CN[n % 10] : ''); return String(n); };
    function rng(seed: number): () => number { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    const pick = <T,>(r: () => number, a: readonly T[]): T => a[Math.floor(r() * a.length) % a.length];
    const HD = G.HistoryDate, mon = (y: number) => HD.time(y), D = (y: number) => HD.label(y); // 生平按月记，同一年里的先后一目了然
    // 生月：独立的随机流，不扰动原有的文字抽签；保证即位时的岁数正好是记载的即位年龄
    const calendarRate=(H: any,r: any)=>r[11]===undefined ? 1 : (H.calendar?.yearDays ?? 365.25)*(H.calendar?.dayHours ?? 24)/(365.25*24);
    const bornOf = (p: any, k: any, r: any, H: any) => mon(r[0] - ((r[7] ?? 30) + rng((p + 1) * 15485863 + k * 32452843 + (H.W || 0) + 1)() * .9)/calendarRate(H,r));
    // 世系先抽取上位方式，实际年龄可能来自另一份任期表。新旧存档共用校验，不改写历史。
    function accession(H: any,p: any,i: any) {
        const R=H.polities[p].rulers, r=R[i], prev=R[i-1];
        const kind=r[6] || (i ? 'succession' : 'found');
        if (!prev || !['brother','son','son2','grandson','regency','abdicated'].includes(kind)) return kind;
        const maturity=H.human?.species?.[r[10]]?.life?.maturity || 16;
        const born=bornOf(p,i,r,H), prior=bornOf(p,i-1,prev,H);
        if (kind==='brother') return born>prior ? kind : 'succession';
        const adult=H.human?.species?.[prev[10]]?.life?.maturity || 16;
        const gap=(born-prior)*calendarRate(H,prev);
        const compatible=gap>=adult*(kind==='grandson'?2:1) && (prev[10]==null || r[10]==null || prev[10]===r[10]);
        if (kind==='regency') return r[7]<maturity ? kind : 'succession';
        if (!compatible) return kind==='abdicated' ? 'transfer' : 'succession';
        return kind;
    }
    // 一位君主的生平。T：时间线提供的查询（国名、城名、都城、疆土、日期格式）
    function build(H: any, p: any, i: any, T: any) {
        const q = H.polities[p], R = q.rulers || [], r = R[i];
        if (!r)
            return null;
        const rand = rng((p + 1) * 7919 + i * 104729 + (H.W || 0));
        const nx = R[i + 1] || null, pv = i ? R[i - 1] : null, end = q.died === null || q.died === undefined ? H.E : q.died;
        const acc = accession(H,p,i), nextAcc = nx && accession(H,p,i+1), accAge = r[7] ?? 30, fate = r[8] || (nx ? 'ill' : q.died === null || q.died === undefined ? 'reigning' : 'ill'), after = r[9] || 0;
        const start = r[0], stop = nx ? nx[0] : end, reign = Math.max(0, stop - start);
        const currentUnknown = !!q.creationCurrent?.rulerUnresolved && i === R.length - 1 && fate === 'reigning';
        const tenure = HD.duration(start, fate === 'reigning' && !currentUnknown ? H.E + 11 / 12 : stop);
        const before=calendarRate(H,r), maturity=H.human?.species?.[r[10]]?.life?.maturity || 16;
        const birth = bornOf(p, i, r, H), death = fate === 'reigning' ? null : mon(Math.min(H.E + 11 / 12, stop + after));
        const mage=q.mageReigns?.find((m: any)=>m.i===i), rate=r[11]??1;
        const ageAt = (y: any) => Math.max(0, Math.floor(y<start ? (y-birth)*before : accAge+(y-start)*rate)), house = q.houses && q.houses[r[3]] ? q.houses[r[3]][1] : '', houseName = house;
        const state = (y: any) => T.nameWhen(p, Math.max(q.born, Math.min(end, y)));
        const capCity = (y: any) => { const c = T.capAt(p, Math.max(q.born, Math.min(end, y))); return c && c[1] >= 0 ? T.cityName(c[1], y) : ''; };
        const nomad = q.nomad && !(q.settled != null && start >= q.settled), style = (() => { let g = null; for (const x of q.gov || []) {
            if (x[0] > start)
                break;
            g = x;
        } return g ? g[3] : q.govStyle; })();
        const who = r[1], title = r[2], pName = pv ? pv[1] : '';
        const out: any = [], ev = (year: any, kind: any, text: any) => out.push({ year, kind, text });
        // 一、出身
        const bornAt = capCity(birth) || (nomad ? '草原上的王帐' : '');
        const parent: any = ({ son: `${pName}的长子`, son2: `${pName}的庶子`, regency: `${houseName || '王室'}的幼年宗亲`, succession: `${pName}的继任者`, transfer: `受${pName}禅让的继任者`, abdicated: `${pName}的儿子`, brother: `${pName}的弟弟`, nephew: `${pName}的侄子`, grandson: `${pName}的孙子`,
            cousin: `${houseName || '王室'}的远支宗亲`, inherit: `${houseName}的族人，与前朝王室有姻亲之谊`, adopt: `前任君主${pName}的${rand() < 0.5 ? '养子' : '外孙'}`,
            coup: `${state(start - 1)}的${pick(rand, ['禁军统帅', '权臣', '宗室亲王', '边镇大将'])}`, usurp: `前朝的${pick(rand, ['大司马', '辅政大臣', '外戚首领', '禁军统帅'])}`,
            found: nomad ? '一位部族首领的儿子' : '当地' + pick(rand, ['豪族', '贵族', '城主', '军事首领']) + '的子弟', unite: '一位小部落首领的儿子', secede: pick(rand, ['镇守一方的大将', '地方望族的家主', '宗室旁支', '一州的长官']),
            rebel: pick(rand, ['佃农', '小吏', '戍卒', '盐贩', '游侠', '破产的工匠']) + '出身', rebel2: '起义军中的头目', restore: '故国王室的后裔', independence: '殖民地出生的望族子弟', holy: '一位虔诚的神职人员',
            elect: pick(rand, ['商贾世家', '名门望族', '律师家庭', '军人家庭']) + '的子弟', theo: '教团中德高望重的神职人员', kurultai: `${houseName || '汗族'}的一位王子`, revolution: pick(rand, ['律师', '军官', '学者', '报人']) + '出身' } as any)[acc] || '贵族子弟';
        const loose = !!q.loose || nomad, hall = loose ? '帐中' : '宫中';
        ev(birth, 'birth', `${D(birth)}生于${bornAt || (loose ? '部落的营地' : '国中')}，是${parent}。`);
        // 二、少年
        const youth = nomad ? '自幼在马背上长大，习骑射、通部族谱系' : style === 'bureaucratic' ? '少年时从名师读经史律令，熟悉朝廷典章' : style === 'temple' ? '少年时在神庙中学习祭仪与经卷' : style === 'mercantile' ? '少年时随家族商队往来各地，通晓账目与诸国言语' : style === 'tribal' ? '少年时随长辈狩猎、主持部族祭祀' : '少年时习武艺、学礼仪，随父辈出入宫廷';
        const y15 = birth + (maturity-1)/before;
        const war15 = H.events.find((e: any) => e.kind === 'campaign' && e.time >= y15 - 3 && e.time <= y15 + 5 && (e.p === p || e.q === p) && e.gain > 0);
        if (y15 <= (death ?? H.E + 11 / 12)) ev(y15, 'youth', `${youth}${['rebel', 'rebel2', 'coup', 'usurp', 'secede', 'independence', 'revolution'].includes(acc) && war15 ? `；目睹${T.unpre(war15.brief || '')}，自此留心兵事` : ''}。`);
        if (accAge >= maturity+2) {
            const y = birth + (maturity + Math.floor(rand() * 8))/before;
            if (y < start || acc === 'regency')
                ev(y, 'marry', `${ageAt(y)} 岁成婚，${pick(rand, loose ? ['娶邻近部落首领的女儿', '与盟部联姻', '迎娶同族女子'] : ['娶名门之女为妻', '与邻邦贵族联姻', '娶一位大臣的女儿', '迎娶同族贵女'])}。`);
        }
        // 三、上位
        const prevFate = pv ? FATE[pv[8]] || '去世' : '';
        const prevEnd = pv && pv[8] === 'abdicate' ? '退位' : pv && pv[8] === 'deposed' ? '被废' : pv && pv[8] === 'murdered' ? '遇弑' : prevFate;
        const accText: any = ({
            found: `${D(start)}在${capCity(start) || '故地'}建立${state(start)}，自称${title}`, unite: `${D(start)}兼并周边诸部，建立${state(start)}，被推为${title}`,
            secede: `趁${(q.parents.find((x: any) => x.kind === 'split' || x.kind === 'secede') ? T.nameWhen(q.parents.find((x: any) => x.kind === 'split' || x.kind === 'secede').id, start - 1) : '旧主')}内乱，据${capCity(start) || '一方'}自立，建立${state(start)}`,
            usurp: `前朝末年总揽朝政，${D(start)}代${q.parents.find((x: any) => x.kind === 'dynasty') ? T.nameWhen(q.parents.find((x: any) => x.kind === 'dynasty').id, start - 1) : '前朝'}而立，开创${state(start)}`,
            coup: pv ? `${D(start)}发动宫廷政变，废黜${pName}，自立为${title}` : `${D(start)}发动政变，推翻前朝，建立${state(start)}`,
            revolution: `${D(start)}都城爆发革命，被推为新政权的首脑`, rebel: `${D(start)}在${capCity(start) || '乡里'}揭竿而起，聚众数万，号令一方`, rebel2: `前任首领${pName}${prevEnd}后，被众人推为首领`,
            restore: `收复故国旧地，${D(start)}宣告复国，即${title}位`, independence: `${D(start)}领导殖民地起事，宣布独立，建立${state(start)}`, holy: `${D(start)}圣战告捷，被教团推举为新教国的${title}`,
            elect: `${D(start)}当选为${state(start)}的${title}`, theo: `前任${pName}${prevEnd}后，${D(start)}被教团选立为${title}`, kurultai: `${pName}${prevEnd}后，诸部首领召开大会，推举其为${title}`,
            inherit: `${pName}${prevEnd}而无嗣，${houseName}以宗亲入继大统`, adopt: `${pName}${prevEnd}而无子，以${parent.includes('养子') ? '养子' : '外孙'}身份入继`,
            son: `父亲${pName}${prevEnd}，以嫡长子身份即位`, son2: `父亲${pName}${prevEnd}，诸兄早逝，以庶子身份即位`, brother: `兄长${pName}${prevEnd}，兄终弟及，即${title}位`, nephew: `叔父${pName}${prevEnd}而无子，以侄子身份入继`,
            grandson: `祖父${pName}${prevEnd}，太子早逝，以长孙身份即位`, cousin: `${pName}${prevEnd}，近支无人，以宗亲身份入继`, abdicated: `父亲${pName}退位，受禅即位`,
            succession: `${pName}${prevEnd}后，继任${title}`, transfer: `${pName}退位，受禅即位`,
            regency: `${pName}${prevEnd}，年仅 ${accAge} 岁即位，由${pick(rand, ['太后', '叔父', '辅政大臣', '母后与外戚'])}摄政`
        } as any)[acc] || `${D(start)}即位`;
        ev(start, 'accession', `${accText}，时年 ${accAge} 岁。`);
        if (acc === 'regency') {
            const y = start + Math.max(1,(maturity - accAge)/rate);
            if (y < stop)
                ev(y, 'rule', `${ageAt(y)} 岁亲政，${pick(rand, ['罢黜摄政的权臣', '收回朝政', '诛除专权的外戚'])}。`);
        }
        // 四、在位大事：编年史里本国在位期间的事，战争只记有得失的几场
        const inReign = (e: any) => e.time >= start && e.time < (nx ? stop : end + 1) && (e.p === p || e.q === p || (e.kids && e.kids.includes(p)));
        const evs = H.events.filter(inReign);
        const wars = evs.filter((e: any) => e.kind === 'campaign'), won = wars.filter((e: any) => e.w === p).reduce((a: any, e: any) => a + (e.wn || 0), 0), lostW = wars.filter((e: any) => e.w >= 0 && e.w !== p && e.gain > 0).reduce((a: any, e: any) => a + (e.wn || 0), 0);
        const SKIP = new Set(['campaign', 'transfer', 'provSplit', 'provRedraw', 'fortStatus', 'fort', 'frontierAffiliation', 'islandSettle', 'territoryIntegrate', 'house', 'dynasty', 'coup', 'revolution', 'rise', 'looseForm', 'allianceLeave', 'migrate', 'exclave', 'tribalFree', 'revolt', 'suppress', 'rebelDisperse']);
        const main = evs.filter((e: any) => !SKIP.has(e.kind)).sort((a: any, b: any) => (b.major ? 1 : 0) - (a.major ? 1 : 0) || a.time - b.time).slice(0, 8).sort((a: any, b: any) => a.time - b.time);
        for (const e of main)
            ev(e.time, 'reign', `${ageAt(e.time)} 岁，${T.unpre(e.text)}。`);
        const bigWars = wars.filter((e: any) => e.gain > 0).sort((a: any, b: any) => (b.wn || 0) - (a.wn || 0)).slice(0, 2).sort((a: any, b: any) => a.time - b.time);
        for (const e of bigWars)
            ev(e.time, 'war', `${ageAt(e.time)} 岁，${T.unpre(e.text)}。`);
        const revs = evs.filter((e: any) => e.kind === 'revolt' && e.q === p);
        if (revs.length) {
            const e = revs[0];
            ev(e.time, 'revolt', `${ageAt(e.time)} 岁，${T.unpre(e.text)}${revs.length > 1 ? `；在位期间共有${cnNum(revs.length)}起民变` : ''}。`);
        }
        {
            const ideas = (q.ideaAdopt || []).filter(([k, t]: any) => t > Math.max(start, q.born + 1) && t < stop && H.ideas[k]); // 建国时承袭来的思潮不算这位君主的作为
            for (const [k, t] of ideas.slice(0, 2))
                ev(t, 'idea', `${ageAt(t)} 岁，朝廷接纳${H.ideas[k].name}思潮${ideas.length > 2 && k === ideas[1][0] ? `；在位期间共接纳${cnNum(ideas.length)}种新思潮` : ''}。`);
        }
        // 奇观与重大工程营建记述（1.6.6）
        const isSurface = H === G.app?.history;
        const appData = isSurface ? G.app?.data : null;
        const allWonders = H.wonders || appData?.wonders || [];
        const allWorks = H.works || appData?.works || [];
        const reignEnd = nx ? stop : end + 1;
        const builtWonders = allWonders.filter((w: any) => w.builder && w.builder.p === p && w.start >= start && w.start < reignEnd);
        const builtWorks: any[] = [];
        for (const wk of allWorks) {
            if (!wk || wk.geom === 'micro') continue;
            const segs = Array.isArray(wk.segs) ? wk.segs : [];
            const matchedSeg = segs.find((s: any) => s?.builder && (s.builder.q === p || s.builder.p === p) && s.start >= start && s.start < reignEnd);
            if (matchedSeg) {
                builtWorks.push({ wk, start: matchedSeg.start });
            } else if (!segs.length && wk.builder && (wk.builder.q === p || wk.builder.p === p) && wk.start >= start && wk.start < reignEnd) {
                builtWorks.push({ wk, start: wk.start });
            }
        }
        const nameOf = (k: string, fb: string) => G.app && typeof G.app.nameOf === 'function' ? G.app.nameOf(k, fb) : fb;
        const architectLabel = (arch: unknown): string => {
            const raw = typeof arch === 'string' ? arch.trim() : arch && typeof arch === 'object' && typeof (arch as { name?: unknown }).name === 'string' ? ((arch as { name: string }).name).trim() : '';
            if (!raw) return '';
            return /^(?:大匠|工正|将作|司空|匠师)/.test(raw) ? `，命${raw}主持营造` : `，命大匠${raw}主持营造`;
        };
        for (const w of builtWonders.slice(0, 2)) {
            ev(w.start, 'reign', `${ageAt(w.start)} 岁，诏建奇观「${nameOf('wonder:' + w.id, w.name)}」（${w.form || '奇观'}）${architectLabel(w.builder.architect)}。`);
        }
        for (const { wk, start: wkStart } of builtWorks.slice(0, 2)) {
            ev(wkStart, 'reign', `${ageAt(wkStart)} 岁，发民兴修重大工程「${nameOf('work:' + wk.id, wk.name)}」${wk.lenKm ? `（全长约 ${wk.lenKm} 公里）` : ''}。`);
        }
        // 子嗣
        if (nx && ['son', 'son2', 'abdicated', 'grandson'].includes(nextAcc)) {
            const by = bornOf(p, i + 1, nx, H);
            if (by > birth + (maturity-2)/before && by < stop)
                ev(by, 'child', `${ageAt(by)} 岁时，${nextAcc === 'grandson' ? '长孙' : nextAcc === 'son2' ? '庶子' : '儿子'}${nx[1]}出生。`);
        }
        else if (nx && nextAcc === 'brother')
            ev(Math.max(start, stop - 3), 'heir', `膝下无子，立弟${nx[1]}为储。`);
        // 五、结局
        const nT = T.countAt ? [T.countAt(p, start + 0.01), T.countAt(p, Math.min(end, stop - 0.01))] : null;
        const foe = (() => {
            const e = wars.filter((x: { time: number; p: number; q: number }) => x.time >= stop - 3).pop();
            if (!e) return '';
            const rival = e.p === p ? e.q : e.p;
            return rival >= 0 ? (T.nameWhen(rival, e.time) || '') : '';
        })();
        const deathText: any = ({
            reigning: currentUnknown ? '终局政体已调整，此人的最终在任情况未推演。' : `至${D(H.E + 11 / 12)}仍在位，已 ${tenure}，时年 ${ageAt(H.E + 11 / 12)} 岁。`,
            ill: `${D(death)}病逝于${capCity(death) || hall}，享年 ${ageAt(death)} 岁。`, old: `${D(death)}寿终正寝，享年 ${ageAt(death)} 岁。`, young: `${D(death)}早夭，年仅 ${ageAt(death)} 岁。`,
            battle: `${D(death)}${foe ? '与' + foe + '交战，' : ''}亲临阵前，中流矢而死，享年 ${ageAt(death)} 岁。`, murdered: `${D(death)}${pick(rand, ['为近侍所弑', `在${hall}遇刺`, '于宴席上被毒杀'])}，享年 ${ageAt(death)} 岁。`,
            accident: `${D(death)}${pick(rand, ['狩猎时坠马', '渡河时舟覆溺水', `${hall}失火`])}而死，享年 ${ageAt(death)} 岁。`,
            abdicate: `${D(stop)}${nx ? '传位于' + nx[1] : '禅位于新朝'}，退居${after} 年后去世，享年 ${ageAt(death)} 岁。`,
            deposed: `${D(stop)}被废黜，幽禁${after ? ' ' + after + ' 年后' : '不久'}去世，享年 ${ageAt(death)} 岁。`,
            captive: `${D(stop)}国破被俘，${after ? '囚禁 ' + after + ' 年后' : ''}死于异乡，享年 ${ageAt(death)} 岁。`, suicide: `${D(stop)}都城陷落，自尽殉国，享年 ${ageAt(death)} 岁。`,
            killed: `${D(stop)}起义军攻入都城，死于乱军之中，享年 ${ageAt(death)} 岁。`, term: `${D(stop)}任满卸任，此后又过了 ${after} 年，享年 ${ageAt(death)} 岁。`
        } as any)[fate] || `${D(death)}去世。`;
        ev(death === null ? H.E + 11 / 12 : death, 'death', deathText);
        // 按月排序；同一个月里出生最先、去世最后，其余按发生先后
        for (const e of out) {
            e.year = mon(e.year);
            e.month = HD.month(e.year);
        }
        const rank = (e: any) => e.kind === 'birth' ? -1 : e.kind === 'death' ? 1 : 0;
        out.sort((a: any, b: any) => HD.index(a.year) - HD.index(b.year) || rank(a) - rank(b));
        // 六、史评：疆土、战争、民变与结局
        const dN = nT && nT[0] ? (nT[1] - nT[0]) / nT[0] : 0;
        let mark;
        if (!nx && q.died != null && ['captive', 'suicide', 'killed', 'deposed', 'abdicate'].includes(fate))
            mark = ['亡国之君', `${state(stop - 1)}亡于其手，后世多以此为戒`];
        else if (i === 0 && ['found', 'unite', 'usurp', 'secede', 'restore', 'independence', 'rebel'].includes(acc))
            mark = ['开创之主', `开创${state(start)}的基业`];
        else if (dN >= 0.3 && won >= 3)
            mark = ['开疆拓土', `在位 ${tenure}，疆土增加${Math.round(dN * 100)}%`];
        else if (dN <= -0.3)
            mark = ['丧师失地', `在位 ${tenure}，疆土减少${Math.round(-dN * 100)}%`];
        else if (revs.length >= 2)
            mark = builtWonders.length + builtWorks.length > 0 ? ['大兴土木', `在位期间兴修大工、役重民怨，民变迭起`] : ['内乱频仍', `在位期间民变迭起`];
        else if (builtWonders.length >= 1 && revs.length === 0)
            mark = ['盛世营建', `在位期间兴建「${nameOf('wonder:' + builtWonders[0].id, builtWonders[0].name)}」等传世伟构`];
        else if (reign < 3)
            mark = ['在位短暂', '未及有所作为'];
        else if (reign >= 35)
            mark = ['享国长久', `在位 ${tenure}，国势平稳`];
        else
            mark = ['守成之君', '守成而已，国势大体如旧'];
        const origin=H.human?.species?.[r[10]]?.label;
        const gift=mage ? '法师君主，借风脉延缓衰老。每过十年约衰老 '+(rate*10).toFixed(1)+' 个生理年，在位期间护国法术抵消了 '+mage.wardYears+' 年的王朝衰老。下文年龄按生理年计。' : '';
        const titleLine=`${who}，${origin?origin+'，':''}${houseName?houseName+'，':''}${state(start)}第 ${i+1} 位${title}。`;
        const termLine=`${ACC[acc]||'即位'}，在位 ${tenure}${fate==='reigning'?(currentUnknown?'（至终局调整前）':'（至今）'):''}。`;
        const result=mark[1].replace(/^在位 [^，]+，/,'');
        const territory=won||lostW ? `在位期间${won?'得地'+cnNum(won)+'处':''}${won&&lostW?'，':''}${lostW?'失地'+cnNum(lostW)+'处':''}。` : '';
        const summary=titleLine+termLine+gift+result+'。'+territory;
        return { who, title, house: houseName, state: state(start), birth: HD.year(birth), death: death === null ? null : HD.year(death), reign, accAge, acc, accLabel: ACC[acc] || '即位', fate, fateLabel: FATE[fate] || '', mark: mark[0], summary, events: out, start, stop, territory: nT };
    }
    G.RulerLife = { build, accession, ACC, FATE };
})(window);
