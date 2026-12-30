        // ---------- 国家的户口：每十年按当年疆域合计；同一片疆土上的户口大增大减写进编年史，并写明是谁、为什么 ----------
        let prevCum: Float64Array | null = null, prevCum2: Float64Array | null = null, prevCumYear = -1;
        function recordStrataPol(y: number, owners: ArrayLike<number>, food: {foodDemand: ArrayLike<number>; flows?: readonly TradeFlow[]}, mode: 'first' | 'current' | 'census' = 'census') {
            return G.HumanPopulation.recordStrata(PPol, owners, sg, human, food, y, (p: number) => {
                const q = PPol[p], livelihood = livelihoodAtPol(q, y);
                const regime = constitutionalRegime(q,y);
                return { regime, livelihood };
            }, mode);
        }
        function trackPolityPop(y: number) {
            const pop = new Float64Array(PPol.length), regs = new Map();
            for (let r = 1; r <= nR; r++) {
                const p = owner[r];
                if (p < 0)
                    continue;
                pop[p] += human.total(r);
                let L = regs.get(p);
                if (!L)
                    regs.set(p, L = []);
                L.push(r);
            }
            let firstCensus = false;
            for (const [p] of regs) {
                const q = PPol[p];
                if (!q.strata && !q.rebel && pop[p] > 0) firstCensus = true;
                (q.pops || (q.pops = [])).push(y, Math.round(pop[p]));
            }
            // 任期不足百年的政权也保留首期户口。百年及终年采样由全国普查负责。
            if (geoPol && firstCensus && y < E)
                recordStrataPol(y, owner, lastFood, 'first');
            if (y % 50 || y - ys < 100)
                return;
            let world = 0;
            for (let r = 1; r <= nR; r++)
                world += human.total(r);
            const minPop = Math.max(2e5, world * 0.004);
            for (const [p, L] of regs) {
                const q = PPol[p];
                if (q.rebel || q.died !== null || q.org == null || L.length < 3)
                    continue;
                const now = pop[p];
                // 五十年前同一片疆土上的户口：扣除疆域变化，只看人口本身的消长
                let then = 0, then2 = 0, capT = 0;
                for (const r of L) {
                    then += recPopAt(r, y - 50);
                    then2 += recPopAt(r, y - 100);
                    capT += carryOf(r);
                }
                const cause = new Float64Array(NS);
                if (prevCum && prevCumYear === y - 50)
                    for (const r of L)
                        for (let c = 0; c < NS; c++)
                            cause[c] += cumShock[r * NS + c] - prevCum[r * NS + c];
                const shocked = cause.reduce((a, b) => a + b, 0);
                if (then >= minPop && now < 0.8 * then && y - (q.lastDepop || -1e9) >= 100) {
                    q.lastDepop = y;
                    ev(y, 'depop', { p, r: q.cap, a: Math.round(then), b: Math.round(now), c: Array.from(cause, Math.round), span: 50 });
                }
                else if (then2 >= minPop && now >= 1.15 * then2 && q.born <= y - 100 && shocked < 0.05 * then2 && y - (q.lastProsper || -1e9) >= 200 && y - (q.lastDepop || -1e9) >= 100) {
                    q.lastProsper = y;
                    ev(y, 'prosper', { p, r: q.cap, a: Math.round(then2), b: Math.round(now), full: now >= 0.9 * capT, span: 100 });
                }
            }
            prevCum2 = prevCum;
            prevCum = Float64Array.from(cumShock);
            prevCumYear = y;
        }
        // 都城和各地可能先后进入封建时代，同一次转型只结算一次。
        function classicalTransition(p: number, y: number) {
            const q = PPol[p];
            if (q.antique !== undefined) return;
            q.antique = y;
            const base = prevCum2 || null;
            let pop = 0, plague = 0;
            for (let r = 1; r <= nR; r++) {
                if (owner[r] !== p)
                    continue;
                pop += human.total(r);
                const b = r * NS + 3;
                plague += cumShock[b] - (base ? base[b] : 0);
            }
            const epidemic = pop > 0 && plague >= 0.05 * pop;
            const shrink = q.n < 0.7 * q.peakN;
            const over = q.admFill > 1.1;
            const strain = Number(epidemic) + Number(shrink) + Number(over);
            q.coh = Math.max(0, q.coh - 0.12 - 0.17 * strain);
            if (strain || q.coh < 0.5) {
                const why = epidemic ? 'plague' : shrink ? 'shrink' : over ? 'over' : 'court';
                ev(y, 'eraCrisis', { p, r: q.cap, why, n: q.n });
            }
        }
