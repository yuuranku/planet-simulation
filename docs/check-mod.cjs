const fs = require('node:fs/promises');
const { existsSync } = require('node:fs');
const path = require('node:path');
for (const file of ['core/mod-manifest.js', 'core/mod-api.js', 'app/config.js']) {
    if (!existsSync(path.join(__dirname, '../site/engine', file))) {
        console.error('缺少构建产物，请先运行 npm ci 和 npm run build:all');
        process.exit(1);
    }
}
global.window = globalThis;
global.self = globalThis;
require('../site/engine/core/human-rules.js');
require('../site/engine/core/mod-manifest.js');
require('../site/engine/core/mod-api.js');
require('../site/engine/app/config.js');
const { APP_VERSION, Q } = window.Config;

async function check(files) {
    if (!files.length) throw Error('用法 node docs/check-mod.cjs mod.json [子包.zip ...]');
    const items = [];
    for (const file of files) {
        const stat = await fs.stat(file);
        if (stat.isDirectory()) throw Error(file + ' 是目录，请传入 .json 或 .zip 文件');
        if (stat.size > 2 * 1024 * 1024) throw Error(file + ' 超过 2 MiB');
        const item = await ModApi.unpack(new Uint8Array(await fs.readFile(file)));
        const modules = Array.isArray(item.logic) ? item.logic : [];
        if (modules.length) {
            // ZIP import already verified length and digest; a bare JSON manifest cannot carry module bytes.
            if (file.toLowerCase().endsWith('.json')) throw Error(file + ' 声明了逻辑模块但没有模块字节，请打包为 ZIP');
        }
        ModManifest.presets(item.rules, Q);
        items.push(item);
    }
    const { overrides, modules } = ModApi.analyze(items, APP_VERSION);
    console.log('通过', APP_VERSION, items.map((m) => m.id).join(', '), modules.length ? '· 逻辑模块 ' + modules.length + ' 个（仅静态校验，未执行）' : '');
    for (const o of overrides) console.log(o.to, '覆盖', o.from, o.name);
}
check(process.argv.slice(2)).catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
});
