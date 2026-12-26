import { zipSync } from 'fflate';
import schema from './diagnostics-schema.json';

type Code = keyof typeof schema.codes;
type Frame = { script: string; line: number; column: number };
type Build = {
    version: string | null;
    engine: string | null;
    rules: string | null;
    build: string | null;
    stamp: string | null;
    commit: string | null;
    buildId: string | null;
    payloadSha256: string | null;
    channel: string;
};
type Row = {
    schemaVersion: 1;
    sessionId: string;
    contextId: string;
    seq: number;
    at: string;
    lastAt: string;
    elapsedMs: number;
    operationId: number;
    module: string;
    code: Code;
    level: string;
    outcome: string;
    count: number;
    errorType?: string;
    errorId?: number;
    causeId?: number;
    frames?: Frame[];
    progress?: number;
    asset?: string;
};
type State = 'visible' | 'hidden' | 'cached' | 'closed';
type Incident = 'interruption' | 'error' | 'manual' | 'none';
interface Session {
    id: string;
    build: Build;
    touched: number;
    state: State;
    active: number;
    dropped: number;
    rows: Row[];
    incident: Incident;
    environment: string;
}
interface Recorder {
    begin(code: Code, error?: unknown): number;
    log(code: Code, op?: number, error?: unknown, progress?: number): void;
    worker(): Recorder;
    show(): void;
    desktop(): void;
    finish(op: number): void;
}
declare global {
    interface Window {
        PlanetDiagnostics?: Recorder;
        PlanetBuild?: Partial<Build>;
    }
}
(function (G: Window) {
    'use strict';
    const scriptSource = document.currentScript instanceof HTMLScriptElement ? document.currentScript.src : '';
    const basePath = (() => {
        try {
            const url = new URL(scriptSource);
            const suffix = 'app/diagnostics.js';
            if (url.origin === location.origin && url.pathname.endsWith('/' + suffix))
                return url.pathname.slice(0, -suffix.length);
        } catch {}
        return '/';
    })();
    const dbName = 'planet-diagnostics-v1';
    const encoder = new TextEncoder();
    const bytes = (v: unknown) => encoder.encode(JSON.stringify(v)).length;
    const now = () => new Date().toISOString();
    const uid = () =>
        Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => n.toString(16).padStart(2, '0')).join('');
    const validId = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{16}$/.test(v);
    const num = (v: unknown): v is number =>
        typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= 2147483647;
    const validDate = (v: string) =>
        typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v) && Number.isFinite(Date.parse(v));
    const known = (value: unknown, re: RegExp) => (typeof value === 'string' && re.test(value) ? value : null);
    const version = /^\d{1,4}(?:\.\d{1,4}){2,3}$/;
    const digest = /^[a-f0-9]{64}$/;
    function build(b: Partial<Build> = {}): Build {
        return {
            version: known(b.version, version),
            engine: known(b.engine, version),
            rules: known(b.rules, /^anchors-\d+\.\d+\.\d+-three-systems$/),
            stamp: known(b.stamp, /^\d{3,9}[a-z][a-z0-9_-]{0,19}$/),
            build: known(b.build, /^\d{3,10}$/),
            commit: known(b.commit, /^[a-f0-9]{40}$/),
            buildId: known(b.buildId, digest),
            payloadSha256: known(b.payloadSha256, digest),
            channel: known(b.channel, /^(desktop-single|desktop-zip|android)$/) || 'web'
        };
    }
    function environment() {
        const ua = navigator.userAgent;
        const os = ua.match(/(Android)[ /]?(\d{1,3})?/) ||
            ua.match(/(iPhone OS)[ /]?(\d{1,3})?/) ||
            ua.match(/(Windows NT|Mac OS X|Linux)[ /]?(\d{1,3})?/);
        const runtime = ua.match(/(Edg)\/(\d{1,3})/) ||
            ua.match(/(Firefox|Chrome)\/(\d{1,3})/) ||
            ua.match(/(Version)\/(\d{1,3})/);
        return (os?.[1] || 'unknown') + (os?.[2] || '') + '/' + (runtime?.[1] || 'unknown') + (runtime?.[2] || '');
    }
    function script(url: unknown) {
        if (typeof url !== 'string' || url.length > 2048) return;
        try {
            const u = new URL(url);
            if (u.origin === location.origin && /^https?:$/.test(u.protocol))
                return schema.scripts.find((s) => u.pathname === basePath + s);
        } catch {}
        return;
    }
    function frames(err: unknown, ev?: ErrorEvent): Frame[] {
        const result: Frame[] = [];
        function add(url: string, line: number, column: number) {
            const name = script(url);
            if (
                name &&
                num(line) &&
                line &&
                num(column) &&
                column &&
                !result.some((f) => f.script === name && f.line === line && f.column === column)
            )
                result.push({ script: name, line, column });
        }
        if (ev) add(ev.filename, ev.lineno, ev.colno);
        const stack = (err as { stack?: unknown } | null)?.stack;
        if (typeof stack === 'string')
            for (const l of stack.slice(0, 8192).split('\n').slice(0, 30)) {
                const m = l.match(/(?:^|\s|\(|@)(https?:\/\/[^\s()]+):(\d+):(\d+)\)?$/);
                if (m) add(m[1], Number(m[2]), Number(m[3]));
                if (result.length >= 5) break;
            }
        return result;
    }
    // Reconstruct persisted data field by field. No spreading or serialising caller objects.
    function clean(r: Row, id: string): Row | null {
        if (
            !r ||
            r.sessionId !== id ||
            !validId(id) ||
            !known(r.contextId, /^(shell|engine|globe|worker)-[a-f0-9]{16}$/) ||
            !num(r.seq) ||
            !num(r.elapsedMs) ||
            !num(r.operationId) ||
            !validDate(r.at) ||
            !validDate(r.lastAt) ||
            !num(r.count) ||
            typeof r.code !== 'string' ||
            !Object.hasOwn(schema.codes, r.code)
        )
            return null;
        const [module, outcome] = schema.codes[r.code];
        const e: Row = {
            schemaVersion: 1,
            sessionId: id,
            contextId: r.contextId,
            seq: r.seq,
            at: r.at,
            lastAt: r.lastAt,
            elapsedMs: r.elapsedMs,
            operationId: r.operationId,
            module,
            code: r.code,
            level: outcome === 'failed' ? 'error' : 'info',
            outcome,
            count: r.count
        };
        if (e.level === 'error') {
            e.errorId = num(r.errorId) ? r.errorId : 0;
            e.errorType = r.errorType && schema.errors.includes(r.errorType) ? r.errorType : 'unknown';
            e.frames = [];
            if (Array.isArray(r.frames))
                for (const f of r.frames.slice(0, 5)) {
                    if (f && schema.scripts.includes(f.script) && num(f.line) && num(f.column))
                        e.frames.push({ script: f.script, line: f.line, column: f.column });
                }
        }
        if (num(r.causeId) && r.operationId) e.causeId = r.causeId;
        if (r.code === 'GENERATION_PROGRESS' && num(r.progress) && r.progress <= 100) e.progress = r.progress;
        if (r.code === 'ASSET_LOAD_FAILED' && r.asset && schema.scripts.includes(r.asset)) e.asset = r.asset;
        return e;
    }
    function safe(s: Session): Session {
        return {
            id: validId(s.id) ? s.id : uid(),
            build: build(s.build),
            touched:
                Number.isSafeInteger(s.touched) && s.touched > 0 && s.touched <= Date.now() + 86400000
                    ? s.touched
                    : Date.now(),
            state: s.state === 'visible' || s.state === 'hidden' || s.state === 'cached' ? s.state : 'closed',
            active: num(s.active) ? s.active : 0,
            incident:
                s.incident === 'interruption' || s.incident === 'error' || s.incident === 'manual'
                    ? s.incident
                    : 'none',
            dropped: num(s.dropped) ? s.dropped : 0,
            environment:
                known(
                    s.environment,
                    /^(Android|Windows NT|Mac OS X|Linux|iPhone OS|unknown)\d{0,3}\/(Edg|Firefox|Chrome|Version|unknown)\d{0,3}$/
                ) || 'unknown',
            rows: s.rows
                .slice(-300)
                .map((r) => clean(r, s.id))
                .filter((r): r is Row => !!r)
        };
    }
    // Same-origin frames only. Allocate a new sequence for every navigation and Worker instance.
    let topRecorder: Recorder | undefined;
    try {
        if (G.top !== G && G.top?.location.origin === location.origin) topRecorder = G.top.PlanetDiagnostics;
    } catch {}
    const kind = location.pathname.endsWith('/globe.html') ? 'globe' : G === G.top ? 'shell' : 'engine';
    interface Shared extends Recorder {
        attach(kind: string): Recorder;
    }
    const current: Session = {
        id: uid(),
        build: build(G.PlanetBuild),
        environment: environment(),
        touched: Date.now(),
        state: document.hidden ? 'hidden' : 'visible',
        active: 0,
        dropped: 0,
        rows: [],
        incident: 'none'
    };
    if ('AndroidDownload' in G) current.build.channel = 'android';
    let operation = 0,
        errors = 0,
        dirty = 0,
        paused = true,
        busy = false,
        opened = false,
        memory = false,
        total = 0;
    const preferenceKey = dbName + '-control';
    type Control = { paused: boolean; epoch: number; clear: boolean };
    let control: Control | undefined;
    function readControl(): Control | undefined {
        try {
            const value = JSON.parse(localStorage.getItem(preferenceKey) || 'null');
            if (value && typeof value.paused === 'boolean' && Number.isSafeInteger(value.epoch) && value.epoch >= 0 && typeof value.clear === 'boolean') return value;
        } catch {}
        return undefined;
    }
    function storeControl(value: Control): boolean {
        try {
            localStorage.setItem(preferenceKey, JSON.stringify(value));
            control = value;
            return true;
        } catch { return false; }
    }
    control = readControl();
    // Recording starts only after the database confirms the persisted preference.
    let consentReady = false;
    let db: IDBDatabase | undefined, channel: BroadcastChannel | undefined;
    let selected: Session | undefined,
        history: Session[] = [];
    const frequencies = new Map<string, Row>();
    // All open views remain interruption evidence; only generation has a progress heartbeat.
    const activeOperations = new Map<number, { code: Code; watch: { lastProgress: number; slow: boolean } | undefined }>();
    function resetWatchdogClocks(at: number) {
        for (const { watch } of activeOperations.values()) if (watch) watch.lastProgress = at;
    }
    const starts = new Set<Code>([
        'GENERATION_STARTED', 'WORLD_SAVE_STARTED', 'IMPORT_STARTED', 'GLOBE_INIT',
        'GLOBE_RUNNING', 'DRAFT_STARTED', 'MAP_LOAD_STARTED', 'IMAGE_EXPORT_STARTED',
        'CITY_STARTED', 'STUDIO_STARTED', 'LIBRARY_STARTED'
    ]);
    const ends: Partial<Record<Code, Code[]>> = {
        GENERATION_STARTED: ['GENERATION_FAILED', 'GENERATION_CANCELLED', 'GENERATION_READY'],
        WORLD_SAVE_STARTED: [],
        IMPORT_STARTED: ['IMPORT_DONE', 'IMPORT_FAILED'],
        GLOBE_INIT: ['GLOBE_READY', 'GLOBE_FAILED'],
        GLOBE_RUNNING: [],
        DRAFT_STARTED: ['DRAFT_SAVED', 'DRAFT_FAILED'],
        MAP_LOAD_STARTED: ['MAP_LOAD_DONE', 'MAP_LOAD_FAILED'],
        IMAGE_EXPORT_STARTED: ['IMAGE_EXPORT_DONE', 'IMAGE_EXPORT_FAILED'],
        CITY_STARTED: ['CITY_DONE', 'CITY_FAILED'],
        STUDIO_STARTED: ['STUDIO_DONE', 'STUDIO_FAILED'],
        LIBRARY_STARTED: ['LIBRARY_DONE', 'LIBRARY_FAILED']
    };
    function finish(op: number) {
        if (!activeOperations.delete(op)) return;
        current.active = Array.from(activeOperations.keys()).at(-1) || 0;
        dirty++;
        schedule();
    }
    function attach(source: string): Recorder {
        const contextId = (['shell', 'engine', 'globe', 'worker'].includes(source) ? source : 'engine') + '-' + uid();
        let seq = 0;
        function log(code: Code, op = 0, err?: unknown, progress?: number) {
            if (
                paused ||
                !consentReady ||
                busy ||
                typeof code !== 'string' ||
                !Object.hasOwn(schema.codes, code) ||
                !num(op) ||
                op > operation
            )
                return;
            const watch = activeOperations.get(op)?.watch;
            if (watch?.slow && (code === 'GENERATION_READY' || code === 'GENERATION_PROGRESS')) {
                watch.slow = false;
                log('STALL_RECOVERED', op);
            }
            busy = true;
            try {
                const [module, outcome] = schema.codes[code],
                    at = now();
                const r: Row = {
                    schemaVersion: 1,
                    sessionId: current.id,
                    contextId,
                    seq: ++seq,
                    at,
                    lastAt: at,
                    elapsedMs: Math.floor(performance.now()),
                    operationId: op,
                    module,
                    code,
                    outcome,
                    level: outcome === 'failed' ? 'error' : 'info',
                    count: 1
                };
                const list = current.rows;
                if (op && ['failed', 'recovered', 'requested'].includes(outcome)) {
                    const cause = list.find((e) => e.operationId === op && e.errorId);
                    if (cause?.errorId) r.causeId = cause.errorId;
                }
                let fingerprint = '';
                if (r.level === 'error') {
                    const ev = err as ErrorEvent | undefined;
                    const original = ev?.type === 'error' && typeof ev.filename === 'string' ? ev.error : err;
                    const name = (original as { name?: unknown } | null)?.name;
                    r.errorType = typeof name === 'string' && schema.errors.includes(name) ? name : 'unknown';
                    r.frames = frames(original, ev?.type === 'error' ? ev : undefined);
                    if (code === 'ASSET_LOAD_FAILED') {
                        const asset = script(err);
                        if (asset) r.asset = asset;
                    }
                    fingerprint = JSON.stringify([contextId, op, code, r.errorType, r.asset, r.frames.slice(0, 3)]);
                    const prior = frequencies.get(fingerprint);
                    if (prior) {
                        prior.lastAt = at;
                        prior.count = Math.min(2147483647, prior.count + 1);
                        dirty++;
                        return;
                    }
                    r.errorId = ++errors;
                }
                if (code === 'GENERATION_PROGRESS' && num(progress) && progress <= 100) r.progress = progress;
                if (bytes(r) > 4096) {
                    current.dropped++;
                    return;
                }
                if (list.length >= 300) {
                    const firstError = list.find((e) => e.level === 'error');
                    const victim = list.findIndex(
                        (e) =>
                            e !== firstError &&
                            !(
                                e.outcome === 'start' &&
                                e.operationId &&
                                (e.operationId === current.active || e.operationId === op)
                            )
                    );
                    const [removed] = list.splice(victim < 0 ? 0 : victim, 1);
                    if (removed.errorId) for (const [k, v] of frequencies) if (v === removed) frequencies.delete(k);
                    current.dropped++;
                }
                if (fingerprint) frequencies.set(fingerprint, r);
                list.push(r);
                if (op && starts.has(code)) {
                    activeOperations.set(op, {
                        code,
                        watch: code === 'GENERATION_STARTED' ? { lastProgress: Date.now(), slow: false } : undefined
                    });
                    current.active = op;
                }
                const activeCode = activeOperations.get(op)?.code;
                if (activeCode && ends[activeCode]?.includes(code)) finish(op);
                if (code === 'GENERATION_PROGRESS' && watch) watch.lastProgress = Date.now();
                if (
                    ['GENERATION_FAILED', 'GENERATION_CANCELLED', 'GENERATION_READY'].includes(code) &&
                    current.active === op
                )
                    finish(op);
                dirty++;
                if (r.level === 'error') {
                    current.incident = 'error';
                    if (
                        [
                            'ENGINE_FAILED',
                            'ENGINE_TIMEOUT',
                            'JOB_FAILED',
                            'WORLD_WRITE_FAILED',
                            'WORLD_LINK_PUT_FAILED',
                            'WORLD_ENCODE_FAILED',
                            'WORLD_LOCAL_FAILED',
                            'IMPORT_FAILED',
                            'GENERATION_FAILED',
                            'DRAFT_FAILED',
                            'ASSET_LOAD_FAILED'
                        ].includes(code)
                    )
                        notify(schema.codes[code][2]);
                }
                if (dirty >= 20 || r.level === 'error' || starts.has(code) || code === 'APP_BOOT')
                    schedule();
            } catch {
                /* Diagnostics never re-enter global error handling. */
            } finally {
                busy = false;
            }
        }
        return {
            begin(code, error) {
                const id = ++operation;
                log(code, id, error);
                return id;
            },
            log,
            finish,
            worker: () => attach('worker'),
            show: () => show(),
            desktop
        };
    }
    const root: Shared = { ...attach(kind), attach };
    const api = topRecorder ? (topRecorder as Shared).attach(kind) : root;
    G.PlanetDiagnostics = api;
    G.addEventListener(
        'error',
        (ev) => {
            if (ev.target === G) api.log('JS_UNCAUGHT', 0, ev);
            else if (
                ev.target instanceof HTMLScriptElement ||
                ev.target instanceof HTMLLinkElement ||
                ev.target instanceof HTMLImageElement
            )
                api.log('ASSET_LOAD_FAILED', 0, ev.target instanceof HTMLLinkElement ? ev.target.href : ev.target.src);
        },
        true
    );
    G.addEventListener('unhandledrejection', (ev) => api.log('PROMISE_UNHANDLED', 0, ev.reason));
    document.addEventListener(
        'click',
        (ev) => {
            const el = ev.target instanceof Element ? ev.target : null;
            if (el?.closest('[data-diagnostics]')) api.show();
            if (el?.closest('[data-diagnostics-export]')) {
                show();
                download();
            }
        },
        true
    );
    if (topRecorder) return;
    async function desktop() {
        if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || paused) return;
        try {
            const res = await fetch('/manifest.json', { cache: 'no-store', redirect: 'error', credentials: 'omit' });
            if (!res.ok) return;
            const m = await res.json();
            if (
                m.app === 'planet-simulation' &&
                m.version === current.build.version &&
                m.build === current.build.build &&
                known(m.payloadSha256, digest) &&
                ['desktop-single', 'desktop-zip'].includes(m.channel)
            ) {
                current.build.channel = m.channel;
                current.build.payloadSha256 = m.payloadSha256;
                dirty++;
            }
        } catch {}
    }

    // The sessions store is a small catalog. A transaction serializes budget decisions across tabs.
    type Header = Omit<Session, 'rows'> & { size: number };
    const stores = ['sessions', 'events', 'settings'];
    const week = 7 * 86400000,
        budget = 5 * 1024 * 1024;
    let scheduled = false,
        writing = false,
        epoch = control?.epoch || 0;
    // A transient per-tab receipt also survives reload if the browser aborted the final IDB transaction.
    let navigationReceipt: string | null = null;
    try {
        navigationReceipt = sessionStorage.getItem(dbName);
        sessionStorage.removeItem(dbName);
    } catch {}
    function schedule() {
        if (scheduled || !db || !opened || paused || writing) return;
        scheduled = true;
        queueMicrotask(() => {
            scheduled = false;
            flush();
        });
    }
    function fallback() {
        if (memory) return;
        api.log('STORAGE_UNAVAILABLE');
        consentReady = false;
        paused = true;
        current.active = 0;
        activeOperations.clear();
        memory = true;
        opened = true;
        db?.close();
        db = undefined;
        refreshStatus();
    }
    function reset() {
        current.rows = [];
        current.incident = 'none';
        current.active = 0;
        activeOperations.clear();
        current.dropped = 0;
        frequencies.clear();
        history = [];
        selected = undefined;
        dirty = 0;
        total = 0;
        document.getElementById('diag-notice')?.remove();
        if (panel?.open) show(safe(current));
    }
    function flush(boot = false, live?: Set<string>) {
        if (!db || writing || (!boot && (!dirty || paused))) return;
        writing = true;
        try {
            const tx = db.transaction(stores, 'readwrite'),
                sessions = tx.objectStore('sessions'),
                events = tx.objectStore('events');
            const settings = tx.objectStore('settings');
            // A pending clear survives storage failures and is applied before history is read.
            const pending = boot ? readControl() : undefined;
            if (pending?.clear) {
                sessions.clear();
                events.clear();
                settings.clear();
                settings.put({ paused: pending.paused, epoch: pending.epoch }, 'preferences');
            }
            const config = settings.get('preferences'),
                ends = settings.getAllKeys(),
                catalog = sessions.getAll();
            const previous: Session[] = [];
            let recovered: Session | undefined;
            const timer = setTimeout(() => {
                try {
                    tx.abort();
                } catch {}
                fallback();
            }, 4000);
            tx.onabort = () => {
                clearTimeout(timer);
                writing = false;
                fallback();
            };
            tx.oncomplete = () => {
                clearTimeout(timer);
                writing = false;
                opened = true;
                if (boot) {
                    consentReady = true;
                    if (!paused) api.log('APP_BOOT');
                    const latest = readControl();
                    if (pending?.clear && latest?.epoch === pending.epoch && latest.clear && latest.paused === pending.paused) {
                        storeControl({ ...pending, clear: false });
                        paused = pending.paused;
                    }
                    history = previous.sort((a, b) => b.touched - a.touched);
                    // A healthy previous run is available on request, not the default feedback target.
                    if (!selected && history[0] && history[0].incident !== 'none' && current.incident === 'none')
                        selected = history[0];
                    if (recovered && !paused) {
                        selected = recovered;
                        notify('上次运行可能意外中断，已保留本机记录', recovered);
                    }
                    if (panel?.open) show();
                }
                refreshStatus();
                if (dirty >= 20) schedule();
            };
            catalog.onsuccess = () => {
                try {
                    const prefs = config.result;
                    if (boot) {
                        const saved = readControl();
                        paused = saved ? saved.paused || saved.clear || prefs?.paused === true : prefs ? prefs.paused === true : false;
                        epoch = saved?.epoch || prefs?.epoch || 0;
                        if (!saved && prefs) storeControl({ paused, epoch, clear: false });
                    } else if (prefs) {
                        const saved = readControl();
                        paused = saved ? saved.paused || saved.clear : prefs.paused === true;
                        if (epoch !== (saved?.epoch || prefs.epoch)) reset();
                        epoch = saved?.epoch || prefs.epoch;
                    }
                    if (boot && paused) reset();
                    const headers: Header[] = catalog.result.filter(
                        (h: Header) => h.id !== current.id || paused || !current.rows.length
                    );
                    const time = Date.now();
                    const closed = new Set(ends.result.filter(validId));
                    for (const id of closed) settings.delete(id);
                    if (!paused && current.rows.length) {
                        current.touched = time;
                        const { rows, ...info } = current;
                        const h = { ...info, size: 0 };
                        h.size = bytes(rows) + bytes(h) + 32;
                        sessions.put(h, h.id);
                        events.put(rows, h.id);
                        headers.push(h);
                    }
                    dirty = 0;
                    headers.sort((a, b) => b.touched - a.touched);
                    let size = 0,
                        kept = 0,
                        faults = 0;
                    for (const h of headers) {
                        if (
                            !validId(h.id) ||
                            !num(h.size) ||
                            h.touched < time - week ||
                            kept >= 10 ||
                            size + h.size > budget
                        ) {
                            sessions.delete(h.id);
                            events.delete(h.id);
                            continue;
                        }
                        size += h.size;
                        kept++;
                        if (h.id === current.id) continue;
                        if (closed.has(h.id) || h.id === navigationReceipt) {
                            h.state = 'closed';
                            sessions.put(h, h.id);
                        }
                        const stale = live ? !live.has(h.id) : time - h.touched > 60000;
                        const found =
                            boot &&
                            !paused &&
                            h.active > 0 &&
                            h.state === 'visible' &&
                            stale &&
                            h.incident !== 'interruption';
                        if (found) {
                            h.incident = 'interruption';
                            h.state = 'closed';
                            sessions.put(h, h.id);
                        }
                        if (h.incident !== 'none' && ++faults + (current.incident === 'none' ? 0 : 1) > 5) {
                            h.incident = 'none';
                            sessions.put(h, h.id);
                        }
                        if (boot && !live?.has(h.id)) {
                            const req = events.get(h.id);
                            req.onsuccess = () => {
                                try {
                                    const snapshot = safe({ ...h, rows: req.result });
                                    previous.push(snapshot);
                                    if (found && !recovered) recovered = snapshot;
                                } catch {}
                            };
                        }
                    }
                    total = size;
                } catch {
                    tx.abort();
                }
            };
        } catch {
            writing = false;
            fallback();
        }
    }
    function preference(clear: boolean) {
        if (!clear && paused && (!db || !consentReady)) {
            message('无法确认持久偏好，记录保持暂停。请恢复存储后重新打开页面。');
            return;
        }
        if (!clear && control?.clear) {
            message('持久历史仍待清空，请在存储恢复后重新打开页面。');
            return;
        }
        if (clear) reset();
        else {
            paused = !paused;
            current.active = 0;
            activeOperations.clear();
        }
        epoch = clear ? Date.now() : epoch;
        const next = { paused, epoch, clear: clear || !!control?.clear };
        const savedControl = storeControl(next);
        if (!savedControl) {
            paused = true;
            if (!db) {
                message(clear ? '持久记录清空失败。已清空本次内存记录。' : '无法保存诊断偏好。记录已暂停。');
                refreshStatus();
                return;
            }
        }
        if (savedControl && !clear && !paused) api.log('APP_BOOT');
        try {
            if (db) {
                const tx = db.transaction(stores, 'readwrite'),
                    settings = tx.objectStore('settings');
                if (!clear && paused) {
                    // Do not report an operation which the player explicitly stopped recording.
                    const sessions = tx.objectStore('sessions');
                    const req = sessions.getAll();
                    req.onsuccess = () => {
                        for (const h of req.result as Header[]) {
                            if (h.active) sessions.put({ ...h, active: 0 }, h.id);
                        }
                    };
                }
                if (clear) {
                    tx.objectStore('sessions').clear();
                    tx.objectStore('events').clear();
                    settings.clear();
                }
                settings.put({ paused, epoch }, 'preferences');
                tx.onabort = () => {
                    fallback();
                    if (clear) message('持久记录清空失败。已清空本次内存记录，下次打开页面时将重试。');
                };
                tx.oncomplete = () => {
                    if (clear && readControl()?.epoch === epoch) storeControl({ paused, epoch, clear: false });
                    channel?.postMessage({ paused, epoch });
                    refreshStatus();
                    if (clear) message('诊断历史与本次记录已清空。');
                    else if (!savedControl) message('本地控制存储不可用，已在诊断库中暂停记录。');
                };
            } else if (clear) {
                message('持久记录尚未清空。已清空本次内存记录，数据库恢复后将重试。');
            }
        } catch {
            fallback();
            if (clear) message('持久记录清空失败。已清空本次内存记录。');
        }
        refreshStatus();
    }
    async function open() {
        G.addEventListener('storage', (ev) => {
            if (ev.key !== preferenceKey) return;
            const saved = readControl();
            control = saved;
            if (!saved) { paused = true; reset(); }
            else {
                if (saved.epoch !== epoch) reset();
                epoch = saved.epoch;
                paused = paused || saved.paused || saved.clear || !consentReady;
                if (paused) { current.active = 0; activeOperations.clear(); }
            }
            refreshStatus();
        });
        try {
            channel = new BroadcastChannel(dbName);
            channel.onmessage = ({ data }) => {
                if (typeof data?.paused !== 'boolean' || !Number.isSafeInteger(data.epoch)) return;
                const saved = readControl();
                paused = data.paused || !consentReady || !saved || saved.paused || saved.clear;
                if (data.epoch !== epoch) {
                    epoch = data.epoch;
                    reset();
                }
                if (paused) { current.active = 0; activeOperations.clear(); }
                refreshStatus();
            };
        } catch {}
        try {
            const lock = dbName + '-';
            let held = false;
            if (navigator.locks)
                void navigator.locks
                    .request(lock + current.id, () => {
                        held = true;
                        return new Promise<void>(() => {});
                    })
                    .catch(() => {});
            const req = indexedDB.open(dbName, 1);
            const timer = setTimeout(fallback, 4000);
            req.onerror = req.onblocked = () => {
                clearTimeout(timer);
                fallback();
            };
            req.onupgradeneeded = () => {
                for (const name of stores) req.result.createObjectStore(name);
            };
            req.onsuccess = async () => {
                if (memory) {
                    req.result.close();
                    return;
                }
                db = req.result;
                db.onversionchange = db.onclose = fallback;
                let live: Set<string> | undefined;
                try {
                    if (navigator.locks) {
                        const snapshot = await navigator.locks.query();
                        if (held && snapshot.held)
                            live = new Set(
                                snapshot.held
                                    .filter((l) => l.name?.startsWith(lock))
                                    .map((l) => l.name!.slice(lock.length))
                            );
                    }
                } catch {}
                clearTimeout(timer);
                flush(true, live);
            };
        } catch {
            fallback();
        }
    }
    let lastTick = Date.now();
    function state(value: State, code: Code) {
        current.state = value;
        lastTick = Date.now();
        resetWatchdogClocks(lastTick);
        api.log(code);
        flush();
    }
    // An unloading document may never get the catalog read callback. Enqueue the
    // navigation receipt directly, before scheduling the best-effort event flush.
    G.addEventListener('pagehide', (e) => {
        if (!paused && db) {
            try {
                sessionStorage.setItem(dbName, current.id);
            } catch {}
            try {
                const tx = db.transaction('settings', 'readwrite');
                tx.objectStore('settings').put(true, current.id);
                tx.commit?.();
            } catch {}
        }
        if (e.persisted) state('cached', 'CACHED');
        else state('closed', 'CLOSED');
    });
    G.addEventListener('pageshow', (e) => {
        if (e.persisted) {
            try {
                sessionStorage.removeItem(dbName);
            } catch {}
            try {
                db?.transaction('settings', 'readwrite').objectStore('settings').delete(current.id);
            } catch {}
            state('visible', 'VISIBLE');
        }
    });
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) state('visible', 'VISIBLE');
        else if (current.state === 'visible') state('hidden', 'HIDDEN');
    });
    G.setInterval(() => {
        const gap = Date.now() - lastTick;
        if (!paused && current.state === 'visible') {
            // Large timer gaps can indicate sleep. Only flag lack of Worker progress
            // while the main thread is regularly ticking, focused and unobstructed.
            const at = Date.now();
            if (gap > 5000 || !document.hasFocus() || document.querySelector('dialog[open]')) resetWatchdogClocks(at);
            else for (const [op, { watch }] of activeOperations) {
                if (watch && !watch.slow && at - watch.lastProgress > 120000) {
                    watch.slow = true;
                    api.log('WORKER_SLOW', op);
                }
            }
            if (Date.now() - current.touched >= 15000) dirty++;
        }
        lastTick = Date.now();
        flush();
    }, 2000);

    function report(source: Session) {
        const s = safe(source),
            b = s.build;
        const lastError = s.rows.reduce<Row | undefined>(
            (latest, r) => (r.level === 'error' && (!latest || r.lastAt >= latest.lastAt) ? r : latest),
            undefined
        );
        const focus =
            s.incident === 'interruption' ? s.active : lastError?.operationId || 0;
        const first = s.rows.find((r) => r.level === 'error' && (focus ? r.operationId === focus : r === lastError));
        const center = s.incident === 'error' && lastError ? Date.parse(lastError.lastAt) : s.touched;
        const rows = s.rows.filter(
            (r) =>
                r === first ||
                (focus && r.operationId === focus) ||
                (Date.parse(r.lastAt) >= center - 120000 && Date.parse(r.at) <= center + 15000)
        );
        const at = new Date(center).toISOString();
        const reportId = s.id.slice(0, 8) + '-' + center.toString(36);
        const manifest = {
            format: 'planet-diagnostics',
            schemaVersion: 1,
            reportId,
            sessionId: s.id,
            at,
            build: b,
            environment: s.environment,
            focus,
            dropped: s.dropped,
            omitted: s.rows.length - rows.length,
            coverage: 'shared-web'
        };
        const related = rows.filter((r) => focus && r.operationId === focus);
        const evidence =
            s.incident === 'interruption'
                ? '疑似异常中断，前台操作未完成，原因未知'
                : s.incident === 'manual'
                  ? '玩家手动反馈，最近操作中的异常与反馈的因果关系尚未确认'
                  : s.incident === 'error'
                    ? '已记录异常，无法据此判断进程退出'
                    : '最近操作';
        const label = (r: Row) => schema.codes[r.code][2];
        const summary = [
            '星球推演 · 本地诊断  ' + reportId,
            at,
            '版本 ' + (b.version || '未知') + ' · ' + b.channel + ' · ' + s.environment,
            '构建 ' + (b.buildId || '未知'),
            evidence,
            first
                ? '首次相关异常  ' + first.code + ' · ' + first.errorType + ' · 同类 ' + first.count + ' 次'
                  + (s.incident === 'manual' ? '，因果关系尚未确认' : '')
                : '未记录到相关异常',
            ...related
                .filter(
                    (r) =>
                        r.outcome === 'recovered' ||
                        ['WORLD_WRITE_CLOSED', 'WORLD_LINK_PUT_FAILED', 'WORLD_DOWNLOAD'].includes(r.code)
                )
                .map(label),
            '最后记录  ' + (rows.length ? label(rows[rows.length - 1]) : '无'),
            '保留 ' + rows.length + ' 条，截断 ' + s.dropped + ' 条，窗口外 ' + manifest.omitted + ' 条。',
            '没有原生退出证据。请另附操作步骤、预期和实际结果，私下发给维护者。',
            '',
            ...rows.slice(-12).map((r) => r.at.slice(11, 19) + '  ' + label(r) + (r.count > 1 ? ' ×' + r.count : ''))
        ].join('\n');
        const lines = (error: boolean) =>
            rows
                .filter((r) => (r.level === 'error') === error)
                .map((r) => JSON.stringify(r))
                .join('\n');
        const incidents = s.incident === 'none' ? [] : [{ kind: s.incident, at, operationId: focus }];
        return {
            reportId,
            summary,
            files: {
                '报告摘要.txt': summary,
                'manifest.json': JSON.stringify(manifest),
                'runtime.jsonl': lines(false),
                'errors.jsonl': lines(true),
                'incidents.json': JSON.stringify(incidents)
            }
        };
    }
    let panel: HTMLDialogElement | undefined;
    let preview: ReturnType<typeof report> | undefined;
    function refreshStatus() {
        if (!panel) return;
        panel.querySelector('#diag-space')!.textContent =
            (paused ? '记录已暂停 · ' : '') +
            (memory
                ? '存储不可用，记录已暂停'
                : opened
                  ? '本机约 ' + (total / 1024).toFixed(1) + ' KiB 逻辑数据 · 最长 7 天'
                  : '正在读取本机记录');
        panel.querySelector('#diag-pause')!.textContent = paused ? '恢复记录' : '暂停记录';
    }
    function message(text: string) {
        if (panel) panel.querySelector('[role=status]')!.textContent = text;
    }
    function download() {
        if (!preview) return;
        try {
            const zip = zipSync(
                Object.fromEntries(Object.entries(preview.files).map(([k, v]) => [k, encoder.encode(v)])),
                { level: 1 }
            );
            const a = document.createElement('a');
            const url = URL.createObjectURL(new Blob([new Uint8Array(zip)], { type: 'application/zip' }));
            a.href = url;
            a.download =
                'planet-diagnostics-' + new Date().toISOString().slice(0, 10) + '-' + preview.reportId + '.zip';
            document.body.append(a);
            try {
                a.click();
                message('已发起下载。若未收到文件，可复制简要报告。');
            } finally {
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 120000);
            }
        } catch {
            message('导出未完成，记录仍保留。请复制简要报告。');
        }
    }
    function show(source?: Session) {
        if (!panel) {
            panel = document.createElement('dialog');
            panel.id = 'diag-panel';
            panel.setAttribute('aria-labelledby', 'diag-title');
            panel.innerHTML =
                '<button id="diag-close" aria-label="关闭">关闭</button><h2 id="diag-title">帮助与反馈</h2>' +
                '<p>只在本机记录版本、操作阶段和错误位置。诊断包不含存档、截图或文件路径，不会自动上传。</p>' +
                '<select aria-label="选择诊断记录"></select><button id="diag-previous">查看上一次运行</button><div><button id="diag-freeze">报告刚刚的问题</button> <button id="diag-export">导出诊断包</button></div>' +
                '<p role="status"></p><details><summary>预览报告摘要</summary><textarea readonly aria-label="报告摘要"></textarea></details>' +
                '<button id="diag-copy">复制简要报告</button><p id="diag-space"></p><button id="diag-pause"></button> <button id="diag-clear">清空诊断记录</button>';
            document.body.append(panel);
            const on = (id: string, fn: () => void) => panel!.querySelector(id)!.addEventListener('click', fn);
            on('#diag-close', () => {
                if (typeof panel?.close === 'function') panel.close();
                else panel?.removeAttribute('open');
            });
            on('#diag-previous', () => {
                if (history[0]) { selected = history[0]; show(selected); }
            });
            on('#diag-freeze', () => {
                selected = safe({ ...current, incident: 'manual', touched: Date.now() });
                show(selected);
                message('已冻结最近操作。请在发包时另附问题描述。');
            });
            on('#diag-copy', async () => {
                try {
                    await navigator.clipboard.writeText(preview!.summary);
                    message('已复制简要报告。');
                } catch {
                    panel!.querySelector('details')!.open = true;
                    panel!.querySelector('textarea')!.select();
                    message('请手动复制选中的摘要。');
                }
            });
            on('#diag-pause', () => preference(false));
            on('#diag-clear', () => {
                if (confirm('仅清空此来源的诊断记录？世界、草稿与游戏设置会保留。')) preference(true);
            });
            on('#diag-export', download);
            panel.querySelector('select')!.onchange = (ev) => {
                const id = (ev.target as HTMLSelectElement).value;
                selected = id === 'current' ? undefined : history.find((s) => s.id === id);
                show(selected || current);
            };
        }
        // Explicit history/recovery/frozen choices win for this view. Opening Help afresh
        // after a current incident should never export a previously selected archive by default.
        const choice = source || (current.incident === 'error' ? current : selected || current);
        panel.querySelector<HTMLButtonElement>('#diag-previous')!.disabled = !history.length;
        const select = panel.querySelector('select')!;
        select.replaceChildren(new Option('本次运行', 'current'));
        for (const h of history)
            select.add(
                new Option(
                    (h.incident === 'interruption' ? '疑似中断' : h.incident === 'error' ? '历史异常' : '历史运行') +
                        ' · ' +
                        new Date(h.touched).toLocaleString(),
                    h.id
                )
            );
        if (choice.incident === 'manual') select.add(new Option('已冻结的现场', choice.id));
        select.value =
            choice === current || (choice.incident !== 'manual' && choice.id === current.id) ? 'current' : choice.id;
        preview = report(choice === current ? { ...current, touched: Date.now() } : choice);
        panel.querySelector('textarea')!.value = preview.summary;
        message('');
        refreshStatus();
        if (!panel.open) {
            if (typeof panel.showModal === 'function') panel.showModal();
            else panel.setAttribute('open', '');
        }
    }
    function notify(text: string, s?: Session) {
        if (!document.body) {
            document.addEventListener(
                'DOMContentLoaded',
                () => {
                    if (!paused) notify(text, s);
                },
                { once: true }
            );
            return;
        }
        const old = document.getElementById('diag-notice');
        if (old && !s) return;
        old?.remove();
        const box = document.createElement('aside');
        box.id = 'diag-notice';
        const send = document.createElement('button'),
            close = document.createElement('button');
        send.textContent = '导出诊断包';
        close.textContent = '关闭';
        send.onclick = () => {
            show(s || current);
            download();
            box.remove();
        };
        close.onclick = () => box.remove();
        box.append(text + ' ', send, close);
        document.body.append(box);
        if (!s) setTimeout(() => box.remove(), 12000);
    }
    void open().catch(fallback);
})(window);
