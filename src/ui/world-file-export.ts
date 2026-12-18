interface WorldFileInfo { name: string; needsConfirm: boolean; }

/* 世界文件导出协调：先等待真实世界记录并确认本机存档结果，再写文件。
   文件内容写入成功与保存位置关联成功分开报告；本机关联读取/记录失败不伪装成“未关联”或成功。 */
interface WorldExportRecord {
    key: string;
    engineVersion: string;
    rulesVersion: string;
    name?: string;
    state?: { terrainInput?: unknown };
    people?: unknown[];
    markers?: unknown[];
    names?: Record<string, unknown>;
    builtin?: boolean;
    updated?: number;
    ms?: number | null;
    [key: string]: unknown;
}

interface WorldExportFile {
    blob: Blob;
    markers: unknown[];
    names: Record<string, unknown>;
}

interface WorldExportStream {
    write(data: Blob): unknown;
    close(): unknown;
    abort?(reason?: unknown): unknown;
}

interface WorldExportHandle {
    isSameEntry?(other: WorldExportHandle): Promise<boolean>;
    readonly name?: string;
    createWritable(): Promise<WorldExportStream>;
    getFile?(): Promise<File>;
    queryPermission?(descriptor: { mode: 'readwrite' }): Promise<string>;
    requestPermission?(descriptor: { mode: 'readwrite' }): Promise<string>;
}

interface WorldFileDbRequest<T> {
    result: T;
}

interface WorldFileDbStore {
    get<T>(key: string): WorldFileDbRequest<T>;
    put(value: unknown, key: string): WorldFileDbRequest<unknown>;
    delete(key: string): WorldFileDbRequest<unknown>;
}

interface WorldFileTransaction {
    error: unknown;
    oncomplete: (() => void) | null;
    onerror: (() => void) | null;
    onabort: (() => void) | null;
    objectStore(name: string): WorldFileDbStore;
}

interface WorldFileDb {
    transaction(name: string, mode: 'readonly' | 'readwrite'): WorldFileTransaction;
}

interface WorldFileLinks {
    get(key: unknown): Promise<WorldExportHandle | null>;
    set(key: unknown, handle: WorldExportHandle): Promise<void>;
    del(key: unknown, keepLegacy?: boolean): Promise<void>;
    transfer(from: unknown, to: unknown): Promise<void>;
    /** 按世界键读取关联变更代数。 */
    revision?(key?: unknown): number;
}

interface WorldExportDeps {
    appVersion: string;
    lastSaveSucceeded(): unknown;
    isDesktop: boolean;
    canPick(): boolean;
    pickSaveHandle(suggestedName: string): Promise<WorldExportHandle | undefined>;
    encode(record: WorldExportRecord, extra?: unknown): Promise<WorldExportFile>;
    isBuiltinEarth(key: string): boolean;
    links: WorldFileLinks;
    download(blob: Blob, name: string): void;
    toast(message: string, ms: number): void;
    refreshLinks(): void;
    isNativeAndroidDownload(): boolean;
    /** 使用旧位置上一次被记住的句柄前，必须由用户明确确认；未提供时按拒绝自动写回处理。 */
    confirmTarget?(handle: WorldExportHandle): boolean | Promise<boolean>;
    /** 给用户最终下载名的适配层使用；未提供时传 archiveName（已是含唯一后缀的最终文件名）。 */
    downloadArchive?(blob: Blob, name: string): void;
}

interface WorldExportCoordinator {
    exportWorld(source: unknown, mode?: string, extra?: unknown): Promise<boolean>;
    isSaving(): boolean;
    /** 界面据实提示：当前关联是否还需要用户确认才可自动更新；不修改关联，也不代替导出时的最终校验。 */
    requiresConfirmation(linkKey: string, handle: WorldExportHandle): Promise<boolean>;
}

interface WorldExportScope {
    WorldFileExport?: {
        createWorldFileLinks(
            open: () => Promise<WorldFileDb>,
            moveFileHandle?: (from: string, to: string) => Promise<unknown>
        ): WorldFileLinks;
        writeWorldFileHandle(handle: WorldExportHandle, blob: Blob): Promise<void>;
        createWorldExporter(deps: WorldExportDeps): WorldExportCoordinator;
        worldArchiveFilename(name: unknown): string;
        worldFileErrorInfo(error: unknown): { name: string; message: string };
        worldFileKey(recOrKey: unknown, version: string, rulesVersion: string): string;
        renderWorldFileInfo(node: HTMLElement, load: () => Promise<WorldFileInfo>): void;
    };
}

interface Window {
    WorldFileExport?: NonNullable<WorldExportScope['WorldFileExport']>;
}

(function (G: WorldExportScope) {
    'use strict';
    const RULES_VERSION = '';

    const fileInfoRequests = new WeakMap<HTMLElement, number>();
    function renderWorldFileInfo(node: HTMLElement, load: () => Promise<WorldFileInfo>): void {
        const request = (fileInfoRequests.get(node) || 0) + 1;
        fileInfoRequests.set(node, request);
        const update = (text: string, hidden: boolean): void => {
            if (fileInfoRequests.get(node) !== request || node.isConnected === false) return;
            const label = node.querySelector('b');
            if (label) label.textContent = text;
            node.hidden = hidden;
        };
        load().then(info => update(info.name ? info.name + (info.needsConfirm ? '（保存时确认是否更新）' : '') : '', !info.name),
            () => update('无法读取已关联的世界文件信息（保存时需要重新选择位置）', false));
    }

    function worldFileErrorInfo(error: unknown): { name: string; message: string } {
        if (typeof error === 'object' && error !== null) {
            const record = error as { name?: unknown; message?: unknown };
            const name = typeof record.name === 'string' ? record.name : '';
            const message = typeof record.message === 'string' ? record.message : '';
            if (name || message) return { name, message };
        }
        return { name: '', message: String(error) };
    }

    function errorText(error: unknown): string {
        const info = worldFileErrorInfo(error);
        return info.message || info.name || '未知错误';
    }

    function namedError(message: string, name: string): Error {
        const error = new Error(message);
        error.name = name;
        return error;
    }

    // 最终文件名的唯一规则：空白或缺失的名字回退为“世界”；已有标准归档后缀的名字不再叠加；其余只追加一次。
    function worldArchiveFilename(name: unknown): string {
        const base = typeof name === 'string' && name.trim() ? name : '世界';
        return base.endsWith('.planet.zip') ? base : `${base}.planet.zip`;
    }

    function fileHandleKey(recOrKey: unknown, version: string, rulesVersion: string): string {
        if (recOrKey && typeof recOrKey === 'object') {
            const rec = recOrKey as { key?: unknown; engineVersion?: unknown; rulesVersion?: unknown };
            return `${rec.key ?? ''}\0${rec.engineVersion ?? ''}\0${rec.rulesVersion ?? ''}`;
        }
        const s = String(recOrKey ?? '');
        return s.includes('\0') ? s : `${s}\0${version}\0${rulesVersion}`;
    }

    function fileLegacyKey(recOrKey: unknown): string {
        if (recOrKey && typeof recOrKey === 'object') {
            const rec = recOrKey as { key?: unknown };
            return String(rec.key ?? '');
        }
        const s = String(recOrKey ?? '');
        const idx = s.indexOf('\0');
        return idx >= 0 ? s.slice(0, idx) : s;
    }

    function createWorldFileLinks(
        open: () => Promise<WorldFileDb>,
        moveFileHandle?: (from: string, to: string) => Promise<unknown>,
        version: string = '',
        rulesVersion: string = RULES_VERSION
    ): WorldFileLinks {
        let revisionCounter = 0;
        let revisionFloor = 0;
        const revisions = new Map<string, number>();
        const changed = (key: unknown): void => {
            const n = ++revisionCounter;
            if (revisions.size >= 4096) {
                revisions.clear();
                revisionFloor = n;
            }
            revisions.set(fileLegacyKey(key), n);
        };
        const tx = <T>(mode: 'readonly' | 'readwrite', fn: (store: WorldFileDbStore) => WorldFileDbRequest<T>): Promise<T> =>
            open().then(
                (db) =>
                    new Promise<T>((resolve, reject) => {
                        let request: WorldFileDbRequest<T>;
                        let settled = false;
                        const fail = (reason?: unknown): void => {
                            if (settled) return;
                            settled = true;
                            const info = worldFileErrorInfo(reason);
                            reject(new Error('本机世界文件关联数据库操作失败：' + (info.message || info.name || '事务被中断')));
                        };
                        const t = db.transaction('h', mode);
                        try {
                            request = fn(t.objectStore('h'));
                        } catch (error: unknown) {
                            fail(error);
                            return;
                        }
                        t.oncomplete = () => {
                            if (settled) return;
                            settled = true;
                            resolve(request.result);
                        };
                        t.onerror = () => fail(t.error);
                        t.onabort = () => fail(t.error);
                    })
            );
        const move = async (a: string, b: string): Promise<void> => {
            if (moveFileHandle) {
                await moveFileHandle(a, b);
                return;
            }
            const handle = await tx<WorldExportHandle | null>('readonly', (s) => s.get<WorldExportHandle | null>(a));
            if (!handle) return;
            await tx('readwrite', (s) => {
                s.put(handle, b);
                return s.delete(a);
            });
        };
        return {
            revision: (key?: unknown): number => key === undefined ? revisionCounter : (revisions.get(fileLegacyKey(key)) ?? revisionFloor),
            get: async (k: unknown): Promise<WorldExportHandle | null> => {
                const vk = fileHandleKey(k, version, rulesVersion);
                const lk = fileLegacyKey(k);
                const found = await tx<WorldExportHandle | null>('readonly', (s) => s.get<WorldExportHandle | null>(vk));
                if (found) return found;
                if (lk && lk !== vk) {
                    const legacy = await tx<WorldExportHandle | null>('readonly', (s) => s.get<WorldExportHandle | null>(lk));
                    if (legacy) return legacy;
                }
                return null;
            },
            set: async (k: unknown, h: WorldExportHandle): Promise<void> => {
                changed(k);
                await tx('readwrite', (s) => s.put(h, fileHandleKey(k, version, rulesVersion)));
            },
            del: async (k: unknown, keepLegacy?: boolean): Promise<void> => {
                changed(k);
                const vk = fileHandleKey(k, version, rulesVersion);
                const lk = fileLegacyKey(k);
                await tx('readwrite', (s) => s.delete(vk));
                if (!keepLegacy && lk && lk !== vk) await tx('readwrite', (s) => s.delete(lk));
            },
            transfer: async (from: unknown, to: unknown): Promise<void> => {
                changed(from);
                if (fileLegacyKey(from) !== fileLegacyKey(to)) changed(to);
                const fv = fileHandleKey(from, version, rulesVersion);
                const tv = fileHandleKey(to, version, rulesVersion);
                const fl = fileLegacyKey(from);
                const hasVer = await tx<WorldExportHandle | null>('readonly', (s) =>
                    s.get<WorldExportHandle | null>(fv)
                );
                if (hasVer) {
                    await move(fv, tv);
                    return;
                }
                if (fl && fl !== fv) {
                    const hasLegacy = await tx<WorldExportHandle | null>('readonly', (s) =>
                        s.get<WorldExportHandle | null>(fl)
                    );
                    if (hasLegacy) await move(fl, tv);
                }
            },
        };
    }

    async function writeWorldFileHandle(handle: WorldExportHandle, blob: Blob): Promise<void> {
        const mode = { mode: 'readwrite' as const };
        if (typeof handle.queryPermission === 'function') {
            const granted = await handle.queryPermission(mode);
            if (granted !== 'granted') {
                if (typeof handle.requestPermission !== 'function')
                    throw namedError('没有获得写入这个文件的权限（NotAllowedError）', 'NotAllowedError');
                const requested = await handle.requestPermission(mode);
                if (requested !== 'granted')
                    throw namedError(`没有获得写入这个文件的权限（${requested || 'NotAllowedError'}）`, 'NotAllowedError');
            }
        }
        let stream: WorldExportStream | undefined;
        try {
            stream = await handle.createWritable();
            await stream.write(blob);
            await stream.close();
        } catch (error: unknown) {
            if (stream && typeof stream.abort === 'function') {
                try {
                    await stream.abort();
                } catch (abortError: unknown) {
                    // 回收失败不能覆盖主错误，也不能把未写完的内容当成成功。
                    console.warn('世界文件写入失败后回收写入流也失败', abortError);
                }
            }
            throw error;
        }
    }

    function isWorldExportRecord(value: unknown): value is WorldExportRecord {
        if (typeof value !== 'object' || value === null) return false;
        const rec = value as { key?: unknown; engineVersion?: unknown; rulesVersion?: unknown };
        return typeof rec.key === 'string' && typeof rec.engineVersion === 'string' && typeof rec.rulesVersion === 'string';
    }

    function isThenable(value: unknown): value is PromiseLike<unknown> {
        return (
            (typeof value === 'object' || typeof value === 'function') &&
            value !== null &&
            typeof (value as { then?: unknown }).then === 'function'
        );
    }

    function createWorldExporter(deps: WorldExportDeps): WorldExportCoordinator {
        let pendingExports = 0;
        let queue: Promise<void> = Promise.resolve();
        // 只信任本页面会话里由用户亲自选择并成功记住的目标，或旧目标经本次明确确认且写入成功的目标。
        // 旧记录即使仍能从 IndexedDB 读到，也不能仅凭它存在就自动覆盖；刷新/重启后需要重新确认。
        interface TrustedTarget {
            handle: WorldExportHandle;
            name: string;
            revision: number | null;
        }
        const trustedTargets = new Map<string, TrustedTarget>();
        const linksRevision = (key: string): number | null =>
            typeof deps.links.revision === 'function' ? deps.links.revision(key) : null;
        const isTrustedTarget = async (linkKey: string, handle: WorldExportHandle): Promise<boolean> => {
            const entry = trustedTargets.get(linkKey);
            if (!entry || entry.revision !== linksRevision(linkKey)) return false;
            try {
                const same = entry.handle === handle || (await entry.handle.isSameEntry?.(handle)) === true;
                return same && trustedTargets.get(linkKey) === entry && entry.revision === linksRevision(linkKey);
            } catch {
                return false;
            }
        };
        const rememberTarget = (linkKey: string, handle: WorldExportHandle, revision: number | null): void => {
            trustedTargets.set(linkKey, { handle, name: handle.name || '', revision });
        };
        type PreparedSource = { ok: true; value: unknown } | { ok: false; error: unknown };
        const runExport = async (
            source: unknown,
            mode: string | undefined,
            extra: unknown,
            preparedSource?: Promise<PreparedSource>
        ): Promise<boolean> => {
                let record: unknown = source;
                let awaited = false;
                if (preparedSource) {
                    awaited = true;
                    const prepared = await preparedSource;
                    if (!prepared.ok) {
                        deps.toast('世界存档准备失败：' + errorText(prepared.error) + '。已停止导出，未写入或生成世界文件。', 9000);
                        return false;
                    }
                    record = prepared.value;
                } else if (isThenable(source)) {
                    awaited = true;
                    try {
                        record = await source;
                    } catch (error: unknown) {
                        deps.toast('世界存档准备失败：' + errorText(error) + '。已停止导出，未写入或生成世界文件。', 9000);
                        return false;
                    }
                }
                if (record === null || record === undefined) {
                    deps.toast('当前没有可导出的世界。请先打开或推演一个世界。', 7000);
                    return false;
                }
                if (!isWorldExportRecord(record)) {
                    deps.toast('世界记录不完整，无法导出。请重新推演世界后再试。', 8000);
                    return false;
                }
                if (awaited && deps.lastSaveSucceeded() !== true) {
                    deps.toast('世界存档未能保存，已停止导出；未写入或生成世界文件。请检查本机存储空间或权限后重试。', 9000);
                    return false;
                }

                let data: WorldExportFile;
                try {
                    data = await deps.encode(record, extra);
                } catch (error: unknown) {
                    deps.toast(errorText(error), 8000);
                    return false;
                }
                const { blob } = data;
                const markers = Array.isArray(data.markers) ? data.markers : [];
                const names = data.names && typeof data.names === 'object' ? data.names : {};
                const terrainInput = record.state && typeof record.state === 'object' ? record.state.terrainInput : undefined;
                const peopleCount = Array.isArray(record.people) ? record.people.length : 0;
                const what = [
                    '生成设置与种子',
                    terrainInput ? '原始地图' : '',
                    peopleCount ? `${peopleCount} 位人物` : '',
                    Object.keys(names).length ? '改名' : '',
                    markers.length ? `${markers.length} 个标记` : '',
                ]
                    .filter(Boolean)
                    .join('、');
                const tail = deps.isBuiltinEarth(record.key)
                    ? '已包含实测底图。个人档案同时保存推演设置、编辑和标注。'
                    : `记录了${what}；打开时会按同样设置重新推演${record.ms ? `（约 ${Math.max(1, Math.round(record.ms / 1000))} 秒）` : ''}。`;
                const archiveName = worldArchiveFilename(record.name);
                const linkKey = `${record.key}\0${record.engineVersion}\0${record.rulesVersion}`;

                let linked: WorldExportHandle | null = null;
                if (mode !== 'saveAs') {
                    try {
                        linked = await deps.links.get(record);
                    } catch (error: unknown) {
                        // 读不到关联时不能自动写回未知旧文件，也不能假装它从未关联；让用户明确重新选择。
                        deps.toast(
                            `读取世界文件关联失败（${errorText(error)}）。本次不会自动写回旧文件，请重新选择保存位置。`,
                            9000
                        );
                    }
                }
                if (linked) {
                    let confirmedNow = false;
                    const targetName = linked.name || '已关联文件';
                    const previous = trustedTargets.get(linkKey);
                    const revision = linksRevision(linkKey);
                    const trusted = await isTrustedTarget(linkKey, linked);
                    if (revision !== linksRevision(linkKey)) {
                        deps.toast('文件关联已变化，请重新选择保存位置。', 8000);
                        return false;
                    }
                    if (!trusted) {
                        if (previous && previous.handle !== linked && previous.name === linked.name) {
                            deps.toast('同名文件身份已变化或无法核实，本次未写入。请使用“另存为”重新选择文件。', 9000);
                            return false;
                        }
                        if (typeof deps.confirmTarget === 'function') {
                            const revisionBeforeConfirm = linksRevision(linkKey);
                            let allowed = false;
                            try {
                                allowed = (await deps.confirmTarget(linked)) === true;
                            } catch (error: unknown) {
                                deps.toast(
                                    `无法确认是否更新原文件「${targetName}」（${errorText(error)}）。本次未写入或生成世界文件；请保留当前页面，检查权限或存储空间后重试，或另存到新位置。`,
                                    9000
                                );
                                return false;
                            }
                            if (linksRevision(linkKey) !== revisionBeforeConfirm) {
                                deps.toast('保存位置关联已发生变化，本次未写入或生成世界文件；请重试保存并确认当前目标。', 9000);
                                return false;
                            }
                            if (!allowed) {
                                deps.toast(
                                    `已取消更新原文件「${targetName}」，未写入或生成世界文件。如需保留到其他位置，请使用“另存为”。`,
                                    8000
                                );
                                return false;
                            }
                            confirmedNow = true;
                        } else {
                            // 缺少确认能力时旧记录不可信：不自动写回，按首次保存流程让用户重新选择位置。
                            linked = null;
                        }
                    }
                    const consentRevision = linksRevision(linkKey);
                    if (linked) {
                        try {
                            await writeWorldFileHandle(linked, blob);
                            if (confirmedNow && linksRevision(linkKey) === consentRevision)
                                rememberTarget(linkKey, linked, consentRevision);
                            const linkedName = linked.name || '原文件';
                            deps.toast(`已更新世界文件「${linkedName}」（${deps.appVersion}）：${tail}`, 6500);
                            deps.refreshLinks();
                            return true;
                        } catch (error: unknown) {
                            const info = worldFileErrorInfo(error);
                            if (info.name === 'AbortError') return false;
                            // 写入失败后不再把这次确认当作持续有效：下次普通保存必须重新确认或选择位置。
                            trustedTargets.delete(linkKey);
                            deps.toast('原位置写不进去（' + errorText(error) + '），原世界存档仍保留。请重新选择保存位置', 8000);
                        }
                    }
                }
                if (deps.canPick()) {
                    let handle: WorldExportHandle | undefined;
                    try {
                        handle = await deps.pickSaveHandle(archiveName);
                    } catch (error: unknown) {
                        const info = worldFileErrorInfo(error);
                        if (info.name === 'AbortError') return false;
                        if (info.name !== 'SecurityError' && info.name !== 'NotAllowedError') {
                            deps.toast(`选择保存位置失败：${errorText(error)}`, 8000);
                            return false;
                        }
                    }
                    if (handle) {
                        try {
                            await writeWorldFileHandle(handle, blob);
                        } catch (error: unknown) {
                            const info = worldFileErrorInfo(error);
                            if (info.name !== 'AbortError')
                                deps.toast(`世界文件写入失败：${errorText(error)}。原世界存档仍保留。`, 9000);
                            return false;
                        }
                        // 新文件已经写入并关闭。在改绑结果明确前，先撤销这个世界的旧目标信任；
                        // 即使下面 set/del 全部失败，旧目标也不会在没有再次确认的情况下被使用。
                        trustedTargets.delete(linkKey);
                        let linkError: unknown = null;
                        let expectedRevision: number | null = null;
                        try {
                            const setting = deps.links.set(record, handle);
                            expectedRevision = linksRevision(linkKey);
                            await setting;
                            // set 入口会推进一次代数；等待期间若其他页面/流程再次改绑，代数已变，不能把这次旧目标记到新代数下。
                            if (linksRevision(linkKey) === expectedRevision) rememberTarget(linkKey, handle, expectedRevision);
                        } catch (error: unknown) {
                            linkError = error;
                            console.warn('保存世界文件后未能记住位置关联', error);
                            // 尽力删除旧关联，避免后续把它当作当前目标；删除失败或数据库不可写时仍由上面的信任失效兜底。
                            try {
                                if (typeof deps.links.del === 'function') await deps.links.del(record);
                            } catch (revokeError: unknown) {
                                console.warn('新目标已保存但旧文件位置关联未能清除', revokeError);
                            }
                        }
                        deps.refreshLinks();
                        const handleName = handle.name || '所选文件';
                        if (linkError === null) {
                            deps.toast(
                                `已保存到你选的位置「${handleName}」（${deps.appVersion}）：${tail}之后“保存到世界文件”会直接更新这个文件。`,
                                7000
                            );
                        } else {
                            deps.toast(
                                `本次已保存到「${handleName}」（${deps.appVersion}）：文件内容已写入。但未能记住这个保存位置（${errorText(linkError)}）；已暂停更新此前关联的旧文件，下次保存需要重新选择位置。`,
                                9000
                            );
                        }
                        return true;
                    }
                }
                if (typeof deps.downloadArchive === 'function') deps.downloadArchive(blob, archiveName);
                else deps.download(blob, archiveName);
                if (deps.isDesktop) {
                    deps.toast(
                        '世界文件已生成，请在系统保存对话框中确认；最终保存状态会显示在客户端通知栏。',
                        7000
                    );
                    return false;
                }
                if (!deps.isNativeAndroidDownload()) {
                    deps.toast(
                        `这个浏览器不支持自选保存位置，已下载到默认的下载文件夹（${deps.appVersion}）：${tail}`,
                        7000
                    );
                }
                return true;
        };
        const exportWorld = (source: unknown, mode?: string, extra?: unknown): Promise<boolean> => {
            pendingExports++;
            let released = false;
            const release = (): void => {
                if (released) return;
                released = true;
                pendingExports--;
            };
            let preparedSource: Promise<PreparedSource> | undefined;
            try {
                // 立刻接管调用时传入的本机保存结果（包括拒绝），避免它排在慢导出后面时短暂成为未处理的拒绝；
                // 是否允许写入仍严格等前一次的写入/关闭/关联全部落定后才判断。
                if (isThenable(source))
                    preparedSource = Promise.resolve(source).then(
                        (value): PreparedSource => ({ ok: true, value }),
                        (error: unknown): PreparedSource => ({ ok: false, error })
                    );
            } catch (error: unknown) {
                pendingExports--;
                return Promise.reject(error);
            }
            // 入队即置忙（同步计数）。前一次写入/关闭/关联落定后才决定下一次目标，避免后发普通保存抢写旧文件。
            const task = queue.then(() => runExport(source, mode, extra, preparedSource));
            queue = task.then(
                () => undefined,
                () => undefined
            );
            return task.finally(release);
        };
        return {
            exportWorld,
            isSaving: () => pendingExports > 0,
            requiresConfirmation: async (linkKey, handle) => !(await isTrustedTarget(linkKey, handle)),
        };
    }

    G.WorldFileExport = {
        createWorldFileLinks,
        writeWorldFileHandle,
        createWorldExporter,
        worldArchiveFilename,
        worldFileErrorInfo,
        worldFileKey: fileHandleKey,
        renderWorldFileInfo,
    };
})(window);
