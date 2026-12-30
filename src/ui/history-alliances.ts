/* 同盟图与编年史共用一份按月查阅的盟约名册。国色和盟约色各自独立。 */
(function (G: any) {
    'use strict';
    function create(treaties: any, seat: any, distance: any) {
        // 仅同时有效且邻近的盟约需要错开。色标在整个存续期内固定，不随入盟、退盟改变。
        const ordered = [...treaties].sort((a, b) => a.from - b.from || a.id - b.id);
        const neighbors = treaties.map(() => new Set()), live = new Map();
        const validOrigin = (v: unknown) => v != null && (typeof v !== 'number' || (Number.isFinite(v) && v > 0));
        for (const a of ordered) {
            const origin = a.founders?.length ? seat(a.founders[0], a.from) : null;
            const hasOrigin = validOrigin(origin);
            for (const [b, r] of live) {
                if (b.to != null && b.to <= a.from) live.delete(b);
                else if (hasOrigin && validOrigin(r)) {
                    const d = distance(origin, r);
                    if (Number.isFinite(d) && d < 3500) {
                        neighbors[a.id].add(b.id);
                        neighbors[b.id].add(a.id);
                    }
                }
            }
            if (hasOrigin) live.set(a, origin);
        }
        const colors = G.Render.assignCountryColors(neighbors, ordered.map(a => a.id));
        let cached: any;
        function at(time: number) {
            if (cached?.time === time) return cached;
            const active = [], byCountry = new Map();
            for (const a of ordered) {
                if (a.from > time) break;
                if (a.to != null && a.to <= time) continue;
                const members = a.roster.filter(([, from, to]: any) => from <= time && (to == null || time < to));
                if (members.length < 2) continue;
                const group = { id: a.id, from: a.from, against: a.against, color: colors[a.id], members: members.map((row: any) => row[0]) };
                active.push(group);
                for (const [p, joined] of members) byCountry.set(p, { group, joined });
            }
            return cached = { time, active, byCountry };
        }
        // 退盟当月仍应把这条事件收入退盟者本国的编年，嗣后事件不再收录。
        function concerns(e: { allianceId?: number | null; time: number }, p: number) {
            if (e.allianceId == null) return false;
            const a = treaties.find((t: { id: number }) => t.id === e.allianceId) || treaties[e.allianceId];
            if (!a) return false;
            return a.against === p || a.roster.some(([id, from, to]: [number, number, number | null]) => id === p && from <= e.time && (to == null || e.time <= to));
        }
        return { at, concerns, ordered };
    }
    G.HistoryAlliances = { create };
})(globalThis);
