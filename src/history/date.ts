/* One calendar for historical facts, state changes and the monthly timeline.
 * Internal dates are fractional years at month boundaries. Public events also
 * carry integer year/month fields; their time remains the authoritative date. */

interface HistoryDateEvent {
    time?: number;
    year?: number;
    [key: string]: unknown;
}

interface HistoryDateApi {
    index(value: number): number;
    time(value: number): number;
    ceil(value: number): number;
    year(value: number): number;
    month(value: number): number;
    label(value: number): string;
    shortLabel(value: number): string;
    eventTime(event: HistoryDateEvent): number | undefined;
    event<T extends HistoryDateEvent>(source: T): T & { year: number; month: number; time: number };
}

interface HistoryDateScope {
    HistoryDate: HistoryDateApi;
}

(function (G: HistoryDateScope) {
    'use strict';
    const index = (value: number): number => Math.floor(value * 12 + 1e-7);
    const time = (value: number): number => index(value) / 12;
    const ceil = (value: number): number => Math.ceil(value * 12 - 1e-7) / 12;
    const year = (value: number): number => Math.floor(index(value) / 12);
    const month = (value: number): number => index(value) - year(value) * 12 + 1;
    const shortLabel = (value: number): string => `${year(value)} 年 ${month(value)} 月`;
    const label = (value: number): string => `第 ${shortLabel(value)}`;
    const eventTime = (event: HistoryDateEvent): number | undefined => event.time;
    function event<T extends HistoryDateEvent>(source: T): T & { year: number; month: number; time: number } {
        const at = time(source.year as number);
        return { ...source, year: year(at), month: month(at), time: at };
    }
    G.HistoryDate = { index, time, ceil, year, month, label, shortLabel, eventTime, event };
})((typeof self !== 'undefined' ? self : globalThis) as unknown as HistoryDateScope);
