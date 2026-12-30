'use strict';
declare function importScripts(...urls: string[]): void;
importScripts('../core/coast-field.js?build=180010', '../core/creation.js?build=180010');
const wasmUrl = new URL('terrain-analysis.wasm?build=180010', self.location.href);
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
    const job = data && typeof data === 'object' ? (data as { job?: number }).job : undefined;
    if (!isCoastWorkerGlobals(self)) {
        const poster = Reflect.get(self, 'postMessage');
        if (typeof poster === 'function') poster.call(self, { job, error: '海岸计算环境未初始化' });
        return;
    }
    const g: CoastWorkerGlobals = self;
    try {
        const mask = g.Creation.flipMask(data.doc, data.base);
        if (mask) {
            // 只加载一次 WASM（与主 Worker 的 nativeReady ??= 同模式）；带超时保护，失败降级 JS 兜底。
            nativeReady ??= (async () => {
                const ctl = typeof AbortController === 'function' ? new AbortController() : null;
                const timer = ctl ? setTimeout(() => ctl.abort(), 15000) : null;
                try {
                    const res = await fetch(wasmUrl, ctl ? { signal: ctl.signal } : undefined);
                    if (!res.ok) throw new Error('WASM HTTP ' + res.status);
                    if (typeof WebAssembly.instantiateStreaming === 'function') {
                        try { return await WebAssembly.instantiateStreaming(res.clone()); } catch (_) { }
                    }
                    return await WebAssembly.instantiate(await res.arrayBuffer());
                } finally {
                    if (timer !== null) clearTimeout(timer);
                }
            })()
                .then(({ instance }: WebAssembly.WebAssemblyInstantiatedSource) => g.AtlasCoastField.bind(instance))
                .catch(() => g.AtlasCoastField.bindFallback());
            await nativeReady;
        }
        const field = mask ? g.Creation.coastField(g.Creation.coastSource(data.doc, data.base)) : null;
        const transfer: Transferable[] = mask && field ? [mask.buffer, field.sdf.buffer, field.hard.buffer] : [];
        g.postMessage({ job, mask, field }, transfer);
    }
    catch (e: unknown) {
        const msg = e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message
            ? (e as { message?: unknown }).message
            : String(e);
        g.postMessage({ job, error: msg });
    }
};
