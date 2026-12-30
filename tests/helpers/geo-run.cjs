'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

function loadEngine(dir = path.resolve(__dirname, '../../site/engine')) {
    global.self = global.window = global;
    const read = (file) => fs.readFileSync(path.join(dir, 'core', file), 'utf8');
    const deps = JSON.parse(read('worker.js').match(/importScripts\(\.\.\.(\[.*?\])\.map/)[1]);
    for (const name of ['../app/config.js', '../app/magic-settings.js', ...deps, 'worker.js'])
        vm.runInThisContext(read(name), { filename: name });
}

function generate(seed, gv, overrides = {}, magic = false, history = false, inputs = {}) {
    const state = { ...Config.defaults(), seed, res: 128, gv };
    if (magic) state.magic = { ...MagicSettings.defaults(), enabled: true, terrain: true };
    const cfg = { ...Config.toCfg(state), radius: 1600, countries: 4, endYear: 1803, era: 1, ...overrides };
    const now = Date.now;
    let error;
    const report = (msg) => {
        if (msg.type === 'error') error = new Error(msg.stack || msg.message);
    };
    try {
        Date.now = () => 1800000000000;
        TerrainWorkerShim.handle({ type: 'generate', id: 1, cfg, ...inputs }, report);
        if (error) throw error;
        if (history) TerrainWorkerShim.handle({ type: 'history', id: 2 }, report);
        if (error) throw error;
        return TerrainWorkerShim._world();
    } finally {
        Date.now = now;
    }
}

function digest(world) {
    const hash = crypto.createHash('sha256');
    const seen = new Map();
    const extra = new Set([
        'gv',
        'geoV',
        'Geo',
        'generationMs',
        'riverMeltShare',
        'annualOnly',
        'referenceSnow',
        'tectonic',
        'uplift'
    ]);
    function visit(x) {
        if (!x || typeof x !== 'object') return hash.update(typeof x + '=' + String(x) + ';');
        if (ArrayBuffer.isView(x)) return hash.update(x.constructor.name + '@' + x.byteLength + ':').update(x);
        if (seen.has(x)) return hash.update('ref' + seen.get(x));
        seen.set(x, seen.size);
        if (x instanceof Map || x instanceof Set || Array.isArray(x)) {
            hash.update('[');
            for (const value of x) visit(value);
            hash.update(']');
        } else {
            hash.update('{');
            for (const key of Object.keys(x).sort()) {
                if (extra.has(key) || typeof x[key] === 'function') continue;
                hash.update(key + '=');
                visit(x[key]);
            }
            hash.update('}');
        }
    }
    for (const key of ['P', 'K', 'Cl', 'Hy', 'Cv', 'Hc', 'history', 'M']) visit(world[key]);
    return hash.digest('hex');
}

module.exports = { loadEngine, generate, digest };
