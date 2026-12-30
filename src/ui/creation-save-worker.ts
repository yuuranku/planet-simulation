'use strict';
declare function importScripts(...urls: string[]): void;
importScripts('../core/coast-noise.js?build=180010', '../core/creation.js?build=180010');
interface SaveWorkerGlobals {
    Creation: {
        pack(doc: unknown): Uint8Array<ArrayBuffer>;
        coarseLakeMask(lakes: unknown, W: number, H: number): ArrayLike<number> | null | undefined;
    };
    postMessage(msg: unknown, transfer?: Transferable[]): void;
}
function isSaveWorkerGlobals(s: unknown): s is SaveWorkerGlobals {
    return typeof s === 'object' && s !== null && 'Creation' in s;
}
interface SaveDraft extends Partial<CreationGeoBlock> {
    terrain: Float32Array;
    W: number;
    H: number;
    fineOutline?: Int8Array | null;
    preciseOutline?: Uint8Array | null;
    _summaryLakes?: Uint8Array;
}
function isSaveDraft(value: unknown): value is SaveDraft {
    return !!value && typeof value === 'object' && 'terrain' in value && value.terrain instanceof Float32Array &&
        'W' in value && typeof value.W === 'number' && 'H' in value && typeof value.H === 'number' &&
        value.terrain.length === value.W * value.H;
}
self.onmessage = async (event: MessageEvent<unknown>) => {
    const doc = event.data;
    if (!isSaveWorkerGlobals(self))
        return;
    const g: SaveWorkerGlobals = self;
    try {
        if (!isSaveDraft(doc)) throw Error('创作底稿网格无效');
        const packed = g.Creation.pack(doc);
        let bytes: ArrayBuffer;
        if (typeof CompressionStream === 'function') {
            const stream = new Blob([packed]).stream().pipeThrough(new CompressionStream('gzip'));
            bytes = await new Response(stream).arrayBuffer();
        } else {
            bytes = packed.buffer;
        }
        const coarse = g.Creation.coarseLakeMask(doc._summaryLakes, doc.W, doc.H);
        const fine = doc.fineOutline, precise = doc.preciseOutline, FW = doc.W * 2;
        let land = 0;
        for (let i = 0; i < doc.terrain.length; i++) {
            if (coarse?.[i]) continue;
            if (fine && precise?.[i] === 3) {
                const x = (i % doc.W) * 2, y = ((i / doc.W) | 0) * 2;
                let sub = 0;
                if (fine[y * FW + x] > 0) sub++;
                if (fine[y * FW + x + 1] > 0) sub++;
                if (fine[(y + 1) * FW + x] > 0) sub++;
                if (fine[(y + 1) * FW + x + 1] > 0) sub++;
                land += sub / 4;
            } else if (doc.terrain[i] > 0) {
                land++;
            }
        }
        g.postMessage({ bytes, land: land / doc.terrain.length, geoEditRev: doc.geoEditMeta?.rev || 0 }, [bytes]);
    }
    catch (e: unknown) {
        const msg = e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message
            ? (e as { message?: unknown }).message
            : String(e);
        g.postMessage({ error: msg });
    }
};
