'use strict';

const fs = require('node:fs');
const { isPayloadExcluded, readVersion } = require('./payload-info.cjs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { isUtf8 } = require('node:buffer');

// 仅识别共同网页构建当前的静态边界。入口模板变化时要求重新审核，不猜测插入位置。
const entriesByContext = {
    shell: ['index.html', 'html', 'entry-init.js'],
    engine: ['engine/index.html', 'html', 'entry-init.js'],
    world: ['engine/core/worker.js', 'worker', /^\s*\/\*[^*]*\*\/\s*\(function\s*\(\)\s*\{\s*(['"])use strict\1;/],
    city: ['engine/citygen/assets/city-worker.js', 'worker', /^\s*(['"])use strict\1;/],
    town: ['engine/town/town-worker.js', 'worker', /^\s*(?=importScripts\("institution-placement\.js\?build=)/],
    globe: ['engine/globe/globe.html', 'html', '../../app/globe-shell.js'],
    export: ['engine/app/export-worker.js', 'worker', /^\s*(['"])use strict\1;/]
};

const mimeTypes = new Map(
    Object.entries({
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.json': 'application/json',
        '.wasm': 'application/wasm',
        '.svg': 'image/svg+xml',
        '.webp': 'image/webp',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.woff2': 'font/woff2',
        '.ttf': 'font/ttf',
        '.zip': 'application/zip',
        '.md': 'text/markdown',
        '.txt': 'text/plain'
    })
);

// 安装、恢复、引导与原生桥参与构建身份，但不可由包替换。
const protectedPaths = new Set([
    'manifest.json',
    'meta.json',
    'entry-init.js',
    'engine/entry-init.js',
    'app/site.js',
    'app/engine-bridge.js',
    'engine/app/world-store.js'
]);

function replaceable(file) {
    return (
        !protectedPaths.has(file) &&
        !/(?:^|\/)(?:mod-[^/]+\.js|native-download\.js|sw\.js|recovery\.html|rescue\.html)$/.test(file) &&
        !/^(?:saves|userdata|user-data)\//.test(file)
    );
}

function sha256(data) {
    return createHash('sha256').update(data).digest('hex');
}

// 本目录只有普通对象、字符串、布尔值和安全整数。JCS 键序为 UTF-16，与枚举路径的字节序不同。
function canonical(value) {
    if (typeof value !== 'object') return JSON.stringify(value);
    return (
        '{' +
        Object.keys(value)
            .sort()
            .map((key) => JSON.stringify(key) + ':' + canonical(value[key]))
            .join(',') +
        '}'
    );
}

function htmlOffset(source, script) {
    const candidates = [...source.matchAll(/<script src="([^"?]+)(?:\?v=[\w.-]+)?"><\/script>/g)].filter(
        (match) => match[1] === script
    );
    if (candidates.length !== 1) return -1;
    const start = candidates[0].index;
    // 只接受当前三个页面的静态 head 前缀，防止命中注释、模板、属性或原生平台已注入的脚本。
    const prefix = source.slice(0, start);
    return /^\s*<!doctype html>\s*<html(?:\s+lang="[\w-]+")?>\s*<head>\s*(?:(?:<(?:meta|link)\s[^<>]*>|<title>[^<>]*<\/title>)\s*)*$/i.test(
        prefix
    )
        ? start
        : -1;
}

function entryOffset(file, bytes, rule) {
    if (!isUtf8(bytes)) throw new Error('入口不是有效 UTF-8：' + file);
    const source = bytes.toString('utf8');
    const index = typeof rule === 'string' ? htmlOffset(source, rule) : rule.exec(source)?.[0].length;
    if (index == null || index < 0 || index >= source.trimEnd().length) {
        throw new Error('入口缺少唯一可验证的插入位置：' + file);
    }
    return Buffer.byteLength(source.slice(0, index));
}

function listFiles(root) {
    const result = [];
    function visit(dir) {
        const names = new Set();
        for (const item of fs.readdirSync(path.join(root, dir), { withFileTypes: true, encoding: 'buffer' })) {
            const name = item.name.toString('utf8');
            const relative = dir + name;
            const folded = name.toLowerCase();
            if (!isUtf8(item.name) || name !== name.normalize('NFC') || /[\\%?#:\p{Cc}]/u.test(name)) {
                throw new Error('非法发布路径：' + relative);
            }
            if (names.has(folded)) throw new Error('发布路径大小写冲突：' + relative);
            names.add(folded);
            if (!item.isDirectory() && !item.isFile()) throw new Error('禁止链接或特殊文件：' + relative);
            if (isPayloadExcluded(relative)) continue;
            if (!dir && ['mod-catalog.json', '__mods', 'mods'].includes(folded)) continue;
            if (item.isDirectory()) visit(relative + '/');
            else result.push(relative);
        }
    }
    visit('');
    return result.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
}

function buildCatalog(siteRoot) {
    const paths = listFiles(siteRoot);
    const slots = new Map();
    for (const [context, [file, kind, rule]] of Object.entries(entriesByContext)) {
        if (!paths.includes(file)) {
            const error = new Error('缺少模组入口 ' + context + '：' + file);
            error.code = 'MOD_ENTRY_MISSING';
            throw error;
        }
        slots.set(file, { context, kind, rule });
    }
    const files = Object.create(null);
    const entries = {};
    for (const file of paths) {
        const bytes = fs.readFileSync(path.join(siteRoot, file));
        const mime = mimeTypes.get(path.extname(file).toLowerCase()) ?? 'application/octet-stream';
        files[file] = { sha256: sha256(bytes), size: bytes.length, mime, replaceable: replaceable(file.toLowerCase()) };
        // Keep the game version inside the existing hashed file index, including Android builds.
        if (file === 'engine/app/config.js') files[file].gameVersion = readVersion(path.resolve(__dirname, '..'));
        const slot = slots.get(file);
        if (slot) entries[slot.context] = { path: file, kind: slot.kind, offset: entryOffset(file, bytes, slot.rule) };
    }
    const version = 1;
    return { version, build: sha256(canonical({ version, files, entries })), files, entries };
}

module.exports = { buildCatalog };

if (require.main === module) {
    const root = path.resolve(__dirname, '../site');
    const catalog = buildCatalog(root);
    fs.writeFileSync(path.join(root, 'mod-catalog.json'), JSON.stringify(catalog) + '\n');
    console.log('mod-catalog.json: ' + Object.keys(catalog.files).length + ' files, ' + catalog.build);
}
