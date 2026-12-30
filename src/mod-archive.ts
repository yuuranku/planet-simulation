// 仅读取 Blob。目录位置保留在私有表中，调用方不能改写解压范围或预算。
(function (G) {
    'use strict';
    const MiB = 1024 * 1024;
    const maxPackage = 128 * MiB,
        maxTotal = 256 * MiB,
        maxFile = 64 * MiB;
    interface ArchiveIndex {
        readonly kind: 'schema1' | 'schema3' | 'profile';
        readonly manifest: unknown;
        readonly entries: readonly { readonly path: string; readonly size: number }[];
        readonly expandedSize: number;
    }
    interface Entry {
        path: string;
        size: number;
        packed: number;
        offset: number;
        method: number;
        flags: number;
        crc: number;
    }
    interface Source {
        blob: Blob;
        files: Map<string, Entry>;
        nested: Map<string, number>;
    }
    const sources = new WeakMap<ArchiveIndex, Source>();

    function check(ok: unknown, message: string): asserts ok {
        if (!ok) throw Error(message);
    }
    function checkPath(path: string): string {
        check(
            typeof path === 'string' &&
                path.length > 0 &&
                path.normalize('NFC') === path &&
                !/[\\%?#:\p{Cc}\p{Cs}\uFEFF]/u.test(path) &&
                path.split('/').every((part) => part && part !== '.' && part !== '..'),
            '非法路径或非 NFC 路径 ' + path
        );
        return path;
    }

    // 语法交给原生解析器。第二遍只读字符串、对象边界和数字，避免重复键被静默覆盖。
    function parseJSON(text: string): unknown {
        check(typeof text === 'string', 'JSON 清单必须是文本');
        text = text.replace(/^\uFEFF/, '');
        let result: unknown;
        try {
            result = JSON.parse(text);
        } catch {
            throw Error('JSON 清单语法错误');
        }
        const objects: Set<string>[] = [];
        const tokens = /"(?:[^"\\]|\\.)*"\s*:?|[{}]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;
        for (const [token] of text.matchAll(tokens)) {
            if (token === '{') objects.push(new Set());
            else if (token === '}') objects.pop();
            else if (token.startsWith('"')) {
                const key = token.endsWith(':');
                const value: string = JSON.parse(key ? token.slice(0, -1) : token);
                check(!/\p{Cs}/u.test(value), 'JSON 清单含无效 Unicode');
                if (key) {
                    const keys = objects[objects.length - 1];
                    check(!keys.has(value), 'JSON 清单重复键 ' + value);
                    keys.add(value);
                }
            } else check(Number.isFinite(Number(token)), 'JSON 清单含非有限数字');
        }
        return result;
    }

    function decode(data: Uint8Array, path: string): string {
        try {
            return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data);
        } catch {
            throw Error(path + ' 不是有效 UTF-8');
        }
    }
    function manifestOf(bytes: Uint8Array, path: string): Record<string, unknown> {
        try {
            const m = parseJSON(decode(bytes, path));
            check(m && typeof m === 'object' && !Array.isArray(m), '清单必须是对象');
            return m as Record<string, unknown>;
        } catch (error) {
            throw Error(path + ' ' + String(error));
        }
    }
    const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
        for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
        return n;
    });
    async function extract(blob: Blob, entry: Entry): Promise<Uint8Array<ArrayBuffer>> {
        const { path, offset, packed, size, method } = entry;
        const slice = blob.slice(offset, offset + packed);
        const output = new Uint8Array(size);
        let n = 0,
            crc = -1;
        try {
            const stream =
                method === 8 ? slice.stream().pipeThrough(new DecompressionStream('deflate-raw')) : slice.stream();
            const reader = stream.getReader();
            try {
                for (;;) {
                    const { done, value } = await reader.read();
                    if (done) break;
                    if (n + value.length > size) {
                        await reader.cancel();
                        throw Error('实际解压长度超限');
                    }
                    output.set(value, n);
                    for (let i = 0; i < value.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ value[i]) & 255];
                    n += value.length;
                }
            } finally {
                reader.releaseLock();
            }
        } catch (error) {
            throw Error(path + ' 解压失败 ' + String(error));
        }
        check(n === size, path + ' 解压长度错误');
        check(~crc >>> 0 === entry.crc, path + ' CRC 校验失败');
        return output;
    }

    async function view(blob: Blob, start: number, length: number) {
        return new DataView(await blob.slice(start, start + length).arrayBuffer());
    }
    function nameAt(data: DataView, start: number, length: number) {
        return decode(new Uint8Array(data.buffer, start, length), 'ZIP 文件名');
    }
    // 显式目录和隐式父目录必须同名同形，禁止文件占用目录前缀。
    function register(names: Map<string, string>, path: string) {
        const parts = path.split('/');
        check(parts.length <= 129 && names.size <= 65536, path + ' ZIP 目录层级或目录数超限');
        let prefix = '';
        for (let i = 0; i < parts.length; i++) {
            if (!parts[i]) break;
            prefix += parts[i];
            const folded = prefix.toUpperCase().toLowerCase();
            if (i < parts.length - 1) prefix += '/';
            const previous = names.get(folded);
            check(previous === undefined || previous === prefix, path + ' 路径大小写或目录冲突 ' + previous);
            names.set(folded, prefix);
        }
    }
    async function directory(blob: Blob) {
        check(blob.size >= 22, 'ZIP 目录缺失');
        // 兼容标准 ZIP 末尾注释（最长 65535 字节），逆序搜索合法 EOCD 记录。
        const searchLen = Math.min(blob.size, 22 + 65535);
        const searchBase = blob.size - searchLen;
        const tailBuf = await view(blob, searchBase, searchLen);
        let eocdPos = -1;
        for (let i = searchLen - 22; i >= 0; i--) {
            if (tailBuf.getUint32(i, true) === 0x06054b50 && i + 22 + tailBuf.getUint16(i + 20, true) === searchLen) {
                eocdPos = i;
                break;
            }
        }
        check(eocdPos >= 0, 'ZIP 目录缺失');
        const end = searchBase + eocdPos;
        const count = tailBuf.getUint16(eocdPos + 10, true),
            length = tailBuf.getUint32(eocdPos + 12, true),
            start = tailBuf.getUint32(eocdPos + 16, true);
        check(
            !tailBuf.getUint32(eocdPos + 4, true) &&
                count === tailBuf.getUint16(eocdPos + 8, true) &&
                count > 0 &&
                count <= 8193 &&
                length <= 8 * MiB &&
                start + length === end,
            'ZIP 目录长度或项数异常'
        );
        const data = await view(blob, start, length);
        const u16 = (n: number) => data.getUint16(n, true),
            u32 = (n: number) => data.getUint32(n, true);
        const entries: Entry[] = [];
        const names = new Map<string, string>(),
            seen = new Set<string>();
        let pos = 0,
            total = 0,
            files = 0;
        for (let i = 0; i < count; i++) {
            check(pos + 46 <= length && u32(pos) === 0x02014b50 && !u16(pos + 34), 'ZIP 目录条目异常');
            const len = u16(pos + 28),
                next = pos + 46 + len + u16(pos + 30) + u16(pos + 32);
            check(next <= length && len <= 4096, 'ZIP 路径过长或目录越界');
            const path = nameAt(data, pos + 46, len),
                dir = path.endsWith('/');
            checkPath(dir ? path.slice(0, -1) : path);
            check(!seen.has(path), path + ' 路径重复');
            seen.add(path);
            register(names, path);
            const attrs = u32(pos + 38),
                type = attrs >>> 28;
            check(
                (!type || type === (dir ? 4 : 8)) && !(attrs & 0x400) && (!(attrs & 16) || dir),
                path + ' 不允许链接或特殊文件'
            );
            const size = u32(pos + 24),
                packed = u32(pos + 20),
                flags = u16(pos + 8),
                method = u16(pos + 10),
                crc = u32(pos + 16);
            total += size;
            check(
                total <= maxTotal &&
                    (dir
                        ? !size && !crc
                        : ++files <= 4097 && size <= (path.startsWith('packages/') ? maxPackage : maxFile)),
                path + ' 展开容量或资源项数超限'
            );
            check(!(flags & 1), path + ' ZIP 已加密，请不要设置密码');
            check(
                !(flags & ~2062) && ((method === 0 && size === packed) || method === 8),
                path + ' ZIP 压缩方式或长度错误'
            );
            entries.push({ path, size, packed, flags, method, crc, offset: u32(pos + 42) });
            pos = next;
        }
        check(pos === length, 'ZIP 目录长度错误');
        entries.sort((a, b) => a.offset - b.offset);
        let cursor = 0;
        for (const e of entries) {
            const { path, offset } = e;
            check(offset === cursor && offset + 30 <= start, path + ' ZIP 文件区间异常');
            const h = await view(blob, offset, Math.min(start - offset, 30 + new TextEncoder().encode(path).length));
            const len = h.getUint16(26, true);
            const hasDD = (e.flags & 8) !== 0;
            const lhCrc = h.getUint32(14, true);
            const lhPacked = h.getUint32(18, true);
            const lhSize = h.getUint32(22, true);
            check(
                h.getUint32(0, true) === 0x04034b50 &&
                    h.getUint16(6, true) === e.flags &&
                    h.getUint16(8, true) === e.method &&
                    (lhCrc === e.crc || (hasDD && lhCrc === 0)) &&
                    (lhPacked === e.packed || (hasDD && lhPacked === 0)) &&
                    (lhSize === e.size || (hasDD && lhSize === 0)) &&
                    30 + len === h.byteLength &&
                    nameAt(h, 30, len) === path,
                path + ' ZIP 本地文件头不匹配'
            );
            e.offset = offset + 30 + len + h.getUint16(28, true);
            cursor = e.offset + e.packed;
            check(cursor <= start, path + ' ZIP 数据越界');
            if (hasDD) {
                // 标准流式 ZIP Data Descriptor：16 字节（含 0x08074b50 签名）或 12 字节（无签名）。
                check(cursor + 12 <= start, path + ' ZIP 数据描述符截断');
                const dd = await view(blob, cursor, Math.min(16, start - cursor));
                if (dd.byteLength >= 16 && dd.getUint32(0, true) === 0x08074b50 &&
                    dd.getUint32(4, true) === e.crc && dd.getUint32(8, true) === e.packed && dd.getUint32(12, true) === e.size) {
                    cursor += 16;
                } else if (dd.getUint32(0, true) === e.crc && dd.getUint32(4, true) === e.packed && dd.getUint32(8, true) === e.size) {
                    cursor += 12;
                } else {
                    throw Error(path + ' ZIP 数据描述符不匹配');
                }
            }
        }
        check(cursor === start, 'ZIP 数据与目录区间异常');
        return { entries, total };
    }

    function publish(
        blob: Blob,
        kind: ArchiveIndex['kind'],
        manifest: unknown,
        items: Entry[],
        expandedSize: number
    ): ArchiveIndex {
        const files = new Map<string, Entry>();
        for (const e of items) if (!e.path.endsWith('/')) files.set(e.path, e);
        const entries = Object.freeze(Array.from(files.values(), ({ path, size }) => Object.freeze({ path, size })));
        const index = Object.freeze({ kind, manifest, entries, expandedSize });
        sources.set(index, { blob, files, nested: new Map() });
        return index;
    }

    async function inspect(blob: Blob): Promise<ArchiveIndex> {
        check(blob.size > 0 && blob.size <= maxPackage, 'ZIP 包为空或超过 128 MiB');
        if ((await view(blob, 0, 1)).getUint8(0) !== 80) {
            check(blob.size <= 65536, 'mod.json 超过 64 KiB');
            const manifest = manifestOf(new Uint8Array(await blob.arrayBuffer()), 'mod.json');
            check(manifest['schema'] === 1, 'mod.json 独立 JSON 仅支持 schema 1');
            return publish(
                blob,
                'schema1',
                manifest,
                [{ path: 'mod.json', size: blob.size, offset: 0, packed: blob.size, method: -1, crc: 0, flags: 0 }],
                blob.size
            );
        }
        const { entries, total } = await directory(blob);
        const roots = entries.filter((e) => e.path === 'mod.json' || e.path === 'profile.json');
        if (!roots.length) {
            if (entries.some(e => e.path === 'world.json'))
                throw Error('这看起来是世界存档。请回到首页，选择“导入存档”打开它。');
            if (entries.some(e => /\/(mod|profile)\.json$/.test(e.path)))
                throw Error('模组配置文件藏在子文件夹里。请打开该文件夹，选中里面的所有文件和文件夹一起压缩，不要压缩外层文件夹。');
            throw Error('无法识别此模组。请选择本游戏的模组或组合备份，打开压缩包后应直接看到 mod.json 或 profile.json。');
        }
        const root = roots.find(e => e.path === 'mod.json') ?? roots[0];
        check(root.size <= MiB, root.path + ' 清单超过 1 MiB');
        const manifest = manifestOf(await extract(blob, root), root.path);
        check(roots.length === 1 || manifest['schema'] === 1, '压缩包最外层（根目录）同时有 mod.json 和 profile.json。请将模组和组合备份分开打包。');
        let kind: ArchiveIndex['kind'];
        if (root.path === 'profile.json') {
            const profile = manifest['profile'];
            check(profile === 2 || profile === 3, 'profile.json 不支持的组合版本');
            if (profile === 3) {
                const undo: unknown = manifest['undo'];
                check(Array.isArray(undo) && undo.length > 0 && undo.length <= 256, '组合恢复资料数量须为 1 至 256 份');
            } else check(!Object.hasOwn(manifest, 'undo'), '组合格式 2 不支持恢复资料');
            kind = 'profile';
        } else {
            check(manifest['schema'] === 1 || manifest['schema'] === 3, 'mod.json 不支持的 schema 版本');
            kind = manifest['schema'] === 1 ? 'schema1' : 'schema3';
        }
        if (kind === 'schema1')
            check(blob.size <= 524288 && entries.length <= 32 && total <= 262144, 'mod.json 旧包容量或项数超限');
        for (const e of entries) {
            const path = e.path;
            if (kind === 'schema1') {
                check(
                    e.size <= 65536 && /^[a-z][a-z0-9-]{0,31}\.json$/.test(path),
                    path + ' 不符合 schema 1 容量或文件名要求'
                );
            } else if (e !== root) {
                if (kind === 'profile')
                    check(
                        path === 'packages/' || /^packages\/[0-9a-f]{64}\.zip$/.test(path),
                        path + ' 组合内只允许 packages/<digest>.zip'
                    );
                else check(/^(add|override)\//.test(path), path + ' 资源必须位于 add/ 或 override/');
            }
        }
        return publish(blob, kind, manifest, entries, total);
    }

    async function readEntry(index: ArchiveIndex, path: string): Promise<Uint8Array> {
        const source = sources.get(index),
            e = source?.files.get(path);
        check(source && e, path + ' ZIP 文件不存在或索引无效');
        if (e.method === -1) return new Uint8Array(await source.blob.arrayBuffer());
        const bytes = await extract(source.blob, e);
        if (index.kind === 'profile' && path !== 'profile.json' && !source.nested.has(path)) {
            try {
                const child = await inspect(new Blob([bytes]));
                check(child.kind === 'schema3', '只允许内嵌一层 schema 3 包');
                let total = index.entries.find((file) => file.path === 'profile.json')!.size;
                for (const [name, size] of source.nested) if (name !== path) total += size;
                check(total + child.expandedSize <= maxTotal, '组合展开容量超限');
                source.nested.set(path, child.expandedSize);
            } catch (error) {
                throw Error(path + ' ' + String(error));
            }
        }
        return bytes;
    }
    Object.assign(G, { ModArchive: Object.freeze({ inspect, readEntry, checkPath, parseJSON }) });
})(globalThis);
