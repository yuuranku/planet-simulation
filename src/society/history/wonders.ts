/* 奇观后置演绎引擎（1.6.6 · 独立种子 seedWonder，支持单独重摇）
 * 严格落实第三版策划案全部核心机制：
 *   1. 母体 × 原型（69） × 特异词条（47）正交生成，稳定语义 ID（w_xxxxxx）；
 *   2. 珍稀奇观城严选（地球最多 3–5 座，宁缺毋滥，杜绝小城冒充奇观城）；
 *   3. 当世相对国力归一化 + 时代分槽配额 + 同国统同时留存 ≤ 4 座与 150 年冷却；
 *   4. 完整状态机（在建/完好/扩建/受损/修复/改作他用/拆作建材 spolia/废墟/消失/近代考古重现 rediscover）；
 *   5. 奇观-工程伴生套装、奇观谱系（仿建争胜 inspiredBy）、总营造师（大匠）、地震局部灾异记事；
 *   6. 大航海视野版「世界奇观榜」（古典末 / 中世纪末 / 前近代末，大航海接触前旧大陆榜不收录新大陆）；
 *   7. 跨系统去重吸收（帝王陵 / 圣地圣山 / 荒废奇观城）。 */
(function (G: any) {
    'use strict';

    function hash32(str: string) {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 16777619) >>> 0;
        }
        return h >>> 0;
    }
    const hashHex = (str: string) => hash32(str).toString(16).padStart(8, '0').slice(0, 6);

    function mulberry32(a: number) {
        return function () {
            a |= 0; a = (a + 0x6d2b79f5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    const DENSITY_MUL: Record<string, number> = { sparse: 0.62, normal: 1.0, rich: 1.48 };
    const SURVIVAL_MUL: Record<string, number> = { low: 1.45, normal: 1.0, high: 0.55 };
    const MYTH_LEVEL: Record<string, number> = { realistic: 0, legend: 1, fantasy: 2 };

    // 文化建筑圈映射
    function archCultureOf(civLib: any, idx: number) {
        const lib = civLib && civLib[idx];
        const id = (lib && lib.id) || '';
        if (/east|chinese|han|tang|song|ming|jp|japan|korea|sinic|viet/i.test(id)) return 'east';
        if (/arab|persia|islam|ottoman|mideast|egypt|mesopot|desert|silk/i.test(id)) return 'mideast';
        if (/euro|roman|greek|norse|celt|slav|west|medit|latin|gothic/i.test(id)) return 'west';
        const cat = lib && lib.cat;
        if (cat === 'agrarian') return 'east';
        if (cat === 'pastoral') return 'mideast';
        if (cat === 'maritime') return 'west';
        return 'auto';
    }

    // 派生本地风味的总营造师（大匠）姓名
    function makeArchitect(civLib: any, civIdx: number, rnd: () => number) {
        const lib = civLib && civLib[civIdx];
        const titles = ['大匠', '将作大监', '总营造师', '首席石匠', '御前巧匠', '大司工'];
        const title = titles[Math.floor(rnd() * titles.length)];
        const pool = (lib && lib.n && (lib.n.rulers || lib.n.people || lib.n.cities)) || (lib && (lib.rulers || lib.cities)) || [];
        let baseName = '';
        if (pool.length) {
            baseName = String(pool[Math.floor(rnd() * pool.length)]).replace(/(城|镇|市|港|堡|帝国|王国)$/, '');
        }
        if (!baseName) {
            const s1 = ['公输', '鲁', '宇文', '李', '沈', '赫', '阿', '马', '巴', '卡', '苏', '欧'];
            const s2 = ['班', '恺', '春', '诚', '铎', '蒙', '基', '尔', '克', '伦', '达', '明'];
            baseName = s1[Math.floor(rnd() * s1.length)] + s2[Math.floor(rnd() * s2.length)];
        }
        const fates = ['工成之日以功封赏，名垂青史', '倾尽半生心血，落成未几即溘然长逝', '因巧思绝伦被后世匠作奉为祖师', '工程浩大耗资巨万，晚年竟因谏言下狱'];
        return { name: title + ' ' + baseName, note: fates[Math.floor(rnd() * fates.length)] };
    }

    function build(world: any, Hc: any, shortFn: any, soloCount: number) {
        const DW = G.DataWonders;
        if (!DW || !world || !Hc || !Hc.Pol || !Hc.R) return { wonders: [], wonderLists: [], extraEvents: [] };

        const { P, Hy, Cl, Cv, cfg } = world;
        const { R, D, C, Pol } = Hc;
        const W = P.W, H = P.H, elev = P.elev, lake = Hy.lake, qFlow = Hy.q, biome = Cl.biome, Tann = Cl.Tann;
        const nR = R.nR, NN = nR + 1, E = D.E, h = Cv.hist;
        // 历史档以数组下标标识政权。宿主领地、建造者和每次抽签必须使用同一编号。
        const Plist = Pol.polities || [];
        const RELS = (Pol.end && Pol.end.religions) || Cv.religions || [];
        const Rkm = (cfg && cfg.radius) || 6371;
        const wrapX = (x: number) => ((x % W) + W) % W;
        const wrapD = (d: number) => d > W / 2 ? d - W : d < -W / 2 ? d + W : d;
        const km = (ax: number, ay: number, bx: number, by: number) => {
            const la = (0.5 - ay / H) * Math.PI, lb = (0.5 - by / H) * Math.PI;
            const dl = wrapD(bx - ax) * 2 * Math.PI / W;
            const s = Math.sin((lb - la) / 2) ** 2 + Math.cos(la) * Math.cos(lb) * Math.sin(dl / 2) ** 2;
            return 2 * Rkm * Math.asin(Math.sqrt(Math.max(0, Math.min(1, s))));
        };

        // 独立种子 seedWonder（支持单独重摇 poi 而不改历史）
        const baseSeed = ((h && h.seed) || (cfg && cfg.seed) || 1) | 0;
        const rollIdx = (soloCount | 0) || (cfg && cfg.soloRolls && cfg.soloRolls.poi | 0) || 0;
        const seedWonder = (baseSeed ^ 0x574e4452 ^ Math.imul(rollIdx + 1, 0x9e3779b1)) | 0;
        const subRnd = (key: string) => mulberry32(seedWonder ^ hash32(String(key)));

        const startProgram = cfg?.modPrograms?.length ? G.ModManifest.compilePrograms(cfg.modPrograms)['wonders.start'] : null;
        const densityMul = (cfg?.wonderFrequency ?? 1) * (DENSITY_MUL[(cfg && cfg.wonderDensity) || 'normal'] || 1.0);
        const survMul = (cfg?.wonderRetention ?? 1) * (SURVIVAL_MUL[(cfg && cfg.wonderSurvival) || 'normal'] || 1.0);
        const magic = world.M?.settings;
        const locateMagic = magic && G.MagicCivil.region(world);
        const mythLvl = magic ? 3 : MYTH_LEVEL[(cfg && cfg.wonderMyth) || 'legend'] ?? 1;

        const dated = (list: any, y: number) => {
            if (!list || !list.length) return [0, ''];
            let v = list[0];
            for (const row of list) { if (row[0] > y) break; v = row; }
            return v;
        };
        const polityShort = (q: any, y: number) => {
            if (!q) return '';
            if (shortFn) return shortFn(q, y);
            return dated(q.names, y)[1] || q.short || '';
        };
        const cityNameAt = (c: any, y: number) => {
            if (!c) return '';
            if (c.names && c.names.length) return dated(c.names, y)[1] || c.name;
            return c.name || '';
        };
        const stageAt = (r: number, y: number) => {
            if (!r || !D.Y) return 2;
            let s = 0;
            for (let k = 1; k <= 8; k++) if (D.Y[k * NN + r] <= y) s = k; else break;
            return s;
        };
        const hasIdea = (ideaId: string, r: number, y: number) => {
            const ideasList = D.IDEAS || D.ideas;
            if (!r || !ideasList || !D.ideaA) return true;
            const idx = ideasList.findIndex((x: any) => x.id === ideaId);
            if (idx < 0) return true;
            return D.ideaA[idx * NN + r] <= y;
        };
        const ownerAt = (r: number, y: number) => G.HistoryQuery ? G.HistoryQuery.logAt(Pol.own, r, y, 'owner') : -1;
        const relAt = (r: number, y: number) => (Pol.relLog && G.HistoryQuery) ? G.HistoryQuery.logAt(Pol.relLog, r, y, 'val') : -1;

        // 预计算板块边界距离（近似地震易感场）
        const quakePts: any[] = [];
        if (P.bSegs) {
            for (const arr of P.bSegs) {
                for (let k = 0; k < arr.length; k += 24) quakePts.push([arr[k], arr[k + 1]]);
            }
        }
        const quakeFactor = (x: number, y: number) => {
            if (!quakePts.length) return 0.35;
            let bd = 1e9;
            for (let i = 0; i < quakePts.length; i++) {
                const d = km(x, y, quakePts[i][0], quakePts[i][1]);
                if (d < bd) bd = d;
            }
            return bd < 180 ? 1.5 : bd < 450 ? 0.9 : 0.25;
        };

        // 物理地貌标签映射器（确保 69 个原型都有真实物理场判定，杜绝死原型）
        const siteCache = new Map();
        function siteTagsAt(x: number, y: number, cityObj: any) {
            const ix = Math.floor(wrapX(x)), iy = Math.max(1, Math.min(H - 2, Math.floor(y)));
            const key = iy * W + ix + ':' + (cityObj ? cityObj.type || '' : '');
            if (siteCache.has(key)) return siteCache.get(key);
            const tags = new Set();
            const z = elev[iy * W + ix] || 0;
            const bm = biome ? biome[iy * W + ix] : 3;
            const qv = qFlow ? qFlow[iy * W + ix] : 0;
            const qth = Hy.qth || 80;
            let sumN = 0, maxSlope = 0, waterN = 0, lakeN = 0, seaN = 0, shallowWarm = 0;
            for (let dy = -1; dy <= 1; dy++) {
                for (let dx = -1; dx <= 1; dx++) {
                    if (!dx && !dy) continue;
                    const j = Math.max(0, Math.min(H - 1, iy + dy)) * W + wrapX(ix + dx);
                    const zj = elev[j] || 0;
                    sumN += zj;
                    if (Math.abs(z - zj) > maxSlope) maxSlope = Math.abs(z - zj);
                    if (lake[j]) { lakeN++; waterN++; }
                    else if (zj <= 0) {
                        seaN++; waterN++;
                        if (zj > -240 && (!Tann || Tann[j] > 18)) shallowWarm++;
                    }
                }
            }
            const avgN = sumN / 8;
            if (z > 900 || maxSlope > 420) tags.add('highland');
            if (maxSlope > 480) tags.add('cliff');
            if (z - avgN > 240 && avgN < 700) tags.add('isolatedPeak');
            if (z > 0 && z < 450 && maxSlope < 220) tags.add('plain');
            if (qv > qth * 0.28 || (cityObj && cityObj.type === 'river-city')) tags.add('river');
            if (qv > qth * 1.1) { tags.add('riverBig'); tags.add('softAlluvial'); }
            if (seaN > 0 || (cityObj && (cityObj.type === 'port' || cityObj.type === 'island-port'))) { tags.add('coast'); tags.add('water'); }
            if (cityObj && cityObj.type === 'island-port') tags.add('islandPort');
            if (lakeN > 0 || (cityObj && cityObj.type === 'lake-port')) { tags.add('lakeCoast'); tags.add('water'); }
            if (waterN >= 3 || (seaN > 0 && qv > qth * 0.45)) tags.add('lagoon');
            if (shallowWarm >= 2) tags.add('reef');
            if ((Hy.deltas || []).some((dl: any) => km(x, y, dl.x, dl.y) < 130)) { tags.add('delta'); tags.add('softAlluvial'); tags.add('water'); }
            if (bm === 7 || bm === 8) tags.add('arid');
            if (bm === 6 || bm === 9 || (cityObj && cityObj.type === 'oasis')) tags.add('semiArid');
            if (cityObj && cityObj.type === 'oasis') tags.add('oasis');
            if (bm === 3 || bm === 9) tags.add('steppe');
            if (bm === 4 || bm === 5 || bm === 10 || bm === 11) { tags.add('forest'); tags.add('wet'); }
            if (bm === 0 || bm === 1 || bm === 2 || (Tann && Tann[iy * W + ix] < 1)) tags.add('cold');
            if ((tags.has('arid') || tags.has('semiArid')) && (tags.has('cliff') || tags.has('highland'))) tags.add('aridCanyon');
            if (tags.has('river')) tags.add('water');
            if (magic) {
                locateMagic(x, y, tags);
                if (tags.has('magic-rift')) tags.add('riftNear');
                if (cityObj && (cityObj.peakPop >= 20000 || cityObj.tier === 'metropolis' || cityObj.tier === 'city')) tags.add('greatCity');
            }
            siteCache.set(key, tags);
            return tags;
        }

        function siteMatch(proto: any, tags: Set<string>) {
            if (!proto.site) return true;
            if (proto.site.all && proto.site.all.some((t: any) => !tags.has(t))) return false;
            if (proto.site.deny && proto.site.deny.some((t: any) => tags.has(t))) return false;
            if (proto.site.any && proto.site.any.length && !proto.site.any.some((t: any) => tags.has(t))) return false;
            return true;
        }

        // 统计每座城的被攻破次数（地下城 / 高楼泥城 / 天险判断）
        const citySacks = new Map();
        const cityEvents = new Map();
        for (const e of (Pol.events || [])) {
            if ((e.kind === 'sack' || e.kind === 'nomad' || e.kind === 'overthrow') && e.city >= 0) {
                citySacks.set(e.city, (citySacks.get(e.city) || 0) + 1);
                if (!cityEvents.has(e.city)) cityEvents.set(e.city, []);
                cityEvents.get(e.city).push(e);
            }
        }

        // 统计大运河枢纽城（伴生加成水城/大巴扎）
        const canalCitySet = new Set();
        for (const wk of (Cv.works || [])) {
            if (wk.proto !== 'work-grand-canal') continue;
            for (const s of wk.segs) {
                for (const c of C.cities) {
                    if (!c.fort && s.regions.includes(c.r)) canalCitySet.add(c.idx);
                }
            }
        }

        // 计算全局目标配额（地球尺寸约 30–50 座，其中珍稀奇观城严控至 3–5 座、宁缺毋滥）
        const worldScale = Math.max(0.55, Math.min(1.55, nR / 1550));
        const sizeScale = Math.max(0.65, Math.min(1.25, Rkm / 6371));
        const targetTotal = Math.max(18, Math.min(68, Math.round(40 * worldScale * densityMul)));
        const targetWonderCities = Math.max(2, Math.min(5, Math.round(4 * sizeScale * Math.pow(densityMul, 0.45))));

        // 时代分槽软配额：早期青铜 18% · 古典 32% · 中世纪 28% · 前近代与工业 22%
        const eraQuota = [
            Math.max(3, Math.round(targetTotal * 0.18)), // 0: stage 1-3
            Math.max(5, Math.round(targetTotal * 0.32)), // 1: stage 4-5
            Math.max(4, Math.round(targetTotal * 0.28)), // 2: stage 6
            Math.max(4, Math.round(targetTotal * 0.22))  // 3: stage 7-8
        ];
        const eraSlotOf = (s: number) => s <= 3 ? 0 : s <= 5 ? 1 : s === 6 ? 2 : 3;
        const eraUsed = [0, 0, 0, 0];

        const wonders: any[] = [];
        const extraEvents = [];
        const baseCount = Object.create(null);
        const cityWonderCount = new Map();
        const linActiveCount = new Map();
        const linTotalCount = new Map();
        const linLastYear = new Map();
        const occupiedHost = new Set(); // 母体槽位占用防重复
        const protoPlaced = new Map(); // proto -> [{x,y,id,rel,civ,prestige}]
        const usedNames = new Set();

        const pickTraits = (proto: any, tags: any, capacityRel: number, rnd: () => number) => {
            const pool = DW.TRAITS.filter((t: any) => {
                if ((t.myth || 0) > mythLvl) return false;
                if (t.siteReq && !t.siteReq.some((s: any) => tags.has(s))) return false;
                if (t.siteDeny && t.siteDeny.some((s: any) => tags.has(s))) return false;
                if (proto.base === 'city' && (t.cat === 'count' || t.cat === 'site')) return false;
                return true;
            });
            const nMax = capacityRel > 1.3 ? 2 : 1;
            const nWant = rnd() < 0.25 ? 0 : (rnd() < 0.65 ? 1 : nMax);
            const picked = proto.signature ? [DW.TRAIT_BY_ID[proto.signature]] : [];
            for (let k = 0; k < nWant && pool.length; k++) {
                const cand = pool.filter((t: any) => !picked.some((p: any) => p.id === t.id || p.cat === t.cat || (t.deny && t.deny.includes(p.id)) || (p.deny && p.deny.includes(t.id))));
                if (!cand.length) break;
                picked.push(cand[Math.floor(rnd() * cand.length)]);
            }
            return picked;
        };
        const traitLabels = (traits: any) => traits.map((t: any) => ({
            id: t.id, name: magic && t.magicName || t.name, cat: t.cat, color: t.color || null, mat: t.mat || null
        }));

        // 奇观城沿用城名。独立建筑按建造当年的地名和当地建筑称谓命名。
        const makeWonderNames = (proto: any, culture: string, q: any, y: number, cityObj: any, rnd: () => number) => {
            const city = cityObj ? cityNameAt(cityObj, y) : '';
            if (proto.base === 'city') {
                const name = cityObj.name || city;
                return { name, nick: proto.cityForm.nick, alias: city !== name ? [[y, city]] : [] };
            }
            // 保持后续工期、建造者和兴衰推演所用的随机序列。
            rnd();
            rnd();
            const form = proto.forms[culture] || proto.forms.auto;
            const country = polityShort(q, y);
            const state = country.replace(/(部族邦联|部族|帝国|王国|公国|汗国|共和国|城邦|联邦|教国|王朝)$/, '') || country;
            const place = city || state;
            let name = place + form;
            if (usedNames.has(name) && state) name = state + form;
            for (let n = 2; usedNames.has(name); n++) name = place + n + '号' + form;
            usedNames.add(name);
            return { name, nick: form, alias: [] };
        };

        // 推演一座奇观的一生（每 25 年一跳，返回终局状态与日志）
        function simulateLife(w: any, proto: any, traits: any, cityObj: any, startY: number, doneY: number, rnd: () => number) {
            const log: any[] = [[startY, 'build', `${w.builder.country}${w.builder.ruler ? w.builder.ruler : ''}动工兴建`]];
            let state = 'build';
            const r = w.r;
            const qf = quakeFactor(w.x, w.y);
            let warR = proto.risk.war || 1, quakeR = proto.risk.quake || 1, fireR = proto.risk.fire || 1, negR = proto.risk.neglect || 1;
            for (const t of traits) {
                if (t.risk) {
                    if (t.risk.war) warR *= t.risk.war;
                    if (t.risk.quake) quakeR *= t.risk.quake;
                    if (t.risk.fire) fireR *= t.risk.fire;
                    if (t.risk.neglect) negR *= t.risk.neglect;
                }
            }
            const mends = magic && traits.some((t: any) => t.id === 'tr-mend');
            const cityEvs = cityObj ? (cityEvents.get(C.cities.indexOf(cityObj)) || []) : [];
            const initRel = r > 0 ? relAt(r, startY) : -1;
            let curRel = initRel;
            let finished = false;

            for (let y = startY + 25; y <= E; y += 25) {
                const curO = r > 0 ? ownerAt(r, y) : -1;
                const curQ = curO >= 0 ? Plist[curO] : null;

                // 城市荒废 → 奇观随城成为遗址
                if (cityObj && cityObj.lost && cityObj.ruined && y >= cityObj.ruined) {
                    if (state !== 'ruin' && state !== 'lost') {
                        state = 'ruin';
                        const causeStr = cityObj.cause === '被黄沙掩埋' ? '随城没入黄沙，地基犹存地下' : `因城${cityObj.cause || '荒废'}而沦为废墟`;
                        log.push([cityObj.ruined, 'ruin', causeStr]);
                    }
                    break;
                }

                // 推进施工完成或未竟
                if (state === 'build') {
                    const stillSame = curQ && curQ.lin === w.builder.lin;
                    if (y >= doneY) {
                        state = 'whole';
                        finished = true;
                        log.push([Math.min(E, doneY), 'whole', '工程落成，名震四方']);
                    } else if (!stillSame && rnd() < 0.55) {
                        state = 'unfinished';
                        w.done = null;
                        log.push([y, 'unfinished', '国祚倾覆，大工中途辍止而成未竟之构']);
                    }
                    continue;
                }

                // 未竟奇观：若后世强国占有则有机会续建完工
                if (state === 'unfinished') {
                    if (curQ && curQ.peakN >= 8 && rnd() < 0.14) {
                        state = 'whole';
                        finished = true;
                        w.done = y;
                        log.push([y, 'whole', `${polityShort(curQ, y)}承续旧基补建告成，历经两朝方成`]);
                    }
                    continue;
                }

                if (state === 'lost') continue;

                // 大灾变只会波及已落成的魔法建筑。受损后仍能照常修缮。
                if (proto.myth === 3 && magic.era === 3 && state === 'whole' && y >= E*.64 && y-25 < E*.64) {
                    state = rnd() < .18 + .10*magic.danger ? 'ruin' : 'hurt';
                    log.push([y, state, state === 'ruin' ? '大魔潮冲决地基，塔院尽毁' : '大魔潮倒灌，护持建筑的铭文破裂']);
                    continue;
                }
                // 城破战火检查
                const hitEv = cityEvs.find((e: any) => e.year > y - 25 && e.year <= y);
                if (hitEv && (state === 'whole' || state === 'hurt' || state === 'convert')) {
                    const pWar = 0.24 * warR * survMul;
                    if (rnd() < pWar) {
                        if (hitEv.kind === 'nomad' && rnd() < 0.35 && proto.base !== 'city') {
                            state = 'convert';
                            log.push([hitEv.year, 'convert', `${hitEv.text}，入主新朝未予拆毁，改作王庭或他用`]);
                        } else if (state === 'whole' && rnd() < 0.65) {
                            state = 'hurt';
                            log.push([hitEv.year, 'hurt', `${hitEv.text}，兵火波及而残损`]);
                        } else {
                            state = 'ruin';
                            log.push([hitEv.year, 'ruin', `${hitEv.text}，毁于兵燹沦为废墟`]);
                        }
                        continue;
                    }
                }

                // 宗教改宗（针对圣所）
                if (proto.base === 'sanctuary' && r > 0 && (state === 'whole' || state === 'hurt')) {
                    const nr = relAt(r, y);
                    if (nr >= 0 && curRel >= 0 && nr !== curRel) {
                        curRel = nr;
                        const rn = RELS[nr] ? RELS[nr].name : '新教';
                        if (rnd() < 0.62) {
                            state = 'convert';
                            log.push([y, 'convert', `此地改宗${rn}，旧圣所增筑新式塔殿改作${rn}圣堂`]);
                        } else if (rnd() < 0.45 * survMul) {
                            state = 'ruin';
                            log.push([y, 'ruin', `改宗${rn}后旧庙被废拆，唯留石基`]);
                        }
                        continue;
                    }
                }

                // 板块边界地震（同步记入时间线局部灾异，避免叙事割裂）
                if ((state === 'whole' || state === 'hurt') && rnd() < 0.014 * qf * quakeR * survMul) {
                    const severe = rnd() < 0.42;
                    state = severe ? 'ruin' : 'hurt';
                    const txt = severe ? `强烈地动震撼此域，${w.name}倾圮成墟` : `地动波及，${w.name}屋脊廊柱受损`;
                    log.push([y, state, txt]);
                    continue;
                }

                // 火灾与失修
                if (proto.myth === 3 && magic.era === 1 && y > E*.6 && state === 'whole' && rnd() < .022 * negR * survMul) {
                    state = 'hurt';
                    log.push([y,'hurt','魔潮衰退，维系建筑的术式渐次失效']);
                } else if (proto.myth === 3 && magic.era === 2 && y > E*.64 && state === 'hurt' && rnd() < .20) {
                    state = 'whole';
                    log.push([y,'fix','灵脉复苏，工匠循着重现的旧纹修复主体']);
                } else if (state === 'whole' && rnd() < 0.012 * fireR * survMul) {
                    state = 'hurt';
                    log.push([y, 'hurt', '失火焚毁偏殿，主构尚存']);
                } else if (state === 'whole' && (!curQ || curQ.coh < 0.4) && rnd() < 0.032 * negR * survMul) {
                    state = 'hurt';
                    log.push([y, 'hurt', '世乱民凋、岁久失修，渐显颓圮']);
                } else if (state === 'hurt') {
                    if (mends && rnd() < (magic.era === 1 ? .22 : .56)) {
                        state = 'whole';
                        log.push([y, 'fix', '回流池重新蓄满，基石沿裂缝生长，残墙自行合拢']);
                    } else if (curQ && curQ.coh > 0.68 && curQ.peakN >= 6 && rnd() < 0.16) {
                        state = 'whole';
                        log.push([y, 'fix', `${polityShort(curQ, y)}拨帑重修，气象复新`]);
                    } else if (rnd() < 0.04 * negR * survMul) {
                        state = 'ruin';
                        log.push([y, 'ruin', '久圮无力复修，终成断壁残垣']);
                    }
                } else if (state === 'ruin' && y - startY > 800 && rnd() < 0.015 * survMul) {
                    state = 'lost';
                    log.push([y, 'lost', '历经沧桑风蚀与取石拆迁，地面遗迹湮灭，唯存于古籍传说']);
                }
            }

            if (state === 'build' && doneY <= E) {
                state = 'whole'; finished = true;
                log.push([doneY, 'whole', '工程落成，名震四方']);
            }

            // 近代考古重现（阶段 7–8 接纳经院或启蒙后，对早期埋没废墟或传说遗址发掘重现）
            if ((state === 'ruin' || state === 'lost') && E >= 4450 && startY < E - 600 && r > 0 && (hasIdea('academy', r, E) || hasIdea('enlight', r, E)) && rnd() < 0.32) {
                const first = Math.max(4460, Math.floor(log.at(-1)![0]) + 1);
                const last = Math.floor(E - 5);
                if (first > last) return { now: state, log, finished };
                const discY = Math.min(last, Math.max(first, Math.round(E - 180 + rnd() * 165)));
                const curO = ownerAt(r, discY);
                const discState = curO >= 0 ? polityShort(Plist[curO], discY) : '当地';
                log.push([discY, 'rediscover', `${discState}博物学者于沙砾草莽之下发掘残基铭文，始考定即史载之${w.name}`]);
                if (state === 'lost') state = 'ruin';
            }

            return { now: state, log, finished };
        }

        // 拼装五段式史诗文案 + 默认传说档民间传说句
        function buildLegend(w: any, proto: any, traits: any, motiveText: string, spoliaNames: any, inspiredName: any) {
            const rnd = subRnd(w.id + ':text');
            const p1 = proto.base === 'city'
                ? `${w.builder.country}治下，${w.name}凭借得天独厚的形胜与繁盛商旅，逐渐长成名扬天下的「${w.nick}」（${proto.core}）。`
                : `${w.builder.country}${w.builder.ruler ? w.builder.ruler : ''}在${motiveText}之际，命${w.builder.architect.name}主持兴建${w.name}。`;
            const p2 = proto.base === 'city'
                ? `至${G.HistoryDate.label(w.start)}气象已成，城郭形制迥异寻常。`
                : `前后征发民夫约 ${w.labor} 万人，历时 ${w.done ? Math.max(4, Math.round(w.done - w.start)) : Math.max(8, Math.round((proto.size.w[0] || 80) * 0.25))} 年${w.done ? '告成' : w.now === 'build' ? '至今仍在兴筑' : '而中途未竟'}。`;
            const trNames = traits.map((t: { name: string }) => t.name).join('、');
            const p3 = proto.base === 'city'
                ? (trNames ? `此城尤以${trNames}著称于世。` : '')
                : `其主体广约 ${w.size.w} 米、高约 ${w.size.h} 米${trNames ? `，兼备${trNames}之绝艺` : ''}。`;
            const extraLore = proto.myth === 3 ? [proto.core+'。'] : [];
            if (inspiredName) extraLore.push(`时人皆称此构慕「${inspiredName}」之宏丽而作，欲与争胜千秋。`);
            if (spoliaNames && spoliaNames.length) extraLore.push(`其基石与雕饰颇有取自旧废「${spoliaNames[0]}」之遗构者，古今一脉相承。`);
            const logSummary = w.log.slice(1).filter((x: [number, string, string]) => x[1] !== 'whole').slice(-2).map((x: [number, string, string]) => `${G.HistoryDate.shortLabel(x[0])}，${x[2]}`).join('；');
            const p4 = logSummary ? `沧桑沿革：${logSummary}。` : '';
            const stateLabels: Record<string, string> = { build: '至今仍在宏大兴筑之中', whole: '至今屹立完好，犹可窥当年盛景', hurt: '虽历劫残损，雄浑气韵犹存', convert: '虽已改作他用，古构风骨仍在', unfinished: '虽为未竟之构，宏伟台基仍令观者动容', ruin: '如今已成沧桑废墟，唯余断垣台基供人凭吊', lost: '地面遗构已湮灭无踪，唯余古籍舆图中的模糊方位' };
            const stateLabel = stateLabels[w.now] || '';
            const p5 = stateLabel ? `今日现状：${stateLabel}。` : '';

            // 传说档（默认 mythLvl >= 1）附 1 句《水经注》式民间传说
            let mythSentence = '';
            if (mythLvl >= 1) {
                const lKeys = (proto.legend || []).filter((k: any) => DW.LEGENDS[k]);
                const craftLore = traits.find((t: any) => t.lore);
                if (craftLore && rnd() < 0.5) mythSentence = `民间志异：${craftLore.lore}。`;
                else if (lKeys.length) mythSentence = DW.LEGENDS[lKeys[Math.floor(rnd() * lKeys.length)]];
            }
            return [p1, p2, p3, ...extraLore, p4, p5, mythSentence].filter(Boolean).join('');
        }

        // ==================== 阶段 A：严选珍稀奇观城（地球最多 3–5 座，宁缺毋滥） ====================
        {
            const cityProtos = DW.PROTOS.filter((p: any) => p.base === 'city' && (p.myth || 0) <= mythLvl);
            // 视觉反差权重：强烈优先白城/金城、正圆双郭圆城、穿城水城/湖心城、高楼泥城、地下城、千寺之城，压低平庸方城
            const VISUAL_WEIGHT: Record<string,number> = {
                'city-gleam': 1.75, 'city-round': 1.70, 'city-canal': 1.75, 'city-lake': 1.70,
                'city-mudtower': 1.65, 'city-under': 1.75, 'city-temples': 1.65,
                'city-cliff': 1.50, 'city-reef': 1.50, 'city-peak': 1.35,
                'city-floating': 1.80, 'city-planned': 0.55
            };
            const cityPopOf = (c: any) => {
                const live = (c.idx >= 0 && Cv.cities && Cv.cities[c.idx]) ? (Cv.cities[c.idx].pop || 0) : 0;
                return Math.max(c.peakPop || 0, c.final || 0, live);
            };
            // 预扫描历史上曾作为首都 / 帝国都城的城市集合
            const capCitySet = new Set();
            const empireCapCitySet = new Set();
            for (const pq of Plist) {
                if (!pq || pq.rtype || !pq.caps || !pq.caps.length) continue;
                const wasEmpire = !!(pq.emp && pq.emp.length > 0);
                for (const cp of pq.caps) {
                    if (cp && cp[1] >= 0) {
                        if (pq.peakN >= 4) capCitySet.add(cp[1]);
                        if (wasEmpire) empireCapCitySet.add(cp[1]);
                    }
                }
            }

            const allCities = C.cities
                .map((c: any, idx: any) => ({ c, idx, pop: (c && !c.fort && c.r > 0) ? cityPopOf(c) : 0 }))
                .filter((x: any) => x.c && !x.c.fort && x.c.r > 0 && x.pop > 0);
            allCities.sort((a: any, b: any) => b.pop - a.pop);

            const nAll = allCities.length;
            const worldTopPop = nAll ? allCities[0].pop : 0;
            // 小世界按星球表面积与世界实际大都会体量等比缩放，但常规门槛绝不低于 60,000
            const radiusAreaScale = Math.max(0.45, Math.min(1.2, (Rkm / 6371) ** 2));
            const popScale = Math.min(1.0, Math.max(0.5, worldTopPop / 260000));
            const effectiveScale = Math.min(radiusAreaScale, popScale);
            const normalPopFloor = Math.max(60000, Math.round(120000 * effectiveScale));
            const extremePopFloor = 50000;

            const cityCands = [];
            for (let rankIdx = 0; rankIdx < nAll; rankIdx++) {
                const { c, idx, pop } = allCities[rankIdx];
                // 即使是最宽松的绝地奇观城也绝不低于 50,000 人
                if (pop < extremePopFloor) break;
                const rankFrac = (rankIdx + 1) / Math.max(1, nAll);
                if (rankFrac > 0.05 && rankIdx >= 24) break;

                const tags = siteTagsAt(c.x, c.y, c);
                const sacks = citySacks.get(idx) || 0;
                const liveCity = c.idx >= 0 && Cv.cities && Cv.cities[c.idx] ? Cv.cities[c.idx] : null;
                const liveCountry = (liveCity && liveCity.country >= 0 && Cv.countries) ? Cv.countries[liveCity.country] : null;
                const isHoly = !!(liveCity && liveCity.holy && liveCity.holy.length);
                const popFrac = worldTopPop > 0 ? pop / worldTopPop : 0;
                const yRef = Math.min(E, Math.max(c.founded + 60, c.ruined ? c.ruined - 120 : (c.peakYear || Math.round(E * 0.78))));
                const stg = stageAt(c.r, yRef);
                const o = ownerAt(c.r, yRef);
                const qObj = o >= 0 ? Plist[o] : null;
                const civKey = qObj && D.civType ? (D.civType[qObj.civ] || 'agrarian') : 'agrarian';
                const isLiveCap = !!(liveCity && liveCity.capital !== undefined);
                const isCap = isLiveCap || capCitySet.has(idx) || !!(qObj && qObj.caps && qObj.caps.some((cp: any) => cp[1] === idx));
                const isEmpireCap =
                    (isLiveCap && !!(liveCountry && (liveCountry.form === 'empire' || liveCountry.imperial)))
                    || empireCapCitySet.has(idx)
                    || !!(qObj && qObj.emp && qObj.emp.length > 0 && qObj.caps && qObj.caps.some((cp: any) => cp[1] === idx));

                const matches = [];
                for (const p of cityProtos) {
                    if (stg < p.stage[0] || stg > p.stage[1]) continue;
                    if (!siteMatch(p, tags)) continue;
                    // 仅邻近内陆湖泊的低地也会带有 lagoon 标签，缺少河海出口时不能建水城。
                    if (p.id === 'city-canal' && !tags.has('coast') && !tags.has('river')) continue;
                    if (magic && p.id === 'city-floating' && !tags.has('magic-isle')) continue;
                    const cond = p.cityCond || {};

                    // 1. 人口硬门槛校验（常规 / 绝地 / 绝对超级大都会）
                    if (cond.minPopAbs) {
                        if (pop < cond.minPopAbs) continue;
                    } else if (cond.extreme) {
                        if (pop < Math.max(extremePopFloor, cond.minPop || extremePopFloor)) continue;
                    } else {
                        const protoFloor = cond.minPop ? Math.max(60000, Math.round(cond.minPop * effectiveScale)) : normalPopFloor;
                        if (pop < Math.max(normalPopFloor, protoFloor)) continue;
                    }

                    // 2. 全球排名硬门槛（前 2% / 前 3 等）
                    if (cond.topRank && rankIdx >= cond.topRank) continue;
                    const maxRankFrac = cond.popRank || 0.02;
                    const maxRankIdx = Math.max(cond.extreme ? 20 : 12, Math.ceil(nAll * maxRankFrac));
                    if (rankFrac > maxRankFrac && rankIdx >= maxRankIdx) continue;

                    // 3. 战乱、奇险、圣城、都城、帝国都城硬门槛
                    if (cond.sackedMin && sacks < cond.sackedMin) continue;
                    if (cond.extremeSite && !cond.extremeSite.some((t: any) => tags.has(t))) continue;
                    if (cond.holy && !isHoly) continue;
                    if (cond.capital && !isCap) continue;
                    if (cond.empire && !isEmpireCap) continue;

                    const visW = VISUAL_WEIGHT[p.id] || 1.0;
                    let sc = (0.55 + popFrac * 2.4) * (p.civ[civKey] || 1.0) * visW;
                    if (p.id === 'city-canal' && canalCitySet.has(c.idx)) sc *= 1.5;
                    if (p.id === 'city-under' && sacks >= 3) sc *= 1.25;
                    if (isCap && p.id !== 'city-planned') sc *= 1.15;
                    if (isHoly) sc *= 1.15;
                    matches.push({ proto: p, sc });
                }

                if (matches.length) {
                    matches.sort((a: any, b: any) => b.sc - a.sc);
                    cityCands.push({ c, idx, pop, rankIdx, matches, bestSc: matches[0].sc, yRef, o, qObj, tags });
                }
            }

            cityCands.sort((a: any, b: any) => b.bestSc - a.bestSc);
            let wcCount = 0;
            for (const cand of cityCands) {
                if (wcCount >= targetWonderCities) break;
                const { c, idx, matches, yRef, o, qObj, tags } = cand;
                // 间距防扎堆（地球尺寸均匀分布于各大洲）
                if (wonders.some((w: any) => w.base === 'city' && km(w.x, w.y, c.x, c.y) < 1100)) continue;
                // 同原型全球仅选 1 座，确保每座奇观城视觉风貌独一无二、绝不撞脸
                const pickedMatch = matches.find((m: any) => (protoPlaced.get(m.proto.id) || []).length === 0);
                if (!pickedMatch) continue;
                const proto = pickedMatch.proto;
                const same = protoPlaced.get(proto.id) || [];
                const rnd = subRnd(`wc:${proto.id}:${idx}`);
                const culture = archCultureOf(h && h.civLib, qObj ? qObj.civ : 0);
                const traits = pickTraits(proto, tags, 1.2, rnd);

                // 白城 / 金城分色：抽中鎏金词条或 38% 概率呈现鎏金金城，其余为汉白玉白城
                const cityForm = proto.cityForm ? Object.assign({}, proto.cityForm) : null;
                if (proto.id === 'city-gleam' && cityForm) {
                    const isGold = traits.some((t: any) => t.id === 'tr-gold') || rnd() < 0.38;
                    cityForm.nick = isGold ? '金城' : '白城';
                }
                const effProto = cityForm ? Object.assign({}, proto, { cityForm }) : proto;
                const nm = makeWonderNames(effProto, culture, qObj, yRef, c, rnd);
                const wid = 'w_' + hashHex(`${proto.id}:city:${idx}:${yRef}`);
                const w: any = {
                    id: wid, proto: proto.id, base: 'city', core: proto.core,
                    traits: traitLabels(traits),
                    host: { kind: 'city', ref: c.idx >= 0 ? c.idx : idx },
                    name: nm.name, nick: nm.nick, alias: nm.alias,
                    x: c.x, y: c.y, r: c.r, city: c.lost ? -1 : c.idx, cityAt: [[c.founded, c.idx]],
                    culture, form: nm.nick, bp: proto.bp, cityForm,
                    builder: {
                        p: o >= 0 ? o : -1, q: o >= 0 ? o : -1, lin: qObj ? qObj.lin : -1,
                        country: polityShort(qObj, yRef) || '古邦',
                        ruler: qObj?.rulers?.length ? dated(qObj.rulers, yRef)[1] : '',
                        architect: makeArchitect(h && h.civLib, qObj ? qObj.civ : 0, rnd)
                    },
                    start: yRef, done: yRef, size: { w: 0, d: 0, h: 0 }, labor: 0, mat: 'stone',
                    log: [], now: c.lost ? 'ruin' : 'whole', legend: '',
                    spolia: [], inspiredBy: null, companionWorks: [], vague: 0,
                    prestige: 86 + Math.round(Math.min(13, pickedMatch.sc * 2.5))
                };
                if (c.lost) {
                    w.log = [[yRef, 'whole', `盛极一时，闻名天下为「${nm.nick}」`], [c.ruined || E, 'ruin', `因城${c.cause || '荒废'}而化为古城遗址`]];
                    w.now = 'ruin';
                    // 吸收原古城遗址，避免同点重画
                    if (Array.isArray(Cv.heritage)) {
                        for (const hi of Cv.heritage) {
                            if (hi && (hi.kind === 'ruin' || hi.kind === 'capital') && km(hi.x, hi.y, c.x, c.y) < 35) {
                                hi.absorbedBy = wid;
                            }
                        }
                    }
                } else {
                    w.log = [[yRef, 'whole', `气象蔚然大观，天下共誉「${nm.nick}」`]];
                    // 伴生跨湖堤道（湖心城必伴生）
                    if (proto.companionWork && G.HistoryWorksGeo && c.idx >= 0 && Cv.cities[c.idx]) {
                        const mw = G.HistoryWorksGeo.createMicroWork(world, proto.companionWork, c, w.builder, yRef, 'active');
                        if (mw) { (Cv.works = Cv.works || []).push(mw); w.companionWorks.push(mw.id); }
                    }
                }
                w.legend = buildLegend(w, proto, traits, '商旅云集与王业勃兴', [], null);
                wonders.push(w);
                baseCount.city = (baseCount.city || 0) + 1;
                if (c.idx >= 0) cityWonderCount.set(c.idx, (cityWonderCount.get(c.idx) || 0) + 1);
                occupiedHost.add(`city:${idx}`);
                same.push({ x: w.x, y: w.y, id: w.id, rel: -1, civ: qObj ? qObj.civ : -1, prestige: w.prestige });
                protoPlaced.set(proto.id, same);
                eraUsed[eraSlotOf(stageAt(c.r, yRef))]++;
                wcCount++;
            }
        }

        // ==================== 阶段 B：扫描历史动机时刻 + 相对国力归一化生成单体奇观 ====================
        // 计算每个年代（每 200 年一档）的当世大国平均疆域，作相对国力归一化基准
        const avgSizeByEra = new Map();
        for (let bucket = 0; bucket <= E + 200; bucket += 200) {
            const aliveQ = Plist.filter((q: any) => q && !q.rtype && q.born <= bucket && (q.died == null || q.died >= bucket) && q.peakN >= 2);
            const avgN = aliveQ.length ? aliveQ.reduce((s: any, q: any) => s + q.peakN, 0) / aliveQ.length : 8;
            avgSizeByEra.set(bucket, Math.max(4, avgN));
        }

        // 收集候选动机时刻
        const moments = [];
        const MOTIVE_LABEL: any = {
            prosper: '盛世太平', hegemony: '称霸一方', imperium: '称帝建制', unify: '一统天下',
            holyWarWon: '圣战大胜', holyWarConquest: '圣战拓土', theocracy: '政教合一',
            capital: '迁都定鼎', founder: '开国之君驾崩', religion: '圣教兴盛', frontier: '边塞克敌', early: '部族盟会祭天'
        };

        for (const e of (Pol.events || [])) {
            if (!e || !MOTIVE_LABEL[e.kind] || e.p == null || !Plist[e.p]) continue;
            const q = Plist[e.p];
            if (q.rtype || q.peakN < 2) continue;
            moments.push({ y: e.year, q, motive: e.kind, r: e.r || (q.caps?.[0]?.[2]) || 0 });
        }
        // 补充开国之君、盛世大国与早期城邦/部落的动机时刻（保证青铜与早期不空白）
        for (const q of Plist) {
            if (!q || q.rtype || !q.caps || !q.caps.length) continue;
            if (q.peakN >= 3 && q.rulers && q.rulers.length) {
                const fy = Math.min(E - 20, q.rulers[0][0] + 22);
                moments.push({ y: fy, q, motive: 'founder', r: q.caps[0][2] });
            }
            if (q.born < 2200 && q.peakN >= 2) {
                moments.push({ y: Math.min(E - 30, q.born + 35), q, motive: 'early', r: q.caps[0][2] });
            }
            if (q.peakN >= 8) {
                const midY = Math.min(E - 30, Math.round(q.born + ((q.died ?? E) - q.born) * 0.45));
                moments.push({ y: midY, q, motive: 'prosper', r: dated(q.caps, midY)[2] || q.caps[0][2] });
            }
        }
        // 伴生源：长城关口与防波堤
        for (const fort of (Cv.forts || [])) {
            if (fort && fort.isWallPass && fort.region > 0) {
                const o = ownerAt(fort.region, Math.min(E, fort.year + 60));
                if (o >= 0 && Plist[o]) moments.push({ y: Math.min(E - 15, fort.year + 50), q: Plist[o], motive: 'frontier', r: fort.region, fortRef: fort });
            }
        }
        moments.sort((a: any, b: any) => a.y - b.y);

        const monoProtos = DW.PROTOS.filter((p: any) => p.base !== 'city' && (p.myth || 0) <= mythLvl);
        const maxBaseAllowed = Math.max(4, Math.ceil(targetTotal * 0.28));

        for (const m of moments) {
            if (wonders.length >= targetTotal) break;
            const { y, q, motive } = m;
            if (y < 200 || y > E - 12 || y < q.born || (q.died != null && y >= q.died)) continue;
            const capEntry = dated(q.caps, y);
            const capCityIdx = capEntry && capEntry[1] >= 0 ? capEntry[1] : -1;
            const capR = (capEntry && capEntry[2]) || m.r || 1;
            const stg = stageAt(capR, y);
            const slot = eraSlotOf(stg);
            if (eraUsed[slot] >= eraQuota[slot] + 2) continue;

            // 同国统冷却（150 年）与动态同时留存 ≤ 4 座
            const lin = q.lin, polityId = Plist.indexOf(q);
            if ((linTotalCount.get(lin) || 0) >= 7) continue;
            if ((linActiveCount.get(lin) || 0) >= 4) continue;
            if (y - (linLastYear.get(lin) || -1e6) < 130) continue;

            // 相对国力归一化
            const bucket = Math.round(y / 200) * 200;
            const avgN = avgSizeByEra.get(bucket) || 8;
            const relPow = Math.pow(Math.max(1, q.peakN) / avgN, 0.55);
            const rnd = subRnd(`m:${polityId}:${y}:${motive}`);

            // 掷骰（密度 × 相对国力）
            const pRoll = Math.min(0.45, 0.085 * densityMul * Math.max(0.55, Math.min(2.2, relPow)));
            const chance = startProgram ? Math.max(0, Math.min(1,startProgram(pRoll,y,relPow,densityMul))) : pRoll;
            if (rnd() > chance) continue;

            const civKey = (D.civType && D.civType[q.civ]) || 'agrarian';
            const rFaithIdx = relAt(capR, y);
            const relObj = rFaithIdx >= 0 ? RELS[rFaithIdx] : null;
            const faithType = (relObj && relObj.type) || '';

            // 只考察开工当年已存在的城镇、港口与要塞。
            const exists = (c: any) => c && !c.fort && c.founded <= y && !(c.ruined && y >= c.ruined);
            const capCity = exists(C.cities[capCityIdx]) ? C.cities[capCityIdx] : null;
            const towns = C.cities.filter((c: any) => exists(c) && c.r > 0 && ownerAt(c.r, y) === polityId);
            const ports = towns.filter((c: any) => ['port', 'island-port', 'lake-port'].includes(c.type));
            const forts = (Cv.forts || []).filter((f: any) => f && f.region > 0 && f.year <= y && ownerAt(f.region, y) === polityId);
            const preferred = forts.indexOf(m.fortRef);
            if (preferred > 0) forts.unshift(...forts.splice(preferred, 1));

            // 为每个兼容原型打分
            const cands = [];
            for (const proto of monoProtos) {
                if ((baseCount[proto.base] || 0) >= maxBaseAllowed) continue;
                if (stg < proto.stage[0] || stg > proto.stage[1]) continue;
                if (proto.ideas && proto.ideas.some((id: any) => !hasIdea(id, capR, y))) continue;
                const motW = (proto.motive && proto.motive[motive]) || 0.35;
                if (motW < 0.35) continue;

                // 依据母体确定落点
                let hostKind = 'city', hostRef = -1, hx = R.cx[capR], hy = R.cy[capR], hr = capR, hostCity = capCity;
                const cityKeyOf = (c: { idx?: number; r?: number; x?: number; y?: number; founded?: number } | null | undefined) =>
                    c && typeof c.idx === 'number' && c.idx >= 0
                        ? String(c.idx)
                        : `lost:${c?.r ?? 0}:${Math.round((c?.x ?? 0) * 10)}:${Math.round((c?.y ?? 0) * 10)}:${c?.founded ?? 0}`;
                const fitsCity = (c: { idx: number; r: number; x: number; y: number; founded?: number }) => {
                    const ck = cityKeyOf(c);
                    return (cityWonderCount.get(ck) || 0) < 3 && !occupiedHost.has(`c:${ck}:${proto.base}`) &&
                        siteMatch(proto, siteTagsAt(c.x, c.y, c));
                };
                const fortHost = proto.base === 'fort' && forts.find((f: any) => !occupiedHost.has(`f:${f.id}`) && siteMatch(proto, siteTagsAt(f.x, f.y, null)));
                if (fortHost) {
                    hostKind = 'fort'; hostRef = fortHost.id; hx = fortHost.x; hy = fortHost.y; hr = fortHost.region || capR; hostCity = null;
                } else if (proto.host.includes('fort')) {
                    continue;
                } else if (proto.host.includes('bridgeOrRiver')) {
                    hostCity = towns.find(fitsCity);
                    if (!hostCity) continue;
                } else if (proto.host.some((t: any) => ['port','portOrCoast','fortOrPort','portOrCap'].includes(t))) {
                    hostCity = ports.find(fitsCity);
                    if (!hostCity && proto.host.includes('portOrCoast')) hostCity = towns.find(fitsCity);
                    if (!hostCity && proto.host.includes('portOrCap')) hostCity = capCity;
                    if (!hostCity) continue;
                } else if (proto.host.includes('wildCliff') || proto.host.includes('wild') || proto.host.includes('wildForest') || proto.host.includes('wildSteppe') || proto.host.includes('capitalOut') || proto.host.includes('mausoleumOrCapOut')) {
                    // 优先复用自然胜景 / 遗迹帝王陵作为城外母体，否则落在首都旁城外
                    const nearMaus = proto.base === 'tomb' && (Cv.heritage || []).find((hi: any) => hi && hi.kind === 'mausoleum' && !hi.absorbedBy && km(hi.x, hi.y, R.cx[capR], R.cy[capR]) < 260);
                    if (nearMaus) {
                        hostKind = 'heritage'; hostRef = nearMaus.id; hx = nearMaus.x; hy = nearMaus.y; hostCity = null;
                    } else {
                        hostKind = 'wild'; hostRef = capR;
                        const ang = rnd() * Math.PI * 2, dist = 1.4 + rnd() * 2.4;
                        // 当首都临海、靠湖时，在同一距离上绕城寻找陆地，不能直接落回可能被水覆盖的区域中心。
                        let dry = false;
                        for (let i = 0; i < 8; i++) {
                            const a = ang + i * Math.PI / 4;
                            hx = wrapX((capCity?.x ?? R.cx[capR]) + Math.cos(a) * dist);
                            hy = Math.max(2, Math.min(H - 3, (capCity?.y ?? R.cy[capR]) + Math.sin(a) * dist));
                            const j = Math.floor(hy) * W + Math.floor(hx);
                            if (elev[j] > 0 && !lake[j]) { dry = true; break; }
                        }
                        if (!dry) continue;
                        hostCity = null;
                    }
                } else if (!capCity) continue;
                if (hostCity) {
                    hostRef = hostCity.idx; hx = hostCity.x; hy = hostCity.y; hr = hostCity.r;
                }

                // 单城 ≤ 3 座，单母体同城不重复（不会同时出现两座奇观宫殿）；古城废墟（idx === -1）按坐标键独立计槽
                if (hostCity) {
                    const ck = cityKeyOf(hostCity);
                    if ((cityWonderCount.get(ck) || 0) >= 3) continue;
                    if (occupiedHost.has(`c:${ck}:${proto.base}`)) continue;
                }
                if (hostKind === 'fort' && occupiedHost.has(`f:${hostRef}`)) continue;

                const tags = siteTagsAt(hx, hy, hostCity);
                if (!siteMatch(proto, tags)) continue;

                // 同原型最小间距检查（仿建例外）
                const same = protoPlaced.get(proto.id) || [];
                const nearSame = same.find((s: any) => km(s.x, s.y, hx, hy) < 1100);
                if (nearSame && same.length >= 2) continue;

                const civW = proto.civ[civKey] || 1.0;
                const faithW = (faithType && proto.faith[faithType]) || 1.0;
                let sc = motW * civW * faithW * (same.length ? 0.45 : 1.35);
                if (proto.myth === 3) {
                    const phase = magic.era === 1 ? 1.6-y/E : magic.era === 2 ? .45+y/E : 1;
                    sc *= Math.sqrt(magic.intensity) * [.55,1.6,2,1.7][magic.society] * phase;
                    if (tags.has('leyNode') || tags.has('leyLine')) sc *= 1.45;
                    if (tags.has('strongNode') && (proto.id === 'magic-spire' || proto.id === 'magic-gate')) sc *= 3;
                    if (proto.id === 'magic-stars' && tags.has('celestial')) sc *= 2.5;
                    if (proto.id === 'magic-rainbow' && tags.has('wind:sky') && (tags.has('cliff') || tags.has('coast'))) sc *= 3;
                    if (proto.id === 'magic-tree' && tags.has('magic-grove') ||
                        proto.id === 'magic-seal' && tags.has('riftNear') ||
                        proto.id === 'magic-frost' && tags.has('magic-frost') ||
                        proto.id === 'magic-tide' && tags.has('magic-storm')) sc *= 4;
                    if (proto.id === 'magic-academy' && magic.society === 1 ||
                        proto.base === 'sanctuary' && magic.society === 3) sc *= 2;
                }
                if (proto.id === 'market-bazaar' && hostCity && canalCitySet.has(hostCity.idx)) sc *= 1.6;
                cands.push({ proto, sc, hostKind, hostRef, hx, hy, hr, hostCity, tags });
            }

            if (!cands.length) continue;
            let tot = 0; for (const c of cands) tot += c.sc;
            let pick = rnd() * tot, chosen = cands[0];
            for (const c of cands) { pick -= c.sc; if (pick <= 0) { chosen = c; break; } }

            const { proto, hostKind, hostRef, hx, hy, hr, hostCity, tags } = chosen;
            const culture = archCultureOf(h && h.civLib, q.civ);
            const traits = pickTraits(proto, tags, relPow, rnd);
            const nm = makeWonderNames(proto, culture, q, y, hostCity, rnd);
            const dur = Math.round(12 + rnd() * 38);
            const hostKey = hostKind === 'city' && hostCity
                ? (hostCity.idx >= 0 ? String(hostCity.idx) : `lost:${hostCity.r ?? 0}:${Math.round((hostCity.x ?? 0) * 10)}:${Math.round((hostCity.y ?? 0) * 10)}:${hostCity.founded ?? 0}`)
                : String(hostRef);
            const wid = 'w_' + hashHex(`${proto.id}:${hostKind}:${hostKey}:${y}`);
            const scaleMul = traits.reduce((a: any, t: any) => a * (t.scaleMul || 1), 1);
            const sz = {
                w: Math.round((proto.size.w[0] + rnd() * (proto.size.w[1] - proto.size.w[0])) * scaleMul),
                d: Math.round((proto.size.d[0] + rnd() * (proto.size.d[1] - proto.size.d[0])) * scaleMul),
                h: Math.round((proto.size.h[0] + rnd() * (proto.size.h[1] - proto.size.h[0])) * scaleMul)
            };
            const matTrait = traits.find((t: any) => t.mat);
            const rulerObj = q.rulers && q.rulers.length ? dated(q.rulers, y) : null;

            // 奇观谱系：寻找同母体高声望先驱奇观触发「仿建 / 争胜」
            const prior = wonders.find((o: any) => o.base === proto.base && o.start < y - 40 && o.prestige >= 78 && (o.builder.lin !== q.lin) && km(o.x, o.y, hx, hy) < 3500 && rnd() < 0.35);
            // 拆作建材（spolia）：按 y 年时的历史状态而非终局 o.now 判定先建奇观是否已毁，避免时间悖论
            const stateAtY = (o: any, yr: number) => {
                if (yr < o.start) return 'none';
                if (o.done && yr < o.done) return 'building';
                let st = 'whole';
                for (const row of o.log || []) {
                    if (row[0] > yr) break;
                    st = row[1];
                }
                return st;
            };
            const ruinedNear: any = wonders.find((o: any) => {
                if (o.start >= y - 100 || km(o.x, o.y, hx, hy) >= 420) return false;
                const st = stateAtY(o, y);
                return (st === 'ruin' || st === 'lost') && rnd() < 0.32;
            });

            const w: any = {
                id: wid, proto: proto.id, base: proto.base, core: proto.core,
                traits: traitLabels(traits),
                host: { kind: hostKind, ref: hostRef },
                name: nm.name, nick: nm.nick, alias: nm.alias,
                x: hx, y: hy, r: hr,
                city: hostCity && !hostCity.lost && hostCity.idx >= 0 ? hostCity.idx : -1,
                cityAt: hostCity ? [[y, hostCity.idx]] : [],
                culture, form: (proto.forms && (proto.forms[culture] || proto.forms.auto)) || proto.name,
                bp: proto.bp, bpOpt: proto.bpOpt || null,
                builder: {
                    p: polityId, q: polityId, lin: q.lin,
                    country: polityShort(q, y) || '古国',
                    ruler: rulerObj ? (rulerObj[2] ? rulerObj[2] + rulerObj[1] : rulerObj[1]) : '',
                    architect: makeArchitect(h && h.civLib, q.civ, rnd)
                },
                start: y, done: Math.min(E, y + dur),
                size: sz,
                labor: Math.max(1, Math.round((sz.w * sz.h) / 520 * (0.7 + rnd() * 0.7))),
                mat: matTrait ? matTrait.mat : (culture === 'east' ? 'wood' : 'stone'),
                log: [], now: 'whole', legend: '',
                spolia: ruinedNear ? [ruinedNear.id] : [],
                inspiredBy: prior ? prior.id : null,
                companionWorks: [],
                vague: 0,
                prestige: Math.min(100, Math.round(64 + relPow * 12 + traits.reduce((a: any, t: any) => a + (t.prestige || 6), 0)))
            };

            const life = simulateLife(w, proto, traits, hostCity, y, y + dur, rnd);
            w.now = life.now;
            w.log = life.log;
            if (!life.finished) w.done = null;
            if (w.now === 'lost' && mythLvl >= 1) w.vague = 3.5 + rnd() * 4.5;

            // 奇观伴生工程（悬园宫 / 大浴场 → 引水渡槽）
            if (proto.companionWork && hostCity && !hostCity.lost && w.now !== 'lost' && w.now !== 'unfinished' && hostCity.idx >= 0 && Cv.cities[hostCity.idx] && G.HistoryWorksGeo && (proto.companionWork === 'work-breakwater' || rnd() < 0.72)) {
                const mwState = w.now === 'ruin' ? 'ruin' : w.now === 'build' ? 'build' : 'active';
                const mw = G.HistoryWorksGeo.createMicroWork(world, proto.companionWork, hostCity, w.builder, y, mwState);
                if (mw) { (Cv.works = Cv.works || []).push(mw); w.companionWorks.push(mw.id); }
            }

            // 去重吸收同坐标遗迹（帝王陵、圣地）
            if (hostKind === 'heritage' && Array.isArray(Cv.heritage) && Cv.heritage[hostRef]) {
                Cv.heritage[hostRef].absorbedBy = wid;
            } else if (proto.base === 'sanctuary' && Array.isArray(Cv.heritage)) {
                const nearHoly = Cv.heritage.find((hi: any) => hi && (hi.kind === 'holy' || hi.kind === 'tomb') && !hi.absorbedBy && km(hi.x, hi.y, hx, hy) < 40);
                if (nearHoly) { nearHoly.absorbedBy = wid; w.holyRel = nearHoly.rel; }
            }

            w.legend = buildLegend(w, proto, traits, MOTIVE_LABEL[motive] || '盛世兴邦', ruinedNear ? [ruinedNear.name] : [], prior ? prior.name : null);

            wonders.push(w);
            baseCount[proto.base] = (baseCount[proto.base] || 0) + 1;
            eraUsed[slot]++;
            linTotalCount.set(lin, (linTotalCount.get(lin) || 0) + 1);
            if (w.now === 'whole' || w.now === 'hurt' || w.now === 'convert') linActiveCount.set(lin, (linActiveCount.get(lin) || 0) + 1);
            linLastYear.set(lin, y);
            if (hostCity) {
                const ck = hostCity.idx >= 0
                    ? String(hostCity.idx)
                    : `lost:${hostCity.r ?? 0}:${Math.round((hostCity.x ?? 0) * 10)}:${Math.round((hostCity.y ?? 0) * 10)}:${hostCity.founded ?? 0}`;
                cityWonderCount.set(ck, (cityWonderCount.get(ck) || 0) + 1);
                occupiedHost.add(`c:${ck}:${proto.base}`);
            }
            if (hostKind === 'fort') occupiedHost.add(`f:${hostRef}`);
            const pl = protoPlaced.get(proto.id) || [];
            pl.push({ x: hx, y: hy, id: wid, rel: rFaithIdx, civ: q.civ, prestige: w.prestige });
            protoPlaced.set(proto.id, pl);
        }

        // ==================== 阶段 C：大航海视野版「世界奇观榜」 ====================
        const wonderLists = [];
        const contactYear = (Pol.events || []).find((e: {kind:string;year:number}) => e.kind === 'discovery' || e.kind === 'nwLane')?.year ?? Infinity;
        const checkpoints = [
            { id: 'list-classical', era: '古典时代末', y: Math.min(E, 3450) },
            { id: 'list-medieval',  era: '中世纪末',   y: Math.min(E, 4420) },
            { id: 'list-preind',    era: '前近代环球', y: Math.min(E, 4750) }
        ].filter((cp: any, i: any, arr: any) => cp.y <= E && cp.y >= 1800 && (i === 0 || cp.y > arr[i - 1].y + 200));

        const stateAtYear = (w: any, y: number) => {
            if (y < w.start) return null;
            let st = 'build';
            for (const row of w.log) { if (row[0] > y) break; st = row[1] === 'fix' ? 'whole' : row[1] === 'rediscover' ? 'ruin' : row[1]; }
            return st;
        };

        for (const cp of checkpoints) {
            const globalView = cp.y >= contactYear;
            // 找出当年最强盛的旧大陆（或全球）大国作评榜视角
            const topP = Plist.filter((q: any) => q && !q.rtype && q.born <= cp.y && (q.died == null || q.died >= cp.y) && (globalView || !(R.newW && R.newW[q.caps?.[0]?.[2]] > 0.5)))
                .sort((a: any, b: any) => b.peakN - a.peakN)[0];
            const author = topP ? polityShort(topP, cp.y) : '当世史官';
            const pool = wonders.filter((w: any) => {
                const st = stateAtYear(w, cp.y);
                if (st !== 'whole' && st !== 'hurt' && st !== 'convert') return false;
                if (!globalView && R.newW && w.r > 0 && R.newW[w.r] > 0.5) return false; // 大航海前视野不包含新大陆！
                return true;
            }).sort((a: any, b: any) => (b.prestige - (b.base === 'city' ? 6 : 0)) - (a.prestige - (a.base === 'city' ? 6 : 0)));
            // 保证榜单多样性：每份七大奇观榜中，奇观城最多 2 席，每种非城母体最多 2 席，确保建筑与城市奇观交相辉映
            const eligible = [], baseCnt = Object.create(null);
            for (const w of pool) {
                if (eligible.length >= 7) break;
                const lim = w.base === 'city' ? 2 : 2;
                if ((baseCnt[w.base] || 0) >= lim) continue;
                baseCnt[w.base] = (baseCnt[w.base] || 0) + 1;
                eligible.push(w);
            }
            if (eligible.length < 7) {
                const used = new Set(eligible.map((x: any) => x.id));
                for (const w of pool) {
                    if (eligible.length >= 7) break;
                    if (!used.has(w.id)) eligible.push(w);
                }
            }

            if (eligible.length >= 3) {
                wonderLists.push({
                    id: cp.id,
                    year: cp.y,
                    era: cp.era,
                    title: `${author}所录${globalView ? '环球' : ''}七大奇观`,
                    author,
                    globalView,
                    items: eligible.map((w: any) => ({ id: w.id, name: w.name, base: w.base, stateThen: stateAtYear(w, cp.y), stateNow: w.now, x: w.x, y: w.y }))
                });
                extraEvents.push({
                    year: cp.y, kind: 'wonderList', r: topP?.caps?.[0]?.[2] || 1, listId: cp.id,
                    text: `${author}史官编纂《${cp.era}${globalView ? '环球' : ''}七大奇观录》，收录${eligible.slice(0, 3).map((x: any) => x.name).join('、')}等名构`
                });
            }
        }

        // 统一将重要奇观事件汇总，供时间线直接消费
        for (const w of wonders) {
            for (const [i, [yr, st, cause]] of w.log.entries()) {
                const kindMap: any = { build: 'wonderStart', whole: 'wonderDone', hurt: 'wonderHurt', fix: 'wonderFix', convert: 'wonderConvert', ruin: 'wonderFall', lost: 'wonderLost', rediscover: 'wonderRediscover', unfinished: 'wonderHurt' };
                const k = kindMap[st];
                if (!k) continue;
                if (k === 'wonderStart' && w.base === 'city') continue;
                extraEvents.push({ eventId: w.id + '_' + i, year: yr, kind: k, r: w.r, p: w.builder.p, wonderId: w.id, text: `${w.name}：${cause}` });
            }
        }

        if (magic) {
            for (const w of wonders) if (w.traits.some((t: any) => t.id === 'tr-shifting')) w.legendary = true;
            G.MagicCivil.cities(world,locateMagic,wonders);
        }
        return { wonders, wonderLists, extraEvents, seedWonder };
    }

    G.HistoryWonders = { build, hashHex };
})(typeof self !== 'undefined' ? self : globalThis);
