/* 世界数据包导入：解 ZIP（store）→ 逐块解 gzip + JSON.parse → 按 manifest.tree 组装 →
   还原大 TypedArray，产出完整 world 供 worker 直接装载（不推演）。
   与 world-export v2 配套；纯派生读取，不改动任何现有世界。 */
(function (root: unknown): void {
    'use strict';
    interface ImportScope {
        DecompressionStream?: unknown;
        TextDecoder: new () => { decode(input: Uint8Array): string };
        Response: new (body?: unknown) => { arrayBuffer(): Promise<ArrayBuffer>; json(): Promise<unknown> };
        Uint8Array: Uint8ArrayConstructor;
        DataView: DataViewConstructor;
        ArrayBuffer: ArrayBufferConstructor;
        [key: string]: unknown;
    }
    const G = root as ImportScope;
    const dec = new G.TextDecoder();
    const MAGIC = 0x04034b50;

    interface ZipEntry { name: string; bytes: Uint8Array }
    // ZIP 由 world-export 的 zipStore 写出：store 方式、无数据描述符、local header 定长 30 字节。
    // 从 central directory 反查更稳，但 local header 顺序遍历已足够（文件名 UTF-8 标志 0x0800）。
    function unzip(buffer: ArrayBuffer): Map<string, Uint8Array> {
        const view = new G.DataView(buffer);
        const bytes = new G.Uint8Array(buffer);
        const out = new Map<string, Uint8Array>();
        let off = 0;
        while (off + 30 <= bytes.length && view.getUint32(off, true) === MAGIC) {
            const method = view.getUint16(off + 8, true);
            const compSize = view.getUint32(off + 18, true);
            const nameLen = view.getUint16(off + 26, true);
            const extraLen = view.getUint16(off + 28, true);
            const nameStart = off + 30;
            const dataStart = nameStart + nameLen + extraLen;
            const name = dec.decode(bytes.subarray(nameStart, nameStart + nameLen));
            if (method !== 0) throw Error('不支持的数据包压缩方式：' + method);
            out.set(name, bytes.subarray(dataStart, dataStart + compSize).slice());
            off = dataStart + compSize;
        }
        if (out.size === 0) throw Error('数据包不是有效的 ZIP');
        return out;
    }

    async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
        const Ctor = G.DecompressionStream;
        if (!Ctor) throw Error('当前环境不支持解压缩');
        const stream = new (Ctor as new (format: string) => { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> })('gzip');
        const done = new G.Response(stream.readable).arrayBuffer();
        const writer = stream.writable.getWriter();
        await writer.write(bytes);
        await writer.close();
        return new G.Uint8Array(await done);
    }

    interface RefObj { __part?: string; __chunkObj?: Record<string, unknown>; __chunkArr?: unknown[] }
    function isObj(v: unknown): v is Record<string, unknown> {
        return !!v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array);
    }
    function isRef(v: unknown): v is RefObj {
        return isObj(v) && (typeof v.__part === 'string' || isObj(v.__chunkObj) || Array.isArray(v.__chunkArr));
    }

    function assemble(tree: unknown, parts: Map<string, unknown>): unknown {
        function resolve(v: unknown): unknown {
            if (!isRef(v)) return v;
            if (typeof v.__part === 'string') {
                const part = parts.get(v.__part);
                if (part === undefined) throw Error('数据包缺少分块 ' + v.__part);
                return part;
            }
            if (isObj(v.__chunkObj)) {
                const out: Record<string, unknown> = {};
                for (const key of Object.keys(v.__chunkObj)) out[key] = resolve(v.__chunkObj[key]);
                return out;
            }
            if (Array.isArray(v.__chunkArr)) {
                const out: unknown[] = [];
                for (const ref of v.__chunkArr) {
                    const part = resolve(ref);
                    if (Array.isArray(part)) out.push(...part);
                    else out.push(part);
                }
                return out;
            }
            throw Error('数据包分块引用无效');
        }
        return resolve(tree);
    }

    // 重组完成后统一把 {"__binary": n} 节点还原为原始 TypedArray。
    // 与分块结构解耦，无论 __binary 落在哪一层都能还原；WeakSet 防重复访问。
    function restoreBinaries(value: unknown, binaries: Uint8Array[], types: string[], seen: WeakSet<object>): unknown {
        if (!value || typeof value !== 'object') return value;
        const obj = value as Record<string, unknown>;
        if (typeof obj.__binary === 'number' && Object.keys(obj).length === 1) {
            const idx = obj.__binary;
            const Ctor = (G as Record<string, unknown>)[types[idx]] as new (buf: ArrayBuffer) => unknown;
            if (!Ctor) throw Error('未知的二进制类型：' + types[idx]);
            const b = binaries[idx];
            const copy = new Uint8Array(b.byteLength);
            copy.set(b);
            return new Ctor(copy.buffer);
        }
        if (seen.has(obj)) return obj;
        seen.add(obj);
        if (Array.isArray(value)) {
            for (let i = 0; i < value.length; i++) value[i] = restoreBinaries(value[i], binaries, types, seen);
        } else {
            for (const key of Object.keys(obj)) obj[key] = restoreBinaries(obj[key], binaries, types, seen);
        }
        return value;
    }

    interface Manifest {
        format?: number;
        chunked?: boolean;
        tree?: unknown;
        schema?: string;
        sourceState?: unknown;
        name?: string;
        engineVersion?: string;
        rulesVersion?: string;
        people?: unknown[];
        names?: Record<string, unknown>;
        markers?: unknown[];
        customLabels?: unknown[];
        evidence?: unknown;
        evidencePhotos?: Record<string, string>;
        binaries?: { type: string; length: number; bytes: number }[];
    }

    // 解出一个完整 world 对象（含所有 TypedArray），不触碰推演。
    async function decode(buffer: ArrayBuffer): Promise<{ world: Record<string, unknown>; manifest: Manifest }> {
        const entries = unzip(buffer);
        const manifestEntry = entries.get('manifest.json');
        if (!manifestEntry) throw Error('数据包缺少 manifest.json');
        const manifest = JSON.parse(dec.decode(manifestEntry)) as Manifest;
        if (manifest.schema !== 'planet-world-full') throw Error('不是星球推演世界数据包');
        if (!manifest.chunked || !manifest.tree) throw Error('数据包为旧格式，请用新版本重新导出');
        // 大 TypedArray
        const binaries: Uint8Array[] = [], types: string[] = [];
        const binDefs = manifest.binaries || [];
        for (let i = 0; i < binDefs.length; i++) {
            const name = 'arrays/' + String(i).padStart(4, '0') + '-' + binDefs[i].type + '.bin.gz';
            const packed = entries.get(name);
            if (!packed) throw Error('数据包缺少 ' + name);
            binaries.push(await gunzip(packed));
            types.push(binDefs[i].type);
        }
        // 结构化分块
        const parts = new Map<string, unknown>();
        for (const [name, packed] of entries) {
            if (!name.startsWith('parts/') || !name.endsWith('.json.gz')) continue;
            const raw = await gunzip(packed);
            const key = name.slice('parts/'.length, -'.json.gz'.length);
            parts.set(key, JSON.parse(dec.decode(raw)));
        }
        const assembled = assemble(manifest.tree, parts);
        restoreBinaries(assembled, binaries, types, new WeakSet<object>());
        if (!isObj(assembled)) throw Error('数据包主体无效');
        return { world: assembled, manifest };
    }

    (G as { WorldImport?: unknown }).WorldImport = { unzip, decode, assemble };
})(typeof self !== 'undefined' ? self : globalThis);
