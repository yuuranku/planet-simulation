        // ---------- 5. 全分辨率合成 ----------
        progressPl('山脉细节', 0.26);
        // 粗网格 → 全分辨率：域扭曲 + 双线性采样。直接双线性放大会把粗网格的台阶留成笔直的南北/东西向海岸和方块岛；
        // 按平滑噪声把采样位置偏移约 1–2 个粗格，轮廓随之自然弯曲（低频决定大形，高频打碎残余直边）
        const nW1 = simplex3Pl(cfg.seed + 41), nW2 = simplex3Pl(cfg.seed + 42), WA = 3.2, fxC = cW / WPl, fyC = cH / HPl;
        const sampC = (src: ArrayLike<number>, sx: number, sy: number) => {
            if (sy < 0)
                sy = 0;
            if (sy > cH - 1)
                sy = cH - 1;
            const x0 = Math.floor(sx), y0 = Math.min(cH - 2, Math.floor(sy)), tx = sx - x0, ty = sy - y0;
            const xa = ((x0 % cW) + cW) % cW, xb = (xa + 1) % cW, r0 = y0 * cW, r1 = r0 + cW;
            return (src[r0 + xa] * (1 - tx) + src[r0 + xb] * tx) * (1 - ty) + (src[r1 + xa] * (1 - tx) + src[r1 + xb] * tx) * ty;
        };
        const nRPl = simplex3Pl(cfg.seed + 21), nS = simplex3Pl(cfg.seed + 22), nTPl = simplex3Pl(cfg.seed + 23);
        const elev = new Float32Array(WPl * HPl);
        const coastDetail = [60, 120, 230][cfg.coast];
        // v2 的低频分区场（沿岸性格、起伏分区、扭曲）在粗网格上求一次，全分辨率双线性取样
        let fCh: any = null, fHl: any = null, fWq: any = null;
        if (V2) {
            fCh = new Float32Array(cNPl);
            fHl = new Float32Array(cNPl);
            fWq = new Float32Array(cNPl);
            for (let y = 0; y < cH; y++)
                for (let x = 0; x < cW; x++) {
                    const i = y * cW + x, px = CPl.cosLat[y] * CPl.cosLon[x], py = CPl.cosLat[y] * CPl.sinLon[x], pz = CPl.sinLat[y];
                    fCh[i] = smoothPl(-0.35, 0.4, fbm3Pl(nCh, px * 3.4, py * 3.4, pz * 3.4, 3) + (cfg.coast - 1) * 0.18);
                    fHl[i] = smoothPl(-0.3, 0.5, fbm3Pl(nHl, px * 2.6, py * 2.6, pz * 2.6, 3));
                    fWq[i] = 0.02 * fbm3Pl(nHw, px * 9, py * 9, pz * 9, 2);
                }
        }
        for (let y = 0; y < HPl; y++) {
            if ((y & 63) === 0)
                progressPl('山脉细节', 0.26 + 0.12 * y / HPl);
            const cl = FPl.cosLat[y], sl = FPl.sinLat[y];
            for (let x = 0; x < WPl; x++) {
                const i = y * WPl + x, px = cl * FPl.cosLon[x], py = cl * FPl.sinLon[x], pz = sl;
                const wx = (nW1(px * 11, py * 11, pz * 11) * 0.7 + nW1(px * 29 + 5.1, py * 29, pz * 29) * 0.3) * WA + nW1(px * 75, py * 75 + 1.3, pz * 75) * 0.9, wy = (nW2(px * 11, py * 11, pz * 11) * 0.7 + nW2(px * 29, py * 29 + 3.7, pz * 29) * 0.3) * WA + nW2(px * 75 + 2.2, py * 75, pz * 75) * 0.9;
                const sxC = (x + 0.5) * fxC - 0.5 + wx / Math.max(0.2, cl), syC = (y + 0.5) * fyC - 0.5 + wy;
                const b = sampC(base, sxC, syC), u = sampC(uplift, sxC, syC);
                let e = b;
                const mtn = Math.min(1, Math.abs(u) / 1800);
                const rug = mtn > 0.0005 ? 0.5 + (ridged3Pl(nRPl, px * 7, py * 7, pz * 7, 4) - 0.5) * smoothPl(0, 0.08, mtn) : 0.5; // 平滑过渡，无开关式台阶
                e += u * (0.45 + 1.05 * rug);
                const det = fbm3Pl(nS, px * 16, py * 16, pz * 16, 3);
                if (V2) {
                    // 沿岸性格（低频，0 平直沙岸、冲积平原 → 1 崎岖岩岸、溺谷与近岸岛屿）：同一片大陆上岸线繁简交替，
                    // 沿岸丘陵探入海中形成岛屿与湾岔，近岸高程也不再只是离岸距离的函数（等高线不再一圈圈平行于岸线）
                    const gx0 = (x + 0.5) * fxC - 0.5, gy0 = (y + 0.5) * fyC - 0.5;
                    const ch = sampC(fCh, gx0, gy0), hl = sampC(fHl, gx0, gy0);
                    const nearC = Math.exp(-Math.abs(e) / 650);
                    // 内陆起伏分区：平原、丘陵、台地成片交替；丘陵区用扭曲的脊状噪声给出岗岳与沟谷，山地核心仍由板块隆升决定
                    const landW = smoothPl(-150, 250, b);
                    e += det * (b > 0 ? (110 + 260 * mtn) * (0.55 + 0.9 * hl) : 260);
                    if (landW > 0 && hl > 0.001) {
                        const wq = sampC(fWq, gx0, gy0);
                        e += landW * hl * (1 - 0.6 * mtn) * 360 * (ridged3Pl(nHr, (px + wq) * 24, (py - wq) * 24, (pz + wq) * 24, 4) - 0.36);
                    }
                    if (nearC > 0.01) {
                        e += nearC * coastDetail * (0.3 + 1.7 * ch) * (0.72 * fbm3Pl(nTPl, px * 40, py * 40, pz * 40, 3) + 0.28 * fbm3Pl(nCt, px * 110, py * 110, pz * 110, 2));
                        if (ch > 0.001)
                            e += nearC * ch * 420 * (ridged3Pl(nCr, px * 48, py * 48, pz * 48, 3) - 0.36);
                    }
                    elev[i] = e;
                    continue;
                }
                const near = Math.exp(-Math.abs(e) / 500);
                e += det * (b > 0 ? 160 + 260 * mtn : 260) + near * coastDetail * fbm3Pl(nTPl, px * 40, py * 40, pz * 40, 2);
                elev[i] = e;
            }
        }
        // 岛链 / 群岛按全分辨率绘制（小于粗网格一格的岛也能保留），形状带噪声扰动
        if (!outlinePl && !V2) {
            const nI = simplex3Pl(cfg.seed + 31), dLat = 180 / HPl, dLon = 360 / WPl;
            for (const isl of islets) {
                const cy = (90 - isl.lat) / dLat, cx = ((isl.lon + 180) % 360 + 360) % 360 / dLon, ry = Math.ceil(isl.r * 1.4 / dLat) + 1, rx = Math.ceil(isl.r * 1.4 / dLon / Math.max(0.25, Math.cos(isl.lat * D2RPl))) + 1;
                for (let yy = Math.max(0, Math.floor(cy - ry)); yy <= Math.min(HPl - 1, Math.ceil(cy + ry)); yy++)
                    for (let xo = -rx; xo <= rx; xo++) {
                        const xx = ((Math.floor(cx) + xo) % WPl + WPl) % WPl, i = yy * WPl + xx;
                        const la = 90 - (yy + 0.5) * dLat, lo = (xx + 0.5) * dLon - 180, c = fromLatLon(la, lo), d = ang(...c, ...fromLatLon(isl.lat, isl.lon));
                        const dn = d / isl.r + 0.35 * fbm3Pl(nI, c[0] * 60, c[1] * 60, c[2] * 60, 3);
                        if (dn < 1) {
                            const add = isl.h * (1 - dn * dn);
                            const target = Math.max(elev[i], -200 + add * 1.1);
                            elev[i] = target;
                        }
                    }
            }
        }
