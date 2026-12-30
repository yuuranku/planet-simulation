/** 贸易按国家展示。标注和点选共享同一组屏幕矩形，三维视图通过地图投影锚定国名。 */
interface TradeHit {
    country: TradeSummary;
    x: number;
    y: number;
    w: number;
    h: number;
}
declare var TradeView: {
    draw(
        ctx: CanvasRenderingContext2D,
        display: TradeDisplay,
        project: (x: number, y: number) => [number, number],
        copies: Iterable<number>,
        width: number,
        w: number,
        h: number
    ): TradeHit[];
    hit(hits: TradeHit[], x: number, y: number): TradeSummary | undefined;
    change(panel: TradePanel, key: string): TradeSelection;
    amount(panel: TradePanel, value: number, short?: boolean): string;
    loss(panel: TradePanel): string;
    tip(panel: TradePanel, country?: TradeSummary): { title: string; rows: string[][] };
};
(function (G: typeof globalThis) {
    'use strict';
    const change: typeof TradeView.change = (panel, key) => {
        const selection: TradeSelection = { tradeGroup: panel.group, tradeMode: panel.mode };
        if (panel.focus) selection.tradeCountry = panel.focus.id;
        if (panel.good) selection.tradeGood = panel.good;
        const i = key.indexOf(':'),
            action = key.slice(0, i),
            value = key.slice(i + 1);
        if (action === 'group' && (value === 'all' || value === 'food' || value === 'minerals' || value === 'goods')) {
            selection.tradeGroup = value;
            delete selection.tradeGood;
        } else if (action === 'mode' && (value === 'sea' || value === 'river' || value === 'road' || value === 'any'))
            selection.tradeMode = value;
        else if (action === 'good') {
            if (value && panel.items.some((x) => x.id === value)) selection.tradeGood = value;
            else delete selection.tradeGood;
        } else if (action === 'country') {
            if (value === 'all') delete selection.tradeCountry;
            else if (panel.countries.some((c) => String(c.id) === value)) selection.tradeCountry = Number(value);
        }
        return selection;
    };
    const fmt = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });
    const compact = new Intl.NumberFormat('zh-CN', { notation: 'compact', maximumFractionDigits: 1 });
    function number(x: number, short = false) {
        return x > 0 && x < 0.01 ? '<0.01' : (short && x >= 1 ? compact : fmt).format(x);
    }
    function amount(panel: TradePanel, value: number, short = false) {
        if (panel.price !== undefined) {
            return number(panel.price > 0 ? value / panel.price : 0, short) + ' ' + panel.unit;
        }
        return number(panel.received > 0 ? (100 * value) / panel.received : 0, short) + '%';
    }
    function loss(panel: TradePanel) {
        const gross = panel.received + panel.loss;
        return number(gross > 0 ? (100 * panel.loss) / gross : 0) + '%';
    }
    function balance(p: TradePanel, c: TradePartner, short = false) {
        const net = c.exports - c.imports;
        return net === 0 ? '进出口平衡' : (net > 0 ? '净出口 ' : '净进口 ') + amount(p, Math.abs(net), short);
    }
    const tip: typeof TradeView.tip = (p, country) => {
        const rows: string[][] = [];
        if (!country) return { title: '当前筛选下无跨国成交', rows };
        const focus = p.focus;
        if (focus && focus.id !== country.id) {
            const pair = p.leaders.find((x) => x.id === country.id);
            if (!pair) return { title: country.name, rows: [['与' + focus.name, '无直接贸易']] };
            rows.push(
                ['向其出口', amount(p, pair.exports)],
                ['从其进口', amount(p, pair.imports)],
                ['本国净额', balance(p, pair)]
            );
            return { title: focus.name + ' 与 ' + country.name, rows };
        }
        rows.push(
            ['出口', amount(p, country.exports)],
            ['进口', amount(p, country.imports)],
            ['净额', balance(p, country)],
            ['贸易伙伴', country.partners + ' 国'],
            ['主要伙伴', country.main]
        );
        return { title: country.name, rows };
    };
    const draw: typeof TradeView.draw = (ctx, { panel }, project, copies, width, w, h) => {
        const hits: TradeHit[] = [];
        const { countries, focus, leaders } = panel;
        const byId = new Map(countries.map((c) => [c.id, c]));
        const rows = focus ? [focus, ...leaders] : countries;
        const shifts = Array.from(copies);
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineJoin = 'round';
        const font = 'system-ui,"Microsoft YaHei",sans-serif';
        const budget = Math.max(1, Math.floor((w * h) / 29000));
        for (const row of rows) {
            const c = byId.get(row.id);
            if (!c || c.x === undefined || c.y === undefined) continue;
            const own = focus === c;
            for (const shift of shifts) {
                const [x, y] = project(c.x + shift * width, c.y);
                if (!Number.isFinite(x + y) || x < 0 || y < 0 || x > w || y > h) continue;
                const text =
                    focus && !own
                        ? row.exports === row.imports
                            ? '平衡'
                            : (row.exports > row.imports ? '净买入 ' : '净卖出 ') +
                              amount(panel, Math.abs(row.exports - row.imports), true)
                        : balance(panel, c, true);
                const headline = '600 ' + (own ? 15 : 13) + 'px ' + font;
                ctx.font = headline;
                const nameWidth = ctx.measureText(c.name).width;
                ctx.font = '600 11px ' + font;
                const hw = Math.max(nameWidth, ctx.measureText(text).width) / 2 + 5,
                    hh = 16;
                if (x < hw || x > w - hw || y < hh || y > h - hh) continue;
                if (hits.some((b) => Math.abs(b.x - x) < hw + b.w + 12 && Math.abs(b.y - y) < hh + b.h + 9)) continue;
                hits.push({ country: c, x, y, w: hw, h: hh });
                ctx.lineWidth = 3;
                ctx.strokeStyle = 'rgba(255,252,240,.94)';
                ctx.font = headline;
                ctx.strokeText(c.name, x, y - 7);
                ctx.fillStyle = '#26292c';
                ctx.fillText(c.name, x, y - 7);
                ctx.font = '600 11px ' + font;
                ctx.strokeText(text, x, y + 8);
                ctx.fillStyle = own ? '#203955' : c.color[0] < c.color[1] ? '#06544c' : '#8d361e';
                ctx.fillText(text, x, y + 8);
            }
            if (hits.length >= budget) break;
        }
        ctx.restore();
        return hits;
    };
    const hit: typeof TradeView.hit = (hits, x, y) =>
        hits.find((b) => Math.abs(b.x - x) <= b.w && Math.abs(b.y - y) <= b.h)?.country;
    G.TradeView = { draw, hit, change, tip, amount, loss };
})(globalThis);
