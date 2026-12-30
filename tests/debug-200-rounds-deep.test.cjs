'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const readSite = (rel) => fs.readFileSync(path.join(ROOT, 'site', rel), 'utf8');
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, 'src', rel), 'utf8');

test('第 101–200 轮全方位深度 Debug 回归测试', async (t) => {
    await t.test('[D-01/D-11/D-20] Navigation.dateAfter 浮点边界规范化、负年份月份与零长度航段防 NaN', () => {
        const navSrc = readSite('engine/core/navigation.js');
        const sandbox = {
            console, Math, Number, Array, Float64Array, Float32Array, Int32Array, Uint8Array, Map, Set, Object, RangeError, Error,
            Hydro: { Heap: class {} },
            HistoryDate: { month: () => 1 }
        };
        sandbox.self = sandbox;
        sandbox.globalThis = sandbox;
        vm.runInNewContext(navSrc, sandbox);
        const Nav = sandbox.Navigation;
        assert.ok(Nav && typeof Nav.dateAfter === 'function', 'Navigation.dateAfter 必须导出');

        // 复现非整数年长 daysPerYear = 302.59 下的 -1.1368e-13 浮点下溢（旧版产出 day = 0）
        const cal = { daysPerYear: 302.59, hoursPerDay: 24 };
        const epsBelow = 3 * 302.59 - Math.pow(2, -43);
        const res1 = Nav.dateAfter({ year: 100, day: 1, hour: 0 }, epsBelow, cal);
        assert.ok(res1.day >= 1 && res1.day <= Math.ceil(cal.daysPerYear), `day 越界: ${JSON.stringify(res1)}`);
        assert.ok(res1.hour >= 0 && res1.hour < cal.hoursPerDay, `hour 越界: ${JSON.stringify(res1)}`);

        // 复现 hour 舍入达到 24 时自动进位
        const res2 = Nav.dateAfter({ year: 100, day: 1, hour: 23.999999999999996 }, 0, cal);
        assert.ok(res2.day >= 1 && res2.day <= Math.ceil(cal.daysPerYear), `day 进位后越界: ${JSON.stringify(res2)}`);
        assert.ok(res2.hour >= 0 && res2.hour < cal.hoursPerDay, `hour 进位后越界: ${JSON.stringify(res2)}`);

        // 校验跨海零跨度保护与 Dijkstra 跳过过期堆顶及负年份月份双模
        assert.match(navSrc, /if\s*\(\s*hp\.top\s*>\s*dist\[u\]\s*\)\s*continue/, 'roadRoute 须跳过过期堆顶');
        assert.match(navSrc, /span\s*>\s*1e-12/, '跨海航段插值须保护零分母');
        assert.match(navSrc, /\(Math\.floor\(year \* 12 \+ 1e-7\) % 12 \+ 12\) % 12 \+ 1/, 'historyRouter 须对负年份月份双模');
    });

    await t.test('[D-02/D-03/D-04] 历史区域动态步长防 65536 碰撞、跨 0° 质心归一化与运河线性扫线', () => {
        const regions = readSite('engine/core/history/regions.js');
        const worksSim = readSite('engine/core/history/works-sim.js');
        const worksGeo = readSite('engine/core/history/works-geo.js');
        const outline = readSite('engine/core/history/outline.js');
        assert.match(regions, /pairStride\s*=\s*Math\.max\(65536,\s*nR\s*\+\s*1\)/, 'regions.js 须使用动态 pairStride');
        assert.match(regions, /Math\.floor\(key\s*\/\s*pairStride\)/, 'regions.js 解码高位须用 Math.floor');
        assert.match(regions, /cx\s*>=\s*2\s*\*\s*W\s*\?\s*cx\s*-\s*2\s*\*\s*W\s*:\s*cx/, 'R.cx 须防跨 0° 经线越界');
        assert.match(worksSim, /Math\.round\(dx\s*\*\s*t\)/, 'workSites 运河扫线须按线性插值');
        assert.match(worksSim, /pairStride\s*=\s*Math\.max\(65536,\s*nR\s*\+\s*1\)/, 'works-sim 须使用动态 pairStride');
        assert.match(worksGeo, /pairStride\s*=\s*Math\.max\(65536,\s*\(R\.nR\s*\|\|\s*0\)\s*\+\s*1\)/, 'works-geo 须使用动态 pairStride');
        assert.match(outline, /nR\s*<\s*65535\s*\?\s*new Uint16Array\(FW \* FH\)\s*:\s*new Uint32Array\(FW \* FH\)/, 'outline.rasterize 须自适应 Uint32Array');
    });

    await t.test('[D-05/D-06/D-07/D-08/D-09/D-10/D-17/D-18/D-19/D-21] 历史政权/法理/军事/人物/魔法/奇观/省域内核守卫', () => {
        const polity = readSite('engine/core/history/polity.js');
        const dejure = readSite('engine/core/history/dejure.js');
        const military = readSite('engine/core/military.js');
        const life = readSite('engine/core/life.js');
        const magic = readSite('engine/core/magic.js');
        const wonders = readSite('engine/core/history/wonders.js');
        const provRegime = readSite('engine/core/history/province-regime.js');

        assert.match(polity, /owner\[seatCap\]\s*!==\s*nd/, 'dynasty 改朝换代须检查新都 seatCap');
        assert.match(polity, /seatCap\s*===\s*q\.cap\s*&&\s*former\s*>=\s*0/, '迁都时不得将旧都城池覆写新都');
        assert.match(polity, /ptype\[p\]\s*!==\s*["']pastoral["']\s*&&\s*!looseAt\(q,\s*y\)/, 'reviewCapitals 不得对未立国松散部落强行迁都至城邑');
        assert.match(polity, /if\s*\(!\(w\[i\]\s*>\s*0\)\)\s*continue;/, 'colonize 轮盘赌须过滤 0 权重目标');
        assert.doesNotMatch(polity, /if\s*\(c\.status\s*===\s*'won'\)\s*\{\s*if\s*\(!reserve\)\s*return at;/, 'battleDate 胜仗分支不得跳过 earliest(c) 钳制');

        assert.match(dejure, /if\s*\(foundedKingdom\)\s*byTitle\s*=\s*buildByTitle\(\)/, 'dejure 步骤 5 新建王国后须重建 byTitle');
        assert.match(military, /if\s*\(!engaged\)\s*rollbackRecruitment\(rollback\);\s*chronicle\(record\d*,\s*engaged\);\s*if\s*\(engaged\)\s*\{/, '未交战流产战役不得累加 mobilized 或生成虚假 war effect');
        assert.match(life, /const city\s*=\s*h\.cities\[request\.place\.id\];\s*if\s*\(!city\)\s*throw Error\(["']所选城市不存在。["']\)/, 'life.choices 乡间入口须校验城市存在');
        assert.match(life, /const c\s*=\s*place\.kind\s*===\s*["']city["']\s*\?\s*h\.cities\[place\.id\]\s*:\s*null;/, 'life.sight 仅在城市节点读取 h.cities');
        assert.match(life, /if\s*\(arrT\s*>\s*end\(\)\s*\|\|\s*!Q\(\)\.exists\(target,\s*arrT\)\)/, 'life.travel 须校验 arrT <= end()');
        assert.match(magic, /if\s*\(best\s*<\s*0\)\s*best\s*=\s*fallback;/, 'magic.reconcile 须在无粗网格中心时回退最近合法格');
        assert.match(wonders, /const ck\s*=\s*String\(c\.idx\);\s*cityWonderCount\.set\(ck,/, 'cityWonderCount 阶段 A 须使用字符串键与阶段 B 统一');
        assert.match(provRegime, /seats\.length\s*>\s*1\s*&&\s*target\s*>\s*0/, 'province-regime 均衡迭代须保护 target > 0 防 NaN');
    });

    await t.test('[D-12/D-13/D-14/D-15/D-16] 物理模拟/灾害校验/水系截断/渲染补丁边界', () => {
        const render = readSite('engine/core/render.js');
        const planet = readSite('engine/core/planet.js');
        const hazards = readSite('engine/core/hazards.js');
        const hydro = readSite('engine/core/hydro.js');

        assert.match(render, /wrapX\s*=\s*true/, 'lakeDepth 须支持 wrapX 开关');
        assert.match(render, /lakeDepth\(lake,\s*size,\s*cw,\s*ch,\s*(?:undefined|void 0),\s*cw\s*===\s*WRen\)/, 'patchLakeDepth 非全宽窗口不得东西环绕');
        assert.match(render, /const rectSum\s*=/, 'renderTerrainPatchBody 须按经度环绕查修改掩膜前缀和');
        assert.match(planet, /Math\.acos\(Math\.max\(-1,\s*Math\.min\(1,\s*base\.c\[2\]\)\)\)/, 'planet Math.acos 须钳制 [-1, 1]');
        assert.match(planet, /Math\.asin\(Math\.max\(-1,\s*Math\.min\(1,\s*c\[2\]\)\)\)/, 'planet Math.asin 须钳制 [-1, 1]');
        assert.match(hazards, /id\.geoMods\s*!==\s*\(cfg\.geoMods\s*\?\s*JSON\.stringify\(cfg\.geoMods\)\s*:\s*(?:undefined|void 0)\)/, 'validateSnapshotGeo 须兼容 geoMods === null');
        assert.doesNotMatch(hydro, /cells\.push\(\.\.\.r\.cutCells\.cells\)/, 'riverCutCells 不得使用扩展运算符展开大数组防爆栈');
        assert.match(hydro, /\(col % W \+ W\) % W/, 'riverCutCells 经度索引须双模');
    });

    await t.test('[E-01~E-19] 创作台魔晶矿 Int32Array、导出扫描可取消与跨日界线、嵌字与证据笔记完整守卫', () => {
        const studio = readSite('engine/app/creation-studio.js');
        const analysisWorker = readSite('engine/app/creation-analysis-worker.js');
        const terrainAnalysis = readSite('engine/app/terrain-analysis.js');
        const mapImport = readSite('engine/app/map-import.js');
        const exportStudio = readSite('engine/app/export-studio.js');
        const inscribe = readSite('engine/app/inscribe.js');
        const mapJs = readSite('engine/app/map.js');
        const mainJs = readSite('engine/app/main.js');
        const layerExport = readSite('engine/app/map-layer-export.js');
        const evidence = readSite('engine/evidence/evidence.js');

        // E-01: 关魔法清除魔晶矿必须是 Int32Array
        assert.match(studio, /d\.geoOreIdx\s*=\s*Int32Array\.from\(keepIdx\)/, '关闭魔法清除魔晶矿须产出 Int32Array');
        assert.doesNotMatch(studio, /d\.geoOreIdx\s*=\s*Uint32Array\.from\(keepIdx\)/, '不得写入 Uint32Array 触发 validateGeoSim 崩溃');
        // E-04/E-05/E-06
        assert.match(studio, /holdBusy\(["']正在准备省会评估…["'],\s*session\)/, '跨省拖城市异步期间须持 busy 锁');
        assert.match(studio, /S\.A\s*=\s*null;\s*S\.analysisRev\s*=\s*-1;/, 'resampleTo 须立即清空旧尺寸 S.A');
        assert.match(studio, /clearTimeout\(closing\.coastTimeout\)/, 'close() 须清理 coastTimeout');
        // E-07
        assert.match(analysisWorker, /cachedInstance/, '地形分析 Worker 须缓存复用 WASM Instance');
        assert.match(terrainAnalysis, /disposeWorker/, 'TerrainAnalysis 须支持常驻池与显式释放');
        // E-08
        assert.match(mapImport, /warmingSerial/, 'MapImport.warm 须按 serial+input 去重而非永久布尔锁');
        // E-02/E-03/E-18
        assert.match(exportStudio, /Promise\.race\(\[scanRange\(\),\s*j\.cancelPromise\]\)/, 'exportGray 等待扫描须响应取消');
        assert.match(exportStudio, /wrapShifts\s*=\s*\[-w\.W\s*-\s*sh,\s*-sh,\s*w\.W\s*-\s*sh\]/, 'overlayPainter 须覆盖三份日界线拷贝');
        assert.match(exportStudio, /Math\.min\(3e7,\s*Math\.max\(2e5,/, 'rate 计算须有下限与区间钳制');
        // E-09/E-10/E-15/E-16/E-19
        assert.match(inscribe, /raw\.pts\.length\s*<\s*1\s*\|\|\s*raw\.pts\.length\s*>\s*64/, 'normalizeItem 须拒绝空 pts');
        assert.match(inscribe, /lastRenderedListLv/, 'syncZoom 仅跨级变化重绘清单防打断搜索输入');
        assert.match(inscribe, /ev\?\.type\s*===\s*["']pointercancel["']/, 'inscribe 须在 pointercancel 时回滚拖拽');
        assert.match(mapJs, /this\.app\.tool\s*===\s*["']measure["']\s*\|\|\s*this\.app\.tool\s*===\s*["']inscribe["']/, 'dblclick 须屏蔽 inscribe 工具');
        assert.match(mainJs, /id\.startsWith\(["']confed:["']\)/, 'onRename 须把 confed: 重定向到主国');
        assert.match(mapJs, /const tiltFromVert\s*=\s*Math\.atan2\(dx,/, '自定义竖排嵌字须采用垂直零基准算法');
        assert.match(layerExport, /const tiltFromVert\s*=\s*Math\.atan2\(dx,/, '导出独立嵌字图层须同步垂直零基准算法');
        // E-11/E-12/E-13/E-14/E-17
        assert.match(evidence, /missingPhotos/, 'evidence.js 须为缺失照片建负缓存');
        assert.match(evidence, /MAX_PHOTO_BYTES/, 'evidence.js 须限制上传照片大小上限');
        assert.match(evidence, /img\.naturalWidth\s*>=\s*1\s*&&\s*img\.naturalHeight\s*>=\s*1/, 'evidence.js 须拒绝 0×0 图像');
        assert.match(evidence, /ev\.pointerId\s*!==\s*pointerId/, 'evidence.js onWindowDrag 须严格过滤 pointerId');
        assert.match(evidence, /if\s*\(board\s*&&\s*!next\)\s*world\.open\s*=\s*prevOpen;/, 'switchBoard 切回世界须保留最新面板开关态');
        assert.match(evidence, /if\s*\(!S\.sel\)\s*return;/, '浮动工具条 input 须判空 S.sel');
    });

    await t.test('[F-02~F-19 & R-01~R-08] 实景显存防漏、城镇空守卫、堆自动扩容、模组 SW/Worker 与前批 8 项次生修补', () => {
        const mapDetail = readSite('engine/app/map-detail.js');
        const townSite = readSite('engine/town/site.js');
        const townEstate = readSite('engine/town/capital-estate.js');
        const townFortify = readSite('engine/town/fortify.js');
        const townLandform = readSite('engine/town/landform.js');
        const townLandmark = readSite('engine/town/landmark-terrain.js');
        const townFrontage = readSite('engine/town/river-frontage.js');
        const townPalace = readSite('engine/town/palace-lake-access.js');
        const cityNaturals = readSite('engine/app/city-naturals.js');
        const terrainSurface = readSite('engine/app/terrain-surface.js');
        const resourceLib = readSite('engine/app/resource-lib.js');
        const worldStore = readSite('engine/app/world-store.js');
        const tileStore = readSite('engine/app/tile-store.js');
        const mainJs = readSite('engine/app/main.js');
        const siteJs = readSite('app/site.js');
        const bridgeJs = readSite('app/engine-bridge.js');
        const modLaunch = readSite('engine/app/mod-launch.js');
        const modManager = readSite('engine/app/mod-manager.js');
        const modNav = readSite('app/mod-navigation.js');
        const swJs = readSite('__mods/sw.js');

        // R-01 ~ R-08 次生隐患
        assert.match(terrainSurface, /uniform vec2 realmSpan;/, 'R-01: 3D 魔力场须用真实世界跨度 realmSpan 归一化');
        assert.match(terrainSurface, /\(grid\.xy\+uv\*grid\.zw\)\/realmSpan/, 'R-01: realmCoverage 不得依赖降采样后的 textureSize');
        assert.match(mainJs, /人文修改已保存到存档，但工作线程确认异常/, 'R-02: applyCreationCurrent 已落盘确认失败须完成刷图与提示');
        assert.match(mainJs, /appMain\.data\s*=\s*null;\s*appMain\.state\s*=\s*null;/, 'R-03: abortGeneration 重启 Worker 后须清理空壳世界引用');
        assert.match(bridgeJs, /send\('world-cleared'\)/, 'R-03: engine-bridge 须通知外壳世界已清空');
        assert.match(siteJs, /else if \(msg\.type === 'world-cleared'\)/, 'R-03: 外壳须处理 world-cleared 消息');
        assert.match(resourceLib, /else\s*changes\.delete\(item\.id\);/, 'R-05: 恢复共用产物时回到内置默认的联产品须从 changes 移除');
        assert.match(siteJs, /if \(storageStale\)\s*setStorageStatus\(/, 'R-06: 跨窗停写后重开弹窗须保留红字警示');
        assert.match(worldStore, /committedEarthRevision/, 'R-07: saveEarth 须配单调修订守卫');
        assert.match(tileStore, /name === ["']QuotaExceededError["']\) \{\s*writable = false;\s*evictHalf\(target\);/, 'R-08: QuotaExceededError 须先停写再淘汰');

        // F-02, F-03, F-14
        assert.match(mapDetail, /drainWarmMsg/, 'F-02: warmWorker 空窗期须主动 close 迟到 ImageBitmap');
        assert.match(mapDetail, /Math\.max\(f\.half\s*\*\s*0\.1,\s*f\.half\s*-\s*Math\.abs\(bounds\.cx\)\)/, 'F-03: 深层覆盖倍率分母须钳制为正');
        assert.match(mapDetail, /if \(this\.inTerrain\) this\.release\(\);/, 'F-14: 3D 城景内 go() 须保留原书签并先释放旧城景');
        // F-04, F-05, F-06, F-15, F-16, F-17, F-18
        assert.match(townSite, /site\.fine\?\.cd\s*\?\?\s*null/, 'F-04: buildCostJs 须判空 site.fine?.cd');
        assert.match(townEstate, /const courtyardInset = insetEdges\(/, 'F-05: buildCapitalEstate 须判空 courtyardInset');
        assert.match(townEstate, /if \(!site\.fine\) return null;/, 'F-18: bankSlot 须判空 site.fine');
        assert.match(townFortify, /const form\d* = forms\[c\.magicCity\.key\];\s*if \(form\d*\)/, 'F-06: magicCity.key 须判空防未知键解构崩溃');
        assert.match(townLandform, /limit \*= 2;/, 'F-16: lfHeap 须支持自动扩容');
        assert.match(townLandform, /if \(!Number\.isFinite\(Z\[k\]\)\) Z\[k\] = Eref\[k\];/, 'F-16: shapeLand 须回填非有限高程');
        assert.match(townLandmark, /max\(abs\(x\),\s*abs\(y\)\)\s*\+\s*radius\s*>\s*half\s*-\s*cell/, 'F-17: 浮冰采样须做外圈边界检查');
        assert.match(townFrontage, /if \(!fine\) return \[\];/, 'F-18: shoreFrontages 须判空 fine');
        assert.match(townPalace, /site\.fine \? site\.fbil\(site\.fine\.wd/, 'F-18: parkNavigation 须判空 site.fine');
        assert.match(cityNaturals, /if \(ix < 0 \|\| ix >= g\.n \|\| iy < 0 \|\| iy >= g\.n\)/, 'F-15: 3D 奇观网格采样须做边界检查');
        // F-10, F-11, F-12, F-13, F-19
        assert.match(swJs, /check\(entry && entry\.kind === 'html'\)/, 'F-11: mod-ticket 须判空 entry');
        assert.match(swJs, /Cross-Origin-Resource-Policy', 'same-origin'/, 'F-11: SW original() 透传分支须补安全头');
        assert.match(modLaunch, /let settled = false;/, 'F-12: withWorker 须在超时/错误时终止旧 Worker 防止串包');
        assert.match(modNav, /__modWrappedPaths/, 'F-13: Android 原生 iframe 导航须传入 wrapped 校验');
        assert.match(modManager, /draftImports\.add\(p\.ref\.content\);\s*checkedUndo\.delete\(p\.ref\.content\);/, 'F-19: #mcMerge 恢复包须触发恢复资料补建');
    });

    await t.test('[E-14/E-17 行为实测] 证据笔记 normDoc 清理损坏空 photo.id 且 photosFor 忽略空引用', () => {
        const evidenceSrc = readSite('engine/evidence/evidence.js');
        // 抽取 safeToken / cleanHtmlString / emptyDoc / normDoc 进行真实执行检验
        const mNorm = evidenceSrc.match(/function normDoc\(d\)[\s\S]*?\n    \}/);
        assert.ok(mNorm, '应能定位 normDoc');
        const sandbox = {
            Number, Array, Object, Math, String, RegExp,
            clamp: (v, a, b) => Math.max(a, Math.min(b, v)),
            safeToken: (s, fb) => (typeof s === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(s) ? s : fb),
            safeColor: (s, fb) => (typeof s === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fb),
            cleanHtmlString: (s) => String(s || ''),
            emptyDoc: () => ({ v: 1, seq: 1, items: [], pins: [], threads: [], marks: [] })
        };
        vm.runInNewContext(mNorm[0] + '\nthis.normDoc = normDoc;', sandbox);
        const doc = sandbox.normDoc({
            v: 1,
            items: [
                {
                    id: 'i1', x: 1, y: 2, h: 40,
                    photo: { id: '!!!bad-token!!!', filter: 'none' },
                    blocks: [
                        { type: 'photo', photo: '   ', filter: 'none' },
                        { type: 'photo', photo: 'ph123abc', filter: 'copy' },
                        { type: 'text', html: 'hello' }
                    ]
                }
            ]
        });
        assert.equal(doc.items[0].photo, undefined, '损坏的 photo.id 必须被移除而非归一化成空串阻断导出');
        assert.equal(doc.items[0].blocks.length, 2, '损坏空 photo 块必须被过滤');
        assert.equal(doc.items[0].blocks[0].photo, 'ph123abc', '合法 photo 块必须完整保留');
    });

    await t.test('[F-16 行为实测] 城镇地形生成器 lfHeap 超过初始容量自动扩容不丢节点', () => {
        const landformSrc = readSrc('town/landform.ts');
        const mHeap = landformSrc.match(/function lfHeap\(cap: number\)[\s\S]*?\n  \}/);
        assert.ok(mHeap, '应能定位 lfHeap');
        const js = mHeap[0]
            .replace('cap: number', 'cap')
            .replace('k: number, v: number', 'k, v');
        const sandbox = { Int32Array, Float64Array, Math };
        vm.runInNewContext(js + '\nthis.lfHeap = lfHeap;', sandbox);
        const h = sandbox.lfHeap(4);
        for (let i = 100; i >= 1; i--) h.push(i, i * 0.5);
        assert.equal(h.size(), 100, '超出初始容量 4 时必须自动扩容且不丢任何节点');
        const popped = [];
        while (h.size()) popped.push(h.pop());
        assert.equal(popped.length, 100);
        assert.equal(popped[0], 1);
        assert.equal(popped[99], 100);
    });
});
