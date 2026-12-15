        // ---------- 状态 ----------
        // 起义军是军事控制方，独立之前仍计入其反叛的国家。
        const activeCountryActors = new Map();
        function trackCountry(q: any, delta: number) {
            const id = q.rebel ? q.target : q.id, count = (activeCountryActors.get(id) || 0) + delta;
            if (count < 0)
                throw new Error('国家与起义军计数不一致');
            if (count)
                activeCountryActors.set(id, count);
            else
                activeCountryActors.delete(id);
        }
        // 松散政体：游牧、部落、落后政体与都城仍在酋邦阶段的政权（地图上由都城向外渐淡、不画硬国界的那些），按第 22 题的份额（fadedGoal）单独记账。判定与 apply.js 的渐变规则一致（都城阶段 ≤ 2 或松散政体；城邦、王国都算成形的国家）
        const faded = (q: any) => !q.rebel && (!!looseAt(q, curY) || (nomadAt(q, curY) && !q.republic && q.theo === undefined) || (sg[q.cap] || 0) <= 2);
        const solidN = () => { let n = 0; for (const id of activeCountryActors.keys())
            if (!faded(PPol[id]) && !isNW(PPol[id].cap))
                n++; return n; }; // 新大陆的政权不占名额
        const ALL_CAP = FREE_CAP + totalLimit; // 全部政权（含松散政体）的运算安全上限
        // 名额：收束期以前几乎不设限；收束期里新立国家（城邦、教国、起义建国、分裂）只在低于当年的收束曲线时才有余额
        const countrySlots = () => Math.max(0, Math.min(Math.floor(targetAt(curY)) - solidN(), ALL_CAP - activeCountryActors.size));
        // 无主之地上新立城邦、结成部落联盟：收束期以前不受任何上限约束（土地成熟了就有政权，不会空着等到最后才“补”上）
        const foundSlots = () => curY < convStart ? Infinity : countrySlots();
        const splitSlots = () => Math.max(0, Math.min(Math.floor(targetAt(curY) * (curY < convStart ? 1 : 1.03)) - solidN(), ALL_CAP - activeCountryActors.size));
        const overfull = () => solidN() > targetAt(curY);
        const consolidate = () => curY < convStart || overfull(); // 收束期里国家已不多于目标：整合放缓，免得国家越并越少
        const owner = new Int32Array(nR + 1).fill(-1);
        const linOwnSince = new Float64Array(nR + 1), coreLin = new Int32Array(nR + 1).fill(-1);
        const log: any[] = []; // [region, year, owner]
        const events: any[] = []; // 先记参与者，后生成文字
        const sacks: any[] = []; // [city, year, severity]
        let linSeq = 0;
        const ev = (year: number, kind: any, o: any) => events.push(Object.assign({ year: G.HistoryDate.ceil(year), kind }, o));
