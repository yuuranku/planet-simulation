'use strict';
declare function importScripts(...urls: string[]): void;
importScripts('../core/coast-field.js?build=1705-fix6', '../core/creation.js?build=1705-fix6');
const wasmUrl = new URL('terrain-analysis.wasm?build=1705-fix6', self.location.href);
let nativeReady: any;
self.onmessage = async ({ data }: any) => {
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
                .then(({ instance }: any) => (self as any).AtlasCoastField.bind(instance))
                .catch(() => (self as any).AtlasCoastField.bindFallback());
            await nativeReady;
        }
        const field = mask ? (self as any).Creation.coastField((self as any).Creation.coastSource(data.doc, data.base)) : null;
        const transfer = mask ? [mask.buffer, field.sdf.buffer, field.hard.buffer] : [];
        (self as any).postMessage({ mask, field }, transfer);
    }
    catch (e: any) {
        (self as any).postMessage({ error: e.message || String(e) });
    }
};
