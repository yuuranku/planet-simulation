// Local, opt-in play trace. All timestamps use the engine's performance clock.
interface Window {
    Studio?: any;
    Creation?: any;
    CreationHumanPreview?: any;
}
(() => {
    'use strict';
    const capacity = 30000;
    const build = 'P3';
    const round = (value: number) => Math.round(value * 10) / 10;
    let active: any = null;
    let host: any = window;
    try {
        if (parent.document) host = parent;
    } catch { /* Standalone cross-origin embed. */ }

    function record(type: any, data: any = {}, time: any = performance.now()) {
        const s = active;
        if (!s) return;
        s.events[s.count++ % capacity] = { at: round(time - s.start), type, ...data };
    }

    function measure(name: any, fn: any) {
        return function (this: any, ...args: any[]) {
            const s = active;
            if (!s) return fn.apply(this, args);
            const start = performance.now();
            function finish() {
                if (s !== active) return;
                const ms = performance.now() - start;
                if (ms >= 4 || !name.startsWith('map.')) record(name, { ms: round(ms) }, start);
            }
            let result: any;
            try {
                result = fn.apply(this, args);
            } catch (error) {
                finish();
                throw error;
            }
            if (result instanceof Promise) result.then(finish, finish);
            else finish();
            return result;
        };
    }
    function begin(name: any) {
        const s = active;
        if (!s) return;
        const start = performance.now();
        return () => {
            if (active === s) record(name, { ms: round(performance.now() - start) }, start);
        };
    }
    (window as any).PlayTrace = { measure, begin };

    function hook(s: any, object: any, key: any, name: any) {
        const original = object?.[key];
        if (typeof original !== 'function') return;
        const wrapped = measure(name, original);
        object[key] = wrapped;
        s.cleanups.push(() => {
            if (object[key] === wrapped) object[key] = original;
        });
    }

    function scene() {
        const studio = window.Studio;
        if (studio?.isOpen) {
            const state = studio._S();
            return { step: state?.step, tool: state?.tool };
        }
        return { topic: (window as any).app?.topic?.() };
    }

    function input(e: any) {
        const s = active;
        if (!s || document.hidden || e.composedPath().includes(s.panel)) return;
        const now = performance.now();
        if (e.type === 'pointermove' || e.type === 'wheel') {
            if (now - s.lastMove[e.type] < 120) return;
            s.lastMove[e.type] = now;
        }
        const target = e.target.closest?.('[data-act],[data-tool],button,canvas,input,select');
        const id = ++s.action;
        const time = e.timeStamp + e.currentTarget.performance.timeOrigin - performance.timeOrigin;
        const data: any = { id, ...scene(), target: target?.tagName, action: target?.dataset.act || target?.dataset.tool,
            queueMs: round(now - time) };
        if (e.type === 'wheel') data.direction = Math.sign(e.deltaY);
        if (e.type === 'pointermove') data.drag = !!e.buttons;
        record(e.type, data, time);
        const visibility = s.visibility;
        requestAnimationFrame(() => {
            if (active === s && visibility === s.visibility && !document.hidden)
                record('nextFrame', { id, ms: round(performance.now() - time) });
        });
    }

    function resetFrame(s: any) {
        s.previous = s.since = 0;
        s.intervals = [];
        s.visibility++;
    }

    function sample() {
        const s = active;
        if (!s) return;
        s.raf = requestAnimationFrame(sample);
        if (document.hidden) return;
        const now = performance.now();
        if (!s.previous) s.since = now;
        else {
            const dt = now - s.previous;
            s.intervals.push(dt);
            if (dt >= 33) record('gap', { ms: round(dt), ...scene() }, s.previous);
        }
        s.previous = now;
        if (now - s.since >= 1000) summarize(s, now);
    }

    function summarize(s: any, now: any) {
        const a = s.intervals;
        if (!a.length) return;
        a.sort((x: any, y: any) => x - y);
        const fps = round(a.length * 1000 / (now - s.since));
        const max = round(a[a.length - 1]);
        const map = (window as any).app?.map;
        record('frames', { ...scene(), fps, max, frames: a.length, windowMs: round(now - s.since),
            p95: round(a[Math.ceil(a.length * .95) - 1]), p99: round(a[Math.ceil(a.length * .99) - 1]),
            level: map?.wantZ, displayedLevel: map?.displayZ, cached: map?.tiles?.size,
            diskHits: map?.diskHits, detailOpaque: map?.detail?.opaque,
            pending: map?.inflight?.size, queued: map?.queue?.length });
        s.label.textContent = build + ' 录制中  ' + fps + ' FPS · 最长 ' + max + ' ms ';
        s.intervals = [];
        s.since = now;
    }

    function observe(s: any, type: any) {
        const source = type === 'long-animation-frame' ? host : window;
        if (!source.PerformanceObserver?.supportedEntryTypes?.includes(type)) return;
        const offset = source.performance.timeOrigin - performance.timeOrigin;
        const collect = (entries: any) => {
            if (active !== s) return;
            for (const e of entries) {
                if (e.startTime + offset < s.start) continue;
                const data: any = { ms: round(e.duration) };
                if (type === 'long-animation-frame') {
                    data.scripts = [...(e.scripts || [])].sort((a, b) => b.duration - a.duration)
                        .slice(0, 4).map(script => ({
                            file: script.sourceURL?.split('?')[0].split('/').pop(),
                            fn: script.sourceFunctionName, offset: script.sourceCharPosition,
                            ms: round(script.duration), layoutMs: round(script.forcedStyleAndLayoutDuration)
                        }));
                }
                if (type === 'event') {
                    if (!['pointerdown','pointerup','click'].includes(e.name)) continue;
                    data.event = e.name;
                    data.queueMs = round(e.processingStart - e.startTime);
                    data.handlerMs = round(e.processingEnd - e.processingStart);
                }
                record(type, data, e.startTime + offset);
            }
        };
        const observer = new source.PerformanceObserver((list: any) => collect(list.getEntries()));
        observer.observe({ type, durationThreshold: 16 });
        s.observed.push(type);
        s.cleanups.push(() => {
            collect(observer.takeRecords());
            observer.disconnect();
        });
    }

    function start() {
        const panel = host.document.createElement('div');
        panel.style.cssText = 'position:fixed;top:8px;right:8px;z-index:2147483647;padding:7px;background:#122531;color:white;font:13px sans-serif;border-radius:6px';
        const label = host.document.createElement('span');
        label.textContent = build + ' 录制中 ';
        panel.append(label);
        for (const [title, action] of [['标记', mark], ['停止并导出', stop]]) {
            const button = host.document.createElement('button');
            button.textContent = title;
            button.style.cssText = 'color:white;background:#285569;border:0;padding:6px;margin-left:6px;cursor:pointer';
            button.onclick = action;
            panel.append(button);
        }
        host.document.body.append(panel);
        const s: any = active = { panel, label, start: performance.now(), date: new Date().toISOString(),
            events: [], count: 0, action: 0, visibility: 0, cleanups: [], observed: [], lastMove: {} };
        resetFrame(s);
        record('start', { width: innerWidth, height: innerHeight, dpr: devicePixelRatio });
        hook(s, (window as any).MapView?.prototype, 'render', 'map.render');
        for (const key of ['buildPaths', 'buildRoadPaths', 'riverPaths', 'drawLabels', 'setData'])
            hook(s, (window as any).MapView?.prototype, key, 'map.' + key);
        for (const key of ['paintLayer', 'regionReady', 'ready', 'addDetails'])
            hook(s, (window as any).app?.map?.detail, key, 'map.detail.' + key);
        for (const key of ['beginLabel','endLabel','fill','lasso','ensureProvinceSeats','snapshotProvinceCities','pack','unpack'])
            hook(s, window.Creation, key, 'creation.' + key);
        hook(s, window.CreationHumanPreview, 'build', 'preview.build');
        hook(s, (window as any).app, 'applyCreationCurrent', 'world.apply');
        for (const type of ['longtask','long-animation-frame','event']) observe(s, type);
        for (const surface of new Set([host, window])) {
            for (const type of ['pointerdown','pointerup','click','pointermove','wheel']) {
                surface.addEventListener(type, input, { capture: true, passive: true });
                s.cleanups.push(() => surface.removeEventListener(type, input, true));
            }
        }
        sample();
    }

    function mark() {
        record('mark', scene());
        active.label.textContent = '已标记 ';
    }

    function detach() {
        const s = active;
        cancelAnimationFrame(s.raf);
        summarize(s, s.previous);
        for (const cleanup of s.cleanups) cleanup();
        s.panel.remove();
        active = null;
        return s;
    }

    function stop() {
        const s = detach();
        const assets: any = {};
        for (const script of document.scripts) {
            if (!script.src) continue;
            const url = new URL(script.src);
            const name: any = url.pathname.split('/').pop();
            if (['map.js', 'main.js', 'creation-studio.js', 'tile-store.js', 'play-trace.js'].includes(name))
                assets[name] = url.searchParams.get('build');
        }
        const report = { version: 1, build, assets, startedUTC: s.date, durationMs: round(performance.now() - s.start),
            observed: s.observed, dropped: Math.max(0, s.count - capacity), events: s.events.sort((a: any,b: any) => a.at - b.at) };
        const link = document.createElement('a');
        link.download = '星球模拟器-性能-' + s.date.replace(/[:.]/g,'-') + '.json';
        link.href = URL.createObjectURL(new Blob([JSON.stringify(report)], { type: 'application/json' }));
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    }

    document.addEventListener('visibilitychange', () => {
        if (!active) return;
        summarize(active, active.previous);
        resetFrame(active);
        record(document.hidden ? 'hidden' : 'visible');
    });

    function shortcut(e: any) {
        if (!e.ctrlKey || !e.shiftKey || e.repeat || !['F8','F9'].includes(e.code)) return;
        e.preventDefault();
        if (e.code === 'F8') active ? stop() : start();
        else if (active) mark();
    }
    window.addEventListener('keydown', shortcut, true);
    if (host !== window) {
        host.addEventListener('keydown', shortcut, true);
        window.addEventListener('pagehide', () => {
            if (active) detach();
            host.removeEventListener('keydown', shortcut, true);
        });
        window.addEventListener('pageshow', (e: PageTransitionEvent) => {
            if (e.persisted) host.addEventListener('keydown', shortcut, true);
        });
    }
})();
