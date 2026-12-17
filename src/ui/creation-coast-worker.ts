'use strict';
declare function importScripts(...urls: string[]): void;
importScripts('../core/coast-field.js?build=1705-fix30', '../core/creation.js?build=1705-fix30');
const wasmUrl = new URL('terrain-analysis.wasm?build=1705-fix30', self.location.href);
let nativeReady: Promise<void> | undefined;
self.onmessage = async (event: MessageEvent) => {
    const { data } = event;
    try {
        const mask = (self as any).Creation.flipMask(data.doc, data.base);
        if (mask) {
            // 只加载一次 WASM（与主 Worker 的 nativeReady ??= 同模式）；非 application/wasm MIME 时回退 arrayBuffer，失败降级 JS 兜底。
            nativeReady ??= (async () => {
                const res = await fetch(wasmUrl);
                if (!res.ok) throw new Error('WASM HTTP ' + res.status);
                if (typeof WebAssembly.instantiateStreaming === 'function') {
                    try { return await WebAssembly.instantiateStreaming(res.clone()); } catch (_) { }
                }
                return await WebAssembly.instantiate(await res.arrayBuffer());
            })()
                .then(({ instance }: WebAssembly.WebAssemblyInstantiatedSource) => (self as any).AtlasCoastField.bind(instance))
                .catch(() => (self as any).AtlasCoastField.bindFallback());
            await nativeReady;
        }
        const field = mask ? (self as any).Creation.coastField((self as any).Creation.coastSource(data.doc, data.base)) : null;
        const transfer = mask ? [mask.buffer, field.sdf.buffer, field.hard.buffer] : [];
        (self as typeof self & {postMessage(data:unknown, transfer:Transferable[]):void}).postMessage({ mask, field }, transfer);
    }
    catch (e: unknown) {
        const msg = e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message
            ? (e as { message?: unknown }).message
            : String(e);
        self.postMessage({ error: msg });
    }
};
