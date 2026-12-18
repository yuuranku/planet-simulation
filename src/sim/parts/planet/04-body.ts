        // ---------- 1. 板块 ----------
        progressPl('板块漂移', 0.02);
        const PPl = cfg.plates;
        const seeds: [number, number, number][] = [], wts: number[] = [];
        for (let p = 0; p < PPl; p++) {
            let s!: [number, number, number], ok = false;
            for (let t = 0; t < 60 && !ok; t++) {
                s = randUnit(rndPl);
                ok = true;
                for (const q of seeds)
                    if (ang(...s, ...q) < 140 / Math.sqrt(PPl)) {
                        ok = false;
                        break;
                    }
            }
            seeds.push(s);
            wts.push(0.72 + 0.6 * rndPl());
        }
        const plate = new Uint8Array(cNPl);
        const qx = new Float32Array(cNPl), qy = new Float32Array(cNPl), qz = new Float32Array(cNPl); // 扭曲后的坐标
        for (let y = 0; y < cH; y++)
            for (let x = 0; x < cW; x++) {
                const i = y * cW + x;
                const px = CPl.cosLat[y] * CPl.cosLon[x], py = CPl.cosLat[y] * CPl.sinLon[x], pz = CPl.sinLat[y];
                let wx = px + 0.32 * fbm3Pl(nA, px * 1.6, py * 1.6, pz * 1.6, 4);
                let wy = py + 0.32 * fbm3Pl(nB, px * 1.6, py * 1.6, pz * 1.6, 4);
                let wz = pz + 0.32 * fbm3Pl(nC, px * 1.6, py * 1.6, pz * 1.6, 4);
                const l = Math.hypot(wx, wy, wz);
                wx /= l;
                wy /= l;
                wz /= l;
                qx[i] = wx;
                qy[i] = wy;
                qz[i] = wz;
                let best = 1e9, bp = 0;
                for (let p = 0; p < PPl; p++) {
                    const s = seeds[p], d = (1 - (wx * s[0] + wy * s[1] + wz * s[2])) / (wts[p] * wts[p]);
                    if (d < best) {
                        best = d;
                        bp = p;
                    }
                }
                plate[i] = bp;
            }
        const poles: ArrayLike<number>[] = [], omega: number[] = [];
        const rotation = cfg.modPrograms?.length ? G.ModManifest.compilePrograms(cfg.modPrograms)['geology.rotation'] : null;
        for (let p = 0; p < PPl; p++) {
            poles.push(randUnit(rndPl));
            const speed = (0.35 + 0.85 * rndPl()) * cfg.activity * (cfg.plateSpeed ?? 1);
            omega.push(rotation ? Math.min(10, Math.max(0, rotation(speed,p,PPl,cfg.activity))) : speed);
        }
        const vel = (p: number, x: number, y: number, z: number) => { const e = poles[p], w = omega[p]; return [w * (e[1] * z - e[2] * y), w * (e[2] * x - e[0] * z), w * (e[0] * y - e[1] * x)]; };
