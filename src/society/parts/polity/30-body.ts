        // ---------- 王朝（家族）：先定好每个政权的历代王朝，编年史与君主世系共用 ----------
        const dynastyLibAt = (q: typeof PPol[number], y: number) => libOf(rulingCultureAtPol(q, y));
        {
            const CE = G.CultureExt, rndH = mulberry32Pol((h.seed | 0) + 5354);
            for (const id of orderPol) {
                const q = PPol[id];
                q.houses = [];
                if (!CE)
                    continue;
                buildDynastyHouses(q, PPol, dynastyLibAt, rndH, CE);
                q.govStyle = polStyle(q);
            }
        }
        const houseAt = (p: number, y: number) => { const L = PPol[p].houses || []; let x = L[0]; for (const hh of L) {
            if (hh[0] > y)
                break;
            x = hh;
        } return x ? x[2] : ''; };
        const DOC_LABEL = (id: string) => { const d = G.HumanRules.DOCTRINES.find((x: any) => x.id === id); return d ? d.label : id; }, OPT_LABEL = (id: string, v: string) => { const d = G.HumanRules.DOCTRINES.find((x: any) => x.id === id), o = d && d.options.find((x: any) => x.id === v); return o ? o.label : v; }, TENET = (id: any) => { const t = G.HumanRules.TRAITS.find((x: any) => x.id === id); return t ? t.label : id; };
        const heresyDiffText = (F: any) => (F.diff || []).map((x: any) => x.kind === 'doctrine' ? `${DOC_LABEL(x.id)}改为${OPT_LABEL(x.id, x.to)}` : x.kind === 'tenetAdd' ? `新立教条「${TENET(x.id)}」` : `废弃教条「${TENET(x.id)}」`).join('，') || '另立教义';
        const disasterWordsPol: Record<DisasterKind, string> = {
            quake: '地大震，城郭庐舍多圮', tsunami: '海啸骤至，涛立如山，滨海庐舍尽没',
            volcano: '火山喷薄，灰雨蔽日', cyclone: '飓风挟潮而至，海水倒灌田庐',
            flood: '大水，江河横溢，漂没田庐', drought: '大旱，川泽竭，禾稼焦枯',
            blizzard: '大雪，积雪封原，牛羊冻毙者众', arcane: '魔潮陡涨，瘴雾蔽野',
            locust: '飞蝗蔽天，食苗殆尽', famine: '岁大饥，仓廪皆空'
        };
        const texts: any[] = [];
        // 一轮中可能先解约再改奉。编年只记该月最终生效的身份，原样恢复时不写两条相反的纪事。
        const publishedTermsPol = new Set<number>();
        for (const e of events) {
            const y = e.year;
            if (e.kind === 'vassal' || e.kind === 'vassalFree') {
                const q = PPol[e.q], lord = G.AdminSys.liegeAt(q, y), was = G.AdminSys.liegeAt(q, y - 1 / 12);
                if (q.died === y) continue;
                const kind = G.AdminSys.subjectAt(q, y)?.kind;
                if (e.kind === 'vassal' ? lord !== e.p || kind !== e.how : lord >= 0 || was !== e.p) continue;
                if (lord === was && kind === G.AdminSys.subjectAt(q, y - 1 / 12)?.kind) continue;
                const key = y * PPol.length + e.q;
                if (publishedTermsPol.has(key)) continue;
                publishedTermsPol.add(key);
            }
            let t = null, major = false;
            switch (e.kind) {
                case 'unify':
                    t = nomadAt(PPol[e.p], y) ? `${nameAt(e.p, y)}并吞邻近诸部` : `${nameAt(e.p, y)}一统邻近诸城邦，始建王国`;
                    major = true;
                    break;
                case 'horde':
                    t = `${nameAt(e.p, y)}混一草原诸部，众部共尊其主，控弦之士云集`;
                    major = true;
                    break;
                case 'hordeJoin':
                    t = `${nameAt(e.q, Math.max(0, y - 1))}举部归附${nameAt(e.p, y)}`;
                    major = false;
                    break;
                case 'hordeFall':
                    t = `${nameAt(e.p, y)}雄主既殁，诸子争立，诸部离散${e.gave ? '，尽弃所据农耕之地，退归草原' : ''}${e.kids && e.kids.length ? '，' + e.kids.map((c: any) => nameAt(c, y)).join('、') + '各自立部' : ''}${e.lostCrown ? '，大汗之号遂绝' : ''}`;
                    major = true;
                    break;
                case 'steppeHome':
                    t = `${nameAt(e.q, y)}草原故地不服定居朝廷，另立${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'steppeRevolt':
                    t = e.trib ? `${nameAt(e.q, y)}所辖草原诸部叛去，朝廷力不能制，遂册其首领为藩，是为${nameAt(e.p, y)}` : `${nameAt(e.q, y)}所辖草原诸部叛去，自立为${nameAt(e.p, y)}`;
                    major = e.n >= 3;
                    break;
                case 'vassal': {
                    const subject = nameAt(e.q, y), lord = nameAt(e.p, y);
                    t = e.how === 'tributary' ? `${subject}向${lord}称臣纳贡，仍自理内政`
                        : e.how === 'split' ? `${subject}别立一国，仍奉${lord}为宗主`
                        : e.how === 'confed' ? `${subject}推戴${lord}为共主`
                        : e.how === 'colony' ? `${lord}准海外领地自治，${subject}成为自治殖民地`
                        : e.how === 'satellite' ? (G.AdminSys.liegeAt(PPol[e.q], y - 1 / 12) === e.p
                            ? `${subject}与${lord}改订旧约，由朝贡国转为卫星国，外交随其进退`
                            : `${subject}成为${lord}的卫星国，外交随其进退`)
                        : `${subject}奉${lord}为宗主，成为附庸`;
                    major = e.how === 'colony' || e.how === 'satellite' || (big(e.p) && PPol[e.q].peakN >= 3);
                    break;
                }
                case 'protectorate': {
                    // 创设国可在当月失国。保留创设者，写明月末实际承接这份建制的宗主。
                    const subject = PPol[e.q], lord = G.AdminSys.liegeAt(subject, y);
                    const march = G.AdminSys.subjectAt(subject, y)?.protectorate;
                    if (!march || march.founder !== e.p || lord < 0) continue;
                    const outcome = lord === e.p ? '镇抚一方' : `同月转奉${nameAt(lord, y)}`;
                    t = `${nameAt(e.p, y)}${e.terrain === 'steppe' ? '于草原边陲' : '于远疆'}置${e.title}，是为${nameAt(e.q, y)}，${outcome}`;
                    major = true;
                    break;
                }
                case 'confedSplit':
                    t = `${nameAt(e.p, y)}裂土分封，立${nameAt(e.q, y)}为邦联诸侯`;
                    major = false;
                    break;
                case 'electEmperor':
                    t = `诸选侯会议公推，${nameAt(e.p, y)}代${nameAt(e.old, Math.max(PPol[e.old].born, y - 1))}为邦联共主`;
                    major = true;
                    break;
                case 'confedEnd':
                    t = `${nameAt(e.q, y)}交出权柄，${nameAt(e.p, y)}接掌诸国后废止共主推举`;
                    major = true;
                    break;
                case 'zhouReform':
                    t = `${nameAt(e.p, y)}削藩改制，收权中枢`;
                    major = big(e.p);
                    break;
                case 'alliance':
                    t = `${nameAt(e.p, y)}与${nameAt(e.q, y)}${e.against >= 0 ? '结盟，共御' + nameAt(e.against, y) : '盟誓互保，有犯其一者，两国共击之'}`;
                    major = big(e.p) || big(e.q) || (e.against >= 0 && big(e.against));
                    break;
                case 'allianceJoin':
                    t = `${nameAt(e.p, y)}入${nameAt(e.q, y)}之盟${e.against >= 0 ? '，同御' + nameAt(e.against, y) : ''}`;
                    major = false;
                    break;
                case 'allianceLeave':
                    t = `${nameAt(e.p, Math.max(PPol[e.p].born, y - 1))}${e.why === 'vassal' ? '转臣他国，' : e.why === 'perish' ? '覆亡，' : ''}退出盟约`;
                    major = false;
                    break;
                case 'allianceEnd':
                    t = `${nameAt(e.p, Math.max(PPol[e.p].born, y - 1))}与${nameAt(e.q, Math.max(PPol[e.q].born, y - 1))}之盟${({ threat: '因强敌已衰而解', age: '期满未续，自此罢盟', vassal: '因一方称臣他国而解', perish: '因一方覆亡而废' } as any)[e.why]}`;
                    major = big(e.p) && big(e.q);
                    break;
                case 'vassalFree':
                    t = e.how === 'colony' ? `${nameAt(e.q, y)}脱离${nameAt(e.p, y)}，宣布独立`
                        : e.how === 'satellite' ? `${nameAt(e.q, y)}摆脱${nameAt(e.p, y)}的控制，恢复自主外交`
                        : e.how === 'protectorate' ? `${nameAt(e.p, y)}失去边疆属地，${nameAt(e.q, y)}自立`
                        : `${nameAt(e.q, y)}脱离${nameAt(e.p, y)}，不复称臣`;
                    major = PPol[e.q].peakN >= 3;
                    break;
                case 'vassalAnnex':
                    t = `${nameAt(e.p, y)}废藩，收${nameAt(e.q, Math.max(0, y - 1))}之地归于直辖`;
                    major = PPol[e.q].peakN >= 3;
                    break;
                case 'annex':
                    if (PPol[e.q].peakN < 3)
                        break;
                    t = `${nameAt(e.p, y)}吞并${nameAt(e.q, Math.min(y - 1, PPol[e.q].peakYear))}，尽有其地`;
                    major = big(e.q);
                    break;
                case 'sack':
                    t = `${nameAt(e.p, y)}${e.gun ? '挟火器之利，' : ''}攻陷${nameAt(e.q, Math.min(y - 1, PPol[e.q].peakYear))}都城${cityNamePol(e.city)}${toll(e.dead, '城中及近畿死伤')}`;
                    major = big(e.q);
                    break;
                case 'nomad':
                    t = `${nameAt(e.p, y)}兵入${cityNamePol(e.city)}，${nameAt(e.q, Math.min(y - 1, PPol[e.q].peakYear))}遂亡，${shortAt(e.p, y)}入主其地`;
                    major = true;
                    break;
                case 'split':
                    t = `${nameAt(e.p, y)}内乱，${e.kids.map((c: any) => nameAt(c, y)).join('、')}拥兵自立`;
                    major = big(e.p);
                    break;
                case 'partition':
                    t = `${nameAt(e.p, y)}先君既殁，诸子分国：${e.kids.map((c: any) => nameAt(c, y)).join('、')}各据一方`;
                    major = big(e.p);
                    break;
                case 'dynasty': {
                    const oldAt = Math.max(PPol[e.q].born, Math.min(y - 1, PPol[e.q].peakYear));
                    const oldName = nameAt(e.q, oldAt);
                    const newName = nameAt(e.p, y);
                    const isTribe = e.why === 'tribe' || !!looseAt(PPol[e.q], Math.max(PPol[e.q].born, y - 1));
                    if (isTribe) {
                        t = `${oldName}势衰，${newName}崛起代为盟主，诸部相率改号归附`;
                    } else if (newName === oldName) {
                        const oh = houseAt(e.q, Math.max(PPol[e.q].born, y - 1));
                        const nh = houseAt(e.p, y);
                        const oldDisp = oh ? `${oldName}（${oh}）` : oldName;
                        const newDisp = nh ? `${newName}（${nh}）` : `新${newName}`;
                        if (e.why === 'usurp') {
                            t = `${oldDisp}权臣坐大，${nh || '新王室'}篡夺王位，执掌${newName}`;
                        } else {
                            const cause = e.why === 'shrink'
                                ? '丧师失地，再陷危局，朝纲解体，'
                                : e.why === 'over'
                                    ? '号令不及远方，危局复起，'
                                    : e.why === 'regime'
                                        ? '旧制积弊难挽，政局剧变，'
                                        : '国祚日衰，朝政积弊，';
                            t = `${oldDisp}${cause}${newDisp}代之执政`;
                        }
                    } else {
                        const cause = e.why === 'usurp'
                            ? '藩镇坐大，权臣篡位，'
                            : e.why === 'shrink'
                                ? '丧师失地，再陷危局，朝纲解体，'
                                : e.why === 'over'
                                    ? '号令不及远方，危局复起，'
                                    : e.why === 'regime'
                                        ? '旧制积弊难挽，政局剧变，'
                                        : e.why === 'cycle'
                                            ? '国祚日衰，朝政积弊，'
                                            : '亡，';
                        t = oldName + cause + newName + '代之而兴';
                    }
                    major = big(e.q);
                    break;
                }
                case 'restore':
                    t = `${nameAt(e.p, y)}光复${shortAt(e.q, y)}故土，重建社稷`;
                    major = true;
                    break;
                case 'exclave':
                    t = `${nameAt(e.q, y)}飞地孤悬境外，势难固守，${e.n > 1 ? e.n + ' 地' : ''}归于${nameAt(e.p, y)}`;
                    major = false;
                    break;
                case 'union':
                    t = e.reason === 'encircled'
                        ? `${nameAt(e.q, Math.max(PPol[e.q].born, y - 1))}孤悬内陆，难以固守，并入${nameAt(e.p, y)}`
                        : `${nameAt(e.q, Math.max(PPol[e.q].born, y - 1))}${succOf(rulingCultureAtPol(PPol[e.q], Math.max(PPol[e.q].born, y - 1))) === 'house' ? '王室绝嗣，' + nameAt(e.p, y) + '以姻亲入承其统' : '并入' + nameAt(e.p, y)}`;
                    major = PPol[e.q].peakN >= 3;
                    break;
                case 'islandAnnex':
                    t = `${nameAt(e.p, y)}渡海兼并${nameAt(e.q, Math.max(PPol[e.q].born, y - 1))}`;
                    major = PPol[e.q].peakN >= 3;
                    break;
                case 'islandSettle':
                    t = looseAt(PPol[e.p], y) ? `${nameAt(e.p, y)}部众驾舟渡海，栖止近岸诸岛` : `${nameAt(e.p, y)}遣舟师渡海拓殖，近海岛屿遂入版图`;
                    major = false;
                    break;
                case 'looseJoin':
                    t = `${nameAt(e.q, Math.max(PPol[e.q].born, y - 1))}诸部相率归附${nameAt(e.p, y)}`;
                    major = PPol[e.q].peakN >= 3;
                    break;
                case 'looseRise': {
                    const was = nameAt(e.p, Math.max(PPol[e.p].born, y - 1)), now = nameAt(e.p, y), cn = e.city >= 0 ? cityNamePol(e.city) : '';
                    t = e.lt === 'primitive' ? `${was}始筑城邑${cn ? '，以' + cn + '为中心' : ''}，诸部归一，号${now}` : `${was}诸部归一，首领定居${cn || '城中'}，建号${now}`;
                    major = true;
                    break;
                }
                case 'mandate':
                    t = `${nameAt(e.p, y)}据有${shortAt(e.q, Math.min(y - 1, PPol[e.q].peakYear))}故地，定都于斯，承其法统`;
                    major = big(e.p) || big(e.q);
                    break;
                case 'crown': {
                    const cn = (e.sc || []).map((c: any) => cultName(c).replace(/文明$/, '')), sw = cn.length <= 3 ? cn.join('、') : cn.slice(0, 2).join('、') + '等文明', nm = nameAt(e.p, y);
                    t = e.how === 'conquer' ? `${nameAt(e.p, y - 1)}灭${nameAt(e.q, y - 1)}，承其帝统，改号${nm}` : e.how === 'nomad' ? `${shortAt(e.p, y)}入主${nameAt(e.q, y - 1)}故地，兼承其帝统，号${nm}` : e.how === 'restore' ? `${nm}重续${shortAt(e.q, y)}帝统，帝业中兴`
                        : nomadAt(PPol[e.p], y) ? `${nameAt(e.p, y - 1)}大汗号令草原诸部，建游牧帝国，号${nm}` : `${nameAt(e.p, y - 1)}之君登基称帝，改号${nm}，${sw}诸国奉为名分上的至尊`;
                    major = true;
                    break;
                }
                case 'uncrown':
                    t = `${nameAt(e.p, y - 1)}称臣于${nameAt(e.q, y)}，去帝号，降称${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'regal': {
                    const q0 = PPol[e.p], T0 = titlesAt(q0, y), a = nameAt(e.p, Math.max(q0.born, y - 1)), b = nameAt(e.p, y);
                    if (a === b || !T0.duchy || !a.endsWith(T0.duchy) || !b.endsWith(T0.kingdom))
                        break;
                    t = `${a}晋位王国，改号${b}`;
                    major = false;
                    break;
                } // 只记公国级 → 王国级（同年成为附庸、改称藩 / 土邦的不算）
                case 'revival':
                    if (PPol[e.p].died === y) break;
                    t = nameAt(e.p, y) + '中兴，直辖地由低谷的 ' + e.low + ' 区恢复至 ' + e.n + ' 区，粮供与政局渐稳';
                    major = true;
                    break;
                case 'wane': {
                    const k = clampPol(Math.round((1 - e.n / e.peak) * 10), 1, 9), CN = '〇一二三四五六七八九', nm = nameAt(e.p, y), emp = empAtPol(PPol[e.p], y);
                    t = e.lv === 1 ? `${nm}由盛而衰，较鼎盛时疆土十去其${CN[k]}` : emp ? `${nm}名存实亡，较鼎盛时疆土十去其${CN[k]}，徒拥帝号而已` : `${nm}国势日蹙，较鼎盛时疆土十去其${CN[k]}`;
                    major = big(e.p);
                    break;
                }
                case 'looseForm': {
                    const nm = nameAt(e.p, y);
                    t = e.lt === 'nomadic' ? `草原诸部会盟，共推一主，结为${nm}` : e.lt === 'tribal' ? `诸部落歃血盟誓，结为${nm}，共御外侮，各部仍自治其地` : `散居诸部族以血缘相系，各据山林水泽，渐成${nm}`;
                    major = e.n >= NAMEBIG;
                    break;
                }
                case 'eraCrisis':
                    t = nameAt(e.p, y) + '进入封建时代，' + ({
                        plague: '大疫之后户口凋敝', shrink: '疆土较全盛时已削三成以上',
                        over: '远疆辽阔，朝廷鞭长莫及', court: '朝廷威望不振'
                    } as Record<string, string>)[e.why] + '，旧秩序为之动摇';
                    major = true;
                    break;
                case 'reunionBid':
                    t = nameAt(e.p, y) + '以故国正统自居，志在收拾' + nameAt(e.q, Math.min(y, PPol[e.q].died ?? y)) + '分崩之旧疆';
                    major = true;
                    break;
                case 'reunionWon':
                    t = nameAt(e.p, y) + '再统旧疆，控制故都所在地区及旧疆 ' + e.target + ' 区中的 ' + e.n + ' 区';
                    major = true;
                    break;
                case 'reunionFailed':
                    t = nameAt(e.p, Math.min(y, PPol[e.p].died ?? y)) + '一统之图告终，时仍直辖故国区块 ' + e.n + ' 个';
                    break;
                case 'imperium': {
                    const cn = (e.sc || []).map((c: any) => cultName(c).replace(/文明$/, '')), sw = cn.length <= 2 ? cn.join('、') : cn.slice(0, 2).join('、') + '等';
                    t = e.form === 'reunify' ? `${nameAt(e.p, y)}重整${sw}诸侯，蔚为一方强国` : e.form === 'modern' ? `${nameAt(e.p, y)}收诸侯之权，厉行集权，崛起为称雄一方的近代大国` : `${nameAt(e.p, y)}四出征伐，广置行省，崛起为雄踞一方的古典帝国`;
                    major = true;
                    break;
                }
                case 'imperialFall':
                    t = nameAt(e.p, y) + (e.why === 'shrink' ? '丧地大半' : '政局板荡，远疆难制') + '，帝国霸权旁落';
                    major = true;
                    break;
                case 'subjugate':
                    t = `${nameAt(e.q, Math.max(PPol[e.q].born, y - 1))}慑于${nameAt(e.p, y)}兵威，举国内附，并入其版图`;
                    major = PPol[e.q].peakN >= 3;
                    break;
                case 'apoikia':
                    t = `${nameAt(e.q, y)}移民渡海，于蛮荒海岸${e.city >= 0 ? '筑' + cityNamePol(e.city) + '，' : ''}立殖民城邦${nameAt(e.p, y)}`;
                    major = false;
                    break;
                case 'hegemony': {
                    const cn = (e.sc || []).map((c: any) => cultName(c).replace(/文明$/, '')), sw = cn.length <= 2 ? cn.join('、') : cn.slice(0, 2).join('、') + '等';
                    t = `${nameAt(e.p, y)}混一${sw}诸邦，疆土广及 ${e.n} 地，成古典时代的大一统帝国`;
                    major = true;
                    break;
                }
                case 'restoreOrder':
                    if (PPol[e.p].died === y) break;
                    t = nameAt(e.p, y) + (e.why === 'unity' ? '诸地虽有离心而未致分裂，政局渐趋安定' : '廷议整饬朝政，内争暂息');
                    major = big(e.p);
                    break;
                case 'decay':
                    t = nameAt(e.p, Math.max(PPol[e.p].born, y - 1)) + (({ succession: '嗣位之争不决，政局动荡', over: '疆域过广，鞭长莫及，地方离心日甚', war: '连年丧师，国力虚耗，人心浮动', foreign: '境内异族居半，各怀异志，国本动摇', lag: '墨守旧制，见绌于邻邦，朝野失望', court: '朝政紊乱，权臣当道，内争不休' } as any)[e.why] || '国势中衰');
                    major = big(e.p);
                    break;
                case 'defeat':
                    t = `${nameAt(e.q, Math.max(PPol[e.q].born, y - 1))}为${nameAt(e.p, y)}所败，丧 ${e.n} 地`;
                    major = big(e.q) && e.n >= 5;
                    break;
                case 'perish':
                    t = `${nameAt(e.p, Math.max(PPol[e.p].born, y - 1))}尽失疆土，社稷遂亡`;
                    major = big(e.p);
                    break;
                case 'capital':
                    if (e.city < 0)
                        break;
                    {
                        const nm = nameAt(e.p, y), cn = cityNamePol(e.city);
                        t = e.why === 'final' || e.why === 'found' ? `${nm}定都${cn}` : e.why === 'center' ? `${nm}自${cityNamePol(e.move.fromCity)}迁都${cn}，距核心辖区的平均行程由${e.move.before}日缩至${e.move.after}日` : e.why === 'exclave' ? `${nm}旧都与本土隔绝，乃迁都${cn}` : e.why === 'sack' ? `${nm}都城陷落，乃徙都${cn}` : e.why === 'split' ? `${nm}分裂之后，迁都${cn}` : e.why === 'dynasty' ? `${nm}鼎革，新朝迁都${cn}` : `${nm}迁都${cn}`;
                    }
                    major = e.why === 'center' && big(e.p);
                    break;
                case 'settle':
                    t = `${nameAt(e.p, y - 1)}入主农耕之地，徙都${cityNamePol(e.city)}，改建定居王朝，号${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'sedent':
                    t = `${nameAt(e.p, y - 1)}弃游牧，筑城定居，改建定居王朝，号${nameAt(e.p, y)}`;
                    major = big(e.p);
                    break;
                case 'idea':
                    t = `${cityNamePol(e.city) || (owner0(e.r, y) >= 0 ? nameAt(owner0(e.r, y), y) : '某地')}兴起「${D.IDEAS[e.k].name}」思潮：${D.IDEAS[e.k].desc}`;
                    major = true;
                    break;
                case 'adopt':
                    t = `${nameAt(e.p, y)}接纳「${D.IDEAS[e.k].name}」思潮${D.IDEAS[e.k].id === 'navigation' ? '，自此可远涉重洋' : ''}`;
                    major = D.IDEAS[e.k].id === 'navigation';
                    break;
                case 'schism':
                    t = `${nameAt(e.p, y)}改奉${RELS[e.g].name}，与${RELS[e.f].name}分道扬镳`;
                    major = true;
                    break;
                case 'heresy': {
                    const here = cityNamePol(bigCity(e.r, y)) || (e.q !== undefined ? nameAt(e.q, y) + '境内' : '某地');
                    t = `${here}有${RELS[e.pf].name}异端${RELS[e.f].name}兴起：${heresyDiffText(RELS[e.f])}` + (e.p !== undefined ? `；${nameAt(e.p, y)}之君皈依，立为国教` : '');
                    major = e.p !== undefined;
                    break;
                }
                case 'heresyEnd':
                    t = `异端${RELS[e.f].name}${e.sup ? '为' + RELS[e.pf].name + '所镇压，' : ''}信众星散，遂告湮灭`;
                    major = false;
                    break;
                case 'heresyRevive':
                    t = `久已沉寂的${RELS[e.f].name}复燃于民间`;
                    major = false;
                    break;
                case 'faithEnd':
                    t = `${RELS[e.f].name}末代信众尽皆改宗，其教遂绝`;
                    major = true;
                    break;
                case 'heresyMajor':
                    t = `${RELS[e.f].name}信众已逾母教${RELS[e.pf].name}，由异端蔚为大宗`;
                    major = true;
                    break;
                case 'theocracy':
                    t = `${nameAt(e.p, y - 1)}祭司秉政，以${relName(e.f)}立国，政教合一，改号${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'nwDisperse':
                    t = `${nameAt(e.p, Math.max(PPol[e.p].born, y - 1))}诸部离散，各还自治`;
                    major = false;
                    break;
                case 'tribalFree':
                    t = `${nameAt(e.p, y)}失驭边地 ${e.n} 处，当地部族复归松散自治`;
                    major = e.n >= 3;
                    break;
                case 'secede':
                    t = `${nameAt(e.p, y)}脱离${nameAt(e.q, Math.min(y - 1, PPol[e.q].peakYear))}，自立一国`;
                    major = true;
                    break;
                case 'rise':
                    t = `${nameAt(e.p, y)}立国`;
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
                    t = `${PV[e.pv].name}割据自立，建号${nameAt(e.p, y)}`;
                    major = PV[e.pv].n >= 3 || big(e.q);
                    break;
                case 'provSplit':
                    t = e.pop ? `${PV[e.pv].name}人丁繁盛，${nameAt(e.p, y)}析其地置${PV[e.nv].name}` : `${nameAt(e.p, y)}析${PV[e.pv].name}之地，别置${PV[e.nv].name}`;
                    major = false;
                    break;
                case 'provRedraw': {
                    const L = (a: any) => a.slice(0, 3).map((v: any) => PV[v].name).join('、') + (a.length > 3 ? `等 ${a.length} 省` : '');
                    t = `${nameAt(e.p, y)}重划疆理：撤${L(e.olds)}，改置${L(e.news)}`;
                    major = false;
                    break;
                }
                case 'reform':
                    t = `${nameAt(e.p, y)}改行新制，析全国为 ${e.n} 省`;
                    major = false;
                    break;
                case 'disaster': {
                    if (geoPol) {
                        const dk: DisasterKind = e.dk;
                        t = (e.p >= 0 ? nameAt(e.p, y) : '') + disasterWordsPol[dk] + '，凡 ' + e.n + ' 地被灾' + toll(e.dead);
                        if (e.protection?.length) {
                            const protectedAreas: readonly DisasterProtection[] = e.protection;
                            const works = [...new Set(protectedAreas.flatMap(a => a.protos))];
                            const names = works.map(id => G.DataWorks.BY_ID[id].name).join('、');
                            const reductions = protectedAreas.map(a => Math.round(a.reduction * 100));
                            const min = Math.min(...reductions), max = Math.max(...reductions);
                            const percent = min === max ? min + '%' : min + '% 至 ' + max + '%';
                            t += '。赖' + names + '之护，' + protectedAreas.length + ' 地直接灾损减轻 ' + percent;
                        }
                        if (e.volcanicWinter) t += '。是岁遂成火山冬，夏雪，霜杀百谷';
                    } else {
                        const name: Record<string, string> = { drought: '大旱', flood: '大水', locust: '蝗灾', famine: '饥荒' };
                        t = `${name[e.kind2 || e.dk] || '饥荒'}${e.p >= 0 ? '席卷' + nameAt(e.p, y) : ''}，${e.n} 地颗粒无收${toll(e.dead, '饿殍')}`;
                    }
                    major = e.dead >= 5e5 || !!e.volcanicWinter;
                    break;
                }
                case 'workStart':
                case 'workSeg':
                case 'workDone':
                case 'workDecay':
                case 'workAbandon':
                case 'workRepair':
                case 'workBreach': {
                    const pn = (G.DataWorks && G.DataWorks.BY_ID[e.proto] && G.DataWorks.BY_ID[e.proto].name) || '重大工程';
                    const sn = e.p >= 0 ? nameAt(e.p, y) : '当地';
                    const verbs: Record<string, string> = { workStart: `兴役修筑${pn}`, workSeg: `续修${pn}新段`, workDone: `经年大工「${pn}」告竣启用`, workDecay: `境内${pn}年久失修，渐就颓圮`, workAbandon: `境内${pn}渐遭废弃`, workRepair: `发帑重修${pn}，复其旧观`, workBreach: `失修之${pn}遇大水决口，殃及四邻` };
                    const verb = verbs[e.kind];
                    t = sn + (geoPol && e.kind === 'workBreach' && e.dk !== 'flood' ? pn + '为海潮冲决，沿岸田庐尽没' : verb);
                    major = e.kind === 'workDone' || e.kind === 'workBreach';
                    break;
                }
                case 'depop': {
                    const c = e.c || [], war = (c[0] || 0) + (c[1] || 0);
                    const causes: [number, string][] = [[war, '战乱'], [c[2] || 0, '饥荒'], [c[3] || 0, '瘟疫'], [c[4] || 0, '民变'], [c[5] || 0, '迫害'], [c[6] || 0, '种族灭绝'], [c[7] || 0, '魔灾']];
                    if (geoPol) causes.push([c[8] || 0,'灾异']);
                    const parts = causes.sort((a, b) => b[0] - a[0]).filter((x, _i, L) => x[0] >= 1000 && x[0] >= 0.2 * L[0][0]);
                    const phrases: Record<string, string> = { 战乱: '兵连祸结', 饥荒: '饥馑荐臻', 瘟疫: '疫疠流行', 民变: '民变蜂起', 迫害: '官府虐害百姓', 种族灭绝: '种族屠戮横行', 魔灾: '魔灾肆虐', 灾异: '灾异迭至' };
                    const why = parts.length ? parts.slice(0, 2).map(x => phrases[x[1]]).join('，') : '户口耗减';
                    t = `${nameAt(e.p, y)}${why}，${e.span} 年间户口由 ${fmtHeadPol(e.a)} 减至 ${fmtHeadPol(e.b)}${parts.length ? `（${parts.map(x => `死于${x[1]}约 ${fmtHeadPol(x[0])}`).join('、')}）` : ''}`;
                    major = big(e.p) && e.a - e.b >= 1e6;
                    break;
                }
                case 'prosper':
                    t = `${nameAt(e.p, y)}承平日久，休养生息，${e.span} 年间户口由 ${fmtHeadPol(e.a)} 增至 ${fmtHeadPol(e.b)}${e.full ? '；田土尽辟，人口已近当世所能养活的极限' : ''}`;
                    major = false;
                    break;
                case 'revolt':
                    t = `${e.famine ? '饥民蜂起，' : ''}${nameAt(e.q, y)}境内爆发${PPol[e.p].rebelName}（${({ peasant: '农民起义', ethnic: '民族起义', religious: '教民起义', loyalist: '遗民起义' } as any)[e.rtype]}，${PPol[e.p].rebelGoal === 'independence' ? '谋求自立' : '志在倾覆朝廷'}）${toll(e.dead)}`;
                    major = PPol[e.p].outcome === 'state' || PPol[e.p].outcome === 'overthrow';
                    break;
                case 'rebelDisperse':
                    t = e.why === 'fall' ? `${nameAt(e.q, y - 1)}既亡，${PPol[e.p].rebelName}失其所攻，部众星散` : `${PPol[e.p].rebelName}久攻不下，渐至瓦解`;
                    major = false;
                    break;
                case 'suppress':
                    t = `${nameAt(e.q, y)}讨平${PPol[e.p].rebelName}`;
                    major = false;
                    break;
                case 'rebelState':
                    t = e.restoreOf >= 0 ? `${PPol[e.p].rebelName}光复故土，${nameAt(e.p, y)}复国` : `${PPol[e.p].rebelName}割据一方，建号${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'overthrow':
                    t = shortAt(e.p, y) === shortAt(e.q, y - 1) && e.restoreOf < 0 ? `${PPol[e.p].rebelName}攻入都城${cityNamePol(e.city)}，${houseAt(e.q, y - 1)}之祚遂终，${houseAt(e.p, y)}入主${nameAt(e.p, y)}` : e.restoreOf >= 0 ? `${PPol[e.p].rebelName}攻入${cityNamePol(e.city)}，${nameAt(e.q, y - 1)}亡，遗民光复旧邦，${nameAt(e.p, y)}复国` : `${PPol[e.p].rebelName}攻入都城${cityNamePol(e.city)}，${nameAt(e.q, y - 1)}亡，${nameAt(e.p, y)}代兴`;
                    t += toll(e.dead, '城中死伤');
                    major = true;
                    break;
                case 'house': {
                    const L = PPol[e.p].houses || [], a = L[e.k - 1], b = L[e.k];
                    if (!a || !b)
                        break;
                    const nm = nameAt(e.p, y);
                    t = e.how === 'coup' ? `${nm}宫廷生变，${a[2]}被废，${b[2]}夺取大位，国号如故` : `${nm}${a[2]}绝嗣，${b[2]}入继大统`;
                    major = big(e.p);
                    break;
                }
                case 'revolution':
                    t = `${nameAt(e.q, y - 1)}革命骤起，旧制倾覆，改建${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'nwLane':
                    t = `${e.p >= 0 ? nameAt(e.p, y) + '的' : ''}${cityNamePol(e.city)}开辟直抵新大陆${cityNamePol(e.city2)}的远洋航线${e.km ? `（约 ${e.km.toLocaleString()} 公里）` : ''}`;
                    break;
                case 'colonyCity':
                    t = `${nameAt(e.p, y)}于新大陆筑起首座殖民${e.port ? '港口' : '城市'}${cityNamePol(e.city)}`;
                    major = true;
                    break;
                case 'discovery':
                    t = `${nameAt(e.p, y)}船队远渡重洋，抵达新大陆，大航海时代由此揭幕`;
                    major = true;
                    break;
                case 'colony':
                    t = `${nameAt(e.p, y)}于新大陆开辟殖民地${e.city >= 0 ? cityNamePol(e.city) : ''}`;
                    major = !!e.first;
                    break;
                case 'independence':
                    t = `${nameAt(e.q, y)}所属新大陆殖民地宣告独立，建立${nameAt(e.p, y)}`;
                    major = true;
                    break;
                case 'pastureFlight': {
                    const to = e.q >= 0 && e.q !== e.p ? nameAt(e.q, y) + '境内' : '邻近水草丰美之地';
                    t = nameAt(e.p, y) + '遭白灾，越冬草料匮乏，牧民 ' + e.population + ' 人驱畜徙往' + to + '就食避荒';
                    break;
                }
                case 'pastureRaid':
                    t = nameAt(e.p, y) + '困于白灾，牧草匮乏，遂发兵抄掠' + nameAt(e.q, y) + '边地以就粮草';
                    break;
                case 'migrate':
                    t = `${cultName(e.c)}部众随${nameAt(e.p, y)}征伐之势徙入新地`;
                    major = big(e.p);
                    break;
                case 'territoryIntegrate':
                    t = `${nameAt(e.p, y)}将境内及沿海 ${e.n} 处无主之地编入版籍`;
                    break;
                case 'frontierAffiliation':
                    t = `边地聚落内附${nameAt(e.p, y)}`;
                    break;
                case 'holyWarStart':
                    t = `${nameAt(e.p, y)}奉${RELS[e.f].name}之名，兴师圣战`;
                    major = true;
                    break;
                case 'holyWarWon':
                    t = `${nameAt(e.p, y)}于圣战所得之地建立宗教政权`;
                    major = true;
                    break;
                case 'holyWarConquest':
                    t = `${nameAt(e.p, y)}圣战告捷，拓地而还`;
                    major = true;
                    break;
                case 'holyWarFail':
                    t = `${nameAt(e.p, y)}所兴圣战因${({ timeout: '久攻未克', supply: '粮饷不继', mobilization: '兵源匮乏', unreachable: '道远不及战期', 'changed-control': '边地易手', 'lost-objective': '所夺要地得而复失' } as any)[e.reason] || '战局生变'}而罢`;
                    major = true;
                    break;
                case 'convert':
                    t = `${nameAt(e.p, Math.max(PPol[e.p].born, y - 1))}立${RELS[e.f] ? RELS[e.f].name : '新宗教'}为国教`;
                    major = big(e.p);
                    break;
            }
            if (t) {
                const details = e.kind === 'revival' ? { trough: e.low, recovered: e.n, priorPeak: e.peak }
                    : e.kind === 'reunionWon' ? { recovered: e.n, formerExtent: e.target }
                    : e.workSegmentId
                    ? { workSegmentId: e.workSegmentId, workSeq: e.workId }
                    : e.kind==='capital' ? {reason:e.why,...e.move}
                    : e.kind.startsWith('alliance')
                    ? { allianceId: e.a, against: alliances[e.a].against, reason: e.why }
                    : { popA: e.a, popB: e.b, reason: e.reason };
                texts.push({ year: y, kind: e.kind, text: t, r: e.r || 0, city: e.city, p: e.p, q: e.q,
                    ...(e.how && (e.kind === 'vassal' || e.kind === 'vassalFree') ? { subjectKind: e.how } : {}),
                    restoreOf: e.kind === 'restore' ? e.q : e.restoreOf, war: e.war, religion: e.f, religion2: e.kind === 'schism' ? e.g : e.pf,
                    regions: e.regions, kids: e.kids, pv: e.pv, nv: e.nv, pvs: e.olds ? e.olds.concat(e.news) : undefined,
                    dead: e.dead || undefined, major, ...details,
                    ...(geoPol && e.sourceEventId ? {
                        sourceEventId: e.sourceEventId, sourceYear: e.sourceYear, forageLoss: e.forageLoss,
                        from: e.from, to: e.to, ...(e.campaignId ? { campaignId: e.campaignId } : { population: e.population, occurredAt: y })
                    } : {}),
                    ...(geoPol && e.eventId ? {
                        eventId: e.eventId, dk: e.dk, sourceRegion: e.sourceRegion, affectedRegions: e.affectedRegions,
                        severity: e.severity, regionalSeverity: e.regionalSeverity, occurredAt: e.occurredAt,
                        ...(e.protection?.length ? { protection: e.protection } : {}),
                        ...(e.volcanicWinter ? { volcanicWinter: true } : {})
                    } : {}) });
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
