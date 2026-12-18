// Dedicated classic Worker: loads one restricted WebAssembly module, executes one job, exits.
// It never imports scripts, touches the DOM, keeps no world reference and has no host imports.
(function (G: typeof globalThis) {
    'use strict';
    const MAX_MODULE_BYTES = 262144;
    const MAX_MEMORY_PAGES = 64;
    const MAX_INPUT_BYTES = 1048576;
    const MAX_OUTPUT_BYTES = 65536;
    class ModError extends Error {
        code: string;
        constructor(code: string, message: string) { super(message); this.code = code; }
    }
    const fail = (code: string, message: string): never => { throw new ModError(code, message); };
    const u = (bytes: Uint8Array, pos: number): number => {
        let value = 0, shift = 0;
        for (let i = 0; i < 5; i++) {
            if (pos >= bytes.length) fail('WASM_FORMAT', '模块截断');
            const byte = bytes[pos++];
            value |= (byte & 0x7f) << shift;
            if (!(byte & 0x80)) return value >>> 0;
            shift += 7;
        }
        return fail('WASM_FORMAT', '模块 LEB128 超长');
    };
    type Scan = { next: number; value: number };
    const readU = (bytes: Uint8Array, pos: number): Scan => {
        let value = 0, big = 0, shift = 0, p = pos;
        for (let i = 0; i < 5; i++) {
            if (p >= bytes.length) fail('WASM_FORMAT', '模块截断');
            const byte = bytes[p++];
            if (i === 4 && byte > 0x0f) fail('WASM_FORMAT', '模块整数溢出');
            big |= (byte & 0x7f) * Math.pow(2, shift);
            value |= (byte & 0x7f) << shift;
            if (!(byte & 0x80)) return { next: p, value: big };
            shift += 7;
        }
        return fail('WASM_FORMAT', '模块 LEB128 超长');
    };
    const name = (bytes: Uint8Array, pos: number): Scan & { text: string } => {
        const len = readU(bytes, pos);
        if (len.next + len.value > bytes.length) fail('WASM_FORMAT', '模块名称截断');
        return { next: len.next + len.value, value: len.value, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(len.next, len.next + len.value)) };
    };
    // Static policy scan. WebAssembly.validate alone accepts unbounded memory and host imports.
    function scan(bytes: Uint8Array): { imports: string[]; exports: Record<string, number>; memory: boolean } {
        if (!(bytes instanceof Uint8Array)) fail('WASM_FORMAT', '模块必须为 Uint8Array');
        if (bytes.length < 8 || bytes[0] !== 0 || bytes[1] !== 0x61 || bytes[2] !== 0x73 || bytes[3] !== 0x6d) fail('WASM_FORMAT', '不是 WebAssembly 模块');
        if (bytes[4] !== 1 || bytes[5] !== 0 || bytes[6] !== 0 || bytes[7] !== 0) fail('WASM_FORMAT', '不支持的 WebAssembly 版本');
        const imports: string[] = [], exports: Record<string, number> = {};
        let memory = false, memoryCount = 0, tableCount = 0, pos = 8;
        while (pos < bytes.length) {
            const id = bytes[pos++];
            const size = readU(bytes, pos);
            const start = size.next, end = start + size.value;
            if (end > bytes.length) fail('WASM_FORMAT', '模块段越界');
            let p = start;
            if (id === 2) {
                const count = readU(bytes, p); p = count.next;
                if (count.value > 0) fail('WASM_IMPORT', '逻辑模块禁止导入宿主函数、内存或全局量');
            } else if (id === 4) {
                const count = readU(bytes, p); p = count.next; tableCount = count.value;
                if (count.value > 0) fail('WASM_TABLE', '逻辑模块禁止使用表');
            } else if (id === 5) {
                const count = readU(bytes, p); p = count.next; memoryCount = count.value;
                if (count.value !== 1) fail('WASM_MEMORY', '逻辑模块必须声明唯一内存');
                const flags = bytes[p++];
                if ((flags & 0x07) !== 0x01) fail('WASM_MEMORY', '逻辑模块必须声明内存上限');
                const min = readU(bytes, p); p = min.next;
                const max = readU(bytes, p); p = max.next;
                if (max.value > MAX_MEMORY_PAGES || min.value > max.value) fail('WASM_MEMORY', '逻辑模块内存超过 ' + MAX_MEMORY_PAGES + ' 页或范围无效');
                memory = true;
            } else if (id === 8) {
                fail('WASM_START', '逻辑模块禁止 start 段');
            } else if (id === 7) {
                const count = readU(bytes, p); p = count.next;
                for (let i = 0; i < count.value; i++) {
                    const n = name(bytes, p);
                    const kind = bytes[n.next];
                    const idx = readU(bytes, n.next + 1);
                    p = idx.next;
                    if (n.text.length > 32 || Object.hasOwn(exports, n.text)) fail('WASM_EXPORT', '逻辑模块导出名无效或重复');
                    exports[n.text] = kind;
                }
            }
            pos = end;
        }
        if (!memory || tableCount) fail('WASM_MEMORY', '逻辑模块缺少有界内存或使用了表');
        const names = Object.keys(exports).sort();
        if (names.length !== 3 || names[0] !== 'alloc' || names[1] !== 'memory' || names[2] !== 'run') {
            fail('WASM_EXPORT', '逻辑模块必须且只能导出 memory、alloc、run');
        }
        if (exports.alloc !== 0 || exports.run !== 0 || exports.memory !== 2) fail('WASM_EXPORT', '逻辑模块导出类型不符合 ABI');
        return { imports, exports, memory };
    }
    function validateModule(bytes: Uint8Array): { imports: string[]; exports: Record<string, number>; memory: boolean } {
        if (bytes.length > MAX_MODULE_BYTES) fail('WASM_SIZE', '逻辑模块超过 256 KiB');
        const info = scan(bytes);
        const copy = new Uint8Array(bytes);
        if (!WebAssembly.validate(copy)) fail('WASM_INVALID', 'WebAssembly 校验失败');
        const mod = new WebAssembly.Module(copy);
        const imports = WebAssembly.Module.imports(mod).map((i) => i.module + '.' + i.name);
        if (imports.length) fail('WASM_IMPORT', '逻辑模块禁止任何导入: ' + imports[0]);
        return info;
    }
    const plain = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
    function safeJson(text: string, label: string): unknown {
        let value: unknown;
        try { value = JSON.parse(text); } catch { return fail('BAD_JSON', label + ' 不是有效 JSON'); }
        const visit = (v: unknown, depth: number): void => {
            if (depth > 12) fail('BAD_JSON', label + ' 嵌套过深');
            if (Array.isArray(v)) { if (v.length > 4096) fail('BAD_JSON', label + ' 数组过长'); for (const x of v) visit(x, depth + 1); return; }
            if (plain(v)) {
                const keys = Object.keys(v);
                if (keys.length > 512) fail('BAD_JSON', label + ' 对象字段过多');
                for (const k of keys) {
                    if (k === '__proto__' || k === 'constructor' || k === 'prototype') fail('BAD_JSON', label + ' 含保留字段');
                    visit(v[k], depth + 1);
                }
            }
        };
        visit(value, 0);
        return value;
    }
    function execute(moduleBytes: Uint8Array, input: unknown, limits?: { maxInputBytes?: number; maxOutputBytes?: number }): unknown {
        const maxIn = Math.min(MAX_INPUT_BYTES, typeof limits?.maxInputBytes === 'number' ? limits.maxInputBytes : MAX_INPUT_BYTES);
        const maxOut = Math.min(MAX_OUTPUT_BYTES, typeof limits?.maxOutputBytes === 'number' ? limits.maxOutputBytes : MAX_OUTPUT_BYTES);
        const inputBytes = new TextEncoder().encode(JSON.stringify(input));
        if (inputBytes.length > maxIn) fail('INPUT_TOO_LARGE', '输入超过 ' + maxIn + ' 字节');
        validateModule(moduleBytes);
        let instance: WebAssembly.Instance;
        try {
            const mod = new WebAssembly.Module(new Uint8Array(moduleBytes));
            instance = new WebAssembly.Instance(mod, {});
        } catch (e) { return fail('INSTANTIATE', '模块实例化失败: ' + (e instanceof Error ? e.message : String(e))); }
        const exp = instance.exports as { memory?: unknown; alloc?: unknown; run?: unknown };
        if (!(exp.memory instanceof WebAssembly.Memory) || typeof exp.alloc !== 'function' || typeof exp.run !== 'function') {
            fail('WASM_EXPORT', '逻辑模块导出不符合 ABI');
        }
        const memory = exp.memory as WebAssembly.Memory;
        const alloc = exp.alloc as (len: number) => number;
        const run = exp.run as (len: number) => bigint;
        try {
            const limit = MAX_MEMORY_PAGES * 65536;
            if (memory.buffer.byteLength > limit) fail('WASM_MEMORY', '逻辑模块内存超过上限');
            const raw = alloc(inputBytes.length);
            if (typeof raw !== 'number') fail('ABI_CALL', 'alloc 必须返回 i32');
            const ptr = raw >>> 0;
            if (ptr + inputBytes.length > memory.buffer.byteLength) fail('OUT_OF_BOUNDS', 'alloc 返回越界指针');
            new Uint8Array(memory.buffer, ptr, inputBytes.length).set(inputBytes);
            const packed = run(inputBytes.length);
            if (typeof packed !== 'bigint') fail('ABI_CALL', 'run 必须返回 i64（高位指针、低位长度）');
            const outPtr = Number(packed >> 32n), outLen = Number(packed & 0xffffffffn);
            if (outPtr < 0 || outLen < 0 || outLen > maxOut) fail('OUTPUT_TOO_LARGE', '输出超过 ' + maxOut + ' 字节');
            if (outPtr + outLen > memory.buffer.byteLength) fail('OUT_OF_BOUNDS', '输出指针越界');
            const bytes = new Uint8Array(memory.buffer, outPtr, outLen);
            let text = '';
            try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { fail('BAD_UTF8', '输出不是有效 UTF-8'); }
            const value = safeJson(text, '输出');
            if (!plain(value)) fail('BAD_OUTPUT', '输出必须为 JSON 对象');
            return value;
        } catch (e) {
            if (e instanceof ModError) throw e;
            return fail('TRAP', '逻辑模块执行异常: ' + (e instanceof Error ? e.message : String(e)));
        }
    }
    const api = Object.freeze({ validateModule, execute, scan, LIMITS: Object.freeze({ MAX_MODULE_BYTES, MAX_MEMORY_PAGES, MAX_INPUT_BYTES, MAX_OUTPUT_BYTES }) });
    Object.assign(G, { ModWorker: api });
    const scope = G as typeof globalThis & {
        addEventListener?: (type: 'message', listener: (event: MessageEvent<unknown>) => void) => void;
        postMessage?: (message: unknown) => void;
    };
    if (typeof scope.addEventListener === 'function' && typeof scope.postMessage === 'function') {
        scope.addEventListener('message', (event: MessageEvent<unknown>) => {
            const data = event.data;
            if (!plain(data) || data.type !== 'run') return;
            const jobId = typeof data.jobId === 'number' ? data.jobId : -1;
            try {
                const moduleBytes = data.moduleBytes instanceof Uint8Array ? data.moduleBytes : fail('WASM_FORMAT', '缺少模块字节');
                const output = execute(moduleBytes, data.input, plain(data.limits) ? data.limits as { maxInputBytes?: number; maxOutputBytes?: number } : undefined);
                scope.postMessage?.({ type: 'result', jobId, ok: true, output });
            } catch (e) {
                const err = e as { code?: unknown; message?: unknown };
                scope.postMessage?.({ type: 'result', jobId, ok: false, error: { code: typeof err.code === 'string' ? err.code : 'EXEC_ERROR', message: typeof err.message === 'string' ? err.message : String(e) } });
            }
        });
    }
})(globalThis);
