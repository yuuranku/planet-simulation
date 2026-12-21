// Private modules bundled into the compatibility worker. No author code is evaluated.
import { diffArrays } from 'diff';
import { checkJavaScript } from './mod-js-check';

type Undo = { input: string; base: string; edits: [number, number, string][] };
type Source = { owner: string; base: string; output: string; modified: Uint8Array; undo?: Undo };
type Task =
    | { kind: 'capture'; input: string; base: string; modified: Uint8Array; current: Uint8Array }
    | { kind: 'restore'; record: Undo; modified: Uint8Array }
    | { kind: 'merge'; original: string; current: Uint8Array; sources: Source[] };
type Span = { start: number; end: number; afterStart: number; afterEnd: number };
type Range = { start: number; end: number };
type FileText = { text: string; lines: string[]; offsets: number[] };
const limit = 512 * 1024;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function check(ok: unknown, reason: string): asserts ok {
    if (!ok) throw Error(reason);
}

function split(text: string): FileText {
    const lines = text.match(/[^\r\n]*(?:\r\n?|\n)|[^\r\n]+$/g) ?? [];
    check(lines.length <= 16384 && lines.every((s) => s.length <= 16384), '行数或行宽超出自动适配限制');
    const offsets = [0];
    for (const line of lines) offsets.push(offsets[offsets.length - 1] + line.length);
    return { text, lines, offsets };
}

async function read(bytes: Uint8Array, expected: string): Promise<FileText> {
    check(bytes instanceof Uint8Array && bytes.length <= limit, '文件超过自动适配限制 512 KiB');
    const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
    check(
        Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('') === expected,
        '文件摘要不匹配'
    );
    return split(decoder.decode(bytes));
}

// Keep both coordinates so capture, migration and structural checks share one diff.
function diff(a: FileText, b: FileText): Span[] {
    const parts = diffArrays(a.lines, b.lines, { maxEditLength: 1024 });
    check(parts, '差异超过 1024 行，请更新模组');
    const spans: Span[] = [];
    let i = 0,
        j = 0,
        prev: Span | undefined;
    for (const p of parts) {
        if (!p.added && !p.removed) {
            i += p.count;
            j += p.count;
            prev = undefined;
            continue;
        }
        if (!prev) {
            prev = { start: i, end: i, afterStart: j, afterEnd: j };
            spans.push(prev);
        }
        if (p.added) j += p.count;
        else i += p.count;
        prev.end = i;
        prev.afterEnd = j;
    }
    return spans;
}

function fragment(file: FileText, start: number, end: number) {
    return file.text.slice(file.offsets[start], file.offsets[end]);
}

async function restore(mod: FileText, record: Undo) {
    check(Array.isArray(record.edits) && record.edits.length <= 1024, '恢复记录过大');
    let cursor = 0,
        length = 0,
        first = true;
    const pieces: string[] = [];
    for (const item of record.edits) {
        check(Array.isArray(item) && item.length === 3, '恢复记录格式错误');
        const [at, count, old] = item;
        check(
            Number.isSafeInteger(at) &&
                Number.isSafeInteger(count) &&
                count >= 0 &&
                at >= cursor &&
                (first || at > cursor) &&
                at + count <= mod.lines.length &&
                typeof old === 'string' &&
                (length += old.length) <= limit &&
                (count || old.length) &&
                !/[\uD800-\uDFFF]/u.test(old),
            '恢复记录越界或重叠'
        );
        pieces.push(fragment(mod, cursor, at), old);
        first = false;
        cursor = at + count;
    }
    pieces.push(fragment(mod, cursor, mod.lines.length));
    return read(encoder.encode(pieces.join('')), record.base);
}

function same(a: Range, b: Range) {
    return a.start === b.start && a.end === b.end;
}
function overlap(a: Range, b: Range) {
    // Two ordinary replacements may be adjacent. A gap on a boundary has no implicit ordering.
    if (a.start === a.end || b.start === b.end) return a.start <= b.end && b.start <= a.end;
    return a.start < b.end && b.start < a.end;
}

// A repeated line can make several deletions or insertions produce exactly the same file.
function extent(a: FileText, b: FileText, s: Span): Range {
    // Slide within the side containing the extra lines. Comparing across
    // versions would mistake the entire unchanged suffix for a repetition.
    const insertion = s.start === s.end;
    if (!insertion && s.afterStart !== s.afterEnd) return s;
    const lines = insertion ? b.lines : a.lines;
    const first = insertion ? s.afterStart : s.start;
    const last = insertion ? s.afterEnd : s.end;
    let left = 0,
        right = 0;
    while (left < first && lines[first - left - 1] === lines[last - left - 1]) left++;
    while (last + right < lines.length && lines[first + right] === lines[last + right]) right++;
    return { start: s.start - left, end: s.end + right };
}

function unique(lines: string[], part: string[], at: number) {
    if (!part.length || at < 0 || at + part.length > lines.length || !part.every((line, i) => lines[at + i] === line))
        return false;
    for (let i = 0; i <= lines.length - part.length; i++) {
        if (i !== at && lines[i] === part[0] && part.every((line, j) => lines[i + j] === line)) return false;
    }
    return true;
}

function shift(at: number, edits: Span[]) {
    let offset = 0;
    for (const s of edits) {
        if (s.end > at) break;
        offset = s.afterEnd - s.end;
    }
    return at + offset;
}

type Write = Range & { owner: string; text: string; possible: Range; satisfied: boolean };

function locate(base: FileText, mod: FileText, current: FileText, upstream: Span[], edit: Span, owner: string): Write {
    const text = fragment(mod, edit.afterStart, edit.afterEnd);
    const possible = extent(base, mod, edit);
    const problem = owner + ' 原版第 ' + (edit.start + 1) + ' 行';
    if (base === current) return { start: edit.start, end: edit.end, text, owner, possible, satisfied: false };
    let provided: Range | undefined;
    for (const change of upstream) {
        const affected = extent(base, current, change);
        if (!overlap(possible, affected)) continue;
        check(
            !provided &&
                same(edit, change) &&
                same(possible, edit) &&
                same(affected, change) &&
                fragment(current, change.afterStart, change.afterEnd) === text,
            problem + ' 与本体修改重叠或位置不唯一'
        );
        provided = { start: change.afterStart, end: change.afterEnd };
    }
    // Keep an already fulfilled edit as a reservation, including zero-width deletion gaps.
    if (provided) return { ...provided, owner, text, possible: provided, satisfied: true };
    const start = shift(edit.start, upstream),
        offset = start - edit.start;
    const from = Math.max(0, edit.start - 3),
        part = base.lines.slice(from, edit.end + 3);
    check(
        unique(base.lines, part, from) && unique(current.lines, part, from + offset),
        problem + ' 在新版第 ' + (start + 1) + ' 行附近找不到唯一匹配，请更新模组'
    );
    return {
        start,
        end: edit.end + offset,
        owner,
        text,
        satisfied: false,
        possible: { start: possible.start + offset, end: possible.end + offset }
    };
}

function combine(current: FileText, writes: Write[]) {
    writes.sort((a, b) => a.start - b.start || a.end - b.end);
    const pieces: string[] = [];
    let cursor = 0,
        length = current.text.length;
    for (const [i, w] of writes.entries()) {
        let duplicate = false;
        // Deduplicate output only. Each source retains its own ambiguity range and owner.
        for (let j = 0; j < i; j++) {
            const other = writes[j];
            if (same(w, other) && w.text === other.text && w.satisfied === other.satisfied) {
                duplicate = true;
                continue;
            }
            if (w.owner !== other.owner)
                check(
                    !overlap(w.possible, other.possible),
                    w.owner + ' 与 ' + other.owner + ' 在当前第 ' + (w.start + 1) + ' 行修改冲突或位置不唯一'
                );
        }
        if (duplicate || w.satisfied) continue;
        check(w.start >= cursor, '修改顺序不明确');
        length += w.text.length - (current.offsets[w.end] - current.offsets[w.start]);
        check(length <= limit, '合并结果超过 512 KiB');
        pieces.push(fragment(current, cursor, w.start), w.text);
        cursor = w.end;
    }
    pieces.push(fragment(current, cursor, current.lines.length));
    const text = pieces.join('');
    check(encoder.encode(text).length <= limit, '合并结果超过 512 KiB');
    return split(text);
}

// locate already checked each write against its own baseline. An older baseline
// must not veto a line another author verified against the current file.
// An insertion splits the range without consuming a line.
function remainingUpstream(upstream: Span[], overrides: Write[]) {
    if (!overrides.length) return upstream;
    const protectedLines: Span[] = [];
    for (const edit of upstream) {
        let start = edit.afterStart;
        const end = edit.afterEnd;
        if (start === end) {
            if (!overrides.some((w) => overlap(w, { start, end }))) protectedLines.push(edit);
            continue;
        }
        for (const w of overrides) {
            if (w.start >= end) break;
            if (w.end <= start) continue;
            if (start < w.start) protectedLines.push({ ...edit, afterStart: start, afterEnd: w.start });
            start = w.end;
        }
        if (start < end) protectedLines.push({ ...edit, afterStart: start });
    }
    return protectedLines;
}

function verify(source: FileText, result: FileText, edits: Span[], owner: string, insertions?: Set<number>) {
    try {
        const changes = diff(source, result);
        const offsets = (s: Span) => ({
            start: source.offsets[s.start],
            end: source.offsets[s.end],
            afterStart: result.offsets[s.afterStart],
            afterEnd: result.offsets[s.afterEnd]
        });
        const spans = edits.map((s) => {
            const start = s.afterStart,
                end = s.afterEnd;
            const lost = changes.some((c) => {
                if (c.start === c.end && (c.start === start || c.start === end) && insertions?.has(c.start))
                    return false;
                return overlap(c, { start, end });
            });
            check(!lost, '第 ' + (start + 1) + ' 行的修改未保留');
            const afterStart = shift(start, changes),
                afterEnd = afterStart + end - start;
            check(
                fragment(source, start, end) === fragment(result, afterStart, afterEnd),
                '第 ' + (start + 1) + ' 行的内容不一致'
            );
            return offsets({ start, end, afterStart, afterEnd });
        });
        checkJavaScript(source.text, result.text, spans, changes.map(offsets), insertions !== undefined);
    } catch (error) {
        throw Error(owner + '：' + (error instanceof Error ? error.message : String(error)));
    }
}

export async function run(task: Task): Promise<Undo | Uint8Array> {
    if (task.kind === 'restore') {
        const mod = await read(task.modified, task.record.input);
        return encoder.encode((await restore(mod, task.record)).text);
    }
    if (task.kind === 'capture') {
        const base = await read(task.current, task.base),
            mod = await read(task.modified, task.input);
        return {
            input: task.input,
            base: task.base,
            edits: diff(base, mod).map((s) => [s.afterStart, s.afterEnd - s.afterStart, fragment(base, s.start, s.end)])
        };
    }
    check(task.kind === 'merge' && task.sources.length > 0 && task.sources.length <= 16, '合并来源数量无效');
    const current = await read(task.current, task.original);
    const history = new Map<string, { base: FileText; upstream: Span[] }>();
    const views: { mod: FileText; edits: Span[]; owner: string }[] = [];
    const writes: Write[] = [];
    let cost = 0;
    for (const { owner, base: hash, output, modified, undo } of task.sources) {
        const mod = await read(modified, output);
        let base = current;
        let upstream: Span[] = [];
        if (hash !== task.original) {
            check(
                undo && undo.input === output && undo.base === hash,
                owner + ' 缺少旧版原文 ' + hash + '，请导入含适配资料的组合备份或更新模组'
            );
            // Every record must round-trip, even when a previous package used this baseline.
            const restored = await restore(mod, undo);
            const prior = history.get(hash) ?? { base: restored, upstream: diff(restored, current) };
            history.set(hash, prior);
            base = prior.base;
            upstream = prior.upstream;
        }
        const edits = diff(base, mod);
        cost += edits.length * (upstream.length + base.lines.length);
        check(cost <= 8000000 && writes.length + edits.length <= 1024, '文件修改过于分散，请使用兼容补丁');
        for (const edit of edits) writes.push(locate(base, mod, current, upstream, edit, owner));
        views.push({ owner, mod, edits });
    }
    const result = combine(current, writes);
    for (const { mod, edits, owner } of views) verify(mod, result, edits, owner);
    if (history.size) {
        const overrides = writes.filter((w) => !w.satisfied);
        const insertions = new Set(overrides.filter((w) => w.start === w.end).map((w) => w.start));
        for (const { upstream } of history.values())
            verify(current, result, remainingUpstream(upstream, overrides), '新版原文', insertions);
    }
    return encoder.encode(result.text);
}
