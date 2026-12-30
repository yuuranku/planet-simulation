// Perspective terrain is another presentation of MapView, sharing its tiles and cartography.
(function (
    G: typeof globalThis & {
        Evidence?: { terrainChanged(): void };
        Studio?: { isOpen?: boolean };
        DataNaturals?: { BY_ID: Record<string, { kit?: string; siteHalf?: number }> };
        DeepMap?: {
            kind: string | null;
            topic: string;
            terrainKey: string;
            syncTerrain(): void;
            terrainGrid(): { full: Float32Array; fullW: number; fullH: number };
            drawTerrain(map: object, ctx: CanvasRenderingContext2D, detailed: boolean): void;
            drawLabels(
                map: object,
                ctx: CanvasRenderingContext2D,
                project: (x: number, y: number) => [number, number]
            ): void;
        };
        createTerrainSurface?: (cv: HTMLCanvasElement, compact: boolean, world: TerrainSociety) => TerrainRenderer;
    }
) {
    'use strict';
    type Point = [number, number];
    type Hits = TerrainWorkHits;
    interface MapPane extends CityViewport {
        detail: CityViewport['detail'] & {
            inTerrain: boolean;
            cityRendered(): void;
            clearPendingReturnView?(): void;
            inspector?: { show?: (open: boolean) => void };
            exit(): void;
            back(): void;
        };
        cv: HTMLCanvasElement;
        ctx: CanvasRenderingContext2D;
        vw: number;
        vh: number;
        dpr: number;
        view: { x: number; y: number; s: number };
        W: number;
        H: number;
        d: TerrainSociety & { cfg: { seed: number }; roads: { rail: Float32Array[] } };
        transportVisible(): boolean;
        roadView(): Pick<TerrainRoadFrame, 'lines' | 'bridges'>;
        kmPerGrid: number;
        cappedTileZoom(): number;
        workHitCache: Hits | null;
        paperBatch?: TerrainPaperBatch;
        texKey: string;
        waitingOverview: boolean;
        baseRevision: number;
        app: {
            season: number;
            topic(): string;
            tool: string;
            toolBoxes?: () => unknown[];
            names?: Record<string, unknown>;
            aux: { style: string; gray?: boolean; humA: number; labels?: boolean; borders?: boolean };
            toast(t: string): void;
            leaveGlobe?: () => void;
            discardGlobe?: () => void;
            onHover(e: { offsetX: number; offsetY: number } | null): void;
            onViewChange(): void;
            call(
                key: string,
                options: Record<string, unknown>
            ): Promise<{
                data: { full: Float32Array; fullW: number; fullH: number; height: Float32Array; lake: Uint8Array };
            }>;
        };
        zoomRel(): number;
        fitScale(): number;
        maxScale(): number;
        clamp(): void;
        stopMotion(): void;
        clearMotionPreview(): void;
        render(): void;
        draw(): void;
        drawDynamic(): void;
        scheduleFrame(): void;
        drawLabels(copies: number[], zoom: number, level: number): void;
        level(): number;
    }
    const $ = (id: string) => document.getElementById(id)!;
    const rad = Math.PI / 180;
    const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
    const mod = (n: number, m: number) => n - Math.floor(n / m) * m;
    function encodeElevation(z: Float32Array): { pixels: Uint16Array; peak: number } {
        const buf = new Uint16Array(z.length);
        let hi = 9200;
        for (let i = 0; i < z.length; i++) {
            const v = z[i];
            if (Number.isFinite(v)) {
                if (v > hi) hi = v;
                buf[i] = clamp(Math.round(v) + 16384, 0, 65535);
            } else {
                buf[i] = 16384;
            }
        }
        return { pixels: buf, peak: hi };
    }
    function sample(f: TerrainField, x: number, y: number): number {
        const { w, h, pixels } = f;
        const px = mod(((x - f.left) * w) / (f.right - f.left) - 0.5, w),
            py = clamp(((y - f.top) * h) / (f.bottom - f.top) - 0.5, 0, h - 1);
        const a = Math.floor(px),
            b = (a + 1) % w,
            i = Math.floor(py) * w,
            j = Math.min(i + w, (h - 1) * w),
            tx = px - a,
            ty = py - Math.floor(py);
        return (
            ((1 - tx) * pixels[i + a] + tx * pixels[i + b]) * (1 - ty) +
            ((1 - tx) * pixels[j + a] + tx * pixels[j + b]) * ty -
            16384
        );
    }
    function project(c: TerrainPose, x: number, y: number, z: number): Point {
        const dx = (x - c.cx) * c.scale,
            dy = (y - c.cy) * c.scale;
        const u = dx * c.cos - dy * c.sin,
            v = dx * c.sin + dy * c.cos;
        const w = Math.max(0.01, 1 - (v * c.tiltSin + z * c.tiltCos) / c.focal);
        return [c.width / 2 + u / w, c.height / 2 + (c.tiltCos * v - z * c.tiltSin) / w];
    }
    // Intersect the camera ray with a horizontal plane z pixels above sea level.
    function plane(c: TerrainPose, x: number, y: number, z: number): Point {
        const focal = Math.max(1, c.focal);
        const scale = Math.max(1e-6, c.scale);
        const sy = y - c.height / 2;
        const denom = Math.max(0.05, c.tiltCos + (sy * c.tiltSin) / focal);
        const v = (sy + z * (c.tiltSin - (sy * c.tiltCos) / focal)) / denom;
        const u = (x - c.width / 2) * (1 - (c.tiltSin * v + z * c.tiltCos) / focal);
        return [c.cx + (c.cos * u + c.sin * v) / scale, c.cy + (c.cos * v - c.sin * u) / scale];
    }
    function footprint(c: TerrainPose, W: number, H: number): TerrainRect {
        const xs: number[] = [],
            ys: number[] = [];
        for (const x of [0, c.width])
            for (const y of [0, c.height])
                for (const h of [-11000 * c.sea, 9200]) {
                    const [gx, gy] = plane(c, x, y, h * c.lift);
                    xs.push(gx);
                    ys.push(gy);
                }
        const pad = 36 / c.scale;
        return {
            left: Math.max(c.cx - W / 2, Math.min(...xs) - pad),
            right: Math.min(c.cx + W / 2, Math.max(...xs) + pad),
            top: Math.max(0, Math.min(...ys) - pad),
            bottom: Math.min(H, Math.max(...ys) + pad)
        };
    }
    function covers(a: TerrainRect, b: TerrainRect, slack = 0) {
        return (
            a.left <= b.left + slack &&
            a.top <= b.top + slack &&
            a.right >= b.right - slack &&
            a.bottom >= b.bottom - slack
        );
    }
    class TerrainView {
        m: MapPane;
        active = false;
        sessionId = 0;
        private epoch = 0;
        private layer: string | null = null;
        // 仅地形与水系默认套用三维彩绘着色；综合地图、人文叠图、灰度与专题均保留原有底图。
        private get reliefRegion() {
            if (this.layer) return this.layer === 'seabed' ? 'reef' : 'cave';
            const { app } = this.m;
            if (app.aux.style !== 'default' || app.aux.gray) return null;
            return app.topic() === 'terrain' ? 'ground' : null;
        }
        private get illustrated() {
            return this.reliefRegion === 'ground' && !(this.m.app.topic() === 'terrain' && this.paper.checked);
        }
        private get textureKey() {
            if (this.layer) return G.DeepMap!.terrainKey;
            return this.illustrated ? this.m.texKey + '/ink' : this.m.texKey;
        }
        private loading = false;
        private compact: boolean;
        private surface?: TerrainRenderer;
        scene?: InstanceType<typeof CityScene>;
        private field!: TerrainField;
        private local: TerrainField | null = null;
        private pose!: TerrainPose;
        private glCanvas!: HTMLCanvasElement;
        private glContextLost = false;
        private makeGlCanvas() {
            const cv = document.createElement('canvas');
            cv.id = 'terrainSurface';
            cv.setAttribute('aria-hidden', 'true');
            cv.addEventListener('webglcontextlost', (e) => {
                e.preventDefault();
                if (cv !== this.glCanvas) return;
                this.glContextLost = true;
                if (this.active || this.loading) this.fail(new Error('三维绘图中断，已恢复平面地图'));
            });
            return cv;
        }
        // Glyphs and their outlines are much more expensive than projecting anchors.
        // Pack only visible labels into bounded pages, preserving the canvas transforms.
        private readonly labels = new Map<
            string,
            { page: HTMLCanvasElement; x: number; y: number; w: number; h: number; ox: number; oy: number }
        >();
        private pages = 0;
        private page: HTMLCanvasElement | null = null;
        private penX = 0;
        private penY = 0;
        private rowHeight = 0;
        private clearLabels() {
            this.labels.clear();
            this.page = null;
            this.pages = 0;
        }
        text(c: CanvasRenderingContext2D, value: string, x: number, y: number): boolean {
            const ratio = Math.min(2, Math.max(1.5, this.m.dpr));
            // A thin warm halo keeps the terrain visible between the strokes.
            const print = this.illustrated;
            const hydro = c.fillStyle === '#2f72a8' || c.fillStyle === '#3f7fb0';
            const fill = print ? (hydro ? '#164357' : '#35281f') : c.fillStyle;
            const stroke = print ? 'rgba(255,244,200,.76)' : c.strokeStyle;
            const width = print ? Math.min(2.15, c.lineWidth * .68) : c.lineWidth;
            const key = [
                value,
                c.font,
                c.letterSpacing,
                stroke,
                width,
                fill,
                c.textAlign,
                c.textBaseline,
                ratio
            ].join('|');
            let glyph = this.labels.get(key);
            if (!glyph) {
                const metrics = c.measureText(value),
                    pad = 2 + width;
                const ox = Math.ceil((metrics.actualBoundingBoxLeft + pad) * ratio);
                const oy = Math.ceil((metrics.actualBoundingBoxAscent + pad) * ratio);
                const w = ox + Math.ceil((metrics.actualBoundingBoxRight + pad) * ratio);
                const h = oy + Math.ceil((metrics.actualBoundingBoxDescent + pad) * ratio);
                if (!(w > 0 && w <= 1024 && h > 0 && h <= 256)) return false;
                if (this.penX + w > 1024) {
                    this.penY += this.rowHeight;
                    this.penX = this.rowHeight = 0;
                }
                if (!this.page || this.penY + h > 256) {
                    if (this.pages >= (this.compact ? 4 : 10)) this.clearLabels();
                    this.page = document.createElement('canvas');
                    this.page.width = 1024;
                    this.page.height = 256;
                    this.pages++;
                    this.penX = this.penY = this.rowHeight = 0;
                }
                const a = this.page.getContext('2d')!;
                a.setTransform(ratio, 0, 0, ratio, this.penX + ox, this.penY + oy);
                a.font = c.font;
                a.textAlign = c.textAlign;
                a.textBaseline = c.textBaseline;
                a.letterSpacing = c.letterSpacing;
                a.lineJoin = c.lineJoin;
                a.lineWidth = width;
                a.strokeStyle = stroke;
                a.fillStyle = fill;
                a.strokeText(value, 0, 0);
                a.fillText(value, 0, 0);
                glyph = { page: this.page, x: this.penX, y: this.penY, w, h, ox, oy };
                this.labels.set(key, glyph);
                this.penX += w;
                this.rowHeight = Math.max(this.rowHeight, h);
            }
            c.drawImage(
                glyph.page,
                glyph.x,
                glyph.y,
                glyph.w,
                glyph.h,
                x - glyph.ox / ratio,
                y - glyph.oy / ratio,
                glyph.w / ratio,
                glyph.h / ratio
            );
            return true;
        }
        readonly raisedLabels: { gx: number; gy: number; offset: number; text: string }[] = [];
        private readonly paintCanvas = document.createElement('canvas');
        private readonly vectorCanvas = document.createElement('canvas');
        private readonly stats = document.createElement('div');
        private readonly toggle = $('terrainToggle');
        private readonly panel = $('terrainPanel');
        private readonly pitch = $('terrainTilt') as HTMLInputElement;
        private readonly yaw = $('terrainYaw') as HTMLInputElement;
        private readonly lift = $('terrainLift') as HTMLInputElement;
        private readonly lines = $('terrainLines') as HTMLInputElement;
        private readonly structures = $('terrainWorks') as HTMLInputElement;
        private readonly models = $('terrainModels') as HTMLInputElement;
        private readonly paper = $('terrainPaper') as HTMLInputElement;
        private pitchDeg = 45;
        private yawDeg = 0;
        private gesture: number | null = null;
        private last: Point = [0, 0];
        private cursor: Point | null = null;
        private raf = 0;
        private settled = 0;
        private detailTimer = 0;
        private pendingDetail = false;
        private sourceRect: TerrainRect | null = null;
        private viewKey = '';
        private sourceKey = '';
        private lastRenderSig = '';
        private workProjKey = '';
        private workProjRef: Hits | null = null;
        private worksMeshKey = '';
        private worksMeshRef: Hits | null = null;
        private worksLocalRef: TerrainField | null = null;
        private worksTransportLines: TerrainRoadLines | null = null;
        private worksTransportBridges: TerrainCrossing[] | null = null;
        private worksMeshData: Float32Array | null = null;
        private worksMeshSpans: TerrainRoadBridge[] = [];
        private work: Hits | null = null;
        private sourceRev = -1;
        private peakHeight = 9200;
        bounds!: TerrainRect;

        constructor(map: MapPane, compact: boolean) {
            this.m = map;
            this.compact = compact;
            this.glCanvas = this.makeGlCanvas();
            this.stats.id = 'terrainReadout';
            this.stats.innerHTML = `<b>地形测绘</b><output></output><div></div>`;
            this.stats.setAttribute('aria-hidden', 'true');
            this.toggle.onclick = () => {
                if (this.active || this.loading) this.stop();
                else void this.start();
            };
            $('terrainOptions').onclick = () => this.settings(!!this.panel.hidden);
            $('terrainClose').onclick = () => this.settings(false);
            $('terrainNorth').onclick = () => this.reset();
            for (const control of [
                this.pitch,
                this.yaw,
                this.lift,
                this.lines,
                this.paper,
                this.models,
                this.structures
            ])
                control.oninput = () => this.orient(+this.yaw.value, +this.pitch.value);
            document.addEventListener('pointerdown', (e) => {
                if (!this.panel.hidden && !$('terrainControl').contains(e.target as Node)) this.settings(false);
            });
            map.cv.addEventListener(
                'wheel',
                (e) => {
                    if (!map.detail.inTerrain) return;
                    e.stopImmediatePropagation();
                    e.preventDefault();
                    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? map.vh : 1;
                    this.scene?.zoomAt(
                        e.offsetX,
                        e.offsetY,
                        Math.exp(-clamp(e.deltaY * unit, -240, 240) * (e.ctrlKey ? 0.01 : 0.0025))
                    );
                },
                { passive: false, capture: true }
            );
            map.cv.addEventListener(
                'pointerdown',
                (e) => {
                    if (!this.active) return;
                    this.cursor = null;
                    if (e.button !== 2 && e.button !== 1 && !(e.shiftKey && e.button === 0)) {
                        if (map.detail.inTerrain) {
                            e.stopImmediatePropagation();
                            map.cv.focus({ preventScroll: true });
                            this.scene?.pointer(e);
                        }
                        return;
                    }
                    e.stopImmediatePropagation();
                    e.preventDefault();
                    map.stopMotion();
                    map.app.onHover(null);
                    try {
                        map.cv.setPointerCapture(e.pointerId);
                    } catch {
                        // 忽略失焦或合成指针事件引起的指针捕获异常
                    }
                    this.gesture = e.pointerId;
                    this.last = [e.offsetX, e.offsetY];
                },
                true
            );
            map.cv.addEventListener(
                'pointermove',
                (e) => {
                    if (!this.active) return;
                    if (this.gesture === e.pointerId) {
                        e.stopImmediatePropagation();
                        this.orient(
                            this.yawDeg + (e.offsetX - this.last[0]) * 0.32,
                            this.pitchDeg + (this.last[1] - e.offsetY) * 0.24
                        );
                        this.last = [e.offsetX, e.offsetY];
                    } else if (map.detail.inTerrain) {
                        e.stopImmediatePropagation();
                        this.scene?.pointer(e);
                    } else if (!e.buttons) {
                        this.cursor = [e.offsetX, e.offsetY];
                        if (!this.raf)
                            this.raf = requestAnimationFrame(() => {
                                this.raf = 0;
                                if (this.active) this.pointer();
                            });
                    }
                },
                true
            );
            const up = (e: PointerEvent) => {
                if (e.pointerId === this.gesture) {
                    e.stopImmediatePropagation();
                    this.gesture = null;
                } else if (map.detail.inTerrain) {
                    e.stopImmediatePropagation();
                    this.scene?.pointer(e);
                }
            };
            map.cv.addEventListener('pointerup', up, true);
            map.cv.addEventListener('pointercancel', up, true);
            map.cv.addEventListener('lostpointercapture', up, true);
            if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
                window.addEventListener('blur', () => {
                    this.gesture = null;
                });
            }
            if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
                document.addEventListener('visibilitychange', () => {
                    if (!document.hidden && this.active) {
                        this.lastRenderSig = '';
                        this.m.drawDynamic();
                    }
                });
            }
            map.cv.addEventListener('pointerleave', () => {
                this.cursor = null;
                if (this.active) this.pointer();
            });
            map.cv.addEventListener(
                'contextmenu',
                (e) => {
                    if (this.active) {
                        e.preventDefault();
                        e.stopImmediatePropagation();
                    }
                },
                true
            );
            document.addEventListener(
                'keydown',
                (e) => {
                    if (!this.active || e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
                    const t = e.target as HTMLElement | null;
                    if (t && (t.isContentEditable || t.closest?.('input,textarea,select,[contenteditable="true"],[contenteditable=""]'))) return;
                    if (document.querySelector('dialog[open]') || document.body.classList.contains('city-open') || G.Studio?.isOpen) return;
                    for (const id of ['wizard', 'libDesk', 'rollDialog', 'wonderListsModal', 'personPanel', 'globeWrap']) {
                        const el = document.getElementById(id);
                        if (el && !el.hidden) return;
                    }
                    if (e.key === 'Escape') {
                        const info = document.getElementById('detailInfo');
                        if (info && !info.hidden) {
                            map.detail.inspector?.show?.(false);
                            e.preventDefault();
                            e.stopImmediatePropagation();
                            return;
                        }
                        e.preventDefault();
                        e.stopImmediatePropagation();
                        if (!this.panel.hidden) this.settings(false);
                        else if (map.detail.inTerrain) map.detail.back();
                        else this.stop();
                    } else if (this.scene && (e.key.startsWith('Arrow') || e.key === '0')) {
                        e.stopImmediatePropagation();
                        e.preventDefault();
                        if (e.key === '0') this.scene.focus();
                        else this.scene.pan(e.key, e.shiftKey ? 180 : 80);
                    }
                },
                true
            );
        }
        private settings(show: boolean) {
            this.panel.hidden = !show;
            $('terrainOptions').setAttribute('aria-expanded', String(show));
        }
        reset() {
            this.lift.value = '100';
            this.orient(0, 45);
        }
        private orient(yaw: number, pitch: number) {
            this.yawDeg = mod(yaw + 180, 360) - 180;
            this.pitchDeg = clamp(pitch, 0, 65);
            this.pitch.value = String(Math.round(this.pitchDeg));
            this.yaw.value = String(Math.round(this.yawDeg));
            this.pitch.nextElementSibling!.textContent = $('terrainOptions').textContent = this.pitch.value + '°';
            this.yaw.nextElementSibling!.textContent = this.yaw.value + '°';
            this.lift.nextElementSibling!.textContent = this.lift.value + '%';
            $('terrainNorth').style.transform = 'rotate(' + this.yawDeg + 'deg)';
            this.m.drawDynamic();
        }
        private fail(error: unknown) {
            this.stop();
            this.m.app.toast(error instanceof Error ? error.message : '无法加载地形高程');
            console.warn('3D', error);
        }
        // Keep the map centre in world coordinates across a city visit, even if the viewport resizes.
        bookmark() {
            const { view, vw, vh } = this.m;
            return {
                cx: (vw / 2 - view.x) / view.s,
                cy: (vh / 2 - view.y) / view.s,
                zoom: this.m.zoomRel(),
                yaw: this.yawDeg,
                pitch: this.pitchDeg,
                lift: this.lift.value
            };
        }
        beginCity() {
            this.settings(false);
            this.gesture = null;
            this.cursor = null;
            (this.m as MapPane & { resetPointers?: () => void }).resetPointers?.();
            this.toggle.hidden = true;
            $('terrainControl').classList.add('city-mode');
        }
        openCity(renderer: CityGroundRenderer, bounds: CityExtent, mesh: CityHeightGrid) {
            if (!this.active || !this.surface) return;
            this.scene?.dispose();
            delete this.scene;
            this.epoch++;
            this.pendingDetail = false;
            clearTimeout(this.detailTimer);
            clearTimeout(this.settled);
            this.settled = this.detailTimer = 0;
            this.sourceRect = null;
            // Open a waterfall looking upstream. The bookmark restores the map bearing.
            const fall = renderer.sk?.siteGeo?.waterfall;
            const natural = renderer.wonderInput?.naturalSite;
            const selection=this.m.detail.selected;
            const target=selection?.kind==='wonder'?selection:renderer.wonderInput?.wonderSite;
            const court = target && CityWonders.plans(renderer).find(p => p.wonderId === target.id && p.kit);
            if (fall) this.orient(105 - fall.heading / rad, 50);
            else if (natural?.siteMode === 'landmark-ground') {
                // View the open face from the water. Keep arches readable even
                // when the parent map happened to be looking along the cliff.
                const pitch = natural.proto === 'nat-arches' ? 55 : natural.proto === 'nat-travertine' ? 39 : 45;
                this.orient(15 - (renderer.sk?.sitePlan?.heading ?? 0) / rad, pitch);
            }
            else if (court) {
                // Look up the entrance axis, just off centre so that the gate,
                // main building and further courts stay legible in depth.
                const angle = court.quay ? court.plot.angle : court.frame.angle;
                this.orient(24 - angle / rad, court.quay ? 48 : 53);
            }
            else if (renderer.sk?.treeGates?.length) this.orient(this.yawDeg, clamp(this.pitchDeg, 22, 30));
            else if (renderer.sk && this.m.detail.site?.kind === 'city' && this.m.detail.selected?.kind === 'city') {
                this.orient(this.yawDeg, clamp(this.pitchDeg, 38, 55));
            }
            const cityLift = Math.max(0, Number(this.lift.value) || 0) / 100;
            this.scene = new CityScene(
                this.m,
                this.surface,
                renderer,
                bounds,
                this.compact,
                { ...this.camera(), lift: cityLift },
                plane,
                mesh
            );
            $('zfit').textContent = renderer.sk && !renderer.wonderInput?.naturalSite ? '全城' : '全景';
            this.stats.hidden = true;
        }
        leaveCity(origin: CityBookmark) {
            const m = this.m;
            this.settings(false);
            this.gesture = null;
            (m as MapPane & { resetPointers?: () => void }).resetPointers?.();
            this.epoch++;
            this.pendingDetail = false;
            clearTimeout(this.detailTimer);
            clearTimeout(this.settled);
            this.settled = this.detailTimer = 0;
            this.scene?.dispose();
            delete this.scene;
            this.surface?.resume();
            this.sourceRect = null;
            this.sourceKey = this.viewKey = this.lastRenderSig = '';
            this.workProjKey = this.worksMeshKey = '';
            this.workProjRef = this.worksMeshRef = null;
            this.worksLocalRef = null;
            this.worksTransportLines = null;
            this.worksTransportBridges = null;
            this.worksMeshData = null;
            this.worksMeshSpans = [];
            this.toggle.hidden = false;
            $('zfit').textContent = '全图';
            $('terrainControl').classList.remove('city-mode');
            const s = origin.zoom * m.fitScale();
            Object.assign(m.view, { s, x: m.vw / 2 - origin.cx * s, y: m.vh / 2 - origin.cy * s });
            m.clamp();
            this.lift.value = origin.lift;
            this.orient(origin.yaw, origin.pitch);
        }
        async start() {
            const m = this.m;
            if (!m.d || this.active || this.loading) return;
            try {
                if (typeof m.app?.leaveGlobe === 'function') m.app.leaveGlobe();
                else if (typeof m.app?.discardGlobe === 'function') m.app.discardGlobe();
            } catch {
                // 球体关闭辅助调用失败不影响进入 3D 地形主逻辑
            }
            const ticket = ++this.epoch;
            this.sessionId++;
            this.layer = G.DeepMap?.kind ?? null;
            this.loading = true;
            this.toggle.textContent = '···';
            this.toggle.title = '读取高程，点击取消';
            try {
                // Let the worker copy the elevation grid while WebGL compiles. Handle
                // the request even if renderer creation throws before we can await it.
                const elevation = this.layer
                    ? { data: G.DeepMap!.terrainGrid() }
                    : m.app.call('creationExport', { elevOnly: true }).catch((error: unknown) => ({ error }));
                // C-5: 上下文丢失后旧 canvas 的 WebGL 上下文永久处于 lost 状态，必须替换新 canvas 才能重新开启 3D。
                if (this.glContextLost) {
                    this.glCanvas.remove();
                    this.glCanvas = this.makeGlCanvas();
                    this.glContextLost = false;
                }
                this.surface = G.createTerrainSurface!(this.glCanvas, this.compact, m.d);
                const reply = await elevation;
                if (ticket !== this.epoch) return;
                if ('error' in reply) throw reply.error;
                const { data } = reply;
                if (!data || data.fullW !== m.W || data.fullH !== m.H || data.full.length !== m.W * m.H)
                    throw new Error('世界已切换，请重新打开三维地形');
                const encoded = encodeElevation(data.full);
                this.peakHeight = encoded.peak;
                this.field = { pixels: encoded.pixels, left: 0, top: 0, right: m.W, bottom: m.H, w: m.W, h: m.H };
                this.surface.upload(this.field);
                this.loading = false;
                m.stopMotion();
                m.clearMotionPreview();
                m.app.onHover(null);
                m.cv.before(this.glCanvas);
                m.cv.after(this.stats);
                m.cv.parentElement!.classList.add('terrain-on');
                this.active = true;
                G.Evidence?.terrainChanged();
                this.toggle.textContent = '2D';
                this.toggle.setAttribute('aria-pressed', 'true');
                this.toggle.title = '返回平面地图';
                $('terrainAngles').hidden = false;
                this.pose = this.camera();
                this.bounds = footprint(this.pose, m.W, m.H);
                this.orient(this.yawDeg, this.pitchDeg);
                m.draw();
                m.scheduleFrame();
            } catch (error) {
                if (this.epoch === ticket) this.fail(error);
            }
        }
        stop() {
            if (!this.active && !this.loading) return;
            if (this.active && this.m.detail.inTerrain) this.m.detail.exit();
            this.epoch++;
            const wasActive = this.active;
            this.loading = this.active = false;
            if (wasActive) G.Evidence?.terrainChanged();
            if (wasActive) {
                const m = this.m,
                    v = m.view;
                m.stopMotion();
                const limit = m.maxScale();
                if (v.s > limit) {
                    v.x = m.vw / 2 + ((v.x - m.vw / 2) * limit) / v.s;
                    v.y = m.vh / 2 + ((v.y - m.vh / 2) * limit) / v.s;
                    v.s = limit;
                    m.clamp();
                }
            }
            this.gesture = null;
            this.cursor = null;
            this.viewKey = this.sourceKey = this.lastRenderSig = '';
            this.workProjKey = this.worksMeshKey = '';
            this.workProjRef = this.worksMeshRef = null;
            this.worksLocalRef = null;
            this.worksTransportLines = null;
            this.worksTransportBridges = null;
            this.worksMeshData = null;
            this.worksMeshSpans = [];
            this.sourceRect = this.local = this.work = null;
            this.pendingDetail = false;
            this.peakHeight = 9200;
            this.clearLabels();
            this.raisedLabels.length = 0;
            this.paintCanvas.width = this.paintCanvas.height = 0;
            this.vectorCanvas.width = this.vectorCanvas.height = 0;
            if (this.field) this.field.pixels = new Uint16Array();
            const oldCanvas = this.glCanvas;
            this.glCanvas = this.makeGlCanvas();
            this.glContextLost = false;
            this.surface?.dispose();
            delete this.surface;
            oldCanvas.remove();
            (this.m as MapPane & { resetPointers?: () => void }).resetPointers?.();
            this.stats.remove();
            this.m.cv.parentElement!.classList.remove('terrain-on');
            clearTimeout(this.settled);
            clearTimeout(this.detailTimer);
            this.detailTimer = this.settled = 0;
            cancelAnimationFrame(this.raf);
            this.raf = 0;
            this.toggle.textContent = '3D';
            this.toggle.setAttribute('aria-pressed', 'false');
            this.toggle.title = '切换三维地形';
            $('terrainAngles').hidden = true;
            this.settings(false);
            this.m.app.onHover(null);
            this.m.clearMotionPreview();
            this.m.detail?.clearPendingReturnView?.();
            this.m.draw();
            if (wasActive) this.m.scheduleFrame();
        }
        available(allowed: boolean) {
            $('terrainControl').hidden = !allowed;
            if (!allowed) this.stop();
            else if ((this.active || this.loading) && this.layer !== (G.DeepMap?.kind ?? null)) {
                // A different world has a different elevation field. Cancel queued
                // surface refinements and discard the old projected labels too.
                this.stop();
                void this.start();
            }
        }
        private camera(scale = this.m.view.s): TerrainPose {
            const m = this.m,
                v = m.view,
                vw = Math.max(1, m.vw || 0),
                vh = Math.max(1, m.vh || 0),
                safeViewS = Math.max(1e-6, Number.isFinite(v.s) ? v.s : 1),
                safeScale = Math.max(1e-6, Number.isFinite(scale) ? scale : safeViewS),
                fit = Math.max(1e-6, m.fitScale()),
                zoom = safeScale / fit,
                t = this.pitchDeg * rad,
                a = this.yawDeg * rad;
            const liftSlider = Math.max(0, Number(this.lift.value) || 0);
            const gain = (0.138 * Math.pow(Math.min(zoom, 36) / 12, 0.56) * liftSlider) / 100;
            const focal = 2.45 * vh;
            const rawLift = (Math.min(0.44, gain * (this.surface?.mods?.scale('relief') ?? 1)) * vh) / 7500;
            // 海沟高差可超过 6000 米。看深层奇观时收敛地图的夸张高度，避免近侧山脊吞没模型。
            const exhibit = this.layer && G.DeepMap!.topic === 'wonders';
            const safeLift = Math.min(rawLift, (0.55 * focal) / Math.max(9200, this.peakHeight),
                exhibit ? (.043 * vh) / 9000 : Infinity);
            return {
                width: vw,
                height: vh,
                cx: (vw / 2 - (Number.isFinite(v.x) ? v.x : 0)) / safeViewS,
                cy: (vh / 2 - (Number.isFinite(v.y) ? v.y : 0)) / safeViewS,
                scale: safeScale * clamp(0.72 + 0.14 * zoom, 0.84, 1),
                focal,
                cos: Math.cos(a),
                sin: Math.sin(a),
                tiltCos: Math.cos(t),
                tiltSin: Math.sin(t),
                lift: safeLift,
                sea: m.app.topic() === 'ocean' ? 0.24 : 0
            };
        }
        private height(x: number, y: number) {
            const f = this.local;
            return sample(f && x >= f.left && y >= f.top && x < f.right && y < f.bottom ? f : this.field, x, y);
        }
        private z(c: TerrainPose, x: number, y: number) {
            const h = this.height(x, y);
            return c.lift * (h > 0 ? h : h * c.sea);
        }
        project(x: number, y: number): Point {
            return project(this.pose, x, y, this.z(this.pose, x, y));
        }
        // March from the camera towards the far side so a nearer ridge wins. Refine
        // the first crossing; zoom, taps, tool anchors and the probe use this ray.
        pick(x: number, y: number): Point {
            const c = this.camera();
            const [gx, gy] = plane(c, x, y, 0);
            if (!(c.lift > 1e-9)) return [gx, gy];
            const [px, py] = plane(c, x, y, c.lift);
            const dx = px - gx,
                dy = py - gy;
            let high = 12000;
            const low = -12000 * c.sea;
            const dz = (high - low) / clamp(Math.ceil(Math.hypot(dx, dy) * (high - low) * 3), 56, 256);
            for (let i = 0; i < 257; i++) {
                const z = Math.max(low, high - dz);
                if (z <= this.z(c, gx + dx * z, gy + dy * z) / c.lift || z === low) {
                    let a = z,
                        b = high;
                    for (let n = 0; n < 13; n++) {
                        const mid = (a + b) * 0.5;
                        if (mid * c.lift > this.z(c, gx + dx * mid, gy + dy * mid)) b = mid;
                        else a = mid;
                    }
                    return [gx + dx * a, gy + dy * a];
                }
                high = z;
            }
            return [gx, gy];
        }
        place(gx: number, gy: number, x: number, y: number, s: number) {
            if (!(Number.isFinite(gx) && Number.isFinite(gy) && Number.isFinite(s) && s > 0)) return;
            const c = this.camera(s);
            const [px, py] = plane(c, x, y, this.z(c, gx, gy));
            if (!(Number.isFinite(px) && Number.isFinite(py))) return;
            this.m.view.s = s;
            this.m.view.x = c.width / 2 - (gx - px + c.cx) * s;
            this.m.view.y = c.height / 2 - (gy - py + c.cy) * s;
        }

        private pointer() {
            if (this.scene) return;
            const c = this.pose;
            const [sx, sy] = this.cursor || [c.width / 2, c.height / 2];
            const [x, y] = this.pick(sx, sy),
                r = this.bounds;
            const valid = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
            this.stats.hidden = !valid;
            if (!valid) return;
            const lat = 90 - (y / this.m.H) * 180,
                lon = mod((x / this.m.W) * 360, 360) - 180;
            this.stats.querySelector('output')!.textContent =
                '方位 ' + String(Math.round(mod(-this.yawDeg, 360)) % 360).padStart(3, '0') + '°';
            this.stats.lastElementChild!.textContent =
                Math.abs(lat).toFixed(2) +
                '°' +
                (lat < 0 ? 'S' : 'N') +
                '   ' +
                Math.abs(lon).toFixed(2) +
                '°' +
                (lon < 0 ? 'W' : 'E');
        }
        hasModel(ct: TerrainSettlement) {
            return this.models.checked && ct.pop > 0 && ct.tier !== 'site';
        }
        city(ct: TerrainSettlement, index: number, port: boolean, wonder?: TerrainWonder): TerrainPlacement | null {
            if (!this.hasModel(ct)) return null;
            const local = this.m.app.names?.['town:c:' + index] as { axes?: { culture?: string } } | undefined;
            const design = this.surface!.towns.plan(ct, port, local?.axes?.culture);
            if (wonder) {
                const landmark = this.monument(wonder, design.tradition, ct.x, ct.y);
                if (landmark) return landmark;
            }
            return this.symbol(design, ct.x, ct.y);
        }
        wonder(w: TerrainWonder & { culture: string; x: number; y: number }, x = w.x, y = w.y) {
            if (!this.models.checked) return null;
            const tradition = w.culture === 'auto' ? this.surface!.towns.fortTradition(w) : w.culture;
            return this.monument(w, tradition, x, y);
        }
        private monument(w: TerrainWonder, tradition: string, x: number, y: number) {
            // 仅有传说方位的遗址没有可测量的实体。
            if (!w.size || !(w.size.w > 0 && w.size.d > 0)) return null;
            const formSeed = LandmarkKits.seed(this.m.d.cfg.seed, w.id);
            const age = LandmarkBuildings.condition(w.now);
            const survey = LandmarkDistricts.has(w.proto) ? LandmarkDistricts.draft(w.proto, formSeed, w.size, tradition) : undefined;
            const design = { tradition, rank: 3, variant: 0, port: false, wonder: w.proto, formSeed, age, survey };
            const diameter = Math.max(w.size.w, w.size.d) / (1000 * this.m.kmPerGrid);
            return this.symbol(design, x, y, diameter / (2 * TerrainArchitecture.span(design)));
        }
        landform(n: { id: string; proto: string; x: number; y: number }) {
            if (!this.models.checked) return null;
            const type = G.DataNaturals?.BY_ID[n.proto];
            const design: ReliefTown = { tradition: 'sylvan', rank: 2, variant: 0, port: false, landform: n.proto };
            const formSeed = LandmarkKits.seed(this.m.d.cfg.seed, n.id);
            // 生成间距和根荫范围不代表实体大小。近景和世界图共用米制尺寸。
            let metres: number;
            if (n.proto === 'magic-worldtree') {
                const spire = LandmarkKits.treeCrown(formSeed) === 'spire';
                metres = LandmarkTerrain.crownRadius(spire) / TerrainArchitecture.span(design);
            } else if (type?.kit && type.kit !== 'terrain' && type.siteHalf) {
                metres = LandmarkTerrain.metresPerUnit(type.siteHalf);
            } else {
                // 无原生实体的地点仅替换制图标志。同一原型共用模型，不按地点种子拆分网格。
                if (this.surface?.mods?.iconHeight(design) === undefined) return null;
                return this.symbol(design, n.x, n.y);
            }
            design.formSeed = formSeed;
            return this.symbol(design, n.x, n.y, metres / (1000 * this.m.kmPerGrid));
        }
        deepSymbol(design: ReliefTown, gx: number, gy: number) {
            if (!this.models.checked) return null;
            const p = this.symbol(design, gx, gy);
            if (p && !p.hidden) this.submitCity(p);
            return p;
        }
        private readonly groundSample = (x: number, y: number) => this.z(this.pose, x, y);
        private symbol(design: ReliefTown, gx: number, gy: number): TerrainPlacement;
        private symbol(design: ReliefTown, gx: number, gy: number, gridsPerUnit: number): TerrainPlacement | null;
        private symbol(design: ReliefTown, gx: number, gy: number, gridsPerUnit?: number): TerrainPlacement | null {
            const c = this.pose;
            gx += Math.round((c.cx - gx) / this.m.W) * this.m.W;
            const dx = (gx - c.cx) * c.scale,
                dy = (gy - c.cy) * c.scale;
            const z = this.surface!.towns.ground(gx, gy, this.groundSample);
            const [x, y] = project(c, gx, gy, z);
            const rawW = 1 - ((dx * c.sin + dy * c.cos) * c.tiltSin + z * c.tiltCos) / c.focal;
            const clipped = !Number.isFinite(rawW) || rawW <= 0.05;
            const w = clipped ? 0.05 : rawW;
            const span = TerrainArchitecture.span(design);
            // 实体和地表使用相同的相机变换。只有制图符号受图标偏好和屏幕尺寸限制。
            const unit = gridsPerUnit !== undefined
                ? gridsPerUnit * c.scale
                : TerrainArchitecture.iconRadius(design, this.m.zoomRel()) * clamp(1 / w, 0.68, 1.23)
                    * (this.surface?.mods?.scale('icons') ?? 1) * w / span;
            const radius = unit * span / w;
            // 投影过小就交给标记层定位，不生成看不清的网格，也不放大实体。
            if (gridsPerUnit !== undefined && radius < 2) return null;
            const tree = design.landform === 'magic-worldtree';
            const motif = design.landform || design.wonder;
            const modelHeight = this.surface?.mods?.iconHeight(design);
            const measured = motif && modelHeight === undefined ? LandmarkKits.height(motif, design.formSeed, design.age, design.survey) : 0;
            const high = measured || (tree ? 16 : design.fort
                ? design.fort === 'pass'
                    ? 9.5
                    : 2.1
                : Math.max(design.office === 'capital' ? 7.5 : 0, [5.7, 7.5, 12.5, 15, 16.6][design.rank]));
            const rise = (modelHeight === undefined ? high : modelHeight * span / 10) * unit;
            const [, roof] = project(c, gx, gy, z + rise);
            const bottom = radius * clamp(c.tiltCos + 0.13, 0.48, 1.12);
            const top = Math.max(bottom, y - roof + radius * (tree ? 0.74 * c.tiltCos : 0.26));
            // GL clips the actual triangles. Suppress the separate canvas hit/label too
            // when the sight line to the upper floors disappears behind another ridge.
            let hidden = clipped;
            const cap = z + rise * 0.8;
            if (!hidden && c.tiltSin > 0.08 && cap < 9200 * c.lift) {
                const [tx, ty] = project(c, gx, gy, cap);
                const [farX, farY] = plane(c, tx, ty, 9200 * c.lift);
                const steps = clamp(Math.ceil(Math.hypot(farX - gx, farY - gy) * 2), 8, 48);
                for (let i = 1; i < steps; i++) {
                    const a = i / steps;
                    const surface = this.surface!.towns.ground(
                        gx + (farX - gx) * a,
                        gy + (farY - gy) * a,
                        this.groundSample
                    );
                    if (surface > cap + (9200 * c.lift - cap) * a + 1) {
                        hidden = true;
                        break;
                    }
                }
            }
            return { design, x, y, dx, dy, z, unit, radius, top, bottom, hidden };
        }
        submitCity(placement: TerrainPlacement) {
            this.surface!.towns.add(placement);
        }
        fort(f: { x: number; y: number }, ruin: boolean): TerrainPlacement | null {
            if (!this.models.checked) return null;
            const tradition = this.surface!.towns.fortTradition(f);
            return this.symbol({ tradition, rank: 0, variant: 0, port: false, fort: ruin ? 'ruin' : 'pass' }, f.x, f.y);
        }
        private transport(): TerrainRoadFrame | null {
            const m = this.m;
            if (!m.transportVisible()) return null;
            const { lines, bridges } = m.roadView();
            return { visible: this.bounds, lines, bridges, rail: m.d.roads.rail, level: m.level(), zoom: m.zoomRel() };
        }
        private buildWorks(c: TerrainPose, frame: TerrainRoadFrame | null, spans: TerrainRoadBridge[], moving: boolean) {
            const work = this.structures.checked && c.scale / this.m.kmPerGrid >= 0.45 ? this.work : null;
            const cacheKey = `${this.viewKey}|${Number(this.structures.checked)}|${Number(moving)}|${frame ? frame.level + ':' + frame.zoom.toFixed(3) : '0'}`;
            if (
                cacheKey === this.worksMeshKey &&
                work === this.worksMeshRef &&
                this.local === this.worksLocalRef &&
                (frame?.lines ?? null) === this.worksTransportLines &&
                (frame?.bridges ?? null) === this.worksTransportBridges
            ) {
                for (let i = 0; i < this.worksMeshSpans.length; i++) spans.push(this.worksMeshSpans[i]);
                return this.worksMeshData;
            }
            const bridges = frame ? TerrainRoads.crossings(frame, c, this.m.W, work) : [];
            const builtSpans: TerrainRoadBridge[] = [];
            const built =
                !work && !bridges.length
                    ? null
                    : TerrainWorks.build(
                          work || { workPoints: [], workHits: [] },
                          c,
                          this.m.kmPerGrid,
                          (x, y) => this.surface!.towns.ground(x, y, this.groundSample),
                          bridges,
                          builtSpans
                      );
            this.worksMeshKey = cacheKey;
            this.worksMeshRef = work;
            this.worksLocalRef = this.local;
            this.worksTransportLines = frame?.lines ?? null;
            this.worksTransportBridges = frame?.bridges ?? null;
            this.worksMeshData = built;
            this.worksMeshSpans = builtSpans;
            for (let i = 0; i < builtSpans.length; i++) spans.push(builtSpans[i]);
            return built;
        }
        private projectWorks() {
            const work = this.work;
            if (!work) {
                this.workProjKey = '';
                this.workProjRef = null;
                this.m.workHitCache = null;
                return;
            }
            if (work === this.workProjRef && this.viewKey === this.workProjKey && this.m.workHitCache) return;
            this.workProjRef = work;
            this.workProjKey = this.viewKey;
            this.m.workHitCache = {
                workPoints: work.workPoints.map((p) => {
                    const [x, y] = this.project(p.x, p.y);
                    return { ...p, x, y };
                }),
                workHits: work.workHits.map((line) => ({ ...line, pts: line.pts.map(([x, y]) => this.project(x, y)) }))
            };
        }
        // A second view over the same tile store. Only the planar pass uses the larger
        // footprint, so the live map and all user input retain their screen coordinates.
        private texture(c: TerrainPose, moving: boolean) {
            const m = this.m,
                b = this.bounds;
            const px = (b.right - b.left) * 0.12,
                py = (b.bottom - b.top) * 0.12;
            const r = {
                left: Math.max(c.cx - m.W / 2, b.left - px),
                right: Math.min(c.cx + m.W / 2, b.right + px),
                top: Math.max(0, b.top - py),
                bottom: Math.min(m.H, b.bottom + py)
            };
            const s = m.view.s,
                vw = (r.right - r.left) * s,
                vh = (r.bottom - r.top) * s;
            if (!(vw > 0 && vh > 0)) return null;
            const limit = (this.compact ? 1450000 : 3800000) * (moving ? 0.55 : 1);
            const glMaxTex = this.surface?.gl ? Math.max(2048, Number(this.surface.gl.getParameter(this.surface.gl.MAX_TEXTURE_SIZE)) || 4096) : 4096;
            const maxSide = Math.min(4096, glMaxTex);
            const dpr = Math.min(m.dpr, Math.sqrt(limit / (vw * vh)), maxSide / Math.max(vw, vh));
            if (!(dpr > 0 && Number.isFinite(dpr))) return null;
            const cv = this.paintCanvas,
                w = Math.max(1, Math.ceil(vw * dpr)),
                h = Math.max(1, Math.ceil(vh * dpr));
            if (cv.width !== w || cv.height !== h) {
                cv.width = w;
                cv.height = h;
            }
            this.raisedLabels.length = 0;
            const planeMap: MapPane = Object.create(m);
            Object.assign(planeMap, {
                cv,
                ctx: cv.getContext('2d')!,
                dpr,
                vw,
                vh,
                view: { x: -r.left * s, y: -r.top * s, s },
                terrain3d: null,
                surfacePass: true,
                illustrated: this.illustrated,
                raisedLabels: this.raisedLabels,
                fitScale: () => m.fitScale(),
                cappedTileZoom: () => m.cappedTileZoom(),
                baseKey: null,
                lastFrameKey: null,
                vcv: this.vectorCanvas,
                vectorCanvas: null,
                surfaceCanvas: null,
                baseCanvas: null,
                panImage: null,
                snapCanvas: null,
                workHitCache: null,
                lastViewKey: undefined,
                settleTimer: 0
            });
            if (this.layer) {
                const ctx = planeMap.ctx;
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.clearRect(0, 0, w, h);
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                G.DeepMap!.drawTerrain(planeMap, ctx, !moving);
            } else {
                if (m.app.topic() === 'compo') planeMap.paperBatch = { items: [], scale: s, wash: 0 };
                planeMap.render();
            }
            this.surface!.setPaper(planeMap.paperBatch);
            // Keep a single grid-space copy for both terrain geometry and screen hit testing.
            const hits = planeMap.workHitCache;
            this.work = hits
                ? {
                      workPoints: hits.workPoints.map((p) => ({ ...p, x: r.left + p.x / s, y: r.top + p.y / s })),
                      workHits: hits.workHits.map((line) => ({
                          ...line,
                          pts: line.pts.map(([x, y]): Point => [r.left + x / s, r.top + y / s])
                      }))
                  }
                : null;
            this.sourceRect = r;
            this.sourceRev = m.baseRevision;
            this.sourceKey = this.textureKey;

            return cv;
        }
        // Reuse the cartographic export sampler: lake surfaces, imported survey heights,
        // shore displacement and close-range relief are identical to the map's own field.
        private detailStep(r: TerrainRect) {
            const w = r.right - r.left,
                h = r.bottom - r.top;
            return Math.max(Math.sqrt((w * h) / (this.compact ? 150000 : 390000)), Math.max(w, h) / 1024);
        }
        private queueDetail() {
            const r = this.sourceRect;
            if (!this.active || !r || this.settled || this.pendingDetail || this.detailTimer || this.m.zoomRel() < 4)
                return;
            const s = this.detailStep(r);
            if (s >= 1 || (this.local && s >= ((this.local.right - this.local.left) / this.local.w) * 0.72)) return;
            // Geometry is independent of tile arrivals. Keep the first scheduled
            // request until the camera actually moves.
            this.detailTimer = window.setTimeout(() => {
                this.detailTimer = 0;
                void this.refine(r, s);
            }, 80);
        }
        private async refine(r: TerrainRect, s: number) {
            const m = this.m;
            const ticket = this.epoch;
            this.pendingDetail = true;
            try {
                const req = {
                    w: Math.ceil((r.right - r.left) / s) + 2,
                    h: Math.ceil((r.bottom - r.top) / s) + 2,
                    s,
                    x0: r.left - s,
                    y0: r.top - s,
                    pad: 1,
                    topic: 'terrain',
                    aux: { lakes: true, depth: true }
                };
                const { data } = await m.app.call('exportHeight', { req });
                if (ticket !== this.epoch || !this.sourceRect) return;
                // Repainting a tile replaces the rectangle object. Compare the
                // sampled extent and resolution with the current mesh instead.
                const extent = {
                    left: req.x0,
                    top: req.y0,
                    right: req.x0 + s * req.w,
                    bottom: req.y0 + s * req.h
                };
                if (!covers(extent, this.sourceRect) || this.detailStep(this.sourceRect) < s * 0.72) return;
                const encoded = encodeElevation(data.height);
                this.peakHeight = Math.max(this.peakHeight, encoded.peak);
                this.local = {
                    ...extent,
                    w: req.w,
                    h: req.h,
                    pixels: encoded.pixels,
                    lake: data.lake
                };
                this.lastRenderSig = '';
                this.surface!.upload(this.local);
                if (this.cursor) m.app.onHover({ offsetX: this.cursor[0], offsetY: this.cursor[1] });
                m.drawDynamic();
            } catch (error) {
                if (ticket === this.epoch) console.warn('局部高程读取失败', error);
            } finally {
                if (ticket === this.epoch) {
                    this.pendingDetail = false;
                    if (this.sourceRect !== r) this.queueDetail();
                }
            }
        }
        draw() {
            const m = this.m;
            if (m.vw <= 0 || m.vh <= 0) return;
            if (this.layer) G.DeepMap!.syncTerrain();
            if (this.scene) {
                try {
                    this.scene.draw(this.camera(), [3, 6, 9, 12][m.app.season] || 3, Number(this.lift.value) / 100);
                    m.detail.cityRendered();
                    m.app.onViewChange();
                } catch (error) {
                    console.error('立体城景绘制失败', error);
                    m.detail.back();
                    m.app.toast('未能绘制城景，已返回三维地图。');
                }
                return;
            }
            if (m.waitingOverview) return;
            try {
                const c = (this.pose = this.camera());
                const key = [c.width, c.height, c.cx, c.cy, c.scale, c.sin, c.cos, c.tiltCos, c.lift].join('/');
                const changed = this.viewKey !== '' && key !== this.viewKey;
                this.viewKey = key;
                const b = (this.bounds = footprint(c, m.W, m.H));
                if (changed) {
                    clearTimeout(this.settled);
                    clearTimeout(this.detailTimer);
                    this.detailTimer = 0;
                    this.settled = window.setTimeout(() => {
                        this.settled = 0;
                        this.sourceRev = -1;
                        if (this.cursor) m.app.onHover({ offsetX: this.cursor[0], offsetY: this.cursor[1] });
                        m.drawDynamic();
                        m.scheduleFrame();
                    }, 135);
                }
                const moving = !!this.settled;
                const outside = !this.sourceRect || !covers(this.sourceRect, b, 5 / c.scale);
                const refresh =
                    !this.sourceRect ||
                    this.sourceKey !== this.textureKey ||
                    outside ||
                    (!moving && m.baseRevision !== this.sourceRev);
                const source = refresh ? this.texture(c, moving) : null;
                if (!this.sourceRect) return;
                if (this.local && !covers(this.local, this.sourceRect)) {
                    this.local = null;
                    this.surface!.upload(this.field);
                }
                if (source && !moving && !this.layer) this.queueDetail();
                const dark =
                    !!this.layer || ['night', 'blueprint'].includes(m.app.aux.style) || m.app.topic() === 'magic';
                this.glCanvas.classList.toggle('dark', dark);
                const region = this.reliefRegion;
                const reliefStyle = region === 'ground' && m.app.topic() === 'terrain';
                this.paper.parentElement!.hidden = !reliefStyle;
                const transport = this.layer ? null : this.transport();
                const personOpen = !!document.getElementById('personPanel') && !document.getElementById('personPanel')!.hidden;
                const milOpen = !!document.getElementById('milPanel') && !document.getElementById('milPanel')!.hidden;
                const hasDynamicOverlay =
                    !!this.layer ||
                    m.app.tool !== 'pan' ||
                    (m.app.toolBoxes?.()?.length ?? 0) > 0 ||
                    personOpen ||
                    milOpen;
                const renderSig = [
                    key,
                    m.cv.width,
                    m.cv.height,
                    m.app.topic(),
                    m.app.tool,
                    m.app.aux.style,
                    Number(!!m.app.aux.gray),
                    m.app.aux.humA,
                    Number(!!m.app.aux.labels),
                    Number(!!m.app.aux.borders),
                    this.sourceRev,
                    this.sourceKey,
                    Number(moving),
                    Number(this.lines.checked),
                    Number(reliefStyle && this.paper.checked),
                    Number(this.models.checked),
                    Number(this.structures.checked),
                    Number(dark),
                    region ?? '',
                    m.baseRevision,
                    m.dpr,
                    this.local ? `${this.local.left},${this.local.top},${this.local.w}` : '',
                    transport ? `${transport.level}:${transport.bridges.length}` : ''
                ].join('|');
                if (!source && !hasDynamicOverlay && renderSig === this.lastRenderSig) {
                    this.pointer();
                    return;
                }
                this.lastRenderSig = renderSig;
                this.surface!.paint(
                    source,
                    this.sourceRect!,
                    c,
                    this.lines.checked,
                    reliefStyle && this.paper.checked,
                    dark,
                    moving,
                    region
                );
                const ctx = m.ctx;
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.clearRect(0, 0, m.cv.width, m.cv.height);
                if (this.layer) {
                    ctx.save();
                    ctx.setTransform(m.dpr, 0, 0, m.dpr, 0, 0);
                    G.DeepMap!.drawLabels(m, ctx, (x, y) => this.project(x, y));
                    ctx.restore();
                    this.surface!.towns.draw(c, null, false);
                    m.app.onViewChange();
                    this.pointer();
                    return;
                }
                this.projectWorks();
                const copies: number[] = [];
                for (let k = Math.floor(b.left / m.W); k <= Math.floor(b.right / m.W); k++) copies.push(k);
                m.drawLabels(copies, m.zoomRel(), m.level());
                const spans: TerrainRoadBridge[] = [];
                const works = this.buildWorks(c, transport, spans, moving);
                if (transport) this.surface!.drawRoads(transport, c, this.sourceRect!, dark, spans);
                this.surface!.towns.draw(c, works, this.illustrated);
                m.app.onViewChange();
                this.pointer();
            } catch (error) {
                this.fail(error);
            }
        }
    }
    Object.assign(G, { TerrainView });
})(globalThis);
