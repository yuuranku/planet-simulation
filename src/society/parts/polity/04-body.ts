        // ---------- 状态 ----------
        // 起义军是军事控制方，独立之前仍计入其反叛的国家。
        const activeCountryActors = new Map<number, number>();
        const rebelsByTarget = new Map<number, number[]>();
        function trackCountry(q: { id: number; rebel?: boolean; target: number }, delta: number) {
            const id = q.rebel ? q.target : q.id, count = (activeCountryActors.get(id) || 0) + delta;
            if (count < 0)
                throw new Error('国家与起义军计数不一致');
            if (count)
                activeCountryActors.set(id, count);
            else
                activeCountryActors.delete(id);
        }
        // 名额和地图用同一个口径。已有城邑的小国不因都城阶段较低被当作部落。
        const faded = (q: typeof PPol[number]) => !q.rebel && steppeOrLooseAt(q, curY);
        const solidN = () => { let n = 0; for (const id of activeCountryActors.keys())
            if (!faded(PPol[id]) && !isNW(PPol[id].cap))
                n++; return n; }; // 新大陆的政权不占名额
        const ALL_CAP = FREE_CAP + totalLimit; // 全部政权（含松散政体）的运算安全上限
        // 旧大陆的两类政权共用总名额。收束前只受运算上限约束。
        const totalTargetAt = (y: number) => convFrom < 0 ? ALL_CAP : Math.floor(convCurve(convFrom + fadedFrom, totalLimit, y));
        function remainingSlots(target: number, requested: number, loose = false) {
            const cap = Math.min(requested, ALL_CAP - activeCountryActors.size);
            if (target <= 0 || cap <= 0) return 0;
            let slots = totalTargetAt(curY);
            if (slots <= 0) return 0;
            // 只有在名额接近用尽时，才需要剔除新大陆、区分定居政权与部落。
            if (Math.min(target, slots) - activeCountryActors.size >= cap) return cap;
            for (const id of activeCountryActors.keys()) {
                const q = PPol[id];
                if (!inQuota(q)) continue;
                slots--;
                if (faded(q) === loose) target--;
                if (!slots || !target) return 0;
            }
            return Math.min(slots, target, cap);
        }
        const looseSlots = (requested = Infinity) => remainingSlots(Math.floor(fadedGoalAt(curY)), requested, true);
        const countrySlots = (requested = Infinity) => remainingSlots(Math.floor(targetAt(curY)), requested);
        // 无主之地上新立城邦、结成部落联盟：收束期以前不受任何上限约束（土地成熟了就有政权，不会空着等到最后才“补”上）
        const foundSlots = () => curY < convStart ? Infinity : countrySlots();
        const splitSlots = (requested = Infinity) => remainingSlots(Math.floor(targetAt(curY) * (curY < convStart ? 1 : 1.03)), requested);
        const overfull = () => solidN() > targetAt(curY);
        const consolidate = () => curY < convStart || overfull(); // 收束期里国家已不多于目标：整合放缓，免得国家越并越少
        const owner = new Int32Array(nR + 1).fill(-1);
        const linOwnSince = new Float64Array(nR + 1), coreLin = new Int32Array(nR + 1).fill(-1);
        const peacefulRecv = new Set<number>(); // 单回合跨通道非战事整国并入去重表（撤藩/联姻/帝国慑服/渡海兼并/收束共享，避免一国同回合连吃多国）
        const log: any[] = []; // [region, year, owner]
        const events: any[] = []; // 先记参与者，后生成文字
        const sacks: any[] = []; // [city, year, severity]
        let linSeq = 0;
        const ev = (year: number, kind: any, o: any) => events.push(Object.assign({ year: G.HistoryDate.ceil(year), kind }, o));
