/* 1.4.3 专用世界记录；完整库快照保存在 IndexedDB，不占用 localStorage 配额。 */
(function (G: any) {
    'use strict';
    let earth: any = null, initialSeed = 0;
    let db: any = null, cache: any = [], committed: any = [], revision = 0, pendingWrites = 0, initPromise: any = null, writes = Promise.resolve();
    const syncChannel: any = typeof G.BroadcastChannel === 'function' ? (() => {
        try {
            const ch = new G.BroadcastChannel('planet-forge-world-store');
            ch.onmessage = (ev: any) => {
                const msg = ev?.data;
                if (!msg || pendingWrites > 0) return;
                if (msg.type === 'worlds' && Array.isArray(msg.worlds)) {
                    cache = copy(userRecords(msg.worlds));
                    committed = copy(cache);
                } else if (msg.type === 'earth' && msg.earth && typeof msg.earth === 'object') {
                    earth = copy(msg.earth);
                }
            };
            return ch;
        } catch (_e) {
            return null;
        }
    })() : null;
    const broadcast = (payload: any) => {
        if (!syncChannel) return;
        try { syncChannel.postMessage(payload); } catch (_e) {}
    };
    const copy = (value: any) => JSON.parse(JSON.stringify(value));
    const userRecords = (list: any) => list.filter((w: any) => !G.BuiltinEarth.matches(w.key));
    const recId = (w: any) => `${w?.key ?? ''}\0${w?.engineVersion ?? ''}\0${w?.rulesVersion ?? ''}`;
    function computeDelta(base: any[], next: any[]) {
        const baseMap = new Map<string, string>();
        for (const w of base)
            baseMap.set(recId(w), JSON.stringify(w));
        const nextIds = new Set<string>();
        const added: any[] = [];
        const updated = new Map<string, any>();
        for (let i = 0; i < next.length; i++) {
            const w = next[i], id = recId(w);
            nextIds.add(id);
            const prevStr = baseMap.get(id);
            if (prevStr === undefined) {
                added.push(w);
            } else if (JSON.stringify(w) !== prevStr) {
                updated.set(id, w);
            }
        }
        const removed = new Set<string>();
        for (const id of baseMap.keys()) {
            if (!nextIds.has(id))
                removed.add(id);
        }
        // 仅当新首项相对于“剔除本次删除项后的原首项”确实前移时才视为显式置顶，避免删除首项时误把第 2 项提升压过另一窗口新建的世界。
        const promoted: string[] = [];
        const keptTop = base.find(w => !removed.has(recId(w)));
        const keptTopId = keptTop ? recId(keptTop) : '';
        if (next.length > 0) {
            const topId = recId(next[0]);
            if (baseMap.has(topId) && topId !== keptTopId)
                promoted.push(topId);
        }
        return { added, updated, promoted, removed, nextList: next };
    }
    function applyDelta(latest: any[], delta: ReturnType<typeof computeDelta>, committedIds: Set<string>) {
        const out: any[] = [];
        const seen = new Set<string>();
        const latestIdSet = new Set<string>(latest.map(recId));
        for (const w of delta.added) {
            const id = recId(w);
            if (seen.has(id)) continue;
            seen.add(id);
            out.push(copy(w));
        }
        // Upsert 守卫：本次明确修改过（delta.updated）或前序乐观写入尚未落盘（!committedIds.has(id)）的记录，
        // 若因另一窗口删旧或前序保存瞬时失败而不在 latest 中，必须补入而不静默丢弃。
        for (const w of delta.nextList) {
            const id = recId(w);
            if (seen.has(id) || latestIdSet.has(id)) continue;
            if (delta.updated.has(id) || !committedIds.has(id)) {
                seen.add(id);
                out.push(copy(w));
            }
        }
        const latestMap = new Map<string, any>();
        for (const w of latest) {
            const id = recId(w);
            if (delta.removed.has(id) || seen.has(id)) continue;
            latestMap.set(id, delta.updated.has(id) ? copy(delta.updated.get(id)) : copy(w));
        }
        for (const id of delta.promoted) {
            const w = latestMap.get(id);
            if (!w || seen.has(id)) continue;
            seen.add(id);
            out.push(w);
        }
        for (const w of latest) {
            const id = recId(w);
            if (delta.removed.has(id) || seen.has(id)) continue;
            seen.add(id);
            out.push(latestMap.get(id));
        }
        return out;
    }
    function init() {
        if (initPromise)
            return initPromise;
        const p = new Promise<void>((resolve, reject) => {
            if (!G.indexedDB) {
                reject(new Error('当前环境不支持 IndexedDB'));
                return;
            }
            const request = G.indexedDB.open('planet-worlds-1.4.3', 1);
            request.onupgradeneeded = () => request.result.createObjectStore('state');
            request.onerror = () => reject(request.error || new Error('无法打开世界存储'));
            request.onblocked = () => reject(new Error('世界存储被其他页面占用'));
            request.onsuccess = () => {
                const opened = request.result;
                db = opened;
                opened.onversionchange = () => { opened.close(); if (db === opened) db = null; if (initPromise === p) initPromise = null; };
                opened.onclose = () => { if (db === opened) db = null; if (initPromise === p) initPromise = null; };
                const tx = opened.transaction('state', 'readwrite'), store = tx.objectStore('state'), get = store.get('worlds');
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
        p.catch(() => { if (initPromise === p) initPromise = null; });
        initPromise = p;
        return initPromise;
    }
    function list() { if (!db)
        throw new Error('世界存储尚未初始化'); return copy([earth || { ...G.BuiltinEarth.record, state: G.BuiltinEarth.state(initialSeed) }, ...cache]); }
    function save(list: any) {
        if (!db)
            return Promise.reject(new Error('世界存储尚未初始化'));
        if (!Array.isArray(list))
            return Promise.reject(new Error('世界记录必须是数组'));
        const prevSnapshot = copy(cache);
        const value = copy(userRecords(list)), current = ++revision;
        const delta = computeDelta(prevSnapshot, value);
        cache = value;
        pendingWrites++;
        const op = writes.catch(() => { }).then(() => new Promise<any[]>((resolve, reject) => {
            if (!db) {
                reject(new Error('世界存储连接已关闭'));
                return;
            }
            const tx = db.transaction('state', 'readwrite');
            const store = tx.objectStore('state');
            const get = store.get('worlds');
            let merged: any[] = value;
            get.onerror = () => reject(get.error || new Error('无法读取最新世界记录'));
            get.onsuccess = () => {
                const latest = Array.isArray(get.result) ? userRecords(get.result) : [];
                const committedIds = new Set<string>(committed.map(recId));
                merged = applyDelta(latest, delta, committedIds);
                const put = store.put(merged, 'worlds');
                if (put) put.onerror = () => reject(put.error || tx.error || new Error('无法保存世界记录'));
            };
            tx.oncomplete = () => resolve(merged);
            tx.onerror = () => reject(tx.error || new Error('无法保存世界记录'));
            tx.onabort = () => reject(tx.error || new Error('保存世界记录中断'));
        })).then((merged) => {
            pendingWrites = Math.max(0, pendingWrites - 1);
            committed = copy(merged);
            if (current === revision)
                cache = copy(merged);
            broadcast({ type: 'worlds', worlds: merged });
        }, error => {
            pendingWrites = Math.max(0, pendingWrites - 1);
            if (current === revision)
                cache = copy(committed);
            throw error;
        });
        writes = op;
        return op;
    }
    function saveEarth(rec: any, archive: any) {
        if (!db)
            return Promise.reject(new Error('世界存储尚未初始化'));
        const value = copy({ ...rec, builtin: true, key: G.BuiltinEarth.record.key });
        pendingWrites++;
        const op = writes.catch(() => { }).then(() => new Promise<boolean>((resolve, reject) => {
            if (!db) {
                reject(new Error('世界存储连接已关闭'));
                return;
            }
            const tx = db.transaction('state', 'readwrite');
            tx.objectStore('state').put(value, 'earth-world');
            if (archive) tx.objectStore('state').put(archive, 'earth-reference');
            tx.oncomplete = () => resolve(true);
            tx.onerror = tx.onabort = () => reject(tx.error || new Error('无法保存个人地球'));
        })).then((ok) => {
            pendingWrites = Math.max(0, pendingWrites - 1);
            earth = value;
            broadcast({ type: 'earth', earth: value });
            return ok;
        }, error => {
            pendingWrites = Math.max(0, pendingWrites - 1);
            throw error;
        });
        writes = op.then(() => { }, () => { });
        return op;
    }
    function earthArchive(blob: any) {
        if (!db)
            return Promise.reject(new Error('世界存储尚未初始化'));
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
    function openDb(name: any, version: any, store: any, opts?: any) {
        let pending = dbCache.get(name);
        if (pending)
            return pending;
        pending = new Promise((resolve, reject) => {
            if (!G.indexedDB) {
                reject(new Error('当前环境不支持 IndexedDB'));
                return;
            }
            const request = G.indexedDB.open(name, version);
            let rejectedByBlock = false;
            request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains(store)) request.result.createObjectStore(store); };
            request.onsuccess = () => {
                const opened = request.result;
                if (rejectedByBlock) {
                    // 带 blockedMessage 且已提前 reject 后迟到的连接直接关掉，不污染重试后的健康缓存。
                    if (dbCache.get(name) === pending) dbCache.delete(name);
                    opened.close();
                    return;
                }
                opened.onversionchange = () => { opened.close(); if (dbCache.get(name) === pending) dbCache.delete(name); };
                opened.onclose = () => { if (dbCache.get(name) === pending) dbCache.delete(name); };
                resolve(opened);
            };
            request.onerror = () => reject(request.error || new Error(opts?.errorMessage || '无法打开存储'));
            request.onblocked = () => {
                if (opts?.blockedMessage) {
                    rejectedByBlock = true;
                    reject(new Error(opts.blockedMessage));
                }
            };
        });
        pending.catch(() => { if (dbCache.get(name) === pending) dbCache.delete(name); });
        dbCache.set(name, pending);
        return pending;
    }
    // 文件句柄原子转移：同一事务内把 from 的句柄挪到 to 并删除 from 键。
    // 只挪不删会留一份旧键，旧世界日后被恢复（如回到上一版）时又能读到同一文件，
    // 两个世界普通保存可能互相覆盖。目标已有独立关联时保留目标、仅删旧键。
    async function moveFileHandle(from: any, to: any) {
        if (!from || !to || from === to)
            return;
        const db = await openDb('planet-forge-files', 1, 'h');
        await new Promise<void>((resolve, reject) => {
            const tx = db.transaction('h', 'readwrite'), store = tx.objectStore('h');
            const qf = store.get(from);
            qf.onerror = () => reject(qf.error || new Error('读取文件关联失败'));
            qf.onsuccess = () => {
                const handle = qf.result;
                const qt = store.get(to);
                qt.onerror = () => reject(qt.error || new Error('读取文件关联失败'));
                qt.onsuccess = () => {
                    if (handle && !qt.result)
                        store.put(handle, to);
                    if (handle)
                        store.delete(from);
                };
            };
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error || new Error('文件关联转移失败'));
            tx.onabort = () => reject(tx.error || new Error('文件关联转移中断'));
        });
    }
    G.WorldStore = { init, list, save, saveEarth, earthArchive, openDb, moveFileHandle };
})(window);
