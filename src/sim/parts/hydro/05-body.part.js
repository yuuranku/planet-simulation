        // ---------- 2. 流向：最陡下降；平地按到出水口的加权距离 ----------
        const down = new Int32Array(N).fill(-1);
        const flatDist = new Int32Array(N).fill(-1);
        const fh = new Heap(1 << 18);
        const drift = floodplainDrift(W, H, cfg.seed);
        const lowGrade = Math.max(3, Math.min(45, cellKm0 * 0.65));
        const fixedWater = i => lake[i] && (inputLakes?.[i] || kept?.[i] >= 2);
        const cutsDryCorner = (i, j, k) => {
            if (!(k & 1) || (!fixedWater(i) && !fixedWater(j)) || (!ocean[i] && !lake[i]) || (!ocean[j] && !lake[j]))
                return false;
            const a = nb(i, k - 1), b = nb(i, (k + 1) & 7);
            return !lake[a] && !ocean[a] && !lake[b] && !ocean[b];
        };
        for (let i = 0; i < N; i++) {
            if (authored && endo[i] && fixedWater(i)) {
                flatDist[i] = 0;
                fh.push(i, 0);
                continue;
            }
            if (ocean[i] || (imported && endo[i]) || (!authored && inputLakes?.[i]))
                continue;
            let best = 0, bj = -1, touchesFlat = false;
            for (let k = 0; k < 8; k++) {
                const j = nb(i, k);
                if (j < 0 || (authored && cutsDryCorner(i, j, k)))
                    continue;
                const d = (filled[i] - filled[j]) / DL[k];
                if (d === 0) touchesFlat = true;
                if (d > best) {
                    best = d;
                    bj = j;
                }
            }
            if (bj >= 0 && best > 0) {
              if (best < lowGrade && !lake[i] && !ocean[bj] && !lake[bj]) {
                const [sx, sy] = drift(i);
                const weight = 1.25 * best * (1 - best / lowGrade);
                let score = -Infinity;
                for (let k = 0; k < 8; k++) {
                  const j = nb(i, k);
                  if (j < 0) continue;
                  const grade = (filled[i] - filled[j]) / DL[k];
                  if (grade < best * 0.45) continue;
                  const value = grade + weight * (sx * DX[k] + sy * DY[k]) / DL[k];
                  if (value > score) {
                    score = value;
                    bj = j;
                  }
                }
              }
              down[i] = bj;
              flatDist[i] = 0;
              // 只有邻接等高格的出口需要进入平地传播堆。
              if (touchesFlat) fh.push(i, 0);
            }
            else if (editorTerrain || surveyed) { // 与相邻的海面、尾闾湖面齐平（湖周填平的浅滩、下切到海平面以下的近岸河道）：直接汇入水面，不在岸边断流
                let wj = -1;
                for (let k = 0; k < 8; k++) {
                    const j = nb(i, k);
                    if (j >= 0 && (ocean[j] || endo[j] && lake[j]) && !cutsDryCorner(i, j, k) && filled[j] <= filled[i] && (wj < 0 || filled[j] < filled[wj]))
                        wj = j;
                }
                if (wj >= 0) {
                    down[i] = wj;
                    flatDist[i] = 0;
                    fh.push(i, 0);
                }
            }
        }
        // 平地（填洼后等高）：从有出口的格向内做加权 BFS，得到无环伪坡度
        while (fh.n) {
            const i = fh.pop(), di = flatDist[i];
            for (let k = 0; k < 8; k++) {
                const j = nb(i, k);
                if (j < 0 || ocean[j] || filled[j] !== filled[i] || (authored && cutsDryCorner(i, j, k)))
                    continue;
                const nd = di + DC[k];
                if (flatDist[j] < 0 || nd < flatDist[j]) {
                    flatDist[j] = nd;
                    fh.push(j, nd);
                }
            }
        }
        for (let i = 0; i < N; i++) {
            if (ocean[i] || (imported && endo[i]) || (!authored && inputLakes?.[i]) || down[i] >= 0 || flatDist[i] < 0)
                continue;
            let best = -Infinity, bj = -1, slope = 0, valley = -1;
            const flow = !lake[i] && !drawnBanks?.[i] ? drift(i) : null;
            for (let k = 0; k < 8; k++) {
                const j = nb(i, k);
                if (j < 0 || ocean[j] || filled[j] !== filled[i] || flatDist[j] < 0 || flatDist[j] >= flatDist[i] || (authored && cutsDryCorner(i, j, k)))
                    continue;
                const v = flow
                  ? (flatDist[i] - flatDist[j]) / DC[k] + 1.4 * (flow[0] * DX[k] + flow[1] * DY[k]) / DL[k]
                  : flatDist[i] - flatDist[j] - (k & 1 ? 1 : 0);
                if (v > best) {
                    best = v;
                    bj = j;
                }
                // The dry part of a drawn basin still has real valleys below the spill
                // level. Keep the decreasing flood rank, and follow them where possible.
                if (drawnBanks?.[i]) {
                    const grade = (e[i] - e[j]) / DL[k];
                    if (grade > slope) {
                        slope = grade;
                        valley = j;
                    }
                }
            }
            if (valley >= 0)
                bj = valley;
            down[i] = bj;
        }
        drawnBanks = null;
        let floodRank;
        if (surveyed) {
            // Preserve the geographic surface and use the final flood tree to
            // connect dry flats that lack a downhill D8 exit. Ranks prevent loops.
            floodRank = new Int32Array(N).fill(-1);
            for (let k = 0; k < nPop; k++) floodRank[popOrder[k]] = k;
            for (let k = 0; k < nPop; k++) {
                const i = popOrder[k], j = down[i];
                if (!ocean[i] && !lake[i] && (j < 0 || !ocean[j] && floodRank[j] >= k)) down[i] = from[i];
            }
        }
        // A fixed water surface drains as one body. Select a bank that already
        // drains below the lowest flood rank of the whole lake. Its downstream
        // chain therefore cannot return through a different part of the shoreline.
        const lower = (a, b) => floodRank ? floodRank[a] < floodRank[b]
            : filled[a] < filled[b] || (filled[a] === filled[b] && flatDist[a] < flatDist[b]);
        for (const cells of fixedLakes) {
            let lowest = cells[0], terminal = -1, outlet = -1;
            for (const i of cells) {
                if (lower(i, lowest))
                    lowest = i;
                if (endo[i] && (terminal < 0 || e[i] < e[terminal]))
                    terminal = i;
            }
            if (terminal < 0)
                for (const i of cells) {
                    const j = down[i];
                    if (j < 0 || lake[j] || (!ocean[j] && !lower(j, lowest)))
                        continue;
                    if (outlet < 0 || e[j] < e[down[outlet]] || (e[j] === e[down[outlet]] && lower(j, down[outlet])))
                        outlet = i;
                }
            if (surveyed && outlet < 0 && terminal < 0 && from[lowest] >= 0 && !lake[from[lowest]]) {
                outlet = lowest;
                down[outlet] = from[outlet];
            }
            const root = outlet >= 0 ? outlet : terminal >= 0 ? terminal : lowest, next = outlet >= 0 ? down[outlet] : -1;
            for (const i of cells)
                down[i] = -2;
            down[root] = next;
            cells.length = 1;
            cells[0] = root;
            for (let h = 0; h < cells.length; h++)
                for (let k = 0; k < 8; k += 2) {
                    const i = cells[h], j = nb(i, k);
                    if (j >= 0 && down[j] === -2) {
                        down[j] = i;
                        cells.push(j);
                    }
                }
        }
        fixedLakes.length = 0;
        const edits = cfg.riverEdits?.length ? applyRiverEdits(cfg.riverEdits, W, H, ocean, lake, down, nb) : null, cut = edits?.cut;
        // 湖泊已在第 1 步按水量平衡确定
