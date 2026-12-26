'use strict';
const fs = require('node:fs'),
    path = require('node:path');
const { SourceMap } = require('node:module');
const { inflateRawSync } = require('node:zlib');
const { hash } = require('./diagnostics-symbols.cjs');
const { codes, scripts, errors } = require('../src/diagnostics-schema.json');
const decoder = new TextDecoder('utf-8', { fatal: true });
function check(value) {
    if (!value) throw Error('无效或超限的诊断包');
}
function crc32(buf) {
    let n = -1;
    for (const b of buf) {
        n ^= b;
        for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
    }
    return (n ^ -1) >>> 0;
}
// Accept only the five regular files written by zipSync. No extraction to disk.
function unpack(buf) {
    const names = new Set(['报告摘要.txt', 'manifest.json', 'runtime.jsonl', 'errors.jsonl', 'incidents.json']);
    const limit = 2 * 1024 * 1024;
    check(buf.length >= 22 && buf.length <= limit);
    const end = buf.length - 22,
        u16 = (p) => buf.readUInt16LE(p),
        u32 = (p) => buf.readUInt32LE(p);
    check(u32(end) === 0x06054b50 && !u32(end + 4) && u16(end + 8) === 5 && u16(end + 10) === 5 && !u16(end + 20));
    let p = u32(end + 16),
        local = 0,
        total = 0;
    const directory = p,
        out = {};
    check(p + u32(end + 12) === end);
    for (let i = 0; i < 5; i++) {
        check(p + 46 <= end && u32(p) === 0x02014b50 && u32(p + 42) === local && u32(local) === 0x04034b50);
        const flags = u16(p + 8),
            method = u16(p + 10),
            crc = u32(p + 16),
            compressed = u32(p + 20),
            size = u32(p + 24),
            len = u16(p + 28);
        check(
            (flags & ~0x806) === 0 &&
                (method === 0 || method === 8) &&
                !u16(p + 30) &&
                !u16(p + 32) &&
                !u16(p + 34) &&
                !(u32(p + 38) & 0x10) &&
                [0, 8].includes(u32(p + 38) >>> 28)
        );
        const name = decoder.decode(buf.subarray(p + 46, p + 46 + len));
        check(names.delete(name) && len === Buffer.byteLength(name) && len === u16(local + 26) && !u16(local + 28));
        check(buf.subarray(local + 30, local + 30 + len).equals(Buffer.from(name)));
        check(
            flags === u16(local + 6) &&
                method === u16(local + 8) &&
                crc === u32(local + 14) &&
                compressed === u32(local + 18) &&
                size === u32(local + 22)
        );
        const start = local + 30 + len;
        local = start + compressed;
        total += size;
        check(local <= directory && total <= limit && size <= (name.endsWith('jsonl') ? 1300000 : 16384));
        const src = buf.subarray(start, local);
        const data = method === 0 ? src : inflateRawSync(src, { maxOutputLength: Math.max(1, size) });
        check(data.length === size && crc32(data) === crc);
        out[name] = decoder.decode(data);
        p += 46 + len;
    }
    check(p === end && local === directory);
    return out;
}
const num = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 2147483647;
const matches = (s, re) => typeof s === 'string' && re.test(s);
const iso = (s) => matches(s, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/) && Number.isFinite(Date.parse(s));
const digest = /^[a-f0-9]{64}$/;
function parse(buf) {
    const files = unpack(buf),
        m = JSON.parse(files['manifest.json']),
        b = m.build;
    check(
        m.format === 'planet-diagnostics' &&
            m.schemaVersion === 1 &&
            matches(m.sessionId, /^[a-f0-9]{16}$/) &&
            matches(m.reportId, /^[a-f0-9]{8}-[a-z0-9]{1,14}$/) &&
            iso(m.at) &&
            num(m.focus) &&
            num(m.dropped) &&
            num(m.omitted)
    );
    check(
        ['web', 'desktop-single', 'desktop-zip', 'android'].includes(b.channel) &&
            [b.buildId, b.payloadSha256].every((s) => s === null || matches(s, digest))
    );
    check(
        (b.commit === null || matches(b.commit, /^[a-f0-9]{40}$/)) &&
            (b.version === null || matches(b.version, /^\d{1,4}(\.\d{1,4}){2,3}$/))
    );
    const incidents = JSON.parse(files['incidents.json']);
    check(
        Array.isArray(incidents) &&
            incidents.length <= 1 &&
            incidents.every(
                (i) =>
                    ['manual', 'interruption', 'error'].includes(i.kind) && i.at === m.at && i.operationId === m.focus
            )
    );
    const rows = [];
    for (const name of ['runtime.jsonl', 'errors.jsonl']) {
        const lines = files[name] ? files[name].split('\n', 301) : [];
        check(lines.length + rows.length <= 300);
        for (const line of lines) {
            check(Buffer.byteLength(line) <= 4096);
            const r = JSON.parse(line);
            check(
                r.schemaVersion === 1 &&
                    r.sessionId === m.sessionId &&
                    matches(r.contextId, /^(shell|engine|globe|worker)-[a-f0-9]{16}$/) &&
                    num(r.seq) &&
                    num(r.elapsedMs) &&
                    num(r.operationId) &&
                    num(r.count) &&
                    r.count &&
                    iso(r.at) &&
                    iso(r.lastAt)
            );
            check(
                typeof r.code === 'string' &&
                    Object.hasOwn(codes, r.code) &&
                    r.module === codes[r.code][0] &&
                    r.outcome === codes[r.code][1]
            );
            const error = name === 'errors.jsonl';
            check(
                r.level === (error ? 'error' : 'info') &&
                    error === (r.outcome === 'failed') &&
                    (r.causeId === undefined || num(r.causeId))
            );
            if (error)
                check(
                    errors.includes(r.errorType) &&
                        num(r.errorId) &&
                        Array.isArray(r.frames) &&
                        r.frames.length <= 5 &&
                        r.frames.every(
                            (f) => scripts.includes(f.script) && num(f.line) && num(f.column) && f.line && f.column
                        )
                );
            else check(!r.frames && !r.errorType);
            check(
                (r.asset === undefined || scripts.includes(r.asset)) &&
                    (r.progress === undefined || (num(r.progress) && r.progress <= 100))
            );
            rows.push(r);
        }
    }
    rows.sort(
        (a, b) =>
            a.elapsedMs - b.elapsedMs || a.at.localeCompare(b.at) || (a.contextId === b.contextId ? a.seq - b.seq : 0)
    );
    return { m, rows, kind: incidents[0]?.kind || 'none' };
}
function symbols(dir, b) {
    if (!dir || !b.buildId) return;
    try {
        if (!fs.existsSync(path.join(dir, 'index.json'))) dir = path.join(dir, b.buildId);
        const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
        const { meta, files, maps } = index;
        if (
            b.buildId !== index.buildId ||
            hash(JSON.stringify({ meta, files, maps })) !== b.buildId ||
            Object.keys(meta).some((k) => meta[k] !== b[k]) ||
            (b.payloadSha256 !== null && b.payloadSha256 !== index.payloadSha256) ||
            (b.channel.startsWith('desktop-') && !b.payloadSha256)
        )
            return;
        const cache = new Map();
        for (const [script, file] of [
            ['engine/app/main.js', 'main.json'],
            ['engine/globe/globe-bundle.js', 'globe-bundle.js.json']
        ]) {
            const raw = fs.readFileSync(path.join(dir, file));
            if (hash(raw) !== maps[script]) return;
            const record = JSON.parse(raw);
            if (record.hash !== files[script]) return;
            cache.set(
                script,
                (record.sections || [{ start: 1, skip: 0, map: record.map }])
                    .map((s) => ({ ...s, map: new SourceMap(s.map) }))
                    .reverse()
            );
        }
        return (f) => {
            const section = cache.get(f.script)?.find((s) => s.start <= f.line);
            if (!section) return;
            const line = f.line - section.start + section.skip;
            const e = section.map.findEntry(line, f.column - 1);
            if (e.generatedLine === line && e.originalSource?.startsWith('src/') && num(e.originalLine))
                return e.originalSource + ':' + (e.originalLine + 1) + ':' + (e.originalColumn + 1);
        };
    } catch {
        return;
    }
}
function describe(buf, dir) {
    const { m, rows, kind } = parse(buf),
        b = m.build,
        locate = symbols(dir, b);
    const related = rows.filter((r) => r.operationId === m.focus);
    const failed = related.filter((r) => r.level === 'error');
    const first = m.focus ? failed[0] : rows.findLast((r) => r.level === 'error');
    const title = (r) => codes[r.code][2] + ' ' + r.code;
    const out = [
        '星球推演 · ' + m.reportId + ' · ' + m.at,
        '版本 ' + (b.version || '未知') + ' · ' + b.channel + ' · 提交 ' + (b.commit || '未知'),
        '构建 ' + (b.buildId || '未知') + ' · ' + (locate ? '已匹配构建' : '未匹配构建，仅显示生成位置'),
        '载荷 ' + (b.payloadSha256 || '未知'),
        '证据 · ' +
            {
                interruption: '疑似中断，前台操作未完成',
                manual: '手动冻结，显示问题需复现',
                error: '异常记录',
                none: '最近操作'
            }[kind],
        '相关首次失败 · ' + (first ? title(first) + ' ' + first.errorType + ' ×' + first.count : '未记录'),
        ...(kind === 'manual' && first ? ['异常与玩家反馈的因果关系尚未确认。'] : []),
        '操作时间线 · 截断 ' + m.dropped + '，窗口外 ' + m.omitted
    ];
    for (const r of rows) {
        out.push(
            r.at +
                ' +' +
                r.elapsedMs +
                'ms ' +
                r.contextId.split('-')[0] +
                ' #' +
                r.operationId +
                ' ' +
                title(r) +
                (r.progress !== undefined ? ' ' + r.progress + '%' : '') +
                (r.asset ? ' ' + r.asset : '') +
                (r.errorId ? ' E' + r.errorId + ' ' + r.errorType : '') +
                (r.causeId ? ' 关联 E' + r.causeId : '') +
                (r.count > 1 ? ' ×' + r.count + ' 至 ' + r.lastAt : '')
        );
        for (const f of r.frames || []) {
            const source = locate?.(f);
            out.push('  ' + f.script + ':' + f.line + ':' + f.column + (source ? ' → ' + source : ' · 无匹配源码'));
        }
    }
    out.push(
        '恢复证据 · ' +
            (related
                .filter((r) => m.focus && r.outcome === 'recovered')
                .map(title)
                .join('，') || '未知'),
        '无原生退出证据，无法确认进程故障。下载发起不能证明文件落盘。',
        '复现建议 · 在相同构建按时间线重试' +
            (first ? '，先检查「' + codes[first.code][2] + '」前后步骤' : '，请玩家补充预期与实际画面') +
            '。'
    );
    return out.join('\n');
}
module.exports = { parse, describe, symbols };
if (require.main === module) {
    try {
        const [file, flag, dir, ...rest] = process.argv.slice(2);
        if (!file || rest.length || (flag && (flag !== '--symbols' || !dir)))
            throw Error('用法 node scripts/read-diagnostics.cjs <ZIP> [--symbols <目录>]');
        const stat = fs.statSync(file);
        check(stat.isFile() && stat.size <= 2097152);
        console.log(describe(fs.readFileSync(file), dir));
    } catch {
        console.error(
            '无法读取诊断包，请检查 ZIP 格式、版本和大小。用法 node scripts/read-diagnostics.cjs <ZIP> [--symbols <目录>]'
        );
        process.exitCode = 1;
    }
}
