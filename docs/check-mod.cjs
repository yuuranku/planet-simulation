const fs = require('node:fs/promises');
global.window = {};
require('../site/engine/core/mod-manifest.js');
require('../site/engine/app/config.js');
const {APP_VERSION, Q} = window.Config;

async function check(files) {
    if (!files.length) throw Error('用法 node docs/check-mod.cjs mod.json [子包.zip ...]');
    const items = [];
    for (const file of files) {
        if ((await fs.stat(file)).size > 524288) throw Error(file+' 超过 512 KiB');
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
