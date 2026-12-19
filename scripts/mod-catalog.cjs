'use strict';
const fs = require('node:fs'),
    path = require('node:path'),
    crypto = require('node:crypto');
function catalogFiles(root) {
    const files = Object.create(null);
    function walk(folder) {
        for (const item of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
            const file = path.join(folder, item.name),
                p = path.relative(root, file).split(path.sep).join('/');
            if (
                /^engine\/(?:app\/parts|core\/(?:history\/)?parts|town\/lab)\//.test(p) ||
                item.name.startsWith('.') ||
                item.isSymbolicLink() ||
                p === 'mod-catalog.json'
            )
                continue;
            if (item.isDirectory()) walk(file);
            else if (item.isFile()) files[p] = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
        }
    }
    walk(root);
    return files;
}
module.exports = { catalogFiles };
if (require.main === module) {
    const root = path.resolve(__dirname, '../site');
    if (process.argv.includes('--if-built') && !fs.existsSync(path.join(root, 'engine/app/config.js'))) process.exit(0);
    const files = catalogFiles(root);
    const game = fs
        .readFileSync(path.join(root, 'engine/app/config.js'), 'utf8')
        .match(/APP_VERSION\s*=\s*['"]([\d.]+)['"]/)[1];
    fs.writeFileSync(path.join(root, 'mod-catalog.json'), JSON.stringify({ game, files }));
}
