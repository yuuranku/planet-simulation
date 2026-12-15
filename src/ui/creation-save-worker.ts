'use strict';
declare function importScripts(...urls: string[]): void;
importScripts('../core/coast-noise.js?build=1703r1', '../core/creation.js?build=1703r1');
self.onmessage = async ({ data: doc }: any) => {
    try {
        const packed = (self as any).Creation.pack(doc);
        const stream = new Blob([packed]).stream().pipeThrough(new CompressionStream('gzip'));
        const bytes = await new Response(stream).arrayBuffer();
        const coarse = (self as any).Creation.coarseLakeMask(doc._summaryLakes, doc.W, doc.H);
        let land = 0;
        for (let i = 0; i < doc.terrain.length; i++)
            if (doc.terrain[i] > 0 && !coarse?.[i])
                land++;
        (self as any).postMessage({ bytes, land: land / doc.terrain.length }, [bytes]);
    }
    catch (e: any) {
        (self as any).postMessage({ error: e.message || String(e) });
    }
};
