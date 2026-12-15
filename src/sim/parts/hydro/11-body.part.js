        // ---------- 8. 湿地：低平、排水不畅、近河湖或多雨 ----------
        {
            const nearW = new Uint8Array(N); // 2 格内有河道或湖
            for (let i = 0; i < N; i++)
                if (stream[i] || lake[i]) {
                    const y = (i / W) | 0, x = i - y * W;
                    const riverFed = stream[i] && q[i] >= mainQ && qs.length && qs.some(season => season[i] > 1.25 * q[i]);
                    for (let dy = -2; dy <= 2; dy++) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= H)
                            continue;
                        for (let dx = -2; dx <= 2; dx++)
                            {
                                const n = yy * W + ((x + dx) % W + W) % W;
                                nearW[n] = Math.max(nearW[n], riverFed && Math.abs(dx) + Math.abs(dy) <= 1 ? 2 : 1);
                            }
                    }
                }
            for (let i = 0; i < N; i++) {
                if (ocean[i] || lake[i] || wetland[i] || deltaPlain[i])
                    continue;
                const kp = Cl.koppen ? Cl.koppen[i] : 255;
                if (kp >= 3 && kp <= 6 && nearW[i] !== 2) continue;
                const h = e[i];
                if (h > 220)
                    continue;
                const y = (i / W) | 0, x = i - y * W;
                let rel = 0;
                for (let k = 0; k < 8; k += 2) {
                    const j = nb(i, k);
                    if (j >= 0)
                        rel = Math.max(rel, Math.abs(e[j] - h));
                }
                const flat = rel < 28 || flatDist[i] > 0;
                const p = Cl.Pann[i], t = Cl.Tann[i];
                if (flat && (nearW[i] === 2 || (nearW[i] && (p > 620 || Cl.wetStress[i] > 155)) || p > 1400) && t > -6 && (filled[i] - h > 0.5 || h < 60 || (nearW[i] && rel < 14)))
                    wetland[i] = 1;
                void x;
            }
            // 潮滩盐沼：潮差越大，低平海岸越多
            if (tide > 0.3) {
                const tr = G.Noise.simplex2(cfg.seed + 777 * 3);
                for (let i = 0; i < N; i++) {
                    if (ocean[i] || lake[i] || wetland[i] || e[i] > 12)
                        continue;
                    let coast = false;
                    for (let k = 0; k < 8; k += 2) {
                        const j = nb(i, k);
                        if (j >= 0 && ocean[j]) {
                            coast = true;
                            break;
                        }
                    }
                    if (!coast)
                        continue;
                    const y = (i / W) | 0, x = i - y * W;
                    if (tr(x * 0.08, y * 0.08) * 0.5 + 0.5 < 0.25 + 0.45 * tide)
                        wetland[i] = 1;
                }
            }
            const seen = new Uint8Array(N);
            for (let s0 = 0; s0 < N; s0++) {
                if (!wetland[s0] || seen[s0])
                    continue;
                const comp = [s0];
                seen[s0] = 1;
                for (let h = 0; h < comp.length; h++)
                    for (let k = 0; k < 8; k += 2) {
                        const j = nb(comp[h], k);
                        if (j >= 0 && wetland[j] && !seen[j]) {
                            seen[j] = 1;
                            comp.push(j);
                        }
                    }
                if (comp.length < 8)
                    for (const i of comp)
                        wetland[i] = 0;
            }
        }
        // 面状地貌的平滑场（两次 3×3 盒滤波，边界圆顺、不成方块）
        const soft = (M) => {
            let A = Float32Array.from(M, v => v ? 1 : 0);
            for (let it = 0; it < 2; it++) {
                const B = new Float32Array(N);
                for (let y = 0; y < H; y++)
                    for (let x = 0; x < W; x++) {
                        let sum = 0, n = 0;
                        for (let dy = -1; dy <= 1; dy++) {
                            const yy = y + dy;
                            if (yy < 0 || yy >= H)
                                continue;
                            for (let dx = -1; dx <= 1; dx++) {
                                sum += A[yy * W + ((x + dx) % W + W) % W];
                                n++;
                            }
                        }
                        B[y * W + x] = sum / n;
                    }
                A = B;
            }
            return A;
        };
        const wetSoft = soft(wetland), deltaSoft = soft(deltaPlain);
