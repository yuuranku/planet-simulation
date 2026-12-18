'use strict';
// Offline author tool. The game never interprets an uploaded ZIP as JS.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { Script } = require('node:vm');
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
function check(ok, reason) {
    if (!ok) throw Error(reason);
}
function read(root, name) {
    check(
        typeof name === 'string' &&
            /^[A-Za-z0-9_./-]+$/.test(name) &&
            !name.split('/').some((s) => !s || s === '.' || s === '..'),
        '非法路径 ' + name
    );
    let file = root;
    for (const part of name.split('/')) {
        file = path.join(file, part);
        check(!fs.lstatSync(file).isSymbolicLink(), '拒绝符号链接 ' + name);
    }
    const stat = fs.statSync(file);
    check(stat.isFile() && stat.size <= 16 * 1024 * 1024, '文件无效或过大 ' + name);
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(fs.readFileSync(file));
}
function merge(current, base, changed, label) {
    if (current === base || current === changed) return changed;
    if (changed === base) return current;
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'planet-merge-'));
    const files = ['current', 'base', 'changed'].map((f) => path.join(tmp, f));
    try {
        [current, base, changed].forEach((s, i) =>
            fs.writeFileSync(files[i], s.replace(/\r\n/g, '\n'), { flag: 'wx' })
        );
        const r = spawnSync(
            'git',
            ['merge-file', '--diff3', '-p', '-L', 'current', '-L', 'base', '-L', label, ...files],
            { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, windowsHide: true }
        );
        if (r.error) throw r.error;
        if (r.status !== 0) {
            const lines = r.stdout.split('\n');
            const first = lines.findIndex((l) => l.startsWith('<<<<<<<'));
            throw Error(
                label +
                    ' 合并冲突或 Git 错误，未输出。' +
                    (first < 0
                        ? r.stderr
                        : '第 ' +
                          (first + 1) +
                          ' 行附近\n' +
                          lines
                              .slice(first, first + 14)
                              .join('\n')
                              .slice(0, 1600))
            );
        }
        return current.includes('\r\n') ? r.stdout.replace(/\n/g, '\r\n') : r.stdout;
    } finally {
        for (const f of files) if (fs.existsSync(f)) fs.unlinkSync(f);
        fs.rmdirSync(tmp);
    }
}
function build(root, output, packages, source = false) {
    root = fs.realpathSync(root);
    output = path.resolve(output);
    check(packages.length > 0 && !fs.existsSync(output), '需要至少一个包和一个不存在的输出目录');
    const parent = fs.realpathSync(path.dirname(output));
    const relative = path.relative(root, parent);
    check(
        relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative),
        '请在项目外创建输出目录'
    );
    const files = new Map(),
        ids = new Set();
    const worker = source ? '' : read(root, 'site/engine/core/worker.js');
    const imports = source ? [] : JSON.parse(worker.match(/importScripts\(\.\.\.(\[.*?\])\.map/)?.[1] || '[]');
    if (!source) check(imports.length > 0, '无法找到世界 Worker 依赖表，请先构建');
    for (const pkg of packages) {
        const folder = fs.realpathSync(pkg);
        const manifest = JSON.parse(read(folder, 'overlay.json'));
        check(
            manifest.format === 1 &&
                typeof manifest.id === 'string' &&
                /^[a-z][a-z0-9.-]{0,63}$/.test(manifest.id) &&
                !ids.has(manifest.id),
            '包版本或标识不合法、重复'
        );
        ids.add(manifest.id);
        check(
            Array.isArray(manifest.files) && manifest.files.length > 0 && manifest.files.length <= 128,
            'files 应含 1–128 个文件'
        );
        const seen = new Set();
        for (const item of manifest.files) {
            const dest = item.target;
            check(typeof dest === 'string' && !seen.has(dest), '重复目标 ' + dest);
            seen.add(dest);
            const key = source ? dest : dest.replace(/^site\/engine\/core\//, '');
            check(
                source
                    ? /^src\/[a-zA-Z0-9_./-]+\.ts$/.test(dest)
                    : dest === 'site/engine/core/' + key && imports.includes(key) && key !== 'mod-manifest.js',
                '不受支持的目标 ' + dest
            );
            const original = read(root, dest);
            const prior = files.get(dest)?.text ?? original;
            const base = read(folder, item.base);
            check(digest(base) === item.baseSha256, '原始副本摘要不匹配 ' + dest);
            const changed = read(folder, item.modified);
            const text = merge(prior, base, changed, manifest.id + '@' + key);
            if (!source) new Script(text, { filename: key });
            files.set(dest, { text, key, sha256: digest(text) });
        }
    }
    const hashes = Object.fromEntries(
        [...files].map(([name, item]) => [name, item.sha256]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    );
    const report = { format: 1, mode: source ? 'ts' : 'worker', order: [...ids], hashes };
    let entry = '',
        lock = '';
    if (!source) {
        const mapping = Object.fromEntries([...files.values()].map((f) => [f.key, 'extension-' + f.sha256 + '.js']));
        const prefix = '';
        const patched = worker.replace(
            'src + "?build=" + RESOURCE_BUILD',
            '(' + JSON.stringify(mapping) + '[src] || src) + "?build=" + RESOURCE_BUILD'
        );
        check(worker !== patched, '构建模板已变化，请更新工具');
        entry = prefix + patched;
        new Script(entry);
        lock = digest(entry);
        report.workerOverlay = lock;
    }
    fs.mkdirSync(output);
    if (source) {
        for (const [name, item] of files) {
            const dest = path.join(output, name);
            fs.mkdirSync(path.dirname(dest), { recursive: true });
            fs.writeFileSync(dest, item.text, { flag: 'wx' });
        }
    } else {
        const site = path.join(output, 'site'),
            core = path.join(site, 'engine/core');
        fs.cpSync(path.join(root, 'site'), site, {
            recursive: true,
            filter: (file) => !fs.lstatSync(file).isSymbolicLink()
        });
        for (const item of files.values())
            fs.writeFileSync(path.join(core, 'extension-' + item.sha256 + '.js'), item.text);
        fs.writeFileSync(path.join(core, 'worker-' + lock + '.js'), entry, { flag: 'wx' });
        const tag = '<script src="core/installed-' + lock + '.js"></script>';
        fs.writeFileSync(
            path.join(core, 'installed-' + lock + '.js'),
            'Object.defineProperty(globalThis,"InstalledModWorker",{value:"' +
                lock +
                '"});Object.defineProperty(globalThis,"InstalledModFiles",{value:Object.freeze(' +
                JSON.stringify(Object.values(hashes)) +
                ')});\n',
            { flag: 'wx' }
        );
        const index = path.join(site, 'engine/index.html');
        const html = fs.readFileSync(index, 'utf8');
        check(html.includes('<script src="core/mod-api.js?'), '缺少 mod-api.js');
        fs.writeFileSync(index, html.replace('<script src="core/mod-api.js?', tag + '\n<script src="core/mod-api.js?'));
        const game = read(root, 'site/engine/app/config.js').match(/APP_VERSION\s*=\s*['"]([\d.]+)['"]/);
        check(game, '无法识别版本');
        const pkg = {
            schema: 2,
            apiVersion: '1.0.0',
            id: 'overlay.m' + lock.slice(0, 16),
            version: '1.0.0',
            name: '本地推演模块 ' + lock.slice(0, 10),
            gameVersions: [game[1]],
            workerOverlay: lock,
            rules: {}
        };
        fs.writeFileSync(path.join(output, 'mod.json'), JSON.stringify(pkg, null, 2));
    }
    fs.writeFileSync(path.join(output, 'overlay-lock.json'), JSON.stringify(report, null, 2));
    return report;
}
module.exports = { merge, build };
if (require.main === module) {
    const [mode, out, ...dirs] = process.argv.slice(2);
    check(
        ['ts', 'worker'].includes(mode) && out && dirs.length,
        'node scripts/mod-overlay.cjs ts|worker 输出目录 包目录...'
    );
    console.log(JSON.stringify(build(path.resolve(__dirname, '..'), out, dirs, mode === 'ts'), null, 2));
}
