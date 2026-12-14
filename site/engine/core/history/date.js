/* One calendar for historical facts, state changes and the monthly timeline.
 * Internal dates are fractional years at month boundaries. Public events also
 * carry integer year/month fields; their time remains the authoritative date. */
(function (G) {
    'use strict';
    const index = value => Math.floor(value * 12 + 1e-7);
    const time = value => index(value) / 12;
    const ceil = value => Math.ceil(value * 12 - 1e-7) / 12;
    const year = value => Math.floor(index(value) / 12);
    const month = value => index(value) - year(value) * 12 + 1;
    const shortLabel = value => `${year(value)} 年 ${month(value)} 月`;
    const label = value => `第 ${shortLabel(value)}`;
    const eventTime = event => event.time;
    function event(source) {
        const at = time(source.year);
        return { ...source, year: year(at), month: month(at), time: at };
    }
    // 时间线的最小刻度为月。同月交接不能算作一整年。
    function duration(from, to, compact = false) {
        const months = index(to) - index(from);
        if (!Number.isFinite(months) || months < 0) return '未详';
        if (!months) return compact ? '同月' : '不足1个月';
        const years = Math.floor(months / 12), rest = months % 12;
        if (!years) return compact ? months + '月' : months + '个月';
        return years + '年' + (rest && !compact ? rest + '个月' : '');
    }
    G.HistoryDate = { duration, index, time, ceil, year, month, label, shortLabel, eventTime, event };
})(typeof self !== 'undefined' ? self : globalThis);
