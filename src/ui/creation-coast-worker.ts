'use strict';
declare function importScripts(...urls: string[]): void;
importScripts('../core/coast-field.js?build=1705-fix10', '../core/creation.js?build=1705-fix10');
const wasmUrl = new URL('terrain-analysis.wasm?build=1705-fix10', self.location.href);
let nativeReady: Promise<void> | undefined;
const postToMain = (message: unknown, transfer?: Transferable[]): void => {
    Reflect.apply(postMessage, self, transfer ? [message, transfer] : [message]);
};
self.onmessage = async (event: MessageEvent) => {
    const { data } = event;
    try {
        // importScripts 把 G.Creation / G.AtlasCoastField 注册为 Worker 全局；此处按具体契约读取。
        const creation = Reflect.get(self, 'Creation') as CreationWorkerApi | undefined;
        const coast = Reflect.get(self, 'AtlasCoastField') as AtlasCoastFieldApi | undefined;
        if (!creation || !coast) throw new Error('Creation 或 AtlasCoastField 脚本未加载');
        const mask = creation.flipMask(data.doc, data.base);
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
                .then(({ instance }: WebAssembly.WebAssemblyInstantiatedSource) => coast.bind(instance))
                .catch(() => coast.bindFallback());
            await nativeReady;
        }
        const field = mask ? creation.coastField(creation.coastSource(data.doc, data.base)) : null;
        const transfer = mask && field ? [mask.buffer, field.sdf.buffer, field.hard.buffer] : [];
        postToMain({ mask, field }, transfer);
    }
    catch (e: unknown) {
        const msg = e instanceof Error && e.message
            ? e.message
            : String(e);
        postToMain({ error: msg });
    }
};
