'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ self: {}, Float32Array, Uint16Array, cityProjectionGLSL: '' });
for (const file of ['town/contract.js', 'town/rng.js', 'town/landform.js', 'town/worker-entry.js', 'app/terrain-architecture.js', 'app/terrain-settlements.js', 'app/city-regional.js', 'app/city-buildings.js']) {
    const filename = path.join(__dirname, '../site/engine', file);
    vm.runInContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const { cityMeshHeights, cityHinterland, BLOCK_KIND, ROOF } = context;
const CityBuildings = vm.runInContext('CityBuildings', context);

// 西岸陆地的负水深不能压低地面，东面的水下河床必须还原到同一水面。
const shore = {
    nf: 3,
    kind: Uint8Array.of(0, 3, 3, 0, 0, 3, 0, 0, 3),
    dem: Float32Array.of(12, 4, -2, 20, 8, 0, 28, 12, 2),
    depth: Float32Array.of(-5, 4, 10, -3, 0, 8, -7, -3, 6)
};

test('城市网格在干湿交界先还原水面，再插值，精简模式保持坐标和边岸高度', () => {
    const full = cityMeshHeights(shore, 5000, false);
    const compact = cityMeshHeights(shore, 5000, true);
    assert.ok(compact.heights.length < full.heights.length);
    for (const { heights, rim } of [full, compact]) {
        const n = Math.sqrt(heights.length);
        const span = n - 1 - 2 * rim;
        const at = (x, y) => heights[(rim + span * y) * n + rim + span * x];
        assert.ok(heights.every(Number.isFinite));
        assert.deepEqual([at(0, 0), at(0, .5), at(0, 1)], [12, 20, 28]);
        assert.deepEqual([at(1, 0), at(1, .5), at(1, 1)], [8, 8, 8]);
        assert.equal(at(.25, .25), (12 + 8 + 20 + 8) / 4);
        assert.equal(at(.75, .25), 8);
        assert.equal(heights[0], at(0, 0));
        assert.equal(heights.at(-1), at(1, 1));
    }
});

test('靠岸三角形保持同一水准，海港和高地湖的船、树与码头共用平整基面', () => {
    const nf = 521, count = nf*nf;
    const f = { nf, kind:new Uint8Array(count), dem:new Float32Array(count).fill(63), depth:new Float32Array(count).fill(-1000) };
    // 东岸外海、内陆湖和一条比三角网格更窄的入海水道。
    for (let y=0; y<nf; y++) for (let x=0; x<nf; x++) {
        const type = x>=372 || (x>=260 && y===251) ? 1 : x<111 ? 2 : 0;
        if (!type) continue;
        const k = y*nf+x;
        f.kind[k] = type;
        f.depth[k] = 4+x%7;
        f.dem[k] = (type===2 ? 51 : 0)-f.depth[k];
    }
    for (const compact of [false,true]) {
        const { heights, rim } = cityMeshHeights(f, 1500, compact);
        const n = Math.sqrt(heights.length), scale = (n-1-2*rim)/(nf-1);
        for (const [x,y,level] of [[371.51,30,0], [110.49,38,51], [295,251.34,0], [200,106,63]]) {
            const k = (rim+Math.floor(y*scale))*n+rim+Math.floor(x*scale);
            for (const offset of [0,1,n,n+1]) assert.equal(heights[k+offset],level);
        }
    }
});

test('接入城外地形保持完整城市核心，田野与开放水域从岸边连续过渡', () => {
    const mesh = cityMeshHeights(shore, 5000, true);
    const { half, reach, rim } = mesh;
    const original = mesh.heights.slice();
    const n = Math.sqrt(original.length), last = n - 1 - rim, middle = (n - 1) / 2;
    // 西边是海，北边地形低于零，东边是 180 米台地。
    const side = 17, terrain = new Float32Array(side * side).fill(180);
    terrain.fill(-30, 0, side * 3);
    const open = Uint8Array.from(terrain, (_, k) => Number(k % side < 8));
    const joined = cityHinterland(mesh, terrain, open, half + reach);
    assert.ok(joined.every(Number.isFinite));
    for (let y = rim; y <= last; y++) {
        const first = y * n + rim, end = y * n + last + 1;
        assert.deepEqual(joined.subarray(first, end), original.subarray(first, end));
    }
    const west = [], east = [];
    for (let d = 0; d <= rim; d++) {
        west.push(joined[middle * n + rim - d]);
        east.push(joined[middle * n + last + d]);
    }
    assert.equal(west.at(-1), 0);
    assert.equal(joined[middle], 0);
    assert.equal(east.at(-1), 180);
    assert.ok(west.some(z => z > 0 && z < west[0]));
    assert.ok(east.some(z => z > east[0] && z < 180));
    for (let d = 1; d <= rim; d++) {
        assert.ok(west[d] <= west[d - 1]);
        assert.ok(east[d] >= east[d - 1]);
    }
});

// 只记录一次单体预制件上传的网格，不模拟着色器。按高度截取横向跨度，
// 不依赖预制件内部编号、颜色、三角形顺序或特定顶点数。
function crossSections(roof, culture, tradition, kind = BLOCK_KIND.civic, role, levels = 3, deep, zone = 'temperate', axis = 0, doors = new Float32Array()) {
    let buffer, elements, profile, stride, instances;
    const gl = {
        ARRAY_BUFFER: 1, ELEMENT_ARRAY_BUFFER: 2,
        createBuffer: () => ({}),
        bindBuffer(target, value) {
            buffer = value;
            if (target === this.ELEMENT_ARRAY_BUFFER && value) elements = value;
        },
        bufferData(_, data) { buffer.data = data; },
        vertexAttribPointer(index, size) {
            if (index === 0) { profile = buffer; stride = size; }
            if (index === 3) instances = buffer.data;
        },
        createVertexArray: () => ({}),
        bindVertexArray() {}, enableVertexAttribArray() {}, vertexAttribDivisor() {}, getUniformLocation() {}
    };
    new CityBuildings(gl, () => ({}), {
        params: { axes: { culture, material: 'stone' }, tradition },
        landscape: { zone, cover: zone }, deep, blocks: [{ kind,role }],
        cityDetails: [{
            parts: Float32Array.of(0, 0, 14, 0, 14, 10, 0, 10),
            partRoof: Uint8Array.of(roof), partAxis: Uint8Array.of(axis), doors,
            partH: Uint8Array.of(levels), partTone: Uint8Array.of(0), stalls: new Float32Array()
        }]
    });
    assert.ok(profile.data.every(Number.isFinite));
    assert.ok(elements.data.length > 0 && elements.data.length % 3 === 0);
    const slices = new Map();
    for (const index of elements.data) {
        const offset = stride * index;
        assert.ok(offset + stride <= profile.data.length);
        const x = profile.data[offset], z = profile.data[offset + 2];
        if (!slices.has(z)) slices.set(z, []);
        slices.get(z).push(x);
    }
    assert.ok(instances.every(Number.isFinite));
    const widths = [...slices].sort(([a], [b]) => a - b).map(([, xs]) => Math.max(...xs) - Math.min(...xs));
    return Object.assign(widths, {rise: instances[10], doorway: Array.from(instances.slice(20, 23))});
}

test('3D street thresholds follow the worker door after a roof turn and leave unserved wings blank', () => {
    const door = (axis, x, y) => crossSections(ROOF.gable, 'west', 'west', BLOCK_KIND.res,
        undefined, 2, undefined, 'temperate', axis, Float32Array.of(x, y, 0, 1.75)).doorway;
    assert.deepEqual(door(0, 3.5, 0), [.25, 0, .0625]);
    assert.deepEqual(door(1, 3.5, 0), [0, .75, .0625]);
    assert.deepEqual(door(0, 10.5, 10), [.75, 1, .0625]);
    assert.deepEqual(door(0, 3.5, -1), [0, 0, 0]);
    const flipped = [0, 10, 14, 10, 14, 0, 0, 0];
    assert.deepEqual(Array.from(CityBuildings.frontage(flipped, 0, Float32Array.of(3.5, 0, 0, 1.75))), [.25, 1, .0625]);
});

test('同一地块和层数的东方公共城楼比普通住宅多出重檐和外挑结构', () => {
    const home = crossSections(ROOF.tower, 'east', 'east', BLOCK_KIND.res);
    const hall = crossSections(ROOF.tower, 'east', 'east');
    assert.equal(home[0], hall[0]);
    assert.ok(hall.length > home.length);
    assert.ok(Math.max(...hall) > Math.max(...home));
});

test('普通穹顶向上收束，波斯穹顶在底圈以上外鼓再收尖', () => {
    const dome = crossSections(ROOF.dome, 'mideast', 'mideast');
    const bulb = crossSections(ROOF.dome, 'mideast', 'iranian');
    assert.equal(dome[0], bulb[0]);
    assert.ok(dome.every((width, i) => i === 0 || width <= dome[i - 1]));
    assert.ok(Math.max(...bulb) > bulb[0]);
    assert.ok(bulb.at(-1) < bulb[0]);
});

test('同一块院地按用途和建筑传统更换立体轮廓', () => {
    const korean = crossSections(ROOF.gable, 'east', 'korean', BLOCK_KIND.res);
    const gallery = crossSections(ROOF.gable, 'east', 'korean', BLOCK_KIND.civic, 'palace-wing');
    const west = crossSections(ROOF.gable, 'west', 'west', BLOCK_KIND.res);
    const courtyard = crossSections(ROOF.gable, 'mideast', 'iranian', BLOCK_KIND.res);
    const pagoda = crossSections(ROOF.tower, 'east', 'korean', BLOCK_KIND.civic, 'buddhist');
    const spire = crossSections(ROOF.tower, 'west', 'west', BLOCK_KIND.civic, 'church');
    const mosque = crossSections(ROOF.tower, 'mideast', 'iranian', BLOCK_KIND.civic, 'jami');
    assert.equal(new Set([korean, gallery, west, courtyard, pagoda, spire, mosque].map(v=>JSON.stringify(v))).size,7);
    assert.ok(gallery.length > korean.length);
});

test('同一文明的地下、海底水生和耐压聚落，各自有住宅和地标模型', () => {
    const meshes = new Set();
    for(const deep of [{cave:true,sealed:false}, {cave:false,sealed:false}, {cave:false,sealed:true}]) {
        for(const kind of [BLOCK_KIND.res, BLOCK_KIND.civic]) {
            const mesh = crossSections(ROOF.tower, 'west', 'astral', kind, undefined, 3, deep);
            meshes.add(JSON.stringify(mesh));
        }
    }
    assert.equal(meshes.size,6);
});

test('同样的民居会随地貌调整屋面坡度，临水架空屋另有独立的支撑剖面', () => {
    const roof = zone => crossSections(ROOF.gable,'east','east',BLOCK_KIND.res,undefined,1,undefined,zone).rise;
    assert.ok(roof('alpine')>roof('monsoon'));
    assert.ok(roof('monsoon')>roof('temperate'));
    assert.ok(roof('temperate')>roof('desert'));
    const shore = crossSections(ROOF.hip, 'east', 'archipelago', BLOCK_KIND.res);
    const mountain = crossSections(ROOF.hip, 'east', 'shancheng', BLOCK_KIND.res);
    assert.notDeepEqual([...shore],[...mountain]);
});

test('城郊 Worker 离屏画布统一使用 CPU 位图，防止 3D 模式终止 Worker 后毒杀 GPU ImageBitmap', () => {
    for (const rel of ['town/region-landscape.js', 'town/region-texture.js']) {
        const src = fs.readFileSync(path.join(__dirname, '../site/engine', rel), 'utf8');
        const matches = [...src.matchAll(/\.getContext\(\s*['"]2d['"]([^)]*)\)/g)];
        assert.ok(matches.length > 0, rel + ' 应包含 2d OffscreenCanvas 上下文');
        for (const m of matches) {
            assert.match(m[1], /willReadFrequently\s*:\s*true/, rel + ' 缺少 willReadFrequently:true -> ' + m[0]);
        }
    }
});

test('town-view 物化区域位图并采用正向 source-over 合成林冠，杜绝大尺寸 GPU Canvas destination-over 整帧清零', () => {
    const src = fs.readFileSync(path.join(__dirname, '../site/engine/town/town-view.js'), 'utf8');
    const setIdx = src.indexOf('setRegion(r) {');
    const compIdx = src.indexOf('composeRegion(ctx,cam,px) {');
    const drawIdx = src.indexOf('drawRegion(c,cam,px) {');
    assert.ok(setIdx > 0 && compIdx > setIdx && drawIdx > compIdx);
    const setBlock = src.slice(setIdx, compIdx);
    const compBlock = src.slice(compIdx, drawIdx);
    const drawHead = src.slice(drawIdx, drawIdx + 1600);
    assert.match(setBlock, /r\._image\s*=\s*materialize\(r\.image\)/);
    assert.match(setBlock, /r\._density\s*=\s*materialize\(r\.density\)/);
    assert.match(setBlock, /r\._crowns\s*=\s*materialize\(r\.crowns\)/);
    assert.match(setBlock, /r\._detail\s*=\s*materialize\(r\.detail\)/);
    assert.match(compBlock, /ctx\.fillStyle\s*=\s*['"]#d9d3b8['"]/);
    assert.doesNotMatch(drawHead, /globalCompositeOperation\s*=\s*['"]destination-over['"]/);
    assert.match(drawHead, /canopyLayer/);
    const drawEnd = src.indexOf('drawWaterMask(cam)', drawIdx);
    const drawFull = src.slice(drawIdx, drawEnd);
    assert.match(drawFull, /const\s+c3\s*=\s*!!cam\.city3d/);
    assert.match(drawFull, /#c3a171/);
});

test('CityShadows 构造阶段先 bindRenderbuffer 并分配存储再挂载深度附件，避免 WebGL2 GL_INVALID_OPERATION', () => {
    const src = fs.readFileSync(path.join(__dirname, '../site/engine/app/city-shadows.js'), 'utf8');
    const ops = [];
    const gl = {
        TEXTURE7: 33991, TEXTURE_2D: 3553, TEXTURE_MIN_FILTER: 10241, TEXTURE_MAG_FILTER: 10240,
        LINEAR: 9729, TEXTURE_WRAP_S: 10242, TEXTURE_WRAP_T: 10243, CLAMP_TO_EDGE: 33071,
        FRAMEBUFFER: 36160, COLOR_ATTACHMENT0: 36064, DEPTH_ATTACHMENT: 36096,
        RENDERBUFFER: 36161, DEPTH_COMPONENT24: 33190,
        createTexture: () => ({}), createRenderbuffer: () => ({ id: 'rb' }), createFramebuffer: () => ({}),
        activeTexture() {}, bindTexture() {}, texParameteri() {}, useProgram() {}, uniform1i() {}, getUniformLocation() {},
        bindRenderbuffer(_, rb) { ops.push(['bindRB', !!rb]); },
        renderbufferStorage() { ops.push(['storage']); },
        bindFramebuffer() {}, framebufferTexture2D() {},
        framebufferRenderbuffer() { ops.push(['attachRB']); }
    };
    const ctx = vm.createContext({ cityProjectionGLSL: '' });
    vm.runInContext(src, ctx);
    const CityShadows = vm.runInContext('CityShadows', ctx);
    new CityShadows(gl, () => ({}));
    const bindAt = ops.findIndex(([k, v]) => k === 'bindRB' && v);
    const storageAt = ops.findIndex(([k]) => k === 'storage');
    const attachAt = ops.findIndex(([k]) => k === 'attachRB');
    assert.ok(bindAt >= 0 && storageAt > bindAt && attachAt > storageAt, '期望 bindRB -> storage -> attachRB，实际：' + JSON.stringify(ops));
});

test('高地内陆湖传入 waterLevel 后城外湖面保持真实标高不跌落成水墙，且岸边陆地无尖刺', () => {
    const nf = 65, count = nf * nf, lakeZ = 420;
    const f = {
        nf,
        kind: new Uint8Array(count),
        dem: new Float32Array(count),
        depth: new Float32Array(count).fill(-1000)
    };
    // 西半边是海拔 420m 的高原内陆湖，东半边是 432m~460m 的缓坡岸地。
    for (let y = 0; y < nf; y++) for (let x = 0; x < nf; x++) {
        const k = y * nf + x;
        if (x < 32) {
            f.kind[k] = 2;
            f.depth[k] = 12;
            f.dem[k] = lakeZ - 12;
        } else {
            f.dem[k] = 432 + (x - 32) * 0.9;
        }
    }
    const mesh = cityMeshHeights(f, 2000, true);
    const { half, reach, rim } = mesh;
    const n = Math.sqrt(mesh.heights.length), last = n - 1 - rim, mid = (n - 1) >> 1;
    const side = 33;
    const terrain = new Float32Array(side * side);
    const open = new Uint8Array(side * side);
    const waterLevel = new Float32Array(side * side);
    for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
        const k = j * side + i;
        if (i < 16) {
            open[k] = 1;
            waterLevel[k] = lakeZ;
            terrain[k] = lakeZ - 8;
        } else {
            terrain[k] = 432 + (i - 16) * 2.5;
        }
    }
    const joined = cityHinterland(mesh, terrain, open, half + reach, false, waterLevel);
    assert.ok(joined.every(Number.isFinite));
    // 西侧城外开放湖面始终平齐 420m，不允许出现从 420m 暴跌至 0m 的悬崖瀑布水墙。
    for (let d = 1; d <= rim; d++) {
        const zLake = joined[mid * n + (rim - d)];
        assert.ok(Math.abs(zLake - lakeZ) < 0.6, `城外高地湖面偏离基准标高: d=${d}, z=${zLake}`);
    }
    // 北侧交界处的湖岸陆地不得被误叠加湖面差值顶出尖刺山峰（不得超过 520m）。
    for (let j = 0; j < rim; j++) {
        for (let i = rim; i <= last; i++) {
            const z = joined[j * n + i];
            assert.ok(z >= lakeZ - 0.5 && z <= 520, `北侧城框交界处出现异常悬崖或尖刺: (${i},${j}) z=${z}`);
        }
    }
});

test('伸到城郊过渡带的奇观以整块地界进入建成区遮罩', () => {
    const src = fs.readFileSync(path.join(__dirname, '../site/engine/town/region-landscape.js'), 'utf8');
    const mask = src.slice(src.indexOf('function builtDistance('), src.indexOf('function paint('));
    assert.match(mask, /for\s*\(const (\w+) of sk\.wonderPrecincts\)\s*mark\(\1\.ring\)/);
});

test('城外开放水域遮罩由 region-landscape 生成并在 town-view drawWaterMask 绘制，消除方形水框浅滩亮边', () => {
    const rlSrc = fs.readFileSync(path.join(__dirname, '../site/engine/town/region-landscape.js'), 'utf8');
    const tvSrc = fs.readFileSync(path.join(__dirname, '../site/engine/town/town-view.js'), 'utf8');
    assert.match(rlSrc, /waterCanvas\s*=\s*hasOpenWater\s*\?\s*new\s+OffscreenCanvas/);
    assert.match(rlSrc, /return\s*\{[^}]*waterLevel[^}]*water:/);
    const setIdx = tvSrc.indexOf('setRegion(r) {');
    const compIdx = tvSrc.indexOf('composeRegion(ctx,cam,px) {');
    const maskIdx = tvSrc.indexOf('drawWaterMask(cam) {');
    const drawIdx = tvSrc.indexOf('draw(cam2) {', maskIdx);
    assert.match(tvSrc.slice(setIdx, compIdx), /r\._water\s*=\s*materialize\(r\.water\)/);
    assert.match(tvSrc.slice(maskIdx, drawIdx), /this\.region\._water\s*\|\|\s*this\.region\.water/);
});

// 使用与 terrain-view.ts 完全一致的投影/反投影公式，实测 CityScene 在陡峭自然奇观上的镜头稳定性。
function makeTestCityScene(heights, half, pitchDeg = 65, yawDeg = 0) {
    const rad = Math.PI / 180;
    const vw = 1280, vh = 720, focal = Math.max(vw * 1.9, vh * 2.8);
    const tilt = pitchDeg * rad, yaw = yawDeg * rad;
    const worldPose = {
        width: vw, height: vh, cx: 0, cy: 0, scale: 1, focal,
        cos: Math.cos(yaw), sin: Math.sin(yaw),
        tiltCos: Math.cos(tilt), tiltSin: Math.sin(tilt),
        lift: 1, sea: 0
    };
    const plane = (c, x, y, z) => {
        const sy = y - c.height / 2;
        const v = (sy + z * (c.tiltSin - (sy * c.tiltCos) / c.focal)) / (c.tiltCos + (sy * c.tiltSin) / c.focal);
        const u = (x - c.width / 2) * (1 - (c.tiltSin * v + z * c.tiltCos) / c.focal);
        return [c.cx + (c.cos * u + c.sin * v) / c.scale, c.cy + (c.cos * v - c.sin * u) / c.scale];
    };
    const project = (c, x, y, z, base) => {
        const dx = (x - c.cx) * c.scale, dy = (y - c.cy) * c.scale;
        const u = dx * c.cos - dy * c.sin, v = dx * c.sin + dy * c.cos;
        const pz = (z - base) * c.scale;
        const w = Math.max(0.01, 1 - (v * c.tiltSin + pz * c.tiltCos) / c.focal);
        return [c.width / 2 + u / w, c.height / 2 + (c.tiltCos * v - pz * c.tiltSin) / w];
    };
    const uniforms = {};
    const gl = {
        TEXTURE0: 33984, TEXTURE_2D: 3553, TEXTURE_MIN_FILTER: 10241, TEXTURE_MAG_FILTER: 10240,
        LINEAR_MIPMAP_LINEAR: 9987, NEAREST: 9728, LINEAR: 9729,
        TEXTURE_WRAP_S: 10242, TEXTURE_WRAP_T: 10243, CLAMP_TO_EDGE: 33071,
        R32F: 33326, RED: 6403, FLOAT: 5126, RGBA: 6408, UNSIGNED_BYTE: 5121, R8: 33321,
        ACTIVE_UNIFORMS: 35718, BLEND: 3042, DEPTH_TEST: 2929, COLOR_BUFFER_BIT: 16384, DEPTH_BUFFER_BIT: 256,
        TRIANGLE_STRIP: 5,
        canvas: { width: vw, height: vh },
        createTexture: () => ({}),
        deleteTexture() {},
        deleteProgram() {},
        activeTexture() {},
        bindTexture() {},
        texParameteri() {},
        texImage2D() {},
        texSubImage2D() {},
        generateMipmap() {},
        useProgram() {},
        viewport() {},
        bindVertexArray() {},
        disable() {},
        enable() {},
        depthMask() {},
        clear() {},
        drawArrays() {},
        getProgramParameter: () => 2,
        getActiveUniform: (_, idx) => ({ name: idx === 0 ? 'cityBase' : 'cityCenter' }),
        getUniformLocation: (_, name) => name,
        uniform1f(loc, v) { if (loc) uniforms[loc] = v; },
        uniform2f(loc, a, b) { if (loc) uniforms[loc] = [a, b]; },
        uniform3f() {},
        uniform4f() {},
        uniform1i() {}
    };
    const sceneCtx = vm.createContext({
        Float32Array,
        Uint8Array,
        Math,
        Map,
        Set,
        Array,
        Number,
        Object,
        devicePixelRatio: 1,
        clearTimeout() {},
        window: { setTimeout: () => 1 }
    });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/terrain-settlements.js'), 'utf8'), sceneCtx);
    vm.runInContext(
        fs.readFileSync(path.join(__dirname, '../site/engine/app/city-scene.js'), 'utf8'),
        sceneCtx,
        { filename: 'city-scene.js' }
    );
    const CityScene = vm.runInContext('CityScene', sceneCtx);
    let scene = null;
    const m = {
        vw, vh,
        cv: {
            width: vw, height: vh,
            setPointerCapture() {},
            getContext: () => ({ save() {}, resetTransform() {}, clearRect() {}, restore() {} })
        },
        detail: { camera: null, selectAt() {} },
        drawDynamic() {
            if (scene) scene.draw(worldPose, 6, 1);
        }
    };
    const r = {
        sk: null,
        month: 6,
        canvas: { width: 512, height: 512 },
        draw() {},
        drawWaterMask() {}
    };
    const area = { cx: 0, cy: 0, width: half * 1.4, height: half * 1.4 };
    const mesh = { half, heights, rim: 4, reach: 6000 };
    scene = new CityScene(m, { gl, program: () => ({}) }, r, area, true, worldPose, plane, mesh);
    scene.draw(worldPose, 6, 1);
    return { scene, uniforms, worldPose, project, vw, vh };
}

test('三维进城根据主城街坊、城墙和码头的实际投影取景，保留方位且不被远郊村落拉远', () => {
    const heights = Float32Array.from({ length: 65 * 65 }, (_, i) => 2 * (i % 65) + Math.floor(i / 65));
    const blocks = [
        { bbox: [-540, -900, -70, -140] },
        { bbox: [-160, -200, 460, 700] },
        { bbox: [2100, 2250, 2490, 2600], village: true }
    ];
    const walls = [
        { pts: [-580, -936, -60, -997, 615, 810, -195, 736] },
        { pts: [615, 810, 2560, 2360], kind: 'wing' }
    ];
    const docks = [{ poly: [400, 700, 568, 1080, 600, 1000] }];
    for (const [pitch, yaw] of [[45, 0], [55, -41], [38, 77], [52, 144]]) {
        const { scene, uniforms, project, vw, vh, worldPose } = makeTestCityScene(heights, 2800, pitch, yaw);
        scene.m.detail.site = scene.m.detail.selected = { kind: 'city' };
        const core = { kind: 'city', cx: -120, cy: -180 };
        scene.r.sk = { params: {}, blocks, city: { kind: 'pass' }, fort: { walls }, docks, sitePlan: core };
        scene.focus(undefined, true);
        assert.equal(scene.pose.cos, worldPose.cos);
        assert.equal(scene.pose.sin, worldPose.sin);
        const points = [];
        function sample(x, y) {
            const c = scene.pose;
            for (const h of [0, 14]) {
                const z = scene.rawHeight(x, y) + h;
                const v = (x - c.cx) * c.sin + (y - c.cy) * c.cos;
                const depth = v * c.tiltSin + (z - uniforms.cityBase) * c.tiltCos;
                assert.ok(1 - (depth * c.scale) / c.focal > 0.375, '近处城楼不得被近裁面切掉');
                const [sx, sy] = project(c, x, y, z, uniforms.cityBase);
                points.push([sx / c.width, sy / c.height]);
            }
        }
        function checkFrame() {
            points.length = 0;
            for (const { bbox: [x0, y0, x1, y1] } of blocks.slice(0, 2)) {
                for (const x of [x0, x1]) for (const y of [y0, y1]) sample(x, y);
            }
            for (const path of [walls[0].pts, docks[0].poly]) {
                for (let i = 0; i < path.length; i += 2) sample(path[i], path[i + 1]);
            }
            assert.ok(points.every(([x]) => (1 - x) * scene.pose.width >= 64), '城墙和码头应避开指南针与缩放键');
        }
        checkFrame();
        assert.ok(points.flat().every((p) => p >= 0.05 && p <= 0.95), '应为城墙和码头留出画面边距');
        const [sx, sy] = project(scene.pose, core.cx, core.cy, scene.rawHeight(core.cx, core.cy), uniforms.cityBase);
        assert.ok(Math.abs(sx / vw - 0.5) < 0.15 && Math.abs(sy / vh - 0.5) < 0.15, '城心应在画面中部');
        const span = (v) => Math.max(...v) - Math.min(...v);
        assert.ok(Math.max(...[0, 1].map((axis) => span(points.map((p) => p[axis])))) > 0.75, '主城应占据画面');
        const entryScale = scene.scale;
        const resize = (factor) => {
            worldPose.width = scene.m.vw = vw * factor;
            worldPose.height = scene.m.vh = vh * factor;
            scene.draw(worldPose, 6, 1);
        };
        resize(0.5);
        checkFrame();
        assert.ok(points.flat().every(p => p >= 0.05 && p <= 0.95), '缩小窗口后仍应保留进城全貌');
        assert.ok(scene.scale > entryScale * 0.4 && scene.scale <= entryScale / 2 + 1e-6, '窄屏取景为工具栏预留空间');
        resize(1);
        assert.ok(Math.abs(scene.scale - entryScale) < 1e-6, '恢复窗口时取景不得漂移');
        scene.zoomAt(vw / 2, vh / 2, 1.4);
        assert.ok(scene.scale > entryScale, '进城后可继续放大');
        const manual = [scene.pose.cx, scene.pose.cy, scene.scale];
        resize(0.75);
        assert.deepEqual([scene.pose.cx, scene.pose.cy, scene.scale], manual, '手动缩放后不自动拉回全城');
        resize(1);
        scene.focus();
        assert.ok(scene.scale < entryScale, '全城按钮应能看见更多周边');
        scene.focus({ cx: 123, cy: -90, width: 160, height: 210 });
        assert.deepEqual([scene.pose.cx, scene.pose.cy], [123, -90], '指定地标时保留精确落点');
    }
});

test('大落差峡谷奇观在 65° 俯角跨崖拖拽与方向键平移时，锚点严丝合缝且基准高度平滑不上下闪', () => {
    const n = 65, half = 2000, rim = 4, core = n - 1 - 2 * rim;
    const heights = new Float32Array(n * n);
    // 构造 260m 垂直绝壁大峡谷：两侧高原 260m，中间宽 240m 的谷底 0m。
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const y = ((Math.max(0, Math.min(core, j - rim)) / core) * 2 - 1) * half;
        const absY = Math.abs(y);
        const wall = absY < 110 ? 0 : absY > 190 ? 260 : ((absY - 110) / 80) * 260;
        heights[j * n + i] = wall;
    }
    const { scene, uniforms, project, vw, vh } = makeTestCityScene(heights, half, 65, 0);
    // 在大峡谷北崖边缘按下左键，跨越整条 260m 深谷上下往返拖动 36 步。
    const startX = vw * 0.5, startY = vh * 0.42;
    scene.pointer({ type: 'pointerdown', pointerId: 1, offsetX: startX, offsetY: startY });
    const anchor = { ...scene.dragAnchor };
    assert.ok(Number.isFinite(anchor.x) && Number.isFinite(anchor.y) && Number.isFinite(anchor.h));

    let prevBase = uniforms.cityBase;
    let maxBaseJump = 0;
    let maxAnchorErr = 0;
    for (let step = 1; step <= 36; step++) {
        const dir = step <= 18 ? step : 36 - step;
        const curY = startY + dir * 8;
        scene.pointer({ type: 'pointermove', pointerId: 1, offsetX: startX, offsetY: curY });
        const curBase = uniforms.cityBase;
        assert.ok(Number.isFinite(curBase), 'cityBase 出现非有限值');
        maxBaseJump = Math.max(maxBaseJump, Math.abs(curBase - prevBase));
        prevBase = curBase;
        const [sx, sy] = project(scene.pose, anchor.x, anchor.y, anchor.h * scene.pose.lift, curBase);
        maxAnchorErr = Math.max(maxAnchorErr, Math.hypot(sx - startX, sy - curY));
    }
    scene.pointer({ type: 'pointerup', pointerId: 1, offsetX: startX, offsetY: startY });
    // 旧算法跨越 260m 峡谷单步 base 暴跳可达 150m+ 且锚点误差 > 120px；修复后单步平滑且锚点严丝合缝。
    assert.ok(maxBaseJump < 12, `跨 260m 峡谷单步 cityBase 跳变过大: ${maxBaseJump.toFixed(2)}m`);
    assert.ok(maxAnchorErr < 0.8, `拖拽锚点屏幕投影偏离光标过大: ${maxAnchorErr.toFixed(3)}px`);

    // 从南岸高原出发连续按 ArrowUp 横穿 260m 深峡谷到北岸高原，每一帧中心 y 必须单调递减，绝不因陡崖发生倒冲回弹。
    scene.focus({ cx: 0, cy: 900, width: half * 1.4, height: half * 1.4 }, false);
    let prevCy = scene.pose.cy;
    for (let k = 0; k < 8; k++) {
        scene.pan('ArrowUp', 22);
        assert.ok(scene.pose.cy < prevCy - 10, `方向键平移跨峡谷出现停滞或倒冲: prev=${prevCy}, next=${scene.pose.cy}`);
        prevCy = scene.pose.cy;
    }
});

test('450m 陡峭活火山奇观在 65° 俯角下多步滚轮缩放，射线求交稳定不震荡且目标点牢牢钉在光标下', () => {
    const n = 65, half = 2200, rim = 4, core = n - 1 - 2 * rim;
    const heights = new Float32Array(n * n);
    // 构造 450m 陡峭火山锥 + 深 130m 破火山口。
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = ((Math.max(0, Math.min(core, i - rim)) / core) * 2 - 1) * half;
        const y = ((Math.max(0, Math.min(core, j - rim)) / core) * 2 - 1) * half;
        const r = Math.hypot(x, y);
        const cone = 450 * Math.exp(-((r / 760) ** 2));
        const crater = 160 * Math.exp(-((r / 190) ** 2));
        heights[j * n + i] = Math.max(0, cone - crater);
    }
    const { scene, uniforms, project, vw, vh } = makeTestCityScene(heights, half, 65, 28);
    // 光标对准陡峭火山口外坡，连续 8 次放大再 6 次缩小。
    const zx = vw * 0.56, zy = vh * 0.44;
    for (let k = 0; k < 14; k++) {
        const factor = k < 8 ? 1.18 : 1 / 1.18;
        const [ax, ay] = scene.point(zx, zy);
        const ah = scene.rawHeight(ax, ay);
        const prevBase = uniforms.cityBase;
        scene.zoomAt(zx, zy, factor);
        const curBase = uniforms.cityBase;
        assert.ok(Number.isFinite(ax) && Number.isFinite(ay) && Number.isFinite(curBase));
        const [sx, sy] = project(scene.pose, ax, ay, ah * scene.pose.lift, curBase);
        const err = Math.hypot(sx - zx, sy - zy);
        assert.ok(err < 0.8, `第 ${k + 1} 次缩放火山目标点跳离光标: err=${err.toFixed(3)}px`);
        assert.ok(Math.abs(curBase - prevBase) < 18, `第 ${k + 1} 次缩放基准高度跳变过大: Δ=${Math.abs(curBase - prevBase).toFixed(2)}m`);
    }
});

test('自然奇观用径向过渡衔接区域地形，保留核心、岸线和海平面', () => {
    const nf = 65, cells = nf * nf;
    const fine = {
        nf, kind: new Uint8Array(cells), dem: new Float32Array(cells).fill(320),
        depth: new Float32Array(cells), wd: new Float32Array(cells).fill(500)
    };
    // A stream through the western foothills must stay on its original datum.
    fine.wd.fill(0, nf * 32, nf * 32 + 26);
    const terrain = new Float32Array(64 * 64).fill(80), open = new Uint8Array(64 * 64);
    for (let y = 0; y < 64; y++) open.fill(1, 64 * y + 50, 64 * (y + 1));
    for (const compact of [true, false]) {
        const mesh = cityMeshHeights(fine, 1150, compact, true);
        const n = Math.sqrt(mesh.heights.length), mid = (n - 1) / 2, size = mid - mesh.rim;
        const at = (x, y) => mesh.heights[(mid + Math.round(y * size)) * n + mid + Math.round(x * size)];
        cityHinterland(mesh, terrain, open, 8000, false, null, { fine, seed: 191, proto: 'nat-canyon' });
        assert.equal(at(0, 0), 320);
        assert.equal(at(-.875, 0), 320);
        assert.ok(at(.75, 0) > 80 && at(.75, 0) < 320);
        assert.equal(at(.94, .94), 80);
        assert.equal(mesh.heights[(mid + 1) * n - 1], 0);
        assert.ok(mesh.heights.every(Number.isFinite));
    }
});

test('同种子侵蚀可复现，火山口、河床和测区边界不被改写', () => {
    const nf = 65, cells = nf * nf;
    const fine = {
        nf, kind: new Uint8Array(cells), depth: new Float32Array(cells),
        dem: Float32Array.from({ length: cells }, (_, i) => 120 + (i % nf) * 29),
        wd: new Float32Array(cells).fill(360)
    };
    fine.kind.fill(3, 16 * nf, 17 * nf);
    const mesh = cityMeshHeights(fine, 1150, true, true), before = mesh.heights;
    const n = Math.sqrt(before.length), mid = (n - 1) / 2, size = mid - mesh.rim;
    const carve = (proto) => {
        const heights = before.slice();
        context.naturalMesh({ ...mesh, heights }, fine, proto, 999);
        return heights;
    };
    for (const proto of ['nat-volcano', 'nat-summit', 'nat-canyon', 'nat-mesa', 'nat-forest']) {
        const after = carve(proto);
        assert.deepEqual(after, carve(proto));
        assert.ok(after.every(Number.isFinite));
        assert.equal(after[(mid - size / 2) * n + mid], before[(mid - size / 2) * n + mid]);
        assert.equal(after[mid * n + mesh.rim], before[mid * n + mesh.rim]);
        assert.ok(after.some((z, i) => Math.abs(z - before[i]) > 2));
        if (proto === 'nat-volcano') assert.equal(after[mid * n + mid], before[mid * n + mid]);
    }
});

test('区域高程跨格后保持光滑，常值平原和水面不被滤波抬高', () => {
    const nf = 33, size = nf * nf, side = 64;
    const fine = {
        nf, dem: new Float32Array(size).fill(230), depth: new Float32Array(size),
        kind: new Uint8Array(size), wd: new Float32Array(size).fill(900)
    };
    const terrain = Float32Array.from({ length: side * side }, (_, k) => k % side === 35 ? 300 : 200);
    const mesh = cityMeshHeights(fine, 1200, false, true);
    const n = Math.sqrt(mesh.heights.length), mid = (n - 1) / 2;
    const at = (x) => mesh.heights[(mid + 176) * n + mid + x];
    cityHinterland(mesh, terrain, new Uint8Array(terrain.length), 3200, false, null,
        { fine, seed: 211, proto: 'nat-forest' });
    // Core cells are 6.25 metres wide. The regional summit at x = 350 m sits on vertex 56.
    assert.ok(at(56) > 255 && at(56) < 300);
    assert.ok(Math.abs(at(55) - 2 * at(56) + at(57)) < 1);
    assert.equal(at(174), 200);
});

function townBankFixture() {
    const nf = 241, cf = 10, cells = nf * nf;
    const dem = new Float32Array(cells), depth = new Float32Array(cells).fill(-1000);
    const kind = new Uint8Array(cells), channels = new Uint8Array(cells);
    for (let j = 0; j < nf; j++) for (let i = 0; i < nf; i++) {
        const k = j * nf + i;
        const river = Math.abs(i - 120 - 16 * Math.sin((j - 120) / 29)) <= 2;
        kind[k] = j < 23 ? 1 : river ? 3 : 0;
        channels[k] = Number(kind[k] === 3);
        dem[k] = kind[k] ? -4 : 7;
        if (kind[k]) depth[k] = kind[k] === 3 ? 9 : 4;
    }
    const wd = context.lfDist(kind, nf, nf, cf), rd = context.lfDist(channels, nf, nf, cf);
    const dry = context.lfDist(kind.map(v => Number(!v)), nf, nf, cf);
    for (let i = 0; i < cells; i++) if (kind[i]) wd[i] = -dry[i];
    return { nf, cf, kind, wd, rd, depth, dem, cd: new Float32Array(cells).fill(1000), lakeDistance: null };
}

test('城市丘陵依种子复现，城内缓于郊外，河床、港湾和桥头保留原标高', () => {
    const f = townBankFixture(), source = f.dem.slice(), seed = 718;
    const hills = context.townHills(seed, .2, 0, 0, 430);
    const grade = () => {
        const copy = { ...f };
        context.raiseTownBanks(copy, hills, seed, 0, 0, 430, [{ pts: [-50, 0, 50, 0] }, { pts: [840, 620, 880, 620] }]);
        return copy.dem;
    };
    const first = grade();
    assert.deepEqual(first, grade());
    assert.deepEqual(f.dem, source);
    const upland = 182 * f.nf + 204;
    assert.ok(first[upland] > 17);
    assert.equal(first[upland], first[upland + 4]);
    assert.ok(first.every(Number.isFinite));
    assert.ok(first.every((z, k) => !f.kind[k] || z === source[k]));
    for (const i of [115, 125]) assert.equal(first[120 * f.nf + i], 7);
    const grades = [[], []];
    for (let j = 1; j < f.nf; j++) for (let i = 1; i < f.nf; i++) {
        const k = j * f.nf + i, r = Math.hypot(i - 120, j - 120);
        if (!f.kind[k] && (r < 40 || r > 98)) grades[Number(r > 98)].push(first[k]);
    }
    const relief = a => Math.max(...a) - Math.min(...a);
    assert.ok(relief(grades[0]) > 10);
    assert.ok(relief(grades[1]) > relief(grades[0]) * 1.5);
});

test('城市岸线区分海、河、湖，完整和精简网格在窄河处都保留水位', () => {
    const f = townBankFixture(), mid = 120 * f.nf + 120;
    f.kind[0] = 2;
    const { size, pixels } = context.townBankTexture(f);
    assert.equal(size, f.nf);
    assert.equal(pixels[1], 128);
    assert.equal(pixels[2 * 8 + 1], 0);
    assert.equal(pixels[2 * mid + 1], 255);
    assert.ok(pixels[mid * 2] < 128 && pixels[(mid + 4) * 2] > 128);
    for (const compact of [true, false]) {
        const { heights } = cityMeshHeights(f, 1200, compact, false, true);
        assert.equal(heights[(heights.length - 1) / 2], 5);
        assert.ok(heights.every(Number.isFinite));
    }
    f.kind.fill(0);
    assert.equal(context.townBankTexture(f), undefined);
});
