'use strict';

// 每个网格独占一个带显式 GC 的进程，避免前一个世界、并行测试或未结束的覆盖层污染基数。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Serializer } = require('node:v8');
const { loadEngine } = require('./geo-run.cjs');
const { createFakeIndexedDB } = require('./world-backends.cjs');

const res = Number(process.argv[2]);
const engine = path.resolve(__dirname, '../../site/engine');
global.indexedDB = createFakeIndexedDB().indexedDB;
global.fetch = undefined;
loadEngine(engine);
const worker = fs.readFileSync(path.join(engine, 'core/worker.js'), 'utf8');
const instance = new WebAssembly.Instance(
    new WebAssembly.Module(fs.readFileSync(path.join(engine, 'app/terrain-analysis.wasm')))
);
for (const [, mod, bind] of worker.matchAll(/tryBind\(GWor\.(\w+),\s*['"](\w+)['"]/g)) global[mod]?.[bind]?.(instance);

const cfg = Config.toCfg({ ...Config.defaults(), seed: 602423356, res, gv: 2 });
const stats = { res, floatBytes: 0, floatCount: 0 };
const clock = () => Math.round(performance.now());
function resident() {
    for (let i = 0; i < 5; i++) global.gc();
    return process.memoryUsage().arrayBuffers;
}
function buffers(value, seen = new Set()) {
    if (!value || typeof value !== 'object' || seen.has(value)) return 0;
    if (ArrayBuffer.isView(value)) return buffers(value.buffer, seen);
    seen.add(value);
    if (value instanceof ArrayBuffer) return value.byteLength;
    let total = 0;
    for (const entry of value instanceof Map || value instanceof Set ? value.values() : Object.values(value))
        total += buffers(entry, seen);
    return total;
}
// V8 结构化序列化保留引用，计入元数据和普通对象。另报底层 ArrayBuffer 去重值，避免只算数组。
function messageBytes(message) {
    const writer = new Serializer();
    writer.writeHeader();
    writer.writeValue(message);
    return writer.releaseBuffer().length;
}

// 仅观察地理阶段分配的整张物理网格浮点工作区。断言只分配一次，因此单块大小也就是该项峰值。
const build = GeoSubstrate.buildWorldGeo;
GeoSubstrate.buildWorldGeo = function (...args) {
    const start = clock();
    const originals = { Float32Array, Float64Array };
    const seen = new WeakSet();
    for (const [name, ctor] of Object.entries(originals)) {
        global[name] = new Proxy(ctor, {
            construct(target, args) {
                const array = Reflect.construct(target, args);
                if (array.length >= (res * res) / 2 && !seen.has(array.buffer)) {
                    seen.add(array.buffer);
                    stats.floatCount++;
                    stats.floatBytes = Math.max(stats.floatBytes, array.byteLength);
                }
                return array;
            }
        });
    }
    try {
        return build.apply(this, args);
    } finally {
        Object.assign(global, originals);
        stats.geoMs = clock() - start;
    }
};
const base = resident();
const start = clock();
TerrainWorkerShim.handle({ type: 'generate', id: 1, cfg }, (m) => {
    if (m.type === 'error') throw Error(m.stack || m.message);
    if (m.type !== 'ready') return;
    stats.generateMs = clock() - start;
    assert.equal(m.W, res);
    assert.equal(m.H, res / 2);
    assert.ok(m.geo && !m.Geo && !m.geo.coarse && !m.geo.surface && !m.geo.transport);
    stats.readyBytes = messageBytes(m);
    stats.readyBuffers = buffers(m);
    stats.geoMessageBytes = messageBytes(m.geo);
    stats.geoMessageBuffers = buffers(m.geo);
});
process.once('beforeExit', async () => {
    stats.residentBytes = resident() - base;
    const world = TerrainWorkerShim._world();
    assert.ok(GeoSubstrate.validateSnapshotGeo(world));
    stats.geoBytes = buffers(world.Geo);
    const signature = 'geo-memory-' + res + '|gv=2&gs=4';
    const write = clock();
    await WorldSnapshot.save(signature, world);
    const read = clock();
    stats.writeMs = read - write;
    const restored = await WorldSnapshot.read(signature);
    stats.readMs = clock() - read;
    assert.equal(restored.geoSchema, 4);
    assert.ok(GeoSubstrate.validateSnapshotGeo({ ...restored, P: world.P, cfg }));
    assert.equal(buffers(restored.Geo), stats.geoBytes);
    assert.deepEqual(restored.Geo.surface.rockDisplay, world.Geo.surface.rockDisplay);
    assert.equal(world.P.elev.byteLength, 4 * res * (res / 2), '发布不能剥离模拟缓冲区');
    console.log(JSON.stringify(stats));
});
