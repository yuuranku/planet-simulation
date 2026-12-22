/* 世界记录存储：桌面端 Go 原生数据接口就绪时以原生 KV/Blob 为真源，浏览器 IndexedDB 作只读备份与回退兜底；
   首次未探测到原生服务时使用浏览器 IndexedDB。已切换过的来源仅在 localStorage 记一个提示位。 */
interface WorldStoreRecord {
    key?: string | undefined;
    engineVersion?: string | undefined;
    rulesVersion?: string | undefined;
    builtin?: boolean | undefined;
    state?: unknown;
    [key: string]: unknown;
}

interface WorldStoreOpenOpts {
    errorMessage?: string;
    blockedMessage?: string;
}

interface WorldStoreBuiltinEarth {
    record: WorldStoreRecord;
    matches(key: unknown): boolean;
    newSeed(): number;
    state(seed: number): unknown;
}

interface WorldStoreBroadcastMsg {
    type?: string;
    worlds?: unknown;
    earth?: unknown;
}

interface WorldStoreScope {
    localStorage?: Storage;
    indexedDB?: IDBFactory;
    BroadcastChannel?: typeof BroadcastChannel;
    crypto?: Crypto;
    BuiltinEarth?: WorldStoreBuiltinEarth;
    WorldRepository?: WorldRepositoryApi;
    WorldStore?: {
        init(): Promise<void>;
        list(): WorldStoreRecord[];
        save(list: WorldStoreRecord[]): Promise<void>;
        saveEarth(rec: WorldStoreRecord, archive?: Blob | null): Promise<boolean>;
        earthArchive(blob?: Blob): Promise<unknown>;
        openDb(name: string, version: number, store: string, opts?: WorldStoreOpenOpts): Promise<IDBDatabase>;
        moveFileHandle(from: string, to: string): Promise<void>;
        isNative(): boolean;
        withWorldSnapshot<T>(fn:(list:WorldStoreRecord[])=>Promise<T>):Promise<T>;
    };
}

(function (G: WorldStoreScope) {
    'use strict';
    type WorldRec = WorldStoreRecord;
    const nativeHint = 'planet-world-native-primary-v1';
    function usedNative() {
        try { return G.localStorage?.getItem(nativeHint) === '1'; }
        catch { return false; }
    }
    let earth: WorldRec | null = null, initialSeed = 0;
    let db: IDBDatabase | null = null, initialized = false, useNative = false;
    let cache: WorldRec[] = [], committed: WorldRec[] = [], revision = 0, pendingWorldsWrites = 0, pendingEarthWrites = 0;
    let initPromise: Promise<void> | null = null, writes: Promise<unknown> = Promise.resolve();

    const syncChannel: BroadcastChannel | null = typeof G.BroadcastChannel === 'function' ? (() => {
        try {
            const ch = new G.BroadcastChannel('planet-forge-world-store');
            ch.onmessage = (ev: MessageEvent<unknown>) => {
                const msg = ev?.data as WorldStoreBroadcastMsg | null | undefined;
                if (!msg || typeof msg !== 'object') return;
                if (msg.type === 'worlds' && Array.isArray(msg.worlds)) {
                    if (pendingWorldsWrites > 0) return;
                    cache = copy(userRecords(msg.worlds as WorldRec[]));
                    committed = copy(cache);
                } else if (msg.type === 'earth' && msg.earth && typeof msg.earth === 'object') {
                    if (pendingEarthWrites > 0) return;
                    earth = copy(msg.earth as WorldRec);
                }
            };
            return ch;
        } catch (_e) {
            return null;
        }
    })() : null;

    const broadcast = (payload: unknown): void => {
        if (!syncChannel) return;
        try { syncChannel.postMessage(payload); } catch (_e) {}
    };
    const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
    const builtinEarth = (): WorldStoreBuiltinEarth => {
        if (!G.BuiltinEarth) throw new Error('BuiltinEarth 尚未加载');
        return G.BuiltinEarth;
    };
    const userRecords = (list: WorldRec[]): WorldRec[] => list.filter((w: WorldRec) => !builtinEarth().matches(w.key));
    const recId = (w: WorldRec | null | undefined): string => `${w?.key ?? ''}\0${w?.engineVersion ?? ''}\0${w?.rulesVersion ?? ''}`;

    const isBlob = (value: unknown): value is Blob => typeof Blob === 'function' && value instanceof Blob;

    function parseJson<T>(raw: string | null): T | null {
        if (!raw) return null;
        try { return JSON.parse(raw) as T; } catch { return null; }
    }

    async function digestBlob(blob: Blob): Promise<string> {
        const subtle = G.crypto?.subtle ?? globalThis.crypto?.subtle;
        if (!subtle) throw new Error('当前环境不支持 SHA-256');
        const digest = await subtle.digest('SHA-256', await blob.arrayBuffer());
        return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    }

    function computeDelta(base: WorldRec[], next: WorldRec[]) {
        const baseMap = new Map<string, string>();
        for (const w of base)
            baseMap.set(recId(w), JSON.stringify(w));
        const nextIds = new Set<string>();
        const added: WorldRec[] = [];
        const updated = new Map<string, WorldRec>();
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

    function applyDelta(latest: WorldRec[], delta: ReturnType<typeof computeDelta>, committedMap: Map<string, string>): WorldRec[] {
        const out: WorldRec[] = [];
        const seen = new Set<string>();
        const latestIdSet = new Set<string>(latest.map(recId));
        const nextMap = new Map<string, WorldRec>();
        for (const w of delta.nextList) nextMap.set(recId(w), w);
        for (const w of delta.added) {
            const id = recId(w);
            if (seen.has(id)) continue;
            seen.add(id);
            out.push(copy(w));
        }
        // Upsert 守卫：本次明确修改过（delta.updated）或前序乐观写入尚未落盘（!committedMap.has(id)）的记录，
        // 若因另一窗口删旧或前序保存瞬时失败而不在 latest 中，必须补入而不静默丢弃。
        for (const w of delta.nextList) {
            const id = recId(w);
            if (seen.has(id) || latestIdSet.has(id)) continue;
            if (delta.updated.has(id) || !committedMap.has(id)) {
                seen.add(id);
                out.push(copy(w));
            }
        }
        const latestMap = new Map<string, WorldRec>();
        for (const w of latest) {
            const id = recId(w);
            if (delta.removed.has(id) || seen.has(id)) continue;
            if (delta.updated.has(id)) {
                latestMap.set(id, copy(delta.updated.get(id)!));
            } else {
                // 若前序乐观修改失败未落盘（本地 next 与 committed 不一致），且远端 latest 仍等于旧 committed（未被其他窗口改动），保留本地更新。
                const localW = nextMap.get(id);
                const committedStr = committedMap.get(id);
                if (localW !== undefined && committedStr !== undefined && JSON.stringify(localW) !== committedStr && JSON.stringify(w) === committedStr) {
                    latestMap.set(id, copy(localW));
                } else {
                    latestMap.set(id, copy(w));
                }
            }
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
            out.push(latestMap.get(id)!);
        }
        return out;
    }

    interface IdbBootSnapshot {
        worlds: WorldRec[];
        earth: WorldRec | null;
        seed: number | null;
        earthRef: Blob | null;
    }

    function openBrowserStore(allowMissing: boolean, pendingRef: { p: Promise<void> | null }): Promise<IdbBootSnapshot | null> {
        return new Promise<IdbBootSnapshot | null>((resolve, reject) => {
            if (!G.indexedDB) {
                if (allowMissing) { resolve(null); return; }
                reject(new Error('当前环境不支持 IndexedDB'));
                return;
            }
            const diagnostics = globalThis.window?.PlanetDiagnostics;
            const op = diagnostics?.begin('DB_OPEN');
            const request = G.indexedDB.open('planet-worlds-1.4.3', 1);
            let rejectedByBlock = false;
            request.onupgradeneeded = () => {
                if (allowMissing) {
                    // 原生探测模式下不主动建库，避免首次启动污染或损坏旧浏览器库。
                    try { request.transaction?.abort(); } catch { /* ignore */ }
                    request.result.close();
                    resolve(null);
                    return;
                }
                request.result.createObjectStore('state');
            };
            request.onerror = () => {
                if (!allowMissing) diagnostics?.log('DB_OPEN_FAILED', op, request.error);
                if (allowMissing) resolve(null);
                else reject(request.error || new Error('无法打开世界存储'));
            };
            request.onblocked = () => {
                rejectedByBlock = true;
                diagnostics?.log('DB_OPEN_FAILED', op);
                if (allowMissing) resolve(null);
                else reject(new Error('世界存储被其他页面占用'));
            };
            request.onsuccess = () => {
                const opened = request.result;
                if (rejectedByBlock) {
                    if (initPromise === pendingRef.p) initPromise = null;
                    opened.close();
                    return;
                }
                diagnostics?.log('DB_READY', op);
                if (!allowMissing) db = opened;
                opened.onversionchange = () => { opened.close(); if (db === opened) db = null; if (initPromise === pendingRef.p) initPromise = null; };
                opened.onclose = () => { if (db === opened) db = null; if (initPromise === pendingRef.p) initPromise = null; };
                if (allowMissing && !opened.objectStoreNames.contains('state')) {
                    opened.close();
                    resolve(null);
                    return;
                }
                const tx = opened.transaction('state', allowMissing ? 'readonly' : 'readwrite'), store = tx.objectStore('state');
                const get = store.get('worlds');
                const personal = store.get('earth-world');
                const seedReq = store.get('earth-seed');
                const refReq = store.get('earth-reference');
                const snap: IdbBootSnapshot = { worlds: [], earth: null, seed: null, earthRef: null };
                personal.onsuccess = () => { snap.earth = (personal.result as WorldRec | undefined) || null; };
                seedReq.onsuccess = () => {
                    if (seedReq.result == null) {
                        if (!allowMissing) {
                            const created = builtinEarth().newSeed();
                            snap.seed = created;
                            store.add(created, 'earth-seed');
                        }
                    } else {
                        snap.seed = Number(seedReq.result);
                    }
                };
                refReq.onsuccess = () => { snap.earthRef = isBlob(refReq.result) ? refReq.result : null; };
                get.onsuccess = () => { snap.worlds = Array.isArray(get.result) ? userRecords(get.result as WorldRec[]) : []; };
                tx.oncomplete = () => { if (allowMissing) opened.close(); resolve(snap); };
                tx.onerror = () => {
                    diagnostics?.log('DB_READ_FAILED', op, tx.error);
                    if (allowMissing) { opened.close(); resolve(null); }
                    else reject(tx.error || new Error('无法读取世界记录'));
                };
                tx.onabort = () => {
                    if (allowMissing) opened.close();
                    reject(new Error('读取世界记录中断'));
                };
            };
        });
    }

    function init(): Promise<void> {
        if (initPromise)
            return initPromise;
        const ref: { p: Promise<void> | null } = { p: null };
        const repo = G.WorldRepository;
        async function initialize(nativeDetected: boolean) {
            if (nativeDetected && repo) {
                await repo.captureDirectory();
                await repo.assertWritable();
            }
            // 旧库不存在可以首次迁移，读取失败则只允许打开已确认的原生真源。
            let unreadable = false;
            const idbSnap = await openBrowserStore(nativeDetected, ref).catch((error: unknown) => {
                if (!nativeDetected) throw error;
                unreadable = true;
                return null;
            });

            if (nativeDetected && repo) {
                const switched = await repo.ensureNativePrimary({
                    unreadable,
                    worlds: idbSnap?.worlds ?? [],
                    earth: idbSnap?.earth ?? null,
                    earthSeed: idbSnap?.seed ?? null,
                    earthReference: idbSnap?.earthRef ?? null
                });
                await repo.assertWritable();
                if (switched.active && switched.verified) {
                    const [rawWorlds, rawEarth, rawSeed] = await Promise.all([
                        (repo.strictNativeKV ?? repo.nativeGetKV)('world-store', 'worlds'),
                        (repo.strictNativeKV ?? repo.nativeGetKV)('world-store', 'earth-world'),
                        (repo.strictNativeKV ?? repo.nativeGetKV)('world-store', 'earth-seed')
                    ]);
                    const parsedWorlds = parseJson<WorldRec[]>(rawWorlds);
                    const parsedEarth = parseJson<WorldRec>(rawEarth);
                    const parsedSeed = parseJson<number>(rawSeed);
                    if (rawWorlds !== null && !validRows(parsedWorlds)) throw Error('本机世界清单已损坏，已暂停写入');
                    if (rawEarth !== null && (!parsedEarth || typeof parsedEarth !== 'object' || Array.isArray(parsedEarth))) throw Error('个人地球记录损坏');
                    cache = Array.isArray(parsedWorlds) ? userRecords(parsedWorlds) : [];
                    committed = copy(cache);
                    earth = parsedEarth && typeof parsedEarth === 'object' ? parsedEarth : null;
                    if (typeof parsedSeed === 'number' && Number.isFinite(parsedSeed)) {
                        initialSeed = parsedSeed;
                    } else {
                        initialSeed = idbSnap?.seed ?? builtinEarth().newSeed();
                        await repo.assertWritable();
                        const seedOk = await repo.nativePutKV('world-store', 'earth-seed', JSON.stringify(initialSeed));
                        if (!seedOk) console.warn('[WorldStore] 原生地球种子写入失败，本次暂用内存值');
                    }
                    await repo.assertWritable();
                    try { G.localStorage?.setItem(nativeHint, '1'); }
                    catch { /* 存储配额不足不影响已核验的原生存档 */ }
                    useNative = true;
                    initialized = true;
                    return;
                }
            }

            if (usedNative()) throw Error('未能确认原生存档，已暂停使用浏览器备份，请重新打开游戏');
            const fallbackSnap = idbSnap && db ? idbSnap : await openBrowserStore(false, ref);
            if (!fallbackSnap) {
                throw new Error('当前环境不支持 IndexedDB');
            }
            useNative = false;
            earth = fallbackSnap.earth;
            initialSeed = fallbackSnap.seed ?? builtinEarth().newSeed();
            cache = fallbackSnap.worlds;
            committed = copy(cache);
            initialized = true;
        }
        const p = (async () => {
            const nativeDetected = !!(repo && await repo.detectNative());
            if (!nativeDetected && usedNative()) throw Error('原生存储暂不可用，已暂停读取旧备份，请检查服务后重新打开游戏');
            // 在同一把目录锁内读取源库、迁移并初始化缓存，不能在等待锁前取快照。
            if (nativeDetected && repo) return repo.withNativeInitLock(() => initialize(true));
            return initialize(false);
        })();
        ref.p = p;
        p.catch(() => { if (initPromise === p) initPromise = null; });
        initPromise = p;
        return initPromise;
    }

    async function ensureDb(): Promise<IDBDatabase> {
        if (db) return db;
        if (!initialized)
            throw new Error('世界存储尚未初始化');
        await init();
        if (!db)
            throw new Error('世界存储连接已关闭');
        return db;
    }

    function list(): WorldRec[] {
        if (!db && !initialized)
            throw new Error('世界存储尚未初始化');
        const be = builtinEarth();
        return copy([earth || { ...be.record, state: be.state(initialSeed) }, ...cache]);
    }

    function validRows(data: unknown): data is WorldRec[] {
        return Array.isArray(data) && data.every(row => !!row && typeof row === 'object' && typeof row.key === 'string');
    }
    async function nativeRows(repo: WorldRepositoryApi) {
        const raw = await (repo.strictNativeKV ?? repo.nativeGetKV)('world-store', 'worlds');
        if (raw === null && !committed.length) return {raw,rows:[]};
        const rows: unknown = parseJson(raw);
        if (!validRows(rows)) throw Error('读取最新世界清单失败，已停止保存');
        return {raw,rows:userRecords(rows)};
    }
    async function withWorldSnapshot<T>(fn:(list:WorldRec[])=>Promise<T>):Promise<T> {
        await init();
        const repo = G.WorldRepository;
        if (!repo) throw Error('世界存储尚未就绪');
        const run = async () => {
            await repo.assertWritable();
            await writes;
            let rows: unknown, personal: unknown;
            if (useNative) {
                rows = (await nativeRows(repo)).rows;
                const raw = await repo.strictNativeKV('world-store', 'earth-world');
                personal = raw === null ? undefined : JSON.parse(raw);
            } else {
                const active = await ensureDb();
                const tx = active.transaction('state');
                const store = tx.objectStore('state');
                const all = store.get('worlds'), one = store.get('earth-world');
                await new Promise<void>((resolve,reject) => {
                    tx.oncomplete = () => resolve();
                    tx.onabort = () => reject(tx.error);
                });
                rows = all.result ?? [];
                personal = one.result;
            }
            if (!validRows(rows)) throw Error('世界引用不可读');
            if (personal !== undefined) {
                if (!validRows([personal])) throw Error('地球记录不可读');
                rows.unshift(personal as WorldRec);
            }
            await repo.assertWritable();
            return fn(rows);
        };
        return navigator.locks ? navigator.locks.request('planet-storage',{mode:'shared'}, () =>
            navigator.locks.request('planet-world-save',run)) : repo.withStorageLease(run);
    }

    function save(listArg: WorldRec[]): Promise<void> {
        if (!db && !initialized)
            return Promise.reject(new Error('世界存储尚未初始化'));
        if (!Array.isArray(listArg))
            return Promise.reject(new Error('世界记录必须是数组'));
        const prevSnapshot = copy(cache);
        const value = copy(userRecords(listArg)), current = ++revision;
        const delta = computeDelta(prevSnapshot, value);
        cache = value;
        pendingWorldsWrites++;
        const op = writes.then(async (): Promise<WorldRec[]> => {
            if (useNative && G.WorldRepository) {
                const repo = G.WorldRepository;
                const base = new Map<string,string>(committed.map(w=>[recId(w),JSON.stringify(w)]));
                const touched = new Set([...delta.added.map(recId), ...delta.updated.keys(), ...delta.removed]);
                // 独立浏览器不共享 Web Locks。异键并发重读合并，同键变化不能覆盖。
                for (let attempt=0; attempt<2; attempt++) {
                    const {raw,rows} = await nativeRows(repo);
                    const actual = new Map(rows.map(w=>[recId(w),JSON.stringify(w)]));
                    if ([...touched].some(id=>actual.get(id)!==base.get(id))) break;
                    const merged = applyDelta(rows,delta,base);
                    await repo.assertWritable?.();
                    if (await repo.nativePutKV('world-store','worlds',JSON.stringify(merged),raw)) return merged;
                }
                throw Error('存档已被其他窗口修改，请重新打开后再保存');
            }
            const activeDb = await ensureDb();
            await G.WorldRepository?.assertWritable?.();
            return await new Promise<WorldRec[]>((resolve, reject) => {
                const tx = activeDb.transaction('state', 'readwrite');
                const store = tx.objectStore('state');
                const get = store.get('worlds');
                let merged: WorldRec[] = value;
                get.onerror = () => {
                    globalThis.window?.PlanetDiagnostics?.log('DB_READ_FAILED', 0, get.error);
                    reject(get.error || new Error('无法读取最新世界记录'));
                };
                get.onsuccess = () => {
                    const latest = Array.isArray(get.result) ? userRecords(get.result as WorldRec[]) : [];
                    const committedMap = new Map<string, string>(committed.map(w => [recId(w), JSON.stringify(w)]));
                    merged = applyDelta(latest, delta, committedMap);
                    try {
                        const put = store.put(merged, 'worlds');
                        if (put) put.onerror = () => reject(put.error || tx.error || new Error('无法保存世界记录'));
                    } catch (error) {
                        // Preserve synchronous quota errors before IDB reports a generic transaction abort.
                        reject(error);
                        tx.abort();
                    }
                };
                tx.oncomplete = () => resolve(merged);
                tx.onerror = () => reject(tx.error || new Error('无法保存世界记录'));
                tx.onabort = () => {
                    globalThis.window?.PlanetDiagnostics?.log('DB_WRITE_FAILED', 0, tx.error);
                    reject(tx.error || new Error('保存世界记录中断'));
                };
            });
        }).then((merged) => {
            pendingWorldsWrites = Math.max(0, pendingWorldsWrites - 1);
            committed = copy(merged);
            if (current === revision)
                cache = copy(merged);
            broadcast({ type: 'worlds', worlds: merged });
        }, (error: unknown) => {
            pendingWorldsWrites = Math.max(0, pendingWorldsWrites - 1);
            if (current === revision)
                cache = copy(committed);
            throw error;
        });
        writes = op.then(() => { }, () => { });
        return op;
    }

    function saveEarth(rec: WorldRec, archive?: Blob | null): Promise<boolean> {
        if (!db && !initialized)
            return Promise.reject(new Error('世界存储尚未初始化'));
        const value = copy({ ...rec, builtin: true, key: builtinEarth().record.key });
        pendingEarthWrites++;
        const op = writes.then(async (): Promise<boolean> => {
            if (useNative && G.WorldRepository) {
                await G.WorldRepository.assertWritable?.();
                const ok = await G.WorldRepository.nativePutKV('world-store', 'earth-world', JSON.stringify(value));
                if (!ok) throw new Error('无法保存个人地球到原生存储');
                if (isBlob(archive)) {
                    const hash = await digestBlob(archive);
                    const blobOk = await G.WorldRepository.nativePutBlob(hash, archive);
                    if (!blobOk) throw new Error('无法保存个人地球档案块到原生存储');
                    const refOk = await G.WorldRepository.nativePutKV('world-store', 'earth-reference-hash', hash);
                    if (!refOk) throw new Error('无法保存个人地球档案索引到原生存储');
                }
                return true;
            }
            const activeDb = await ensureDb();
            await G.WorldRepository?.assertWritable?.();
            return await new Promise<boolean>((resolve, reject) => {
                const tx = activeDb.transaction('state', 'readwrite');
                tx.objectStore('state').put(value, 'earth-world');
                if (archive) tx.objectStore('state').put(archive, 'earth-reference');
                tx.oncomplete = () => resolve(true);
                tx.onerror = tx.onabort = () => reject(tx.error || new Error('无法保存个人地球'));
            });
        }).then((ok) => {
            pendingEarthWrites = Math.max(0, pendingEarthWrites - 1);
            earth = value;
            broadcast({ type: 'earth', earth: value });
            return ok;
        }, (error: unknown) => {
            pendingEarthWrites = Math.max(0, pendingEarthWrites - 1);
            throw error;
        });
        writes = op.then(() => { }, () => { });
        return op;
    }

    async function earthArchive(blob?: Blob): Promise<unknown> {
        if (useNative && G.WorldRepository) {
            if (isBlob(blob)) {
                const hash = await digestBlob(blob);
                const ok = await G.WorldRepository.nativePutBlob(hash, blob);
                if (!ok) throw new Error('无法写入原生地球档案');
                const refOk = await G.WorldRepository.nativePutKV('world-store', 'earth-reference-hash', hash);
                if (!refOk) throw new Error('无法写入原生地球档案索引');
                return hash;
            }
            const hash = await G.WorldRepository.nativeGetKV('world-store', 'earth-reference-hash');
            if (hash) {
                const nativeBlob = await G.WorldRepository.nativeGetBlob(hash);
                if (nativeBlob) return nativeBlob;
            }
            if (!db) return undefined;
        }
        const activeDb = await ensureDb();
        return await new Promise<unknown>((resolve, reject) => {
            const tx = activeDb.transaction('state', blob ? 'readwrite' : 'readonly');
            const store = tx.objectStore('state');
            const request = blob ? store.put(blob, 'earth-reference') : store.get('earth-reference');
            tx.oncomplete = () => resolve(request.result);
            tx.onerror = tx.onabort = () => reject(tx.error || new Error('无法读写地球档案'));
        });
    }

    // 共享 IndexedDB 打开助手：引擎页其余四处存储（地图资源/文件句柄/创作草稿/照片）共用同一套
    // 打开+缓存+失败重试+版本变更关闭逻辑；库名/版本/store 名由各调用方保留不变（用户数据兼容）。
    const dbCache = new Map<string, Promise<IDBDatabase>>();
    // version 0 只探测当前版本。升级任务单独串行，等待旧连接就绪后按实例释放。
    const upgrading = new Map<string, Promise<IDBDatabase>>();
    function openDb(name: string, version: number, store: string, opts?: WorldStoreOpenOpts): Promise<IDBDatabase> {
        const active = upgrading.get(name);
        if (active)
            return active.then(() => openDb(name, version, store, opts));
        const cached = dbCache.get(name);
        if (!cached)
            return connect(name, version, store, opts);
        if (!version)
            return cached;
        const task = cached.then((db) => {
            if (dbCache.get(name) === cached) {
                if (db.version === undefined || db.version === version)
                    return db;
                if (db.version > version)
                    throw new DOMException('数据库版本已更新，请刷新页面', 'VersionError');
                dbCache.delete(name);
                db.close();
            }
            return connect(name, version, store, opts);
        }).finally(() => {
            if (upgrading.get(name) === task) upgrading.delete(name);
        });
        upgrading.set(name, task);
        return task;
    }
    function connect(name: string, version: number, store: string, opts?: WorldStoreOpenOpts): Promise<IDBDatabase> {
        let pending: Promise<IDBDatabase>;
        pending = new Promise<IDBDatabase>((resolve, reject) => {
            if (!G.indexedDB) {
                reject(new Error('当前环境不支持 IndexedDB'));
                return;
            }
            const request = version ? G.indexedDB.open(name, version) : G.indexedDB.open(name);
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
    async function moveFileHandle(from: string, to: string): Promise<void> {
        if (!from || !to || from === to)
            return;
        const activeDb = await openDb('planet-forge-files', 1, 'h');
        await new Promise<void>((resolve, reject) => {
            const tx = activeDb.transaction('h', 'readwrite'), store = tx.objectStore('h');
            const qf = store.get(from);
            qf.onerror = () => reject(qf.error || new Error('读取文件关联失败'));
            qf.onsuccess = () => {
                const handle: unknown = qf.result;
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

    function isNative(): boolean {
        return useNative;
    }

    G.WorldStore = { init, withWorldSnapshot, list, save, saveEarth, earthArchive, openDb, moveFileHandle, isNative };
})(window);
