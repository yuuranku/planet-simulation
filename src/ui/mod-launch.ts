(function (G: typeof globalThis) {
    'use strict';
    type Ref = { id: string; version: string; content: string };
    type Binding = { codeKey: string; packages: Ref[] };
    type FileRow = { path: string; digest: string; mime: string; size: number; source: 'add' | 'override' | 'wrapped' };
    type Receipt = Binding & {
        mountId: string;
        manifestDigest: string;
        files: FileRow[];
        templateVersion: number;
        platform: string;
        build: string;
    };
    type Catalog = {
        build: string;
        nativePages?: string[];
        files: Record<string, { sha256: string; mime: string; size: number; replaceable: boolean }>;
        entries: Record<string, { path: string; kind: string; offset: number }>;
    };
    type Source = { owner: string; base: string; output: string };
    type Merge = (path: string, original: string, sources: Source[]) => Promise<string>;
    type Undo = { input: string; base: string; edits: [number, number, string][] };
    type Records = ReadonlyMap<string, Undo>;
    type Blocks = ReadonlyMap<string, Blob>;
    type Package = {
        manifest: { replace: readonly { target: string; baseSha256: string }[] };
        files: readonly { path: string; digest: string; size: number }[];
    };
    type Task =
        | { kind: 'capture'; input: string; base: string; current: Uint8Array; modified: Uint8Array }
        | { kind: 'restore'; record: Undo; modified: Uint8Array }
        | {
              kind: 'merge';
              original: string;
              current: Uint8Array;
              sources: (Source & { modified: Uint8Array; undo?: Undo })[];
          };
    type Plan = {
        packages: Ref[];
        targets: { path: string; owner?: string; contributors?: string[]; output: string; original?: string }[];
        entries: { path: string; context: string; owner: string }[];
    };
    const {
        ModOverlay: M,
        ModLibrary: L,
        Config
    } = G as typeof globalThis & {
        ModOverlay: {
            nativeHead(text: string, path: string): string;
            entrySlot(path: string, text: string): string;
            digest(bytes: Uint8Array): Promise<string>;
            hash(v: unknown): Promise<string>;
            plan(
                items: unknown[],
                catalog: Catalog,
                game: string,
                merge: Merge
            ): Promise<{ plan: Plan; codeKey: string }>;
        };
        ModLibrary: {
            stage(job: string, digest: string, b: Blob): Promise<void>;
            getBlob(digest: string): Promise<Blob>;
            getUndo(input: string, base: string): Promise<Undo | undefined>;
            publish(receipt: Receipt, revision: number, job: string): Promise<void>;
            abort(job: string): Promise<void>;
            load(): Promise<{ revision: number }>;
            lookupMany(contents: string[]): Promise<unknown[]>;
        };
        Config: { APP_VERSION: string };
    };
    type Host = Window & {
        AndroidDownload?: unknown;
        __planetModTransfer?: unknown;
        __modCheck?: () => Promise<void>;
        __modNavigate: (mountId: string, context: string, frame?: HTMLIFrameElement, hash?: string) => Promise<void>;
    };
    const host = parent as Host;
    const mounted = /\/__mods\/[0-9a-f]{64}\//.test(host.location.pathname);
    const base = new URL(mounted ? '../../' : './', host.location.href);
    const android = !!host.AndroidDownload;
    const types: Record<string, string> = {
        html: 'text/html',
        js: 'text/javascript',
        css: 'text/css',
        json: 'application/json',
        wasm: 'application/wasm',
        svg: 'image/svg+xml',
        webp: 'image/webp',
        png: 'image/png',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        woff2: 'font/woff2',
        ttf: 'font/ttf',
        zip: 'application/zip',
        md: 'text/markdown',
        txt: 'text/plain'
    };
    const compare = (a: string, b: string) => {
        const x = Array.from(a, (c) => c.codePointAt(0)!),
            y = Array.from(b, (c) => c.codePointAt(0)!);
        for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
        return x.length - y.length;
    };
    const encode = (path: string) => path.split('/').map(encodeURIComponent).join('/');
    const platform = android ? 'android' : 'web';
    async function load(path: string) {
        if (!android) path = path.replace(/(^|\/)index\.html$/, '$1./');
        const response = await fetch(new URL(path, base), { cache: 'no-cache', redirect: 'error' });
        if (!response.ok) throw Error('缺少发布资源 ' + path);
        return response;
    }
    function guardedScripts(urls: string[], mountId: string, context: string) {
        // Ordinary script errors don't stop HTML parsing. Keep a barrier around all author scripts.
        const open =
            '<script>window.__modBoot={count:0,error:"",mountId:"' +
            mountId +
            '",context:"' +
            context +
            '",protocol:2};' +
            'window.__modError=function(e){if(e.target===window||e.target.tagName==="SCRIPT")__modBoot.error=e.filename||e.target.src||"入口异常"};' +
            'addEventListener("error",__modError,true)</script>';
        const tags = urls.map((url) => '<script src="' + url + '" onload="__modBoot.count++"></script>').join('\n');
        const close =
            '<script>removeEventListener("error",__modError,true);' +
            'if(__modBoot.error||__modBoot.count!==' +
            urls.length +
            '||window.PlanetMods?.mountId!==__modBoot.mountId){' +
            'window.stop();document.documentElement.replaceChildren(document.createElement("head"),document.createElement("body"));document.title="模组启动中止";document.body.textContent="模组未能启动。请返回原版，停用最近添加的模组后重试。";const info=document.createElement("details"),label=document.createElement("summary");label.textContent="技术详情";info.append(label,__modBoot.error||"模组未完成初始化");document.body.append(info);' +
            'const back=document.createElement("a");back.textContent=" 返回原版";back.target="_top";back.href=window.AndroidDownload?"planetmods://vanilla":location.pathname.split("/__mods/")[0]+"/";document.documentElement.append(back);' +
            '}else __modBoot.ready=true;</script>';
        return open + tags + close;
    }
    const limit = 512 * 1024;
    const undoLimit = 16 * 1024 * 1024;

    class WorkerFailure extends Error {}
    function captureReply(value: unknown, task: Extract<Task, { kind: 'capture' }>): value is Undo {
        return (
            !!value &&
            typeof value === 'object' &&
            'input' in value &&
            value.input === task.input &&
            'base' in value &&
            value.base === task.base &&
            'edits' in value &&
            Array.isArray(value.edits) &&
            value.edits.length <= 1024 &&
            value.edits.every(
                (edit) =>
                    Array.isArray(edit) &&
                    edit.length === 3 &&
                    Number.isSafeInteger(edit[0]) &&
                    Number.isSafeInteger(edit[1]) &&
                    edit[0] >= 0 &&
                    edit[1] >= 0 &&
                    typeof edit[2] === 'string'
            )
        );
    }
    // Each batch is sequential. The first actual task starts the worker, and no preview keeps it alive.
    async function withWorker<T>(build: string, work: (run: (task: Task) => Promise<Undo | Uint8Array>) => Promise<T>) {
        let worker: Worker | undefined;
        const dropIdleWorker = () => {
            if (!worker) return;
            worker.onmessage = null;
            worker.onerror = null;
            worker.onmessageerror = null;
            worker.terminate();
            worker = undefined;
        };
        const run = (task: Task) =>
            new Promise<Undo | Uint8Array>((ok, fail) => {
                let settled = false;
                const finish = (cb: () => void) => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timer);
                    if (worker) {
                        worker.onmessage = null;
                        worker.onerror = dropIdleWorker;
                        worker.onmessageerror = dropIdleWorker;
                    }
                    cb();
                };
                const stop = () => {
                    if (settled) return;
                    settled = true;
                    clearTimeout(timer);
                    dropIdleWorker();
                    fail(new WorkerFailure('兼容线程未能完成检查，请重试'));
                };
                const timer = setTimeout(stop, 30000);
                try {
                    worker ??= new Worker(
                        new URL('engine/core/mod-compat-worker.js?build=' + encodeURIComponent(build), base)
                    );
                    worker.onmessageerror = worker.onerror = stop;
                    worker.onmessage = ({ data }: MessageEvent<unknown>) => {
                        if (settled) return;
                        clearTimeout(timer);
                        if (!data || typeof data !== 'object' || !('ok' in data)) return stop();
                        if (data.ok === false && 'error' in data && typeof data.error === 'string') {
                            const msg = data.error;
                            return finish(() => fail(Error(msg)));
                        }
                        if (data.ok !== true || !('value' in data)) return stop();
                        const value = data.value;
                        if (task.kind === 'capture') {
                            if (captureReply(value, task)) {
                                return finish(() => ok(value));
                            }
                        } else if (value instanceof Uint8Array && value.length <= limit) {
                            return finish(() => ok(value));
                        }
                        stop();
                    };
                    worker.postMessage(task);
                } catch {
                    stop();
                }
            });
        try {
            return await work(run);
        } finally {
            worker?.terminate();
        }
    }
    async function originalBytes(path: string, file: Catalog['files'][string]) {
        if (!file.replaceable || file.size > limit) throw Error('原版文件不支持自动处理 ' + path);
        const bytes = new Uint8Array(await (await load(encode(path))).arrayBuffer());
        if (bytes.length !== file.size || (await M.digest(bytes)) !== file.sha256)
            throw Error('原版摘要不匹配，请刷新 ' + path);
        return bytes;
    }
    async function modifiedBytes(input: string, blobs?: Blocks) {
        const staged = blobs?.get(input);
        const blob = staged ?? (await L.getBlob(input));
        if (blob.size > limit) throw Error('自动处理仅支持 512 KiB 以内的文件');
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (staged && (await M.digest(bytes)) !== input) throw Error('暂存摘要不匹配 ' + input);
        return bytes;
    }
    async function verifyUndo(items: readonly Package[], blobs: Blocks, records: Records) {
        if (!records.size) return;
        if (records.size > 256) throw Error('恢复资料超过 256 条');
        const sizes = new Map(items.flatMap((p) => p.files.map((f) => [f.digest, f.size] as const)));
        const catalog: Catalog = await (await load('mod-catalog.json')).json();
        await withWorker(catalog.build, async (run) => {
            let total = 0;
            for (const [key, record] of records) {
                const size = sizes.get(record.input);
                if (size === undefined || key !== record.input + '/' + record.base) throw Error('恢复资料与文件不符');
                if (size > limit || (total += size) > undoLimit) throw Error('恢复资料文件超过容量限制');
                await run({ kind: 'restore', record, modified: await modifiedBytes(record.input, blobs) });
            }
        });
    }
    async function collectUndo(
        items: readonly Package[],
        blobs?: Blocks,
        undo?: Records,
        include?: ReadonlySet<string>
    ) {
        const records = new Map<string, Undo>();
        const encoder = new TextEncoder();
        let recordBytes = 2;
        function keep(key: string, record: Undo) {
            const size = encoder.encode(JSON.stringify(record)).length + (records.size ? 1 : 0);
            if (recordBytes + size > undoLimit) throw Error('恢复记录总量超过 16 MiB');
            recordBytes += size;
            records.set(key, record);
        }
        const missing: string[] = [];
        let total = 0;
        const candidates = new Map<string, { paths: string[]; input: string; original: string }>();
        for (const item of items) {
            const files = new Map(item.files.map((f) => [f.path, f]));
            for (const { target: path, baseSha256: original } of item.manifest.replace) {
                if (!path.endsWith('.js')) continue;
                const file = files.get('override/' + path);
                if (!file) throw Error('缺少覆盖文件 ' + path);
                const input = file.digest,
                    key = input + '/' + original;
                if (include && !include.has(key)) continue;
                const shared = candidates.get(key);
                if (shared) {
                    shared.paths.push(path);
                    continue;
                }
                if (file.size > limit || candidates.size >= 256 || total + file.size > undoLimit) {
                    missing.push(path + ' 超过适配资料预算');
                    continue;
                }
                total += file.size;
                candidates.set(key, { paths: [path], input, original });
            }
        }
        if (!candidates.size) return { records, missing };
        let catalog: Catalog;
        try {
            catalog = await (await load('mod-catalog.json')).json();
        } catch (error) {
            missing.push('适配资料未保存 ' + String(error));
            return { records, missing };
        }
        await withWorker(catalog.build, async (run) => {
            for (const [key, { paths, input, original }] of candidates) {
                // Shared edits need one verified original. The first declared path may already have changed.
                const path =
                    paths.find((name) => {
                        const file = catalog.files[name];
                        return file?.replaceable && file.size <= limit && file.sha256 === original;
                    }) ?? paths[0];
                try {
                    const modified = await modifiedBytes(input, blobs);
                    const file = catalog.files[path];
                    const imported = undo?.get(key);
                    let record: Undo | undefined;
                    try {
                        record = imported ?? (await L.getUndo(input, original));
                        if (record !== undefined) {
                            if (record.input !== input || record.base !== original) throw Error('恢复记录摘要不匹配');
                            await run({ kind: 'restore', record, modified });
                        }
                    } catch (error) {
                        // Only local evidence can be rebuilt. Never mask a bad import, stale base or worker outage.
                        if (error instanceof WorkerFailure || imported !== undefined || file?.sha256 !== original)
                            throw error;
                        record = undefined;
                    }
                    if (record) {
                        // A targeted save needs only new or repaired records. Exports need every record.
                        if (!imported && Object.keys(record).length !== 3)
                            keep(key, { input, base: original, edits: record.edits });
                        else if (!include || imported) keep(key, record);
                        continue;
                    }
                    if (file?.sha256 !== original) throw Error('缺少匹配的原版文件 ' + original);
                    const result = await run({
                        kind: 'capture',
                        input,
                        base: original,
                        current: await originalBytes(path, file),
                        modified
                    });
                    if (result instanceof Uint8Array) throw Error('无法生成恢复资料');
                    keep(key, result);
                } catch (error) {
                    if (error instanceof WorkerFailure) {
                        missing.push(path + ' ' + error.message + '。已停止本批升级资料处理。');
                        break;
                    }
                    missing.push(path + ' ' + String(error));
                }
            }
        });
        return { records, missing };
    }
    // Page-local only. Re-read and verify current bytes, package bodies and exact recovery inputs before reuse.
    type Derived = { output: string; blob: Blob };
    let recent = new Map<string, Derived>();
    let sequence = 0;
    async function resolve(items: unknown[], blobs?: Blocks, undo?: Records) {
        const turn = ++sequence;
        const catalog: Catalog = await (await load('mod-catalog.json')).json();
        const derived = new Map<string, Blob>();
        const fresh = new Map<string, Derived>();
        const prior = recent;
        return withWorker(catalog.build, async (run) => {
            const merge: Merge = async (path, original, sources) => {
                const current = await originalBytes(path, catalog.files[path]);
                const inputs = [];
                const keys = [];
                for (const source of sources) {
                    const { output, base: old } = source;
                    const modified = await modifiedBytes(output, blobs);
                    let record: Undo | undefined;
                    if (old !== original) {
                        record = undo?.get(output + '/' + old) ?? (await L.getUndo(output, old));
                        if (!record || record.input !== output || record.base !== old)
                            throw Error(
                                source.owner + ' 缺少原版恢复资料 ' + old + '，请导入带恢复资料的组合备份或更新模组'
                            );
                    }
                    inputs.push({ ...source, modified, ...(record ? { undo: record } : {}) });
                    keys.push([source, record ? await M.hash(record) : null]);
                }
                const key = await M.hash([catalog.build, Config.APP_VERSION, path, original, keys]);
                let result = prior.get(key);
                if (!result) {
                    const value = await run({ kind: 'merge', original, current, sources: inputs });
                    if (!(value instanceof Uint8Array) || value.length > limit) throw Error('兼容结果无效');
                    result = { output: await M.digest(value), blob: new Blob([new Uint8Array(value)]) };
                }
                fresh.set(key, result);
                derived.set(result.output, result.blob);
                return result.output;
            };
            const { plan, codeKey } = await M.plan(items, catalog, Config.APP_VERSION, merge);
            if (turn === sequence) recent = fresh;
            return { catalog, plan, codeKey, derived };
        });
    }
    async function preview(items: unknown[], blobs?: Blocks, undo?: Records) {
        const p = await resolve(items, blobs, undo);
        if (!android && (typeof host.__modCheck !== 'function' || typeof host.__modNavigate !== 'function'))
            throw Error('缺少模组导航服务，请重新构建或修复客户端');
        if (!android && typeof navigator !== 'undefined' && !navigator.serviceWorker)
            throw Error('浏览器未提供挂载服务，请使用本机启动器或 HTTPS');
        return { catalog: p.catalog, plan: p.plan, codeKey: p.codeKey, receipt: await prepare(p, undefined, blobs) };
    }
    async function prepare(
        p: Awaited<ReturnType<typeof resolve>>,
        job?: string,
        blobs?: ReadonlyMap<string, Blob>
    ): Promise<Receipt> {
        const { plan, codeKey, catalog } = p;
        const { build } = catalog,
            templateVersion = 1;
        const mountId = await M.hash([codeKey, build, templateVersion, platform]);
        const table = new Map<string, FileRow>();
        const pending = new Map<string, Promise<Blob>>();
        function checked(hash: string) {
            let task = pending.get(hash);
            if (!task) {
                const staged = p.derived.get(hash) ?? blobs?.get(hash);
                task = staged
                    ? Promise.resolve().then(async () => {
                          if ((await M.digest(new Uint8Array(await staged.arrayBuffer()))) !== hash)
                              throw Error('暂存摘要不匹配 ' + hash);
                          return staged;
                      })
                    : L.getBlob(hash);
                pending.set(hash, task);
            }
            return task;
        }
        let cursor = 0;
        const scan = async () => {
            while (cursor < plan.targets.length) {
                const t = plan.targets[cursor++];
                const data = await checked(t.output);
                const ext = /^[\s\S]+\.([^.]+)$/.exec(t.path.split('/').pop()!)?.[1].toLowerCase() ?? '';
                const mime = t.original
                    ? catalog.files[t.path].mime
                    : Object.hasOwn(types, ext)
                      ? types[ext]
                      : 'application/octet-stream';
                table.set(t.path, {
                    path: t.path,
                    digest: t.output,
                    size: data.size,
                    source: t.original ? 'override' : 'add',
                    mime
                });
            }
        };
        await Promise.all([scan(), scan()]);
        const nativePages = catalog.nativePages ?? [];
        if (android && !nativePages.length) throw Error('原生页面目录已过期，请更新应用');
        const isNativePage = (path: string) => android && nativePages.includes(path);
        // 仅并行读取启用的原版入口（至多七个上下文）。大体积替换文件仍逐份解码、校验和暂存。
        const paths = new Set(plan.entries.map((e) => catalog.entries[e.context].path));
        const originals = new Map<string, Blob>();
        await Promise.all(
            [...paths].map(async (path) => {
                if (table.has(path)) return;
                const response = await load((isNativePage(path) ? '__mods/base/' : '') + path);
                originals.set(path, await response.blob());
            })
        );
        async function wrap(path: string, context?: string, offset = 0) {
            const row = table.get(path);
            const html = path.endsWith('.html');
            const entries = plan.entries.filter((e) => e.context === context);
            const native = isNativePage(path);
            if (!entries.length && !(row && (native || context === 'world'))) return;
            const src = row ? await checked(row.digest) : originals.get(path);
            if (!src) throw Error('缺少发布资源 ' + path);
            const bytes = new Uint8Array(await src.arrayBuffer());
            if (!row && (await M.digest(bytes)) !== catalog.files[path].sha256)
                throw Error('入口已更新，请刷新 ' + path);
            const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
            const original = decoder.decode(bytes);
            let text = original;
            if (entries.length) {
                const urls = ['app/mod-runtime.js', ...entries.map((e) => e.path)].map(
                    (s) => '../'.repeat(path.split('/').length - 1) + encode(s)
                );
                const injection = html
                    ? guardedScripts(urls, mountId, context!)
                    : '\nimportScripts(' + urls.map((url) => JSON.stringify(url)).join(',') + ');\n';
                if (row) {
                    const marker = M.entrySlot(path, original);
                    text = original.replace(marker, () => injection);
                } else {
                    text = decoder.decode(bytes.slice(0, offset)) + injection + decoder.decode(bytes.slice(offset));
                }
            }
            // Append only after the entire synchronous Worker bootstrap, including full replacements.
            if (context === 'world')
                text +=
                    '\n;self.postMessage({type:"planet-mod-world-ready",protocol:2,mount:"' +
                    mountId +
                    '",id:self.name});\n';
            if (native) {
                const head = M.nativeHead(text, path);
                text = head + '<script src="/native-download.js"></script>' + text.slice(head.length);
            }
            const output = new TextEncoder().encode(text),
                digest = await M.digest(output);
            if (job) await L.stage(job, digest, new Blob([output]));
            table.set(path, {
                path,
                digest,
                size: output.length,
                mime: catalog.files[path].mime,
                source: entries.length || context === 'world' ? 'wrapped' : 'override'
            });
        }
        for (const [context, e] of Object.entries(catalog.entries)) await wrap(e.path, context, e.offset);
        if (android)
            for (const path of nativePages)
                if (!Object.values(catalog.entries).some((e) => e.path === path)) await wrap(path);
        const files = Array.from(table.values()).sort((a, b) => compare(a.path, b.path));
        // Wrapped targets were already staged by wrap(). Only publish final, unwrapped derived bytes here.
        if (job)
            for (const file of files) {
                const blob = p.derived.get(file.digest);
                if (blob && file.source === 'override') await L.stage(job, file.digest, blob);
            }
        const body = { codeKey, mountId, build, platform, templateVersion, files, packages: plan.packages };
        const receipt = { ...body, manifestDigest: await M.hash(body) };
        if (files.length > 65536) throw Error('最终文件超过 65536 项');
        if (android) {
            if (files.some((f) => f.size > 64 * 2 ** 20) || files.reduce((n, f) => n + f.size, 0) > 256 * 2 ** 20)
                throw Error('Android 最终资源超出单文件 64 MiB 或总量 256 MiB 限制');
            if (JSON.stringify(plan.entries).length >= 4 * 2 ** 20)
                throw Error('Android 执行入口列表过长，请减少入口或缩短路径');
            const size = new TextEncoder().encode(JSON.stringify(receipt)).length;
            if (size > 4 * 2 ** 20) throw Error('Android 收据大小 ' + size + ' 字节，超过 4 MiB');
        }
        return receipt;
    }
    function transfer(
        receipt: Receipt,
        worldHash: string,
        publish: () => Promise<void>,
        entries: Plan['entries'] = []
    ) {
        return new Promise<void>((resolve, reject) => {
            if (host.__planetModTransfer) throw Error('原生启动正在进行');
            const job = crypto.randomUUID();
            let accepted = false;
            let blob: Promise<Blob> | undefined;
            let state: boolean | string = false,
                done = false,
                last = -1,
                position = 0,
                seq = 0;
            type Chunk = {
                state: string;
                length: number;
                fileIndex: number;
                offset: number;
                data?: string;
                error?: string;
            };
            let chunk: Chunk | undefined;
            let watchdog: number;
            const finish = (message?: string) => {
                if (host.__planetModTransfer !== bridge) return;
                seq++;
                clearTimeout(watchdog);
                blob = undefined;
                chunk = undefined;
                delete host.__planetModTransfer;
                if (message) reject(Error(message));
                else resolve();
            };
            const monitor = (delay: number, message: string) => {
                clearTimeout(watchdog);
                watchdog = window.setTimeout(() => finish(message), delay);
            };
            const cancel = (message: string) => {
                if (done) {
                    // complete 是提交点。已进入事务时不再把结果报告为“已取消”。
                    if (state !== false) finish(typeof state === 'string' ? state : '组合已提交，请重新启动');
                    return false;
                }
                done = true;
                finish(message || '已取消启动');
                return true;
            };
            const next = (fileIndex: number, offset: number) => {
                const file = receipt.files[fileIndex];
                if (
                    !accepted ||
                    done ||
                    host.__planetModTransfer !== bridge ||
                    !Number.isSafeInteger(fileIndex) ||
                    !file ||
                    !Number.isSafeInteger(offset) ||
                    offset < 0 ||
                    offset > file.size ||
                    fileIndex < last ||
                    (fileIndex !== last
                        ? offset !== 0
                        : offset !== position &&
                          (!chunk || chunk.state !== 'ready' || position + chunk.length !== offset))
                )
                    return { state: 'error', error: '传输偏移无效' };
                monitor(90000, '原生传输中断，请重试');
                if (fileIndex !== last) blob = undefined;
                if (fileIndex === last && offset === position && chunk) return chunk;
                last = fileIndex;
                position = offset;
                const request = ++seq;
                const current: Chunk = {
                    fileIndex,
                    offset,
                    state: offset === file.size ? 'eof' : 'pending',
                    length: 0
                };
                chunk = current;
                if (current.state === 'pending')
                    void (blob ??= L.getBlob(file.digest))
                        .then(async (blob) => {
                            const bytes = new Uint8Array(await blob.slice(offset, offset + 65536).arrayBuffer());
                            if (request !== seq) return;
                            let raw = '';
                            for (let i = 0; i < bytes.length; i += 8192)
                                raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
                            current.data = btoa(raw);
                            current.length = bytes.length;
                            current.state = 'ready';
                        })
                        .catch((e) => {
                            current.state = 'error';
                            current.error = String(e);
                        });
                return current;
            };
            const bridge = {
                job,
                accept() {
                    if (host.__planetModTransfer !== bridge || accepted) return null;
                    accepted = true;
                    monitor(240000, '等待原生确认超时，请重试');
                    return job;
                },
                info: () => receipt,
                entries: () => entries,
                worldHash: () => worldHash,
                next,
                cancel,
                committed: () => state,
                complete() {
                    if (!accepted || done || host.__planetModTransfer !== bridge) return false;
                    done = true;
                    seq++;
                    blob = undefined;
                    chunk = undefined;
                    monitor(60000, '原生提交确认超时，请检查组合状态后重试');
                    void publish().then(
                        () => {
                            state = true;
                        },
                        (e) => {
                            state = String(e);
                            monitor(3000, state);
                        }
                    );
                    return true;
                },
                ack() {
                    if (state !== true || host.__planetModTransfer !== bridge) return false;
                    finish();
                    return true;
                }
            };
            host.__planetModTransfer = bridge;
            monitor(15000, '原生端未接收启动请求，请返回原版重试');
            try {
                host.location.href = 'planetmods://launch';
            } catch (error) {
                finish('无法唤醒原生端 ' + String(error));
            }
        });
    }
    function confirmLaunch(receipt: Receipt, plan: Plan) {
        const byPath = new Map(plan.targets.map((t) => [t.path, t]));
        const changes = plan.targets.map((t) =>
            [
                t.contributors ? '自动合成' : t.original ? '替换' : '新增',
                t.contributors?.join(' / ') ?? t.owner,
                t.path,
                'SHA-256',
                t.output
            ].join(' ')
        );
        const entries = plan.entries.map((e) =>
            [e.context, e.owner, e.path, 'SHA-256', byPath.get(e.path)!.output].join(' ')
        );
        const doc = host.document;
        const dialog = doc.createElement('dialog');
        dialog.className = 'mod-launch-review';
        dialog.setAttribute('aria-label', '确认启动代码组合');
        const title = doc.createElement('strong');
        title.textContent = '确认启动代码组合？';
        const warning = doc.createElement('p');
        warning.textContent =
            '脚本可读写本机游戏数据。请核对来源和摘要，仅运行可信代码。' +
            (plan.targets.some((t) => t.contributors) ? '组合含自动合成代码，静态检查无法保证玩法兼容。' : '');
        const details = doc.createElement('textarea');
        details.readOnly = true;
        details.spellcheck = false;
        details.setAttribute('aria-label', '运行身份、入口及文件变化，可全选复制');
        details.value = [
            '构建 ' + receipt.build,
            '组合 ' + receipt.codeKey,
            '挂载 ' + receipt.mountId,
            '收据 SHA-256 ' + receipt.manifestDigest,
            '\n模组及内容摘要',
            ...plan.packages.map((m) => m.id + '@' + m.version + ' ' + m.content),
            '\n脚本入口 · 上下文 / 提供者 / 路径 / 摘要',
            ...(entries.length ? entries : ['无显式入口']),
            '\n文件变化 ' + changes.length + ' 项 · 提供者 / 路径 / 摘要',
            ...changes
        ].join('\n');
        const cancel = doc.createElement('button');
        cancel.textContent = '取消';
        cancel.autofocus = true;
        const accept = doc.createElement('button');
        accept.textContent = android ? '继续原生授权' : '信任并启动';
        dialog.append(title, warning, details, cancel, accept);
        return new Promise<boolean>((resolve) => {
            let approved = false;
            cancel.onclick = () => dialog.close();
            accept.onclick = () => {
                approved = true;
                dialog.close();
            };
            dialog.addEventListener('close', () => {
                dialog.remove();
                resolve(approved);
            });
            doc.body.append(dialog);
            try {
                dialog.showModal();
            } catch (error) {
                dialog.remove();
                throw error;
            }
        });
    }
    let busy = false;
    async function start(items: unknown[], revision: number, expected?: Binding, worldHash = '', cancelMessage = '已保存，未启动') {
        if (busy) throw Error('正在准备组合，请稍候');
        if (mounted) throw Error('请先返回原版再切换组合');
        if (!globalThis.crypto?.randomUUID)
            throw Error('当前环境不能安全启动组合，请使用本机启动器、HTTPS 或更新客户端');
        const job = crypto.randomUUID();
        busy = true;
        try {
            if (!android) {
                if (typeof host.__modCheck !== 'function' || typeof host.__modNavigate !== 'function')
                    throw Error('缺少模组导航服务，请重新构建或修复客户端');
                await host.__modCheck();
            }
            const p = await resolve(items);
            if (
                expected &&
                (expected.packages.length !== p.plan.packages.length ||
                    expected.packages.some(({ id, version, content }, i) => {
                        const r = p.plan.packages[i];
                        return id !== r.id || version !== r.version || content !== r.content;
                    }))
            )
                throw Error('世界要求的组合与本地内容不一致');
            if (expected && p.codeKey !== expected.codeKey)
                throw Error('模组包和顺序相同，但当前游戏生成的组合与原组合不一致，请使用保存世界时的游戏构建和模组组合。');
            const receipt = await prepare(p, job);
            if (!(await confirmLaunch(receipt, p.plan))) throw Error(cancelMessage);
            const publish = () => L.publish(receipt, revision, job);
            if (android) {
                await transfer(receipt, worldHash, publish, p.plan.entries);
                return;
            }
            await publish();
            await host.__modNavigate(receipt.mountId, 'shell', undefined, worldHash);
        } catch (e) {
            await L.abort(job).catch(() => {});
            throw e;
        } finally {
            busy = false;
        }
    }
    async function restore(binding: Binding, worldHash = '') {
        const { revision } = await L.load();
        const items = await L.lookupMany(binding.packages.map((ref) => ref.content));
        binding.packages.forEach((ref, i) => {
            if (!items[i]) throw Error('缺少 ' + ref.id + '@' + ref.version + ' ' + ref.content);
        });
        return start(items, revision, binding, worldHash, '已取消启动代码组合');
    }
    Object.assign(G, { ModLaunch: Object.freeze({ preview, start, restore, collectUndo, verifyUndo }) });
})(globalThis);
