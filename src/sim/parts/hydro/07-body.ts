        // ---------- 4. 河道筛选 ----------
        progressHyd('河道描绘', 0.86);
        let landN = 0;
        const qa: number[] = [];
        for (let i = 0; i < NHyd; i++)
            if (!oceanHyd[i] && !lakeHyd[i]) {
                landN++;
                if (qHyd[i] > 30)
                    qa.push(qHyd[i]);
            }
        qa.sort((a, b) => b - a);
        const defaultThreshold = (cfgHyd.channelThreshold ?? 1) * Math.max(60, qa[Math.min(qa.length - 1, Math.floor(landN * 0.03))] || 60);
        const riverProgram = cfgHyd.modPrograms?.length ? G.ModManifest.compilePrograms(cfgHyd.modPrograms)['water.riverThreshold'] : null;
        const qthHyd = riverProgram ? Math.min(1e10, Math.max(1,riverProgram(defaultThreshold,landN))) : defaultThreshold;
        const mainQ = qthHyd * 8;
        // 手绘河流的源头水量不够成河时补上泉水（小河 / 中河 / 大河），一路加到河口；遇到截断处就此渗入地下
        // 曲线河（1.6.4）每段可定宽度：第一段与旧版一样只补不减；之后设了宽度的段在段首补泉水变宽，或让多出的水渗入地下变窄；“自动”段随汇入的水量自然变化
        const RIVER_Q = [1.6, 6, 30, 120];
        const riverWidthsByCell = new Map<number, number>(), riverEditsByCell = new Map<number, number>(), riverVertexWidths = new Map<any, any>(), nativeRiverWidths = new Map<any, any>();
        const flowBeforeDraw: any = edits ? new Map<any, any>() : null;
        const shiftFlow = (from: number, delta: number) => {
            for (let c = from, n = 0; c >= 0 && n < NHyd; c = down[c], n++) {
                if (cut?.has(c))
                    break;
                const before = qHyd[c], after = Math.max(0, before + delta);
                if (!flowBeforeDraw.has(c)) flowBeforeDraw.set(c, before);
                qHyd[c] = after;
                // 泉源全年补水。渗漏按各季流量等比例扣除，四季平均始终等于年流量。
                for (const season of qs) season[c] = delta >= 0 ? season[c] + delta : before > 0 ? season[c] * after / before : 0;
                if (oceanHyd[c])
                    break;
            }
        };
        if (edits)
            for (const { id, cells, s, seg, w, native } of edits.paths) {
                if (native) {
                    // The pen can share drainage cells with another reach at a confluence.
                    // Match the original visible reach before applying any widths to it.
                    const vertices = new Map<any, any>(), byCell = new Map<any, any>();
                    for (let i = 0, part = 0; i < native.p.length / 2; i++) {
                        while (part + 1 < w.length && native.j[part + 1] <= i) part++;
                        vertices.set(riverVertexKey(native.p[2 * i] * WHyd, native.p[2 * i + 1] * HHyd, WHyd), w[part]);
                    }
                    for (let h = 0; h < cells.length; h++) byCell.set(cells[h], w[seg[h]]);
                    const first = riverVertexKey(native.p[0] * WHyd, native.p[1] * HHyd, WHyd);
                    nativeRiverWidths.set(native.channel.start, { id, first, vertices, byCell });
                    continue;
                }
                if (!cells.length) continue;
                const vertices: any = w && new Map<any, any>();
                for (let h = 0; h < cells.length; h++) {
                    const cell = cells[h];
                    riverEditsByCell.set(cell, id);
                    if (!w) continue;
                    riverWidthsByCell.set(cell, w[seg[h]]);
                    // A control point can divide two widths inside one drainage cell.
                    for (const [x, y, part] of edits.exact.get(cell) || [])
                        if (part !== undefined) vertices.set(riverVertexKey(x, y, WHyd), w[part]);
                }
                if (vertices) riverVertexWidths.set(id, vertices);
                if (!w) {
                    const src = cells[0], need = qthHyd * RIVER_Q[s - 1] - qHyd[src];
                    if (need > 0 && !cut?.has(src))
                        shiftFlow(src, need);
                    continue;
                }
                for (let h = 0; h < cells.length; h++) {
                    const metres = w[seg[h]];
                    if (h && seg[h] === seg[h - 1])
                        continue;
                    const c = cells[h];
                    if (!metres || cut?.has(c))
                        continue;
                    const delta = qthHyd * (1.35 + (metres / 60) ** 1.45) - qHyd[c];
                    if (delta > 0 || h && delta < 0)
                        shiftFlow(c, delta);
                }
            }
        // 谷地支撑：局部均值 − 高程（相对局部起伏归一）
        const r = Math.max(2, Math.round(Math.min(WHyd, HHyd) * 0.006));
        const ls = new Float32Array(NHyd), lc = new Float32Array(NHyd);
        {
            const tmpS = new Float32Array(NHyd), tmpC = new Float32Array(NHyd);
            for (let y = 0; y < HHyd; y++) {
                let s = 0, c = 0;
                const o = y * WHyd;
                for (let k = -r; k <= r; k++) {
                    const j = o + ((k % WHyd) + WHyd) % WHyd;
                    if (!oceanHyd[j]) {
                        s += eHyd[j];
                        c++;
                    }
                }
                for (let x = 0; x < WHyd; x++) {
                    tmpS[o + x] = s;
                    tmpC[o + x] = c;
                    const a = o + (x + r + 1) % WHyd, b = o + ((x - r) % WHyd + WHyd) % WHyd;
                    if (!oceanHyd[a]) {
                        s += eHyd[a];
                        c++;
                    }
                    if (!oceanHyd[b]) {
                        s -= eHyd[b];
                        c--;
                    }
                }
            }
            for (let x = 0; x < WHyd; x++) {
                let s = 0, c = 0;
                for (let k = -r; k <= r; k++) {
                    const yy = Math.min(HHyd - 1, Math.max(0, k));
                    s += tmpS[yy * WHyd + x];
                    c += tmpC[yy * WHyd + x];
                }
                for (let y = 0; y < HHyd; y++) {
                    ls[y * WHyd + x] = s;
                    lc[y * WHyd + x] = c;
                    const a = Math.min(HHyd - 1, y + r + 1) * WHyd + x, b = Math.max(0, y - r) * WHyd + x;
                    s += tmpS[a] - tmpS[b];
                    c += tmpC[a] - tmpC[b];
                }
            }
        }
        const depth = new Float32Array(NHyd);
        const pos: number[] = [];
        for (let i = 0; i < NHyd; i++) {
            if (oceanHyd[i] || lc[i] <= 0)
                continue;
            const d = ls[i] / lc[i] - eHyd[i];
            if (d > 0) {
                depth[i] = d;
                pos.push(d);
            }
        }
        pos.sort((a, b) => a - b);
        const dScale = pos.length ? Math.max(1, pos[Math.floor(pos.length * 0.9)]) : 1;
        const supported = new Uint8Array(NHyd);
        for (let i = 0; i < NHyd; i++)
            if (depth[i] / dScale >= 0.08)
                supported[i] = 1;
        {
            const dist = new Int32Array(NHyd).fill(-1), maxD = Math.max(3, r);
            for (let i = 0; i < NHyd; i++)
                if (supported[i])
                    dist[i] = 0;
            for (let k = nOrdHyd - 1; k >= 0; k--) {
                const i = orderHyd[k], d = down[i];
                if (d < 0 || dist[i] === 0)
                    continue;
                const td = dist[d];
                if (td >= 0 && td < maxD) {
                    dist[i] = td + 1;
                    supported[i] = 1;
                }
            }
        }
        const stream = new Uint8Array(NHyd), abandoned = edits?.replaced;
        for (let i = 0; i < NHyd; i++) {
          const d = down[i];
          if (oceanHyd[i] || lakeHyd[i] || d < 0 || qHyd[i] < qthHyd || abandoned?.has(i)) continue;
          // 宽阔冲积平原可能完全没有可辨谷地。只让已经汇集足量来水的河段成河。
          const alluvial = qHyd[i] >= 1.8 * qthHyd && Math.abs(eHyd[i] - eHyd[d]) < lowGrade * 0.35 &&
            Math.abs(ls[i] / lc[i] - eHyd[i]) < lowGrade * 0.35;
          if (supported[i] || alluvial || qHyd[i] >= mainQ) stream[i] = 1;
        }
        // 并行河道非极大抑制：源头分支若大部分与更大的另一河道相距 ≤ 2 格并行，则删除
        const incomingS = () => { const inc = new Uint8Array(NHyd); for (let i = 0; i < NHyd; i++)
            if (stream[i] && down[i] >= 0 && stream[down[i]])
                inc[down[i]]++; return inc; };
        for (let pass = 0; pass < 2; pass++) {
            const inc = incomingS(), branchOf = new Int32Array(NHyd).fill(-1), branches: any[] = [];
            for (let s = 0; s < NHyd; s++) {
                if (!stream[s] || inc[s])
                    continue;
                const path = [];
                let c = s;
                while (c >= 0 && stream[c] && (c === s || inc[c] === 1) && path.length < 4000) {
                    path.push(c);
                    branchOf[c] = branches.length;
                    c = down[c];
                }
                branches.push(path);
            }
            let removed = 0;
            branches.forEach((path, bi) => {
                if (path.length < 3)
                    return;
                let par = 0;
                for (const c of path) {
                    let hit = false;
                    const y = (c / WHyd) | 0, x = c - y * WHyd;
                    for (let dy = -2; dy <= 2 && !hit; dy++)
                        for (let dx = -2; dx <= 2 && !hit; dx++) {
                            if (!dx && !dy)
                                continue;
                            const yy = y + dy;
                            if (yy < 0 || yy >= HHyd)
                                continue;
                            const j = yy * WHyd + ((x + dx) % WHyd + WHyd) % WHyd;
                            if (stream[j] && branchOf[j] !== bi && qHyd[j] > qHyd[c] * 1.5 && !(down[c] === j))
                                hit = true;
                        }
                    if (hit)
                        par++;
                }
                if (par > path.length * 0.6 && qHyd[path[path.length - 1]] < mainQ) {
                    for (const c of path)
                        stream[c] = 0;
                    removed++;
                }
            });
            if (!removed)
                break;
        }
        // 剪掉过短的源头支流（迭代）
        const minLen = Math.max(3, Math.round(Math.min(WHyd, HHyd) * 0.0036));
        for (let it = 0; it < 6; it++) {
            const inc = incomingS();
            let removed = 0;
            for (let s = 0; s < NHyd; s++) {
                if (!stream[s] || inc[s])
                    continue;
                const path = [];
                let c = s;
                while (c >= 0 && stream[c] && (c === s || inc[c] === 1) && path.length <= minLen) {
                    path.push(c);
                    c = down[c];
                }
                if (path.length < minLen && c >= 0 && stream[c]) {
                    for (const p of path)
                        stream[p] = 0;
                    removed++;
                }
            }
            if (!removed)
                break;
        }
        const drawnChannels: any = edits?.paths.length ? new Set<any>() : null;
        // 手绘河道一定成河（不受谷地支撑与短支流剪枝影响）
        if (edits)
            for (const { cells, native } of edits.paths) {
                if (native) continue;
                for (const c of cells)
                    if (!oceanHyd[c] && !lakeHyd[c] && !cut?.has(c) && down[c] >= 0) {
                        drawnChannels.add(c);
                        stream[c] = 1;
                    }
            }
        // 新添的泉水有时会让手绘末端以下的普通坡面也达到成河流量；这些段同样只输水。
        if (drawnChannels)
            for (const [cell, naturalFlow] of flowBeforeDraw)
                if (stream[cell] && naturalFlow < qthHyd) drawnChannels.add(cell);
        // 沿流向闭合：任一河道格一路连到海、湖或终点
        { // 湖泊也参与闭合：大河穿湖而过不断流，外流湖都从出口接出河道（湖不再“只进不出”）；源头剪枝与并行抑制删掉的出湖河段在此补回
            const wetL = Uint8Array.from(lakeHyd);
            for (let k = 0; k < nOrdHyd; k++) {
                const i = orderHyd[k], d = down[i];
                if (d < 0 || oceanHyd[d] || cut?.has(d) || abandoned?.has(d))
                    continue;
                if (stream[i] || wetL[i]) {
                    if (lakeHyd[d])
                        wetL[d] = 1;
                    else {
                        if (!stream[d] && drawnChannels?.has(i)) drawnChannels.add(d);
                        stream[d] = 1;
                    }
                }
            }
            // 没有河流注入的 1～5 格内流小水洼不算湖（湿润平原上零散的“死水点”），只保留作为河流终点的尾闾湖
            const seen = new Uint8Array(NHyd);
            for (let s0 = 0; s0 < NHyd; s0++) {
                if (!lakeHyd[s0] || seen[s0])
                    continue;
                const c = [s0];
                seen[s0] = 1;
                for (let h = 0; h < c.length; h++)
                    for (let k = 0; k < 8; k += 2) {
                        const j = nbHyd(c[h], k);
                        if (j >= 0 && lakeHyd[j] && !seen[j]) {
                            seen[j] = 1;
                            c.push(j);
                        }
                    }
                if (c.length >= 6 || authored && c.some(i => inputLakes?.[i] || kept?.[i] >= 2))
                    continue;
                let fed = false;
                for (const i of c)
                    for (let k = 0; k < 8 && !fed; k++) {
                        const j = nbHyd(i, k);
                        if (j >= 0 && stream[j] && down[j] === i)
                            fed = true;
                    }
                if (!fed)
                    for (const i of c)
                        lakeHyd[i] = 0;
            }
        }
