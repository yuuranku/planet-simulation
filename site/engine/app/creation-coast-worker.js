'use strict';
importScripts('../core/coast-field.js?build=160', '../core/creation.js?build=160');
const wasmUrl = new URL('terrain-analysis.wasm?build=160-coast', self.location.href);
self.onmessage = async ({ data }) => {
    try {
        const mask = self.Creation.flipMask(data.doc, data.base);
        if (mask) {
            const { instance } = await WebAssembly.instantiateStreaming(fetch(wasmUrl));
            self.AtlasCoastField.bind(instance);
        }
        const field = mask ? self.Creation.coastField(self.Creation.coastSource(data.doc, data.base)) : null;
        const transfer = mask ? [mask.buffer, field.sdf.buffer, field.hard.buffer] : [];
        self.postMessage({ mask, field }, transfer);
    }
    catch (e) {
        self.postMessage({ error: e.message || String(e) });
    }
};
