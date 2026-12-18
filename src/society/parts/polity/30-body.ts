        // ---------- 王朝（家族）：先定好每个政权的历代王朝，编年史与君主世系共用 ----------
        const dynastyLibAt = (q: any, y: any) => libOf(rulingCultureAtPol(q, y));
        {
            const CE = G.CultureExt, rndH = mulberry32Pol((h.seed | 0) + 5354);
            for (const id of orderPol) {
                const q = PPol[id];
                q.houses = [];
                if (!CE)
                    continue;
                buildDynastyHouses(q, PPol, dynastyLibAt, rndH, CE);
                const X = CE.ext(dynastyLibAt(q, q.died === null ? E : q.died));
                q.govStyle = q.settled !== undefined ? polStyle(q) : X.gov.style;
            }
        }
        const houseAt = (p: any, y: any) => { const L = PPol[p].houses || []; let x = L[0]; for (const hh of L) {
            if (hh[0] > y)
                break;
            x = hh;
        } return x ? x[2] : ''; };
        const DOC_LABEL = (id: string) => { const d = G.HumanRules.DOCTRINES.find((x: any) => x.id === id); return d ? d.label : id; }, OPT_LABEL = (id: any, v: any) => { const d = G.HumanRules.DOCTRINES.find((x: any) => x.id === id), o = d && d.options.find((x: any) => x.id === v); return o ? o.label : v; }, TENET = (id: any) => { const t = G.HumanRules.TRAITS.find((x: any) => x.id === id); return t ? t.label : id; };
        const heresyDiffText = (F: any) => (F.diff || []).map((x: any) => x.kind === 'doctrine' ? `${DOC_LABEL(x.id)}改为${OPT_LABEL(x.id, x.to)}` : x.kind === 'tenetAdd' ? `新立教条「${TENET(x.id)}」` : `废弃教条「${TENET(x.id)}」`).join('，') || '另立教义';
        const texts: any[] = [];
        for (const e of events as any) {
            const y = e.year;
            let t = null, major = false;
            switch (e.kind) {
                case 'unify':
                    t = nomadAt(PPol[e.p], y) ? `${nameAt(e.p, y)}兼并周边诸部` : `${nameAt(e.p, y)}统一周边诸城邦，建立王国`;
                    major = true;
                    break;
                case 'horde':
                    t = `${nameAt(e.p, y)}统一草原诸部，诸部共奉其主，控弦之士云集`;
                    major = true;
                    break;
                case 'hordeJoin':
                    t = `${nameAt(e.q, Math.max(0, y - 1))}归附${nameAt(e.p, y)}`;
                    major = false;
                    break;
                case 'hordeFall':
                    t = `${nameAt(e.p, y)}雄主死后诸子争立，诸部离散${e.gave ? '，弃所占农耕之地，退回草原' : ''}${e.kids && e.kids.length ? '，' + e.kids.map((c: any) => nameAt(c, y)).join('、') + '各自为部' : ''}${e.lostCrown ? '，大汗之号遂绝' : ''}`;
                    major = true;
                    break;
                case 'steppeHome':
                    t = `${nameAt(e.q, y)}的草原故地不服定居的朝廷，另立${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'steppeRevolt':
                    t = e.trib ? `${nameAt(e.q, y)}治下的草原诸部叛离，朝廷无力深入草原，册封其首领为藩，是为${nameAt(e.p, y)}` : `${nameAt(e.q, y)}治下的草原诸部叛离，建立${nameAt(e.p, y)}`;
                    major = e.n >= 3;
                    break;
                case 'vassal':
                    t = e.how === 'tributary' ? `${nameAt(e.q, y)}兵败，向${nameAt(e.p, y)}称臣纳贡，受封为藩` : e.how === 'split' ? `${nameAt(e.q, y)}自立，仍奉${nameAt(e.p, y)}为宗主` : `${nameAt(e.q, y)}臣服于${nameAt(e.p, y)}，成为附庸`;
                    major = big(e.p) && PPol[e.q].peakN >= 3;
                    break;
                case 'alliance':
                    t = `${nameAt(e.p, y)}与${nameAt(e.q, y)}${e.against >= 0 ? '为抗衡' + nameAt(e.against, y) + '结为同盟' : '订立互保盟约，一方遇袭，另一方出兵相援'}`;
                    major = big(e.p) || big(e.q) || (e.against >= 0 && big(e.against));
                    break;
                case 'allianceJoin':
                    t = `${nameAt(e.p, y)}加入${nameAt(e.q, y)}的盟约${e.against >= 0 ? '，共抗' + nameAt(e.against, y) : ''}`;
                    major = false;
                    break;
                case 'allianceLeave':
                    t = `${nameAt(e.p, Math.max(PPol[e.p].born, y - 1))}${e.why === 'vassal' ? '称臣于他国，' : e.why === 'perish' ? '覆亡，' : ''}退出盟约`;
                    major = false;
                    break;
                case 'allianceEnd':
                    t = `${nameAt(e.p, Math.max(PPol[e.p].born, y - 1))}与${nameAt(e.q, Math.max(PPol[e.q].born, y - 1))}的盟约${({ threat: '因强敌势衰而解除', age: '到期未续', vassal: '因一方称臣而解除', perish: '因一方覆亡而终止' } as any)[e.why]}`;
                    major = big(e.p) && big(e.q);
                    break;
                case 'vassalFree':
                    t = `${nameAt(e.q, y)}摆脱${nameAt(e.p, y)}，不再称臣`;
                    major = PPol[e.q].peakN >= 3;
                    break;
                case 'vassalAnnex':
                    t = `${nameAt(e.p, y)}撤藩，${nameAt(e.q, Math.max(0, y - 1))}并入直辖`;
                    major = PPol[e.q].peakN >= 3;
                    break;
                case 'annex':
                    if (PPol[e.q].peakN < 3)
                        break;
                    t = `${nameAt(e.p, y)}吞并${nameAt(e.q, Math.min(y - 1, PPol[e.q].peakYear))}`;
                    major = big(e.q);
                    break;
                case 'sack':
                    t = `${nameAt(e.p, y)}${e.gun ? '凭火器之利，' : ''}攻破${nameAt(e.q, Math.min(y - 1, PPol[e.q].peakYear))}都城${cityNamePol(e.city)}${toll(e.dead, '城中及近畿死伤')}`;
                    major = big(e.q);
                    break;
                case 'nomad':
                    t = `${nameAt(e.p, y)}攻入${cityNamePol(e.city)}，${nameAt(e.q, Math.min(y - 1, PPol[e.q].peakYear))}亡，${shortAt(e.p, y)}入主其地`;
                    major = true;
                    break;
                case 'split':
                    t = `${nameAt(e.p, y)}陷入内乱，${e.kids.map((c: any) => nameAt(c, y)).join('、')}自立`;
                    major = big(e.p);
                    break;
                case 'partition':
                    t = `${nameAt(e.p, y)}王位更替，诸子分国：${e.kids.map((c: any) => nameAt(c, y)).join('、')}各领一方`;
                    major = big(e.p);
                    break;
                case 'dynasty':
                    t = `${nameAt(e.q, Math.min(y - 1, PPol[e.q].peakYear))}亡，${nameAt(e.p, y)}代之`;
                    major = big(e.q);
                    break;
                case 'restore':
                    t = `${nameAt(e.p, y)}收复${shortAt(e.q, y)}故土，宣告复国`;
                    major = true;
                    break;
                case 'exclave':
                    t = `${nameAt(e.q, y)}的飞地孤悬境外、难以据守，${e.n > 1 ? e.n + ' 地' : ''}归于${nameAt(e.p, y)}`;
                    major = false;
                    break;
                case 'union':
                    t = `${nameAt(e.q, Math.max(PPol[e.q].born, y - 1))}${succOf(rulingCultureAtPol(PPol[e.q], Math.max(PPol[e.q].born, y - 1))) === 'house' ? '王室绝嗣，由' + nameAt(e.p, y) + '联姻承袭' : '归并于' + nameAt(e.p, y)}`;
                    major = PPol[e.q].peakN >= 3;
                    break;
                case 'islandAnnex':
                    t = `${nameAt(e.p, y)}渡海兼并${nameAt(e.q, Math.max(PPol[e.q].born, y - 1))}`;
                    major = PPol[e.q].peakN >= 3;
                    break;
                case 'islandSettle':
                    t = looseAt(PPol[e.p], y) ? `${nameAt(e.p, y)}的部众驾舟渡海，在附近的海岛上落脚` : `${nameAt(e.p, y)}的船队渡海拓殖，附近的海岛归入版图`;
                    major = false;
                    break;
                case 'looseJoin':
                    t = `${nameAt(e.q, Math.max(PPol[e.q].born, y - 1))}诸部归附${nameAt(e.p, y)}`;
                    major = PPol[e.q].peakN >= 3;
                    break;
                case 'looseRise': {
                    const was = nameAt(e.p, Math.max(PPol[e.p].born, y - 1)), now = nameAt(e.p, y), cn = e.city >= 0 ? cityNamePol(e.city) : '';
                    t = e.lt === 'primitive' ? `${was}渐有城邑${cn ? '，以' + cn + '为中心' : ''}，诸部归于一统，称${now}` : `${was}诸部归于一统，首领定居${cn || '城中'}，建立${now}`;
                    major = true;
                    break;
                }
                case 'mandate':
                    t = `${nameAt(e.p, y)}据有${shortAt(e.q, Math.min(y - 1, PPol[e.q].peakYear))}故地、定都于此，承其法统`;
                    major = big(e.p) || big(e.q);
                    break;
                case 'crown': {
                    const cn = (e.sc || []).map((c: any) => cultName(c).replace(/文明$/, '')), sw = cn.length <= 3 ? cn.join('、') : cn.slice(0, 2).join('、') + '等文明', nm = nameAt(e.p, y);
                    t = e.how === 'conquer' ? `${nameAt(e.p, y - 1)}灭${nameAt(e.q, y - 1)}，承袭其帝统，改称${nm}` : e.how === 'nomad' ? `${shortAt(e.p, y)}入主${nameAt(e.q, y - 1)}故地，并承其帝统，称${nm}` : e.how === 'restore' ? `${nm}重奉${shortAt(e.q, y)}的帝统，帝号中兴`
                        : nomadAt(PPol[e.p], y) ? `${nameAt(e.p, y - 1)}的大汗号令草原诸部，建立游牧帝国，称${nm}` : `${nameAt(e.p, y - 1)}的君主称帝，改称${nm}，成为${sw}诸国法理上的最高君权`;
                    major = true;
                    break;
                }
                case 'uncrown':
                    t = `${nameAt(e.p, y - 1)}向${nameAt(e.q, y)}称臣，去帝号，降称${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'regal': {
                    const q0 = PPol[e.p], T0 = titlesAt(q0, y), a = nameAt(e.p, Math.max(q0.born, y - 1)), b = nameAt(e.p, y);
                    if (a === b || !T0.duchy || !a.endsWith(T0.duchy) || !b.endsWith(T0.kingdom))
                        break;
                    t = `${a}晋为王国，称${b}`;
                    major = false;
                    break;
                } // 只记公国级 → 王国级（同年成为附庸、改称藩 / 土邦的不算）
                case 'wane': {
                    const k = clampPol(Math.round((1 - e.n / e.peak) * 10), 1, 9), CN = '〇一二三四五六七八九', nm = nameAt(e.p, y), emp = empAtPol(PPol[e.p], y);
                    t = e.lv === 1 ? `${nm}由盛转衰，疆土较鼎盛时十去其${CN[k]}` : emp ? `${nm}名存实亡，疆土较鼎盛时十去其${CN[k]}，帝号徒存` : `${nm}日渐衰微，疆土较鼎盛时十去其${CN[k]}`;
                    major = big(e.p);
                    break;
                }
                case 'looseForm': {
                    const nm = nameAt(e.p, y);
                    t = e.lt === 'nomadic' ? `草原诸部会盟，共推一位首领，结为${nm}` : e.lt === 'tribal' ? `${nm}结成：诸部落互相盟誓，共御外敌，各部仍自治其地` : `${nm}渐成气候：散居的诸部族以血缘相系，各据山林水泽`;
                    major = e.n >= NAMEBIG;
                    break;
                }
                case 'eraCrisis':
                    t = `古典秩序崩解：${nameAt(e.p, Math.max(PPol[e.p].born, y - 1))}${({ barbarian: '边地诸族大举内侵', plague: '大疫流行、户口锐减', warlord: '地方豪强拥兵自重、赋税不入中央' } as any)[e.why] || '内外交困'}，大一统的帝国体制难以为继`;
                    major = true;
                    break;
                case 'reunionBid':
                    t = nameAt(e.p, y) + '以故国继承者自居，谋求重统一度分裂的' + nameAt(e.q, Math.min(y, PPol[e.q].died ?? y)) + '故地';
                    major = true;
                    break;
                case 'reunionWon':
                    t = nameAt(e.p, y) + '重建了故国的统治，已直接控制原有 ' + e.target + ' 个区块中的 ' + e.n + ' 个';
                    major = true;
                    break;
                case 'reunionFailed':
                    t = nameAt(e.p, Math.min(y, PPol[e.p].died ?? y)) + '的统一尝试告终，此时仍直接控制 ' + e.n + ' 个故国区块';
                    break;
                case 'imperium': {
                    const cn = (e.sc || []).map((c: any) => cultName(c).replace(/文明$/, '')), sw = cn.length <= 2 ? cn.join('、') : cn.slice(0, 2).join('、') + '等';
                    t = e.form === 'reunify' ? `${nameAt(e.p, y)}重整${sw}诸侯，形成区域性强国` : e.form === 'modern' ? `${nameAt(e.p, y)}整合诸侯、厉行集权，成为称雄一方的近代大国` : `${nameAt(e.p, y)}四出征伐、广置行省，崛起为雄踞一方的古典帝国`;
                    major = true;
                    break;
                }
                case 'imperialFall':
                    t = `${nameAt(e.p, Math.max(PPol[e.p].born, y - 1))}${e.why === 'shrink' ? '屡遭败绩，疆土丧失大半' : '盛极而衰：边患不息、财用匮乏、地方坐大'}，帝国气数已尽`;
                    major = true;
                    break;
                case 'subjugate':
                    t = `${nameAt(e.q, Math.max(PPol[e.q].born, y - 1))}慑于${nameAt(e.p, y)}兵威，举国归附，并入其版图`;
                    major = PPol[e.q].peakN >= 3;
                    break;
                case 'apoikia':
                    t = `${nameAt(e.q, y)}的移民渡海，在蛮荒之地的海岸${e.city >= 0 ? '筑起' + cityNamePol(e.city) + '，' : ''}建立殖民城邦${nameAt(e.p, y)}`;
                    major = false;
                    break;
                case 'hegemony': {
                    const cn = (e.sc || []).map((c: any) => cultName(c).replace(/文明$/, '')), sw = cn.length <= 2 ? cn.join('、') : cn.slice(0, 2).join('、') + '等';
                    t = `${nameAt(e.p, y)}一统${sw}诸邦，疆土达 ${e.n} 地，成为古典时代的大一统帝国`;
                    major = true;
                    break;
                }
                case 'decay':
                    t = nameAt(e.p, Math.max(PPol[e.p].born, y - 1)) + (({ age: '立国日久，弊政丛生，律令废弛，国势中衰', over: '疆域过广，鞭长莫及，地方日益离心', war: '连年兵败，国力虚耗，人心浮动', foreign: '异族达半，各怀异志，统治动摇', lag: '墨守旧制，落后于邻国，朝野失望', court: '朝政紊乱，权臣当道，内争不休' } as any)[e.why] || '国势中衰');
                    major = big(e.p);
                    break;
                case 'defeat':
                    t = `${nameAt(e.q, Math.max(PPol[e.q].born, y - 1))}为${nameAt(e.p, y)}所败，丧失 ${e.n} 地`;
                    major = big(e.q) && e.n >= 5;
                    break;
                case 'perish':
                    t = `${nameAt(e.p, Math.max(PPol[e.p].born, y - 1))}失去最后的疆土，就此覆亡`;
                    major = big(e.p);
                    break;
                case 'capital':
                    if (e.city < 0)
                        break;
                    {
                        const nm = nameAt(e.p, y), cn = cityNamePol(e.city);
                        t = e.why === 'final' || e.why === 'found' ? `${nm}定都${cn}` : e.why === 'center' ? `${nm}自${cityNamePol(e.move.fromCity)}迁都${cn}，前往核心辖区的平均行程由${e.move.before}日缩短至${e.move.after}日` : e.why === 'exclave' ? `${nm}旧都与本土隔绝，迁都${cn}` : e.why === 'sack' ? `都城失陷，${nm}迁都${cn}` : e.why === 'split' ? `${nm}分裂后迁都${cn}` : e.why === 'dynasty' ? `新朝${nm}迁都${cn}` : `${nm}迁都${cn}`;
                    }
                    major = e.why === 'center' && big(e.p);
                    break;
                case 'settle':
                    t = `${nameAt(e.p, y - 1)}入主农耕之地，迁都${cityNamePol(e.city)}，改行定居王朝，称${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'sedent':
                    t = `${nameAt(e.p, y - 1)}弃游牧而筑城定居，改行定居王朝，称${nameAt(e.p, y)}`;
                    major = big(e.p);
                    break;
                case 'idea':
                    t = `${D.IDEAS[e.k].name}思潮在${cityNamePol(e.city) || (owner0(e.r, y) >= 0 ? nameAt(owner0(e.r, y), y) : '某地')}兴起：${D.IDEAS[e.k].desc}`;
                    major = true;
                    break;
                case 'adopt':
                    t = `${nameAt(e.p, y)}接纳${D.IDEAS[e.k].name}思潮${D.IDEAS[e.k].id === 'navigation' ? '，从此可以远渡重洋' : ''}`;
                    major = D.IDEAS[e.k].id === 'navigation';
                    break;
                case 'schism':
                    t = `${nameAt(e.p, y)}改奉${RELS[e.g].name}，自${RELS[e.f].name}分裂而出`;
                    major = true;
                    break;
                case 'heresy': {
                    const here = cityNamePol(bigCity(e.r, y)) || (e.q !== undefined ? nameAt(e.q, y) + '境内' : '某地');
                    t = `${RELS[e.pf].name}在${here}出现异端${RELS[e.f].name}：${heresyDiffText(RELS[e.f])}` + (e.p !== undefined ? `；${nameAt(e.p, y)}君主皈依，奉为国教` : '');
                    major = e.p !== undefined;
                    break;
                }
                case 'heresyEnd':
                    t = `异端${RELS[e.f].name}${e.sup ? '遭' + RELS[e.pf].name + '镇压，' : ''}信众星散，就此湮灭`;
                    major = false;
                    break;
                case 'heresyRevive':
                    t = `销声匿迹的${RELS[e.f].name}在民间复燃`;
                    major = false;
                    break;
                case 'faithEnd':
                    t = `${RELS[e.f].name}最后的信众改宗他教，就此断绝`;
                    major = true;
                    break;
                case 'heresyMajor':
                    t = `${RELS[e.f].name}的信众已超过母教${RELS[e.pf].name}，由异端蔚为大宗`;
                    major = true;
                    break;
                case 'theocracy':
                    t = `${nameAt(e.p, y - 1)}祭司掌权，以${relName(e.f)}立国，政教合一，改称${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'nwDisperse':
                    t = `${nameAt(e.p, Math.max(PPol[e.p].born, y - 1))}诸部离散，各部重归自治`;
                    major = false;
                    break;
                case 'tribalFree':
                    t = `${nameAt(e.p, y)}失去 ${e.n} 处边地的控制，当地部族恢复松散自治`;
                    major = e.n >= 3;
                    break;
                case 'secede':
                    t = `${nameAt(e.p, y)}脱离${nameAt(e.q, Math.min(y - 1, PPol[e.q].peakYear))}独立`;
                    major = true;
                    break;
                case 'rise':
                    t = `${nameAt(e.p, y)}建立`;
                    major = true;
                    break;
                case 'organize':
                    t = `${nameAt(e.p, y)}初置行省，分天下为 ${e.n} 省`;
                    major = big(e.p);
                    break;
                case 'fromState':
                    t = `${nameAt(e.p, y)}灭${nameAt(e.q, Math.min(y - 1, PPol[e.q].peakYear))}，以其地置${PV[e.pv].name}`;
                    major = big(e.q) || PPol[e.q].peakN >= 3;
                    break;
                case 'transfer':
                    t = `${PV[e.pv].name}改隶${nameAt(e.p, y)}`;
                    major = false;
                    break;
                case 'provSecede':
                    t = `${PV[e.pv].name}割据自立，建立${nameAt(e.p, y)}`;
                    major = PV[e.pv].n >= 3 || big(e.q);
                    break;
                case 'provSplit':
                    t = e.pop ? `${PV[e.pv].name}人丁繁盛，${nameAt(e.p, y)}析其地置${PV[e.nv].name}` : `${nameAt(e.p, y)}析${PV[e.pv].name}，置${PV[e.nv].name}`;
                    major = false;
                    break;
                case 'provRedraw': {
                    const L = (a: any) => a.slice(0, 3).map((v: any) => PV[v].name).join('、') + (a.length > 3 ? `等 ${a.length} 省` : '');
                    t = `${nameAt(e.p, y)}重划疆界：撤${L(e.olds)}，改置${L(e.news)}`;
                    major = false;
                    break;
                }
                case 'reform':
                    t = `${nameAt(e.p, y)}改行今制，全国分为 ${e.n} 省`;
                    major = false;
                    break;
                case 'disaster':
                    t = `${({ drought: '大旱', flood: '大水', locust: '蝗灾', famine: '饥荒' } as any)[e.kind2 || e.dk] || '饥荒'}${e.p >= 0 ? '席卷' + nameAt(e.p, y) : ''}，${e.n} 地颗粒无收${toll(e.dead, '饿殍')}`;
                    major = e.dead >= 5e5;
                    break;
                case 'workStart':
                case 'workSeg':
                case 'workDone':
                case 'workDecay':
                case 'workAbandon':
                case 'workRepair':
                case 'workBreach': {
                    const pn = (G.DataWorks && G.DataWorks.BY_ID[e.proto] && G.DataWorks.BY_ID[e.proto].name) || '重大工程';
                    const sn = e.p >= 0 ? nameAt(e.p, y) : '当地';
                    const verb = ({ workStart: `兴工修筑${pn}`, workSeg: `延伸扩建${pn}新段`, workDone: `历年大工「${pn}」告成启用`, workDecay: `境内${pn}失修颓败`, workAbandon: `境内${pn}渐趋废弃`, workRepair: `拨帑重修${pn}，复归畅用`, workBreach: `失修之${pn}逢大水决口，波及周边` } as any)[e.kind];
                    t = `${sn}${verb}`;
                    major = e.kind === 'workDone' || e.kind === 'workBreach';
                    break;
                }
                case 'depop': {
                    const c = e.c || [], war = (c[0] || 0) + (c[1] || 0), parts = [[war, '战乱'], [c[2] || 0, '饥荒'], [c[3] || 0, '瘟疫'], [c[4] || 0, '民变'], [c[5] || 0, '迫害'], [c[6] || 0, '种族灭绝'], [c[7] || 0, '魔灾']].sort((a, b) => b[0] - a[0]).filter((x, _i, L) => x[0] >= 1000 && x[0] >= 0.2 * L[0][0]); // 只写占得上分量的死因
                    const why = parts.length ? parts.slice(0, 2).map(x => ({ 战乱: '兵连祸结', 饥荒: '饥馑荐臻', 瘟疫: '疫疠流行', 民变: '民变四起', 迫害: '政府迫害居民', 种族灭绝: '发生种族灭绝', 魔灾: '遭受魔灾' } as any)[x[1]]).join('，') : '境内人口减少';
                    t = `${nameAt(e.p, y)}${why}，${e.span} 年间户口由 ${fmtHeadPol(e.a)} 减至 ${fmtHeadPol(e.b)}${parts.length ? `（${parts.map(x => `死于${x[1]}约 ${fmtHeadPol(x[0])}`).join('、')}）` : ''}`;
                    major = big(e.p) && e.a - e.b >= 1e6;
                    break;
                }
                case 'prosper':
                    t = `${nameAt(e.p, y)}承平日久，休养生息，${e.span} 年间户口由 ${fmtHeadPol(e.a)} 增至 ${fmtHeadPol(e.b)}${e.full ? '；田土尽辟，人口已逼近这个时代所能养活的上限' : ''}`;
                    major = false;
                    break;
                case 'revolt':
                    t = `${e.famine ? '饥民四起，' : ''}${nameAt(e.q, y)}境内爆发${PPol[e.p].rebelName}（${({ peasant: '农民起义', ethnic: '民族起义', religious: '教民起义', loyalist: '遗民起义' } as any)[e.rtype]}，${PPol[e.p].rebelGoal === 'independence' ? '争取独立' : '意在推翻朝廷'}）${toll(e.dead)}`;
                    major = PPol[e.p].outcome === 'state' || PPol[e.p].outcome === 'overthrow';
                    break;
                case 'rebelDisperse':
                    t = e.why === 'fall' ? `${nameAt(e.q, y - 1)}覆亡，${PPol[e.p].rebelName}失去对抗对象，成员四散` : `${PPol[e.p].rebelName}久攻不进，逐渐瓦解`;
                    major = false;
                    break;
                case 'suppress':
                    t = `${nameAt(e.q, y)}镇压了${PPol[e.p].rebelName}`;
                    major = false;
                    break;
                case 'rebelState':
                    t = e.restoreOf >= 0 ? `${PPol[e.p].rebelName}光复故土，${nameAt(e.p, y)}复国` : `${PPol[e.p].rebelName}割据一方，建立${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'overthrow':
                    t = shortAt(e.p, y) === shortAt(e.q, y - 1) && e.restoreOf < 0 ? `${PPol[e.p].rebelName}攻入都城${cityNamePol(e.city)}，${houseAt(e.q, y - 1)}覆亡，${houseAt(e.p, y)}入主${nameAt(e.p, y)}` : e.restoreOf >= 0 ? `${PPol[e.p].rebelName}攻入${cityNamePol(e.city)}，${nameAt(e.q, y - 1)}亡，遗民光复故国，${nameAt(e.p, y)}复国` : `${PPol[e.p].rebelName}攻入都城${cityNamePol(e.city)}，${nameAt(e.q, y - 1)}亡，${nameAt(e.p, y)}代之`;
                    t += toll(e.dead, '城中死伤');
                    major = true;
                    break;
                case 'house': {
                    const L = PPol[e.p].houses || [], a = L[e.k - 1], b = L[e.k];
                    if (!a || !b)
                        break;
                    const nm = nameAt(e.p, y);
                    t = e.how === 'coup' ? `${nm}宫廷政变，${a[2]}被推翻，${b[2]}夺得大位，国号不改` : `${nm}的${a[2]}绝嗣，${b[2]}入继大统`;
                    major = big(e.p);
                    break;
                }
                case 'coup':
                    t = `${nameAt(e.q, y - 1)}宫廷政变，${nameAt(e.p, y)}代之`;
                    major = big(e.q);
                    break;
                case 'revolution':
                    t = `${nameAt(e.q, y - 1)}爆发革命，改建${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'nwLane':
                    t = `${e.p >= 0 ? nameAt(e.p, y) + '的' : ''}${cityNamePol(e.city)}开出通往新大陆${cityNamePol(e.city2)}的跨洋航线${e.km ? `（约 ${e.km.toLocaleString()} 公里）` : ''}`;
                    break;
                case 'colonyCity':
                    t = `${nameAt(e.p, y)}在新大陆建起第一座殖民${e.port ? '港口' : '城市'}${cityNamePol(e.city)}`;
                    major = true;
                    break;
                case 'discovery':
                    t = `${nameAt(e.p, y)}的船队远渡重洋，抵达新大陆，大航海时代开始`;
                    major = true;
                    break;
                case 'colony':
                    t = `${nameAt(e.p, y)}在新大陆建立殖民地${e.city >= 0 ? cityNamePol(e.city) : ''}`;
                    major = !!e.first;
                    break;
                case 'independence':
                    t = `${nameAt(e.q, y)}的新大陆殖民地宣布独立，建立${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'migrate':
                    t = `${cultName(e.c)}的部族随${nameAt(e.p, y)}的征服迁入新地`;
                    major = big(e.p);
                    break;
                case 'territoryIntegrate':
                    t = `${nameAt(e.p, y)}将境内及沿海 ${e.n} 处无主地区纳入行政管辖`;
                    break;
                case 'frontierAffiliation':
                    t = `边疆聚落归附${nameAt(e.p, y)}`;
                    break;
                case 'holyWarStart':
                    t = `${nameAt(e.p, y)}以${RELS[e.f].name}之名发起圣战`;
                    major = true;
                    break;
                case 'holyWarWon':
                    t = `${nameAt(e.p, y)}在圣战取得的土地上建立宗教政权`;
                    major = true;
                    break;
                case 'holyWarConquest':
                    t = `${nameAt(e.p, y)}在圣战中取得领土`;
                    major = true;
                    break;
                case 'holyWarFail':
                    t = `${nameAt(e.p, y)}发动的圣战因${({ timeout: '久攻未克', supply: '粮食不足', mobilization: '可征召人口不足', unreachable: '路程超出战役期限', 'changed-control': '边境易主', 'lost-objective': '未能守住目标' } as any)[e.reason] || '战局变化'}而结束`;
                    major = true;
                    break;
                case 'convert':
                    t = `${nameAt(e.p, Math.max(PPol[e.p].born, y - 1))}奉${RELS[e.f] ? RELS[e.f].name : '新宗教'}为国教`;
                    major = big(e.p);
                    break;
            }
            if (t) {
                const details = e.workSegmentId
                    ? { workSegmentId: e.workSegmentId, workSeq: e.workId }
                    : e.kind==='capital' ? {reason:e.why,...e.move}
                    : e.kind.startsWith('alliance')
                    ? { allianceId: e.a, against: alliances[e.a].against, reason: e.why }
                    : { popA: e.a, popB: e.b, reason: e.reason };
                texts.push({ year: y, kind: e.kind, text: t, r: e.r || 0, city: e.city, p: e.p, q: e.q,
                    restoreOf: e.kind === 'restore' ? e.q : e.restoreOf, war: e.war, religion: e.f, religion2: e.kind === 'schism' ? e.g : e.pf,
                    regions: e.regions, kids: e.kids, pv: e.pv, nv: e.nv, pvs: e.olds ? e.olds.concat(e.news) : undefined,
                    dead: e.dead || undefined, major, ...details });
            }
        }
        // 每国的战事年表：君主的结局要与战史对得上（战殁的那一年本国必在交兵；兵败失地、都城被破的那一年记为败）
        function warTable() {
            const wars = new Map();
            for (const c of military.output().campaigns) {
                if (!Number.isFinite(c.resultTime) || !c.timeline || !c.timeline.length || c.timeline[0].phase === 'aborted')
                    continue;
                const won = c.status === 'won';
                for (const [side, lost] of [[c.attacker, !won], [c.defender, won]]) {
                    if (!(side >= 0))
                        continue;
                    let L = wars.get(side);
                    if (!L)
                        wars.set(side, L = []);
                    L.push(c.startTime, c.resultTime, lost ? 1 : 0);
                }
            }
            return (p: any, y: any) => { const L = wars.get(p); if (!L)
                return 0; let w = 0; for (let i = 0; i < L.length; i += 3)
                if (L[i] <= y + 0.5 && L[i + 1] >= y - 1) {
                    w = 1;
                    if (L[i + 2])
                        return 2;
                } return w; };
        }
