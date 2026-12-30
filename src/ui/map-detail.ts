/* 在同一张地图上继续缩放。相邻聚落共用地表，退出时一并释放。 */
interface MapDetailScope {
    DetailInspector: any;
    DeepMap: any;
    Studio: any;
    Timeline: any;
    ZoomSites: any;
    DataNaturals: {
        BY_ID: Record<string, { worldOnly?: boolean; hasSiteView: boolean; cat: string; kit?: string }>;
        radiusKm(metrics: { radius?: number; spanKm?: number; areaKm2?: number }, cellKm: number): number;
    };
    TownView: any;
    RegionWorks: any;
    AtlasViewport: any;
    MapIcons: any;
    MapDetail: any;
    [key: string]: any;
}

(function (G: MapDetailScope) {
    'use strict';
    const $ = (id: string) => document.getElementById(id)!;
    const labels: Record<string, string> = { city: '城市', fort:'边关', wonder: '人文奇观', natural: '自然奇观', work: '重大工程', heritage:'历史遗迹' };
    const clamp = (x: number, a: number, b: number): number => Math.max(a, Math.min(b, x));
    const smooth = (t: number): number => (t = clamp(t, 0, 1), t * t * (3 - 2 * t));

    type Destination = {
        id: number | string;
        x: number;
        y: number;
        radius: number;
        deep?: string;
        year?: number;
    } & (
        | { kind: 'natural'; item: { proto: string; lookout?: { x: number; y: number } } }
        | { kind: 'city'; item: { pop: number } }
        | { kind: 'work' | 'fort' | 'wonder' | 'heritage' }
    );

    class MapDetail {
        declare map: any;
        declare inspector: any;
        declare entry: any;
        declare index: any;
        declare selected: any;
        declare selectedLayer: any;
        declare worker: Worker | null;
        private warmWorker: Worker | null = null;
        private warmIdleTimer: number | null = null;
        private neighbourTimer: number | null = null;
        private pendingReturnView: CityBookmark | null = null;
        private pendingReturnViewSession = -1;
        private jobSeq = 0;
        jobId = 0;
        declare neighbours: any;
        declare settle: number | null;
        declare lastCamera: { cx: number; cy: number; s: number; w: number; h: number; dpr: number } | null;
        declare snapshot: { cx: number; cy: number; s: number; w: number; h: number; dpr: number } | null;
        declare dirty: boolean;
        declare region: any;
        declare regionFade: number;
        declare area: boolean;
        declare glide: number | null;
        private arrival: HTMLElement | null = null;
        declare site: any;
        declare camera: { cx: number; cy: number; s: number; w: number; h: number; dpr: number } | null;
        declare renderer: any;
        declare frame: any;
        declare bounds: any;
        declare _nbMask: HTMLCanvasElement | null;
        declare waiting: boolean;
        declare opaque: boolean;
        declare deferred: { s: number; x: number; y: number } | null;
        declare failedIds: Set<number> | null;
        constructor(map: any) {
            this.map = map;
            this.inspector = new G.DetailInspector(this);
            this.reset();
            $('detailMenu').onclick = () => this.menu(!!$('detailSites').hidden);
            $('detailClose').onclick = () => this.menu(false);
            $('detailBack').onclick = () => this.back();
            document.addEventListener('pointerdown', e => {
                if (!$('detailSites').hidden && e.target instanceof Node && !$('detailNav').contains(e.target)) this.menu(false);
            });
            document.addEventListener('visibilitychange', () => {
                if (document.hidden && !this.entry) this.disposeWarmWorker();
            });
        }
        private isConstrained(): boolean {
            return Boolean(G.AtlasViewport?.constrained ?? G.AtlasViewport?.android);
        }
        private disposeWarmWorker() {
            if (this.warmIdleTimer !== null) {
                clearTimeout(this.warmIdleTimer);
                this.warmIdleTimer = null;
            }
            const w = this.warmWorker;
            this.warmWorker = null;
            if (w) {
                w.onerror = null;
                w.onmessage = null;
                w.onmessageerror = null;
                w.terminate();
            }
        }
        private prewarmWorker() {
            if (this.isConstrained() || this.warmWorker || this.worker) return;
            try {
                const w = G.TownView.createWorker();
                w.onerror = () => {
                    if (this.warmWorker === w) this.disposeWarmWorker();
                    else w.terminate();
                };
                w.onmessageerror = () => {
                    if (this.warmWorker === w) this.disposeWarmWorker();
                    else w.terminate();
                };
                this.warmWorker = w;
                this.scheduleWarmIdleDispose();
            } catch {
                // 预热失败静默忽略，进入时按原路径现建 Worker。
            }
        }
        private scheduleWarmIdleDispose() {
            if (this.warmIdleTimer !== null) clearTimeout(this.warmIdleTimer);
            if (typeof setTimeout !== 'function') return;
            this.warmIdleTimer = Number(setTimeout(() => {
                this.warmIdleTimer = null;
                if (!this.entry) this.disposeWarmWorker();
            }, 90000));
        }
        private readonly drainWarmMsg = ({ data }: MessageEvent) => {
            this.closeRegionBitmaps(data);
        };
        private acquireWorker(): Worker {
            if (this.warmIdleTimer !== null) {
                clearTimeout(this.warmIdleTimer);
                this.warmIdleTimer = null;
            }
            const w = this.warmWorker;
            if (w) {
                this.warmWorker = null;
                w.onerror = null;
                w.onmessage = this.drainWarmMsg;
                w.onmessageerror = null;
                return w;
            }
            return G.TownView.createWorker();
        }
        private recycleWorker(worker: Worker | null, dirty: boolean) {
            if (!worker) return;
            worker.onerror = null;
            worker.onmessage = this.drainWarmMsg;
            worker.onmessageerror = null;
            if (dirty || this.isConstrained() || this.warmWorker || document.hidden) {
                worker.onmessage = null;
                worker.terminate();
                return;
            }
            try {
                worker.postMessage({ type: 'cancel' });
                worker.onerror = () => {
                    if (this.warmWorker === worker) this.disposeWarmWorker();
                    else worker.terminate();
                };
                worker.onmessageerror = () => {
                    if (this.warmWorker === worker) this.disposeWarmWorker();
                    else worker.terminate();
                };
                this.warmWorker = worker;
                this.scheduleWarmIdleDispose();
            } catch {
                worker.onmessage = null;
                worker.terminate();
            }
        }
        get supported() {
            const m = this.map, a = m.app;
            return !!m.d && !G.DeepMap?.layer && !G.Studio?.isOpen && !G.Timeline?.on &&
                (!a.tool || a.tool === 'info') && a.tab !== 'plates';
        }
        get inTerrain() { return !!this.entry?.returnView; }
        get active() { return this.inTerrain || (!!this.entry && this.map.view.s > this.entry.base * 1.000001); }
        get sites() { return this.index ||= G.ZoomSites.list(this.map.d); }
        get metres() { return this.map.kmPerGrid * 1000; }
        reset() {
            this.pendingReturnView = null;
            this.map.stopMotion?.();
            this.release(true);
            this.index = null;
            this.menu(false);
        }
        closeRegionBitmaps(r: { image?: ImageBitmap; detail?: ImageBitmap; density?: ImageBitmap; crowns?: ImageBitmap; water?: ImageBitmap; texture?: { image?: ImageBitmap }; _image?: HTMLCanvasElement; _density?: HTMLCanvasElement; _crowns?: HTMLCanvasElement; _detail?: HTMLCanvasElement; _water?: HTMLCanvasElement; canopyLayer?: HTMLCanvasElement; ground?: HTMLCanvasElement } | null | undefined) {
            if (!r) return;
            r.image?.close?.();
            r.detail?.close?.();
            r.density?.close?.();
            r.crowns?.close?.();
            r.water?.close?.();
            r.texture?.image?.close?.();
            for (const key of ['_image', '_density', '_crowns', '_detail', '_water', 'canopyLayer', 'ground'] as const) {
                const cv = r[key];
                if (cv && typeof cv.width === 'number') { cv.width = 0; cv.height = 0; }
            }
        }
        cityRendered() {
            if (!this.arrival) return;
            this.arrival.setAttribute('aria-hidden', 'true');
            this.arrival = null;
        }
        clearPendingReturnView() {
            this.pendingReturnView = null;
            this.pendingReturnViewSession = -1;
        }
        release(destroyWarm = false) {
            const oldWorker = this.worker;
            const oldNeighbours = this.neighbours || [];
            const oldRegion = this.region;
            const oldRenderer = this.renderer;
            const wasWaiting = this.waiting;
            const returnView = this.inTerrain ? this.entry.returnView : null;
            if (this.neighbourTimer !== null) {
                clearTimeout(this.neighbourTimer);
                this.neighbourTimer = null;
            }
            // 先清空 entry 与引用并解绑回调，再回收/终止 Worker，防止取消/退出瞬间触发 onerror/importScripts 误报。
            this.clearPendingReturnView();
            this.worker = this.site = this.entry = this.camera = this.renderer = this.frame = this.bounds = null;
            this.selected = this.selectedLayer = null;
            this.neighbours = [];
            clearTimeout(this.settle ?? undefined);
            this.settle = this.lastCamera = this.snapshot = null;
            this.dirty = false;
            this.regionFade = 0;
            this.area = false;
            this.region = this.glide = null;
            this.waiting = this.opaque = false;
            this.deferred = null;
            this.failedIds = null;
            this.cityRendered();
            if (returnView) this.map.terrain3d.leaveCity(returnView);
            this.inspector.show(false);
            if (destroyWarm) this.disposeWarmWorker();
            if (oldWorker) {
                oldWorker.onerror = null;
                oldWorker.onmessage = null;
                oldWorker.onmessageerror = null;
            }
            const workerBusy = !oldRegion || Boolean(oldRegion.pending) || Boolean(wasWaiting);
            this.recycleWorker(oldWorker, destroyWarm || workerBusy);
            for (const layer of oldNeighbours) {
                layer.abort?.();
                if (layer.worker) {
                    layer.worker.onerror = null;
                    layer.worker.onmessage = null;
                    layer.worker.onmessageerror = null;
                    layer.worker.terminate();
                }
                layer.renderer?.dispose?.();
                if (layer.renderer?.canvas) layer.renderer.canvas.width = layer.renderer.canvas.height = 0;
            }
            oldRenderer?.dispose?.();
            if (oldRenderer?.canvas) oldRenderer.canvas.width = oldRenderer.canvas.height = 0;
            this.closeRegionBitmaps(oldRegion);
            // 同步复位底栏 DOM，避免 leaveCity 已切回世界地图控件但要等下一帧 rAF 才隐藏 #detailNow 造成双栏并存竞态。
            const detailNowEl = document.getElementById('detailNow');
            if (detailNowEl) detailNowEl.hidden = true;
            const detailMenuEl = document.getElementById('detailMenu');
            if (detailMenuEl) detailMenuEl.hidden = !this.supported && !(G.DeepMap?.canZoom && !G.Timeline?.on);
            const infoBtn = document.getElementById('detailInfoToggle') as HTMLButtonElement | null;
            if (infoBtn) infoBtn.disabled = true;
        }
        exit(destroyWarm = false) {
            if (!this.site && !this.entry) return;
            const m = this.map;
            if (this.active && !this.inTerrain) {
                m.stopMotion();
                m.setScaleAt(this.entry.base, m.vw/2, m.vh/2);
                m.stillView = null;
            }
            this.release(destroyWarm);
        }
        back() {
            const m = this.map;
            if (!this.active && !this.entry) return;
            m.stopMotion();
            if (this.inTerrain || !this.active) {
                this.exit();
                m.draw();
                m.scheduleFrame();
            } else {
                const {base, x, y} = this.entry;
                this.glide = this.deferred = null;
                m.zoomAt(x, y, base / m.view.s, 740);
            }
            m.cv.focus({preventScroll:true});
        }
        // 世界地图经度可循环，始终使用指针所在的地图副本。
        wrap(x: number, near: number) {
            return x + Math.round((near - x) / this.map.W) * this.map.W;
        }
        nearest(x: number, y: number, kind: string|null, limit = Infinity) {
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
        landscapeAt(x: number,y: number) {
            const m=this.map, [gx,gy]=m.toGrid(x,y);
            if (gy<0 || gy>=m.H) return null;
            const u=((gx%m.W)+m.W)%m.W, cos=Math.max(.05,Math.sin(Math.PI*gy/m.H));
            const zone=m.d.magic?.zone?.[Math.floor(gy)*m.W+Math.floor(u)];
            let match=null,best=Infinity;
            for(const t of this.sites) {
                if(t.kind!=='natural') continue;
                const {metrics}=t.item;
                // 巨景有独立实景入口。生成间距内的其他岛屿不属于该实景。
                if (metrics.giant) continue;
                const extent=G.DataNaturals.radiusKm(metrics,m.kmPerGrid);
                if(!extent || metrics.region && zone!==metrics.region) continue;
                const d=Math.hypot((this.wrap(t.x,u)-u)*cos,t.y-gy)*m.kmPerGrid/extent;
                if (d<best && d<=(metrics.region ? 1.8 : 1)) {match=t;best=d;}
            }
            return match && {...match,x:u,y:gy,area:true};
        }
        pick(x: number, y: number) {
            const m = this.map;
            if (G.DeepMap?.layer) return G.DeepMap.pickSite(x,y);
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
        inspect(ref: { kind: string; id: number | string; segIndex?: number }, grid?: readonly [number, number]) {
            // A deep landmark can already be inside the rendered host town.
            // The parent button should frame that town without a surface lookup.
            const parent = this.selectedLayer?.site;
            const inHost = parent === ref && parent.deep && parent.deep === G.DeepMap.kind;
            if (!inHost && !this.supported) return false;
            const m = this.map;
            const nat = !inHost && ref.kind === 'natural' && m.d.naturals.find((n: { id: string | number }) => n.id === ref.id);
            const worldOnly = nat && G.DataNaturals.BY_ID[nat.proto]?.worldOnly;
            if (worldOnly) {
                this.overview(nat);
                return true;
            }
            const site = inHost ? parent : G.ZoomSites.resolve(this, ref, grid);
            if (!site) return false;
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
        selectAt(sx: number,sy: number) {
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
            if (!this.camera) return;
            const m=this.map, e=this.entry, {cx,cy,s}=this.camera;
            const tx=(layer.x||0)+bounds.cx, ty=(layer.y||0)+bounds.cy;
            if (this.inTerrain) {
                m.terrain3d.scene?.focus({...bounds, cx:tx, cy:ty});
                return;
            }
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
            if(t.deep && t.kind !== 'city') return t.name;
            if(t.deep) return this.map.app.nameOf('deep:'+t.deep+':'+t.id, t.name);
            const name = this.map.app.nameOf(t.kind + ':' + t.id, t.name);
            return t.kind === 'work' && t.item.segs.length > 1 ? name + ' · 第' + (t.segIndex + 1) + '段' : name;
        }
        menu(show:boolean) {
            $('detailSites').hidden = !show;
            $('detailMenu').setAttribute('aria-expanded', String(show));
            const list = $('detailChoices');
            list.replaceChildren();
            if (!show) return;
            const m = this.map, [x, y] = m.focusCenter();
            const atlas=G.DeepMap?.layer;
            for (const kind of atlas?['city']:Object.keys(labels)) {
                const t = atlas?G.DeepMap.pickSite(x,y,Infinity):this.nearest(x, y, kind);
                if (!t) continue;
                const b = document.createElement('button');
                b.type = 'button';
                b.dataset['kind'] = kind;
                b.innerHTML = '<small></small><span></span>';
                b.firstChild!.textContent = labels[kind];
                b.lastChild!.textContent = b.title = this.title(t);
                b.onclick = () => {
                    this.menu(false);
                    if(t.deep)G['City'].openDeep(t.deep,t.id);
                    else this.inspect(t);
                };
                list.append(b);
            }
            if (!list.children.length) list.textContent = '当前地图没有可查看的实景。';
        }
        go(t: Destination, scale?: number, target?: unknown): void {
            const m=this.map;
            const curSession = m.terrain3d?.sessionId ?? 0;
            const savedReturn = this.pendingReturnView && this.pendingReturnViewSession === curSession ? this.pendingReturnView : null;
            const origin = this.inTerrain
                ? (this.entry?.returnView ?? savedReturn ?? m.terrain3d.bookmark())
                : (m.terrain3d?.active ? (savedReturn ?? m.terrain3d.bookmark()) : null);
            const originSession = origin ? curSession : -1;
            if (this.inTerrain) this.release();
            this.pendingReturnView = origin;
            this.pendingReturnViewSession = originSession;
            if (!origin) m.terrain3d?.stop();
            if(t.kind==='natural' && t.item.lookout)t={...t,...t.item.lookout};
            // 桌面端在飞行动画期间提前预热 town-worker，将 81 脚本加载与 WASM 实例化完全隐藏在飞行动效内。
            this.prewarmWorker();
            // Start the world worker while flying. A cancelled flight retains no town worker or renderer.
            const prepared = !t.deep && t.kind === 'city' && t.item.pop > 0
                ? m.app.call('cityInput', { idx: t.id, worldKey: m.app.worldKey() })
                    .catch((error: unknown) => ({ error }))
                : undefined;
            const dataRef = m.d, worldKeyRef = m.app.worldKey?.();
            m.flyTo(t.x, t.y, origin ? Math.max(48, origin.zoom) : 48, () => {
                if (this.pendingReturnView === origin) this.clearPendingReturnView();
                if (m.d !== dataRef || (worldKeyRef !== undefined && m.app.worldKey?.() !== worldKeyRef)) return;
                if (t.deep ? t.deep!==G.DeepMap.kind || t.year!==G.DeepMap.year : !this.supported) return;
                if (!!m.terrain3d?.active !== !!origin) return;
                if (origin && (m.terrain3d?.sessionId ?? 0) !== originSession) return;
                const [x,y]=m.focusCenter();
                this.enter(t,x,y,target,prepared,origin);
                if (origin) {
                    m.terrain3d.beginCity();
                    m.cv.focus({preventScroll:true});
                    m.draw();
                    return;
                }
                this.entry.autoFit=!scale;
                // Deep surveys and elongated landmarks need nearly the full site
                // diameter on the short axis, regardless of their bearing.
                const proto = t.kind === 'natural' ? t.item.proto : undefined;
                const natural = proto && !t.deep ? G.DataNaturals.BY_ID[proto] : undefined;
                const wide = proto && (t.deep || natural?.cat === 'peak' ||
                    ['nat-smokers', 'magic-veil', 'magic-tidewall', 'magic-skywater'].includes(proto));
                const fill = wide ? .52 : proto === 'magic-tortoise' ? .60 : natural?.kit ? .74 : t.kind === 'city' ? .68 : 1.05;
                const s = scale || Math.min(m.vw,m.vh) / t.radius * fill;
                // D-4: 确保 2D 进城目标缩放严格大于 base 门槛，防止窄窗口/大半径自然奇观因未触发 motion 被 update() 立即误杀退出。
                const targetS = Math.max(m.view.s * 1.02, s * this.metres);
                m.zoomAt(x,y,targetS/m.view.s,1000);
                m.cv.focus({preventScroll:true});
            });
        }
        scale(request: number, x: number, y: number): number {
            const m = this.map, base = m.maxScale();
            let ns = Math.max(m.minScale(), request);
            if (m.terrain3d?.active) {
                if (!this.entry && G.DeepMap?.canZoom && ns>base && ns>m.view.s) {
                    const site=G.DeepMap.pickSite(x,y);
                    if(site){
                        m.stopMotion();
                        m.resetPointers?.();
                        this.enter(site,x,y,undefined,undefined,m.terrain3d.bookmark());
                        m.terrain3d.beginCity();
                        m.draw();
                        return m.view.s;
                    }
                }
                return Math.min(base,ns);
            }
            if (this.entry && ns <= m.view.s) {
                this.glide = null;
                this.deferred = null;
                return ns;
            }
            if (!this.supported && !G.DeepMap?.canZoom) return Math.min(base, ns);
            if (!this.entry && ns > base && ns > m.view.s) {
                const t = this.pick(x, y);
                if (t) {
                    this.enter(t,x,y);
                }
            }
            if (!this.entry) return Math.min(base, ns);
            // 生成时继续显示世界底图，累计快速滚轮的距离。就绪后平滑接上。
            if (this.deferred && ns > m.view.s) ns *= this.deferred.s / m.view.s;
            ns = Math.min(8 * this.metres, ns);
            if (!this.region && !this.entry.preview && ns > 2 * base) {
                this.deferred = {s:ns, x, y};
                return 2 * base;
            }
            return ns;
        }
        enter(t: any, x: number, y: number, target=t.target, prepared?: Promise<unknown>, returnView?: CityBookmark) {
            const m = this.map;
            this.release();
            this.menu(false);
            if(t.deep&&G.Timeline?.on){
                G.Timeline.pause();
                G.Timeline.clearDetails();
            }
            m.app.onHover(null);
            m.stillView = null;
            if (!t.area && t.kind==='natural' && t.item?.proto==='magic-worldtree') {
                target=t;
                const resolved=G.ZoomSites.resolve(this,target);
                if (resolved) t=resolved;
            }
            this.site = t;
            this.inspector.set(this,target || t);
            if (!this.selected) this.inspector.set(this, t);
            ($('detailInfoToggle') as HTMLButtonElement).disabled=true;
            // 无人聚落保留旧址，不能套用有人城镇的街区和人口模型。
            this.area = t.kind==='city' && t.item.pop===0 ||
                !t.deep && t.kind==='natural' && (t.area || !G.DataNaturals.BY_ID[t.item.proto]?.hasSiteView);
            this.entry = {base:m.maxScale(), x, y, grid:m.toGrid(x, y), phase:0, returnView};
            const entry = this.entry;
            const selectedKind = this.selected?.kind ?? t.kind;
            const landscape = selectedKind === 'natural' || selectedKind === 'wonder';
            if (returnView && !this.area && (landscape || t.kind === 'city' && selectedKind === 'city')) {
                this.arrival = $('cityArrival');
                $('cityArrivalName').textContent = this.title(t);
                $('cityArrivalStage').textContent = '正在读取地形';
                this.arrival.setAttribute('aria-hidden', 'false');
            }
            this.load(t,entry,prepared).catch(err => this.failed(entry,err));
        }
        failed(entry: unknown, error: unknown) {
            if (entry !== this.entry) return;
            const isAbort = error instanceof DOMException && error.name === 'AbortError'
                || (typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError');
            const hadReturnView = !!(this.entry && this.entry.returnView);
            this.exit(!isAbort);
            if (hadReturnView) this.map.draw();
            if (isAbort) return;
            console.error('实景绘制失败', error);
            this.map.app.toast('未能生成该地点的实景，已返回世界地图。');
        }
        async load(t: any, entry: any, prepared?: Promise<unknown>) {
            const a = this.map.app, {kind, id, segIndex} = t;
            const jobId = ++this.jobSeq;
            this.jobId = jobId;
            const compactMode = this.isConstrained();
            let gotWorkerReply = false;
            let retryAttempt = 0;
            let postedPayload: Record<string, unknown> | null = null;
            let onWorkerMsg: ((ev: MessageEvent) => void) | null = null;
            const detachWorker = (worker: Worker | null) => {
                if (!worker) return;
                worker.onerror = null;
                worker.onmessage = null;
                worker.onmessageerror = null;
            };
            const attachWorker = (worker: Worker) => {
                this.worker = worker;
                if (onWorkerMsg) worker.onmessage = onWorkerMsg;
                worker.onmessageerror = () => {
                    if (this.entry !== entry || this.worker !== worker) return;
                    this.failed(entry, '实景数据无效');
                };
                worker.onerror = (e: ErrorEvent) => {
                    if (this.entry !== entry || this.worker !== worker) return;
                    // town-worker 启动期需同步加载数十个脚本，若因本机瞬时网络/磁盘缓存竞争失败，静默重试一次。
                    if (!gotWorkerReply && retryAttempt < 1) {
                        retryAttempt++;
                        detachWorker(worker);
                        worker.terminate();
                        if (this.worker === worker) this.worker = null;
                        window.setTimeout(() => {
                            if (this.entry !== entry) return;
                            try {
                                const next = G.TownView.createWorker();
                                attachWorker(next);
                                if (postedPayload) next.postMessage(postedPayload);
                            } catch (retryErr: unknown) {
                                this.failed(entry, retryErr);
                            }
                        }, 180);
                        return;
                    }
                    this.failed(entry, e.message || '实景工作线程异常');
                };
            };
            attachWorker(this.acquireWorker());
            if(this.area) {
                const {data}=await a.call('regionInput',{x:t.x,y:t.y,half:52000});
                if (this.entry !== entry) return;
                if(!data)throw Error('未取得周边地形');
                entry.towns=data.towns;
                this.frame=data.frame;
                this.frame.originX=this.wrap(this.frame.originX,entry.grid[0]);
                Object.assign(entry,{dx:0,dy:0,pivotX:0,pivotY:0,start:performance.now()});
                const closeBitmaps = (msg: Record<string, ImageBitmap | undefined>) => {
                    this.closeRegionBitmaps(msg);
                };
                onWorkerMsg = ({ data: msg }: MessageEvent) => {
                    if (this.entry !== entry || (msg?.job !== undefined && msg.job !== jobId)) { closeBitmaps(msg); return; }
                    gotWorkerReply = true;
                    if (msg?.type === 'error') return this.failed(entry, msg.message);
                    if (msg?.type === 'texture') return this.textureReady(msg);
                    try {
                        this.renderer = G.TownView.createRenderer(document.createElement('canvas'));
                        if (kind === 'natural' && this.inTerrain) this.renderer.wonderInput = {naturalSite:t.item};
                        this.regionReady(msg);
                    } catch (err: unknown) {
                        closeBitmaps(msg);
                        this.failed(entry, err instanceof Error ? err.message : String(err));
                    }
                };
                if (this.worker) this.worker.onmessage = onWorkerMsg;
                postedPayload = {
                    type:'region', job:jobId, area:true, input:data, city3d:this.inTerrain,
                    natural:kind==='natural' && this.inTerrain ? t.item.proto : undefined,
                    compact:compactMode
                };
                this.worker?.postMessage(postedPayload);
                return;
            }
            const [type,args,key] = t.deep && kind!=='city' ?
                ['deepSiteInput',{layerKind:t.deep,idx:t.index},'town:sight:'+t.deep+':'+id] :
                t.deep ? ['deepCityInput',{layerKind:t.deep,idx:id},'town:deep:'+t.deep+':'+id] :
                kind === 'city' ? ['cityInput',{idx:id},'town:c:' + id] :
                kind === 'fort' ? ['fortInput',{fortId:id},'town:f:'+id] :
                kind === 'natural' ? ['naturalInput',{naturalId:id},'town:nat:'+id] :
                kind === 'heritage' ? ['heritageInput',{heritageId:id},'town:heritage:'+id] :
                kind === 'wonder' ? ['wonderInput',{wonderId:id},'town:w:' + id] :
                ['workInput',{workId:id,segIndex},'town:wk:' + id + ':s' + segIndex];
            const result = await (prepared ?? a.call(type, {...args,worldKey:a.worldKey(),year:t.deep ? t.year : G.Timeline?.on ? G.Timeline.year : undefined}));
            if (this.entry !== entry) return;
            if ('error' in result) throw result.error;
            const input = result.data;
            if (!input) throw Error('未取得实景地形');
            const {axes, variant, labelNames} = await G.TownView.prepareLayout(input,a.names[key]);
            if (this.entry !== entry) return;
            const natural=kind==='natural';
            if (this.arrival) $('cityArrivalStage').textContent = natural?'正在生成地貌':'正在生成街区';
            onWorkerMsg = ({data:msg}: MessageEvent) => {
                if (this.entry !== entry || (msg?.job !== undefined && msg.job !== jobId)) {
                    this.closeRegionBitmaps(msg);
                    return;
                }
                gotWorkerReply = true;
                try {
                    if (msg.type === 'error') throw Error(msg.message);
                    if (msg.type === 'texture')return this.textureReady(msg);
                    if (msg.type === 'skeleton') {
                        if (this.arrival) $('cityArrivalStage').textContent = natural?'正在绘制周边地貌':'正在绘制城景';
                        const r = G.TownView.createRenderer(document.createElement('canvas'));
                        r.wonderInput = input.city;
                        if(input.city.treeCity && input.ancientGround?.center)r.treeCenter=input.ancientGround.center;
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
            if (this.worker) this.worker.onmessage = onWorkerMsg;
            postedPayload = {type:'skeleton', job:jobId, input, axes, variant, city3d:this.inTerrain, compact:compactMode};
            this.worker?.postMessage(postedPayload);
            // Deep towns have their own full rock/seafloor survey. A surface
            // region would overwrite it with an unrelated height field.
            if(t.deep) return;
            const {originX:x,originY:y} = input.frame;
            const region = await a.call('regionInput', {x,y,half:52000});
            if (this.entry !== entry) return;
            if (!region.data) throw Error('未取得周边地形');
            entry.regionInput = region.data;
            this.startRegion();
        }
        startRegion() {
            const e=this.entry,r=this.renderer;
            if (!r || !e?.regionInput || !this.worker) return;
            const input=e.regionInput;
            input.cityIndex=this.site.kind==='city' ? this.site.id : -1;
            input.industrial=r.wonderInput?.era==='industrial';
            input.population=this.site.kind==='city' ? (r.wonderInput?.population || 0) : 0;
            e.towns=input.towns;
            input.irrigated=!!r.sk?.siteGeo?.fieldDistrict;
            this.worker.postMessage({type:'region',job:this.jobId,input});
            delete e.regionInput;
        }
        ready(renderer: any, input: any) {
            if (!this.entry || !this.site) return;
            const m = this.map, e = this.entry, f = this.frame = input.frame;
            this.renderer = renderer;
            if(this.site.kind==='work')e.workInput=input;
            this.startRegion();
            this.bounds=G.TownView.layoutBounds(renderer.sk,input);
            // Wait for surrounding relief before framing a close-up. Keep the
            // host town's own bounds for the inspector's return button.
            if (this.inTerrain && !this.site.deep && (this.selected?.kind==='natural' || this.selected?.kind==='wonder')) return;
            const focus=this.inspector.bounds(this);
            const bounds=focus || this.bounds;
            if (this.inTerrain) {
                m.terrain3d.openCity(renderer, bounds, renderer.sk.cityMesh);
                if (this.site.deep) {
                    ($('detailInfoToggle') as HTMLButtonElement).disabled = false;
                    this.recycleWorker(this.worker, false);
                    this.worker = null;
                }
                m.drawDynamic();
                return;
            }
            if(e.autoFit && this.deferred && (focus?.district || ['city','fort','heritage'].includes(this.site.kind))) {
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
            // Show the full-resolution town as soon as it covers the viewport.
            // If the frame also needs countryside, wait for it to avoid blank edges.
            if(this.site.deep){
                e.preview=true;
                ($('detailInfoToggle') as HTMLButtonElement).disabled=false;
                const halfX=Math.max(f.half*0.1,f.half-Math.abs(bounds.cx));
                const halfY=Math.max(f.half*0.1,f.half-Math.abs(bounds.cy));
                const rawCover=1.06*this.metres*Math.max(m.vw/(2*halfX),m.vh/(2*halfY));
                const maxS=Math.max(this.metres*8,m.maxScale?.() ?? this.metres*8);
                const cover=Number.isFinite(rawCover) && rawCover>0 ? Math.min(maxS,rawCover) : this.metres;
                const fallbackS=Math.min(maxS,Math.max(cover,Math.min(m.vw/Math.max(1,bounds.width),m.vh/Math.max(1,bounds.height))*this.metres*.65));
                if(this.deferred)this.deferred.s=Math.min(maxS,Math.max(cover,this.deferred.s));
                else this.deferred={s:fallbackS,x:e.x,y:e.y};
                this.finishZoom();
            } else if (e.autoFit && this.deferred && this.site.kind === 'city') {
                const s = this.deferred.s / this.metres;
                const extent = Math.max(Math.abs(bounds.cx) + m.vw / (2*s), Math.abs(bounds.cy) + m.vh / (2*s));
                if (extent * 1.02 < renderer.sk.half) {
                    e.preview = true;
                    this.finishZoom();
                }
            }
            m.draw();
        }
        finishZoom() {
            const target = this.deferred, m = this.map;
            if (!target) return;
            this.deferred = null;
            if (!(target.s > 0 && Number.isFinite(target.s))) return;
            this.glide = target.s;
            m.zoomAt(target.x, target.y, target.s / m.view.s, 620);
        }
        regionReady(msg: any) {
            if (!this.entry || !this.site || !this.renderer) {
                this.closeRegionBitmaps(msg);
                return;
            }
            const m = this.map;
            this.region = msg;
            try {
                this.renderer.setRegion(msg);
                const e = this.entry;
                if (e.workInput) G.RegionWorks.prepare(msg, this.renderer.sk, e.workInput, this.site.item, this.site.segIndex, m.W);
                delete e.workInput;
                ($('detailInfoToggle') as HTMLButtonElement).disabled = false;
                if (this.inTerrain) {
                    if (this.area) {
                        this.bounds={cx:0,cy:0,width:4800,height:4800};
                        m.terrain3d.openCity(this.renderer, this.bounds, msg.cityMesh);
                    } else if (m.terrain3d.scene) {
                        m.terrain3d.scene.setRegion(msg.heights);
                    } else {
                        const bounds = this.inspector.bounds(this) || this.bounds;
                        m.terrain3d.openCity(this.renderer,bounds,{...this.renderer.sk.cityMesh,heights:msg.heights});
                        m.drawDynamic();
                    }
                    this.recycleWorker(this.worker, false);
                    this.worker = null;
                    return;
                }
                if (['city', 'fort', 'natural'].includes(this.site.kind)) {
                    // 错峰启动邻城加载，避免与主城首帧绘制争抢 CPU 与 WASM 编译。
                    const towns = e.towns;
                    const runNeighbours = () => {
                        this.neighbourTimer = null;
                        if (this.entry !== e || !towns) return;
                        this.loadNeighbours(e, towns).catch((err: unknown) => console.warn('邻城生成失败', err));
                    };
                    if (typeof setTimeout === 'function') this.neighbourTimer = Number(setTimeout(runNeighbours, 220));
                    else runNeighbours();
                }
                this.dirty = true;
                this.finishZoom();
                m.draw();
            } catch (err) {
                this.closeRegionBitmaps(msg);
                if (this.region === msg) this.region = null;
                throw err;
            }
        }
        constrain() {
            const m = this.map, e = this.entry, v = m.view;
            if (!e || !this.renderer || this.inTerrain) return;
            const f = this.frame, s = v.s / this.metres;
            // 同一变换反向应用于缩小，退回地图时偏移量归零。
            const p = smooth(Math.log2(v.s / e.base) / 2) * smooth((performance.now()-e.start)/200);
            v.x -= (p-e.phase) * e.dx * v.s;
            v.y -= (p-e.phase) * e.dy * v.s;
            e.phase = p;
            if (!this.active) return;
            // 从世界等距圆柱投影连续过渡到城图的米制平面。
            // 城内奇观可能位于主城区之外。只向当前地块放开平移边界，切换目标时重新取实际落点。
            const focus = this.selectedLayer === this && this.selected?.kind === 'wonder' ? this.inspector.bounds(this) : null;
            const axis = (k: 'x' | 'y', size: number, origin: number, metres: number, pivot: number) => {
                const value = ((size/2 - v[k])/v.s-origin)*this.metres + p*pivot*(1-this.metres/metres);
                const localReach=this.neighbours.reduce((r: any,t: any)=>Math.max(r,Math.abs(t[k])+(t.renderer?.sk.half||0)),f.half*.75);
                const reach=this.site.kind==='natural' ? Math.max(0,48000-size/(2*s)) :
                    this.region ? Math.max(localReach,Math.min(10000,1050/s)) : f.half*.77;
                // 底图仍比屏幕小的时候，不要把瀑布等偏离采样原点的目标钳回原点。
                const margin = this.site.kind==='natural' ? Math.max(reach,Math.abs(pivot)) : Math.max(reach, size / (2*s) + f.half * .25);
                const target = focus ? (k === 'x' ? focus.cx : focus.cy) : 0;
                const bounded = clamp(value, Math.min(-margin, target), Math.max(margin, target));
                v[k] += (value-bounded)*s;
                return bounded;
            };
            this.camera = {cx:axis('x',m.vw,f.originX,f.metresX,e.pivotX),cy:axis('y',m.vh,f.originY,f.metresY,e.pivotY),
                w:m.vw, h:m.vh, dpr:m.dpr, s};
        }
        update() {
            const m = this.map, e = this.entry;
            const visitingDeep = this.site?.deep && this.site.deep === G.DeepMap?.kind &&
                this.site.year===G.DeepMap.year && !G.Studio?.isOpen &&
                (this.inTerrain ? m.terrain3d.active : G.DeepMap.canZoom);
            if (e && (this.site?.deep ? !visitingDeep : !this.supported)) this.exit();
            $('detailNav').hidden = !this.supported && !visitingDeep && !(G.DeepMap?.canZoom && !G.Timeline?.on);
            $('detailNow').hidden = !this.active;
            $('detailMenu').hidden = this.active;
            this.opaque = false;
            if (!this.active) {
                if (this.entry && !m.motion) this.release();
                return;
            }
            if (this.glide && !m.motion && m.view.s >= this.glide*.9999) this.glide = null;
            const panel = $('detailNow'), site = this.selected;
            if (this.inTerrain) {
                this.opaque = !!m.terrain3d.scene;
                panel.querySelector('small')!.textContent = this.opaque ? (this.area && site.kind==='city' ? '聚落旧址' : '三维' + labels[site.kind]) : '正在生成' + labels[site.kind] + '…';
                $('detailPlaceName').textContent = this.title(site);
                return;
            }
            const status = (this.regionFade ? labels[site.kind] + '实景' : this.region?'继续放大查看实景':'正在绘制' + labels[site.kind] + '…');
            if (panel.querySelector('small')!.textContent !== status) {
                panel.querySelector('small')!.textContent = status;
                $('detailPlaceName').textContent = this.title(site);
            }
            if (!this.renderer) return;
            this.constrain();
            if (!this.camera) return;
            const {cx, cy, w, h, s} = this.camera;
            const age = performance.now() - e.start;
            this.regionFade = 0;
            const surface = this.region || (e.preview && this.renderer.sk);
            if (surface) {
                // 覆盖范围只决定能否切图。按时间完成过渡，停在任何倍率都只保留一套水系。
                const span = Math.max(Math.abs(cx)*s+w/2,Math.abs(cy)*s+h/2);
                if (surface.half*s >= span*1.01) {
                    const now = performance.now();
                    e.fadeStart ??= now;
                    this.regionFade = smooth((now-e.fadeStart)/160);
                    this.opaque = this.regionFade === 1;
                    if (!this.opaque) m.drawDynamic();
                } else {
                    e.fadeStart = null;
                }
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
        async loadNeighbours(entry: unknown,towns: {id: number; x: number; y: number; pop: number}[]) {
            const f=this.frame, app=this.map.app;
            const maxNeighbours = this.isConstrained() ? 1 : 3;
            const near=towns.filter(t=>t.pop>0 && (this.site.kind!=='city' || t.id!==this.site.id) && Math.hypot(t.x,t.y)<22000)
                .sort((a,b)=>Math.hypot(a.x,a.y)-Math.hypot(b.x,b.y)).slice(0,maxNeighbours);
            for(const t of near) {
                if(entry!==this.entry)return;
                const site=this.sites.find((s: any)=>s.kind==='city' && s.id===t.id);
                if(!site)continue;
                const {data:input}=await app.call('cityInput',{idx:t.id,worldKey:app.worldKey(),year:G.Timeline?.on ? G.Timeline.year : undefined});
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
                        try {
                            if (msg.type === 'skeleton') {
                                const r = G.TownView.createRenderer(document.createElement('canvas'));
                                r.wonderInput = input.city;
                                if (input.city.treeCity && input.ancientGround?.center) r.treeCenter = input.ancientGround.center;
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
                        } catch (err) {
                            console.warn('邻城消息处理失败', err);
                            w.terminate();
                            if (layer.worker === w) layer.worker = null;
                            done();
                        }
                    };
                    w.postMessage({ type: 'skeleton', job: 1, input, axes, variant });
                });
            }
        }
        textureReady(msg: { image?: ImageBitmap; skipped?: boolean; cam?: { s: number; cx: number; cy: number } }) {
            const r = this.region;
            if (!r) {
                msg?.image?.close?.();
                return;
            }
            r.pending = false;
            if (msg?.skipped) return;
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
        textureAt(cam: { cx: number; cy: number; s: number; w: number; h: number; dpr: number }) {
            const r=this.region;
            if(!r || !this.worker || r.pending || cam.s<.014)return;
            const {cx,cy,s,w,h,dpr}=cam, old=r.texture?.cam;
            if(!(w > 0 && h > 0 && dpr > 0))return;
            if(this.renderer.sk && Math.max(Math.abs(cx)+w*.59/s,Math.abs(cy)+h*.59/s)<this.renderer.sk.half*.22)return;
            const tw = w * 1.18, th = h * 1.18;
            const maxArea = this.isConstrained() ? 6_000_000 : 12_000_000;
            const texDpr = Math.min(dpr, 4096 / Math.max(1, tw, th), Math.sqrt(maxArea / Math.max(1, tw * th)));
            if(old && s===old.s && texDpr===old.dpr &&
               Math.abs(cx-old.cx)*s<=(old.w-w*1.12-2)/2 && Math.abs(cy-old.cy)*s<=(old.h-h*1.12-2)/2)return;
            r.pending=true;
            this.worker.postMessage({type:'texture',job:this.jobId,cam:{cx,cy,s,w:tw,h:th,dpr:texDpr}});
        }
        addDetails(layer: any,msg: any) {
            const details = Array.isArray(msg.details) ? msg.details : [];
            for(const block of details)layer.renderer.addDetail(block);
            if (Array.isArray(msg.failedIds) && msg.failedIds.length) {
                layer.failedIds ||= new Set<number>();
                for (const id of msg.failedIds) layer.failedIds.add(id);
            }
            layer.waiting=msg.pending>0;
            if (details.length) layer.dirty=true;
        }
        // 拖动和滚轮使用最近一次完整绘制的画面。停止后按当前米制比例精绘。
        paintLayer(layer: any,cam: any,moving: boolean,c:CanvasRenderingContext2D) {
            const m=this.map, r=layer.renderer, cv=r.canvas, old=layer.snapshot;
            const {cx,cy,s,w,h,dpr}=cam;
            if (!(w > 0 && h > 0 && dpr > 0)) return;
            const z=old?s/old.s:1;
            const dx=old?(w-old.w*z)/2+(old.cx-cx)*s:0;
            const dy=old?(h-old.h*z)/2+(old.cy-cy)*s:0;
            const covered=old && dx<.1 && dy<.1 && dx+old.w*z>=w-.1 && dy+old.h*z>=h-.1;
            const fresh=old && !layer.dirty && z===1 && old.cx===cx && old.cy===cy && old.dpr===dpr && old.w>=w && old.h>=h;
            const month=G.Timeline?.on ? G.Timeline.month : [3,6,9,12][m.app.season] || 3;
            if(r.month === month && (fresh || moving && covered && z<2.6) && cv.width > 0 && cv.height > 0) {
                c.drawImage(cv,dx,dy,old.w*z,old.h*z);
            } else {
                const pad=moving?1.35:1.12;
                const W=w+2*Math.ceil(w*(pad-1)/2), H=h+2*Math.ceil(h*(pad-1)/2);
                const maxArea = this.isConstrained() ? 6_000_000 : 12_000_000;
                const baseDpr = moving ? (this.isConstrained() ? 0.8 : Math.min(1,dpr)) : dpr;
                const renderDpr = Math.max(0.25, Math.min(baseDpr, 4096 / Math.max(1, W, H), Math.sqrt(maxArea / Math.max(1, W * H))));
                const width=Math.max(1, Math.min(4096, Math.ceil(W*renderDpr))),height=Math.max(1, Math.min(4096, Math.ceil(H*renderDpr)));
                if(cv.width!==width)cv.width=width;
                if(cv.height!==height)cv.height=height;
                const full={cx,cy,s,w:W,h:H,dpr:renderDpr};
                r.month=month;
                r.draw(full);
                layer.snapshot=full;
                layer.dirty=false;
                c.drawImage(cv,(w-W)/2,(h-H)/2,W,H);
            }
            if(!r.sk || !layer.worker || s<.33 || layer.waiting || moving)return;
            const ids=r.visibleIds(cam,.2).filter((id: number)=>!r.hasDetail(id) && !layer.failedIds?.has(id)).slice(0,180);
            if(ids.length) {
                layer.waiting=true;
                layer.worker.postMessage({type:'detail',job:layer === this ? this.jobId : 1,ids});
            }
        }
        paint(context?:CanvasRenderingContext2D) {
            if (!this.active || !this.regionFade || !this.camera) return;
            const m=this.map,c=context??m.ctx,cam=this.camera;
            const prev=this.lastCamera;
            if(!prev || prev.cx!==cam.cx || prev.cy!==cam.cy || prev.s!==cam.s) {
                this.lastCamera=cam;
                clearTimeout(this.settle ?? undefined);
                this.settle=window.setTimeout(()=>{this.settle=null;m.drawDynamic();},110);
            }
            const moving=!!this.settle || !!m.motion;
            c.save();
            c.setTransform(m.dpr,0,0,m.dpr,0,0);
            c.globalAlpha=this.regionFade;
            if (!this.opaque) {
                // 先将米制实景对齐世界经纬网，再随底图淡出恢复当地的横纵比例。
                const f=this.frame, v=m.view, mix=1-this.regionFade;
                const kx=this.metres/f.metresX, ky=this.metres/f.metresY;
                const tx=v.x+f.originX*v.s-kx*(cam.w/2-cam.cx*cam.s);
                const ty=v.y+f.originY*v.s-ky*(cam.h/2-cam.cy*cam.s);
                c.transform(1+(kx-1)*mix,0,0,1+(ky-1)*mix,tx*mix,ty*mix);
            }
            if(!moving && this.region)this.textureAt(cam);
            this.paintLayer(this,cam,moving,c);
            const labels=[];
            for(const layer of this.neighbours) {
                if(!layer.renderer)continue;
                const local={...cam,cx:cam.cx-layer.x,cy:cam.cy-layer.y};
                const H=layer.renderer.sk.half;
                if(Math.abs(local.cx)>local.w/(2*cam.s)+H || Math.abs(local.cy)>local.h/(2*cam.s)+H)continue;
                this.paintLayer(layer,local,moving,c);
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
