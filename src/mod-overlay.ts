// Pure code-package planning. No author script is evaluated here.
(function (root: typeof globalThis) {
    'use strict';
    type Json = Record<string, unknown>;
    type Ref = { id: string; version: string; content: string };
    type Meta = {
        id: string;
        version: string;
        name: string;
        requires: Record<string, string>;
        gameVersions: readonly string[];
        loadAfter: readonly string[];
        conflicts: readonly string[];
    };
    type Index = { kind: string; manifest: unknown; entries: readonly { path: string; size: number }[] };
    type Catalog = {
        version: 1;
        build: string;
        files: Record<string, { sha256: string; size: number; mime: string; replaceable: boolean; gameVersion?: string }>;
        entries: Record<string, { path: string; kind: 'html' | 'worker'; offset: number }>;
    };
    type Rule = { target: string; baseSha256: string; supersedes: Record<string, string> };
    type Manifest = Meta & {
        schema: 3;
        apiVersion: string;
        add: string[];
        replace: Rule[];
        entries: { context: string; path: string }[];
    };
    type FileInfo = { path: string; size: number; digest: string };
    type CodePackage = { manifest: Manifest; ref: Ref; files: FileInfo[] };
    type Target = { path: string; owner: string; output: string; original?: string };
    type Candidate = { target: Target; grants: Record<string, string>; base?: string; size: number };
    type Source = { owner: string; base: string; output: string };
    type Merge = (path: string, original: string, sources: Source[]) => Promise<string>;
    type Derived = { path: string; original: string; output: string; contributors: string[] };
    type Entry = { context: string; owner: string; path: string };
    type Plan = { resolver: 1 | 2; runtime: 3; packages: Ref[]; targets: (Target | Derived)[]; entries: Entry[] };
    const G = root as typeof globalThis & {
        ModManifest: { validate(m: unknown): Meta; resolve(items: unknown[], game: string): readonly Meta[] };
        ModArchive: {
            inspect(blob: Blob): Promise<Index>;
            readEntry(index: Index, path: string): Promise<Uint8Array>;
            checkPath(path: string): string;
        };
    };
    const encoder = new TextEncoder();
    const contexts = ['shell', 'engine', 'world', 'city', 'town', 'globe', 'export'];
    const hashPattern = /^[a-f0-9]{64}$/;
    function check(ok: unknown, message: string): asserts ok {
        if (!ok) throw new Error(message);
    }
    function object(v: unknown): v is Json {
        return !!v && typeof v === 'object' && !Array.isArray(v);
    }
    function fields(v: unknown, allowed: string[], label: string): asserts v is Json {
        check(object(v), label + ' 须为对象');
        for (const k of Object.keys(v)) check(allowed.includes(k), label + ' 未识别字段 ' + k);
    }
    function list(v: unknown, max: number, label: string): unknown[] {
        if (v === undefined) return [];
        check(Array.isArray(v) && v.length <= max, label + ' 须为数组，至多 ' + max + ' 项');
        return v;
    }
    function pathOf(v: unknown): string {
        check(typeof v === 'string', '缺少文件路径');
        return G.ModArchive.checkPath(v);
    }
    function canonical(v: unknown): string {
        if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
        if (object(v))
            return (
                '{' +
                Object.keys(v)
                    .sort()
                    .map((k) => canonical(k) + ':' + canonical(v[k]))
                    .join(',') +
                '}'
            );
        check(
            v === null ||
                typeof v === 'boolean' ||
                typeof v === 'string' ||
                (typeof v === 'number' && Number.isFinite(v)),
            '无效的 JSON 值'
        );
        if (typeof v === 'string') check(!/[\uD800-\uDFFF]/u.test(v), '无效 Unicode');
        return JSON.stringify(v);
    }
    async function digest(bytes: Uint8Array) {
        const data =
            bytes.buffer instanceof ArrayBuffer
                ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
                : new Uint8Array(bytes);
        const sum = await crypto.subtle.digest('SHA-256', data);
        return Array.from(new Uint8Array(sum), (b) => b.toString(16).padStart(2, '0')).join('');
    }
    const hash = (v: unknown) => digest(encoder.encode(canonical(v)));
    function compare(a: string, b: string) {
        const x = encoder.encode(a),
            y = encoder.encode(b);
        for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
        return x.length - y.length;
    }
    function metadata(m: Json) {
        const { apiVersion, add, replace, entries, ...common } = m;
        return { ...common, schema: 1 };
    }
    function validate(raw: unknown): Manifest {
        check(
            object(raw) && raw['schema'] === 3 && raw['apiVersion'] === '3.0.0',
            '仅支持 schema 3、apiVersion 3.0.0 的代码包'
        );
        check(!Object.hasOwn(raw, 'rules'), '代码包不能包含声明式 rules');
        const { rules, schema, ...meta } = G.ModManifest.validate(metadata(raw)) as Meta & {
            rules: unknown;
            schema: number;
        };
        const add = list(raw['add'], 4096, 'add').map(pathOf);
        const replace = list(raw['replace'], 4096, 'replace').map((r) => {
            fields(r, ['target', 'baseSha256', 'supersedes'], 'replace');
            const target = pathOf(r['target']),
                baseSha256 = r['baseSha256'];
            check(typeof baseSha256 === 'string' && hashPattern.test(baseSha256), target + ' 缺少有效 baseSha256');
            const grants = r['supersedes'] === undefined ? {} : r['supersedes'];
            check(object(grants), target + ' supersedes 须为对象');
            const supersedes: Record<string, string> = Object.create(null);
            for (const [key, value] of Object.entries(grants)) {
                check(
                    Object.hasOwn(meta.requires, key) &&
                        meta.requires[key] !== '*' &&
                        typeof value === 'string' &&
                        hashPattern.test(value),
                    target + ' 覆盖须指定精确依赖及文件摘要 ' + key
                );
                supersedes[key] = value;
            }
            return { target, baseSha256, supersedes };
        });
        const paths = [...add.map((x) => 'add/' + x), ...replace.map((x) => 'override/' + x.target)];
        check(
            paths.length > 0 &&
                paths.length <= 4096 &&
                new Set(paths.map((x) => x.toLowerCase())).size === paths.length,
            meta.id + ' 文件为空、过多或重复'
        );
        const seen = new Set<string>();
        const entries = list(raw['entries'], 128, 'entries').map((e) => {
            fields(e, ['context', 'path'], 'entries');
            const context = e['context'],
                path = pathOf(e['path']);
            check(
                typeof context === 'string' &&
                    contexts.includes(context) &&
                    add.includes(path) &&
                    path.endsWith('.js') &&
                    path.split('/').pop() !== '.js',
                meta.id + ' 入口须是 add 中的 .js 文件，且上下文受支持 ' + path
            );
            const key = context + ':' + path;
            check(!seen.has(key), '入口重复 ' + key);
            seen.add(key);
            return { context, path };
        });
        return { ...meta, schema: 3, apiVersion: '3.0.0', add, replace, entries };
    }
    function filePaths(m: Manifest) {
        return [...m.add.map((x) => 'add/' + x), ...m.replace.map((x) => 'override/' + x.target)].sort(compare);
    }
    async function read(blob: Blob, save?: (digest: string, body: Blob) => Promise<void>): Promise<CodePackage> {
        const index = await G.ModArchive.inspect(blob);
        check(index.kind === 'schema3', '请选择单个 schema 3 ZIP');
        const manifest = validate(index.manifest),
            paths = filePaths(manifest);
        const actual = new Set(index.entries.map((x) => x.path));
        for (const path of ['mod.json', ...paths]) check(actual.delete(path), '缺少已声明文件 ' + path);
        check(!actual.size, '存在未声明文件 ' + actual.values().next().value);
        const files: FileInfo[] = [];
        for (const path of paths) {
            const bytes = await G.ModArchive.readEntry(index, path);
            const sha = await digest(bytes);
            files.push({ path, digest: sha, size: bytes.length });
            if (save) await save(sha, new Blob([new Uint8Array(bytes)]));
        }
        const content = await hash({ manifest, files });
        return { manifest, files, ref: { id: manifest.id, version: manifest.version, content } };
    }
    async function plan(items: readonly CodePackage[], catalog: Catalog, game: string, merge?: Merge) {
        check(catalog?.version === 1 && object(catalog.files) && object(catalog.entries), '资源目录缺失或版本错误');
        const published = catalog.files['engine/app/config.js']?.gameVersion;
        check(published === undefined || published === game, '游戏资源已更新，请刷新页面或重启游戏后再检查组合');
        check(Array.isArray(items) && items.length > 0 && items.length <= 256, '请选择 1 至 256 个代码包');
        const selected = new Map<string, CodePackage>();
        for (const item of items as readonly CodePackage[]) {
            const manifest = validate(item.manifest),
                files = item.files;
            const paths = filePaths(manifest);
            check(
                Array.isArray(files) &&
                    files.length === paths.length &&
                    files.every(
                        (f, i) =>
                            f.path === paths[i] &&
                            hashPattern.test(f.digest) &&
                            Number.isSafeInteger(f.size) &&
                            f.size >= 0 &&
                            f.size <= 67108864
                    ),
                manifest.id + ' 文件表异常'
            );
            check(!selected.has(manifest.id), '重复模组 ' + manifest.id);
            const ref = item.ref;
            check(
                ref.id === manifest.id &&
                    ref.version === manifest.version &&
                    ref.content === (await hash({ manifest, files })),
                manifest.id + ' 摘要不一致'
            );
            selected.set(ref.id, { manifest, ref, files });
        }
        const problems: string[] = [];
        const members = [...selected.values()].map((p) => metadata({ ...p.manifest }));
        let order;
        try {
            order = G.ModManifest.resolve(members, game);
        } catch (error) {
            problems.push(error instanceof Error ? error.message : String(error));
            order = [...selected.values()].map((p) => p.manifest);
        }
        const groups = new Map<string, Candidate[]>(),
            entries: Entry[] = [],
            packages: Ref[] = [];
        const addTarget = (target: Target, grants: Record<string, string>, size = 0, base?: string) => {
            let group = groups.get(target.path);
            if (!group) {
                group = [];
                groups.set(target.path, group);
            }
            group.push({ target, grants, size, ...(base && { base }) });
        };
        for (const { id } of order) {
            const { manifest: m, files, ref } = selected.get(id)!;
            packages.push(ref);
            const byPath = new Map(files.map((f) => [f.path, f]));
            for (const path of m.add)
                addTarget(
                    { path: 'mods/' + id + '/' + path, owner: id, output: byPath.get('add/' + path)!.digest },
                    {}
                );
            for (const r of m.replace) {
                const f = Object.hasOwn(catalog.files, r.target) ? catalog.files[r.target] : undefined;
                if (!f?.replaceable) {
                    problems.push(id + ' 不允许替换或原文件不存在 ' + r.target);
                    continue;
                }
                const file = byPath.get('override/' + r.target)!;
                addTarget(
                    { path: r.target, owner: id, output: file.digest, original: f.sha256 },
                    r.supersedes,
                    file.size,
                    r.baseSha256
                );
            }
            for (const e of m.entries) {
                check(Object.hasOwn(catalog.entries, e.context), id + ' 构建不支持入口 ' + e.context);
                entries.push({ owner: id, context: e.context, path: 'mods/' + id + '/' + e.path });
            }
        }
        check(groups.size <= 65536, '组合最终文件数量超过 65536');
        const targets: Plan['targets'] = [];
        const pending: { path: string; original: string; sources: Source[] }[] = [];
        let inputs = 0,
            bytes = 0;
        for (const [path, candidates] of groups) {
            try {
                check(path.length <= 4096, '最终路径超过 4096 字符 ' + path);
                const byOwner = new Map(candidates.map((c) => [c.target.owner, c.target.output]));
                for (const c of candidates)
                    for (const [other, wanted] of Object.entries(c.grants))
                        check(byOwner.get(other) === wanted, path + ' 兼容声明已过期 ' + other);
                const original = candidates[0].target.original;
                const stale = candidates.find((c) => c.base !== original);
                const explicit = candidates.some((c) => Object.keys(c.grants).length > 0);
                if (
                    original &&
                    merge &&
                    !explicit &&
                    path.endsWith('.js') &&
                    (stale || new Set(byOwner.values()).size > 1)
                ) {
                    const sizes = [catalog.files[path].size, ...candidates.map((c) => c.size)];
                    inputs += candidates.length;
                    bytes += sizes.reduce((a, b) => a + b, 0);
                    check(
                        sizes.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 524288) &&
                            candidates.length <= 16 &&
                            inputs <= 128 &&
                            bytes <= 16 * 2 ** 20,
                        '超出自动合并容量，请拆分组合或使用兼容补丁 ' + path
                    );
                    const sources = candidates.map(({ target, base }) => ({
                        owner: target.owner,
                        base: base!,
                        output: target.output
                    }));
                    pending.push({ path, original, sources });
                    continue;
                }
                if (stale) throw Error(stale.target.owner + ' 原始文件版本不匹配 ' + path);
                const winners = candidates.filter((c) =>
                    candidates.every(
                        (b) => b.target.output === c.target.output || c.grants[b.target.owner] === b.target.output
                    )
                );
                check(
                    winners.length > 0 && new Set(winners.map((c) => c.target.output)).size === 1,
                    '文件冲突 ' + path + '：' + [...byOwner.keys()].join(' / ')
                );
                targets.push(winners[0].target);
            } catch (error) {
                problems.push(error instanceof Error ? error.message : String(error));
            }
        }
        check(!problems.length, problems.join('\n'));
        // All metadata and explicit grants must pass before reading any merge input.
        for (const { path, original, sources } of pending) {
            const contributors = sources.map((s) => s.owner);
            try {
                const output = await merge!(path, original, sources);
                check(hashPattern.test(output), '合并结果摘要无效');
                targets.push({ path, original, output, contributors });
            } catch (error) {
                throw Error(
                    '文件冲突 ' +
                        path +
                        '（' +
                        contributors.join(' / ') +
                        '）：' +
                        (error instanceof Error ? error.message : String(error))
                );
            }
        }
        targets.sort((x, y) => compare(x.path, y.path));
        const result: Plan = { resolver: pending.length ? 2 : 1, runtime: 3, packages, entries, targets };
        return { plan: result, codeKey: await hash(result) };
    }
    // Shared by APK packaging and runtime injection. Skip comments and raw text before counting tags.
    function nativeHead(text: string, path: string): string {
        const head = /^\s*<!doctype html>\s*<html(?:\s+lang="[\w-]+")?>\s*<head>/i.exec(text.slice(0, 4000))?.[0];
        const error = '原生下载槽无效 ' + path;
        check(head, error);
        const rawEnd = /<\/(script|style|title|textarea)(?=[\s/>])/gi;
        for (let i = head.length; i < text.length;) {
            const start = text.indexOf('<', i);
            if (start < 0) break;
            i = start + 1;
            if (text.startsWith('<!--', start)) {
                // HTML also closes abrupt empty comments and the --!> form.
                i = start + 4;
                if (text[i] === '>') i++;
                else if (text.startsWith('->', i)) i += 2;
                else {
                    const end = /--!?>/g;
                    end.lastIndex = i;
                    if (!end.test(text)) break;
                    i = end.lastIndex;
                }
                continue;
            }
            if (!/[a-z]/i.test(text.charAt(i))) continue;
            let quote = '',
                value = false;
            while (i < text.length) {
                const ch = text.charAt(i++);
                check(i - start <= 65536, 'HTML 标记过长');
                if (quote) {
                    if (ch === quote) quote = '';
                } else if (ch === '>') break;
                else if (!/\s/.test(ch)) {
                    if (value && (ch === '"' || ch === "'")) quote = ch;
                    value = ch === '=';
                }
            }
            const tag = text.slice(start, i);
            check(!/^<head(?=[\s/>])/i.test(tag), error);
            if (/^<script(?=[\s/>])/i.test(tag)) {
                // Consume quoted values before looking for another attribute.
                const attrs = /"[^"]*"|'[^']*'|[\s/](src)\s*=\s*['"]?\/native-download\.js(?=['"\s>?#])/gi;
                for (const match of tag.matchAll(attrs)) check(!match[1], error);
            }
            const raw = /^<(script|style|title|textarea)(?=[\s/>])/i.exec(tag);
            if (!raw) continue;
            rawEnd.lastIndex = i;
            let end;
            do {
                end = rawEnd.exec(text);
            } while (end && end[1].toLowerCase() !== raw[1].toLowerCase());
            if (!end) break;
            i = rawEnd.lastIndex;
        }
        return head;
    }
    function entrySlot(path: string, text: string) {
        const html = path.endsWith('.html');
        const marker = html ? '<!--planet-mod-entry-->' : '/*planet-mod-entry*/';
        const [before, after, ...extra] = text.split(marker);
        const valid = html
            ? /^\s*<!doctype html>\s*<html(?:\s+lang="[\w-]+")?>\s*<head>\s*(?:(?:<(?:meta|link)\s[^<>]*>|<title>[^<>]*<\/title>)\s*)*$/i.test(
                  before
              )
            : /^\s*(?:\/\*[^*]*\*\/\s*)?(?:\(function\s*\(\)\s*\{\s*)?(?:(['"])use strict\1;\s*)?$/.test(before) &&
              !/^(['"])use strict\1/.test(
                  (after || '').replace(/^(?:\s|\/\/[^\r\n\u2028\u2029]*|\/\*[\s\S]*?\*\/)*/, '')
              );
        check(
            valid && after !== undefined && extra.length === 0,
            path + ' 须在 head 首个脚本前或 Worker 严格模式声明后保留唯一标记 ' + marker
        );
        return marker;
    }
    Object.assign(root, {
        ModOverlay: Object.freeze({ nativeHead, entrySlot, plan, read, validate, digest, hash, canonical })
    });
})(globalThis);
