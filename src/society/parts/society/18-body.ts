        // ================= 13. 命名（文化库） =================
        progressSoc('人文 · 文化库命名', 0.95);
        // 河名、湖名一律带通名：库里的音译名（卡尔巴赫、普里普亚特）和库用完后组合出的名字（苏奥、高特）原本没有“河 / 江 / 川 / 水”，
        // 地图上分不清是河是地。通名取该文化库自己最常用的那个（日本库 → 川，汉语库 → 河 / 江 / 水，音译库 → 河），按名字定，不占随机数（同一种子其余地名不变）
        const RIVER_END = /(河|江|川|水|溪|涧|渠|泾|藏布)$/, LAKE_END = /(湖|泊|潭|池|淖|淖尔|诺尔|错|潟|沼|泽|陂|海|荡|塘|洼|淀)$/;
        const endCache = new Map();
        const genericOf = (lib: any, key: any, re: any, chars: any, dflt: any, name: any) => {
            const ck = lib.id + ':' + key;
            let w = endCache.get(ck);
            if (!w) {
                w = {};
                for (const n of lib.n[key] || []) {
                    const m = re.exec(n);
                    if (m && chars.includes(m[1]))
                        w[m[1]] = (w[m[1]] || 0) + 1;
                }
                endCache.set(ck, w);
            }
            const ks = Object.keys(w);
            if (!ks.length)
                return dflt;
            const tot = ks.reduce((a: any, k: any) => a + w[k], 0);
            let h = 0;
            for (const ch of name)
                h = (h * 31 + ch.codePointAt(0)) >>> 0;
            let t = (h % 1000) / 1000 * tot;
            for (const k of ks) {
                t -= w[k];
                if (t < 0)
                    return k;
            }
            return ks[0];
        };
        const riverName = (lib: any) => { const n = drawSoc(lib, 'rivers'); return RIVER_END.test(n) || /[a-zA-Z]/.test(n) ? n : n + genericOf(lib, 'rivers', RIVER_END, ['河', '江', '川', '水'], '河', n); };
        const lakeName = (lib: any) => { const n = drawSoc(lib, 'lakes'); return LAKE_END.test(n) || /[a-zA-Z]/.test(n) ? n : n + genericOf(lib, 'lakes', LAKE_END, ['湖', '池', '沼', '泽'], '湖', n); };
        const allSettlements = settlements.concat(late.filter(settleOnLand));
        nameSettlements(allSettlements);
        // 国家政体与名称
        const countries = countryRows(sCities.map((cities: any) => cities.length));
        const provinces = provSeeds.map((p: any, k: any) => ({ name: drawSoc(libAt(p.cell), 'provinces'), country: provState[k], seat: settlements.indexOf(provSeat[k]) }));
        const culturesSoc = cultureRows(), languages = languageRows(), religions = religionRows();
