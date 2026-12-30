        // ---------- 时间轴 ----------
        let ys = Infinity;
        for (const cr of D.cradles)
            ys = Math.min(ys, Y[3 * NN + cr.region]);
        for (let r = 1; r <= nR; r++)
            ys = Math.min(ys, Y[3 * NN + r]);
        ys = Math.min(E, Math.max(0, Math.floor((isFinite(ys) && ys < 1e8 ? ys : E * 0.3) / TICK) * TICK));
        // 长历史保留前段自由兴替，年代较短的世界提早分散整合压力。
        const convSpan = Math.round(Math.min((E - ys) * .5, Math.max(650, (E - ys) * .35)));
        convStart = Math.max(ys + TICK, Math.floor((E - convSpan) / TICK) * TICK);
        // 历史一路自由推演到现在：不再向事先生成的地图收拢；现在的政治地图由历史的终局写回（见 apply.js）
        const T0 = E + TICK, TG = Infinity;
        const v = new Float64Array(nR + 1);
        const habitable = (r: number) => RPol.weight[r] > 0 && !peoples.closed[r] && harsh[r] < .68;
        const ancientFallen = new Set();
        const NAMEBIG = 8 * scale;
        const EMPN = Math.round(20 * scale); // 称帝所需的规模
        const majorRealm = Math.max(8, Math.min(EMPN, Math.round(1.2 * regionsPerCountry)));
        const occupationPol = (r: number) => human.total(r) / Math.max(1, RPol.weight[r] * h.popTotal * CAPK[sg[r]]);
        const stepStage = (y: number) => {
            for (let r = 1; r <= nR; r++)
                while (sg[r] < 8 && Y[(sg[r] + 1) * NN + r] <= y) sg[r]++;
            // 用本轮的技术和人口申请灌溉，随后用同一份水账计算承载及收成。
            geoClimatePol?.stage(y, sg, worksSim, occupationPol, r => human.total(r), renewalPol?.irrigationDemand);
            for (let r = 1; r <= nR; r++) {
                const s0 = sg[r];
                // 承载之限随发展阶段逐步抬高：两个阶段之间按进度等比过渡；停在本阶段的地方，农具与水利的改良只能再多养活一成二
                const a = s0 ? Y[s0 * NN + r] : 0, b = s0 < 8 ? Y[(s0 + 1) * NN + r] : 1e9;
                let k = CAPK[s0];
                if (s0 < 8)
                    k *= b < 1e8 ? Math.pow(CAPK[s0 + 1] / CAPK[s0], clampPol((y - a) / Math.max(1, b - a), 0, 1)) : 1 + 0.12 * clampPol((y - a) / 1000, 0, 1);
                if (geoClimatePol) {
                    geoClimatePol.base[r] = k;
                    k *= geoClimatePol.factor(r);
                }
                capK[r] = k;
            }
        };
        // 区块人口逐十年记账（与展示用的细采样同一套年份：0、10、20 …… 现在）：人口图、城市人口、国家户口都读这一本
        const PSTEP = 10, nTp = Math.ceil(E / PSTEP) + 1, popRec = new Float32Array((nR + 1) * nTp);
        const pIdx = (y: number) => y >= E ? nTp - 1 : Math.max(0, Math.min(nTp - 1, Math.round(y / PSTEP))); // 末点是“现在”（现在不一定是十的整数倍）
        const recordPop = (y: number) => {
            const j = pIdx(y);
            for (let r = 1; r <= nR; r++) {
                if (peoples.closed[r] && human.total(r)) throw Error('魔灾封闭区出现居民');
                popRec[r * nTp + j] = human.total(r);
            }
            if (y < E) peoples.census(y);
        };
        const recPopAt = (r: number, y: number) => popRec[r * nTp + pIdx(y)];
        const IDX: Record<string, number> = {};
        D.IDEAS.forEach((I: { id: string }, k: number) => IDX[I.id] = k);
        const has = (id: string, r: number, y: number) => IDX[id] !== undefined && D.ideaA[IDX[id] * NN + r] <= y;
        // 联邦席位很少。单独审议时只看现任共主和本国诸侯，保持同年先后改制的顺序。
        const confederateSeatsPol = new Set<number>();
        function electoralSeatAvailablePol(p: number) {
            let seats = 0;
            for (const id of confederateSeatsPol) {
                const q = PPol[id];
                if (q.died !== null) confederateSeatsPol.delete(id);
                else if (id !== p && q.n > 0 && ++seats >= 2) return false;
            }
            return true;
        }
        // 改选不一定换宗主。分别记录选侯席位和共主权威，避免用末年身份回填过去。
        function recordAuthorityPol(y: number) {
            for (const q of currentPolities) {
                if (q.electorOf < 0 && !q.electorLog) continue;
                const log: number[] = q.electorLog ??= [];
                if (log.at(-2) === y) log.length -= 2;
                if ((log.at(-1) ?? -1) !== q.electorOf) log.push(y, q.electorOf);
            }
            for (const p of confederateSeatsPol) {
                const q = PPol[p];
                if (!isConfederationPolity(q)) continue;
                const pct = Math.round((q.impAuthority ?? .55) * 100);
                const log: number[] = q.authorityLog ??= [];
                if (log.at(-2) === y) log.length -= 2;
                if (log.at(-1) !== pct) log.push(y, pct);
            }
        }
        // 本期的粮食按交易后可用量计算，官吏、商户及物资本领来自已完成的最近一期账本。
        // 道路只统计本国已通的边。起兵、迁都、建国同年可重算，年表只保留该年最后的决议。
        function assessGovernment(p: number, y: number) {
            const q=PPol[p], cap=q.cap;
            const civ=rulingCultureAtPol(q,y), lib=cultureDefPol(civ);
            const n=Math.max(1,q.n), nomadic=nomadAt(q,y);
            let mountains=0, river=0, coast=0, pasture=0, water=0, stress=0, material=0, food=0, demand=0, roads=0, edges=0;
            for (const r of q.n ? q.heldRegions : [cap]) {
                if(q.n && owner[r]!==p) continue;
                mountains+=rug[r];
                river+=Math.min(1,(RPol.river[r]||0)/3);
                coast+=Number(!!RPol.coast[r]);
                // 井泉和补灌反映在地条件。进口能缓和居民困境，却不能凭空开渠或改善转场水源间距。
                const drought = geoClimatePol?.waterStress[r] ?? 0;
                stress += Math.max(drought, supplyPol?.waterGap[r] ?? 0);
                if (geoSummaryPol) {
                    const irrigation = geoClimatePol?.water.irrigationRel[r] ?? geoSummaryPol.irrigationRel[r];
                    water += nomadic ? (1 - drought) / (1 + geoSummaryPol.waterSpacingKm[r] / 60)
                        : Math.max(irrigation, geoSummaryPol.gwWellAccess[r] * (1 - drought));
                } else water += Math.min(1, (RPol.river[r] || 0) / 3);
                const meadow = renewalPol?.land.pasture[r] ?? RPol.pasture[r];
                pasture += .65 * meadow + .35 * (geoSummaryPol?.winterForage[r] ?? meadow);
                material+=clampPol(.5+5*(mineralsPol?.capacity(p,r)??0),0,1);
                if(lastFood){
                    demand+=lastFood.foodDemand[r];
                    food += lastFood.foodAvailable[r] + (supplyPol?.relief[r] ?? 0);
                }
                for(let j=RPol.off[r];j<RPol.off[r+1];j++){
                    const b=RPol.nbr[j];
                    if(b<=r||owner[b]!==p||eSea[j])continue;
                    edges++;
                    if(administration.roadYear[RPol.eid[j]]<=y)roads++;
                }
            }
            const history=q.institutions, prior=history.at(-1);
            // 采用法师制度只需有在地法师和相应知识。法师王朝另需当政者会施法。
            const council=opt.magic ? peoples.register(q) : null;
            // 共主须由至少四个实际诸侯拥立。只计算仍在位的选侯共主，普通选举政体与都护府不占席。
            let realmN = n, vassals = 0;
            const subjects = q.liege < 0 && subjectIdsPol.get(p);
            if (subjects) for (const id of subjects) {
                const member = PPol[id];
                if (member.liege !== p || !confedMemberPol(member)) continue;
                realmN += member.n;
                vassals++;
            }
            const current=G.Institutions.choose({
                worldStage:worldEra(y), electoralSeat:q.liege < 0 && electoralSeatAvailablePol(p),
                stage:stageAtPol(cap,y), n, realmN, vassals, city:bigCity(cap,y)>=0, nomadic, loose:!!looseAt(q,y),
                rebel:!!q.rebel,temple:q.theo!==undefined&&q.theo<=y,
                revolution:!!q.revolution&&y-q.born<60,magic:!!council?.mages,mageRuler:!!council?.active?.mage,
                mountains:mountains/n,roads:roads/Math.max(1,edges),river:river/n,coast:coast/n,
                water:water/n,stress:stress/n,pasture:pasture/n,material:material/n,
                supply:demand>0?clampPol(food/demand-.45,0,1):.5,cohesion:clampPol(q.coh,0,1),
                family:lib&&G.CultureExt?G.CultureExt.famOfLib(lib):'',style:styleOf(civ),
                census:q.strata?.at(-1),politics:lib?.x?.gov?.politics,
                has:(key:string)=>has(key,cap,y)
            },prior?.year===y?history.at(-2):q.charter);
            q.charter=current;
            if (G.Institutions.isConfederation(current)) confederateSeatsPol.add(p);
            else if (confederateSeatsPol.delete(p) && subjects) {
                for (const id of subjects) if (PPol[id].electorOf === p) PPol[id].electorOf = -1;
            }
            q.republic=current.key==='republic';
            if(prior?.year===y)history.pop();
            const beliefs=q.ethos;
            if(beliefs.at(-1)?.[0]===y)beliefs.pop();
            const label=G.Institutions.leanings(current.ethics);
            if(beliefs.at(-1)?.[1]!==label)beliefs.push([y,label]);
            const old=history.at(-1);
            if(!old || old.id!==current.id || old.name!==current.name || old.civ!==civ || old.custom!==current.custom){
                const {id,key,name,clauses,ethics,district,size,suffix,style,elective,reason,custom,structure,terms,visualStyle}=current;
                history.push({year:y,civ,id,key,name,clauses,ethics,district,size,suffix,style,elective,reason,custom,structure,terms,visualStyle});
            }
        }
        function constitutionalRegime(q:typeof PPol[number],y:number) {
            const key=charterAtPol(q,Math.max(q.institutions[0].year,y))!.key;
            return key==='king'?'monarchy':key==='chief'?(looseAt(q,y)||'tribal'):key;
        }
        // 使用实际通车、通航年份及山路耗时。按居民加权汇总，各区原有的人口和资源账本只结算一次。
        const localMuster=new Float32Array(nR+1),localRemit=new Float32Array(nR+1);
        function applyJurisdictions(p:number,y:number){
            const q=PPol[p],seat=q.cap,rule=q.charter;
            const budget=Math.max(1,administration.budget*rule.reach*(q.nomad&&nomadAt(q,y)?2:1));
            const paths=q.n>1 && owner[seat]===p?administration.reachable({seat,owner,year:y,limit:budget*5}):null;
            let population=0,tax=0,levy=0,selfRule=0;
            for(const r of q.heldRegions){
                if(owner[r]!==p)continue;
                const distance=r===seat?0:(paths?.get(r)??Infinity)/budget;
                const local=G.Institutions.jurisdiction(rule,distance,r===seat,RPol.coast[r]||RPol.river[r]>=3);
                localMuster[r]=local.muster;
                localRemit[r]=local.remit;
                const pop=human.total(r);
                population+=pop;
                tax+=pop*local.remit;
                levy+=pop*local.muster;
                if(local.autonomous)selfRule+=pop;
            }
            q.fiscal={central:population?tax/population:0,service:population?levy/population:0,autonomy:population?selfRule/population:0};
        }
        function reviewInstitutions(y: number) {
            for (const q of currentPolities)
                if (q.died === null && q.n > 0) assessGovernment(q.id, y);
            if (y === E) recordAuthorityPol(y);
        }
        // Sparse tribal leagues can emerge before the first city-state.
        for (let y = 0; y < ys; y += TICK) {
            stepStage(y);
            stepHuman(y);
            stepCR(y, 0);
            if (y > 0 && y % 30 === 0) formLoose(y);
            if(y%30===0)reviewInstitutions(y);
            flushShocks(y);
            recordPop(y);
            if (y % 100 === 0 || peoples.changed(y))
                recordHuman(y);
        }
