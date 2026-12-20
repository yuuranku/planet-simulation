'use strict';

// Only modify Gradle's private copy. Catalog offsets and replacement hashes describe the pre-injection bytes.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { buildCatalog } = require('../scripts/mod-catalog.cjs');

const slot = '<script src="/native-download.js"></script>';
const pages = [
    'index.html',
    'engine/index.html',
    'engine/citygen/index.html',
    'engine/town/lab.html',
    'engine/globe/globe.html'
];
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');

function inject(html, page) {
    const prefix = /^\s*<!doctype html>\s*<html lang="zh-CN">\s*<head>/i.exec(html);
    const tags = html.replace(/<!--[\s\S]*?-->/g, '');
    if (
        !prefix ||
        prefix[0].length > 4000 ||
        /<head(?=[\s/>])/i.test(tags.slice(prefix[0].length)) ||
        /<script\b[^>]*?\ssrc\s*=\s*['"]?\/native-download\.js(?=['"\s>?#])/i.test(tags)
    ) {
        throw Error('下载桥必须有唯一空槽 ' + page);
    }
    return prefix[0] + slot + html.slice(prefix[0].length);
}

function prepare(root) {
    if (!path.resolve(root).startsWith(path.resolve(__dirname, 'build') + path.sep))
        throw Error('需要 Android 构建副本');
    const catalog = buildCatalog(root);
    const source = JSON.parse(fs.readFileSync(path.join(root, 'mod-catalog.json'), 'utf8'));
    for (const script of [
        'engine/app/mod-manager.js',
        'engine/app/mod-library.js',
        'engine/app/mod-launch.js',
        'engine/core/mod-manifest.js',
        'engine/core/mod-archive.js',
        'engine/core/mod-overlay.js',
        'app/mod-runtime.js',
        'app/mod-navigation.js'
    ]) {
        if (!catalog.files[script]?.size || source.files[script]?.sha256 !== catalog.files[script].sha256)
            throw Error('模组脚本缺失或与目录不符 ' + script);
    }
    catalog.nativePages = pages;
    const native = sha(fs.readFileSync(path.join(__dirname, 'assets/native-download.js')));
    const injected = {};
    for (const page of pages) {
        const file = path.join(root, page);
        const html = fs.readFileSync(file, 'utf8');
        const template = path.join(root, '../templates', page);
        fs.mkdirSync(path.dirname(template), { recursive: true });
        fs.copyFileSync(file, template);
        const result = inject(html, page);
        injected[page] = sha(result);
        fs.writeFileSync(file, result);
    }
    catalog.build = sha(JSON.stringify([catalog.build, native, injected]));
    fs.writeFileSync(path.join(root, 'mod-catalog.json'), JSON.stringify(catalog) + '\n');
}
if (require.main === module) prepare(process.argv[2]);
module.exports = { inject, prepare };
