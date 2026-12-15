// Rebuildable map pixels only. Keep these out of the world and draft databases.
(function (G: any) {
    'use strict';
    const byteLength = 256 * 256 * 4;
    const maxTiles = G.AtlasViewport.android ? 128 : 384;
    let opening: any;

    function openStore() {
        return new Promise(resolve => {
            const request = indexedDB.open('atlas-map-tiles', 1);
            request.onupgradeneeded = () => {
                const tiles = request.result.createObjectStore('tiles');
                tiles.createIndex('written', 'written');
            };
            request.onerror = request.onblocked = () => resolve(null);
            request.onsuccess = () => {
                const db = request.result;
                db.onversionchange = () => db.close();
                const keys = db.transaction('tiles').objectStore('tiles').getAllKeys();
                keys.onerror = () => resolve(null);
                keys.onsuccess = () => resolve({ db, keys: new Set(keys.result) });
            };
        });
    }

    async function forWorld(worldKey: any, width: any, height: any) {
        if (!worldKey || !G.crypto?.subtle || !G.indexedDB) return null;
        opening ||= openStore().catch(() => null);
        // Include the renderer revision, imported assets and applied edit hash.
        const source = JSON.stringify(['1704-perf3', width, height, worldKey]);
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
        const prefix = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
        const store = await opening;
        if (!store) return null;
        const { db, keys } = store;
        let writable = true;
        return {
            prefix,
            has: (key: any) => keys.has(key),
            read(key: any) {
                return new Promise(resolve => {
                    const request = db.transaction('tiles').objectStore('tiles').get(key);
                    request.onerror = () => resolve(null);
                    request.onsuccess = () => {
                        const pixels = request.result?.pixels;
                        if (pixels instanceof Uint8ClampedArray && pixels.length === byteLength)
                            return resolve(pixels);
                        keys.delete(key);
                        resolve(null);
                    };
                }).catch(() => null);
            },
            write(key: any, pixels: any) {
                if (!writable || pixels.length !== byteLength) return;
                try {
                    const tx = db.transaction('tiles', 'readwrite');
                    const tiles = tx.objectStore('tiles');
                    const removed: any[] = [];
                    tx.onabort = () => { writable = false; };
                    tx.oncomplete = () => {
                        keys.add(key);
                        for (const old of removed) keys.delete(old);
                    };
                    tiles.put({ written: Date.now(), pixels }, key);
                    const count = tiles.count();
                    count.onsuccess = () => {
                        if (count.result <= maxTiles) return;
                        const oldest = tiles.index('written').openKeyCursor();
                        oldest.onsuccess = () => {
                            const cursor = oldest.result;
                            if (!cursor) return;
                            removed.push(cursor.primaryKey);
                            tiles.delete(cursor.primaryKey);
                            if (removed.length < count.result - maxTiles) cursor.continue();
                        };
                    };
                } catch {
                    // Storage may be revoked while the world is open.
                    writable = false;
                }
            }
        };
    }
    G.TileStore = { forWorld };
})(window);
