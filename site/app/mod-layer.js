// Schema 3 trusted game code. Shared by the installer, CLI and regression tests.
(function (G) {
    'use strict';
    const enc = new TextEncoder(),
        dec = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
    function check(ok, message) {
        if (!ok) throw Error(message);
    }
    const obj = (x) => x && typeof x === 'object' && !Array.isArray(x);
    const hex = (s) => typeof s === 'string' && /^[a-f0-9]{64}$/.test(s);
    const id = (s) => typeof s === 'string' && /^[a-z][a-z0-9.-]{0,63}$/.test(s);
    const version = (s) => typeof s === 'string' && /^\d+\.\d+\.\d+$/.test(s);
    const hash = async (b) =>
        Array.from(
            new Uint8Array(await crypto.subtle.digest('SHA-256', typeof b === 'string' ? enc.encode(b) : b)),
            (n) => n.toString(16).padStart(2, '0')
        ).join('');
    function path(p) {
        check(
            typeof p === 'string' &&
                p.length <= 240 &&
                p === p.normalize('NFC') &&
                p
                    .split('/')
                    .every(
                        (k) =>
                            /^[\p{L}\p{N}_@.+ -]+$/u.test(k) &&
                            k.trim() === k &&
                            !k.endsWith('.') &&
                            !['__proto__', 'prototype', 'constructor'].includes(k)
                    ),
            '非法资源路径 ' + p
        );
        return p;
    }
    const targets = Object.freeze({
        shell: 'index.html',
        engine: 'engine/index.html',
        world: 'engine/core/worker.js',
        city: 'engine/citygen/assets/city-worker.js',
        town: 'engine/town/town-worker.js',
        globe: 'engine/globe/globe.html',
        export: 'engine/app/export-worker.js',
        editor: 'engine/app/creation-coast-worker.js',
        save: 'engine/app/creation-save-worker.js',
        analysis: 'engine/app/creation-analysis-worker.js',
        cityPage: 'engine/citygen/index.html',
        image: 'engine/app/image-import-worker.js'
    });
    function keys(x, names) {
        check(
            obj(x) && Object.keys(x).every((k) => names.includes(k)),
            '未知字段或格式错误 ' + Object.keys(x || {}).join(',')
        );
    }
    function validate(m) {
        keys(m, [
            'schema',
            'apiVersion',
            'id',
            'name',
            'version',
            'gameVersions',
            'files',
            'entries',
            'requires',
            'loadAfter',
            'conflicts',
            'description',
            'author',
            'license'
        ]);
        check(m.schema === 3 && m.apiVersion === '2.0.0', '仅支持可信代码包 Schema 3 / API 2.0.0');
        check(
            id(m.id) && version(m.version) && typeof m.name === 'string' && m.name.trim() && m.name.length <= 96,
            '标识、版本或名称错误'
        );
        check(
            Array.isArray(m.gameVersions) &&
                m.gameVersions.length &&
                m.gameVersions.every((x) => typeof x === 'string' && /^\d+\.\d+(?:\.\d+)?\.(?:\*|\d+)$/.test(x)),
            '请声明游戏版本'
        );
        for (const k of ['loadAfter', 'conflicts'])
            if (m[k] !== undefined) check(Array.isArray(m[k]) && m[k].every(id), '依赖格式错误');
        if (m.requires !== undefined)
            check(
                obj(m.requires) && Object.entries(m.requires).every(([k, v]) => id(k) && (v === '*' || version(v))),
                '前置版本错误'
            );
        check(Array.isArray(m.files) && m.files.length > 0 && m.files.length <= 4096, '资源清单为空或过大');
        const names = new Set();
        for (const f of m.files) {
            keys(f, ['target', 'op', 'file', 'baseSha256', 'source']);
            const key = path(f.target);
            check(
                !names.has(key) && ['add', 'replace', 'patch', 'remove', 'alias'].includes(f.op),
                '重复目标或未知操作 ' + key
            );
            names.add(key);
            check(
                (f.op === 'alias') === Object.hasOwn(f, 'source') &&
                    ['add', 'replace', 'patch'].includes(f.op) === Object.hasOwn(f, 'file') &&
                    ['replace', 'patch', 'remove'].includes(f.op) === Object.hasOwn(f, 'baseSha256'),
                '文件操作参数不匹配 ' + key
            );
            if (['replace', 'patch', 'remove'].includes(f.op)) check(hex(f.baseSha256), '缺少原文件摘要 ' + key);
            if (f.op === 'alias') path(f.source);
            else if (f.op !== 'remove') check(path(f.file) !== 'mod.json', '不能引用清单');
        }
        check(m.entries === undefined || (Array.isArray(m.entries) && m.entries.length <= 128), '入口列表错误');
        for (const e of m.entries ?? []) {
            keys(e, ['context', 'path', 'phase', 'target']);
            check(
                (Object.hasOwn(targets, e.context) || (e.context === 'custom' && path(e.target))) &&
                    ['ready', 'boot'].includes(e.phase) &&
                    m.files.some((f) => f.target === path(e.path) && f.op !== 'remove') &&
                    e.path.endsWith('.js'),
                '脚本入口错误'
            );
        }
        return m;
    }
    async function unpack(bytes, api = G.ModApi) {
        check(bytes.length <= 128 * 1024 * 1024, '单包压缩后限 128 MiB');
        const list = api.zipEntries(bytes, 4097);
        let size = 0;
        const all = new Map();
        for (const e of list) {
            if (e.name.endsWith('/') && !e.size) {
                path(e.name.slice(0, -1));
                continue;
            }
            path(e.name);
            size += e.size;
            check(
                size <= 256 * 1024 * 1024 && e.size <= (e.name === 'mod.json' ? 1024 * 1024 : 64 * 1024 * 1024),
                '解压容量超限'
            );
            all.set(e.name, e);
        }
        check(all.has('mod.json'), 'ZIP 根目录缺少 mod.json');
        const meta = validate(
            JSON.parse(dec.decode(await api.readEntry(bytes, all.get('mod.json'))).replace(/^\uFEFF/, ''))
        );
        const files = new Map();
        for (const f of meta.files)
            if (f.file && !files.has(f.file)) {
                const e = all.get(f.file);
                check(e, '未找到 ' + f.file);
                files.set(f.file, await api.readEntry(bytes, e));
            }
        check(all.size === files.size + 1, '包内包含未声明文件');
        return { meta, files, digest: await hash(bytes) };
    }
    function order(packages, game) {
        const found = new Map(),
            done = new Set(),
            visiting = new Set(),
            sorted = [];
        for (const p of packages) {
            const m = validate(p.meta);
            check(!found.has(m.id), '同一组合不能启用多个版本 ' + m.id);
            found.set(m.id, p);
            check(
                m.gameVersions.some((v) => v === game || (v.endsWith('.*') && game.startsWith(v.slice(0, -1)))),
                m.id + ' 不支持游戏 ' + game
            );
        }
        function visit(p) {
            const m = p.meta;
            if (done.has(m.id)) return;
            check(!visiting.has(m.id), '循环依赖 ' + m.id);
            visiting.add(m.id);
            for (const k of m.conflicts ?? []) check(!found.has(k), m.id + ' 与 ' + k + ' 互斥');
            for (const [k, v] of Object.entries(m.requires ?? {})) {
                const dep = found.get(k);
                check(dep && (v === '*' || dep.meta.version === v), m.id + ' 需要 ' + k + '@' + v);
                visit(dep);
            }
            for (const k of m.loadAfter ?? []) if (found.has(k)) visit(found.get(k));
            visiting.delete(m.id);
            done.add(m.id);
            sorted.push(p);
        }
        packages.forEach(visit);
        return sorted;
    }
    // Common ancestor line coordinates. Split only at unique unchanged anchors.
    function diff(base, other) {
        const a = base.split('\n'),
            b = other.split('\n'),
            edits = [];
        function range(i, end, j, last, depth) {
            while (i < end && j < last && a[i] === b[j]) {
                i++;
                j++;
            }
            while (i < end && j < last && a[end - 1] === b[last - 1]) {
                end--;
                last--;
            }
            if (i === end && j === last) return;
            if (i < end && j < last && depth < 20) {
                const table = new Map();
                for (let x = j; x < last; x++) table.set(b[x], table.has(b[x]) ? -1 : x);
                const seen = new Set(),
                    dup = new Set();
                for (let x = i; x < end; x++) {
                    if (seen.has(a[x])) dup.add(a[x]);
                    seen.add(a[x]);
                }
                for (let n = 0; n < end - i; n++) {
                    const mid = i + Math.floor((end - i) / 2) + (n % 2 ? (n + 1) / -2 : n / 2);
                    const at = table.get(a[mid]);
                    if (at === undefined || at < 0 || dup.has(a[mid])) continue;
                    range(i, mid, j, at, depth + 1);
                    range(mid + 1, end, at + 1, last, depth + 1);
                    return;
                }
            }
            edits.push({ at: i, old: a.slice(i, end), put: b.slice(j, last) });
        }
        range(0, a.length, 0, b.length, 0);
        return edits;
    }
    function merge(original, changes, target) {
        const lines = original.split('\n'),
            edits = [];
        for (const [owner, list] of changes) {
            check(Array.isArray(list) && list.length <= 20000, '补丁格式错误 ' + target);
            for (const e of list) {
                keys(e, ['at', 'old', 'put']);
                check(
                    Number.isSafeInteger(e.at) &&
                        e.at >= 0 &&
                        [e.old, e.put].every(
                            (arr) => Array.isArray(arr) && arr.every((x) => typeof x === 'string' && !x.includes('\n'))
                        ) &&
                        e.at + e.old.length <= lines.length &&
                        e.old.every((v, i) => v === lines[e.at + i]),
                    '补丁基线不符 ' + target + ' ' + owner
                );
                edits.push({ ...e, owner });
            }
        }
        edits.sort((a, b) => a.at - b.at);
        let cursor = 0,
            prev;
        const out = [];
        for (const e of edits) {
            if (prev && prev.at === e.at && JSON.stringify([prev.old, prev.put]) === JSON.stringify([e.old, e.put]))
                continue;
            check(
                e.at >= cursor && prev?.at !== e.at,
                '合并冲突 ' + target + ' 第 ' + (e.at + 1) + ' 行 ' + prev?.owner + ' / ' + e.owner
            );
            out.push(lines.slice(cursor, e.at), e.put);
            cursor = e.at + e.old.length;
            prev = e;
        }
        out.push(lines.slice(cursor));
        return out.flat().join('\n');
    }

    async function resolve(packages, catalog, read) {
        const sorted = order(packages, catalog.game),
            groups = new Map(),
            entries = new Map(),
            output = new Map(),
            aliases = new Map();
        const base = async (name) => {
            check(Object.hasOwn(catalog.files, name), '本体没有资源 ' + name);
            const bytes = await read(name);
            check((await hash(bytes)) === catalog.files[name], '本体文件已变化，请刷新版本 ' + name);
            return bytes;
        };
        for (const p of sorted) {
            for (const f of p.meta.files) {
                if (!groups.has(f.target)) groups.set(f.target, []);
                groups.get(f.target).push({ owner: p.meta.id, f, bytes: p.files.get(f.file) });
            }
            for (const e of p.meta.entries ?? []) {
                const name = e.context === 'custom' ? e.target : targets[e.context];
                check(/\.(html|js)$/.test(name), '无法注入入口 ' + name);
                if (!entries.has(name)) entries.set(name, []);
                entries.get(name).push(e);
            }
        }
        for (const [name, rows] of groups) {
            const { f, bytes } = rows[0],
                exists = Object.hasOwn(catalog.files, name);
            const conflict = '文件冲突 ' + name + ' ' + rows.map((x) => x.owner).join(' / ');
            for (const row of rows) {
                if (['add', 'alias'].includes(row.f.op)) check(!exists, '新增资源已存在 ' + name);
                else
                    check(
                        exists && catalog.files[name] === row.f.baseSha256,
                        '基线不匹配，请重新生成补丁 ' + row.owner + ' ' + name
                    );
            }
            if (f.op === 'alias') {
                check(
                    rows.every((x) => x.f.op === 'alias' && x.f.source === f.source),
                    conflict
                );
                aliases.set(name, f.source);
                continue;
            }
            if (f.op === 'remove') {
                check(
                    rows.every((x) => x.f.op === 'remove') && !['index.html', 'engine/index.html'].includes(name),
                    conflict
                );
                output.set(name, null);
                continue;
            }
            check(
                rows.every((x) => x.bytes && ['add', 'replace', 'patch'].includes(x.f.op)),
                conflict
            );
            if (
                rows.every((x) => x.f.op === f.op) &&
                f.op !== 'patch' &&
                new Set(await Promise.all(rows.map((x) => hash(x.bytes)))).size === 1
            ) {
                output.set(name, bytes);
                continue;
            }
            check(exists && /\.(css|m?js|html|json|txt|svg)$/i.test(name), conflict);
            const text = dec.decode(await base(name));
            const changes = rows.map((r) => [
                r.owner,
                r.f.op === 'patch' ? JSON.parse(dec.decode(r.bytes)) : diff(text, dec.decode(r.bytes))
            ]);
            output.set(name, enc.encode(merge(text, changes, name)));
        }
        for (const [name, source] of aliases) {
            const seen = new Set([name]);
            let next = source;
            while (aliases.has(next)) {
                check(!seen.has(next), '别名循环 ' + next);
                seen.add(next);
                next = aliases.get(next);
            }
            const data = output.has(next) ? output.get(next) : await base(next);
            check(data, '别名目标已删除 ' + name);
            output.set(name, data);
        }
        // Inject the runtime before game scripts. Each URL stays under the immutable mount.
        for (const name of [
            ...Object.values(targets),
            'engine/app/creation-analysis-worker.js',
            'engine/citygen/index.html'
        ]) {
            if (
                (Object.hasOwn(catalog.files, name) || output.has(name)) &&
                output.get(name) !== null &&
                !entries.has(name)
            )
                entries.set(name, []);
        }
        for (const [name, items] of entries) {
            for (const entry of items) check(output.get(entry.path) && entry.path !== name, '入口不可用 ' + entry.path);
            const data = output.has(name) ? output.get(name) : await base(name);
            check(data, '入口已删除 ' + name);
            const prefix = '../'.repeat(name.split('/').length - 1);
            const html = name.endsWith('.html');
            function tags(paths) {
                const urls = paths.map((p) => prefix + p);
                return html
                    ? urls.map((url) => '<script src="' + url + '"></script>').join('\n')
                    : urls.length
                      ? '\nimportScripts(' + urls.map((x) => JSON.stringify(x)).join(',') + ');\n'
                      : '';
            }
            const pre = tags(['app/mod-runtime.js', ...items.filter((e) => e.phase === 'boot').map((e) => e.path)]);
            const post = tags(items.filter((e) => e.phase === 'ready').map((e) => e.path));
            let text = dec.decode(data);
            if (html) {
                check(/<head\b[^>]*>/i.test(text) && /<\/body\s*>/i.test(text), '页面需要 head 和 body ' + name);
                text = text.replace(/<head\b[^>]*>/i, (x) => x + pre).replace(/<\/body\s*>/i, (x) => post + x);
            } else text = '"use strict";\n' + pre + text + '\n' + post;
            output.set(name, enc.encode(text));
        }
        const files = [];
        for (const name of [...output.keys()].sort())
            files.push([name, output.get(name) ? await hash(output.get(name)) : null]);
        const lock = {
            resolver: 1,
            api: '2.0.0',
            game: catalog.game,
            base: await hash(JSON.stringify(catalog.files)),
            packages: sorted.map((p) => [p.meta.id, p.meta.version, p.digest]),
            files
        };
        return {
            lock,
            output,
            key: await hash(JSON.stringify(lock)),
            owners: Object.fromEntries([...groups].map(([k, v]) => [k, v.map((x) => x.owner)]))
        };
    }
    G.ModLayer = Object.freeze({ hash, validate, path, unpack, order, diff, merge, resolve, targets });
})(globalThis);
