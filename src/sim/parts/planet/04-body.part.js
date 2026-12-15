        // ---------- 1. 板块 ----------
        progress('板块漂移', 0.02);
        const P = cfg.plates;
        const seeds = [], wts = [];
        for (let p = 0; p < P; p++) {
            let s, ok = false;
            for (let t = 0; t < 60 && !ok; t++) {
                s = randUnit(rnd);
                ok = true;
                for (const q of seeds)
                    if (ang(...s, ...q) < 140 / Math.sqrt(P)) {
                        ok = false;
                        break;
                    }
            }
            seeds.push(s);
            wts.push(0.72 + 0.6 * rnd());
        }
        const plate = new Uint8Array(cN);
        const qx = new Float32Array(cN), qy = new Float32Array(cN), qz = new Float32Array(cN); // 扭曲后的坐标
        for (let y = 0; y < cH; y++)
            for (let x = 0; x < cW; x++) {
                const i = y * cW + x;
                const px = C.cosLat[y] * C.cosLon[x], py = C.cosLat[y] * C.sinLon[x], pz = C.sinLat[y];
                let wx = px + 0.32 * fbm3(nA, px * 1.6, py * 1.6, pz * 1.6, 4);
                let wy = py + 0.32 * fbm3(nB, px * 1.6, py * 1.6, pz * 1.6, 4);
                let wz = pz + 0.32 * fbm3(nC, px * 1.6, py * 1.6, pz * 1.6, 4);
                const l = Math.hypot(wx, wy, wz);
                wx /= l;
                wy /= l;
                wz /= l;
                qx[i] = wx;
                qy[i] = wy;
                qz[i] = wz;
                let best = 1e9, bp = 0;
                for (let p = 0; p < P; p++) {
                    const s = seeds[p], d = (1 - (wx * s[0] + wy * s[1] + wz * s[2])) / (wts[p] * wts[p]);
                    if (d < best) {
                        best = d;
                        bp = p;
                    }
                }
                plate[i] = bp;
            }
        const poles = [], omega = [];
        for (let p = 0; p < P; p++) {
            poles.push(randUnit(rnd));
            omega.push((0.35 + 0.85 * rnd()) * cfg.activity);
        }
        const vel = (p, x, y, z) => { const e = poles[p], w = omega[p]; return [w * (e[1] * z - e[2] * y), w * (e[2] * x - e[0] * z), w * (e[0] * y - e[1] * x)]; };
