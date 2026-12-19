'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const names = ['index.json', 'main.json', 'globe-bundle.js.json'];
const magic = Buffer.from('PLANETSYM1');
function seal(dir, output, password) {
    if (!password || password.length < 24) throw Error('归档密码至少需要 24 个字符');
    const data = Buffer.from(JSON.stringify(Object.fromEntries(names.map(n => [n, fs.readFileSync(path.join(dir, n)).toString('base64')]))));
    const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
    const key = crypto.scryptSync(password, salt, 32);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
    fs.writeFileSync(output, Buffer.concat([magic, salt, iv, cipher.getAuthTag(), encrypted]), { flag: 'wx' });
}
function open(input, dir, password) {
    if (!password) throw Error('缺少归档密码');
    const buf = fs.readFileSync(input);
    if (buf.length < 54 || !buf.subarray(0, 10).equals(magic)) throw Error('归档格式无效');
    const key = crypto.scryptSync(password, buf.subarray(10, 26), 32);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(26, 38));
    decipher.setAuthTag(buf.subarray(38, 54));
    const data = JSON.parse(Buffer.concat([decipher.update(buf.subarray(54)), decipher.final()]).toString('utf8'));
    if (Object.keys(data).length !== names.length || names.some(n => typeof data[n] !== 'string')) throw Error('归档内容无效');
    fs.mkdirSync(dir, { recursive: false });
    for (const n of names) fs.writeFileSync(path.join(dir, n), Buffer.from(data[n], 'base64'), { flag: 'wx' });
}
if (require.main === module) {
    try {
        const [mode, a, b] = process.argv.slice(2);
        if (!a || !b || !['seal', 'open'].includes(mode)) throw Error('用法 seal|open 输入 输出，密码由 DIAGNOSTICS_ARCHIVE_PASSWORD 提供');
        (mode === 'seal' ? seal : open)(a, b, process.env.DIAGNOSTICS_ARCHIVE_PASSWORD);
    } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { seal, open };

