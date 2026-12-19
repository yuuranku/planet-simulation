'use strict';
const fs = require('node:fs'),
    p = require('node:path'),
    { Script } = require('node:vm');
const site = p.resolve(__dirname, '../site');
require('../site/engine/core/mod-manifest.js');
require('../site/engine/core/mod-api.js');
require('../site/app/mod-layer.js');
const { makeZip } = require('./mod-zip.cjs');
const api = global.ModLayer;
const read = (dir, file) => {
    let full = fs.realpathSync(dir);
    for (const segment of api.path(file).split('/')) {
        full = p.join(full, segment);
        if (fs.lstatSync(full).isSymbolicLink()) throw Error('拒绝链接 ' + file);
    }
    return fs.readFileSync(full);
};
const catalog = JSON.parse(read(site, 'mod-catalog.json'));
async function verify(data) {
    const packages = await Promise.all(data.map((bytes) => api.unpack(bytes)));
    const result = await api.resolve(packages, catalog, (name) => read(site, name));
    for (const [name, bytes] of result.output)
        if (bytes && name.endsWith('.js')) new Script(new TextDecoder().decode(bytes), { filename: name });
    return result;
}
function write(file, data) {
    fs.writeFileSync(file, data, { flag: 'wx' });
}
async function main([cmd, dir, out, extra]) {
    if (cmd === 'init' && dir) {
        const name = out || 'author.example';
        const m = {
            schema: 3,
            apiVersion: '2.0.0',
            name,
            id: name,
            gameVersions: [catalog.game],
            version: '1.0.0',
            files: [{ op: 'add', target: 'mods/' + name + '/main.js', file: 'main.js' }],
            entries: [{ context: 'engine', phase: 'boot', path: 'mods/' + name + '/main.js' }]
        };
        api.validate(m);
        fs.mkdirSync(dir);
        write(p.join(dir, 'mod.json'), JSON.stringify(m, null, 2));
        write(p.join(dir, 'main.js'), "PlanetMods.on('config', ({cfg}) => { /* extension */ });\n");
        return;
    }
    if (cmd === 'validate' && dir) {
        const result = await verify(process.argv.slice(3).map((file) => fs.readFileSync(file)));
        console.log(result.key, result.owners);
        return;
    }
    if (cmd === 'diff' && dir && out && extra) {
        const base = read(site, dir),
            changed = fs.readFileSync(out);
        if ((await api.hash(base)) !== catalog.files[dir]) throw Error('本体文件已改变，请先重建目录');
        const decode = (data) => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data);
        write(extra, JSON.stringify(api.diff(decode(base), decode(changed))));
        console.log(
            JSON.stringify({ target: dir, op: 'patch', file: p.basename(extra), baseSha256: catalog.files[dir] })
        );
        return;
    }
    if (cmd === 'pack' && dir && out) {
        const meta = api.validate(
            JSON.parse(
                read(dir, 'mod.json')
                    .toString()
                    .replace(/^\uFEFF/, '')
            )
        );
        const data = Object.create(null);
        data['mod.json'] = JSON.stringify(meta);
        for (const f of meta.files) if (f.file) data[f.file] = read(dir, f.file);
        const bytes = makeZip(data);
        await api.unpack(bytes);
        if (!Object.keys(meta.requires ?? {}).length) await verify([bytes]);
        else console.log('含前置包，请另用 validate 同时检查完整组合');
        write(out, bytes);
        return;
    }
    throw Error('init 目录 [包ID] | diff 目标路径 修改文件 补丁.json | pack 目录 输出.zip | validate 包.zip ...');
}
if (require.main === module)
    main(process.argv.slice(2)).catch((e) => {
        console.error(e.message);
        process.exitCode = 1;
    });
module.exports = { verify };
