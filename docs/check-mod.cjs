const fs = require('node:fs/promises');
const {existsSync} = require('node:fs');
const path = require('node:path');
for (const file of ['core/mod-manifest.js','app/config.js']) {
    if (!existsSync(path.join(__dirname,'../site/engine',file))) {
        console.error('缺少构建产物，请先运行 npm ci 和 npm run build:all');
        process.exit(1);
    }
}
global.window = globalThis;
global.self = globalThis;
require('../site/engine/core/human-rules.js');
require('../site/engine/core/mod-manifest.js');
require('../site/engine/app/config.js');
const {APP_VERSION, Q} = window.Config;

async function check(files) {
    if (!files.length) throw Error('用法 node docs/check-mod.cjs mod.json [子包.zip ...]');
    const items = [];
    for (const file of files) {
        const stat = await fs.stat(file);
        if (stat.isDirectory()) throw Error(file+' 是目录，请传入 .json 或 .zip 文件');
        if (stat.size > 524288) throw Error(file+' 超过 512 KiB');
        const item = await ModManifest.unpack(await fs.readFile(file));
        ModManifest.presets(item.rules,Q);
        items.push(item);
    }
    const {overrides} = ModManifest.analyze(items,APP_VERSION);
    console.log('通过', APP_VERSION, items.map(m=>m.id).join(', '));
    for (const o of overrides) console.log(o.to,'覆盖',o.from,o.name);
}
check(process.argv.slice(2)).catch(e => {
    console.error(e.message);
    process.exitCode = 1;
});
