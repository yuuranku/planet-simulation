        // ---------- 6. 海平面：按面积加权分位数使陆地占比达标 ----------
        function seaLevelShift() {
            const hist = new Float64Array(2400); // -12000..12000, 10m 一档
            let tot = 0;
            for (let y = 0; y < HPl; y++) {
                const w = FPl.cosLat[y];
                tot += w * WPl;
                for (let x = 0; x < WPl; x++) {
                    let k = Math.floor((elev[y * WPl + x] + 12000) / 10);
                    k = k < 0 ? 0 : k > 2399 ? 2399 : k;
                    hist[k] += w;
                }
            }
            let acc = 0, k = 2399;
            for (; k >= 0; k--) {
                acc += hist[k];
                if (acc >= tot * cfg.land)
                    break;
            }
            return Math.max(0, k) * 10 - 12000;
        }
        function adjustSeaLevel() {
            if (outlinePl) {
                outlinePl.constrain(elev);
            }
            else {
                const sl = seaLevelShift();
                for (let i = 0; i < elev.length; i++)
                    elev[i] -= sl;
            }
        }
        adjustSeaLevel();
        // v2 岛屿在海平面定下之后安放：低平的珊瑚岛、几十米高的碎块也不会被整体海平面平移淹没或抬成大岛
        if (!outlinePl && V2)
            stampIslandsV2(elev, islets, WPl, HPl, cfg.seed);
