        const rndPl = mulberry32Pl(cfg.seed);
        const WPl = cfg.W, HPl = cfg.H;
        const cW = Math.min(WPl, 544), cH = cW / 2;
        const CPl = gridPl(cW, cH), FPl = gridPl(WPl, HPl);
        const cNPl = CPl.N;
        const nA = simplex3Pl(cfg.seed + 11), nB = simplex3Pl(cfg.seed + 12), nC = simplex3Pl(cfg.seed + 13);
        const nD = simplex3Pl(cfg.seed + 14), nE = simplex3Pl(cfg.seed + 15), nF = simplex3Pl(cfg.seed + 16), nG = simplex3Pl(cfg.seed + 17);
        // 地形 v2（新世界）：岛屿分型、沿岸性格、极地岸线与内陆起伏分区。旧存档（无版本或 v1）逐字节沿用原算法
        const V2 = (cfg.terrainV | 0) >= 2;
        const nPw = simplex3Pl(cfg.seed + 51), nCh = simplex3Pl(cfg.seed + 52), nCr = simplex3Pl(cfg.seed + 53), nCt = simplex3Pl(cfg.seed + 54);
        const nHl = simplex3Pl(cfg.seed + 55), nHr = simplex3Pl(cfg.seed + 56), nHw = simplex3Pl(cfg.seed + 57);
