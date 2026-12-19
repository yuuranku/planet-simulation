'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { seal, open } = require('../scripts/seal-diagnostics-symbols.cjs');
test('私有符号归档加密认证并拒绝错误密码和篡改', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'planet-symbol-test-'));
    try {
        const src = path.join(tmp, 'source'), enc = path.join(tmp, 'symbols.sym'), dest = path.join(tmp, 'restored');
        fs.mkdirSync(src);
        for (const name of ['index.json', 'main.json', 'globe-bundle.js.json']) fs.writeFileSync(path.join(src, name), name);
        const password = 'a-long-test-password-for-archive';
        seal(src, enc, password);
        assert.throws(() => open(enc, dest, 'wrong'));
        open(enc, dest, password);
        for (const name of fs.readdirSync(src)) assert.deepEqual(fs.readFileSync(path.join(src, name)), fs.readFileSync(path.join(dest, name)));
        const buf = fs.readFileSync(enc);
        buf[buf.length - 1] ^= 1;
        fs.writeFileSync(enc, buf);
        assert.throws(() => open(enc, path.join(tmp, 'tampered'), password));
        assert.throws(() => seal(src, enc, 'short'));
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

