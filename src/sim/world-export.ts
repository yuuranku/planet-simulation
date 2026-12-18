/* 世界全量导出：把 worker 内存里的完整推演世界序列化成可供二次开发的 JSON 数据包。
   输出 ZIP：manifest.json（清单与字段说明）+ world.json（结构化主体）+ arrays/*.bin.gz（保留类型与精度的大TypedArray）。
   这是纯派生导出：不改动 world、不写回存档、不参与推演，只读取。 */
(function (root: unknown): void {
    'use strict';
    interface ExportScope {
        CompressionStream?: unknown;
        TextEncoder: new () => { encode(input: string): Uint8Array };
        Blob: new (parts: BlobPart[], options?: { type?: string }) => Blob;
        Response: new (body?: unknown) => { arrayBuffer(): Promise<ArrayBuffer>; json(): Promise<unknown> };
        Date: DateConstructor;
        [key: string]: unknown;
    }
    const G = root as ExportScope;
    const VERSION = 2;
    const SCHEMA = 'planet-world-full';
    const enc = new G.TextEncoder();

    interface PackedBinary {
        type: string;
        length: number;
        bytes: Uint8Array;
    }
    interface Serialized {
        body: unknown;
        binaries: PackedBinary[];
    }
    interface ZipPart {
        name: string;
        bytes: Uint8Array;
        crc: number;
    }

    const CRC_T = (() => {
        const table = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++)
                c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            table[n] = c >>> 0;
        }
        return table;
    })();
    function crc32(buf: Uint8Array): number {
        let c = 0xffffffff;
        for (let i = 0; i < buf.length; i++)
            c = CRC_T[(c ^ buf[i]) & 255] ^ (c >>> 8);
        return (c ^ 0xffffffff) >>> 0;
    }
    async function gzip(bytes: Uint8Array): Promise<Uint8Array> {
        const Ctor = G.CompressionStream;
        if (!Ctor) return bytes;
        const stream = new (Ctor as new (format: string) => { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> })('gzip');
        const writer = stream.writable.getWriter();
        const done = new G.Response(stream.readable).arrayBuffer();
        await writer.write(bytes);
        await writer.close();
        return new Uint8Array(await done);
    }
    const u16 = (view: DataView, off: number, value: number): void => view.setUint16(off, value, true);
    const u32 = (view: DataView, off: number, value: number): void => view.setUint32(off, value, true);

    function zipStore(files: ZipPart[]): Blob {
        const parts: Uint8Array[] = [], central: Uint8Array[] = [];
        const now = new G.Date();
        const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
        const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
        let offset = 0;
        for (const file of files) {
            const name = enc.encode(file.name);
            const local = new DataView(new ArrayBuffer(30));
            u32(local, 0, 0x04034b50);
            u16(local, 4, 20);
            u16(local, 6, 0x0800);
            u16(local, 10, time);
            u16(local, 12, date);
            u32(local, 14, file.crc);
            u32(local, 18, file.bytes.length);
            u32(local, 22, file.bytes.length);
            u16(local, 26, name.length);
            parts.push(new Uint8Array(local.buffer), name, file.bytes);
            const head = new DataView(new ArrayBuffer(46));
            u32(head, 0, 0x02014b50);
            u16(head, 4, 20);
            u16(head, 6, 20);
            u16(head, 8, 0x0800);
            u16(head, 12, time);
            u16(head, 14, date);
            u32(head, 16, file.crc);
            u32(head, 20, file.bytes.length);
            u32(head, 24, file.bytes.length);
            u16(head, 28, name.length);
            u32(head, 42, offset);
            central.push(new Uint8Array(head.buffer), name);
            offset += 30 + name.length + file.bytes.length;
        }
        const cdSize = central.reduce((sum: number, part: Uint8Array) => sum + part.length, 0);
        const end = new DataView(new ArrayBuffer(22));
        u32(end, 0, 0x06054b50);
        u16(end, 8, files.length);
        u16(end, 10, files.length);
        u32(end, 12, cdSize);
        u32(end, 16, offset);
        return new G.Blob([...parts, ...central, new Uint8Array(end.buffer)] as BlobPart[], { type: 'application/zip' });
    }

    /* 保留循环引用同一性；大 TypedArray 抽成二进制块，小数组留内联。函数一律跳过。 */
    function serialize(world: object): Serialized {
        const binaries: PackedBinary[] = [];
        const seen = new WeakMap<object, unknown>();
        const threshold = 32768;
        function replace(value: object): unknown {
            if (ArrayBuffer.isView(value) && value.buffer.byteLength >= threshold) {
                const index = binaries.length;
                const bytes = new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice();
                const viewed = value as ArrayBufferView & { length?: number };
                binaries.push({ type: value.constructor.name, length: viewed.length || 0, bytes });
                return { __binary: index };
            }
            return undefined;
        }
        function visit(value: unknown): unknown {
            if (typeof value === 'function') return undefined;
            if (!value || typeof value !== 'object') return value;
            if (seen.has(value)) return seen.get(value);
            const leaf = replace(value);
            if (leaf !== undefined) { seen.set(value, leaf); return leaf; }
            if (value instanceof Blob || value instanceof ArrayBuffer) return undefined;
            const out: unknown = Array.isArray(value) ? [] : value instanceof Set ? new Set<unknown>() : value instanceof Map ? new Map<unknown, unknown>() : {};
            seen.set(value, out);
            if (out instanceof Set && value instanceof Set) {
                for (const item of value) out.add(visit(item));
            } else if (out instanceof Map && value instanceof Map) {
                for (const [key, item] of value) out.set(visit(key), visit(item));
            } else {
                const source = value as Record<string, unknown>, target = out as Record<string, unknown>;
                for (const key of Object.keys(source)) {
                    const child = visit(source[key]);
                    if (child !== undefined) target[key] = child;
                }
            }
            return out;
        }
        return { body: visit(world), binaries };
    }

    /* 流式 JSON 编码：完整世界的 JSON 文本可达数百 MB，一次性 JSON.stringify 会触发
       V8 的 "Invalid string length"。这里边遍历边把小片段编码成 Uint8Array，
       任何单个字符串都不超过缓冲区上限，从而绕开字符串长度天花板。 */
    function jsonParts(value: unknown): Uint8Array[] {
        const out: Uint8Array[] = [];
        let buf = '';
        const flush = (): void => {
            if (buf) {
                out.push(enc.encode(buf));
                buf = '';
            }
        };
        const emit = (text: string): void => {
            buf += text;
            if (buf.length >= 16384) flush();
        };
        const write = (v: unknown): void => {
            if (v === null) { emit('null'); return; }
            const kind = typeof v;
            if (kind === 'number') { emit(Number.isFinite(v as number) ? String(v) : 'null'); return; }
            if (kind === 'boolean') { emit(v ? 'true' : 'false'); return; }
            if (kind === 'string') { emit(JSON.stringify(v)); return; }
            if (kind !== 'object') { emit('null'); return; }
            if (Array.isArray(v)) {
                emit('[');
                for (let i = 0; i < v.length; i++) {
                    if (i) emit(',');
                    const item: unknown = v[i];
                    write(item === undefined || typeof item === 'function' || typeof item === 'symbol' ? null : item);
                }
                emit(']');
                return;
            }
            // JSON.stringify 默认把 Set / Map 编成 {}，保持一致。
            if (v instanceof Set || v instanceof Map) { emit('{}'); return; }
            emit('{');
            let first = true;
            const src = v as Record<string, unknown>;
            for (const key of Object.keys(src)) {
                const child = src[key];
                if (child === undefined || typeof child === 'function' || typeof child === 'symbol') continue;
                if (!first) emit(',');
                first = false;
                emit(JSON.stringify(key));
                emit(':');
                write(child);
            }
            emit('}');
        };
        write(value);
        flush();
        return out;
    }

    function readme(meta: Record<string, unknown>, binaries: PackedBinary[]): string {
        const lines = [
            '# 星球推演 · 世界数据包',
            '',
            `本包由星球推演 ${String(meta.engineVersion || '')} 完整导出，包含一次推演世界的全部内存数据，供二次开发使用。`,
            '导出是纯读取的派生操作：不改动原世界、不影响存档。',
            '',
            '## 文件结构',
            '',
            '- `manifest.json`：清单——版本、字段说明、分块引用树、二进制块索引，以及人物/标记/改名/嵌字证据与照片。',
            '- `parts/*.json.gz`：世界主体，按大小切成小块分别 gzip，导入时按 manifest 的 tree 重组。',
            '- `arrays/*.bin.gz`：大体积 TypedArray，gzip 压缩，保留原始类型与精度。',
            '',
            '## 字段说明',
            '',
            '- `state`：世界设置与原始输入（种子、地形/土壤/气候/历史规则版本、创作底稿、手绘编辑、 rivers）。',
            '- `P`：行星基础层——高程 elev、水体 water、温度、板块与各栅格（TypedArray）。',
            '- `Cl`：气候层——降水、季节场、柯本分类、生物群系、土壤等。',
            '- `Hy`：水文层——河流、流域、汇水、湖泊。',
            '- `Cv`：现世人文层——国家、省份、文化、语言、宗教、城市、人口、道路与工程。',
            '- `Hc`：历史推演缓存——区块 R、年代 D、城市 C、政权 Pol（含编年史事件）、法理 dejure 等。',
            '- `history`：时间线展示数据——编年史、人口曲线、国界描线，以及神话/气候/经贸/外交/派系扩展字段。',
            '- `people` / `markers` / `names` / `customLabels` / `evidence`：人物、标记、改名、嵌字与资料库证据。',
            '',
            '## 还原二进制数组',
            '',
            '`parts/*.json.gz` 解压并 JSON.parse 后，按 manifest 的 `tree` 重组：',
            '`{"__part": name}` 取对应块，`{"__chunkObj": {...}}` / `{"__chunkArr": [...]}` 递归展开。',
            '其中形如 `{"__binary": n}` 的节点对应 `arrays/` 下第 n 块。',
            '每块的原始类型与长度记录在 `manifest.json` 的 `binaries` 数组（type / length）。',
            '解 gzip 后按 type 用对应 TypedArray 构造即可还原精度，例如 `new Float32Array(buffer)`。',
            '小数组直接内联在分块里，无需还原。',
            '',
            `共 ${binaries.length} 个二进制块。`,
            ''
        ];
        return lines.join('\n');
    }

    async function build(world: object, meta: Record<string, unknown>): Promise<Blob> {
        const serialized = serialize(world);
        const codec = (G as { WorldCodec?: { chunk(value: unknown): { tree: unknown; parts: Record<string, unknown> } } }).WorldCodec;
        if (!codec) throw Error('缺少 world-codec 模块');
        const chunked = codec.chunk(serialized.body);
        const manifest = {
            schema: SCHEMA,
            format: VERSION,
            chunked: true,
            engineVersion: meta.engineVersion || '',
            rulesVersion: meta.rulesVersion || '',
            exported: new G.Date().toISOString(),
            name: meta.name || '',
            sourceState: meta.sourceState || null,
            // 附件与存档 worldFile() 同口径一并写入：导入后人物/标记/改名/嵌字照片可原样还原。
            people: meta.people || [],
            names: meta.names || {},
            markers: meta.markers || [],
            customLabels: meta.customLabels || [],
            evidence: meta.evidence || null,
            evidencePhotos: meta.evidencePhotos || {},
            fields: ['state', 'P', 'Cl', 'Hy', 'Cv', 'Hc', 'history', 'people', 'markers', 'names', 'customLabels', 'evidence'],
            tree: chunked.tree,
            binaries: serialized.binaries.map((item: PackedBinary) => ({ type: item.type, length: item.length, bytes: item.bytes.length })),
            note: '生成数据包。parts/ 下为分块压缩的结构化主体；arrays/ 下为保留类型与精度的大 TypedArray（gzip）。详见 README.md。'
        };
        const files: ZipPart[] = [];
        const push = (name: string, text: string): void => {
            const bytes = enc.encode(text);
            files.push({ name, bytes, crc: crc32(bytes) });
        };
        push('manifest.json', JSON.stringify(manifest, null, 2));
        push('README.md', readme(meta, serialized.binaries));
        const partNames = Object.keys(chunked.parts);
        for (const name of partNames) {
            const text = JSON.stringify(chunked.parts[name]);
            const packed = await gzip(enc.encode(text));
            files.push({ name: `parts/${name}.json.gz`, bytes: packed, crc: crc32(packed) });
        }
        for (let i = 0; i < serialized.binaries.length; i++) {
            const item = serialized.binaries[i];
            const packed = await gzip(item.bytes);
            files.push({
                name: `arrays/${String(i).padStart(4, '0')}-${item.type}.bin.gz`,
                bytes: packed,
                crc: crc32(packed)
            });
        }
        return zipStore(files);
    }

    (G as { WorldExport?: unknown }).WorldExport = { VERSION, SCHEMA, build };
})(typeof self !== 'undefined' ? self : globalThis);
