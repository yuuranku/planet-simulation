// 100 轮全方位深度 Debug 自动化回归测试套件（涵盖代码层、操作层、报错源头反推：战区 S / A / B / C）
'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');

const ROOT = path.resolve(__dirname, '..');
const read = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

let passed = 0;
const failures = [];
async function test(name, fn) {
    try {
        await fn();
        passed++;
        console.log('  PASS', name);
    } catch (err) {
        failures.push({ name, err });
        console.error('  FAIL', name, '-', err && err.message ? err.message : err);
    }
}

// 构造含标准 Data Descriptor (bit 3) 与 ZIP Comment 的 ZIP 字节流（测试 mod-archive / mod-manifest 兼容性）
function buildZipWithDataDescriptorAndComment(entries, comment = 'built-by-macos-stream') {
    const crcTable = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        crcTable[i] = c >>> 0;
    }
    const crc32 = buf => {
        let c = 0xffffffff;
        for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
        return (c ^ 0xffffffff) >>> 0;
    };
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    for (const { name, content, deflate = false, ddWithSig = true, encrypted = false } of entries) {
        const nameBytes = Buffer.from(name, 'utf8');
        const raw = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
        const crc = crc32(raw);
        const packed = deflate ? zlib.deflateRawSync(raw) : raw;
        const method = deflate ? 8 : 0;
        const flags = (encrypted ? 1 : 0) | 0x0008 | 0x0800; // bit 3 Data Descriptor + bit 11 UTF-8
        const lfh = Buffer.alloc(30 + nameBytes.length);
        lfh.writeUInt32LE(0x04034b50, 0);
        lfh.writeUInt16LE(20, 4);
        lfh.writeUInt16LE(flags, 6);
        lfh.writeUInt16LE(method, 8);
        lfh.writeUInt32LE(0, 14); // bit 3: LFH 内 crc/packed/size 置 0
        lfh.writeUInt32LE(0, 18);
        lfh.writeUInt32LE(0, 22);
        lfh.writeUInt16LE(nameBytes.length, 26);
        lfh.writeUInt16LE(0, 28);
        nameBytes.copy(lfh, 30);

        const dd = Buffer.alloc(ddWithSig ? 16 : 12);
        if (ddWithSig) {
            dd.writeUInt32LE(0x08074b50, 0);
            dd.writeUInt32LE(crc, 4);
            dd.writeUInt32LE(packed.length, 8);
            dd.writeUInt32LE(raw.length, 12);
        } else {
            dd.writeUInt32LE(crc, 0);
            dd.writeUInt32LE(packed.length, 4);
            dd.writeUInt32LE(raw.length, 8);
        }

        const cd = Buffer.alloc(46 + nameBytes.length);
        cd.writeUInt32LE(0x02014b50, 0);
        cd.writeUInt16LE(20, 4);
        cd.writeUInt16LE(20, 6);
        cd.writeUInt16LE(flags, 8);
        cd.writeUInt16LE(method, 10);
        cd.writeUInt32LE(crc, 16);
        cd.writeUInt32LE(packed.length, 20);
        cd.writeUInt32LE(raw.length, 24);
        cd.writeUInt16LE(nameBytes.length, 28);
        cd.writeUInt32LE(offset, 42);
        nameBytes.copy(cd, 46);

        localParts.push(lfh, packed, dd);
        centralParts.push(cd);
        offset += lfh.length + packed.length + dd.length;
    }
    const cdBuf = Buffer.concat(centralParts);
    const commentBuf = Buffer.from(comment, 'utf8');
    const eocd = Buffer.alloc(22 + commentBuf.length);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(cdBuf.length, 12);
    eocd.writeUInt32LE(offset, 16);
    eocd.writeUInt16LE(commentBuf.length, 20);
    commentBuf.copy(eocd, 22);
    return Buffer.concat([...localParts, cdBuf, eocd]);
}

(async () => {
    console.log('=== 100 轮全方位深度 Debug 回归测试 ===');

    // ---------- 战区 B：模拟引擎 / 城镇 / 3D / 球体 ----------
    await test('[B-05] 纯 JS SHA-256 在无 crypto.subtle 非安全上下文下与 Node crypto 逐字节一致', async () => {
        const src = read('src/globe/sha256.js')
            .replace(/export\s+async\s+function\s+/g, 'async function ');
        const sandbox = {
            Uint32Array, Uint8Array, DataView, ArrayBuffer, TextEncoder, Math, String,
            globalThis: { crypto: undefined },
        };
        vm.runInNewContext(src + '; globalThis.__exports = { sha256Bytes, sha256Hex };', sandbox);
        const { sha256Hex } = sandbox.globalThis.__exports;
        for (const sample of ['', 'abc', '12345:star-1:name', '星球推演-局域网HTTP模式-无WebCrypto兜底测试'.repeat(20)]) {
            const want = crypto.createHash('sha256').update(sample, 'utf8').digest('hex');
            const got = await sha256Hex(sample);
            assert.equal(got, want, `SHA-256 mismatch for length=${sample.length}`);
        }
    });

    await test('[B-14] shoreAnchor 在极小负坐标 (-1e-17) 跨经线接缝处不产生坐标系分裂', () => {
        const code = read('site/engine/core/terrain-import.js');
        const sandbox = { Math, Map, Float32Array, Uint8Array, Uint16Array, Int32Array, Uint32Array };
        sandbox.globalThis = sandbox;
        sandbox.self = sandbox;
        vm.runInNewContext(code, sandbox);
        const W = 16, H = 8;
        const elev = new Float32Array(W * H).fill(-100);
        const wet = new Uint8Array(W * H);
        // 在最东列 (W-1, 4) 放陆地，测试 x = -1e-17 处锚定应就近命中 W-1 而非 -1
        elev[4 * W + (W - 1)] = 200;
        const anchor = sandbox.TerrainImport.shoreAnchor(W, H, elev, wet, () => 1, () => 0);
        const res = anchor(-1e-17, 4.5);
        assert.equal(res, 4 * W + (W - 1), `expected east-edge land cell, got ${res}`);
    });

    await test('[B-20] 城镇 geom.centroid 对空数组与单点数组不产生 NaN', () => {
        const code = read('site/engine/town/geom.js');
        const sandbox = { Math, Number };
        sandbox.self = sandbox;
        sandbox.globalThis = sandbox;
        vm.runInNewContext(code, sandbox);
        const empty = Array.from(sandbox.centroid([]));
        assert.deepEqual(empty, [0, 0]);
        assert.ok(Number.isFinite(empty[0]) && Number.isFinite(empty[1]));
        const single = Array.from(sandbox.centroid([12, 34]));
        assert.deepEqual(single, [12, 34]);
    });

    await test('[B-01] 历史细图 regionF 按 R.nR < 65535 自适应 Uint16Array / Uint32Array', () => {
        const src = read('src/society/history/index.ts');
        assert.match(src, /const regionF = R\.nR < 65535 \? new Uint16Array\(Hc\.regionF\.length\) : new Uint32Array\(Hc\.regionF\.length\)/);
    });

    await test('[B-02/B-09/B-10] 历史写回 community/earlyRail/equipHarbor/census 与古文明模板空值守卫', () => {
        const applySrc = read('src/society/history/apply.ts');
        assert.match(applySrc, /community:\s*Hc\.Pol\.polities\[c\.p\]\.community\?\.at\(-1\)/);
        assert.match(applySrc, /if \(G\.HistoryWorksGeo\?\.earlyRail\)/);
        assert.match(applySrc, /if \(G\.HistoryWorksGeo\?\.equipHarbor\)/);
        assert.match(applySrc, /if \(human\.economy\.trade && census\)/);
        const bridgeSrc = read('src/sim/creation-bridge.ts');
        assert.match(bridgeSrc, /community:\s*\[\]/);
        const dawnSrc = read('src/society/history/dawn.ts');
        assert.match(dawnSrc, /if \(!template\) return;/);
    });

    await test('[B-03/B-15] city-input.ts 年份下界非负钳制与 metrics?.phase 空值防护', () => {
        const src = read('src/sim/city-input.ts');
        assert.match(src, /const queryYear = year !== undefined && Number\.isFinite\(year\)/);
        assert.match(src, /const popSlot = Math\.max\(0, Math\.min\(C\.popNF - 1, M\.floor\(queryYear \/ C\.popStepF\)\)\)/);
        assert.match(src, /metrics\?\.phase/);
    });

    await test('[B-04/B-16] deep-atlas.ts 客居剪枝收敛至不动点、economy 可选链与航线 y 坐标钳制', () => {
        const src = read('src/sim/deep-atlas.ts');
        assert.match(src, /while \(D\.cities\.some\(/);
        assert.match(src, /world\.Hc\.Pol\?\.human\?\.economy\?\.trade\?\.frames/);
        assert.match(src, /y=Math\.max\(0,Math\.min\(P\.H-1,Math\.floor\(line\[k\+1\]\)\)\)/);
    });

    await test('[B-06/B-07/B-08/S-01/S-02/S-03] 3D 地形/球体/城景纹理上限、0%起伏、切后台刷新与单调时钟', () => {
        const surfSrc = read('src/ui/terrain-surface.ts');
        assert.match(surfSrc, /gl\.getParameter\(gl\.MAX_TEXTURE_SIZE\)/);
        const roadSrc = read('src/ui/terrain-roads.ts');
        assert.match(roadSrc, /gl\.getParameter\(gl\.MAX_TEXTURE_SIZE\)/);
        const viewSrc = read('src/ui/terrain-view.ts');
        assert.match(viewSrc, /if \(!\(c\.lift > 1e-9\)\) return \[gx, gy\]/);
        assert.match(viewSrc, /if \(!\(vw > 0 && vh > 0\)\) return null/);
        assert.match(viewSrc, /visibilitychange/);
        assert.match(viewSrc, /hasDynamicOverlay/);
        const citySceneSrc = read('src/ui/city-scene.ts');
        assert.match(citySceneSrc, /visibilitychange/);
        const globeSurfSrc = read('src/globe/globe-surface.js');
        assert.match(globeSurfSrc, /water\.unpackAlignment=1/);
        assert.match(globeSurfSrc, /if\(!context\)throw new Error/);
        const mwSrc = read('src/sim/market-workers.ts');
        assert.match(mwSrc, /performance\.now/);
        assert.doesNotMatch(mwSrc, /startedAt\[idx\] = Date\.now\(\)/);
    });

    await test('[B-11/B-12/B-13/B-17/B-18/B-19] Worker 空 world、historyCv.civLib、dispElev 回退、bankMask 降级、梯田零坡与 WASM >>> 0', () => {
        assert.match(read('src/sim/parts/worker/06-body.ts'), /globeAssets[\s\S]{0,80}if \(!world\) throw new Error/);
        assert.match(read('src/sim/parts/worker/03-body.ts'), /historyCv\?\.hist/);
        assert.match(read('src/sim/parts/worker/04-body.ts'), /Hy\.dispElev\?\.\[fi\] \?\? bed/);
        assert.match(read('src/sim/parts/worker/05-body.ts'), /const baseSurface = base\.display \|\| base\.full/);
        assert.match(read('src/town/worker-entry.ts'), /Math\.floor\(4096\/Math\.max\(1,size\)\)/);
        assert.match(read('src/town/skeleton.ts'), /if\(slope>1e-4\)/);
        assert.match(read('src/town/site.ts'), /path_buffer\(0\) >>> 0/);
        assert.match(read('src/town/site.ts'), /path_buffer\(4\) >>> 0/);
        assert.match(read('src/town/site.ts'), /path_buffer\(5\) >>> 0/);
        assert.match(read('src/town/site.ts'), /path_buffer\(1\) >>> 0/);
    });

    // ---------- 战区 C：存档仓库 / 数据包 / 素材库 / 模组 ZIP ----------
    await test('[C-15] mod-archive.js & mod-manifest.js 兼容标准 ZIP Data Descriptor (bit 3) 与 ZIP Comment，同时准确拒绝加密包', async () => {
        const archiveCode = read('site/engine/core/mod-archive.js');
        const sandbox = {
            Blob, Uint8Array, DataView, ArrayBuffer, TextDecoder, TextEncoder, Map, Set, Object, Array, Error, RegExp, Math,
            DecompressionStream: globalThis.DecompressionStream,
            Response: globalThis.Response,
        };
        sandbox.globalThis = sandbox;
        sandbox.window = sandbox;
        vm.runInNewContext(archiveCode, sandbox);
        const ModArchive = sandbox.ModArchive;

        const manifestJson = JSON.stringify({
            schema: 1, id: 'test-dd-mod', version: '1.0.0', name: '流式打包模组',
            kind: 'appearance', game: '>=1.7.0',
        });
        const zipBuf = buildZipWithDataDescriptorAndComment([
            { name: 'mod.json', content: manifestJson, deflate: true, ddWithSig: true },
        ], 'standard-zip-comment');
        const idx = await ModArchive.inspect(new Blob([zipBuf]));
        assert.equal(idx.kind, 'schema1');
        assert.equal(idx.manifest.id, 'test-dd-mod');

        // 12 字节无签名 Data Descriptor 同样兼容
        const zipNoSig = buildZipWithDataDescriptorAndComment([
            { name: 'mod.json', content: manifestJson, deflate: false, ddWithSig: false },
        ], 'short-dd');
        const idx2 = await ModArchive.inspect(new Blob([zipNoSig]));
        assert.equal(idx2.manifest.id, 'test-dd-mod');

        // 加密包 (bit 0) 必须拒绝且准确报「已加密 / 不要设置密码」
        const encZip = buildZipWithDataDescriptorAndComment([
            { name: 'mod.json', content: manifestJson, deflate: false, encrypted: true },
        ]);
        await assert.rejects(() => ModArchive.inspect(new Blob([encZip])), /已加密|不要设置密码/);
    });

    await test('[C-03/C-08/C-16] WorldRepository 探活失败后清空缓存可恢复重试、大 Blob 动态超时、无 Web Locks 排队', async () => {
        const repoCode = read('site/engine/app/world-repository.js');
        let calls = 0;
        const sandbox = {
            Blob, Uint8Array, ArrayBuffer, TextEncoder, TextDecoder, Map, Set, Promise, Date, Math, Object, Array, Error, RegExp,
            AbortController, setTimeout, clearTimeout, URLSearchParams, encodeURIComponent,
            crypto: globalThis.crypto,
            fetch: async (url) => {
                calls++;
                if (calls <= 2) throw new Error('temporary startup timeout');
                return {
                    ok: true,
                    status: 200,
                    headers: { get: k => k === 'X-Planet-Storage-Layout' ? 'v2' : null },
                    text: async () => 'ok',
                };
            },
        };
        sandbox.globalThis = sandbox;
        sandbox.window = sandbox;
        vm.runInNewContext(repoCode, sandbox);
        const first = await sandbox.WorldRepository.detectNative();
        assert.equal(first, false, '首次连续超时应降级 false');
        const second = await sandbox.WorldRepository.detectNative();
        assert.equal(second, true, '清除失败缓存后，服务就绪重试应恢复 true');

        const repoSrc = read('src/ui/world-repository.ts');
        assert.match(repoSrc, /Math\.min\(600000, Math\.max\(30000/);
        assert.match(repoSrc, /tx\.onerror = \(\) => reject/);
    });

    await test('[C-09/C-10/C-11/C-12/C-13/C-14/C-18] WorldStore 单调提交、world-package rawTotal、素材库删除/恢复/引用与创作台隐藏物种库', () => {
        const wsSrc = read('src/ui/world-store.ts');
        assert.match(wsSrc, /committedRevision/);
        assert.match(wsSrc, /prevBackupRaw/);
        assert.match(read('src/world-package.ts'), /rawTotal > limit/);
        const resSrc = read('src/ui/resource-lib.ts');
        assert.match(resSrc, /const hasLiveSpecies =/);
        assert.match(resSrc, /canDelete: \(l: ResourceItem\) => !builtin\(l\) && !hasLiveSpecies\(l\)/);
        assert.match(resSrc, /const fullCatalog = \[\.\.\.catalogOf/);
        assert.match(read('src/ui/species-lib.ts'), /rawList: \(\) => rawList\(\)/);
        assert.match(read('src/ui/religion-lib.ts'), /speciesLib\?\.rawList\?\.\(\)/);
        assert.match(read('src/ui/home.ts'), /speciesLib\?\.rawList\?\.\(\)/);
        assert.match(read('src/ui/magic-editor.ts'), /hideSpecies:true/);
        assert.match(read('src/ui/magic-settings.ts'), /opts\?\.hideSpecies/);
        assert.match(read('windows/server.py'), /_is_loopback_host/);
        assert.match(read('windows/server.py'), /10013, 10048/);
        assert.match(read('src/ui/tile-store.ts'), /QuotaExceededError/);
    });

    // ---------- 战区 A：UI / 操作层 / 状态管理报错反推 ----------
    await test('[A-01~A-20] 外壳看门狗解套、跨窗不锁关窗、向导 await、草稿默认网格匹配、时间线/人物/深层/军事/导出/城景防护', () => {
        const siteJs = read('site/app/site.js');
        assert.match(siteJs, /action:\s*'abort-generation'/);
        assert.match(siteJs, /let storageStale = false/);
        assert.match(siteJs, /const writeLocked = storageBusy \|\| storageStale \|\| locked/);
        assert.match(siteJs, /&_r=/);
        assert.match(siteJs, /\.finally\(\(\) => \{ if \(op\.isConnected\) op\.disabled = false; \}\)/);

        const bridgeJs = read('site/app/engine-bridge.js');
        assert.match(bridgeJs, /const visibleToast = \(\) =>/);
        assert.match(bridgeJs, /if \(action === 'abort-generation'\)/);
        assert.doesNotMatch(bridgeJs, /new Error\(byId\('toast'\)\.textContent/);

        const wizardSrc = read('src/ui/wizard.ts');
        assert.match(wizardSrc, /await G\.Studio\.blank\(/);
        assert.match(wizardSrc, /function clearLibClose\(\)/);

        const main01 = read('src/ui/parts/main/01-body.ts');
        assert.match(main01, /appMain\.abortGeneration =/);
        assert.match(main01, /committingWorld = false;\s*G\.Home\.setJob\(null\)/);

        const main03 = read('src/ui/parts/main/03-body.ts');
        assert.match(main03, /opts: \{ importedRecord: true \}/);
        assert.match(main03, /if \(committed && !persisted\)/);
        assert.match(main03, /if \(pendingGeneration \|\| committingWorld \|\| importReading \|\| applyingHuman\)/);
        assert.doesNotMatch(main03, /再打开草稿/);

        const cs06 = read('src/ui/parts/creation-studio/06-body.ts');
        assert.match(cs06, /G\.Config\.gridOf\(saved\.state\)/);

        assert.match(read('src/ui/parts/timeline/04-body.ts'), /if \(!H\) \{[\s\S]{0,120}return;/);
        assert.match(read('src/ui/parts/timeline/03-body.ts'), /if \(!el \|\| !H\)/);
        assert.match(read('src/ui/parts/timeline/01-body.ts'), /tlLoadRetry/);
        assert.match(read('src/ui/person.ts'), /const prevPeople = app\.people/);
        assert.match(read('src/ui/deep-map.ts'), /if\(!s \|\| !\(s\.country > 0\)\)return null/);
        assert.match(read('src/ui/military-panel.ts'), /该战役暂无详细战报记录/);
        assert.match(read('src/ui/export-studio.ts'), /cancelRender\?\.\(rid\)/);
        assert.match(read('src/ui/export-studio.ts'), /data-xp="retryPack"/);
        assert.match(read('src/ui/city.ts'), /城市词库脚本加载失败/);
        assert.match(read('src/ui/detail-inspector.ts'), /r\.wonderInput\?\.microWorks/);
        assert.match(read('src/ui/home.ts'), /data-recreate-key=/);
    });

    console.log(`\n总计：${passed} 项通过，${failures.length} 项失败`);
    if (failures.length) process.exit(1);
})();
