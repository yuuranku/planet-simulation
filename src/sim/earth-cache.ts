/* 个人地球和普通世界共用压缩块、事务及军史懒加载。旧库没有可核实的地理身份，不再读取或更新它的签名。 */
interface EarthCacheScope {
    indexedDB: IDBFactory;
    WorldSnapshot?: WorldSnapshotApi;
    EarthCache?: Pick<WorldSnapshotApi, 'save' | 'read' | 'history'>;
}

(function (G: EarthCacheScope) {
    'use strict';
    G.EarthCache = {
        async save(key, world, onProgress) {
            if (!G.WorldSnapshot || world.Geo?.schemaVersion !== 4) throw Error('地球地理快照未就绪');
            await G.WorldSnapshot.save(key, world, onProgress);
        },
        async read(key) {
            const world = await G.WorldSnapshot?.read(key);
            return world?.Geo?.schemaVersion === 4 ? world : null;
        },
        history: military => G.WorldSnapshot?.history(military) ?? null,
    };
})(globalThis);
