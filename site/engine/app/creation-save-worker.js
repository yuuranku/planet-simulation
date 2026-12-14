'use strict';
importScripts('../core/coast-noise.js?build=1703r1', '../core/creation.js?build=1704');
self.onmessage = async ({ data: doc }) => {
    try {
        const packed = self.Creation.pack(doc);
        const stream = new Blob([packed]).stream().pipeThrough(new CompressionStream('gzip'));
        const bytes = await new Response(stream).arrayBuffer();
        const coarse = self.Creation.coarseLakeMask(doc._summaryLakes, doc.W, doc.H);
        let land = 0;
        for (let i = 0; i < doc.terrain.length; i++)
            if (doc.terrain[i] > 0 && !coarse?.[i])
                land++;
        self.postMessage({ bytes, land: land / doc.terrain.length }, [bytes]);
    }
    catch (e) {
        self.postMessage({ error: e.message || String(e) });
    }
};
