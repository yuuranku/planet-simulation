        // ---------- 4. 基础高程（粗网格） ----------
        progressPl('地壳均衡', 0.2);
        const base = new Float32Array(cNPl);
        for (let y = 0; y < cH; y++)
            for (let x = 0; x < cW; x++) {
                const i = y * cW + x, c = crust[i];
                const px = CPl.cosLat[y] * CPl.cosLon[x], py = CPl.cosLat[y] * CPl.sinLon[x], pz = CPl.sinLat[y];
                let e: number;
                if (c < 0.3)
                    e = -4500 + 700 * fbm3Pl(nE, px * 4, py * 4, pz * 4, 3);
                else if (c < 0.45)
                    e = -4500 + 4340 * smoothPl(0.3, 0.45, c);
                else if (c < 0.52)
                    e = -160 + 200 * (c - 0.45) / 0.07;
                else
                    e = 40 + 520 * (c - 0.52) / 0.48;
                if (c > 0.5) {
                    const land = smoothPl(0.5, 0.65, c);
                    if (cfg.interior === 0)
                        e = 40 + (e - 40) * 0.55 - 120 * land * smoothPl(0.1, 0.5, fbm3Pl(nG, px * 2.2, py * 2.2, pz * 2.2, 3));
                    if (cfg.interior === 1) {
                        e += 1150 * land * smoothPl(0.22, 0.42, fbm3Pl(nG, px * 2.4, py * 2.4, pz * 2.4, 4));
                        e -= 300 * land * smoothPl(0.25, 0.5, -fbm3Pl(nF, px * 2.8, py * 2.8, pz * 2.8, 3));
                    }
                    if (cfg.interior === 2)
                        e += 900 * land * ridged3Pl(nG, px * 3.2, py * 3.2, pz * 3.2, 4);
                }
                base[i] = e;
            }
