'use strict';

const fs = require('node:fs/promises');
const { existsSync, openAsBlob } = require('node:fs');
const path = require('node:path');

const usage = [
    '用法 node docs/check-mod.cjs <文件...>（Schema 1）',
    '     node docs/check-mod.cjs pack <目录> <输出.zip>',
    '     node docs/check-mod.cjs validate <包.zip...>',
    '     node docs/check-mod.cjs conflicts <包.zip...>'
].join('\n');

function artifact(name) {
    const file = path.join(__dirname, '../site', name);
    if (!existsSync(file)) throw Error(`缺少构建产物 ${name}，请先运行 npm ci 和 npm run build:all`);
    return file;
}

async function checkLegacy(files) {
    const { APP_VERSION, Q } = Config;
    const items = [];
    for (const file of files) {
        const stat = await fs.stat(file);
        if (!stat.isFile()) throw Error(file + ' 请传入 .json 或 .zip 文件');
        if (stat.size > 524288) throw Error(file + ' 超过 512 KiB');
        const item = await ModManifest.unpack(await fs.readFile(file));
        ModManifest.presets(item.rules, Q);
        items.push(item);
    }
    const { overrides } = ModManifest.analyze(items, APP_VERSION);
    console.log('通过', APP_VERSION, items.map((m) => m.id).join(', '));
    for (const o of overrides) console.log(o.to, '覆盖', o.from, o.name);
}

// 在读取源文件前限制内存用量。包结构、清单和资源对应关系统一由运行时复核。
async function collect(root) {
    const files = [];
    let total = 0;
    async function visit(dir, prefix) {
        for await (const entry of await fs.opendir(dir)) {
            const name = ModArchive.checkPath(prefix + entry.name);
            const file = path.join(dir, entry.name);
            const stat = await fs.lstat(file);
            if (stat.isDirectory()) {
                if (!prefix && name !== 'add' && name !== 'override') throw Error('未知目录 ' + name);
                await visit(file, name + '/');
                continue;
            }
            if (!stat.isFile() || stat.nlink > 1) throw Error('不支持链接或特殊文件 ' + name);
            if (!prefix && name !== 'mod.json') throw Error('未知根文件 ' + name);
            const limit = name === 'mod.json' ? 1 : 64;
            if (stat.size > limit * 2 ** 20) throw Error(`${name} 超过 ${limit} MiB`);
            total += stat.size;
            if (total > 256 * 2 ** 20 || files.length >= 4097) throw Error(name + ' 超过总容量或文件数量限制');
            files.push({ name, key: Buffer.from(name), file });
        }
    }
    if (!(await fs.lstat(root)).isDirectory()) throw Error(root + ' 需要普通目录');
    await visit(root, '');
    files.sort((a, b) => Buffer.compare(a.key, b.key));
    const data = Object.create(null);
    for (const { name, file } of files) data[name] = await fs.readFile(file);
    return data;
}

async function pack(root, output) {
    const { zipSync } = require('fflate');
    const data = await collect(root);
    // ZIP 时间字段使用本地时间，固定值保证同一份源目录重打后字节一致。
    const zip = zipSync(data, { mtime: new Date(2000, 0, 1) });
    const { ref } = await ModOverlay.read(new Blob([zip]));
    await fs.writeFile(output, zip, { flag: 'wx' });
    console.log('打包完成', output, ref.id, ref.version, ref.content);
}

async function checkCode(files, details) {
    const catalog = JSON.parse(await fs.readFile(artifact('mod-catalog.json'), 'utf8'));
    const packages = [];
    const sources = new Map();
    const errors = [];
    for (const file of files) {
        try {
            if (!(await fs.stat(file)).isFile()) throw Error('请传入 ZIP 文件');
            const blob = await openAsBlob(file);
            const pkg = await ModOverlay.read(blob);
            sources.set(pkg.ref.id, blob);
            packages.push(pkg);
        } catch (error) {
            errors.push(`${file}，${error.message}`);
        }
    }
    if (details)
        for (const { manifest: m } of packages) {
            for (const rule of m.replace)
                console.log('候选', rule.target, m.id, '显式覆盖', JSON.stringify(rule.supersedes));
            console.log(
                m.id,
                '依赖',
                JSON.stringify(m.requires),
                '后置于',
                m.loadAfter.join(',') || '无',
                '互斥',
                m.conflicts.join(',') || '无'
            );
        }
    if (errors.length) throw Error(errors.join('\n'));
    const derived = new Map();
    async function replacement(owner, target) {
        const index = await ModArchive.inspect(sources.get(owner));
        return ModArchive.readEntry(index, 'override/' + target);
    }
    // CLI ZIP inputs do not carry the library's recovery records. Never infer an old base from a stale override.
    async function merge(target, original, candidates) {
        const stale = candidates.find((c) => c.base !== original);
        if (stale)
            throw Error(stale.owner + ' 缺少原版恢复资料 ' + stale.base + '，请在游戏内导入带恢复资料的组合备份或更新模组');
        require(artifact('engine/core/mod-compat-worker.js'));
        const inputs = [];
        for (const candidate of candidates)
            inputs.push({ ...candidate, modified: await replacement(candidate.owner, target) });
        const current = new Uint8Array(await fs.readFile(artifact(target)));
        const bytes = await ModCompat.run({ kind: 'merge', original, current, sources: inputs });
        derived.set(target, bytes);
        return ModOverlay.digest(bytes);
    }
    const { plan, codeKey } = await ModOverlay.plan(packages, catalog, Config.APP_VERSION, merge);
    const contexts = new Set(plan.entries.map((e) => e.context));
    for (const context of new Set([...contexts, 'world'])) {
        const path = catalog.entries[context].path;
        const winner = plan.targets.find((t) => t.path === path);
        if (winner) {
            const bytes = derived.get(path) ?? (await replacement(winner.owner, path));
            let text;
            try {
                text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
            } catch {
                throw Error(path + ' 必须使用 UTF-8 编码');
            }
            if (contexts.has(context)) ModOverlay.entrySlot(path, text);
        }
    }
    console.log('通过', Config.APP_VERSION, plan.packages.map((p) => p.id).join(' → '));
    console.log('codeKey', codeKey);
    if (details) {
        for (const target of plan.targets) {
            if (target.original) {
                const candidates = packages.filter((p) => p.manifest.replace.some((r) => r.target === target.path));
                console.log(
                    target.contributors?.join(' + ') ?? target.owner,
                    '覆盖',
                    target.path,
                    target.output,
                    '候选',
                    candidates.map((p) => p.ref.id).join(' / ')
                );
            }
        }
    }
}

async function main(args) {
    const [command, ...files] = args;
    const code = ['pack', 'validate', 'conflicts'].includes(command);
    if (!args.length || (code && !files.length) || (command === 'pack' && files.length !== 2)) throw Error(usage);

    global.window = globalThis;
    require(artifact('engine/core/mod-archive.js'));
    require(artifact('engine/core/mod-manifest.js'));
    require(artifact('engine/app/config.js'));
    if (!code) return checkLegacy(args);
    require(artifact('engine/core/mod-overlay.js'));
    if (command === 'pack') return pack(...files);
    return checkCode(files, command === 'conflicts');
}

main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
});
