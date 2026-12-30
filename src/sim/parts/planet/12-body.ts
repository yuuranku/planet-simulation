        // ---------- 9. 湖海同生（1.4.6 起）：被陆地围住、未达内陆海规模的水域就是湖 ----------
        // 它们与海洋在同一次海平面切割中成形，又经过同样的岬湾与陆架塑造，湖岸与海岸同出一源。
        // 这里把每个湖盆整体抬到湖岸最低处（溢出口）的高度之下：湖底保留原有水深起伏（不深过湖岸），湖面之后由水文按水量平衡定出——
        // 湿润区蓄满、从溢出口流出成河；干旱区蒸发大于来水，退成咸水湖或盐沼。湖岸过低（< 3 m）时把湖岸一圈垫到 3.5 m，保证湖盆可蓄水。
        let lakeSeed: Uint8Array | null = null;
        if (!outlinePl) {
            const N0 = WPl * HPl, comp = new Int32Array(N0).fill(-1), comps: number[][] = [];
            const nb4 = (i: number, out: number[]) => { const y = (i / WPl) | 0, x = i - y * WPl; out[0] = y * WPl + (x + 1) % WPl; out[1] = y * WPl + (x - 1 + WPl) % WPl; out[2] = y > 0 ? i - WPl : -1; out[3] = y < HPl - 1 ? i + WPl : -1; return out; };
            const nbuf = [0, 0, 0, 0];
            for (let s0 = 0; s0 < N0; s0++) {
                if (elev[s0] > 0 || comp[s0] >= 0)
                    continue;
                const list = [s0];
                comp[s0] = comps.length;
                for (let h = 0; h < list.length; h++)
                    for (const j of nb4(list[h], nbuf))
                        if (j >= 0 && elev[j] <= 0 && comp[j] < 0) {
                            comp[j] = comps.length;
                            list.push(j);
                        }
                comps.push(list);
            }
            let main = 0;
            comps.forEach((c, k) => { if (c.length > comps[main].length)
                main = k; });
            const inlandSeaMin = Math.round(N0 * 0.0012);
            lakeSeed = new Uint8Array(N0);
            for (let k = 0; k < comps.length; k++) {
                const list = comps[k];
                if (k === main || list.length >= inlandSeaMin)
                    continue;
                const rim: number[] = [];
                let r = Infinity, dMax = 0;
                for (const i of list) {
                    dMax = Math.max(dMax, -elev[i]);
                    for (const j of nb4(i, nbuf))
                        if (j >= 0 && elev[j] > 0) {
                            rim.push(j);
                            if (elev[j] < r)
                                r = elev[j];
                        }
                }
                if (!rim.length)
                    continue;
                if (list.length < 6) {
                    for (const i of list)
                        elev[i] = Math.max(1, r * 0.9);
                    continue;
                } // 一两格的小水洼：并入陆地
                const Ls = Math.max(r, 3);
                if (r < 3)
                    for (const j of rim)
                        if (elev[j] < Ls + 0.5)
                            elev[j] = Ls + 0.5;
                for (const i of list) {
                    elev[i] = Ls - 0.6 - Math.min(Ls - 1.6, -elev[i]);
                    lakeSeed[i] = 1;
                }
                void dMax;
            }
        }
        // 高山略作压缩，避免极端值
        if (outlinePl)
            outlinePl.finish(elev);
        let maxE = 0, minE = 0;
        for (let i = 0; i < elev.length; i++) {
            const e = elev[i];
            if (!outlinePl?.lock[i] && e > 5500)
                elev[i] = 5500 + (e - 5500) * 0.35;
            else if (!outlinePl?.lock[i] && e < -7000)
                elev[i] = -7000 + (e + 7000) * 0.4;
            if (elev[i] > maxE)
                maxE = elev[i];
            if (elev[i] < minE)
                minE = elev[i];
        }
        // @ts-ignore 段内 return 在拼装后回到函数内，单独成段时是顶层 return
        return {
            W: WPl, H: HPl, F: FPl, C: CPl, cW, cH, elev, coreOf, cores: coresPl, polar, newWorld: newWorldPl, ...plateData(),
            maxE, minE, upsample, downsample, lakeSeed
        };
        function plateData() {
            // 板块信息
            const plates: {
                id: number; n: number; cont: number; sx: number; sy: number; sz: number; speed: number;
                lat?: number; lon?: number; ve?: number; vn?: number; continental?: boolean; area?: number;
            }[] = [];
            for (let p = 0; p < PPl; p++)
                plates.push({ id: p, n: 0, cont: 0, sx: 0, sy: 0, sz: 0, speed: 0 });
            for (let y = 0; y < cH; y++)
                for (let x = 0; x < cW; x++) {
                    const i = y * cW + x, p = plates[plate[i]], w = CPl.cosLat[y];
                    const a = [CPl.cosLat[y] * CPl.cosLon[x], CPl.cosLat[y] * CPl.sinLon[x], CPl.sinLat[y]];
                    p.n += w;
                    p.cont += crust[i] > 0.5 ? w : 0;
                    p.sx += a[0] * w;
                    p.sy += a[1] * w;
                    p.sz += a[2] * w;
                }
            for (const p of plates) {
                const l = Math.hypot(p.sx, p.sy, p.sz) || 1;
                const c: [number, number, number] = [p.sx / l, p.sy / l, p.sz / l];
                p.lat = Math.asin(Math.max(-1, Math.min(1, c[2]))) / D2RPl;
                p.lon = Math.atan2(c[1], c[0]) / D2RPl;
                const v = vel(p.id, ...c);
                // 速度投影到当地东/北
                const east = [-Math.sin(p.lon * D2RPl), Math.cos(p.lon * D2RPl), 0];
                const north = [-Math.sin(p.lat * D2RPl) * Math.cos(p.lon * D2RPl), -Math.sin(p.lat * D2RPl) * Math.sin(p.lon * D2RPl), Math.cos(p.lat * D2RPl)];
                p.ve = v[0] * east[0] + v[1] * east[1] + v[2] * east[2];
                p.vn = v[0] * north[0] + v[1] * north[1] + v[2] * north[2];
                p.speed = Math.hypot(p.ve, p.vn) * 6.5; // cm/年
                p.continental = p.cont / p.n > 0.4;
                p.area = p.n;
            }
            // 边界线段（粗网格格边），按类型分组
            const bSegs: number[][] = [[], [], []]; // 0 汇聚 1 离散 2 转换
            const bMarks: number[] = [];
            const f = WPl / cW;
            for (let y = 0; y < cH; y++)
                for (let x = 0; x < cW; x++) {
                    const i = y * cW + x;
                    const r = y * cW + (x + 1) % cW, d = y < cH - 1 ? i + cW : -1;
                    for (const j of [r, d]) {
                        if (j < 0 || plate[j] === plate[i])
                            continue;
                        const conv = (bConv[i] + (bOther[j] === i ? bConv[j] : bConv[i])) / 2;
                        const t = conv > 0.12 ? 0 : conv < -0.12 ? 1 : 2;
                        if (j === r) {
                            bSegs[t].push((x + 1) * f, y * f, (x + 1) * f, (y + 1) * f);
                        }
                        else
                            bSegs[t].push(x * f, (y + 1) * f, (x + 1) * f, (y + 1) * f);
                        if (!(j === r && x === cW - 1) && ((x * 7 + y * 13) % 23) === 0) {
                            const a = cellXYZ(i), b = cellXYZ(j);
                            // 记录方向（指向 j 一侧），用于绘制齿/箭头
                            bMarks.push((x + (j === r ? 1 : 0.5)) * f, (y + (j === r ? 0.5 : 1)) * f, j === r ? 1 : 0, j === r ? 0 : 1, t, conv);
                            void a;
                            void b;
                        }
                    }
                }
            return { plate, crust, tectonic: tectonicPl, uplift, plates, bSegs: bSegs.map(a => Float32Array.from(a)), bMarks: Float32Array.from(bMarks),
                volcanoes: volcanoes.map((i: number) => [((i % cW) + 0.5) * f, (((i / cW) | 0) + 0.5) * f]) };
        }
