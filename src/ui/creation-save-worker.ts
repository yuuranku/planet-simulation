'use strict';
declare function importScripts(...urls: string[]): void;
importScripts('../core/coast-noise.js?build=1705-fix10', '../core/creation.js?build=1705-fix10');
self.onmessage = async (event: MessageEvent) => {
    const postToMain = (message: unknown, transfer?: Transferable[]): void => {
        Reflect.apply(postMessage, self, transfer ? [message, transfer] : [message]);
    };
    const doc = event.data;
    try {
        // importScripts 把 G.Creation 注册为 Worker 全局；此处按具体契约读取，不改变运行方式。
        const creation = Reflect.get(self, 'Creation') as CreationWorkerApi | undefined;
        if (!creation) throw new Error('Creation 脚本未加载');
        const packed = creation.pack(doc);
        let bytes: ArrayBuffer;
        if (typeof CompressionStream === 'function') {
            const stream = new Blob([packed]).stream().pipeThrough(new CompressionStream('gzip'));
            bytes = await new Response(stream).arrayBuffer();
        } else {
            const copy = new Uint8Array(packed.byteLength);
            copy.set(new Uint8Array(packed.buffer, packed.byteOffset, packed.byteLength));
            bytes = copy.buffer;
        }
        const coarse = creation.coarseLakeMask(doc._summaryLakes, doc.W, doc.H);
        let land = 0;
        for (let i = 0; i < doc.terrain.length; i++)
            if (doc.terrain[i] > 0 && !coarse?.[i])
                land++;
        postToMain({ bytes, land: land / doc.terrain.length }, [bytes]);
    }
    catch (e: unknown) {
        const msg = e instanceof Error && e.message
            ? e.message
            : String(e);
        postToMain({ error: msg });
    }
};
