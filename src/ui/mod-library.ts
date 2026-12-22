// 模组库只在导入代码时升级。所有异步摘要计算均在事务外，读写事务内只等待本事务请求。
(function (root: typeof globalThis) {
    'use strict';
    type Item = { id: string; version: string };
    type Ref = Item & { content: string };
    type FileInfo = { digest: string; size: number; path: string };
    type CodePackage = {
        manifest: Item & { schema: 3; replace?: { target: string; baseSha256: string }[] };
        ref: Ref;
        files: FileInfo[];
    };
    type Undo = { input: string; base: string; edits: [number, number, string][] };
    type Profile = { name: string; order: string[]; pins?: Record<string, string> };
    type LibraryState = {
        revision: number;
        current: number;
        profiles: Profile[];
        packages: Item[];
        codePackages?: CodePackage[];
        format?: 2;
    };
    type MountReceipt = {
        platform?: string;
        mountId: string;
        manifestDigest: string;
        packages: Ref[];
        files: FileInfo[];
    };
    type Job = { owner: string; digests: string[]; expires: number };
    type Lease = { mountId: string; expires: number };
    const G = root as typeof globalThis & {
        WorldStore: {
            openDb(
                name: string,
                version: number,
                store: string,
                opts: { blockedMessage: string }
            ): Promise<IDBDatabase>;
        };
    };
    const storeName = 'library';
    const dbName = 'planet-native-mods-1';
    const stale = '组合库已在其他窗口变更，请保留草稿并刷新';
    const invalid = '组合库格式异常，已停止写入，请从备份恢复';
    const key = (m: Item) => m.id + '@' + m.version;
    const digest = (v: string) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);
    let owner: string | undefined;
    function identity() {
        return (owner ??= Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) =>
            n.toString(16).padStart(8, '0')
        ).join(''));
    }
    function check(ok: unknown, message: string): asserts ok {
        if (!ok) throw Error(message);
    }
    function jobKey(id: string) {
        check(typeof id === 'string' && /^[a-zA-Z0-9._-]{1,128}$/.test(id), '任务编号无效');
        return 'job/' + id;
    }
    function request<T>(q: IDBRequest<T>): Promise<T> {
        return new Promise((resolve, reject) => {
            q.onsuccess = () => resolve(q.result);
            q.onerror = () => reject(q.error);
        });
    }
    async function transaction<T>(
        mode: IDBTransactionMode,
        upgrade: boolean,
        work: (s: IDBObjectStore) => Promise<T>
    ): Promise<T> {
        const db = await G.WorldStore.openDb(dbName, upgrade ? 2 : 0, storeName, {
            blockedMessage: '请关闭其他旧版模组窗口后重试'
        });
        check(
            (db.version === 1 || db.version === 2) &&
                (!upgrade || db.version === 2) &&
                db.objectStoreNames.contains(storeName),
            invalid
        );
        const tx = db.transaction(storeName, mode);
        const done = new Promise<void>((resolve, reject) => {
            tx.oncomplete = () => resolve();
            tx.onabort = () => reject(tx.error || Error('组合库写入中断'));
        });
        try {
            const result = await work(tx.objectStore(storeName));
            await done;
            return result;
        } catch (error) {
            try {
                tx.abort();
            } catch {
                /* 配额等异步错误可能已中止事务。 */
            }
            await done.catch(() => undefined);
            throw error;
        }
    }
    const get = async <T>(store: IDBObjectStore, k: string): Promise<T | undefined> => request(store.get(k));
    function validateCode(p: CodePackage) {
        check(
            p?.manifest?.schema === 3 &&
                p.ref &&
                typeof p.ref.id === 'string' &&
                typeof p.ref.version === 'string' &&
                p.ref.id === p.manifest.id &&
                p.ref.version === p.manifest.version &&
                digest(p.ref.content) &&
                Array.isArray(p.files) &&
                p.files.every((f) => digest(f.digest) && Number.isSafeInteger(f.size) && f.size >= 0),
            invalid
        );
    }
    // 保存时依据明确的 id@version 重建 pins。读取时严格比对，绝不以最新版本补齐。
    function validate(state: LibraryState, draft: boolean) {
        check(
            state &&
                Number.isSafeInteger(state.revision) &&
                state.revision >= 0 &&
                Array.isArray(state.profiles) &&
                Number.isInteger(state.current) &&
                state.current >= 0 &&
                state.current < state.profiles.length &&
                Array.isArray(state.packages) &&
                (state.format === undefined || state.format === 2) &&
                (state.codePackages === undefined || Array.isArray(state.codePackages)),
            invalid
        );
        const plain = new Set<string>(),
            plainIds = new Set<string>(),
            code = new Map<string, CodePackage>();
        for (const item of state.packages) {
            check(
                item && typeof item.id === 'string' && typeof item.version === 'string' && !plain.has(key(item)),
                invalid
            );
            plain.add(key(item));
            plainIds.add(item.id);
        }
        for (const p of state.codePackages ?? []) {
            validateCode(p);
            const k = key(p.ref);
            check(!plainIds.has(p.ref.id), k + ' 与声明式包 ID 冲突');
            const old = code.get(k);
            check(!old || (draft && old.ref.content === p.ref.content), k + ' 同版本内容不同或重复');
            if (!old) code.set(k, p);
        }
        if (draft) {
            if (code.size || state.format === 2) {
                state.format = 2;
                state.codePackages = [...code.values()];
            } else delete state.codePackages;
        } else check((state.format === 2) === (state.codePackages !== undefined), invalid);
        const names = new Set<string>();
        for (const profile of state.profiles) {
            check(
                profile &&
                    typeof profile.name === 'string' &&
                    profile.name.trim() &&
                    !names.has(profile.name) &&
                    Array.isArray(profile.order),
                invalid
            );
            names.add(profile.name);
            const pins = new Map<string, string>(),
                ids = new Set<string>();
            for (const k of profile.order) {
                const item = code.get(k);
                check(typeof k === 'string', invalid);
                // 旧版模组库的非当前组合可能缺少依赖或包含同一模组的不同版本，保留原顺序供逐项修复。
                const strict = draft && profile === state.profiles[state.current];
                if (strict) check(item || plain.has(k), '组合缺少模组 ' + k);
                const id = k.split('@')[0];
                if (strict || item) check(!ids.has(id), '同一组合只能启用一个版本 ' + id);
                ids.add(id);
                if (item) pins.set(id, item.ref.content);
            }
            if (draft) {
                if (pins.size) profile.pins = Object.fromEntries(pins);
                else delete profile.pins;
            } else {
                const actual = profile.pins;
                check(
                    (actual === undefined || (actual && typeof actual === 'object' && !Array.isArray(actual))) &&
                        Object.keys(actual ?? {}).length === pins.size,
                    invalid
                );
                for (const [id, content] of pins) check(actual?.[id] === content, id + ' 版本锁与组合不一致');
            }
        }
        return state;
    }
    async function current(store: IDBObjectStore, revision?: number) {
        const data = await get<LibraryState>(store, 'data');
        const state: LibraryState =
            data === undefined
                ? { revision: 0, current: 0, profiles: [{ name: '默认', order: [] }], packages: [] }
                : validate(data, false);
        check(!state.format || store.transaction.db.version === 2, invalid);
        check(revision === undefined || state.revision === revision, stale);
        return state;
    }
    const load = () => transaction('readonly', false, (s) => current(s));
    // 不执行清单校验，只供错误恢复时导出原始元数据。
    const raw = () => transaction('readonly', false, (s) => get<unknown>(s, 'data'));
    const version = () => transaction('readonly', false, async (s) => s.transaction.db.version);
    async function checkVersions(refs: Ref[]) {
        return transaction('readonly', false, async (s) => {
            for (const ref of refs) {
                const hash = await get<string>(s, 'version/' + key(ref));
                check(!hash || hash === ref.content, key(ref) + ' 同版本历史内容不同，请更新版本号');
            }
        });
    }
    async function sha(blob: Blob) {
        const result = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
        return Array.from(new Uint8Array(result), (n) => n.toString(16).padStart(2, '0')).join('');
    }
    async function stage(job: string, hash: string, blob: Blob) {
        const k = jobKey(job);
        check(blob instanceof Blob && digest(hash) && (await sha(blob)) === hash, hash + ' 文件摘要不符');
        // 正常块不改写。若重装前已有同名损坏块，只有重新校验过的同摘要内容可修复。
        const prior = await transaction('readonly', true, (s) => get<Blob>(s, 'blob/' + hash));
        const damaged = prior !== undefined && (!(prior instanceof Blob) || (await sha(prior)) !== hash);
        await transaction('readwrite', true, async (s) => {
            const task = await get<Job>(s, k);
            check(!task || (task.owner === identity() && task.expires > Date.now()), '任务失效或正在其他窗口中使用');
            const digests = task?.digests ?? [];
            if (!digests.includes(hash)) digests.push(hash);
            if (damaged) s.put(blob, 'blob/' + hash);
            else if (!(await request(s.count('blob/' + hash)))) s.add(blob, 'blob/' + hash);
            s.put({ owner: identity(), digests, expires: Date.now() + 3600000 }, k);
        });
    }
    async function abort(job: string) {
        const k = jobKey(job);
        await transaction('readwrite', false, async (s) => {
            const task = await get<Job>(s, k);
            if (task) {
                check(task.owner === identity(), '无法取消其他窗口的任务');
                s.delete(k);
            }
        });
    }
    async function getBlob(hash: string) {
        check(digest(hash), '文件摘要无效');
        const value = await transaction('readonly', false, (s) => get<Blob>(s, 'blob/' + hash));
        check(value instanceof Blob && (await sha(value)) === hash, hash + ' 文件缺失或损坏，请重新安装');
        return value;
    }
    async function finish(
        s: IDBObjectStore,
        job: string | undefined,
        files: FileInfo[],
        known: Set<string>,
        requireTask = false
    ) {
        const task = job === undefined ? undefined : await get<Job>(s, jobKey(job));
        check(!requireTask || task, '任务已取消或未暂存');
        if (task) check(task.owner === identity() && task.expires > Date.now(), '任务失效或已过期');
        const allowed = new Set([...known, ...(task?.digests ?? [])]);
        const checked = new Map<string, number>();
        for (const file of files) {
            const hash = file.digest;
            check(allowed.has(hash), hash + ' 文件尚未暂存或任务已取消');
            if (checked.has(hash)) {
                check(checked.get(hash) === file.size, hash + ' 长度不一致');
                continue;
            }
            const value = await get<Blob>(s, 'blob/' + hash);
            check(value instanceof Blob && value.size === file.size, hash + ' 文件缺失或长度错误');
            checked.set(hash, file.size);
        }
        if (task && job !== undefined) s.delete(jobKey(job));
    }
    const installed = (data: LibraryState) =>
        new Set((data.codePackages ?? []).flatMap((p) => p.files.map((f) => f.digest)));
    // 恢复记录只依赖包内文件及声明原版的摘要对。不同包可共享，最后一个引用释放后才能清理。
    const undoPrefix = 'undo/1/';
    function undoKeys(packages: CodePackage[], keys = new Set<string>()) {
        for (const p of packages) {
            if (!p.manifest.replace?.length) continue;
            const files = new Map(p.files.map((f) => [f.path, f.digest]));
            for (const { target, baseSha256 } of p.manifest.replace) {
                if (!target.endsWith('.js')) continue;
                const input = files.get('override/' + target);
                if (input && digest(baseSha256)) keys.add(input + '/' + baseSha256);
            }
        }
        return keys;
    }
    async function getUndo(input: string, base: string) {
        check(digest(input) && digest(base), '恢复资料摘要无效');
        const value = await transaction('readonly', false, (s) => get<Undo>(s, undoPrefix + input + '/' + base));
        if (value !== undefined) check(value?.input === input && value.base === base, '恢复资料与文件不符');
        return value;
    }
    async function missingUndo(keys: ReadonlySet<string>) {
        if (!keys.size) return new Set<string>();
        return transaction('readonly', false, async (s) => {
            const missing = new Set(keys);
            const queue = keys.values();
            async function scan() {
                for (const pair of queue) {
                    if (await request(s.count(undoPrefix + pair))) missing.delete(pair);
                }
            }
            await Promise.all(Array.from({ length: Math.min(keys.size, 8) }, scan));
            return missing;
        });
    }
    async function commit(
        next: LibraryState,
        revision: number,
        job?: string,
        draftBlocks?: ReadonlyMap<string, Blob>,
        records?: ReadonlyMap<string, Undo>
    ) {
        const copy = validate(structuredClone(next), true);
        check(copy.revision === revision && Number.isSafeInteger(revision + 1), stale);
        // 仅保留新导入且仍在草稿中的文件。在最终事务中批量写入，取消或配额失败不会遗留孤儿块。
        const blocks = new Map<string, Blob>();
        const undo = new Map<string, Undo>();
        if (records?.size) {
            const refs = undoKeys(copy.codePackages ?? []);
            for (const [k, record] of records) {
                if (!refs.has(k)) continue;
                check(k === record.input + '/' + record.base, '恢复资料与文件不符');
                undo.set(k, structuredClone(record));
            }
        }
        if (draftBlocks?.size) {
            const refs = installed(copy);
            for (const [hash, blob] of draftBlocks) {
                if (!refs.has(hash)) continue;
                check(blob instanceof Blob && digest(hash) && (await sha(blob)) === hash, hash + ' 草稿文件摘要不符');
                blocks.set(hash, blob);
            }
            await transaction('readonly', false, (s) => current(s, revision));
        }
        return transaction('readwrite', !!copy.codePackages?.length, async (s) => {
            const old = await current(s, revision);
            if (old.format === 2) {
                copy.format = 2;
                copy.codePackages ??= [];
            }
            const packages = copy.codePackages ?? [];
            const previous = new Map(old.codePackages?.map((p) => [p.ref.content, p]));
            const changed = packages.filter((p) => {
                const before = previous.get(p.ref.content);
                if (!before) return true;
                check(key(before.ref) === key(p.ref), '包摘要与标识不符');
                return JSON.stringify(before.files) !== JSON.stringify(p.files);
            });
            for (const p of changed) {
                const k = 'version/' + key(p.ref);
                const content = await get<string>(s, k);
                check(!content || content === p.ref.content, key(p.ref) + ' 同版本内容不同，请更新版本号');
                if (!content) s.add(p.ref.content, k);
            }
            for (const [hash, blob] of blocks) s.put(blob, 'blob/' + hash);
            for (const [k, record] of undo) s.put(record, undoPrefix + k);
            if (changed.length || job !== undefined) {
                const known = installed(old);
                for (const hash of blocks.keys()) known.add(hash);
                await finish(
                    s,
                    job,
                    changed.flatMap((p) => p.files),
                    known,
                    changed.length > 0 && job !== undefined
                );
            }
            const keep = new Set(packages.map((p) => p.ref.content));
            for (const p of old.codePackages ?? []) if (!keep.has(p.ref.content)) s.put(p, 'archive/' + p.ref.content);
            for (const p of changed) s.delete('archive/' + p.ref.content);
            copy.revision = revision + 1;
            s.put(copy, 'data');
            return copy;
        });
    }
    async function lookupMany(contents: string[]) {
        check(contents.every(digest), '包摘要无效');
        return transaction('readonly', false, async (s) => {
            const data = await current(s);
            const index = new Map(data.codePackages?.map(p => [p.ref.content,p]));
            return Promise.all(contents.map(async content => {
                const p = index.get(content) ?? await get<CodePackage>(s, 'archive/' + content);
                if (p) {
                    validateCode(p);
                    check(p.ref.content === content, invalid);
                }
                return p;
            }));
        });
    }
    async function lookup(content: string) {
        return (await lookupMany([content]))[0];
    }
    async function receipt(mountId: string) {
        check(digest(mountId), '挂载编号无效');
        return transaction('readonly', false, (s) => get<MountReceipt>(s, 'mount/' + mountId));
    }
    async function publish(value: MountReceipt, revision: number, job: string) {
        const copy = structuredClone(value);
        check(Number.isSafeInteger(revision), stale);
        check(
            digest(copy.mountId) &&
                digest(copy.manifestDigest) &&
                Array.isArray(copy.packages) &&
                Array.isArray(copy.files),
            '挂载收据无效'
        );
        await transaction('readwrite', true, async (s) => {
            const data = await current(s, revision);
            const known = new Set<string>();
            for (const ref of copy.packages) {
                const p =
                    data.codePackages?.find((p) => p.ref.content === ref.content) ??
                    (await get<CodePackage>(s, 'archive/' + ref.content));
                check(p && p.ref.content === ref.content && key(p.ref) === key(ref), '挂载缺少模组 ' + key(ref));
                for (const f of p.files) known.add(f.digest);
            }
            const k = 'mount/' + copy.mountId;
            const old = await get<MountReceipt>(s, k);
            check(!old || old.manifestDigest === copy.manifestDigest, '同一挂载的文件摘要不一致');
            if (old) for (const file of old.files) known.add(file.digest);
            await finish(s, job, copy.files, known);
            if (!old) s.add(copy, k);
            // 发布与导航不在同一事务。在 SW 或原生会话接手之前保留收据与关联文件。
            s.put({ mountId: copy.mountId, expires: Date.now() + 120000 }, 'lease/navigation/' + copy.mountId);
        });
    }

    // Android 没有 SW 客户端租约。共享锁由运行中的引擎文档持有，销毁时浏览器自动释放。
    const androidLock = 'planet-native-mods-1/android-session';
    async function holdAndroidSession() {
        const locks = G.navigator?.locks;
        if (!locks) return;
        await new Promise<void>((resolve, reject) => {
            void locks
                .request(androidLock, { mode: 'shared' }, async () => {
                    resolve();
                    await new Promise<void>((release) => {
                        G.addEventListener('pagehide', (event) => {
                            if (!event.persisted) release();
                        });
                    });
                })
                .catch(reject);
        });
    }
    // 预览和确认分别扫描；确认事务独占同一仓库，租约、任务和 data 不会在扫描和删除之间改变。
    async function collect(protectedDigests: string[], confirm: boolean, revision?: number) {
        check(
            typeof confirm === 'boolean' && Array.isArray(protectedDigests) && protectedDigests.every(digest),
            '无法确认世界引用'
        );
        const locks = G.navigator?.locks;
        if (!locks) return scan(protectedDigests, confirm, true, revision);
        return locks.request(androidLock, { mode: 'exclusive', ifAvailable: true }, (lock) =>
            scan(protectedDigests, confirm, !lock, revision)
        );
    }
    async function scan(protectedDigests: string[], confirm: boolean, keepAndroid: boolean, revision?: number) {
        const protect = new Set(protectedDigests);
        return transaction(confirm ? 'readwrite' : 'readonly', false, async (s) => {
            const state = await current(s, revision);
            const live = installed(state);
            const retained = undoKeys(state.codePackages ?? []);
            const mounts = new Set<string>(), pending = new Set<string>();
            const keys = (await request(s.getAllKeys())).filter((k): k is string => typeof k === 'string');
            const expired: string[] = [];
            const now = Date.now();
            for (const k of keys) {
                if (k.startsWith('job/')) {
                    const task = await get<Job>(s, k);
                    check(task && Number.isFinite(task.expires) && Array.isArray(task.digests), invalid);
                    if (task.expires <= now) expired.push(k);
                    else for (const hash of task.digests) {
                        live.add(hash);
                        pending.add(hash);
                    }
                } else if (k.startsWith('lease/client/') || k.startsWith('lease/navigation/')) {
                    const lease = await get<Lease>(s, k);
                    check(lease && digest(lease.mountId) && Number.isFinite(lease.expires), invalid);
                    if (lease.expires <= now) expired.push(k);
                    else mounts.add(lease.mountId);
                }
            }
            for (const k of keys) {
                if (!k.startsWith('mount/')) continue;
                const item = await get<MountReceipt>(s, k);
                check(
                    item && k === 'mount/' + item.mountId && Array.isArray(item.files) && Array.isArray(item.packages),
                    invalid
                );
                if (
                    !(keepAndroid && item.platform === 'android') &&
                    !mounts.has(item.mountId) &&
                    !protect.has(item.mountId)
                )
                    expired.push(k);
                else {
                    for (const file of item.files) live.add(file.digest);
                    for (const ref of item.packages) protect.add(ref.content);
                }
            }
            for (const k of keys) {
                if (!k.startsWith('archive/')) continue;
                if (!protect.has(k.slice(8))) expired.push(k);
                else {
                    const p = await get<CodePackage>(s, k);
                    check(p && k === 'archive/' + p.ref.content, invalid);
                    validateCode(p);
                    undoKeys([p], retained);
                    for (const f of p.files) live.add(f.digest);
                }
            }
            let bytes = 0,
                count = 0,
                undoCount = 0;
            if (confirm) for (const k of expired) s.delete(k);
            for (const k of keys) {
                if (k.startsWith(undoPrefix)) {
                    const pair = k.slice(undoPrefix.length);
                    if (retained.has(pair) || pending.has(pair.slice(0, 64))) continue;
                    undoCount++;
                    if (confirm) s.delete(k);
                    continue;
                }
                if (!k.startsWith('blob/') || live.has(k.slice(5)) || protect.has(k.slice(5))) continue;
                const blob = await get<Blob>(s, k);
                check(blob instanceof Blob, invalid);
                count++;
                bytes += blob.size;
                if (confirm) s.delete(k);
            }
            return { bytes, count, undoCount };
        });
    }
    Object.assign(G, {
        ModLibrary: Object.freeze({
            load,
            raw,
            version,
            checkVersions,
            commit,
            lookup, lookupMany,
            stage,
            abort,
            getBlob,
            getUndo,
            undoKeys,
            missingUndo,
            publish,
            receipt,
            collect,
            holdAndroidSession
        })
    });
})(globalThis);
