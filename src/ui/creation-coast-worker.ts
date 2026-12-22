'use strict';
declare function importScripts(...urls: string[]): void;
importScripts('../core/coast-field.js?build=1711overlay11', '../core/creation.js?build=1711overlay11');
const wasmUrl = new URL('terrain-analysis.wasm?build=1711overlay11', self.location.href);
let nativeReady: Promise<void> | undefined;
interface CoastWorkerGlobals {
    Creation: {
        flipMask(doc: unknown, base: unknown): Uint8Array | null;
        coastSource(doc: unknown, base: unknown): unknown;
        coastField(src: unknown): { sdf: Float32Array; hard: Uint8Array };
    };
    AtlasCoastField: {
        bind(instance: WebAssembly.Instance): void;
        bindFallback(): void;
    };
    postMessage(msg: unknown, transfer?: Transferable[]): void;
}
function isCoastWorkerGlobals(s: unknown): s is CoastWorkerGlobals {
    return typeof s === 'object' && s !== null && 'Creation' in s && 'AtlasCoastField' in s;
}
self.onmessage = async (event: MessageEvent) => {
    const { data } = event;
    if (!isCoastWorkerGlobals(self))
        return;
    const g: CoastWorkerGlobals = self;
    try {
        const mask = g.Creation.flipMask(data.doc, data.base);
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
                .then(({ instance }: WebAssembly.WebAssemblyInstantiatedSource) => g.AtlasCoastField.bind(instance))
                .catch(() => g.AtlasCoastField.bindFallback());
            await nativeReady;
        }
        const field = mask ? g.Creation.coastField(g.Creation.coastSource(data.doc, data.base)) : null;
        const transfer: Transferable[] = mask && field ? [mask.buffer, field.sdf.buffer, field.hard.buffer] : [];
        g.postMessage({ mask, field }, transfer);
    }
    catch (e: unknown) {
        const msg = e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message
            ? (e as { message?: unknown }).message
            : String(e);
        g.postMessage({ error: msg });
    }
};
