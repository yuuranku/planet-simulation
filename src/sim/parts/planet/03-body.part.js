        const rnd = mulberry32(cfg.seed);
        const W = cfg.W, H = cfg.H;
        const cW = Math.min(W, 544), cH = cW / 2;
        const C = grid(cW, cH), F = grid(W, H);
        const cN = C.N;
        const nA = simplex3(cfg.seed + 11), nB = simplex3(cfg.seed + 12), nC = simplex3(cfg.seed + 13);
        const nD = simplex3(cfg.seed + 14), nE = simplex3(cfg.seed + 15), nF = simplex3(cfg.seed + 16), nG = simplex3(cfg.seed + 17);
        // 地形 v2（新世界）：岛屿分型、沿岸性格、极地岸线与内陆起伏分区。旧存档（无版本或 v1）逐字节沿用原算法
        const V2 = (cfg.terrainV | 0) >= 2;
        const nPw = simplex3(cfg.seed + 51), nCh = simplex3(cfg.seed + 52), nCr = simplex3(cfg.seed + 53), nCt = simplex3(cfg.seed + 54);
        const nHl = simplex3(cfg.seed + 55), nHr = simplex3(cfg.seed + 56), nHw = simplex3(cfg.seed + 57);
