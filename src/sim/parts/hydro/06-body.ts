declare const annualOnly: any;
        // ---------- 3. 拓扑序（Kahn）与径流累积 ----------
        progressHyd('河流流量', 0.83);
        const cellKmHyd = 2 * Math.PI * cfgHyd.radius / WHyd;
        const mmKm2PerYear = 3.17e-5; // 1 mm/year over 1 km², in m³/s
        const rowArea = new Float32Array(HHyd);
        for (let y = 0; y < HHyd; y++)
            rowArea[y] = cellKmHyd * cellKmHyd * PHyd.F.cosLat[y] * mmKm2PerYear;
        const qHyd = new Float32Array(NHyd);
        const qs: any = annualOnly ? [] : Array.from({ length: 4 }, () => new Float32Array(NHyd));
        const depths: any = annualOnly ? null : new Float64Array(4);
        for (let i = 0; i < NHyd; i++) {
            if (oceanHyd[i]) continue;
            const area = rowArea[Math.floor(i / WHyd)];
            qHyd[i] = runoffSeasons(ClHyd, i, eD[i], depths) * area;
            for (let s = 0; s < qs.length; s++) qs[s][i] = depths[s] * area * 4;
        }
        const cutMask = new Uint8Array(NHyd);
        if (cut)
            for (const i of cut)
                if (i >= 0 && i < NHyd) cutMask[i] = 1;
        const { basin, order: orderHyd, nOrd: nOrdHyd } = accumulateRunoff(down, oceanHyd, cutMask, qHyd, qs);
        // ---------- 流域 ----------
        progressHyd('流域划分', 0.85);
        const bArea = new Map<any, any>();
        for (let i = 0; i < NHyd; i++)
            if (basin[i] >= 0)
                bArea.set(basin[i], (bArea.get(basin[i]) || 0) + rowArea[(i / WHyd) | 0]);
        const topB = [...bArea.entries()].sort((a, b) => b[1] - a[1]).slice(0, 90);
        const bIdx = new Map<any, any>();
        topB.forEach(([b], k) => bIdx.set(b, k + 1));
        const basinId = new Uint8Array(NHyd);
        for (let i = 0; i < NHyd; i++)
            if (basin[i] >= 0)
                basinId[i] = bIdx.get(basin[i]) || 0;
