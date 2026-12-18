/* 世界数据包的语义分块编解码：把一个可能很大的对象树切成许多小 JSON 块，
   每块单独 JSON.stringify 都远小于引擎字符串上限；导入时逐块 parse 再按引用树重组。
   导出端与导入端共用同一套引用协议：
     { __part: 'pNNNN' }        —— 整值存于 parts 字典的某块
     { __chunkObj: { k: ref } } —— 对象过大，每个字段各是一个引用
     { __chunkArr: [ ref... ] } —— 数组过大，按段切成若干引用 */
(function (G: unknown): void {
    'use strict';
    const CHUNK_BYTES = 6 * 1024 * 1024; // 单块目标上限，远低于引擎 ~512MiB 字符串上限

    type Ref = { __part: string } | { __chunkObj: Record<string, Ref> } | { __chunkArr: Ref[] };
    interface Chunked {
        tree: Ref;
        parts: Record<string, unknown>;
    }

    // 廉价的大小估算：不生成字符串，按类型累加，用于决定是否需要再切。
    // 保守放大字符串(UTF-16 双字节)与容器开销，误差不会跨数量级。
    function sizeOf(value: unknown): number {
        if (value === null || typeof value === 'boolean' || typeof value === 'number') return 24;
        if (typeof value === 'string') return value.length * 2 + 16;
        if (typeof value !== 'object') return 24;
        if (ArrayBuffer.isView(value)) return value.byteLength + 64;
        if (Array.isArray(value)) {
            let total = 64;
            for (let i = 0; i < value.length; i++) total += sizeOf(value[i]) + 8;
            return total;
        }
        const src = value as Record<string, unknown>, keys = Object.keys(src);
        let total = 64;
        for (const key of keys) total += key.length * 2 + sizeOf(src[key]) + 16;
        return total;
    }

    function isObj(value: unknown): value is Record<string, unknown> {
        return !!value && typeof value === 'object' && !Array.isArray(value) && !ArrayBuffer.isView(value);
    }

    function isRef(value: unknown): value is Ref {
        if (!isObj(value)) return false;
        return Object.hasOwn(value, '__part') || Object.hasOwn(value, '__chunkObj') || Object.hasOwn(value, '__chunkArr');
    }

    // 在内存对象树上递归切分；parts 的键用自增序号，保证文件名安全且唯一。
    function chunk(value: unknown): Chunked {
        const parts: Record<string, unknown> = {};
        let counter = 0;
        const next = (): string => 'p' + String(counter++).padStart(5, '0');
        function put(v: unknown): Ref {
            const name = next();
            parts[name] = v;
            return { __part: name };
        }
        function walk(v: unknown): Ref {
            const size = sizeOf(v);
            if (size <= CHUNK_BYTES) return put(v);
            if (Array.isArray(v)) {
                const refs: Ref[] = [];
                let batch: unknown[] = [], batchSize = 0;
                for (const item of v) {
                    const s = sizeOf(item);
                    if (batch.length && batchSize + s > CHUNK_BYTES) {
                        refs.push(put(batch));
                        batch = [];
                        batchSize = 0;
                    }
                    batch.push(item);
                    batchSize += s;
                }
                if (batch.length || refs.length === 0) refs.push(put(batch));
                return { __chunkArr: refs };
            }
            if (isObj(v)) {
                const refs: Record<string, Ref> = {};
                for (const key of Object.keys(v)) refs[key] = walk(v[key]);
                return { __chunkObj: refs };
            }
            // 单个标量/字符串超大（极少）：单独成块，导入端仍需能 parse 该块。
            return put(v);
        }
        return { tree: walk(value), parts };
    }

    // 按引用树重组；binary 还原由调用方在拿到组装结果后统一处理。
    function assemble(tree: Ref, parts: Record<string, unknown>): unknown {
        if ('__part' in tree) {
            const key = tree.__part;
            if (!Object.hasOwn(parts, key)) throw Error('数据包缺少分块 ' + key);
            return parts[key];
        }
        if ('__chunkObj' in tree) {
            const out: Record<string, unknown> = {};
            const ref = tree.__chunkObj;
            for (const key of Object.keys(ref)) out[key] = assemble(ref[key], parts);
            return out;
        }
        if ('__chunkArr' in tree) {
            const out: unknown[] = [];
            for (const ref of tree.__chunkArr) {
                const part = assemble(ref, parts);
                if (Array.isArray(part)) for (const item of part) out.push(item);
                else out.push(part);
            }
            return out;
        }
        throw Error('数据包分块引用无效');
    }

    (G as { WorldCodec?: unknown }).WorldCodec = { CHUNK_BYTES, sizeOf, chunk, assemble, isRef };
})(typeof self !== 'undefined' ? self : globalThis);
