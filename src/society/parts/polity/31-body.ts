        // ---------- 君主世系与政府组织：人名、王朝（家族）、称谓、庙号或序数、官制，均取自文化库 ----------
        {
            const CE = G.CultureExt, rndR = mulberry32Pol((h.seed | 0) + 5353), regCount = new Map(), firstOf = new Map();
            const govKey = (q:typeof PPol[number],y:number)=>charterAtPol(q,y)!.key;
            // 每国的战事：君主的结局要与战史对得上（战殁的那一年本国必在交兵；兵败失地、都城被破的那一年记为败）
            const warAt = warTable();
            for (const q of PPol) {
                q.rulers = [];
                q.gov = [];
                if (!CE || !q.houses.length)
                    continue;
                buildDynastyRulers(q, { CE, warAt, terms:peoples.terms(q.id), libAt: dynastyLibAt, rnd: rndR, polities: PPol, end: q.died === null ? E : q.died, govKey, formAt: (p: typeof PPol[number], y: number) => formOf(p, nAt(p, y), stageAtPol(capAtPol(p, y).r, y), vasAt(p, y), y), religions: RELS, regCount, firstOf });
            }
            // 君主世系生成后，为推演期兴建的重大工程回填动工年份当政的营造君主
            if (worksSim && worksSim.enabled) {
                for (const w of worksSim.exportRaw()) {
                    for (const seg of w.segs || []) {
                        if (!seg.builder || seg.builder.ruler)
                            continue;
                        const bq = PPol[seg.builder.p];
                        const list = bq?.rulers;
                        if (!list || !list.length)
                            continue;
                        let r = list[0];
                        for (let i = 1; i < list.length && list[i][0] <= seg.start; i++)
                            r = list[i];
                        seg.builder.ruler = r[2] ? r[2] + r[1] : r[1];
                        seg.builder.rulerRaw = r[1];
                    }
                }
            }
        }
