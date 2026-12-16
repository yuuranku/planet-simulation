'use strict';
declare function importScripts(...urls: string[]): void;
importScripts('../core/coast-noise.js?build=1705-fix13', '../core/creation.js?build=1705-fix13');
self.onmessage = async (event: MessageEvent) => {
    const doc = event.data;
    try {
        const packed = (self as any).Creation.pack(doc);
        let bytes: ArrayBuffer;
        if (typeof CompressionStream === 'function') {
            const stream = new Blob([packed]).stream().pipeThrough(new CompressionStream('gzip'));
            bytes = await new Response(stream).arrayBuffer();
        } else {
            const copy = new Uint8Array(packed.byteLength);
            copy.set(new Uint8Array(packed.buffer, packed.byteOffset, packed.byteLength));
            bytes = copy.buffer;
        }
        const coarse = (self as any).Creation.coarseLakeMask(doc._summaryLakes, doc.W, doc.H);
        let land = 0;
        for (let i = 0; i < doc.terrain.length; i++)
            if (doc.terrain[i] > 0 && !coarse?.[i])
                land++;
        (self as typeof self & {postMessage(data:unknown, transfer:Transferable[]):void}).postMessage({ bytes, land: land / doc.terrain.length }, [bytes]);
    }
    catch (e: unknown) {
        const msg = e && typeof e === 'object' && 'message' in e && (e as { message?: unknown }).message
            ? (e as { message?: unknown }).message
            : String(e);
        self.postMessage({ error: msg });
    }
};
