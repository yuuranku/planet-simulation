'use strict';
importScripts('../core/coast-field.js?build=170-2', '../core/creation.js?build=170-2');
const wasmUrl = new URL('terrain-analysis.wasm?build=170-2', self.location.href);
let nativeReady;
self.onmessage = async ({ data }) => {
    try {
        const mask = self.Creation.flipMask(data.doc, data.base);
        if (mask) {
            // 只加载一次 WASM（与主 Worker 的 nativeReady ??= 同模式）；失败降级 JS 兜底。
            nativeReady ??= WebAssembly.instantiateStreaming(fetch(wasmUrl))
                .then(({ instance }) => self.AtlasCoastField.bind(instance))
                .catch(() => self.AtlasCoastField.bindFallback());
            await nativeReady;
        }
        const field = mask ? self.Creation.coastField(self.Creation.coastSource(data.doc, data.base)) : null;
        const transfer = mask ? [mask.buffer, field.sdf.buffer, field.hard.buffer] : [];
        self.postMessage({ mask, field }, transfer);
    }
    catch (e) {
        self.postMessage({ error: e.message || String(e) });
    }
};
