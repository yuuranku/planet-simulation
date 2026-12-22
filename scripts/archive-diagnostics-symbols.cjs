'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { computePayloadInfo, listPayloadFiles } = require('./payload-info.cjs');
const hash = (data) => crypto.createHash('sha256').update(data).digest('hex');
const read = (file) => fs.readFileSync(file);
function archive(root, destination) {
    const site = path.join(root, 'site');
    const identity = read(path.join(site, 'app/diagnostics-build.js')).toString('utf8');
    const match = identity.match(/^globalThis\.PlanetBuild=(\{.*\});\s*$/);
    if (!match) throw Error('构建身份缺失');
    const build = JSON.parse(match[1]);
    if (!/^\d+(?:\.\d+){2,3}$/.test(build.version) || !/^[a-f0-9]{64}$/.test(build.buildId))
        throw Error('构建身份无效');
    const source = path.join(root, '.local/symbols', build.buildId);
    const index = JSON.parse(read(path.join(source, 'index.json')));
    if (index.buildId !== build.buildId || hash(JSON.stringify({ meta: index.meta, files: index.files, maps: index.maps })) !== build.buildId)
        throw Error('符号索引身份不匹配');
    const payload = computePayloadInfo(site);
    if (payload.payloadSha256 !== index.payloadSha256 || payload.payloadFiles !== index.payloadFiles)
        throw Error('最终载荷与符号索引不匹配，请重新构建');
    const files = ['index.json', 'main.json', 'globe-bundle.js.json'];
    for (const [script, name] of [['engine/app/main.js', 'main.json'], ['engine/globe/globe-bundle.js', 'globe-bundle.js.json']]) {
        if (hash(read(path.join(source, name))) !== index.maps[script] ||
            hash(read(path.join(site, script))) !== index.files[script])
            throw Error('源码映射或脚本摘要不匹配');
    }
    if (require('node:fs').existsSync(path.join(site, 'mod-catalog.json'))) {
        const expected = require('./mod-catalog.cjs').buildCatalog(site);
        const actual = JSON.parse(read(path.join(site, 'mod-catalog.json')));
        if (JSON.stringify(actual) !== JSON.stringify(expected)) throw Error('模组目录与发布资源不匹配');
    }
    for (const file of listPayloadFiles(site)) {
        if (file !== 'app/diagnostics-build.js' && file !== 'mod-catalog.json' && hash(read(path.join(site, file))) !== index.files[file])
            throw Error('载荷文件已变化');
    }
    const dest = path.resolve(destination);
    const rel = path.relative(site, dest);
    if (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel))
        throw Error('归档目录必须位于站点之外');
    const parent = path.join(dest, build.version);
    const target = path.join(parent, build.buildId);
    fs.mkdirSync(parent, { recursive: true });
    if (fs.existsSync(target)) {
        for (const file of files)
            if (!read(path.join(target, file)).equals(read(path.join(source, file)))) throw Error('已有归档内容冲突');
        return target;
    }
    const temp = fs.mkdtempSync(path.join(parent, '.pending-'));
    try {
        for (const file of files) fs.copyFileSync(path.join(source, file), path.join(temp, file));
        fs.renameSync(temp, target);
    } finally {
        if (fs.existsSync(temp)) fs.rmSync(temp, { recursive: true, force: true });
    }
    return target;
}
if (require.main === module) {
    try {
        if (process.argv.length !== 3) throw Error('用法 node scripts/archive-diagnostics-symbols.cjs <私有归档目录>');
        console.log(archive(path.resolve(__dirname, '..'), process.argv[2]));
    } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { archive };
