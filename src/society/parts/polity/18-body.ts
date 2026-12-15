        // ---------- 教派分裂：传播广、历史久的宗教，远离圣地的大国另立教派（派别名取自宗教库） ----------
        function schismStep(y: number, alivePs: any) {
            if (nRel >= RCAP)
                return;
            const cnt = new Int32Array(nRel);
            for (let r = 1; r <= nR; r++)
                if (rel[r] >= 0)
                    cnt[rel[r]]++;
            for (let f = 0; f < nRel; f++) {
                if (nRel >= RCAP)
                    break;
                const F0 = RELS[f];
                if (!relOn[f] || F0.depth >= 1 || y - F0.founded < 500 || y - F0.lastSchism < 450 || (F0.nSchism || 0) >= 2 || cnt[f] < Math.max(30, nR * 0.03))
                    continue; /* 每个宗教至多分出两派，派中不再分派 */
                const br = (F0.branches || []).filter((b: any) => !F0.usedBr.has(b) && !D.usedNames.has(b) && !D.usedNames.has(F0.name.slice(0, 2) + b));
                if (!br.length)
                    continue;
                const pr = (F0.spread === 'missionary' ? 1 : 0.35) * (({ monotheist: 1.4, dualist: 1.2, dharmic: 1.2 } as any)[F0.type] || 0.5) * 0.012 * (F0.doctrines ? Math.max(0.2, 1 + G.HumanRules.doctrineSum(F0, 'schism')) : 1);
                if (rndPol() > pr)
                    continue;
                let best = -1, bs = 0;
                for (const p of alivePs) {
                    const q = PPol[p];
                    if (q.died !== null || q.rebel || q.n < 4 || rel[q.cap] !== f || (F0.origin && owner[F0.origin] === p))
                        continue;
                    const d = F0.origin ? kmBetween(q.cap, F0.origin) : 0;
                    if (d < 900)
                        continue;
                    const v = q.n * d;
                    if (v > bs) {
                        bs = v;
                        best = p;
                    }
                }
                if (best < 0)
                    continue;
                const b0 = br[Math.floor(rndPol() * br.length)];
                F0.usedBr.add(b0);
                F0.lastSchism = y;
                F0.nSchism = (F0.nSchism || 0) + 1;
                const name = D.usedNames.has(b0) ? F0.name.slice(0, 2) + b0 : b0;
                D.usedNames.add(name);
                const g = nRel++, q = PPol[best], col = F0.color ? F0.color.map((v: any, i: any) => Math.max(0, Math.min(255, v + [40, -30, 20][(g + i) % 3]))) : null;
                const NF = Object.assign({}, F0, { creation: undefined, name, founded: y, origin: q.cap, parent: f, depth: F0.depth + 1, color: col, usedBr: new Set([b0]), lastSchism: y, cult: q.civ, kind: 'branch', root: F0.root, nHeresy: 0 });
                if (F0.doctrines)
                    reformFaith(NF, F0, 'branch');
                RELS.push(NF);
                relOn[g] = 1;
                if (holyOf[q.cap] < 0)
                    holyOf[q.cap] = g;
                for (let r = 1; r <= nR; r++)
                    if (rel[r] === f && (owner[r] === best ? rndC() < 0.85 : (owner[r] >= 0 && topLiege(owner[r]) === topLiege(best) && rndC() < 0.5)))
                        setRel(r, g, y, 0.6, f);
                setRel(q.cap, g, y, 0.8, f);
                q.stateRel = g;
                ev(y, 'schism', { p: best, f, g, r: q.cap });
            }
        }
