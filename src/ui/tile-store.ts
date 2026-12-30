// Rebuildable map pixels only. Keep these out of the world and draft databases.
(function (G: Window) {
    'use strict';
    const byteLength = 256 * 256 * 4;
    const TILE_REV = '180010';
    const RASTER_REV = 'snow3';
    const maxTiles = G.AtlasViewport.android ? 128 : 384;
    type TileStoreHandle = { db: IDBDatabase; keys: Set<IDBValidKey>; closed: boolean };
    let opening: Promise<TileStoreHandle | null> | null = null;

    function openStore(): Promise<TileStoreHandle | null> {
        const p = new Promise<TileStoreHandle | null>(resolve => {
            let rejectedByBlock = false;
            const request = indexedDB.open('atlas-map-tiles', 1);
            request.onupgradeneeded = () => {
                const tiles = request.result.createObjectStore('tiles');
                tiles.createIndex('written', 'written');
            };
            request.onerror = () => resolve(null);
            request.onblocked = () => { rejectedByBlock = true; resolve(null); };
            request.onsuccess = () => {
                const db = request.result;
                if (rejectedByBlock) {
                    db.close();
                    return;
                }
                const handle: TileStoreHandle = { db, keys: new Set(), closed: false };
                db.onversionchange = () => {
                    handle.closed = true;
                    db.close();
                    if (opening === p) opening = null;
                };
                db.onclose = () => {
                    handle.closed = true;
                    if (opening === p) opening = null;
                };
                const keys = db.transaction('tiles').objectStore('tiles').getAllKeys();
                keys.onerror = () => { handle.closed = true; db.close(); resolve(null); };
                keys.onsuccess = () => {
                    handle.keys = new Set(keys.result);
                    resolve(handle);
                };
            };
        }).then(store => {
            if (!store && opening === p) opening = null;
            return store;
        }, () => {
            if (opening === p) opening = null;
            return null;
        });
        return p;
    }

    function getStore(): Promise<TileStoreHandle | null> {
        if (!opening) opening = openStore();
        return opening;
    }

    function invalidateStore(stale: TileStoreHandle): void {
        stale.closed = true;
        const pending = opening;
        if (pending) {
            pending.then(h => {
                if (h === stale && opening === pending) opening = null;
            }, () => undefined);
        }
    }

    async function forWorld(worldKey: string, width: number, height: number) {
        if (!worldKey || !G.crypto?.subtle || !G.indexedDB) return null;
        const storePromise = getStore();
        // Include the renderer revision, imported assets and applied edit hash.
        const source = JSON.stringify([TILE_REV, RASTER_REV, width, height, worldKey]);
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));
        const prefix = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
        const initial = await storePromise;
        if (!initial) return null;
        let current: TileStoreHandle = initial;
        let writable = true;

        async function ensureHandle(): Promise<TileStoreHandle | null> {
            if (!current.closed) return current;
            const next = await getStore();
            if (!next) return null;
            current = next;
            writable = true;
            return next;
        }

        async function readOnce(target: TileStoreHandle, key: IDBValidKey, size: number, signature?: string): Promise<{ ok: boolean; pixels: Uint8ClampedArray | null }> {
            return new Promise<{ ok: boolean; pixels: Uint8ClampedArray | null }>(resolve => {
                let request: IDBRequest;
                try {
                    request = target.db.transaction('tiles').objectStore('tiles').get(key);
                } catch (err: unknown) {
                    const isClosedErr = err instanceof Error && err.name === 'InvalidStateError';
                    if (isClosedErr) invalidateStore(target);
                    resolve({ ok: !isClosedErr, pixels: null });
                    return;
                }
                request.onerror = () => resolve({ ok: true, pixels: null });
                request.onsuccess = () => {
                    const pixels = request.result?.pixels;
                    if (request.result?.signature !== signature) {
                        target.keys.delete(key);
                        return resolve({ ok: true, pixels: null });
                    }
                    if (pixels instanceof Uint8ClampedArray && pixels.length === size)
                        return resolve({ ok: true, pixels });
                    target.keys.delete(key);
                    resolve({ ok: true, pixels: null });
                };
            });
        }

        let evicting = false;
        function evictHalf(target: TileStoreHandle): void {
            if (evicting || target.closed) return;
            evicting = true;
            try {
                const tx = target.db.transaction('tiles', 'readwrite');
                const tiles = tx.objectStore('tiles');
                const removed: IDBValidKey[] = [];
                const finish = () => { evicting = false; };
                tx.onabort = finish;
                tx.onerror = finish;
                tx.oncomplete = () => {
                    for (const old of removed) target.keys.delete(old);
                    if (removed.length) writable = true;
                    evicting = false;
                };
                const count = tiles.count();
                count.onsuccess = () => {
                    const drop = Math.max(16, Math.ceil(count.result / 2));
                    const oldest = tiles.index('written').openKeyCursor();
                    oldest.onsuccess = () => {
                        const cursor = oldest.result;
                        if (!cursor || removed.length >= drop) return;
                        removed.push(cursor.primaryKey);
                        tiles.delete(cursor.primaryKey);
                        cursor.continue();
                    };
                };
            } catch {
                evicting = false;
            }
        }

        function writeTo(target: TileStoreHandle, key: IDBValidKey, pixels: Uint8ClampedArray, signature: string | undefined, allowRetry: boolean): void {
            try {
                const tx = target.db.transaction('tiles', 'readwrite');
                const tiles = tx.objectStore('tiles');
                const removed: IDBValidKey[] = [];
                const handleFail = () => {
                    const name = tx.error?.name;
                    if (name === 'InvalidStateError') {
                        invalidateStore(target);
                    } else if (name === 'QuotaExceededError') {
                        writable = false;
                        evictHalf(target);
                    } else {
                        writable = false;
                    }
                };
                tx.onabort = handleFail;
                tx.onerror = handleFail;
                tx.oncomplete = () => {
                    target.keys.add(key);
                    for (const old of removed) target.keys.delete(old);
                };
                tiles.put({ written: Date.now(), pixels, signature }, key);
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
            } catch (err: unknown) {
                const isClosedErr = err instanceof Error && err.name === 'InvalidStateError';
                if (allowRetry && (target.closed || isClosedErr)) {
                    invalidateStore(target);
                    void ensureHandle().then(next => {
                        if (next) writeTo(next, key, pixels, signature, false);
                    });
                    return;
                }
                // Storage may be revoked while the world is open.
                writable = false;
            }
        }

        return {
            prefix,
            has: (key: IDBValidKey) => !current.closed && current.keys.has(key),
            async read(key: IDBValidKey, size = byteLength, signature?: string): Promise<Uint8ClampedArray | null> {
                try {
                    const target = await ensureHandle();
                    if (!target) return null;
                    const first = await readOnce(target, key, size, signature);
                    if (first.ok) return first.pixels;
                    const reopened = await ensureHandle();
                    if (!reopened) return null;
                    return (await readOnce(reopened, key, size, signature)).pixels;
                } catch {
                    return null;
                }
            },
            // 专题首帧每个专题只占一个槽位，使用完整世界与渲染签名验证，沿用瓦片淘汰机制。
            write(key: IDBValidKey, pixels: Uint8ClampedArray, signature?: string) {
                if ((!writable && !current.closed) || (signature === undefined ? pixels.length !== byteLength : pixels.length > 2 * 1024 * 1024)) return;
                if (current.closed) {
                    void ensureHandle().then(next => {
                        if (next) writeTo(next, key, pixels, signature, false);
                    });
                    return;
                }
                writeTo(current, key, pixels, signature, true);
            }
        };
    }
    Object.assign(G, { TileStore: { forWorld } });
})(window);
