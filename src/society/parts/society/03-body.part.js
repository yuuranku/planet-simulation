        const speciesLibraries = G.HumanRules.species(cfg);
        const rnd = mulberry32(cfg.seed + 3030);
        const W = P.W / 2, H = P.H / 2, N = W * H, FW = P.W;
        const R = cfg.radius, cellKm = 2 * Math.PI * R / W;
        const era = cfg.era === 2 ? 'industrial' : 'preindustrial', AD = ADMIN[era];
        const histV = cfg.histV | 0; // 1.6.5 起的世界：通用的人口、城市与列国史规则（以地球史为参照校准）；没有它的旧世界按原规则重放
        const lat = new Float32Array(H), cosL = new Float32Array(H), area = new Float32Array(H);
        for (let y = 0; y < H; y++) {
            lat[y] = 90 - (y + 0.5) / H * 180;
            cosL[y] = Math.max(0.02, Math.cos(lat[y] * D2R));
            const a = (90 - y / H * 180) * D2R, b = (90 - (y + 1) / H * 180) * D2R;
            area[y] = R * R * (2 * Math.PI / W) * Math.abs(Math.sin(a) - Math.sin(b));
        }
        const kmScale = KM_REF / cellKm; // 原版代价预算 × kmScale = 本网格代价预算
        const nb = (i, d) => { const y = (i / W) | 0, yy = y + DY[d]; if (yy < 0 || yy >= H)
            return -1; let xx = i - y * W + DX[d]; if (xx < 0)
            xx += W;
        else if (xx >= W)
            xx -= W; return yy * W + xx; };
        const NB = new Int32Array(N * 8);
        for (let i = 0; i < N; i++)
            for (let d = 0; d < 8; d++)
                NB[i * 8 + d] = nb(i, d);
        const gdist = gridDistance(W);
        const gcKm = (a, b) => {
            const ya = (a / W) | 0, xa = a - ya * W, yb = (b / W) | 0, xb = b - yb * W;
            const la1 = lat[ya] * D2R, la2 = lat[yb] * D2R, dl = (xb - xa) / W * 2 * Math.PI;
            const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dl / 2) ** 2;
            return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
        };
        const toFull = i => { const y = (i / W) | 0, x = i - y * W; return [(x + 0.5) * 2, (y + 0.5) * 2]; };
        const n2 = simplex2(cfg.seed + 9191);
