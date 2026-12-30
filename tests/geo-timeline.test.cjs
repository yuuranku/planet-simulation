'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (name) => fs.readFileSync(path.join(__dirname, '../site', name), 'utf8');
const timeline = read('engine/app/timeline.js');
const main = read('engine/app/main.js');
const noop = () => {};

// 运行构建后的事件处理器和绘图逻辑，只替代布局、像素输出及与地图无关的侧栏。
function part(source, start, stop) {
    const a = source.indexOf(start),
        b = source.indexOf(stop, a + start.length);
    assert.ok(a >= 0 && b > a, `未找到构建片段 ${start} … ${stop}`);
    return source.slice(a, b);
}

function element() {
    const attrs = new Map(),
        events = new Map();
    return {
        hidden: true,
        style: {},
        setAttribute: (key, value) => attrs.set(key, value),
        getAttribute: (key) => attrs.get(key),
        addEventListener(name, cb) {
            if (!events.has(name)) events.set(name, []);
            events.get(name).push(cb);
        },
        fire(name, event) {
            for (const cb of events.get(name)) cb(event);
        }
    };
}

function canvas(track) {
    const rects = [],
        labels = [];
    const ctx = {
        scale: noop,
        clearRect: noop,
        setTransform() {
            rects.length = labels.length = 0;
        },
        measureText: (text) => ({ width: text.length * 6 }),
        fillRect(x, y, w, h) {
            rects.push({ x, y, w, h, color: this.fillStyle });
        },
        fillText(text, x, y) {
            labels.push({ text, x, y });
        }
    };
    return Object.assign(element(), {
        rects,
        labels,
        getContext: () => ctx,
        parentElement: track,
        getBoundingClientRect: track.getBoundingClientRect
    });
}

function mountTimeline({ geoV = 2, magic = true, deep = false } = {}) {
    const track = Object.assign(element(), { clientWidth: 1000, setPointerCapture: noop });
    let zoom = 1,
        resize;
    track.getBoundingClientRect = () => ({ left: 50, width: track.clientWidth * zoom });
    const classes = new Set();
    const bar = { classList: { toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)) } };
    const dom = {
        timeline: bar,
        tlTrack: track,
        tlForecast: { ...element(), offsetWidth: 200 },
        tlWeather: element(),
        tlBand: canvas(track),
        tlClimate: canvas(track),
        tlTicks: canvas(track)
    };
    dom.tlWeather.setAttribute('aria-expanded', 'true');
    const H = { E: 997, eraStep: 100, eraAt: [2, 2, 2, 2, 3, 3, 3, 4, 4, 4], eraNames: { 3: '青铜', 4: '古典' } };
    const pulse = { endYear: H.E };
    for (const key of ['dT', 'dMoisture', 'magicTrend', 'volcanicShock']) pulse[key] = new Float32Array(101);
    pulse.dT[40] = -2.1;
    pulse.dT[41] = 2.1;
    pulse.dMoisture[40] = -0.9;
    pulse.magicTrend[40] = 0.75;
    pulse.volcanicShock[40] = 0.9;
    pulse.dT[100] = pulse.dMoisture[100] = 1;
    const routeYears = [];
    const tlApp = {
        data: { geo: { geoV, pulse: geoV >= 2 ? pulse : undefined }, magic },
        map: { draw: noop },
        onRouteYear: (y) => routeYears.push(y)
    };
    const sandbox = {
        tlApp,
        H,
        bar,
        dr: element(),
        tlOn: true,
        year: 0,
        Y0: 0,
        STAGE_COL: [],
        layer: 'state',
        focusP: -1,
        cardCity: -1,
        provCard: null,
        djCard: null,
        relCard: null,
        tlDollar: (id) => (dom[id] ??= element()),
        devicePixelRatio: 2,
        window: { uiZoom: () => zoom },
        G: { DeepMap: { layer: deep } },
        document: { documentElement: { style: { setProperty: noop } } },
        getComputedStyle: () => ({ getPropertyValue: () => '' }),
        ResizeObserver: class {
            constructor(fn) {
                resize = fn;
            }
            observe() {}
        },
        requestAnimationFrame: () => 1,
        cancelAnimationFrame: noop,
        setPlaying: noop,
        drawRows: noop,
        renderFeed: noop,
        spawnPulses: noop
    };
    const slice = (start, stop) => part(timeline, start, stop);
    const code = [
        slice('const PRE =', 'const SPEEDS ='),
        slice('const endTime =', 'function syncAtlas('),
        slice('const eraIdx =', 'function init('),
        slice('Y0 = H.E *', 'buildPalettes();'),
        slice('function weatherTextTl(', 'function transportDate('),
        slice('const monthIndex =', 'const NOISE_FEED ='),
        slice('function fitCanvas(', 'const RIV ='),
        slice('const track = tlDollar("tlTrack");', 'marks.onpointermove ='),
        slice('const sync = () => {', 'tlApp.drawHistory ='),
        'drawBand();'
    ].join('\n');
    vm.runInNewContext(code, sandbox, { filename: 'timeline.js' });
    return {
        ...dom,
        classes,
        routeYears,
        redraw(width, z) {
            track.clientWidth = width;
            zoom = z;
            resize();
        }
    };
}

test('冷暖微栏紧贴历史主栏上方，18px 与 46px 在高分屏和缩放下按同一非线性纪元分界重绘', () => {
    assert.match(timeline, /id="tlClimate".*class="tl-band-stack".*id="tlBand"/);
    assert.match(read('engine/app/timeline.css'), /\.tl-has-weather \.tl-band-stack\s*\{[^}]*top:\s*18px/);
    assert.match(read('app/engine-theme.css'), /\.tl-has-weather \.tl-track\s*\{[^}]*height:\s*64px/);
    const { tlClimate: cv, tlBand: band, classes, redraw } = mountTimeline();
    assert.equal(classes.has('tl-has-weather'), true);
    assert.equal(cv.style.height, '18px');
    assert.equal(band.style.height, '46px');
    assert.equal(cv.height, 36);
    assert.equal(band.height, 92);
    // 第 400 年是第一文明时代起点，线性位置约为 40%，压缩史前后在 12%。
    const split = () => cv.labels.find((l) => l.text === '3').x - 7;
    const boundary = () => band.rects.find((r) => r.y === 1 && r.w === 1).x;
    assert.equal(split(), 120);
    assert.equal(boundary(), split());
    assert.deepEqual(
        cv.labels.map((l) => l.text),
        ['2', '3', '4']
    );
    assert.ok(cv.rects.some((r) => r.x === 120 && r.h === 14 && r.color === 'rgb(48,109,145)'));
    assert.ok(cv.rects.some((r) => r.x > 120 && r.h === 14 && r.color === 'rgb(193,92,39)'));
    assert.ok(cv.rects.some((r) => r.x === 120 && r.y === 14 && r.h === 4));
    assert.ok(cv.rects.some((r) => r.x === 120 && r.color === '#252430'));
    redraw(600, 1.5);
    assert.equal(cv.height, 54);
    assert.equal(cv.width, 1800);
    assert.equal(cv.style.width, '600px');
    assert.equal(split(), 72);
    assert.equal(boundary(), split());
});

test('悬停、拖动与纪元切换共用年份，展示火山冬与魔潮，末年读取最后一份短周期采样', () => {
    const {
        tlTrack: track,
        tlForecast: tip,
        tlClimate: cv,
        tlWeather: button,
        routeYears,
        tlBand: band
    } = mountTimeline();
    const x = { clientX: 175, pointerId: 1, target: cv };
    cv.onpointermove(x);
    assert.equal(tip.hidden, false);
    assert.equal(tip.textContent, '第 403 年 · 岁寒，雨少 · 火山冬，夏雪 · 魔潮 75%');
    assert.equal(tip.style.left, '25px');
    track.fire('pointerdown', { ...x, clientX: 50 });
    track.onpointermove(x);
    track.fire('pointerup', { ...x, type: 'pointerup' });
    assert.deepEqual(routeYears, [403]);
    assert.match(button.title, /第 403 年/);
    assert.equal(cv.getAttribute('aria-label'), tip.textContent);
    assert.equal(band.labels.find((l) => l.text === '青铜').x, 125);
    track.fire('lostpointercapture', x);
    assert.equal(tip.hidden, true);
    cv.onpointermove({ clientX: 1050 });
    assert.equal(tip.textContent, '第 997 年 · 岁暖，雨盛 · 魔潮 0%');
    assert.equal(tip.style.left, '800px');
    cv.onpointerleave();
    assert.equal(tip.hidden, true);
});

test('无魔世界整条色带用于冷暖，收起、缩放再展开保持可访问状态，旧版与深层地图隐藏', () => {
    const { tlClimate: cv, tlWeather: button, tlForecast: tip, classes, redraw } = mountTimeline({ magic: false });
    assert.ok(cv.rects.every((r) => r.h === 18));
    cv.onpointermove({ clientX: 175 });
    assert.equal(tip.textContent, '第 403 年 · 岁寒，雨少 · 火山冬，夏雪');
    button.onclick();
    assert.equal(button.getAttribute('aria-expanded'), 'false');
    assert.ok(cv.hidden && tip.hidden && !button.hidden && !classes.has('tl-has-weather'));
    redraw(750, 1);
    assert.equal(cv.hidden, true);
    button.onclick();
    assert.equal(button.getAttribute('aria-expanded'), 'true');
    assert.equal(cv.hidden, false);
    assert.equal(cv.style.width, '750px');
    for (const opts of [{ geoV: 1 }, { deep: true }]) {
        const ui = mountTimeline(opts);
        assert.ok(ui.tlClimate.hidden && ui.tlWeather.hidden && ui.tlForecast.hidden);
        assert.equal(ui.classes.has('tl-has-weather'), false);
        assert.equal(ui.tlClimate.rects.length, 0);
    }
});

test('历史路线卡先传当年月份与去返方向，呈现冬封候冰和改道提示，旧版保留原请求形状', async () => {
    const cities = [
        { name: '北港', x: 3, y: 5 },
        { name: '南港', x: 17, y: 2 },
        { name: '新港', x: 24, y: 6, founded: 900 }
    ];
    const card = element(),
        requests = [];
    const Timeline = { on: true, year: 857.5, month: 7, data: { cities, eraAt: [2, 3], eraStep: 500 } };
    const data = {
        geo: { geoV: 2 },
        cities,
        travel: {
            era: 'industrial',
            modes: [
                { id: 'walk', label: '步行' },
                { id: 'train', label: '火车' }
            ]
        }
    };
    const appMain = { tool: 'route', data };
    let pending;
    const env = {
        appMain,
        G: { Timeline },
        map: { draw: noop },
        mainDollar: () => card,
        escMain: String,
        clearTimeout: noop,
        setTimeout: (fn) => {
            pending = fn;
        },
        call: (name, request) => {
            requests.push({ name, ...request });
            return {
                data: {
                    mode: '步行',
                    days: 36,
                    km: 230,
                    seaKm: 230,
                    shipName: '木桨帆艇',
                    legs: [],
                    passed: [],
                    winterClosure: true,
                    iceWait: request.departureMonth === 12 ? 24 : 0
                }
            };
        }
    };
    vm.runInNewContext(
        part(main, 'const tools = { route:', 'function setTool(') +
            part(main, 'appMain.routeFromCity =', 'mainDollar("toolCard").addEventListener("change"'),
        env,
        { filename: 'main.js' }
    );
    const settle = () => new Promise((resolve) => setImmediate(resolve));
    const click = async (key, value) => {
        card.fire('click', {
            target: { closest: (selector) => (selector === `[data-${key}]` ? { dataset: { [key]: value } } : null) }
        });
        await settle();
    };
    appMain.routeFromCity(0, 0);
    appMain.routeFromCity(1, 1);
    await settle();
    assert.equal(requests[0].name, 'route');
    assert.equal(requests[0].year, 857.5);
    assert.equal(requests[0].departureMonth, 7);
    assert.match(card.innerHTML, /第 857 年/);
    assert.match(card.innerHTML, /已比较候冰与绕行时长/);
    assert.match(card.innerHTML, /去程 ⇄ 返程/);
    assert.doesNotMatch(card.innerHTML, /火车|新港/);
    assert.deepEqual(
        Array.from(card.innerHTML.matchAll(/data-departure="(\d+)"/g), (m) => +m[1]),
        [3, 6, 9, 12]
    );
    await click('departure', '12');
    assert.equal(requests.at(-1).year, 857 + 11 / 12);
    assert.equal(requests.at(-1).departureMonth, 12);
    assert.match(card.innerHTML, /冬封，候冰 24 天/);
    await click('tc', 'swap');
    assert.deepEqual(
        Array.from(requests.at(-1).points, (p) => p.city),
        [1, 0]
    );
    Timeline.year = 932;
    appMain.onRouteYear();
    pending();
    await settle();
    assert.equal(requests.at(-1).year, 932 + 11 / 12);
    assert.match(card.innerHTML, /新港/);
    Timeline.on = false;
    data.geo.geoV = 1;
    await click('tc', 'swap');
    assert.deepEqual(Object.keys(requests.at(-1)), ['name', 'points', 'mode']);
    assert.doesNotMatch(card.innerHTML, /出发季节|去程 ⇄ 返程|候冰/);
});

test('H11 受灾范围随发生月份、回拖与时间跨度更新，区域只计当地峰值', () => {
    const scope = {};
    vm.runInNewContext(
        [
            part(timeline, 'let disasterSpan =', 'function disasterName('),
            part(timeline, 'function transportDate(', 'function lanePathsAt('),
            part(timeline, 'const monthIndex =', 'function setYear('),
            'this.at = (y, span) => {disasterSpan = span; updateImpacts(y); return {size: impacts.size, region: impacts.get(2), n: disasterTo - disasterFrom}};'
        ].join('\n'),
        scope
    );
    const flood = {
        kind: 'disaster',
        time: 100 + 1 / 12,
        sourceRegion: 1,
        affectedRegions: [1, 2],
        regionalSeverity: [0.9, 0.4]
    };
    const drought = {
        kind: 'disaster',
        time: 101,
        sourceRegion: 2,
        affectedRegions: [2],
        regionalSeverity: [0.2]
    };
    scope.indexDisasters([flood, { ...flood, kind: 'workBreach' }, drought]);
    assert.equal(scope.at(100, 10).size, 0);
    assert.equal(scope.at(flood.time, 10).size, 2);
    assert.equal(scope.at(101, 10).n, 2);
    const both = scope.at(110, 10).region;
    assert.equal(both.peak, 0.4);
    assert.equal(both.count, 2);
    assert.equal(both.event, drought);
    assert.equal(scope.at(110 + 1 / 12, 10).region.peak, 0.2);
    assert.equal(scope.at(151, 50).size, 0);
    assert.equal(scope.at(151, 0).n, 2);
    assert.equal(scope.at(100, 0).n, 0);
    scope.indexDisasters([{ kind: 'disaster', time: 100, r: 2 }]);
    assert.equal(scope.at(100, 10).region.peak, 0);
    scope.indexDisasters([]);
    assert.equal(scope.at(100, 10).size, 0);
});

test('H11 刻度收录全部灾害，近事仅列截止当月的记录，回到国家恢复原刻度', () => {
    const events = [
        { time: 1, kind: 'campaign', major: true },
        { time: 2, kind: 'disaster', major: false },
        { time: 3, kind: 'workBreach', major: false, allianceId: 5 },
        ...[4, 5, 6, 7].map((time) => ({ time, kind: 'disaster', major: true }))
    ];
    const scope = { H: { events }, year: 6, layer: 'disaster' };
    vm.runInNewContext(
        [
            'let ticks, capEvents, tickWidth, feedSig, feedAllSig, feedCatFilter, evHi;',
            part(timeline, 'let disasterSpan =', 'function disasterName('),
            part(timeline, 'function transportDate(', 'function lanePathsAt('),
            part(timeline, 'const monthIndex =', 'function setYear('),
            part(timeline, 'function selectTimelineEvents(', 'const escTl ='),
            part(timeline, 'function feedList(', 'function feedRowText('),
            part(timeline, 'function feedAllList(', 'let feedAllSig ='),
            'this.marks = () => ticks.map(e => e.time); this.news = () => capEvents.map(e => e.time);',
            'indexDisasters(H.events); selectTimelineEvents();'
        ].join('\n'),
        scope
    );
    assert.deepEqual(scope.marks(), [2, 4, 5, 6, 7]);
    assert.deepEqual(Array.from(scope.feedList().idx), [1, 2, 3]);
    assert.deepEqual(Array.from(scope.feedAllList().out), [3, 2, 1, 0]);
    scope.layer = 'state';
    scope.selectTimelineEvents();
    assert.deepEqual(scope.marks(), [1, 4, 5, 6, 7]);
    assert.deepEqual(scope.news(), [1, 3, 4, 5, 6, 7]);
});

test('H11 事件标牌保留完整灾情，窄屏换行，靠边时仍在画布内', () => {
    const scope = {
        H: { cx: [0], cy: [0] },
        layer: 'disaster',
        year: 3510,
        monthIndex: (year) => Math.floor(year * 12),
        playing: false,
        performance: { now: () => 4000 },
        document: {},
        getComputedStyle: () => ({ getPropertyValue: () => '' }),
        SANS_UI: 'sans-serif',
        paintDisaster: noop
    };
    vm.runInNewContext(part(timeline, 'function drawEvHi(', 'function setPlaying('), scope);
    const surface = canvas({});
    const ctx = Object.assign(surface.getContext(), {
        beginPath: noop,
        moveTo: noop,
        lineTo: noop,
        stroke: noop,
        measureText: (text) => ({ width: text.replace(/[^\x00-\x7f]/g, 'xx').length * 7 })
    });
    function draw(text, vw, x, y) {
        scope.evHi = { r: 0, year: scope.year, text, disaster: { dk: 'flood' }, t0: 0 };
        const map = { view: { x, y, s: 1 }, W: 1088, dpr: 2, vw, vh: 280 };
        scope.drawEvHi(ctx, map, [0]);
        const { labels, rects } = surface;
        assert.equal(labels.map((line) => line.text).join(''), text);
        const box = rects[0];
        assert.ok(box.x >= 0 && box.x + box.w <= vw && box.y >= 0 && box.y + box.h <= map.vh);
        for (const line of labels) {
            assert.ok(line.x >= box.x && line.x + ctx.measureText(line.text).width <= box.x + box.w);
            assert.ok(line.y > box.y && line.y < box.y + box.h);
        }
        return new Set(labels.map((line) => line.y)).size;
    }
    const flood = '苏婆摩耶王朝大水，江河横溢，漂没田庐，凡 5 地被灾';
    draw(flood + '，死者约 2 千', 944, 472, 320);
    assert.ok(surface.labels.some(({ text }) => text.includes('死者约 2 千')), '伤亡人数和单位应随短句一起换行');
    draw(flood + '，死者约 1.2 万', 960, 950, 12);
    assert.ok(draw(flood, 240, 12, 272) > 1);
    assert.ok(draw('江河横溢漂没田庐凡五地被灾', 172, 154, 20) > 1);
    assert.equal(draw('苏婆摩耶王朝大水', 960, 470, 125), 1);
});

test('H11 十种灾害使用独立矢量，地图与图例共用轮廓和细节，缩放时复用路径', () => {
    const kinds = [
        'quake',
        'tsunami',
        'volcano',
        'cyclone',
        'flood',
        'drought',
        'blizzard',
        'arcane',
        'locust',
        'famine'
    ];
    let created = 0;
    class Path2D {
        constructor(d) {
            this.d = d;
            created++;
        }
    }
    const { disasterArt, disasterSvg, paintDisaster } = vm.runInNewContext(
        part(timeline, 'function disasterName(', 'function climateLines(') +
            '\n({ disasterArt, disasterSvg, paintDisaster })',
        { Path2D }
    );
    const signatures = new Set();
    for (const kind of [...kinds, 'unknown']) {
        const event = kind === 'unknown' ? {} : { dk: kind };
        const [color, shape, lines] = disasterArt[kind];
        const paths = new Set([shape, lines]);
        const svg = disasterSvg(event);
        assert.match(svg, /<svg\b/);
        assert.ok(svg.includes(color), kind);
        assert.match(shape, /^M/);
        assert.match(lines, /^M/);
        const data = Array.from(svg.matchAll(/<path\b[^>]*\sd=["']([^"']+)["']/g), (m) => m[1]);
        assert.deepEqual(new Set(data), paths, kind);
        // 页面为 svg 指定 currentColor，图标的浅色描边应直接设在每条路径上。
        assert.equal(svg.match(/<path\b[^>]*stroke="#fffaeb"/g)?.length, paths.size, kind);
        signatures.add(shape);

        const drawn = new Set();
        const record = (p) => {
            assert.ok(p instanceof Path2D);
            drawn.add(p.d);
        };
        const ctx = { save: noop, restore: noop, translate: noop, scale: noop, fill: record, stroke: record };
        paintDisaster(ctx, event, 10, 20, 14);
        assert.equal(ctx.fillStyle, color, kind);
        assert.deepEqual(drawn, paths, kind);
        const count = created;
        drawn.clear();
        paintDisaster(ctx, { ...event }, 80, 40, 24);
        assert.deepEqual(drawn, paths, kind);
        assert.equal(created, count, kind);
    }
    assert.equal(signatures.size, kinds.length + 1);
});

test('国家储量卡按普查年回看自定义资源，区分零恢复与不可再生，失去产地后清空', () => {
    const hint = {};
    const box = { dataset: {}, closest: () => ({ querySelector: () => hint }) };
    const ctx = vm.createContext({
        year: 305,
        tlDollar: () => box,
        dateLabel: (year) => year + ' 年',
        shortDate: String,
        escTl: (value) => value.replaceAll('<', '&lt;')
    });
    vm.runInContext(part(timeline, 'function renderCensusTl(', 'function renderMineralsTl('), ctx);
    const ore = { id: 'green', label: '绿晶', unit: '斤', reserve: 42, quantity: 1 };
    const forest = { id: 'bark', label: '<树皮', unit: '捆', reserve: 0, quantity: 0, regeneration: 0 };
    const records = [
        { year: 100, rows: [ore] },
        { year: 200, rows: [{ ...ore, reserve: 17 }, forest] },
        { year: 300, rows: [] }
    ];
    ctx.renderStocksTl(records, true);
    assert.match(box.innerHTML, /该期境内没有/);
    assert.doesNotMatch(box.innerHTML, /绿晶/);
    ctx.year = 290;
    ctx.renderStocksTl(records, true);
    assert.equal(hint.textContent, '200 年');
    assert.match(box.innerHTML, /17 斤.*1 斤\/年.*<td>—<\/td>.*&lt;树皮.*0 捆\/年/);
    assert.match(box.innerHTML, /data-year="100"/);
    assert.doesNotMatch(box.innerHTML, /<树皮|data-year="300"/);
    ctx.year = 100;
    ctx.renderStocksTl(records, true);
    assert.match(box.innerHTML, /42 斤/);
    assert.doesNotMatch(box.innerHTML, /树皮/);
    ctx.year = 99;
    ctx.renderStocksTl(records, true);
    assert.match(box.textContent, /尚无储量/);
    ctx.renderStocksTl(records, false);
    assert.match(box.textContent, /未存续/);
});

test('矿产档案复用 D2 图标，回拖不提前透露进口，停供年份可直接回看', () => {
    const box = { dataset: {}, textContent: '', innerHTML: '' }, hint = {};
    const ctx = vm.createContext({
        year: 75,
        tlDollar: id => id === 'tlMinerals' ? box : hint,
        G: {
            GeoAtlas: { resources: { copper: '铜', tin: '锡' } },
            MapView: { mineralSvg: key => '<svg data-ore="' + key + '"></svg>' }
        }
    });
    vm.runInContext(part(timeline, 'function renderMineralsTl(', 'function renderFocusLive('), ctx);
    const records = [[20, 1, 0, 0], [50, 1, 2, 25], [80, 1, 0, 0]];
    ctx.renderMineralsTl(records, true);
    assert.match(box.innerHTML, /data-ore="tin"/);
    assert.match(hint.textContent, /2\.5%/);
    ctx.year = 100;
    ctx.renderMineralsTl(records, true);
    assert.match(box.innerHTML, /停止输入锡/);
    assert.match(box.innerHTML, /data-year="80"/);
    ctx.year = 25;
    ctx.renderMineralsTl(records, true);
    assert.doesNotMatch(box.innerHTML, /锡|data-year="50"/);
    assert.match(box.innerHTML, /data-ore="copper"/);
    ctx.renderMineralsTl(records, false);
    assert.match(box.textContent, /未存续/);
});

test('历史近事计数与展开列表共用时间、焦点和事件筛选，普通小事只计入全部', () => {
    const scope = {
        capEvents: [
            { time: 75, kind: 'campaign', major: true },
            { time: 76, kind: 'organize' },
            { time: 77, kind: 'campaign', gain: 1 },
            { time: 78, kind: 'fortStatus' },
            { time: 79, kind: 'frontierAffiliation' },
            { time: 80, kind: 'territoryIntegrate' },
            { time: 81, kind: 'tribalFree' },
            { time: 90, kind: 'reform', p: 1 },
            { time: 91, kind: 'reform', p: 1 },
            { time: 92, kind: 'reform', p: 2 },
            { time: 93, kind: 'reform', p: 3 },
            { time: 101, kind: 'campaign', major: true }
        ],
        year: 100, layer: 'state', focusP: -1, EV_CAT: {},
        feedWindow: () => 25, lastEventIdx: () => 10,
        feedFocusOk: (e) => scope.focusP < 0 || e.p === scope.focusP
    };
    vm.runInNewContext([
        part(timeline, 'const NOISE_FEED =', 'function placeOf('),
        part(timeline, 'function feedList(', 'function feedRowText('),
        part(timeline, 'function feedAllList(', 'let feedAllSig =')
    ].join('\n'), scope);
    for (const [focus, expected] of [[-1, [10, 9, 8, 7, 2, 1]], [1, [8, 7]]]) {
        scope.focusP = focus;
        const summary = scope.feedList();
        assert.deepEqual(Array.from(scope.feedAllList().out), expected);
        assert.equal(summary.rows.length + summary.more, expected.length);
        assert.ok(summary.idx.every((i) => expected.includes(i) && i !== 1));
    }
});
