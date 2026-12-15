'use strict';
declare function importScripts(...urls: string[]): void;
importScripts('../core/coast-field.js?build=1705-fix3', '../core/creation.js?build=1705-fix3');
const wasmUrl = new URL('terrain-analysis.wasm?build=1705-fix3', self.location.href);
let nativeReady: any;
self.onmessage = async ({ data }: any) => {
    try {
        const mask = (self as any).Creation.flipMask(data.doc, data.base);
        if (mask) {
            // 只加载一次 WASM（与主 Worker 的 nativeReady ??= 同模式）；失败降级 JS 兜底。
            nativeReady ??= WebAssembly.instantiateStreaming(fetch(wasmUrl))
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
