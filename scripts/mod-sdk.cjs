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
    const classic = new Set(
        packages.flatMap(({ meta }) =>
            (meta.entries ?? []).flatMap((e) => [e.path, e.target ?? api.targets[e.context]])
        )
    );
    for (const [name, bytes] of result.output) {
        if (!bytes || !/\.m?js$/i.test(name)) continue;
        const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        if (!name.endsWith('.mjs')) {
            try {
                new Script(source, { filename: name });
                continue;
            } catch (error) {
                if (classic.has(name) || Object.values(api.targets).includes(name)) throw error;
            }
        }
        // JS referenced by module pages may use import/export. Parse only, never execute the package.
        const checked = require('node:child_process').spawnSync(process.execPath, ['--input-type=module', '--check'], {
            input: source,
            encoding: 'utf8',
            windowsHide: true
        });
        if (checked.status !== 0) throw new SyntaxError(name + ' ' + (checked.error?.message || checked.stderr));
    }
    return result;
}
function write(file, data) {
    fs.writeFileSync(file, data, { flag: 'wx' });
}

const decodeText = (bytes) => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
async function rebase(zip, oldSite, destination) {
    const pkg = await api.unpack(fs.readFileSync(zip));
    const meta = structuredClone(pkg.meta);
    const files = Object.create(null);
    let index = 0;
    for (const row of meta.files) {
        const oldFile = row.file;
        let bytes = pkg.files.get(oldFile);
        const current = catalog.files[row.target];
        if (row.baseSha256 && row.baseSha256 !== current) {
            if (
                !current ||
                !['patch', 'replace'].includes(row.op) ||
                !/\.(js|mjs|html|json|css|svg|txt)$/.test(row.target)
            )
                throw Error('请手动处理删除或二进制变化 ' + row.target);
            const before = read(oldSite, row.target);
            if ((await api.hash(before)) !== row.baseSha256) throw Error('原版本摘要不符 ' + row.target);
            const base = decodeText(before);
            const latest = decodeText(read(site, row.target));
            const changes = row.op === 'patch' ? JSON.parse(decodeText(bytes)) : api.diff(base, decodeText(bytes));
            const merged = api.merge(
                base,
                [
                    ['game', api.diff(base, latest)],
                    [meta.id, changes]
                ],
                row.target
            );
            row.op = 'patch';
            row.baseSha256 = current;
            bytes = Buffer.from(JSON.stringify(api.diff(latest, merged)));
        }
        if (oldFile) {
            row.file = 'payload/' + ++index;
            files[row.file] = bytes;
        }
    }
    const parts = meta.version.split('.');
    parts[2] = String(Number(parts[2]) + 1);
    meta.version = parts.join('.');
    meta.gameVersions = [catalog.game];
    const data = makeZip({ 'mod.json': JSON.stringify(meta), ...files });
    await api.unpack(data);
    if (!Object.keys(meta.requires ?? {}).length) await verify([data]);
    write(destination, data);
    console.log('已生成候选包，请复核玩法兼容性及前置依赖：' + meta.id + '@' + meta.version);
}
async function fromBuild(before, after, id, destination) {
    const old = JSON.parse(read(before, 'mod-catalog.json'));
    const next = JSON.parse(read(after, 'mod-catalog.json'));
    const files = [],
        payload = Object.create(null);
    for (const target of [...new Set([...Object.keys(old.files), ...Object.keys(next.files)])].sort()) {
        const was = old.files[target],
            now = next.files[target];
        if (was === now) continue;
        if (!now) {
            files.push({ op: 'remove', target, baseSha256: was });
            continue;
        }
        const data = read(after, target),
            file = 'payload/' + files.length;
        if ((await api.hash(data)) !== now) throw Error('目录过期 ' + target);
        if (was && /\.(js|mjs|html|json|css|svg|txt)$/.test(target)) {
            const ancestor = read(before, target);
            if ((await api.hash(ancestor)) !== was) throw Error('原始目录过期 ' + target);
            payload[file] = JSON.stringify(api.diff(decodeText(ancestor), decodeText(data)));
            files.push({ op: 'patch', file, target, baseSha256: was });
        } else {
            payload[file] = data;
            files.push(was ? { op: 'replace', file, target, baseSha256: was } : { op: 'add', file, target });
        }
    }
    const meta = api.validate({
        schema: 3,
        apiVersion: '2.0.0',
        id,
        name: id,
        version: '1.0.0',
        gameVersions: [old.game],
        files
    });
    const data = makeZip({ 'mod.json': JSON.stringify(meta), ...payload });
    const pkg = await api.unpack(data);
    await api.resolve([pkg], old, (name) => read(before, name));
    write(destination, data);
    console.log(files.map((r) => r.op + ' ' + r.target).join('\n'));
}
async function main([cmd, dir, out, extra, dest]) {
    if (cmd === 'rebase' && extra) return rebase(dir, out, extra);
    if (cmd === 'from-build' && dest) return fromBuild(dir, out, extra, dest);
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
    if (['validate', 'test'].includes(cmd) && dir) {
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
    throw Error(
        'rebase 旧包 旧site 新包 | from-build 原site 改后site 包ID 输出.zip | init 目录 [包ID] | diff 目标路径 修改文件 补丁.json | pack 目录 输出.zip | validate 包.zip ...'
    );
}
if (require.main === module)
    main(process.argv.slice(2)).catch((e) => {
        console.error(e.message);
        process.exitCode = 1;
    });
module.exports = { verify };
