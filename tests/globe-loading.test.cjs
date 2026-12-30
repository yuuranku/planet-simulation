'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { buildSync } = require('esbuild');

// 运行实际入口、天体与专题加载代码。只替换浏览器 DOM、GPU 和网络，保留 Three.js 的场景、材质与纹理。
const root = path.join(__dirname, '..');
const entry = buildSync({
    entryPoints: [path.join(root, 'src/globe/entry.js')],
    external: ['three'],
    bundle: true,
    format: 'cjs',
    write: false
}).outputFiles[0].text;
const magic = fs.readFileSync(path.join(root, 'site/engine/globe/globe-magic.js'), 'utf8');
const nextTask = () => new Promise((resolve) => setImmediate(resolve));

function bitmap() {
    return {
        width: 8,
        height: 4,
        closed: false,
        close() {
            this.closed = true;
        }
    };
}

async function globe(withMagic = false) {
    const THREE = await import('three');
    const nodes = new Map(),
        responses = [],
        requests = new Map(),
        renders = [],
        sizes = [];
    const timers = new Set();
    class Element extends EventTarget {
        dataset = {};
        options = [{}, {}, {}, {}];
        value = '';
        parentElement = { after() {} };
        clientHeight = 400;
        getBoundingClientRect() {
            return { width: 800, height: this.clientHeight };
        }
        children = [];
        appendChild(child) {
            this.children.push(child);
        }
        remove() {}
        append(child) {
            this.children.push(child);
        }
        setAttribute(key, value) {
            this[key] = value;
        }
        querySelector(key) {
            return get(key);
        }
        replaceChildren(first) {
            this.value = first?.value ?? '';
        }
        getContext() {
            return {
                drawImage() {},
                getImageData: () => ({ data: new Uint8ClampedArray(8 * 4 * 4) }),
                createRadialGradient: () => ({ addColorStop() {} }),
                fillRect() {}
            };
        }
    }
    const get = (id) => {
        if (!nodes.has(id)) nodes.set(id, new Element());
        return nodes.get(id);
    };
    const document = Object.assign(new EventTarget(), {
        hidden: true,
        getElementById: get,
        querySelector: get,
        createElement: () => new Element()
    });
    const parent = {
        postMessage(message) {
            responses.push(structuredClone(message));
        },
        app: {
            globeTheme(key, options, { signal, view }) {
                return new Promise((resolve) => renders.push({ key, signal, view, options, resolve }));
            }
        }
    };
    class WebGLRenderer {
        domElement = new Element();
        capabilities = { maxTextureSize: 4096, getMaxAnisotropy: () => 1 };
        setDrawingBufferSize(...args) {
            sizes.push(args);
        }
        dispose() {}
    }
    class OrbitControls extends EventTarget {
        target = new THREE.Vector3();
        update() {}
        dispose() {}
    }
    const events = new EventTarget();
    const location = { origin: 'http://127.0.0.1' };
    const scope = vm.createContext({
        document,
        parent,
        location,
        Event,
        TextEncoder,
        AbortController,
        structuredClone,
        navigator: {},
        addEventListener: events.addEventListener.bind(events),
        removeEventListener: events.removeEventListener.bind(events),
        setTimeout(fn) {
            timers.add(fn);
            return fn;
        },
        clearTimeout(fn) {
            timers.delete(fn);
        },
        require: (name) => (name === 'three' ? { ...THREE, WebGLRenderer } : { OrbitControls }),
        Option: class {
            constructor(label, value) {
                this.value = value;
            }
        },
        ResizeObserver: class {
            observe() {}
            disconnect() {}
        },
        fetch(url, { signal }) {
            return new Promise((resolve, reject) => {
                requests.set(url, { signal, resolve });
                signal.addEventListener('abort', () => reject(signal.reason));
            });
        }
    });
    scope.window = scope;
    vm.runInContext(magic, scope);
    vm.runInContext(entry, scope);
    const send = (data) =>
        events.dispatchEvent(Object.assign(new Event('message'), { source: parent, origin: location.origin, data }));
    const hide = (persisted) => events.dispatchEvent(Object.assign(new Event('pagehide'), { persisted }));
    const world = {
        type: 'globe-world',
        cfg: { seed: 42, radius: 6371, yearDays: 365, day: 24, tilt: 24, moons: 'one' },
        themes: { ocean: { label: '海洋', view: { season: 0 }, viewKey: 's0' } },
        albedo: bitmap(),
        water: bitmap(),
        relief: bitmap()
    };
    if (withMagic) {
        world.magic = { mode: 'total', season: 0, theme: 'magic', schools: [] };
        world.themes.magic = { label: '魔法之风' };
    }
    send(world);
    return { get, send, hide, world, requests, responses, renders, sizes, timers };
}

test('球体首帧不等待云图或天体清单，清单 HTTP 失败保留主场景，实际离开时取消余下下载', async () => {
    const { get, world, requests, responses, sizes, hide } = await globe();
    await nextTask();
    assert.deepEqual(
        responses.map((message) => message.type),
        ['globe-loaded', 'globe-ready'],
        responses[1]?.message
    );
    assert.deepEqual(sizes, [[800, 400, 1]]);
    const clouds = requests.get('celestial/clouds.jpg');
    requests.get('celestial/manifest.json').resolve({ ok: false, status: 503 });
    await nextTask();
    assert.match(get('celestial-status').textContent, /材质清单未载入/);
    assert.equal(responses.length, 2);
    hide(true);
    assert.equal(world.albedo.closed, false);
    assert.equal(clouds.signal.aborted, false);
    hide(false);
    assert.equal(world.albedo.closed, true);
    assert.equal(clouds.signal.aborted, true);
});

test('天体贴图按清单摘要标记版本，离开时取消并发下载并清空待加载队列', async () => {
    const { requests, hide } = await globe();
    await nextTask();
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'site/engine/globe/celestial/manifest.json'), 'utf8'));
    const assets = [...Object.values(manifest.textures), ...Object.values(manifest.planetTextures)].flatMap(
        Object.values
    );
    const urls = new Set(
        [...assets, manifest.star, manifest.ring].map((asset) => `celestial/${asset.filename}?v=${asset.sha256}`)
    );
    requests.get('celestial/manifest.json').resolve({ ok: true, json: async () => manifest });
    await nextTask();
    const downloads = [...requests].filter(
        ([url]) => url !== 'celestial/clouds.jpg' && url !== 'celestial/manifest.json'
    );
    assert.equal(downloads.length, 2);
    for (const [url] of downloads) assert.ok(urls.has(url), url);
    hide(false);
    await nextTask();
    assert.equal(requests.size, 4);
    for (const [, { signal }] of downloads) assert.equal(signal.aborted, true);
});

test('同专题换季时只取消过期任务，同参数可见性消息复用在途请求，过期图迟到后关闭', async () => {
    const { send, hide, world, renders, get, sizes } = await globe();
    await nextTask();
    const show = (season) =>
        send({
            type: 'globe-visibility',
            visible: true,
            active: 'ocean',
            views: { ocean: { view: { season }, viewKey: 's' + season } }
        });
    show(0);
    show(1);
    show(1);
    assert.deepEqual(
        renders.map((request) => request.view.season),
        [0, 1]
    );
    assert.equal(renders[0].signal.aborted, true);
    assert.equal(renders[1].signal.aborted, false);
    const stale = bitmap(),
        current = bitmap();
    renders[1].resolve(current);
    renders[0].resolve(stale);
    await nextTask();
    assert.equal(stale.closed, true);
    assert.equal(world.themes.ocean.bitmap, current);
    assert.equal(get('globe-status').textContent, '');
    assert.deepEqual(sizes, [[800, 400, 1]]);
    hide(false);
    assert.equal(current.closed, true);
});

test('魔力球面复用当前参数的贴图，换季后立刻切走再返回时补绘且只发一次请求', async () => {
    const { get, send, hide, world, responses, timers, renders } = await globe(true);
    await nextTask();
    assert.equal(renders[0].key, 'magic');
    const first = bitmap();
    renders[0].resolve(first);
    await nextTask();
    send({ type: 'globe-magic-view', options: structuredClone(world.magic) });
    assert.equal(timers.size, 0);
    const theme = get('globe-theme');
    const select = (value) => {
        theme.value = value;
        theme.dispatchEvent(new Event('change'));
    };
    get('gm-seasons').children[1].dispatchEvent(new Event('click'));
    assert.equal(timers.size, 1);
    select('terrain');
    assert.equal(timers.size, 0);
    assert.equal(get('gm-readout').textContent, '');
    select('magic');
    assert.equal(timers.size, 1);
    for (const task of timers) task();
    const request = responses.at(-1);
    assert.equal(request.type, 'globe-magic-texture');
    assert.equal(request.options.season, 1);
    assert.equal(renders.length, 1);
    const current = bitmap();
    send({ type: request.type, id: request.id, bitmap: current });
    assert.equal(first.closed, true);
    assert.equal(world.themes.magic.bitmap, current);
    assert.equal(get('gm-readout').textContent, '');
    hide(false);
    assert.equal(current.closed, true);
});
