        // ---------- 命名：现存国家的名字沿世系往回传；分裂出去的叫方位 + 母名；复国叫“后某” ----------
        const used = new Set(), rndName = mulberry32Pol((h.seed | 0) + 81373);
        const unknownLib = { id: 'unknown-ruling-culture', unnamed: true, n: {}, t: {}, c: { roots: ['无名'], prefixes: [''], suffixes: [''] } };
        const libOf = (cu: any) => (cu >= 0 ? h.civLib[cu] : cu <= -2 ? D.ancient[-2 - cu]?.libObj : null) || unknownLib;
        // 无文化库可用（部族地带、文明尚未成形）时，借这一带日后或邻近的文化起名，地图上不留“未命名”
        const hasLib = (cu: any) => libOf(cu) !== unknownLib;
        const nearCiv = (() => {
            const out = new Int32Array(nR + 1).fill(-1), qq: any[] = [];
            for (let i = 0; i < cLog.length; i += 3) {
                const r = cLog[i], c = cLog[i + 2];
                if (out[r] === -1 && hasLib(c))
                    out[r] = c;
            }
            for (let i = 0; i < log.length; i += 3) {
                const r = (log as any)[i], o = (log as any)[i + 2];
                if (out[r] === -1 && o >= 0 && PPol[o] && hasLib(PPol[o].civ))
                    out[r] = PPol[o].civ;
            }
            for (let r = 1; r <= nR; r++)
                if (out[r] !== -1)
                    qq.push(r);
            for (let k = 0; k < qq.length; k++) {
                const a: any = qq[k];
                for (let kk: any = RPol.off[a]; kk < RPol.off[a + 1]; kk++) {
                    const b = RPol.nbr[kk];
                    if (b < 1 || b > nR || out[b] !== -1)
                        continue;
                    out[b] = out[a];
                    qq.push(b);
                }
            }
            let any = -1;
            for (let c = 0; c < (h.civLib || []).length; c++)
                if (hasLib(c)) {
                    any = c;
                    break;
                }
            if (any !== -1)
                for (let r = 1; r <= nR; r++)
                    if (out[r] === -1)
                        out[r] = any;
            return out;
        })();
        const civOr = (cu: any, r: any) => hasLib(cu) || !(r > 0) ? cu : nearCiv[r];
