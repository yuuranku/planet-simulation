declare const PSoc: any;
declare const Cl: any;
declare const Hy: any;
declare const cfg: any;
declare const progressSoc: any;
declare const options: any;
        const speciesLibraries = G.HumanRules.species(cfg);
        const rnd = mulberry32(cfg.seed + 3030);
        const WSoc = PSoc.W / 2, HSoc = PSoc.H / 2, N = WSoc * HSoc, FW = PSoc.W;
        const R = cfg.radius, cellKm = 2 * Math.PI * R / WSoc;
        const era = cfg.era === 2 ? 'industrial' : 'preindustrial', AD = ADMIN[era];
        const histV = cfg.histV | 0; // 1.6.5 起的世界：通用的人口、城市与列国史规则（以地球史为参照校准）；没有它的旧世界按原规则重放
        const lat = new Float32Array(HSoc), cosL = new Float32Array(HSoc), areaSoc = new Float32Array(HSoc);
        for (let y = 0; y < HSoc; y++) {
            lat[y] = 90 - (y + 0.5) / HSoc * 180;
            cosL[y] = Math.max(0.02, Math.cos(lat[y] * D2RSoc));
            const a = (90 - y / HSoc * 180) * D2RSoc, b = (90 - (y + 1) / HSoc * 180) * D2RSoc;
            areaSoc[y] = R * R * (2 * Math.PI / WSoc) * Math.abs(Math.sin(a) - Math.sin(b));
        }
        const kmScale = KM_REF / cellKm; // 原版代价预算 × kmScale = 本网格代价预算
        const nb = (i: number, d: number) => { const y = (i / WSoc) | 0, yy = y + DY[d]; if (yy < 0 || yy >= HSoc)
            return -1; let xx = i - y * WSoc + DX[d]; if (xx < 0)
            xx += WSoc;
        else if (xx >= WSoc)
            xx -= WSoc; return yy * WSoc + xx; };
        const NB = new Int32Array(N * 8);
        for (let i = 0; i < N; i++)
            for (let d = 0; d < 8; d++)
                NB[i * 8 + d] = nb(i, d);
        const gdist = gridDistance(WSoc);
        const gcKm = (a: number, b: number) => {
            const ya = (a / WSoc) | 0, xa = a - ya * WSoc, yb = (b / WSoc) | 0, xb = b - yb * WSoc;
            const la1 = lat[ya] * D2RSoc, la2 = lat[yb] * D2RSoc, dl = (xb - xa) / WSoc * 2 * Math.PI;
            const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dl / 2) ** 2;
            return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
        };
        const toFull = (i: number) => { const y = (i / WSoc) | 0, x = i - y * WSoc; return [(x + 0.5) * 2, (y + 0.5) * 2]; };
        const n2 = simplex2(cfg.seed + 9191);
