        // ---------- 输出：每个区块的易手记录（按年份），政权表 ----------
        const per: number[][] = Array.from({ length: nR + 1 }, () => []);
        for (let i = 0; i < log.length; i += 3)
            per[log[i]].push(log[i + 1], log[i + 2]);
        const off = new Int32Array(nR + 2);
        for (let r = 1; r <= nR + 1; r++)
            off[r] = off[r - 1] + (r - 1 >= 1 ? per[r - 1].length / 2 : 0);
        const chgY = new Float64Array(off[nR + 1]), chgO = new Int32Array(off[nR + 1]);
        for (let r = 1; r <= nR; r++) {
            const l = per[r];
            for (let i = 0; i < l.length; i += 2) {
                chgY[off[r] + i / 2] = l[i];
                chgO[off[r] + i / 2] = l[i + 1];
            }
        }
        const polities: any = PPol.map(q => {
            const previous = sameRealm(q);
            // 复国与革命改制沿用旧地图色；地名国被篡权或改朝换代后虽沿用地名国名，但换新配色以示王朝更迭
            const colorParent = q.restoreOf !== undefined && q.restoreOf >= 0
                ? q.restoreOf
                : (q.revolution && previous && previous.short === q.short ? previous.id : -1);
            const archive = { community:peoples.history(q.id), mageReigns:peoples.mageReigns(q.id), colorParent, bornWhy: q.bornWhy || undefined, short: q.short, bare: q.bare && q.bare !== q.short ? q.bare : undefined, names: q.names, rulingCulture: q.rulingCulture, titles: q.titles, titlesLog: q.titlesLog, type: q.type, nomad: !!q.nomad, civ: q.civ, theoRel: q.theoRel, born: q.born, died: q.died, parents: q.parents, children: q.children,
                caps: q.caps.map((c: { year: number; city: number; r: number }) => [c.year, c.city, c.r]), vas: q.vas.slice(), ...(q.vas.length && { subjectTerms: q.subjectTerms }), peakN: q.peakN, peakYear: q.peakYear, heirOf: q.heirOf, ext: q.ext, restoreOf: q.restoreOf === undefined ? -1 : q.restoreOf, restoreYear: q.restoreYear, restoreRegions: q.restoreRegions || [], restoreOrigin: q.rtype === 'loyalist' && q.restoreOf !== undefined ? q.memoryRegion : -1, coreAtDeath: q.coreAtDeath || [], loose: q.loose || null, looseUntil: q.looseUntil === undefined ? null : q.looseUntil, pops: q.pops || [] };
            return archive;
        });
        const csr = (L: ArrayLike<number>) => {
            const per: number[][] = Array.from({ length: nR + 1 }, () => []);
            for (let i = 0; i < L.length; i += 3)
                per[L[i]].push(L[i + 1], L[i + 2]);
            const o = new Int32Array(nR + 2);
            for (let r = 1; r <= nR + 1; r++)
                o[r] = o[r - 1] + (r - 1 >= 1 ? per[r - 1].length / 2 : 0);
            const yy = new Float64Array(o[nR + 1]), vv = new Int32Array(o[nR + 1]);
            for (let r = 1; r <= nR; r++) {
                const l = per[r];
                for (let i = 0; i < l.length; i += 2) {
                    yy[o[r] + i / 2] = l[i];
                    vv[o[r] + i / 2] = l[i + 1];
                }
            }
            return { off: o, year: yy, val: vv };
        };
        // 省份配色：同时代相邻的省不同色（省的色相跨朝代不变）
        const padj = Array.from({ length: PV.length }, () => new Set<number>());
        {
            const pr = new Int32Array(nR + 1).fill(-1);
            const ord = [];
            for (let i = 0; i < pvLog.length; i += 3)
                ord.push(i);
            let li = 0;
            for (let y = ys; y <= E; y += TICK * 5) {
                while (li < ord.length && pvLog[ord[li] + 1] <= y) {
                    const i = ord[li++];
                    pr[pvLog[i]] = pvLog[i + 2];
                }
                for (const ed of RPol.edges) {
                    const a = pr[ed.a], b = pr[ed.b];
                    if (a >= 0 && b >= 0 && a !== b) {
                        padj[a].add(b);
                        padj[b].add(a);
                    }
                }
            }
        }
        const HUES = [8, 32, 52, 88, 128, 160, 188, 212, 238, 268, 292, 320];
        const hsl = (hh: any, s: any, l: any) => { hh = ((hh % 360) + 360) % 360 / 360; const f = (n: any) => { const k = (n + hh * 12) % 12, a = s * Math.min(l, 1 - l); return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); }; return [f(0), f(8), f(4)]; };
        const pslot = new Int16Array(PV.length).fill(-1);
        for (const X of PV) {
            const usedS = new Set();
            for (const o of padj[X.id])
                if (pslot[o] >= 0)
                    usedS.add(pslot[o]);
            let sl = -1;
            if (X.parents.length && pslot[X.parents[0]] >= 0 && !usedS.has(pslot[X.parents[0]]))
                sl = pslot[X.parents[0]];
            if (sl < 0)
                for (let t = 0; t < 36; t++) {
                    const c = ((X.id * 7 + t * 5) % 12) + 12 * ((X.id + Math.floor(t / 12)) % 3);
                    if (!usedS.has(c)) {
                        sl = c;
                        break;
                    }
                }
            if (sl < 0)
                sl = X.id % 36;
            pslot[X.id] = sl;
            X.color = hsl(HUES[sl % 12] + ((X.id * 11) % 9) - 4, [0.42, 0.38, 0.4][Math.floor(sl / 12)], [0.76, 0.83, 0.68][Math.floor(sl / 12)]);
        }
        const provincesPol = PV.map(X => ({ name: X.name, created: X.created, abolished: X.abolished, seats: X.seats, kind: X.kind, parents: X.parents, children: X.children, hist: X.hist, present: X.present, fromState: X.fromState, color: X.color, stage: X.stage, names: X.names, why: X.abolishWhy || null }));
        polities.forEach((q: any, i: any) => { const Q = PPol[i]; q.ideaAdopt = (Q.ideaAdopt || []).sort((a: any, b: any) => a[1] - b[1]); q.msys = Q.msys || []; q.rulers = Q.rulers; q.gov = Q.gov; q.ethos=Q.ethos;
            if (Q.authorityLog?.length) q.authorityLog = Q.authorityLog;
            if (Q.electorLog?.length) q.electorLog = Q.electorLog;
            q.houseName = Q.houseName; q.govStyle = Q.govStyle; if (Q.confedSince !== undefined) q.confedSince = Q.confedSince; if (Q.impAuthority !== undefined) q.impAuthority = +(Q.impAuthority).toFixed(2); if (Q.protectorate) q.protectorate = { ...Q.protectorate };
            if (Q.electorOf >= 0 && Q.electorOf === Q.liege && confedMemberPol(Q) &&
                isConfederationPolity(PPol[Q.liege]) && countConfedMembersPol(Q.liege) >= 4)
                q.electorOf = Q.electorOf;
            q.houses = (Q.houses || []).map((x: any) => [x[4] !== undefined ? x[4] : x[0], x[2], x[3], x[5], x[1], x[6]]); if (Q.theoRel !== undefined)
            q.theoRel = Q.theoRel; if (Q.theo !== undefined)
            q.theo = Q.theo; if (Q.settled !== undefined)
            q.settled = Q.settled; q.org = Q.org === undefined ? null : Q.org; q.lin = Q.lin; if (Q.outcome)
            q.outcome = Q.outcome; if (Q.colonialFrom !== undefined)
            q.colonialFrom = Q.colonialFrom; if (Q.rtype) {
            q.rebelName = Q.rebelName;
            q.rtype = Q.rtype;
            q.rebelGoal = Q.rebelGoal;
            q.rebelTargets = Q.rebelTargets;
            q.rebelSince = Q.rebelSince;
            q.rebelUntil = Q.rebelUntil === undefined ? Q.died : Q.rebelUntil;
        } if (Q.republic)
            q.republic = true; q.emp = Q.emp ? Q.emp.slice() : null; if (Q.king !== undefined)
            q.king = Q.king; });
        const uS = (unrestSamples as any).length / 2, uYears = new Float32Array(uS), uData = new Uint8Array(uS * (nR + 1));
        for (let i = 0; i < uS; i++) {
            uYears[i] = (unrestSamples as any)[2 * i];
            uData.set((unrestSamples as any)[2 * i + 1], i * (nR + 1));
        }
