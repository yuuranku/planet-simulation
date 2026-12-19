/* 在同一张地图上继续缩放。相邻聚落共用地表，退出时一并释放。 */
interface MapDetailScope {
    DetailInspector: any;
    DeepMap: any;
    Studio: any;
    Timeline: any;
    ZoomSites: any;
    DataNaturals: any;
    TownView: any;
    RegionWorks: any;
    AtlasViewport: any;
    MapIcons: any;
    MapDetail: any;
    [key: string]: any;
}

(function (G: MapDetailScope) {
    'use strict';
    const $ = (id: string): any => document.getElementById(id);
    const labels: Record<string, string> = { city: '城市', fort:'边关', wonder: '人文奇观', natural: '自然奇观', work: '重大工程', heritage:'历史遗迹' };
    const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
    const smooth = (t: number): number => (t = clamp(t, 0, 1), t * t * (3 - 2 * t));

    class MapDetail {
        declare map: any;
        declare inspector: any;
        declare entry: any;
        declare index: any;
        declare selected: any;
        declare selectedLayer: any;
        declare worker: any;
        declare neighbours: any;
        declare settle: any;
        declare lastCamera: any;
        declare snapshot: any;
        declare dirty: any;
        declare region: any;
        declare regionFade: any;
        declare area: any;
        declare glide: any;
        declare site: any;
        declare camera: any;
        declare renderer: any;
        declare frame: any;
        declare bounds: any;
        declare _nbMask: any;
        declare waiting: any;
        declare opaque: any;
        declare deferred: any;
        declare fade: any;
        constructor(map: any) {
            this.map = map;
            this.inspector = new G.DetailInspector(this);
            this.reset();
            $('detailMenu').onclick = () => this.menu($('detailSites').hidden);
            $('detailClose').onclick = () => this.menu(false);
            $('detailBack').onclick = () => this.back();
            document.addEventListener('pointerdown', e => {
                if (!$('detailSites').hidden && !$('detailNav').contains(e.target)) this.menu(false);
            });
        }
        get supported() {
            const m = this.map, a = m.app;
            return !!m.d && !G.DeepMap?.layer && !G.Studio?.isOpen && !G.Timeline?.on &&
                (!a.tool || a.tool === 'info') && a.tab !== 'plates';
        }
        get active() { return !!this.entry && this.map.view.s > this.entry.base * 1.000001; }
        get sites() { return this.index ||= G.ZoomSites.list(this.map.d); }
        get metres() { return this.map.kmPerGrid * 1000; }
        reset() {
            this.release();
            this.index = null;
            this.menu(false);
        }
        release() {
            this.inspector.show(false);
            this.selected=this.selectedLayer=null;
            this.worker?.terminate();
            for (const layer of this.neighbours || []) {
                layer.abort?.();
                layer.worker?.terminate();
            }
            this.neighbours=[];
            clearTimeout(this.settle);
            this.settle=this.lastCamera=this.snapshot=null;
            this.dirty=false;
            this.region?.detail.close();
            this.region?.image.close();
            this.region?.density.close();
            this.region?.crowns.close();
            this.region?.texture?.image.close();
            this.regionFade = 0;
            this.area=false;
            this.region = this.glide = null;
            this.worker = this.site = this.entry = this.camera = this.renderer = this.frame = this.bounds = null;
            this.waiting = this.opaque = false;
            this.deferred = null;
        }
        exit() {
            if (!this.site) return;
            const m = this.map;
            if (this.active) {
                m.stopMotion();
                m.setScaleAt(this.entry.base, m.vw/2, m.vh/2);
                m.stillView = null;
            }
            this.release();
        }
        back() {
            const m = this.map;
            if (!this.active) return;
            const {base, x, y} = this.entry;
            this.glide = this.deferred = null;
            m.zoomAt(x, y, base / m.view.s, 740);
            m.cv.focus({preventScroll:true});
        }
        // 世界地图经度可循环，始终使用指针所在的地图副本。
        wrap(x: any, near: any) {
            return x + Math.round((near - x) / this.map.W) * this.map.W;
        }
        nearest(x: any, y: any, kind: any, limit = Infinity) {
            const m = this.map, [u, v] = m.toGrid(x, y);
            let best = null, d2 = (limit / m.view.s) ** 2;
            for (const site of this.sites) {
                if (kind && site.kind !== kind) continue;
                if (!kind && site.kind==='heritage') continue; // 遗迹仅响应可见标记和文字的实际命中
                const r = (this.wrap(site.x, u) - u) ** 2 + (site.y - v) ** 2;
                if (r < d2) { best = site; d2 = r; }
            }
            return best;
        }
        // 覆盖型地貌可沿范围内任意地点下钻。以视口中心为取景原点，避免把整片冰原吸向地标。
        landscapeAt(x: any,y: any) {
            const m=this.map, [gx,gy]=m.toGrid(x,y);
            if (gy<0 || gy>=m.H) return null;
            const u=((gx%m.W)+m.W)%m.W, cos=Math.max(.05,Math.sin(Math.PI*gy/m.H));
            const zone=m.d.magic?.zone?.[Math.floor(gy)*m.W+Math.floor(u)];
            let match=null,best=Infinity;
            for(const t of this.sites) {
                if(t.kind!=='natural') continue;
                const {metrics}=t.item;
                const extent=G.DataNaturals.radiusKm(metrics,m.kmPerGrid);
                if(!extent || metrics.region && zone!==metrics.region) continue;
                const d=Math.hypot((this.wrap(t.x,u)-u)*cos,t.y-gy)*m.kmPerGrid/extent;
                if (d<best && d<=(metrics.region ? 1.8 : 1)) {match=t;best=d;}
            }
            return match && {...match,x:u,y:gy,area:true};
        }
        pick(x: any, y: any) {
            const m = this.map;
            const target=m.detailAt(x,y);
            if(target) {
                const site=G.ZoomSites.resolve(this,target,m.toGrid(x,y));
                if(site)return {...site,target};
                if(target.kind==='natural')return null;
            }
            return this.nearest(x,y,null,18) || this.landscapeAt(x,y);
        }
        // 世界地图、搜索与实景资料共用同一地点。已加载的邻城在本地平滑取景。
        overview(nat: any) {
            const m=this.map, mt=nat.metrics;
            const y=mt.centerY, stretch=Math.max(.1,Math.sin(Math.PI*y/m.H));
            const scale=.82*Math.min(m.vw*stretch,m.vh)/(2*mt.radius);
            m.flyTo(mt.centerX,y,scale/m.fitScale());
        }
        inspect(ref: any,grid?: any) {
            if(!this.supported)return false;
            if(ref.kind==='natural') {
                const nat=this.map.d.naturals.find((n: any)=>n.id===ref.id);
                if(nat && G.DataNaturals.BY_ID[nat.proto]?.worldOnly) {
                    this.overview(nat);
                    return true;
                }
            }
            const site=G.ZoomSites.resolve(this,ref,grid);
            if(!site)return false;
            const layer=this.region && [this,...this.neighbours].find(t=>t.renderer &&
                t.site.kind===site.kind && t.site.id===site.id && t.site.segIndex===site.segIndex);
            if(layer && (!this.area || layer!==this)) {
                this.inspector.set(layer,ref);
                const b=this.inspector.bounds(layer)||layer.bounds;
                if(b)this.focusLayer(layer,b);
                this.map.drawDynamic();
            } else this.go(site,undefined,ref);
            return true;
        }
        selectAt(sx: any,sy: any) {
            if(!this.region || !this.camera)return;
            const hit=this.inspector.hit(sx,sy);
            if(!hit) {
                if(!this.inspector.panel.hidden)this.inspector.show(false);
                return;
            }
            const [layer,ref]=hit;
            const changed=layer!==this.selectedLayer || this.selected.id!==ref.id || this.selected.kind!==ref.kind;
            if(changed)this.inspector.set(layer,ref);
            const bounds=this.inspector.bounds(layer)||layer.bounds;
            const cam=this.camera;
            // 滚轮停在城郊总览时，单击当前城市也要能再靠近。
            if(bounds && (changed || cam.s<.5*Math.min(cam.w/bounds.width,cam.h/bounds.height))) {
                this.focusLayer(layer,bounds);
            } else if(!this.inspector.panel.hidden || !changed) {
                this.inspector.show(true);
            }
            this.map.drawDynamic();
        }
        focusLayer(layer: any,bounds: any) {
            const m=this.map, e=this.entry, {cx,cy,s}=this.camera;
            const tx=(layer.x||0)+bounds.cx, ty=(layer.y||0)+bounds.cy;
            const target=Math.min(5.2,.83*Math.min(m.vw/bounds.width,m.vh/bounds.height));
            m.stopMotion();
            const start=performance.now(), v=m.view;
            const move=(now: any)=>{
                if(e!==this.entry)return;
                const t=clamp((now-start)/530,0,1), f=t*t*(3-2*t);
                const z=s*Math.pow(target/s,f);
                v.s=z*this.metres;
                v.x=m.vw/2-(this.frame.originX*this.metres+cx+(tx-cx)*f-e.pivotX*(1-this.metres/this.frame.metresX))*z;
                v.y=m.vh/2-(this.frame.originY*this.metres+cy+(ty-cy)*f-e.pivotY*(1-this.metres/this.frame.metresY))*z;
                if(t===1)m.motion=0;
                m.draw();
                if(t<1)m.motion=requestAnimationFrame(move);
            };
            m.motion=requestAnimationFrame(move);
        }
        title(t: any) {
            const name = this.map.app.nameOf(t.kind + ':' + t.id, t.name);
            return t.kind === 'work' && t.item.segs.length > 1 ? name + ' · 第' + (t.segIndex + 1) + '段' : name;
        }
        menu(show: any) {
            $('detailSites').hidden = !show;
            $('detailMenu').setAttribute('aria-expanded', String(show));
            const list = $('detailChoices');
            list.replaceChildren();
            if (!show) return;
            const m = this.map, [x, y] = m.focusCenter();
            for (const kind of Object.keys(labels)) {
                const t = this.nearest(x, y, kind);
                if (!t) continue;
                const b = document.createElement('button');
                b.type = 'button';
                b.dataset['kind'] = kind;
                b.innerHTML = '<small></small><span></span>';
                b.firstChild!.textContent = labels[kind];
                b.lastChild!.textContent = b.title = this.title(t);
                b.onclick = () => {
                    this.menu(false);
                    this.inspect(t);
                };
                list.append(b);
            }
            if (!list.children.length) list.textContent = '当前世界没有可查看的地表实景。';
        }
        go(t: any, scale: any, target: any) {
            const m=this.map;
            if(t.kind==='natural' && t.item.lookout)t={...t,...t.item.lookout};
            m.flyTo(t.x,t.y,48,()=>{
                if (!this.supported) return;
                const [x,y]=m.focusCenter();
                this.enter(t,x,y,target);
                this.entry.autoFit=!scale;
                const s=scale || Math.min(m.vw,m.vh)/t.radius * (t.kind==='city' ? .68 : 1.05);
                m.zoomAt(x,y,s*this.metres/m.view.s,1000);
                m.cv.focus({preventScroll:true});
            });
        }
        scale(request: any, x: any, y: any) {
            const m = this.map, base = m.maxScale();
            let ns = Math.max(m.minScale(), request);
            if (this.entry && ns <= m.view.s) {
                this.glide = null;
                this.deferred = null;
                return ns;
            }
            if (!this.supported) return Math.min(base, ns);
            if (!this.entry && ns > base && ns > m.view.s) {
                const t = this.pick(x, y);
                if (t) this.enter(t, x, y);
            }
            if (!this.entry) return Math.min(base, ns);
            // 生成时继续显示世界底图，累计快速滚轮的距离。就绪后平滑接上。
            if (this.deferred && ns > m.view.s) ns *= this.deferred.s / m.view.s;
            ns = Math.min(8 * this.metres, ns);
            if (!this.region && ns > 2 * base) {
                this.deferred = {s:ns, x, y};
                return 2 * base;
            }
            return ns;
        }
        enter(t: any, x: any, y: any, target=t.target) {
            const m = this.map;
            this.release();
            this.menu(false);
            m.app.onHover(null);
            m.stillView = null;
            if (!t.area && t.kind==='natural' && t.item.proto==='magic-worldtree') {
                target=t;
                t=G.ZoomSites.resolve(this,target);
            }
            this.site = t;
            this.inspector.set(this,target || t);
            $('detailInfoToggle').disabled=true;
            // 无人聚落保留旧址，不能套用有人城镇的街区和人口模型。
            this.area = t.kind==='city' && t.item.pop===0 ||
                t.kind==='natural' && (t.area || !G.DataNaturals.BY_ID[t.item.proto].hasSiteView);
            this.entry = {base:m.maxScale(), x, y, grid:m.toGrid(x, y), phase:0};
            const entry = this.entry;
            this.load(t,entry).catch(err => this.failed(entry,err));
        }
        failed(entry: any,error: any) {
            if (entry !== this.entry) return;
            console.error('实景绘制失败', error);
            this.exit();
            this.map.app.toast('未能生成该地点的实景，已返回世界地图。');
        }
        async load(t: any, entry: any) {
            const a = this.map.app, {kind, id, segIndex} = t;
            const w = this.worker = G.TownView.createWorker();
            w.onerror = (e: any) => this.failed(entry,e.message);
            if(this.area) {
                const {data}=await a.call('regionInput',{x:t.x,y:t.y,half:52000});
                if (this.entry !== entry) return;
                if(!data)throw Error('未取得周边地形');
                entry.towns=data.towns;
                this.frame=data.frame;
                this.frame.originX=this.wrap(this.frame.originX,entry.grid[0]);
                Object.assign(entry,{dx:0,dy:0,pivotX:0,pivotY:0,start:performance.now()});
                const closeBitmaps = (msg: any) => {
                    for (const k of ['image', 'detail', 'density', 'crowns']) msg?.[k]?.close?.();
                };
                w.onmessage = ({ data: msg }: MessageEvent) => {
                    if (this.entry !== entry) { closeBitmaps(msg); return; }
                    if (msg?.type === 'error') return this.failed(entry, msg.message);
                    if (msg?.type === 'texture') return this.textureReady(msg);
                    try {
                        this.renderer = G.TownView.createRenderer(document.createElement('canvas'));
                        this.regionReady(msg);
                    } catch (err: unknown) {
                        closeBitmaps(msg);
                        this.failed(entry, err instanceof Error ? err.message : String(err));
                    }
                };
                w.onmessageerror = () => {
                    if (this.entry === entry) this.failed(entry, '周边地形结果无效');
                };
                w.postMessage({type:'region',job:1,area:true,input:data});
                return;
            }
            const [type,args,key] = kind === 'city' ? ['cityInput',{idx:id},'town:c:' + id] :
                kind === 'fort' ? ['fortInput',{fortId:id},'town:f:'+id] :
                kind === 'natural' ? ['naturalInput',{naturalId:id},'town:nat:'+id] :
                kind === 'heritage' ? ['heritageInput',{heritageId:id},'town:heritage:'+id] :
                kind === 'wonder' ? ['wonderInput',{wonderId:id},'town:w:' + id] :
                ['workInput',{workId:id,segIndex},'town:wk:' + id + ':s' + segIndex];
            const {data:input} = await a.call(type, {...args,worldKey:a.worldKey()});
            if (this.entry !== entry) return;
            if (!input) throw Error('未取得实景地形');
            const {axes, variant, labelNames} = await G.TownView.prepareLayout(input,a.names[key]);
            if (this.entry !== entry) return;
            w.onmessage = ({data:msg}: any) => {
                if (this.entry !== entry) {
                    for (const k of ['image', 'detail', 'density', 'crowns']) msg?.[k]?.close?.();
                    return;
                }
                try {
                    if (msg.type === 'error') throw Error(msg.message);
                    if (msg.type === 'texture')return this.textureReady(msg);
                    if (msg.type === 'skeleton') {
                        const r = G.TownView.createRenderer(document.createElement('canvas'));
                        r.wonderInput = input.city;
                        if(input.city.treeCity)r.treeCenter=input.ancientGround.center;
                        r.climate = input.climate;
                        r.cityName = this.title(t);
                        r.labelNames = labelNames;
                        r.setSkeleton(msg.skeleton);
                        this.ready(r,input);
                    } else if (msg.type === 'region') {
                        this.regionReady(msg);
                    } else if (msg.type === 'details') {
                        this.addDetails(this,msg);
                        this.map.drawDynamic();
                    }
                } catch (err) { this.failed(entry,err); }
            };
            w.postMessage({type:'skeleton', job:1, input, axes, variant});
            const {originX:x,originY:y} = input.frame;
            const region = await a.call('regionInput', {x,y,half:52000});
            if (this.entry !== entry) return;
            if (!region.data) throw Error('未取得周边地形');
            entry.regionInput = region.data;
            this.startRegion();
        }
        startRegion() {
            const e=this.entry,r=this.renderer;
            if (!r || !e.regionInput) return;
            const input=e.regionInput;
            input.cityIndex=this.site.kind==='city' ? this.site.id : -1;
            input.industrial=r.wonderInput.era==='industrial';
            input.population=this.site.kind==='city' ? r.wonderInput.population : 0;
            e.towns=input.towns;
            input.irrigated=!!r.sk.siteGeo?.fieldDistrict;
            this.worker.postMessage({type:'region',job:1,input});
            delete e.regionInput;
        }
        ready(renderer: any, input: any) {
            const m = this.map, e = this.entry, f = this.frame = input.frame;
            this.renderer = renderer;
            if(this.site.kind==='work')e.workInput=input;
            this.startRegion();
            this.bounds=G.TownView.layoutBounds(renderer.sk,input);
            const focus=this.inspector.bounds(this);
            const bounds=focus || this.bounds;
            if(e.autoFit && this.deferred && ['city','fort','heritage'].includes(this.site.kind)) {
                const fit=Math.min(m.vw/bounds.width,m.vh/bounds.height);
                this.deferred.s=this.metres*Math.min(focus?5.2:3.5,(focus ? .8 : .59)*fit);
            }
            f.originX = this.wrap(f.originX,e.grid[0]);
            // 城市窗口可能被移到附近岸线，或按纬度在东西向压缩。
            // 保留世界上的真实取样原点，随缩放消化标记与建筑中心的差值。
            e.dx = f.originX + bounds.cx / f.metresX - e.grid[0];
            e.dy = f.originY + bounds.cy / f.metresY - e.grid[1];
            e.start = performance.now();
            e.pivotX = bounds.cx;
            e.pivotY = bounds.cy;
            m.draw();
        }
        regionReady(msg: any) {
            const m = this.map;
            this.region = msg;
            try {
                this.renderer.setRegion(msg);
                const e = this.entry;
                if (e.workInput) G.RegionWorks.prepare(msg, this.renderer.sk, e.workInput, this.site.item, this.site.segIndex, m.W);
                delete e.workInput;
                ($('detailInfoToggle') as HTMLButtonElement).disabled = false;
                this.region.start = performance.now();
                if (['city', 'fort', 'natural'].includes(this.site.kind))
                    this.loadNeighbours(e, e.towns).catch((err: unknown) => console.warn('邻城生成失败', err));
                const target = this.deferred;
                this.deferred = null;
                if (target) {
                    this.glide = target.s;
                    m.zoomAt(target.x, target.y, target.s / m.view.s, 620);
                }
                m.draw();
            } catch (err) {
                msg?.detail?.close?.();
                msg?.image?.close?.();
                msg?.density?.close?.();
                msg?.crowns?.close?.();
                if (this.region === msg) this.region = null;
                throw err;
            }
        }
        constrain() {
            const m = this.map, e = this.entry, v = m.view;
            if (!e || !this.renderer) return;
            const f = this.frame, s = v.s / this.metres;
            // 同一变换反向应用于缩小，退回地图时偏移量归零。
            const p = smooth(Math.log2(v.s / e.base) / 2) * smooth((performance.now()-e.start)/200);
            v.x -= (p-e.phase) * e.dx * v.s;
            v.y -= (p-e.phase) * e.dy * v.s;
            e.phase = p;
            if (!this.active) return;
            // 从世界等距圆柱投影连续过渡到城图的米制平面。
            const axis = (k: any, size: any, origin: any, metres: any, pivot: any) => {
                const value = ((size/2 - v[k])/v.s-origin)*this.metres + p*pivot*(1-this.metres/metres);
                const localReach=this.neighbours.reduce((r: any,t: any)=>Math.max(r,Math.abs(t[k])+(t.renderer?.sk.half||0)),f.half*.75);
                const reach=this.site.kind==='natural' ? Math.max(0,48000-size/(2*s)) :
                    this.region ? Math.max(localReach,Math.min(10000,1050/s)) : f.half*.77;
                // 底图仍比屏幕小的时候，不要把瀑布等偏离采样原点的目标钳回原点。
                const margin = this.site.kind==='natural' ? Math.max(reach,Math.abs(pivot)) : Math.max(reach, size / (2*s) + f.half * .25);
                const bounded = clamp(value, -margin, margin);
                v[k] += (value-bounded)*s;
                return bounded;
            };
            this.camera = {cx:axis('x',m.vw,f.originX,f.metresX,e.pivotX),cy:axis('y',m.vh,f.originY,f.metresY,e.pivotY),
                w:m.vw, h:m.vh, dpr:m.dpr, s};
        }
        update() {
            const m = this.map, e = this.entry;
            if (e && !this.supported) this.exit();
            $('detailNav').hidden = !this.supported;
            $('detailNow').hidden = !this.active;
            $('detailMenu').hidden = this.active;
            this.opaque = false;
            if (!this.active) {
                if (this.entry && !m.motion) this.release();
                return;
            }
            if (this.glide && !m.motion && m.view.s >= this.glide*.9999) this.glide = null;
            const panel = $('detailNow'), site = this.selected;
            const status = (this.regionFade ? labels[site.kind] + '实景' : this.region?'继续放大查看实景':'正在绘制' + labels[site.kind] + '…');
            if (panel.firstElementChild.firstElementChild.textContent !== status) {
                panel.querySelector('small').textContent = status;
                $('detailPlaceName').textContent = this.title(site);
            }
            if (!this.renderer) return;
            this.constrain();
            const {cx, cy, w, h, s} = this.camera;
            const age = performance.now() - e.start;
            this.fade = smooth(age/200) * smooth((m.view.s/e.base - 1) / .8);
            this.regionFade = 0;
            if (this.region) {
                const elapsed = performance.now()-this.region.start;
                // 外层只有在覆盖整个视口后才随比例尺浮现，杜绝圆形图幅边缘。
                const span = Math.max(Math.abs(cx)*s+w/2,Math.abs(cy)*s+h/2);
                const coverage = this.region.half*s / span;
                this.regionFade = smooth(elapsed/420) * smooth((coverage-1.01)/.56);
                if (this.fade === 1 && this.regionFade === 1) this.opaque = true;
                if (elapsed < 420) m.drawDynamic();
            }
            if (age < 200) m.drawDynamic();
            if (this.opaque && (m.inflight?.size || m.queue?.length)) m.cancelTiles();
        }
        // 相邻聚落共用区域地表及投影，每座城只生成一次自己的街坊。
        neighbourMask() {
            if (this._nbMask) return this._nbMask;
            const s = 256, cv = document.createElement('canvas');
            cv.width = cv.height = s;
            const ctx = cv.getContext('2d');
            if (ctx) {
                const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.34, s / 2, s / 2, s * 0.49);
                g.addColorStop(0, 'rgba(0,0,0,1)');
                g.addColorStop(0.75, 'rgba(0,0,0,0.92)');
                g.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = g;
                ctx.fillRect(0, 0, s, s);
            }
            return (this._nbMask = cv);
        }
        async loadNeighbours(entry: any,towns: any) {
            const f=this.frame, app=this.map.app;
            const near=towns.filter((t: any)=>t.pop>0 && (this.site.kind!=='city' || t.id!==this.site.id) && Math.hypot(t.x,t.y)<22000)
                .sort((a: any,b: any)=>Math.hypot(a.x,a.y)-Math.hypot(b.x,b.y)).slice(0,3);
            for(const t of near) {
                if(entry!==this.entry)return;
                const site=this.sites.find((s: any)=>s.kind==='city' && s.id===t.id);
                if(!site)continue;
                const {data:input}=await app.call('cityInput',{idx:t.id,worldKey:app.worldKey()});
                if(entry!==this.entry || !input)return;
                const {axes,variant,labelNames}=await G.TownView.prepareLayout(input,app.names['town:c:'+t.id]);
                if(entry!==this.entry)return;
                const w=G.TownView.createWorker(), frame=input.frame;
                const layer: any={site,worker:w,x:(this.wrap(frame.originX,f.originX)-f.originX)*f.metresX,
                    y:(frame.originY-f.originY)*f.metresY};
                this.neighbours.push(layer);
                await new Promise<void>(resolve => {
                    let finished = false;
                    const done = () => {
                        if (finished) return;
                        finished = true;
                        layer.abort = null;
                        resolve();
                    };
                    layer.abort = () => { w.terminate(); if (layer.worker === w) layer.worker = null; done(); };
                    w.onerror = () => { w.terminate(); if (layer.worker === w) layer.worker = null; done(); };
                    w.onmessageerror = () => { w.terminate(); if (layer.worker === w) layer.worker = null; done(); };
                    w.onmessage = ({ data: msg }: MessageEvent) => {
                        if (entry !== this.entry) { w.terminate(); if (layer.worker === w) layer.worker = null; done(); return; }
                        if (msg.type === 'skeleton') {
                            const r = G.TownView.createRenderer(document.createElement('canvas'));
                            r.wonderInput = input.city;
                            if (input.city.treeCity) r.treeCenter = input.ancientGround.center;
                            r.climate = input.climate;
                            layer.bounds = G.TownView.layoutBounds(msg.skeleton, input);
                            r.cityName = this.title(site);
                            r.labelNames = labelNames;
                            r.setSkeleton(msg.skeleton);
                            r.overlayMask = this.neighbourMask();
                            layer.renderer = r;
                            done();
                        } else if (msg.type === 'details') this.addDetails(layer, msg);
                        else if (msg.type === 'error') { w.terminate(); if (layer.worker === w) layer.worker = null; done(); }
                        this.map.drawDynamic();
                    };
                    w.postMessage({ type: 'skeleton', job: 1, input, axes, variant });
                });
            }
        }
        textureReady(msg: { image?: ImageBitmap; cam?: { s: number; cx: number; cy: number } }) {
            const r = this.region;
            if (!r) {
                msg?.image?.close?.();
                return;
            }
            r.pending = false;
            const cam = this.camera;
            if (!cam || !msg.cam || msg.cam.s !== cam.s || msg.cam.cx !== cam.cx || msg.cam.cy !== cam.cy) {
                msg.image?.close?.();
            } else {
                r.texture?.image?.close?.();
                r.texture = msg;
                this.dirty = true;
            }
            this.map.drawDynamic();
        }
        // 运动时重用最近的完整帧。停止后只请求一张略大于视口的地表，不排队计算过期帧。
        textureAt(cam: any) {
            const r=this.region;
            if(r.pending || cam.s<.014)return;
            const {cx,cy,s,w,h,dpr}=cam, old=r.texture?.cam;
            if(this.renderer.sk && Math.max(Math.abs(cx)+w*.59/s,Math.abs(cy)+h*.59/s)<this.renderer.sk.half*.22)return;
            if(old && s===old.s && dpr===old.dpr &&
               Math.abs(cx-old.cx)*s<=(old.w-w*1.12-2)/2 && Math.abs(cy-old.cy)*s<=(old.h-h*1.12-2)/2)return;
            r.pending=true;
            this.worker.postMessage({type:'texture',job:1,cam:{cx,cy,s,w:w*1.18,h:h*1.18,dpr}});
        }
        addDetails(layer: any,msg: any) {
            for(const block of msg.details)layer.renderer.addDetail(block);
            layer.waiting=msg.pending>0;
            layer.dirty=true;
        }
        // 拖动和滚轮使用最近一次完整绘制的画面。停止后按当前米制比例精绘。
        paintLayer(layer: any,cam: any,moving: any) {
            const m=this.map, c=m.ctx, r=layer.renderer, cv=r.canvas, old=layer.snapshot;
            const {cx,cy,s,w,h,dpr}=cam;
            if (!(w > 0 && h > 0 && dpr > 0)) return;
            const z=old?s/old.s:1;
            const dx=old?(w-old.w*z)/2+(old.cx-cx)*s:0;
            const dy=old?(h-old.h*z)/2+(old.cy-cy)*s:0;
            const covered=old && dx<.1 && dy<.1 && dx+old.w*z>=w-.1 && dy+old.h*z>=h-.1;
            const fresh=old && !layer.dirty && z===1 && old.cx===cx && old.cy===cy && old.dpr===dpr && old.w>=w && old.h>=h;
            if((fresh || moving && covered && z<2.6) && cv.width > 0 && cv.height > 0) {
                c.drawImage(cv,dx,dy,old.w*z,old.h*z);
            } else {
                const pad=moving?1.35:1.12;
                const W=w+2*Math.ceil(w*(pad-1)/2), H=h+2*Math.ceil(h*(pad-1)/2);
                const renderDpr = moving ? (G.AtlasViewport.android ? 0.8 : Math.min(1,dpr)) : dpr;
                const width=Math.ceil(W*renderDpr),height=Math.ceil(H*renderDpr);
                if(cv.width!==width)cv.width=width;
                if(cv.height!==height)cv.height=height;
                const full={cx,cy,s,w:W,h:H,dpr:renderDpr};
                r.draw(full);
                layer.snapshot=full;
                layer.dirty=false;
                c.drawImage(cv,(w-W)/2,(h-H)/2,W,H);
            }
            if(!r.sk || s<.33 || layer.waiting || moving)return;
            const ids=r.visibleIds(cam,.2).filter((id: any)=>!r.hasDetail(id)).slice(0,180);
            if(ids.length) {
                layer.waiting=true;
                layer.worker.postMessage({type:'detail',job:1,ids});
            }
        }
        paint() {
            if (!this.active || !this.regionFade) return;
            const m=this.map,c=m.ctx,cam=this.camera;
            const prev=this.lastCamera;
            if(!prev || prev.cx!==cam.cx || prev.cy!==cam.cy || prev.s!==cam.s) {
                this.lastCamera=cam;
                clearTimeout(this.settle);
                this.settle=setTimeout(()=>{this.settle=null;m.drawDynamic();},110);
            }
            const moving=!!this.settle || !!m.motion;
            c.save();
            c.setTransform(m.dpr,0,0,m.dpr,0,0);
            c.globalAlpha=this.fade*this.regionFade;
            if(!moving)this.textureAt(cam);
            this.paintLayer(this,cam,moving);
            const labels=[];
            for(const layer of this.neighbours) {
                if(!layer.renderer)continue;
                const local={...cam,cx:cam.cx-layer.x,cy:cam.cy-layer.y};
                const H=layer.renderer.sk.half;
                if(Math.abs(local.cx)>local.w/(2*cam.s)+H || Math.abs(local.cy)>local.h/(2*cam.s)+H)continue;
                this.paintLayer(layer,local,moving);
                labels.push([layer,local]);
            }
            if(this.area && this.site.kind==='city') {
                const x=cam.w/2-cam.cx*cam.s,y=cam.h/2-cam.cy*cam.s;
                const text=this.title(this.site)+' · 无人聚落';
                c.font='bold 13px "Microsoft YaHei",sans-serif';
                c.textAlign='center';c.lineJoin='round';c.lineWidth=3;
                c.strokeStyle='#fff7e4';c.fillStyle='#534536';
                c.strokeText(text,x,y-12);c.fillText(text,x,y-12);
                G.MapIcons.drawCity(c,x,y,'site',{r:4});
            }
            if(labels.length && cam.s<.32) {
                c.font='bold 13px "Microsoft YaHei",sans-serif';
                c.textAlign='center'; c.lineWidth=3; c.lineJoin='round';
                c.strokeStyle='#faf4e0'; c.fillStyle='#513e2e';
                if((this.site.kind==='city' || this.site.kind==='fort') && !this.area)labels.unshift([this,cam]);
                for(const [layer,view] of labels) {
                    const sk=layer.renderer.sk,[x,y]=sk.center;
                    const u=cam.w/2+(x-view.cx)*cam.s, v=cam.h/2+(y-view.cy)*cam.s;
                    const label=this.title(layer.site);
                    const top=v-Math.max(12,(sk.sitePlan?.radius||0)*cam.s+7);
                    c.strokeText(label,u,top);c.fillText(label,u,top);
                }
            }
            c.restore();
        }
    }
    G.MapDetail = MapDetail;
})(window as unknown as MapDetailScope);
