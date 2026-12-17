'use strict';
// Minimal WebAssembly fixture builder for third-stage tests. No toolchain or external sample required.
const crypto = require('node:crypto');
const zlib = require('node:zlib');

function uleb(n) {
  const out = [];
  let v = n >>> 0;
  do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; out.push(b); } while (v);
  return Buffer.from(out);
}
function sleb(n) {
  const out = [];
  let v = BigInt(n);
  for (;;) {
    const byte = Number(v & 0x7fn);
    v >>= 7n;
    const done = (v === 0n && !(byte & 0x40)) || (v === -1n && (byte & 0x40));
    out.push(done ? byte : byte | 0x80);
    if (done) break;
  }
  return Buffer.from(out);
}
function str(s) { const b = Buffer.from(s, 'utf8'); return Buffer.concat([uleb(b.length), b]); }
function section(id, payload) { return Buffer.concat([Buffer.from([id]), uleb(payload.length), payload]); }
function vec(items) { return Buffer.concat([uleb(items.length), ...items]); }
function crc32(buf) {
  let crc = -1;
  for (const b of buf) { crc ^= b; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
  return (~crc) >>> 0;
}
// Builds a module exporting memory/alloc/run. run returns a fixed JSON document stored in memory.
function makeWasm(output, opts = {}) {
  const text = typeof output === 'string' ? output : JSON.stringify(output);
  const data = Buffer.from(text, 'utf8');
  const dataOffset = 4096;
  const allocBase = dataOffset + data.length + 16;
  const types = section(1, vec([
    Buffer.from([0x60, 1, 0x7f, 1, 0x7f]),
    Buffer.from([0x60, 1, 0x7f, 1, 0x7e]),
    ...(opts.extraType ? [Buffer.from([0x60, 0, 1, 0x7f])] : []),
  ]));
  const imports = opts.imports ? section(2, vec([Buffer.concat([str('env'), str('now'), Buffer.from([0x00]), uleb(2)])])) : Buffer.alloc(0);
  const functionTypes = opts.imports ? [0, 1] : [0, 1];
  const funcs = section(3, vec(functionTypes.map(uleb)));
  const memory = opts.noMax
    ? section(5, vec([Buffer.concat([Buffer.from([0x00]), uleb(1)])]))
    : section(5, vec([Buffer.concat([Buffer.from([0x01]), uleb(1), uleb(4)])]));
  const globals = section(6, vec([Buffer.concat([Buffer.from([0x7f, 0x01, 0x41]), sleb(allocBase), Buffer.from([0x0b])])]));
  const baseIndex = opts.imports ? 1 : 0;
  const exportsList = [
    Buffer.concat([str('memory'), Buffer.from([0x02]), uleb(0)]),
    Buffer.concat([str('alloc'), Buffer.from([0x00]), uleb(baseIndex)]),
    Buffer.concat([str('run'), Buffer.from([0x00]), uleb(baseIndex + 1)]),
  ];
  if (opts.extraExport) exportsList.push(Buffer.concat([str('evil'), Buffer.from([0x00]), uleb(baseIndex)]));
  const exports = section(7, vec(exportsList));
  const allocInstr = Buffer.concat([
    Buffer.from([0x23, 0x00, 0x21, 0x01]), // p = global.get 0
    Buffer.from([0x23, 0x00, 0x20, 0x00, 0x6a, 0x41, 0x04, 0x6a, 0x41, 0x7c, 0x71, 0x24, 0x00]), // hp = (hp + len + 4) & -4
    Buffer.from([0x20, 0x01, 0x0b]), // return p
  ]);
  const allocBodyBytes = Buffer.concat([Buffer.from([0x01, 0x01, 0x7f]), allocInstr]);
  const runInstr = opts.infiniteLoop
    ? Buffer.concat([Buffer.from([0x00]), Buffer.from([0x03, 0x40, 0x0c, 0x00, 0x0b, 0x42, 0x00, 0x0b])])
    : (opts.rawResult !== undefined
      ? Buffer.concat([Buffer.from([0x00, 0x42]), sleb(opts.rawResult), Buffer.from([0x0b])])
      : Buffer.concat([Buffer.from([0x00, 0x42]), sleb((BigInt(opts.badPointer ? 100000 : dataOffset) << 32n) | BigInt(data.length)), Buffer.from([0x0b])]));
  const code = section(10, vec([Buffer.concat([uleb(allocBodyBytes.length), allocBodyBytes]), Buffer.concat([uleb(runInstr.length), runInstr])]));
  const dataSection = opts.noData ? Buffer.alloc(0) : section(11, vec([Buffer.concat([Buffer.from([0x00, 0x41]), sleb(dataOffset), Buffer.from([0x0b]), uleb(data.length), data])]));
  const body = Buffer.concat([types, imports, funcs, memory, globals, exports, code, dataSection]);
  return Buffer.concat([Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]), body]);
}
function makeZip(files) {
  const locals = [], centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = Buffer.from(name, 'utf8');
    const raw = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const data = zlib.deflateRawSync(raw);
    const crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8); local.writeUInt32LE(crc, 14); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10); central.writeUInt32LE(crc, 16); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBytes.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, data); centrals.push(central, nameBytes);
    offset += local.length + nameBytes.length + data.length;
  }
  const cd = Buffer.concat(centrals), body = Buffer.concat(locals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(Object.keys(files).length, 8); eocd.writeUInt16LE(Object.keys(files).length, 10);
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(body.length, 16);
  return Buffer.concat([body, cd, eocd]);
}
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');
function logicDecl(bytes, overrides = {}) {
  return {
    id: 'fixture', file: 'logic/fixture.wasm', sha256: sha256(bytes), bytes: bytes.length,
    permissions: ['read', 'write', 'register', 'render', 'interact', 'persist', 'advance'],
    phases: ['world.beforeCreate', 'world.afterCreate', 'human.afterCreate', 'history.afterSolve', 'world.edit', 'world.export', 'world.unload', 'tick'],
    stateSchema: 1, apiVersion: '1.0.0', abi: 1, ...overrides,
  };
}
function manifest(id, decl, extra = {}) {
  return { schema: 2, id, name: id, version: '1.0.0', apiVersion: '1.0.0', gameVersions: ['1.7.0.5'], requires: {}, conflicts: [], loadAfter: [], rules: {}, logic: [decl], ...extra };
}
module.exports = { makeWasm, makeZip, sha256, logicDecl, manifest, crc32 };
