        // ---------- 3. 拓扑序（Kahn）与径流累积 ----------
        progress('河流流量', 0.83);
        const cellKm = 2 * Math.PI * cfg.radius / W;
        const mmKm2PerYear = 3.17e-5; // 1 mm/year over 1 km², in m³/s
        const rowArea = new Float32Array(H);
        for (let y = 0; y < H; y++)
            rowArea[y] = cellKm * cellKm * P.F.cosLat[y] * mmKm2PerYear;
        const q = new Float32Array(N);
        const qs = annualOnly ? [] : Array.from({ length: 4 }, () => new Float32Array(N));
        const depths = annualOnly ? null : new Float64Array(4);
        for (let i = 0; i < N; i++) {
            if (ocean[i]) continue;
            const area = rowArea[Math.floor(i / W)];
            q[i] = runoffSeasons(Cl, i, eD[i], depths) * area;
            for (let s = 0; s < qs.length; s++) qs[s][i] = depths[s] * area * 4;
        }
        const cutMask = new Uint8Array(N);
        if (cut)
            for (const i of cut)
                if (i >= 0 && i < N) cutMask[i] = 1;
        const { basin } = accumulateRunoff(down, ocean, cutMask, q, qs);
        // ---------- 流域 ----------
        progress('流域划分', 0.85);
        const bArea = new Map();
        for (let i = 0; i < N; i++)
            if (basin[i] >= 0)
                bArea.set(basin[i], (bArea.get(basin[i]) || 0) + rowArea[(i / W) | 0]);
        const topB = [...bArea.entries()].sort((a, b) => b[1] - a[1]).slice(0, 90);
        const bIdx = new Map();
        topB.forEach(([b], k) => bIdx.set(b, k + 1));
        const basinId = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            if (basin[i] >= 0)
                basinId[i] = bIdx.get(basin[i]) || 0;
