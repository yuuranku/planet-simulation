const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function makeMap(elements = {}) {
    const frames = new Map(),
        calls = [],
        events = {};
    let next = 0;
    const G = {
        MapIcons: {},
        AtlasViewport: { android: true }
    };
    const ctx = vm.createContext({
        window: G,
        self: G,
        document: { getElementById: id => elements[id] ?? {} },
        performance: { now: () => 0 },
        clearTimeout,
        requestAnimationFrame(fn) {
            frames.set(++next, fn);
            return next;
        },
        cancelAnimationFrame(id) {
            frames.delete(id);
        }
    });
    for (const file of ['../data/naturals', '../data/wonders', '../data/works', 'poi-render', 'zoom-sites', 'map-detail', 'map']) {
        vm.runInContext(fs.readFileSync(path.join(__dirname, '../site/engine/app', file + '.js'), 'utf8'), ctx);
    }
    const W = 1000,
        H = 500;
    const map = Object.assign(Object.create(G.MapView.prototype), {
        W,
        H,
        vw: 2000,
        vh: 1000,
        view: { x: 0, y: 0, s: 96 },
        kmPerGrid: 20,
        d: { W, H, cities: [{ x: 500, y: 250, pop: 9000 }], naturals: [{ x: 620, y: 280, proto: 'nat-summit', id: 7 }] },
        cv: {
            focus() {},
            setPointerCapture() {},
            classList: { add() {}, remove() {}, contains: () => false },
            addEventListener(name, fn) {
                events[name] = fn;
            }
        },
        app: {
            tab: 'geo',
            worldKey: () => 'test',
            call: async (type, {idx}) => ({type, idx})
        },
        draw() { calls.push('draw'); },
        scheduleFrame() { calls.push('scheduleFrame'); },
        focusCenter: () => [1000, 500],
        terrain3d: {
            active: true,
            bookmark() {
                const {x, y, s} = map.view;
                return {cx: (map.vw / 2 - x) / s, cy: (map.vh / 2 - y) / s, zoom: map.zoomRel()};
            },
            beginCity() { calls.push('beginCity'); },
            leaveCity({cx, cy, zoom}) {
                calls.push('leaveCity');
                const s = zoom * map.fitScale();
                Object.assign(map.view, {x: map.vw / 2 - cx * s, y: map.vh / 2 - cy * s, s});
            },
            pick: () => [500, 250],
            project: () => [1000, 500],
            place(x, y, sx, sy, s) {
                Object.assign(map.view, { x: sx - x * s, y: sy - y * s, s });
            },
            stop() {
                calls.push('stop');
                this.active = false;
            }
        }
    });
    map.detail = Object.assign(Object.create(G.MapDetail.prototype), {
        map,
        inspector: { show() {} },
        pick() {
            assert.fail('三维缩放不应调用实景拾取');
        },
        enter(site, x, y, target, prepared, returnView) {
            this.site = site;
            this.entry = { base: map.maxScale(), x, y, returnView };
            this.prepared = prepared;
        }
    });
    map.bindInput();
    function finish() {
        for (const [id, fn] of frames) {
            frames.delete(id);
            fn(1000);
        }
    }
    return { map, events, finish, calls, G };
}

test('3D 城市只在场景绘制后揭开，提前返回不残留过渡层，旧结果不能关闭新入场', () => {
    const elements = {
        cityArrival: { setAttribute(k, v) { this[k] = v; } },
        cityArrivalName: {}, cityArrivalStage: {},
        detailMenu: { setAttribute() {} }, detailChoices: { replaceChildren() {} }
    };
    const { map, G } = makeMap(elements);
    const d = map.detail;
    delete d.enter;
    d.inspector.set = (detail, site) => { detail.selected = site; };
    d.load = async () => {};
    map.app.onHover = () => {};
    map.app.nameOf = (id, name) => name;
    const origin = map.terrain3d.bookmark();
    const arrive = name => d.enter({ id: 0, kind: 'city', name, item: map.d.cities[0] },
        1000, 500, undefined, undefined, origin);
    const hidden = () => elements.cityArrival['aria-hidden'];
    arrive('甲城');
    const stale = d.entry;
    assert.equal(hidden(), 'false');
    assert.equal(elements.cityArrivalName.textContent, '甲城');
    d.release();
    assert.equal(hidden(), 'true');
    arrive('乙城');
    d.failed(stale, new Error('上次加载取消'));
    assert.equal(hidden(), 'false');
    assert.equal(elements.cityArrivalName.textContent, '乙城');
    d.cityRendered();
    assert.equal(hidden(), 'true');
    assert.equal(d.inTerrain, true);
    d.release();
    d.enter({ id: 0, kind: 'city', name: '二维', item: map.d.cities[0] }, 1000, 500);
    assert.equal(hidden(), 'true');
    assert.equal(d.inTerrain, false);
    assert.equal(d.enter, G.MapDetail.prototype.enter);
});

test('3D 滚轮、加号、双指缩放可超过 48 倍，最大 144 倍，保持地图视图', () => {
    const { map, events, finish } = makeMap();
    assert.equal(map.fitScale(), 2);
    assert.equal(map.detail.scale(0, 0, 0), map.minScale());
    events.wheel({ preventDefault() {}, offsetX: 1000, offsetY: 500, deltaY: -120 });
    finish();
    assert.ok(map.zoomRel() > 48 && map.zoomRel() < 72);
    map.zoomAt(1000, 500, 1.6);
    finish();
    assert.ok(map.zoomRel() > 96 && map.zoomRel() < 144);
    events.pointerdown({ pointerId: 1, offsetX: 900, offsetY: 500 });
    events.pointerdown({ pointerId: 2, offsetX: 1000, offsetY: 500 });
    events.pointermove({ pointerId: 2, offsetX: 1200, offsetY: 500 });
    assert.equal(map.zoomRel(), 144);
    assert.equal(map.terrain3d.active, true);
    assert.equal(map.detail.active, false);
});

test('3D 点选城楼、底座和城名，进城全程保持 3D，返回恢复原来的高倍率视角', async () => {
    const { map, finish, calls } = makeMap();
    map.view = { x: -120000, y: -60000, s: 260 };
    const before = { ...map.view };
    const bookmark = map.terrain3d.bookmark();
    map.zoomAt = map.setScaleAt = () => assert.fail('三维进出城不应调用二维缩放');
    map.cityDots = [{ id: 'city:0', x: 900, y: 450, r: 17, top: 23, bottom: 10 }];
    map.hits = [{ id: 'city:0', box: [878, 464, 922, 478] }];
    for (const [x, y] of [[885, 430], [912, 459], [890, 475]]) {
        const target = map.detailAt(x, y);
        assert.equal(target.kind, 'city');
        assert.equal(target.id, 0);
    }
    assert.equal(map.cityAt(925, 450), null);
    let requested = 0;
    map.app.call = async (type, {idx}) => {
        assert.equal(type, 'cityInput');
        assert.equal(idx, 0);
        requested++;
        return {data: {}};
    };
    assert.ok(map.detail.inspect(map.detailAt(885, 430), [502, 247]));
    assert.equal(requested, 1);
    assert.equal(map.terrain3d.active, true);
    assert.equal(calls.includes('beginCity'), false);
    finish();
    assert.deepEqual(await map.detail.prepared, {data: {}});
    assert.equal(map.terrain3d.active, true);
    assert.deepEqual(calls.slice(-2), ['beginCity', 'draw']);
    assert.equal(map.detail.site.id, 0);
    assert.deepEqual(map.detail.entry.returnView, bookmark);
    assert.notDeepEqual(map.view, before);
    assert.ok(map.view.s <= map.detail.entry.base);
    assert.equal(map.detail.inTerrain, true);
    assert.equal(map.detail.active, true);
    const atExit = calls.length;
    map.detail.back();
    finish();
    map.detail.update();
    assert.deepEqual(calls.slice(atExit), ['leaveCity', 'draw', 'scheduleFrame']);
    assert.equal(calls.includes('stop'), false);
    assert.equal(map.terrain3d.active, true);
    assert.equal(map.detail.active, false);
    assert.equal(map.detail.entry, null);
    assert.deepEqual(map.view, before);
});

test('3D 取消飞行不会误入城，山峰进入本地三维实景并保留高倍率返回视角', () => {
    const {map, finish, calls} = makeMap();
    assert.ok(map.detail.inspect({ kind: 'city', id: 0 }, [500,250]));
    map.stopMotion();
    finish();
    assert.equal(calls.includes('beginCity'), false);
    assert.equal(map.terrain3d.active, true);
    assert.equal(map.detail.active, false);
    const peak = { kind: 'natural', id: 7 };
    assert.ok(map.detail.inspect(peak, [500,250]));
    finish();
    assert.equal(map.detail.inTerrain, true);
    assert.equal(map.detail.site.kind,'natural');
    assert.equal(map.detail.site.id,7);
    assert.equal(map.detail.entry.returnView.zoom, 48);
    map.detail.back();
    map.view.s = 260;
    assert.ok(map.detail.inspect(peak, [500,250]));
    finish();
    assert.equal(map.detail.entry.returnView.zoom, 130);
    assert.equal(map.terrain3d.active, true);
    assert.equal(map.detail.active, true);
    assert.equal(map.view.x, 1000 - 620 * map.view.s);
    map.detail.back();
    assert.equal(map.zoomRel(), 130);
    assert.equal(map.detail.active, false);
    assert.equal(calls.includes('stop'), false);
});

test('3D 远古地貌按实际地域中心与半径取全貌，不进城也不切到平面', () => {
    const {map, finish, calls} = makeMap();
    const n = { id: 8, proto:'magic-ringsea', x:550, y:270, metrics:{ centerX:560,centerY:250,radius:20 } };
    map.d.naturals.push(n);
    map.naturalDots=[{natural:n,x:815,y:570,r:9}];
    const target = map.detailAt(821,569);
    assert.equal(target.kind, 'natural');
    assert.equal(target.id, n.id);
    assert.ok(map.detail.inspect(target, [n.x,n.y]));
    finish();
    assert.equal(map.detail.active, false);
    assert.equal(map.terrain3d.active, true);
    assert.equal(map.view.s,20.5);
    assert.equal(map.view.x,1000-n.metrics.centerX*map.view.s);
    assert.equal(calls.includes('beginCity'), false);
});

test('巨景的生成间距不占用邻岛，原址标记仍可点击', () => {
    const { map } = makeMap();
    const grove = {
        id: 8,
        proto: 'magic-amber',
        x: 505,
        y: 250,
        metrics: { giant: true, radius: 29, spanKm: 1160 }
    };
    map.d.naturals = [grove];
    map.toGrid = () => [500, 250];
    assert.ok(map.detail.sites.some((s) => s.item === grove));
    assert.equal(map.detail.landscapeAt(1000, 500), null);
    map.naturalDots = [{ natural: grove, x: 1480, y: 486, r: 9 }];
    assert.equal(map.detailAt(1480, 486).id, grove.id);
    assert.equal(map.naturalAt(1440, 486), null);
});

test('3D 奇观和首都同址时让开城标，模型与名称均能点进原址', () => {
    const {map, finish} = makeMap();
    const w = { id: 'w1', proto: 'tomb-pyramid', now:'whole', city:-1, x:500, y:250, prestige:96 };
    map.d.wonders=[w];
    map.cityDots=[{id:'city:0',x:800,y:500,r:12,top:15,bottom:8}];
    map.hits=[];
    map.wonderDots=[];
    map.ctx={measureText:()=>({width:40})};
    map._drawPoiText=()=>{};
    let submitted;
    map.terrain3d.pick=(x,y)=>[x,y];
    map.terrain3d.wonder=(w,x=800,y=500)=>({x,y,top:15,bottom:9,radius:12});
    map.terrain3d.submitCity=model=>{submitted=model;};
    map.drawWonder(w,800,500,(x,y,r,b)=>y<514 && b>485,()=>{},3,'wonder:w1','古代陵墓',false,1,1);
    assert.ok(submitted);
    assert.equal(map.detailAt(800,500).kind,'city');
    const hit=map.detailAt(submitted.x,submitted.y);
    assert.equal(hit.kind,'wonder');
    assert.equal(hit.id,'w1');
    const text=map.hits[0];
    assert.equal(map.detailAt(text.x,text.y).id,'w1');
    assert.ok(map.detail.inspect(hit,[w.x,w.y]));
    finish();
    assert.equal(map.detail.inTerrain,true);
    assert.equal(map.detail.site.id,'w1');
});

test('2D 的 48 倍上限及附近地点的自动实景入口保持不变', () => {
    const { map } = makeMap();
    map.terrain3d.stop();
    map.detail.pick = () => null;
    assert.equal(map.detail.scale(120, 1000, 500), 48 * map.fitScale());
    map.detail.pick = () => map.detail.sites[0];
    assert.equal(map.detail.scale(120, 1000, 500), 120);
    assert.equal(map.detail.site.kind, 'city');
});

test('自然实景首次平面取景容纳旋转后的长幅主体，保留手动倍率与人文取景', () => {
    function enter(proto, deep, w, h, scale, kind = 'natural') {
        const { map, G, finish } = makeMap();
        map.terrain3d.stop();
        map.vw = w;
        map.vh = h;
        map.focusCenter = () => [w / 2, h / 2];
        if (deep) G.DeepMap = { kind: deep, year: 1, layer: {}, canZoom: true };
        const radius = deep ? (kind === 'natural' ? 1100 : 440) : G.DataNaturals.BY_ID[proto].siteHalf;
        map.detail.go({ kind, deep, id: 21, x: 500, y: 250, item: { proto }, year: 1, radius }, scale);
        finish();
        const target = map.detail.deferred;
        assert.equal(target.x, w / 2);
        assert.equal(target.y, h / 2);
        return { radius, s: target.s / map.detail.metres };
    }
    for (const [proto, deep] of [
        ['cave-fossils', 'cave'],
        ['cave-cascades', 'cave'],
        ['sea-ribbons', 'seabed'],
        ['nat-smokers', undefined],
        ['magic-veil', undefined],
        ['magic-tidewall', undefined],
        ['magic-skywater', undefined]
    ]) {
        for (const [w, h] of [
            [1042, 872],
            [640, 940]
        ]) {
            const { radius, s } = enter(proto, deep, w, h);
            // The outer gyre of magic-tidewall form 3939802049 reaches
            // 17.313 local units. It can align with either screen edge.
            const reach = 17.313 * 0.055 * radius * s;
            assert.ok(reach < Math.min(w, h) / 2, proto);
            assert.ok(2 * radius * s > Math.min(w, h), proto);
        }
    }
    assert.equal(enter('cave-fossils', 'cave', 1042, 872, 1.25).s, 1.25);
    assert.equal(enter('magic-veil', undefined, 1042, 872, 1.25).s, 1.25);
    for (const [proto, fill] of [['nat-arches', 0.74], ['magic-tortoise', 0.60]]) {
        const { radius, s } = enter(proto, undefined, 1042, 872);
        assert.ok(Math.abs(s * radius - 872 * fill) < 1e-8, proto);
    }
    const monument = enter('cave-archive', 'cave', 1042, 872, undefined, 'wonder');
    assert.ok(Math.abs(monument.s * monument.radius - 872 * 1.05) < 1e-8);
});

test('城图可独立覆盖视口时先显示，周边地表补齐不会再次淡入或抢走镜头', () => {
    let now = 500;
    const G = { TownView: { layoutBounds: () => ({cx: 0, cy: 0, width: 2000, height: 1500}) } };
    const status = { firstElementChild: { firstElementChild: {} }, querySelector: () => ({}) };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/map-detail.js'), 'utf8'), {
        window: G,
        performance: { now: () => now },
        document: { getElementById: () => status }
    });
    for (const half of [3000, 1100]) {
        const zooms = [];
        const site = {kind: 'city', id: 0};
        const camera = { cx: 0, cy: 0, w: 1200, h: 900, s: 0.354 };
        const map = {
            W: 1088, vw: camera.w, vh: camera.h, kmPerGrid: 20, d: {}, app: {},
            view: {s: 100}, draw() {}, drawDynamic() {},
            zoomAt(x,y,f) { zooms.push([x,y,f]); this.view.s *= f; }
        };
        const detail = Object.assign(Object.create(G.MapDetail.prototype), {
            map, camera, site, selected: site, inspector: { bounds: () => null },
            entry: { base: 50, grid: [50, 90], autoFit: true, towns: [] },
            deferred: { x: 600, y: 450, s: 5000 },
            title: () => '城市', constrain() {}, async loadNeighbours() {}
        });
        detail.ready({ sk: { half }, setRegion() {} }, { frame: {originX:50, originY:90, metresX:20000, metresY:20000} });
        detail.update();
        now += 300;
        detail.update();
        assert.equal(detail.opaque, half === 3000);
        assert.equal(zooms.length, half === 3000 ? 1 : 0);
        detail.regionReady({half: 52000});
        detail.update();
        assert.equal(detail.opaque, half === 3000);
        assert.equal(zooms.length, 1);
        now += 300;
        detail.update();
        assert.equal(detail.opaque, true);
    }
});

test('城市实景覆盖屏幕后按时间收完过渡，滚轮停在交界倍率不会保留两套水系', () => {
    let now = 500;
    const G = {};
    const status = { firstElementChild: { firstElementChild: {} }, querySelector: () => ({}) };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../site/engine/app/map-detail.js'), 'utf8'), {
        window: G,
        performance: { now: () => now },
        document: { getElementById: () => status }
    });
    const camera = { cx: 0, cy: 0, w: 1200, h: 900, s: 0.015 };
    const detail = Object.assign(Object.create(G.MapDetail.prototype), {
        map: { d: {}, app: {}, view: { s: 300 }, drawDynamic() {} },
        entry: { start: 0, base: 42 },
        renderer: {},
        region: { half: 52000 },
        selected: { kind: 'city' },
        title: () => '临湖城',
        constrain() {},
        camera
    });
    detail.update();
    now += 80;
    detail.update();
    assert.ok(detail.regionFade > 0 && detail.regionFade < 1);
    now += 500;
    detail.update();
    assert.equal(detail.regionFade, 1);
    assert.equal(detail.opaque, true);
    // 缩小到区域图只覆盖部分屏幕，再次放大必须重新计算过渡。
    camera.s = 0.01;
    detail.update();
    assert.equal(detail.regionFade, 0);
    assert.equal(detail.opaque, false);
    camera.s = 0.012;
    detail.update();
    assert.equal(detail.regionFade, 0);
    now += 500;
    detail.update();
    assert.equal(detail.opaque, true);
});

test('三维大坝图标、名称和历史遗迹均可进入，返回时恢复原视角', () => {
    const {map,finish,calls} = makeMap();
    const seg = {pts:[524,244]};
    const work = {id:'dam',proto:'work-dam',geom:'point',segs:[seg]};
    map.d.works = [work];
    const marker = {work,seg,x:510,y:292};
    map.workHitCache = {workPoints:[marker],workHits:[]};
    map.hits=[{id:'work:dam',box:[525,285,571,299],workHit:marker}];
    map.ctx={measureText:()=>({width:46})};
    map.symbols={natural(){}};
    map._drawPoiText=()=>{};
    map.terrain3d.landform=()=>null;
    map.naturalDots=[];
    map.drawNatural(map.d.naturals[0],510,292,()=>false,()=>{},3,'natural:7','瀑布',false,1,1);
    const [fall]=map.naturalDots;
    assert.equal(map.detailAt(fall.x,fall.y).kind,'natural');
    map.d.heritage=[{id:19,kind:'capital',historicCity:2,x:517,y:255}];
    map.app.tab='human';
    map.app.topic=()=>'poi';
    map.heritageDots=[{i:0,x:450,y:280}];
    for(const [x,y,kind,id] of [[510,292,'work','dam'],[550,290,'work','dam'],[450,280,'heritage',19]]){
        const ref=map.detailAt(x,y);
        assert.equal(ref.kind,kind);
        assert.equal(ref.id,id);
        const start=map.terrain3d.bookmark();
        assert.ok(map.detail.inspect(ref,[524,244]));
        finish();
        assert.equal(map.detail.inTerrain,true);
        assert.equal(map.detail.site.id,id);
        assert.deepEqual(map.detail.entry.returnView,start);
        map.detail.back();
        finish();
    }
    assert.equal(calls.includes('stop'), false);
});

test('全部工程、人文和自然奇观均按实际归属在三维中取景', () => {
    const { map, finish, G } = makeMap();
    const d=map.d;
    const pos={x:520,y:251};
    d.works=G.DataWorks.PROTOS.map(p=>({...pos,proto:p.id,id:p.id,geom:p.geom,city:0,segs:[{pts:[520,251,525,248],cities:[0]}]}));
    d.wonders=G.DataWonders.PROTOS.map(p=>({...pos,proto:p.id,id:p.id,city:p.base==='city'?0:-1}));
    d.naturals=Object.values(G.DataNaturals.BY_ID).map(p=>({...pos,proto:p.id,id:p.id,metrics:{centerX:520,centerY:251,radius:15}}));
    for(const [kind,items] of [['work',d.works],['wonder',d.wonders],['natural',d.naturals]]) for(const item of items) {
        assert.equal(map.detail.inspect({kind,id:item.id},[520,251]),true,item.id);
        finish();
        assert.equal(map.terrain3d.active,true,item.id);
        const regional=kind==='natural' && G.DataNaturals.BY_ID[item.proto].worldOnly;
        assert.equal(map.detail.inTerrain,!regional,item.id);
        if(!regional) {
            assert.ok(map.detail.site.kind==='city'||map.detail.site.id===item.id,item.id);
            map.detail.back();
            finish();
        }
    }
});
