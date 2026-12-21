'use strict';
declare function importScripts(...urls: string[]): void;
importScripts('../core/coast-noise.js?build=1711overlay10', '../core/creation.js?build=1711overlay10');
interface SaveWorkerGlobals {
    Creation: {
        pack(doc: unknown): Uint8Array;
        coarseLakeMask(lakes: unknown, W: number, H: number): ArrayLike<number> | null | undefined;
    };
    postMessage(msg: unknown, transfer?: Transferable[]): void;
}
function isSaveWorkerGlobals(s: unknown): s is SaveWorkerGlobals {
    return typeof s === 'object' && s !== null && 'Creation' in s;
}
self.onmessage = async (event: MessageEvent) => {
    const doc = event.data;
    if (!isSaveWorkerGlobals(self))
        return;
    const g: SaveWorkerGlobals = self;
    try {
        const packed = g.Creation.pack(doc);
        let bytes: ArrayBuffer;
        if (typeof CompressionStream === 'function') {
            const copy = new Uint8Array(packed.byteLength);
            copy.set(new Uint8Array(packed.buffer, packed.byteOffset, packed.byteLength));
            const stream = new Blob([copy]).stream().pipeThrough(new CompressionStream('gzip'));
            bytes = await new Response(stream).arrayBuffer();
        } else {
            const copy = new Uint8Array(packed.byteLength);
            copy.set(new Uint8Array(packed.buffer, packed.byteOffset, packed.byteLength));
            bytes = copy.buffer;
        }
        const coarse = g.Creation.coarseLakeMask(doc._summaryLakes, doc.W, doc.H);
        let land = 0;
        for (let i = 0; i < doc.terrain.length; i++)
            if (doc.terrain[i] > 0 && !coarse?.[i])
                land++;
        g.postMessage({ bytes, land: land / doc.terrain.length }, [bytes]);
    }
    catch (e: unknown) {
        const msg = e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message
            ? (e as { message?: unknown }).message
            : String(e);
        g.postMessage({ error: msg });
    }
};
