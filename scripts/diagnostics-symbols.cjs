'use strict';
// Keep maps outside site even during compilation. The same esbuild invocation writes the shipped bytes.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { listPayloadFiles, computePayloadInfo, readVersion, versionBuild } = require('./payload-info.cjs');
const root = path.resolve(__dirname, '..');
const stage = path.join(root, '.local/diagnostics-stage');
const site = path.join(root, 'site');
const main = 'engine/app/main.js',
    globe = 'engine/globe/globe-bundle.js';
const hash = (data) => createHash('sha256').update(data).digest('hex');
const read = (file) => fs.readFileSync(file, 'utf8');
const saveJson = (file, data) => fs.writeFileSync(file, JSON.stringify(data));
function save(result, outfile) {
    fs.mkdirSync(stage, { recursive: true });
    const file = path.resolve(root, outfile);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const js = result.outputFiles.find((x) => x.path === file);
    const map = JSON.parse(result.outputFiles.find((x) => x.path === file + '.map').text);
    map.sources = map.sources.map((s) =>
        path.relative(root, path.resolve(path.dirname(file), s)).replaceAll('\\', '/')
    );
    fs.writeFileSync(file, js.contents);
    saveJson(path.join(stage, path.basename(file) + '.json'), { hash: hash(js.contents), map });
}
function assemble(parts, names) {
    const sections = [];
    let lines = 0;
    parts.forEach((part, i) => {
        if (i > 0 && i <= names.length) {
            const name = names[i - 1];
            const record = JSON.parse(read(path.join(stage, name + '.json')));
            const built = read(path.join(site, 'engine/app/parts/main', name));
            if (record.hash !== hash(built)) throw Error('main 分段已变化，请重新 build:ts');
            sections.push({ start: lines + 1, skip: built === part ? 0 : 1, map: record.map });
        }
        lines += (part.endsWith('\n') ? part : part + '\n').split('\n').length - 1;
    });
    saveJson(path.join(stage, 'main.json'), { hash: hash(fs.readFileSync(path.join(site, main))), sections });
}
function index() {
    const files = {};
    for (const name of listPayloadFiles(site)) {
        if (name !== 'app/diagnostics-build.js' && name !== 'mod-catalog.json') files[name] = hash(fs.readFileSync(path.join(site, name)));
    }
    const maps = {};
    for (const [name, local] of [
        [main, 'main.json'],
        [globe, 'globe-bundle.js.json']
    ]) {
        const data = read(path.join(stage, local));
        if (JSON.parse(data).hash !== files[name]) throw Error('符号不匹配，请重新 build:all');
        maps[name] = hash(data);
    }
    const git = (...args) =>
        execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    let commit = null;
    try {
        if (!git('status', '--porcelain')) commit = git('rev-parse', 'HEAD');
    } catch {
        /* source archive */
    }
    const version = readVersion(root);
    const versionOf = (file) => read(path.join(root, file)).match(/const VERSION = '([^']+)'/)[1];
    const stamp = read(path.join(site, 'engine/index.html')).match(/app\/main\.js\?build=([\w.-]+)/)[1];
    const meta = {
        version,
        build: versionBuild(version),
        engine: versionOf('src/ui/config.ts'),
        rules: versionOf('src/sim/human-rules.ts'),
        stamp,
        commit
    };
    const buildId = hash(JSON.stringify({ meta, files, maps }));
    const dir = path.join(root, '.local/symbols', buildId);
    fs.mkdirSync(dir, { recursive: true });
    for (const name of ['main.json', 'globe-bundle.js.json'])
        fs.copyFileSync(path.join(stage, name), path.join(dir, name));
    fs.writeFileSync(
        path.join(site, 'app/diagnostics-build.js'),
        'globalThis.PlanetBuild=' + JSON.stringify({ ...meta, buildId }) + ';\n'
    );
    // The catalog hashes diagnostics-build.js. Rebuild it after writing the build identity.
    // Its derived bytes are covered by the final payload hash.
    if (fs.existsSync(path.join(site, 'mod-catalog.json')))
        execFileSync(process.execPath, [path.join(root, 'scripts/mod-catalog.cjs')], { cwd: root, stdio: 'inherit' });
    saveJson(path.join(dir, 'index.json'), { meta, buildId, files, maps, ...computePayloadInfo(site) });
    console.log('诊断符号目录', dir);
}
module.exports = { save, assemble, index, hash };
if (require.main === module) {
    if (process.argv[2] === 'globe') {
        const outfile = 'site/' + globe;
        save(
            require('esbuild').buildSync({
                entryPoints: ['src/globe/entry.js'],
                bundle: true,
                minify: true,
                format: 'esm',
                outfile,
                sourcemap: 'external',
                write: false
            }),
            outfile
        );
    } else index();
}
