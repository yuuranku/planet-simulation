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
}

interface WorldExportCoordinator {
    exportWorld(source: unknown, mode?: string, extra?: unknown): Promise<boolean>;
    isSaving(): boolean;
}

interface WorldExportScope {
    WorldFileExport?: {
        createWorldFileLinks(
            open: () => Promise<WorldFileDb>,
            moveFileHandle?: (from: string, to: string) => Promise<unknown>
        ): WorldFileLinks;
        writeWorldFileHandle(handle: WorldExportHandle, blob: Blob): Promise<void>;
        createWorldExporter(deps: WorldExportDeps): WorldExportCoordinator;
        worldFileErrorInfo(error: unknown): { name: string; message: string };
        worldFileKey(recOrKey: unknown, version: string, rulesVersion: string): string;
    };
}

interface Window {
    WorldFileExport?: NonNullable<WorldExportScope['WorldFileExport']>;
}

(function (G: WorldExportScope) {
    'use strict';
    const RULES_VERSION = '';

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
                await tx('readwrite', (s) => s.put(h, fileHandleKey(k, version, rulesVersion)));
            },
            del: async (k: unknown, keepLegacy?: boolean): Promise<void> => {
                const vk = fileHandleKey(k, version, rulesVersion);
                const lk = fileLegacyKey(k);
                await tx('readwrite', (s) => s.delete(vk));
                if (!keepLegacy && lk && lk !== vk) await tx('readwrite', (s) => s.delete(lk));
            },
            transfer: async (from: unknown, to: unknown): Promise<void> => {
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
        let worldExports = 0;
        const exportWorld = async (source: unknown, mode?: string, extra?: unknown): Promise<boolean> => {
            worldExports++;
            try {
                let record: unknown = source;
                let awaited = false;
                if (isThenable(source)) {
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
                    try {
                        await writeWorldFileHandle(linked, blob);
                        const linkedName = linked.name || '原文件';
                        deps.toast(`已更新世界文件「${linkedName}」（${deps.appVersion}）：${tail}`, 6500);
                        deps.refreshLinks();
                        return true;
                    } catch (error: unknown) {
                        const info = worldFileErrorInfo(error);
                        if (info.name === 'AbortError') return false;
                        deps.toast('原位置写不进去（' + errorText(error) + '），请重新选择保存位置', 8000);
                    }
                }
                if (deps.canPick()) {
                    let handle: WorldExportHandle | undefined;
                    try {
                        handle = await deps.pickSaveHandle(`${record.name || '世界'}.planet.zip`);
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
                        let linkError: unknown = null;
                        try {
                            await deps.links.set(record, handle);
                        } catch (error: unknown) {
                            linkError = error;
                            console.warn('保存世界文件后未能记住位置关联', error);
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
                                `本次已保存到「${handleName}」（${deps.appVersion}）：文件内容已写入。但未能记住这个保存位置（${errorText(linkError)}）；下次保存需要重新选择位置。`,
                                9000
                            );
                        }
                        return true;
                    }
                }
                deps.download(blob, record.name || '世界');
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
            } finally {
                worldExports--;
            }
        };
        return { exportWorld, isSaving: () => worldExports > 0 };
    }

    G.WorldFileExport = { createWorldFileLinks, writeWorldFileHandle, createWorldExporter, worldFileErrorInfo, worldFileKey: fileHandleKey };
})(window);
