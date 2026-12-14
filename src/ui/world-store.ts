/* 1.4.3 专用世界记录；完整库快照保存在 IndexedDB，不占用 localStorage 配额。 */
(function (G: any) {
    'use strict';
    let earth: any = null, initialSeed = 0;
    let db: any = null, cache: any = [], committed: any = [], revision = 0, initPromise: any = null, writes = Promise.resolve();
    const copy = (value: any) => JSON.parse(JSON.stringify(value));
    const userRecords = (list: any) => list.filter((w: any) => !G.BuiltinEarth.matches(w.key));
    function init() {
        if (initPromise)
            return initPromise;
        initPromise = new Promise<void>((resolve, reject) => {
            if (!G.indexedDB) {
                reject(new Error('当前环境不支持 IndexedDB'));
                return;
            }
            const request = G.indexedDB.open('planet-worlds-1.4.3', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('state');
            request.onerror = () => reject(request.error || new Error('无法打开世界存储'));
            request.onblocked = () => reject(new Error('世界存储被其他页面占用'));
            request.onsuccess = () => {
                db = request.result;
                db.onversionchange = () => { db.close(); db = null; };
                const tx = db.transaction('state', 'readwrite'), store = tx.objectStore('state'), get = store.get('worlds');
                const personal = store.get('earth-world'), seed = store.get('earth-seed');
                personal.onsuccess = () => { earth = personal.result || null; };
                seed.onsuccess = () => {
                    initialSeed = seed.result ?? G.BuiltinEarth.newSeed();
                    if (seed.result == null) store.add(initialSeed, 'earth-seed');
                };
                get.onsuccess = () => { cache = Array.isArray(get.result) ? userRecords(get.result) : []; committed = copy(cache); };
                tx.oncomplete = () => resolve();
                tx.onerror = () => reject(tx.error || new Error('无法读取世界记录'));
                tx.onabort = () => reject(tx.error || new Error('读取世界记录中断'));
            };
        });
        return initPromise;
    }
    function list() { if (!db)
        throw new Error('世界存储尚未初始化'); return copy([earth || { ...G.BuiltinEarth.record, state: G.BuiltinEarth.state(initialSeed) }, ...cache]); }
    function save(list: any) {
        if (!db)
            return Promise.reject(new Error('世界存储尚未初始化'));
        if (!Array.isArray(list))
            return Promise.reject(new Error('世界记录必须是数组'));
        const value = copy(userRecords(list)), current = ++revision;
        cache = value;
        const op = writes.catch(() => { }).then(() => new Promise<void>((resolve, reject) => {
            if (!db) {
                reject(new Error('世界存储连接已关闭'));
                return;
            }
            const tx = db.transaction('state', 'readwrite');
            tx.objectStore('state').put(value, 'worlds');
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error || new Error('无法保存世界记录'));
            tx.onabort = () => reject(tx.error || new Error('保存世界记录中断'));
        })).then(() => { committed = copy(value); }, error => { if (current === revision)
            cache = copy(committed); throw error; });
        writes = op;
        return op;
    }
    function saveEarth(rec: any, archive: any) {
        const value = copy({ ...rec, builtin: true, key: G.BuiltinEarth.record.key });
        return new Promise((resolve, reject) => {
            const tx = db.transaction('state', 'readwrite');
            tx.objectStore('state').put(value, 'earth-world');
            if (archive) tx.objectStore('state').put(archive, 'earth-reference');
            tx.oncomplete = () => { earth = value; resolve(true); };
            tx.onerror = tx.onabort = () => reject(tx.error || new Error('无法保存个人地球'));
        });
    }
    function earthArchive(blob: any) {
        return new Promise((resolve, reject) => {
            const tx = db.transaction('state', blob ? 'readwrite' : 'readonly');
            const store = tx.objectStore('state');
            const request = blob ? store.put(blob, 'earth-reference') : store.get('earth-reference');
            tx.oncomplete = () => resolve(request.result);
            tx.onerror = tx.onabort = () => reject(tx.error || new Error('无法读写地球档案'));
        });
    }
    // 共享 IndexedDB 打开助手：引擎页其余四处存储（地图资源/文件句柄/创作草稿/照片）共用同一套
    // 打开+缓存+失败重试+版本变更关闭逻辑；库名/版本/store 名由各调用方保留不变（用户数据兼容）。
    const dbCache = new Map();
    function openDb(name: any, version: any, store: any, opts: any) {
        let pending = dbCache.get(name);
        if (pending)
            return pending;
        pending = new Promise((resolve, reject) => {
            if (!G.indexedDB) {
                reject(new Error('当前环境不支持 IndexedDB'));
                return;
            }
            const request = G.indexedDB.open(name, version);
            request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store); };
            request.onsuccess = () => {
                const db = request.result;
                db.onversionchange = () => { db.close(); dbCache.delete(name); };
                resolve(db);
            };
            request.onerror = () => reject(request.error || new Error(opts?.errorMessage || '无法打开存储'));
            if (opts?.blockedMessage)
                request.onblocked = () => reject(new Error(opts.blockedMessage));
        });
        pending.catch(() => { if (dbCache.get(name) === pending) dbCache.delete(name); });
        dbCache.set(name, pending);
        return pending;
    }
    G.WorldStore = { init, list, save, saveEarth, earthArchive, openDb };
})(window);
