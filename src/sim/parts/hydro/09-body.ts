        // ---------- 5b. 制图分级（原版 river_display：最长上游为主干，按长度分 世界/区域/地方/细部 四级） ----------
        const tiers = new Uint8Array(reaches.length).fill(3), stems: any[] = [];
        {
            const R = cfgHyd.radius, nR = reaches.length, startIdx = new Map<any, any>();
            meta.forEach((m, i) => { if (m.start >= 0 && !startIdx.has(m.start))
                startIdx.set(m.start, i); });
            const downR = new Int32Array(nR).fill(-1), lenKm = new Float64Array(nR), ink = new Float64Array(nR), yld = new Float64Array(nR);
            for (let i = 0; i < nR; i++) {
                const m = meta[i], L = reaches[i], n = L.length / 7;
                for (let k = 1; k < n; k++) {
                    const dx = L[k * 7] - L[k * 7 - 7], dy = L[k * 7 + 1] - L[k * 7 - 6], la = (90 - (L[k * 7 + 1] / HHyd) * 180) * Math.PI / 180;
                    ink[i] += Math.hypot(dx, dy);
                    lenKm[i] += Math.hypot(dx * Math.cos(la), dy) * 2 * Math.PI * R / WHyd;
                }
                for (let k = 0; k < n; k++)
                    yld[i] = Math.max(yld[i], L[k * 7 + 2]);
                if (m.kind === 'wrap')
                    downR[i] = i + 1 < nR && meta[i + 1].start === -1 ? i + 1 : -1;
                else if (m.kind === 'conf')
                    downR[i] = startIdx.has(m.cell) ? startIdx.get(m.cell) : -1;
                else if (m.kind === 'lake') {
                    let t = m.cell, g = 0;
                    while (t >= 0 && lakeHyd[t] && g++ < NHyd)
                        t = down[t];
                    downR[i] = t >= 0 && startIdx.has(t) ? startIdx.get(t) : -1;
                }
                if (downR[i] === i)
                    downR[i] = -1;
            }
            const incoming: any = Array.from({ length: nR }, () => []);
            for (let i = 0; i < nR; i++)
                if (downR[i] >= 0)
                    incoming[downR[i]].push(i);
            const pend = incoming.map((a: any) => a.length), queue: any[] = [], longest = Float64Array.from(lenKm), dom = new Int32Array(nR).fill(-1);
            for (let i = 0; i < nR; i++)
                if (!pend[i])
                    queue.push(i);
            for (let h = 0; h < queue.length; h++) {
                const i = queue[h];
                if (incoming[i].length) {
                    let best = -1;
                    for (const ch of incoming[i])
                        if (best < 0 || longest[ch] > longest[best] || (longest[ch] === longest[best] && yld[ch] > yld[best]))
                            best = ch;
                    dom[i] = best;
                    longest[i] += longest[best];
                }
                const t = downR[i];
                if (t >= 0 && --pend[t] === 0)
                    queue.push(t);
            }
            const circ = 2 * Math.PI * R, LIM = [[0.02, 1], [0.005, 2], [0.00125, Infinity]];
            const stack: any[] = [];
            for (let i = 0; i < nR; i++)
                if (downR[i] < 0)
                    stack.push([i, 1, 0]);
            const done = new Uint8Array(nR);
            while (stack.length) {
                let [i, depth, pt] = stack.pop();
                const stem: any[] = [];
                while (i >= 0 && !done[i]) {
                    stem.push(i);
                    done[i] = 1;
                    i = dom[i];
                }
                let phys = 0, pr = 0;
                for (const k of stem) {
                    phys += lenKm[k];
                    pr += ink[k];
                }
                let tier = 3;
                for (let t = 0; t < 3; t++)
                    if (depth <= LIM[t][1] && phys >= LIM[t][0] * circ && pr >= LIM[t][0] * WHyd) {
                        tier = t;
                        break;
                    }
                tier = Math.max(tier, pt);
                if (stem.length)
                    stems.push({ r: stem, tier, km: Math.round(phys), mouth: meta[stem[0]].kind });
                for (const k of stem) {
                    tiers[k] = tier;
                    for (const ch of incoming[k])
                        if (ch !== dom[k])
                            stack.push([ch, depth + 1, tier]);
                }
            }
        }
