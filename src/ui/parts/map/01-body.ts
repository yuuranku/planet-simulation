declare namespace MapView { let drawCurrentPaths: any; let drawWindArrows: any; let drawPressureMarks: any; let sampleCurve: any; let HER_COL: any; let HER_ICON: any; let herKey: any; let herSvg: any; let LEVELS: any; let levelOf: any; }
    'use strict';
    const SANS = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif', SERIFMap = '"Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "Noto Serif CJK SC", "SimSun", serif';
    let FONT: string = SERIFMap; // 默认注记用宋体，与界面的古籍风格一致；“现代”风格用黑体
    // 地图风格（矢量部分）：线条与注记统一换色（canvas 滤镜），古典与水墨用宋体
    const VSTYLE: Record<string, { filter: string; bg: string; coast?: string; font?: string; river?: string; political?: boolean }> = { default: { filter: 'none', bg: '#e8f3f7', coast: 'rgba(110,150,185,.2)' }, antique: { filter: 'sepia(0.85) saturate(1.15) brightness(0.92)', font: SERIFMap, bg: '#e8dcc0' }, modern: { filter: 'none', font: SANS, bg: '#f7f8f7', river: '#82afea', coast: 'rgba(116,159,209,.18)' },
        nautical: { filter: 'saturate(0.55) brightness(0.85)', font: SERIFMap, bg: '#f4f0e4' }, blueprint: { filter: 'grayscale(1) invert(1) brightness(1.6)', bg: '#0f2f5a' },
        ink: { filter: 'grayscale(1) contrast(1.25) brightness(0.8)', font: SERIFMap, bg: '#f2efe8' }, night: { filter: 'invert(0.9) hue-rotate(180deg) saturate(1.2)', bg: '#0b1422' },
        political: { filter: 'none', bg: '#cfe9f6', political: true } };
    G.MAP_STYLES = VSTYLE;
    // 屏幕尺度分级：与原版相同的阈值
    const LEVELS: readonly string[] = ['world', 'region', 'local', 'detail'];
    const AREA_MAJOR: Record<string, number> = { plain: 900, plateau: 450, basin: 40 }; // 全图即显示的大片地貌（半格数）
    const PHONE_W = (w: number) => w < 600;
    const touchDisplay = Boolean(G.AtlasViewport.constrained ?? G.AtlasViewport.android) || matchMedia('(hover: none), (pointer: coarse)').matches;
    const compactRaster = (width: number) => touchDisplay || width < 700;
    const cityIconBox = (x: number, y: number, r: number, port: boolean, hasHoly: boolean, hasWonderPip: boolean): [number, number, number, number] => [
        x - r - (hasHoly ? 9 : 1),
        y - r - (hasHoly || hasWonderPip ? 9 : 1),
        x + r + (hasWonderPip ? 8 : 1),
        y + r + 1 + (port ? 10 : 0)
    ];
    const levelOf = (ratio: number) => ratio < 2.5 ? 0 : ratio < 7 ? 1 : ratio < 18 ? 2 : 3;
    // CSS 像素。底图的起伏和设色越强，越需要一层很淡的衬线。
    const roadInk: [string, number, number, string, string][] = [
        ['local',    7,   .84, '#aa783e', '#edb455'],
        ['regional', 2.5, 1.42, '#cc6725', '#f59c32'],
        ['trunk',    2.5, 2.05, '#ad411a', '#ec731e']
    ];
    MapView.roadStrokes = (zr: number, light: boolean) => {
        const weight = Math.max(.74, Math.min(1.22, 1 + .14 * Math.log2(zr / 10)));
        const beds: { key: string; color: string; width: number; alpha: number; bed?: boolean }[] = [], lines: { key: string; color: string; width: number; alpha: number; bed?: boolean }[] = [];
        for (const [key, min, size, color, amber] of roadInk) {
            if (zr < min) continue;
            const width = size * weight * (light ? .82 : 1);
            const alpha = Math.min(1, .58 + 1.6 * (zr / min - 1));
            if (!light) beds.push({ key, bed: true, color: 'rgba(255,250,226,.62)', width: width + .96, alpha });
            lines.push({ key, color: light ? amber : color, width, alpha });
        }
        // 路口处先画所有衬线，避免干道的浅边把支路截断。
        return beds.concat(lines);
    };
    const bridgeVisible = (imp: number, lv: number) => [1, 2, 3][imp] <= lv;
    // 以国家为主题的人文专题：国名、省界、部族名属于专题本身；其余专题（文明、语言、宗教、人口……）只写自己的类别，国名要打开“国界与国名”才显示
    const POLITICAL_TOPIC: Record<string, number> = { country: 1, govern: 1, province: 1, heritage: 1 };
    G.POLITICAL_TOPIC = POLITICAL_TOPIC;
    function MapView(this: any, canvas: HTMLCanvasElement, app: any) {
        this.cv = canvas;
        this.ctx = canvas.getContext('2d');
        this.app = app;
        this.view = { s: 1, x: 0, y: 0 };
        this.dpr = 1;
        this.vw = 0;
        this.vh = 0;
        this.tex = null;
        this.texKey = '';
        this.texDataKey = '';
        this.surfaceEnabled = false;
        this.frame = null;
        this.frameTimer = 0;
        this.frameSeq = 0;
        this.tiles = new Map();
        this.inflight = new Map();
        this.queue = [];
        this.wantZ = 0;
        this.displayZ = 0;
        this.tileLimit = 0;
        this.tilePins = new Set();
        this.pendingLevels = new Map();
        this.tileDrawTimer = 0;
        this.lastTileDrawAt = 0;
        this.lastTileScheduleAt = 0;
        this.tileTimer = 0;
        this.settleTimer = 0;
        this.paths = null;
        this.fitted = false;
        this.detail = new G.MapDetail(this);
        this.terrain3d = new G.TerrainView(this, touchDisplay);
        this.bindInput();
    }
    const MP = MapView.prototype;
    MP.level = function (this: { zoomRel(): number }) { return levelOf(this.zoomRel()); };
    // 三个空间共用同一套行政区划笔触。传入已按当前视口裁剪过的路径。
    MP.strokeProvinces = function (c: CanvasRenderingContext2D, px: number, province?: Path2D, fief?: Path2D, special?: Path2D) {
        if (province) {
            c.setLineDash([3 * px, 2.5 * px]);
            c.strokeStyle = 'rgba(70,60,55,.42)';
            c.lineWidth = 0.8 * px;
            c.stroke(province);
        }
        if (fief) {
            // 国内封国/公国/大藩/军镇边界：加粗点划线，明显强于直辖行政省界
            c.setLineDash([6 * px, 2.5 * px, 1.5 * px, 2.5 * px]);
            c.strokeStyle = 'rgba(255,250,240,.35)';
            c.lineWidth = 1.9 * px;
            c.stroke(fief);
            c.strokeStyle = 'rgba(84,48,34,.68)';
            c.lineWidth = 1.15 * px;
            c.stroke(fief);
        }
        if (special) {
            // 教区/魔导学区/商港特色省界
            c.setLineDash([2 * px, 2.8 * px]);
            c.strokeStyle = 'rgba(88,68,128,.55)';
            c.lineWidth = 1.0 * px;
            c.stroke(special);
        }
        c.setLineDash([]);
    };
    function disposeRaster(img: { close?: () => void; width?: number; height?: number; surfaceMask?: { close?: () => void; width?: number; height?: number } } | null | undefined) {
        if (!img) return;
        const release = (s: { close?: () => void; width?: number; height?: number } | null | undefined) => {
            if (!s) return;
            if (typeof s.close === 'function') s.close();
            else if (typeof HTMLCanvasElement !== 'undefined' && s instanceof HTMLCanvasElement) s.width = s.height = 0;
        };
        release(img.surfaceMask);
        release(img);
    }
    function releaseOffscreenCanvas(cv: HTMLCanvasElement | null | undefined) {
        if (!cv) return;
        cv.width = 0;
        cv.height = 0;
    }
    MP.strokeCountries = function (c: CanvasRenderingContext2D, px: number, country: Path2D, frontier: Path2D, vassal?: Path2D, confederation?: Path2D, lv = 1) {
        // 远景清晰干净深炭灰细国界；中近景立体清晰
        const far = lv <= 0;
        c.strokeStyle = far ? 'rgba(255,255,255,.32)' : 'rgba(255,255,255,.46)';
        c.lineWidth = (far ? 1.2 : 1.6) * px;
        c.stroke(country);
        c.strokeStyle = far ? 'rgba(45,52,64,.60)' : 'rgba(38,45,58,.78)';
        c.lineWidth = (far ? 0.75 : 0.95) * px;
        c.stroke(country);
        if (vassal) {
            // 普通宗藩与联统边界：清晰可读的深炭灰短虚线 + 柔白衬底，一眼辨认附庸关系
            c.setLineDash([5 * px, 3.2 * px]);
            c.strokeStyle = far ? 'rgba(255,255,255,.32)' : 'rgba(255,255,255,.46)';
            c.lineWidth = (far ? 1.35 : 1.75) * px;
            c.stroke(vassal);
            c.strokeStyle = far ? 'rgba(54,60,74,.62)' : 'rgba(48,54,68,.76)';
            c.lineWidth = (far ? 0.78 : 0.98) * px;
            c.stroke(vassal);
            c.setLineDash([]);
        }
        if (confederation) {
            // 共主邦联范围：粗皇家钢蓝长虚线 + 柔白衬底（仅描于陆地外缘）
            c.setLineDash(far ? [7 * px, 4.5 * px] : [9.5 * px, 5.5 * px]);
            c.strokeStyle = 'rgba(255,255,255,.68)';
            c.lineWidth = (far ? 3.4 : 4.2) * px;
            c.stroke(confederation);
            c.strokeStyle = 'rgba(42,96,178,.88)';
            c.lineWidth = (far ? 2.1 : 2.6) * px;
            c.stroke(confederation);
            c.setLineDash([]);
        }
        c.setLineDash([3 * px, 2.5 * px]);
        c.strokeStyle = far ? 'rgba(72,78,90,.38)' : 'rgba(72,78,90,.52)';
        c.lineWidth = (far ? 0.55 : 0.7) * px;
        c.stroke(frontier);
        c.setLineDash([]);
    };
    // ---------- 视口裁剪的矢量路径 ----------
    // 全图矢量（河流、国界、道路……）按子路径包围盒分进 32×16 个桶。放大后只把视口附近的桶拼成一条路径来描：
    // 每条子路径整条保留，同一图层仍是一次描边（虚线相位、半透明叠加与原先一致），只是不再让光栅化处理视野外的成千上万段线。
    // 仍是 Path2D 子类：需要整幅路径的地方（球体纹理、缩略图）照常直接使用。
    interface MapSPathSub {
        pts: number[];
        closed: boolean;
        x0: number;
        y0: number;
        x1: number;
        y1: number;
    }
    interface MapSPathBin {
        p: Path2D;
        x0: number;
        y0: number;
        x1: number;
        y1: number;
    }
    interface MapSPathInstance extends Path2D {
        _view(x0: number, y0: number, x1: number, y1: number): Path2D;
    }
    const BIN_X = 32, BIN_Y = 16;
    let SPath: (new (W: number, H: number) => MapSPathInstance) | null = null;
    try {
        SPath = class extends Path2D {
            declare _W: number;
            declare _H: number;
            declare _subs: MapSPathSub[] | null;
            declare _cur: MapSPathSub | null;
            declare _bins: MapSPathBin[] | null;
            declare _views: MapSPathBin[];
            constructor(W: number, H: number) { super(); this._W = W; this._H = H; this._subs = []; this._cur = null; this._bins = null; this._views = []; }
            override moveTo(x: number, y: number): void { super.moveTo(x, y); if (this._bins)
                return; this._cur = { pts: [x, y], closed: false, x0: x, y0: y, x1: x, y1: y }; this._subs!.push(this._cur); }
            override lineTo(x: number, y: number): void { super.lineTo(x, y); const s = this._cur; if (!s || this._bins)
                return; s.pts.push(x, y); if (x < s.x0)
                s.x0 = x;
            else if (x > s.x1)
                s.x1 = x; if (y < s.y0)
                s.y0 = y;
            else if (y > s.y1)
                s.y1 = y; }
            override closePath(): void { super.closePath(); if (this._cur && !this._bins)
                this._cur.closed = true; }
            _finalize(): void {
                const bins = new Map<number, MapSPathBin>(), bw = this._W / BIN_X, bh = this._H / BIN_Y;
                for (const sp of this._subs || []) {
                    const bx = Math.floor((sp.x0 + sp.x1) / 2 / bw), by = Math.max(0, Math.min(BIN_Y - 1, Math.floor((sp.y0 + sp.y1) / 2 / bh))), key = by * 4096 + bx + 2048;
                    let b = bins.get(key);
                    if (!b)
                        bins.set(key, b = { p: new Path2D(), x0: sp.x0, y0: sp.y0, x1: sp.x1, y1: sp.y1 });
                    const a = sp.pts;
                    b.p.moveTo(a[0], a[1]);
                    for (let k = 2; k < a.length; k += 2)
                        b.p.lineTo(a[k], a[k + 1]);
                    if (sp.closed)
                        b.p.closePath();
                    if (sp.x0 < b.x0)
                        b.x0 = sp.x0;
                    if (sp.x1 > b.x1)
                        b.x1 = sp.x1;
                    if (sp.y0 < b.y0)
                        b.y0 = sp.y0;
                    if (sp.y1 > b.y1)
                        b.y1 = sp.y1;
                }
                this._bins = [...bins.values()];
                this._subs = null;
                this._cur = null;
            }
            // 当前副本的可见范围（格坐标）→ 视口附近子路径拼成的路径；视野占全图近半时直接用整幅
            _view(x0: number, y0: number, x1: number, y1: number): Path2D {
                if (x1 - x0 >= this._W * 0.45)
                    return this;
                if (!this._bins)
                    this._finalize();
                const mx = (x1 - x0) * 0.06, my = (y1 - y0) * 0.06;
                for (const v of this._views)
                    if (v.x0 <= x0 - mx && v.x1 >= x1 + mx && v.y0 <= y0 - my && v.y1 >= y1 + my)
                        return v.p;
                const px = (x1 - x0) * 0.35, py = (y1 - y0) * 0.35, w: MapSPathBin = { x0: x0 - px, y0: y0 - py, x1: x1 + px, y1: y1 + py, p: new Path2D() };
                for (const b of this._bins!)
                    if (b.x0 <= w.x1 && b.x1 >= w.x0 && b.y0 <= w.y1 && b.y1 >= w.y0)
                        w.p.addPath(b.p);
                this._views.unshift(w);
                if (this._views.length > 3)
                    this._views.pop();
                return w.p;
            }
        };
        new SPath(2, 1).moveTo(0, 0);
    }
    catch (_e: unknown) {
        SPath = null;
    }
    MP.newPath = function (this: any) { return SPath ? new SPath(this.W, this.H) : new Path2D(); };
    interface MapTileCoord {
        z: number;
        tx: number;
        ty: number;
        txm: number;
        d: number;
    }
    interface MapTileResource {
        width: number;
        height: number;
        close?: () => void;
    }
    interface MapTileEntry {
        img: (CanvasImageSource & MapTileResource) | null;
        mask?: (CanvasImageSource & MapTileResource) | null;
        id?: number;
        z?: number;
        txm?: number;
        ty?: number;
    }
    interface MapTileStripMsg {
        y?: number;
        h?: number;
        buf: Uint8Array | Uint8ClampedArray;
        mask?: Uint8Array | Uint8ClampedArray;
    }
    // 图块是 canvas，不是 ImageBitmap；仅删除 Map 项不会及时归还像素缓冲。
    function releaseTile(tile: MapTileEntry | undefined) {
        if (!tile) return;
        for (const cv of [tile.img, tile.mask]) {
            if (!cv) continue;
            if (cv.close) cv.close();
            else cv.width = cv.height = 0;
        }
    }
    MP.clearTiles = function (this: any) {
        if (!this.tiles) return;
        for (const tile of this.tiles.values()) releaseTile(tile);
        this.tiles.clear();
    };
    function cityKind(ct: Pick<TerrainSettlement, "capital" | "tier">) {
        if (ct.capital !== undefined) return 'capital';
        if (ct.tier === 'metropolis') return 'metro';
        return ct.tier === 'site' || ct.tier === 'city' ? ct.tier : 'town';
    }
    type MapWonderStamp = { base: string; proto?: string; glyph?: string; now: string; prestige: number };
    type MapNaturalStamp = { proto?: string; glyph?: string; col?: string; holyRel?: number };
    const wonderRadius = (w: { prestige: number }, lv: number) => w.prestige >= 86 ? (lv >= 1 ? 9 : 8) : (lv >= 1 ? 8 : 7);
    const naturalRadius = (n: { prestige: number }, lv: number) => n.prestige >= 88 ? (lv >= 1 ? 9 : 8) : (lv >= 1 ? 8 : 7);
    const byPrestige = (a: { prestige: number }, b: { prestige: number }) => (b.prestige || 0) - (a.prestige || 0);

    // One high-resolution sprite per appearance. Labels, selection and hit boxes
    // remain in screen coordinates. Unusual variants beyond the budget stay vector.
    class WorldSymbols {
        visuals?: {marker?:string; markerColor?:string};
        images: any;
        wonders: any;
        naturals: any;
        constructor(d: any) {
            this.images = new Map();
            this.visuals = d.modVisuals;
            this.wonders = (d.wonders || []).slice().sort(byPrestige);
            this.naturals = (d.naturals || []).slice().sort(byPrestige);
            for (const city of d.cities || []) {
                const kind = cityKind(city);
                this.city(null, 0, 0, kind, G.MapIcons.R0[kind], G.MapIcons.portOf(city) && kind !== 'site');
            }
            for (const level of [0, 1]) {
                for (const w of this.wonders) this.wonder(null, 0, 0, w, wonderRadius(w, level));
                for (const n of this.naturals) this.natural(null, 0, 0, n, naturalRadius(n, level));
            }
        }
        paint(ctx: any, x: any, y: any, key: any, draw: any) {
            let image = this.images.get(key);
            if (!image) {
                if (this.images.size >= 256) {
                    if (ctx) draw(ctx, x, y);
                    return;
                }
                image = document.createElement('canvas');
                image.width = image.height = 72;
                const g = image.getContext('2d');
                g.scale(2, 2);
                draw(g, 18, 18);
                this.images.set(key, image);
            }
            if (ctx) ctx.drawImage(image, x - 18, y - 18, 36, 36);
        }
        city(c: any, x: any, y: any, kind: any, r: any, port: any) {
            this.paint(c, x, y, 'city:' + kind + ':' + r + ':' + port,
                (g: CanvasRenderingContext2D, a: number, b: number) => {
                    const glyph = this.visuals?.marker;
                    if (!glyph || port || kind === 'site') return G.MapIcons.drawCity(g, a, b, kind, { r, port });
                    const size = r * 2 / 9;
                    g.fillStyle = this.visuals?.markerColor || '#173957';
                    for (let i=0; i<81; i++) if (glyph[i] === '1')
                        g.fillRect(a+(i%9-4.5)*size, b+(Math.floor(i/9)-4.5)*size, size+.06, size+.06);
                });
        }
        wonder(c: CanvasRenderingContext2D | null, x: number, y: number, w: MapWonderStamp, r: number) {
            const glyph = G.MapIcons.wonderGlyph(w);
            const key = ['wonder', glyph, w.now, w.prestige >= 85, r].join(':');
            this.paint(c, x, y, key, (g: CanvasRenderingContext2D, a: number, b: number) =>
                G.MapIcons.drawWonder(g, a, b, glyph, w.now, w.prestige, r));
        }
        natural(c: CanvasRenderingContext2D | null, x: number, y: number, n: MapNaturalStamp, r: number) {
            const glyph = G.MapIcons.naturalGlyph(n), color = n.col || '#2a7c6f', holy = (n.holyRel ?? -1) >= 0;
            this.paint(c, x, y, ['natural', glyph, color, holy, r].join(':'),
                (g: CanvasRenderingContext2D, a: number, b: number) => G.MapIcons.drawNatural(g, a, b, glyph, color, holy, r));
        }
    }
    MP.clearWorld = function (this: Record<string, unknown>) {
        const selfMap = this as {
            terrain3d?: { stop(): void };
            stopMotion(): void;
            clearMotionPreview?: () => void;
            detail?: { reset?: () => void };
            d: unknown;
            W: number;
            H: number;
            symbols: unknown;
            paths: unknown;
            pathSources: unknown;
            draftPaths: unknown;
            stillView: unknown;
            cityScore: unknown;
            stemCache: unknown;
            hits: unknown[];
            cityDots: unknown[];
            fortDots: unknown[];
            heritageDots: unknown[];
            wonderDots: unknown[];
            naturalDots: unknown[];
            workHitCache: unknown;
            previousOverview: { img?: { width: number; height: number; close?: () => void } } | null;
            overviewPreviews?: Map<string, HTMLCanvasElement>;
            waitingOverview: boolean;
            tex: { img?: { width: number; height: number; close?: () => void }; surfaceMask?: HTMLCanvasElement } | null;
            texKey: string;
            texDataKey: string;
            clearTiles?: () => void;
            cancelTiles?: () => void;
            panImage: HTMLCanvasElement | null;
            snapCanvas: HTMLCanvasElement | null;
            baseCanvas: HTMLCanvasElement | null;
            vectorCanvas: HTMLCanvasElement | null;
            vcv: HTMLCanvasElement | null;
            surfaceCanvas: HTMLCanvasElement | null;
            baseKey: string;
            gen: number;
            tileStore: unknown;
            ctx?: CanvasRenderingContext2D;
            cv?: HTMLCanvasElement;
        };
        selfMap.terrain3d?.stop();
        selfMap.stopMotion();
        selfMap.clearMotionPreview?.();
        selfMap.detail?.reset?.();
        G.CompoMap?.resetWorld?.();
        selfMap.d = null;
        selfMap.W = 0;
        selfMap.H = 0;
        selfMap.symbols = null;
        selfMap.paths = null;
        // 首帧的等高线与气压线可能仍未到达。连同复用条件一起清空，避免两次 undefined 跳过初始化。
        selfMap.pathSources = null;
        selfMap.draftPaths = null;
        selfMap.stillView = null;
        selfMap.cityScore = null;
        selfMap.stemCache = null;
        selfMap.hits = [];
        selfMap.cityDots = [];
        selfMap.fortDots = [];
        selfMap.heritageDots = [];
        selfMap.wonderDots = [];
        selfMap.naturalDots = [];
        selfMap.workHitCache = null;
        disposeRaster(selfMap.previousOverview?.img);
        selfMap.previousOverview = null;
        for (const canvas of selfMap.overviewPreviews?.values() || []) canvas.width = canvas.height = 0;
        selfMap.overviewPreviews = new Map();
        selfMap.waitingOverview = false;
        disposeRaster(selfMap.tex);
        selfMap.tex = null;
        selfMap.texKey = '';
        selfMap.texDataKey = '';
        selfMap.clearTiles?.();
        selfMap.cancelTiles?.();
        releaseOffscreenCanvas(selfMap.panImage);
        selfMap.panImage = null;
        releaseOffscreenCanvas(selfMap.snapCanvas);
        selfMap.snapCanvas = null;
        releaseOffscreenCanvas(selfMap.baseCanvas);
        selfMap.baseCanvas = null;
        releaseOffscreenCanvas(selfMap.vectorCanvas);
        selfMap.vectorCanvas = null;
        releaseOffscreenCanvas(selfMap.vcv);
        selfMap.vcv = null;
        releaseOffscreenCanvas(selfMap.surfaceCanvas);
        selfMap.surfaceCanvas = null;
        selfMap.baseKey = '';
        selfMap.gen = (selfMap.gen || 0) + 1;
        selfMap.tileStore = null;
        if (selfMap.ctx && selfMap.cv) {
            selfMap.ctx.setTransform(1, 0, 0, 1, 0, 0);
            selfMap.ctx.clearRect(0, 0, selfMap.cv.width, selfMap.cv.height);
        }
    };
    MP.setData = function (this: any, d: any, worldKey: string, deferRaster = false) {
        this.terrain3d?.stop();
        this.deferRaster = deferRaster;
        this.stopMotion();
        this.detail.reset();
        G.CompoMap?.resetWorld?.();
        this.stillView=null;
        disposeRaster(this.previousOverview?.img);
        this.previousOverview = null;
        for (const canvas of this.overviewPreviews?.values() || []) canvas.width = canvas.height = 0;
        this.overviewPreviews = new Map();
        this.waitingOverview = false;
        this.d = d;
        this.W = d.W;
        this.H = d.H;
        const warmed = G.PlayTrace?.begin('map.preloadSymbols');
        this.symbols = new WorldSymbols(d);
        warmed?.();
        this.cityScore = null;
        this.stemCache = null;
        this.lineWest = 0;
        this.lineEast = d.W;
        this.kmPerGrid = 2 * Math.PI * d.cfg.radius / d.W;
        this.buildPaths();
        disposeRaster(this.tex);
        this.tex = null;
        this.texKey = '';
        this.texDataKey = '';
        this.clearTiles();
        this.cancelTiles();
        releaseOffscreenCanvas(this.panImage);
        this.panImage = null;
        releaseOffscreenCanvas(this.snapCanvas);
        this.snapCanvas = null;
        releaseOffscreenCanvas(this.baseCanvas);
        this.baseCanvas = null;
        releaseOffscreenCanvas(this.vectorCanvas);
        this.vectorCanvas = null;
        releaseOffscreenCanvas(this.vcv);
        this.vcv = null;
        this.baseKey = '';
        if (this.surfaceCanvas) {
            if (this.surfaceEnabled) {
                this.surfaceCanvas.width = this.cv.width;
                this.surfaceCanvas.height = this.cv.height;
            } else {
                releaseOffscreenCanvas(this.surfaceCanvas);
                this.surfaceCanvas = null;
            }
        }
        this.surfaceRevision = (this.surfaceRevision || 0) + 1;
        this.gen = (this.gen || 0) + 1; // 世界代号：上一个世界还在路上的瓦片、纹理一律作废
        const generation = this.gen;
        this.tileStore = null;
        this.diskHits = 0;
        this.storeReady = G.TileStore?.forWorld(worldKey, d.W, d.H).then((store: unknown) => {
            if (this.gen === generation) this.tileStore = store;
        }).catch(() => {});
        if (this.vw > 0 && this.vh > 0) {
            this.fit();
            this.fitted = true;
        } else {
            this.fitted = false;
        }
        this.refreshRaster();
    };
    // Keep each polyline continuous on the cylinder, including its dash phase.
    // A viewport may see a copy even when the start of that line is a world away.
    MapView.traceLine = (path: any, pts: any, width: any, endpoint?: any) => {
        if (pts.length < 2)
            return;
        let x = pts[0];
        if (x < 0 || x >= width)
            x -= Math.floor(x / width) * width;
        let west: any = x, east: any = x;
        path.moveTo(x, pts[1]);
        for (let i: any = 2; i < pts.length + (endpoint ? 2 : 0); i += 2) {
            const next = i < pts.length ? pts[i] : endpoint[0];
            x = Math.abs(next - x) > width / 2 ? next + Math.round((x - next) / width) * width : next;
            path.lineTo(x, i < pts.length ? pts[i + 1] : endpoint[1]);
            if (x < west)
                west = x;
            if (x > east)
                east = x;
        }
        path.west = Math.min(path.west ?? west, west);
        path.east = Math.max(path.east ?? east, east);
    };
    MapView.lineCopies = (width: any, west: any, east: any, left: any, right: any) => {
        const first = Math.ceil((left - east) / width), last = Math.floor((right - west) / width);
        const copies: any = [];
        for (let k: any = first; k <= last; k++)
            copies.push(k);
        return copies;
    };
    MP.addLine = function (this: any, path: any, pts: any) {
        if (!pts.length)
            return;
        MapView.traceLine(path, pts, this.W);
        this.lineWest = Math.min(this.lineWest, path.west);
        this.lineEast = Math.max(this.lineEast, path.east);
    };
    MP.lineCopies = function (this: any, west: any = this.lineWest, east: any = this.lineEast) {
        const v = this.view;
        return MapView.lineCopies(this.W, west, east, (-v.x - 12) / v.s, (this.vw - v.x + 12) / v.s);
    };
    const toPath = (lines: any, mv: any) => {
        const path = mv.newPath();
        for (const line of lines)
            mv.addLine(path, line);
        return path;
    };
    MP.buildPaths = function (this: any) {
        const d = this.d;
        const previous = this.pathSources;
        const paths: any = { ...this.paths };
        // The worker publishes borders and contours after the initial road data.
        // Keep the exact same path objects (and their viewport bins) for unchanged inputs.
        if (!previous || previous.contours !== d.contours)
            paths.cont = this.contourPaths(d.contours);
        if (!previous || previous.plateSegs !== d.plateSegs)
            paths.plates = d.plateSegs.map((lines: any) => toPath(lines, this));
        if (!previous || previous.isobars !== d.isobars)
            paths.isobars = (d.isobars || []).map((s: any) => toPath(s.lines.map((l: any) => l.pts), this));
        if (!previous || previous.smallLakes !== d.smallLakes)
            paths.smallLakes = this.smallLakePaths(d.smallLakes);
        if (!previous || previous.rivers !== d.rivers || previous.regime !== d.geo?.rivers.regime || previous.works !== d.works || previous.qth !== d.qth)
            paths.rivers = {};
        if (!previous || previous.borders !== d.borders) {
            paths.borders = {};
            for (const k of ['country', 'vassal', 'confederation', 'frontier', 'province', 'provinceFief', 'provinceSpecial', 'claim', 'dejure', 'dejureEdge', 'dejureRoot'])
                paths.borders[k] = toPath(d.borders?.[k] || [], this);
        }
        if (!previous || previous.roads !== d.roads || previous.seaFlow !== d.seaFlow ||
            previous.bridges !== d.bridges || previous.roadLayers !== d.roadLayers)
            paths.roads = this.buildRoadPaths();
        this.paths = paths;
        const { contours, plateSegs, isobars, smallLakes, rivers, works, qth, borders, roads, seaFlow, bridges, roadLayers } = d;
        this.pathSources = { regime: d.geo?.rivers.regime, contours, plateSegs, isobars, smallLakes, rivers, works, qth, borders, roads, seaFlow, bridges, roadLayers };
    };
    MP.contourPaths = function (this: any, contours: any) {
        const cont: any = { land: new Path2D(), sea: this.newPath(), index: new Path2D(), fine: null, fineIndex: null };
        for (const c of contours || []) {
            const p = c.level <= 0 ? cont.sea : c.k % (G.Render?.CONTOUR_MAJOR || 4) === 0 ? cont.index : cont.land, a = c.pts;
            this.addLine(p, a);
        }
        return cont;
    };
    MP.buildRoadPaths = function (this: any) {
        const d = this.d, roads: any = {};
        for (const k of ['trunk', 'regional', 'local', 'sea', 'rail', 'seaTrunk', 'river', 'riverTrunk']) {
            const path = roads[k] = this.newPath();
            for (const line of d.roads[k] || [])
                this.addLine(path, line);
        }
        roads.seaMonsoon = toPath(d.seaFlow?.monsoon || [], this);
        roads.seaGyre = toPath(d.seaFlow?.gyre || [], this);
        this.fullRoadView = { lines: d.roads, paths: roads, bridges: d.bridges, level: -1 };
        this.roadViews = new Map();
        return roads;
    };
    MP.transportVisible = function (this: { app: { aux: { roads: boolean }; tab: string } }): boolean {
        return this.app.aux.roads && this.app.tab !== 'plates' && !G.Studio?.terrainDraft && !G.Studio?.roadDraft;
    };
    MP.roadView = function (this: any) {
        const zr = this.zoomRel(), layers: TerrainRoadLayer[] = this.d.roadLayers;
        if (zr >= 18 || !layers.length) return this.fullRoadView;
        const count = layers.filter(layer => layer.zoom <= zr).length;
        if (!this.roadViews.has(count)) {
            const active = layers.slice(0, count), lines: any = {}, paths: any = {};
            for (const grade of ['trunk', 'regional', 'local'] as const) {
                lines[grade] = active.flatMap(layer => layer[grade]);
                paths[grade] = toPath(lines[grade], this);
            }
            this.roadViews.set(count, { lines, paths, bridges: active.flatMap(layer => layer.bridges),
                level: count, cityRoads: active.at(-1)?.cityRoads });
        }
        return this.roadViews.get(count);
    };
    MP.smallLakePaths = function (this: any, smallLakes: any) {
        const sl: any = [this.newPath(), this.newPath()], SL = smallLakes || [];
        for (let k: any = 0; k < SL.length; k += 5) {
            const x = SL[k], y = SL[k + 1], r = SL[k + 2], sd = SL[k + 3], p = sl[SL[k + 4] === 1 ? 0 : 1];
            const n = 11, a0 = (sd % 628) / 100, ex = 0.65 + ((sd >> 3) % 70) / 100, rot = ((sd >> 6) % 314) / 100;
            for (let j: any = 0; j <= n; j++) {
                const a = j / n * Math.PI * 2, wob = 1 + 0.22 * Math.sin(a * 3 + a0) + 0.12 * Math.sin(a * 5 - a0 * 2), rx = Math.cos(a) * r * wob, ry = Math.sin(a) * r * wob * ex;
                const px = x + rx * Math.cos(rot) - ry * Math.sin(rot), py = y + rx * Math.sin(rot) + ry * Math.cos(rot);
                j ? p.lineTo(px, py) : p.moveTo(px, py);
            }
            p.closePath();
        }
        return sl;
    };
    MP.draftGeography = function (this: any) {
        const source = G.Studio?.terrainPreview;
        if (!source) {
            this.draftPaths = null;
            return null;
        }
        if (this.draftPaths?.key !== source.key)
            this.draftPaths = {
                key: source.key, source, sea: toPath(source.sea, this), smallLakes: this.smallLakePaths(source.smallLakes),
                rivers: {}, stems: new Map(), isobars: source.isobars.map((s: any) => toPath(s.lines.map((l: any) => l.pts), this))
            };
        return this.draftPaths;
    };
    // 河流：按原版制图分级（tier 0 世界 / 1 区域 / 2 地方 / 3 细部）与流量宽度分类分别成路径
    interface RiverGeometryMap {
        rivers: {pts: ArrayLike<number>; offs: ArrayLike<number>; tiers?: ArrayLike<number>; widths?: ArrayLike<number>};
        works?: readonly {proto: string; segs: readonly {terminals: readonly {river: number}[]}[]}[];
        qth: number;
        geo?: GeoDisplay;
    }
    interface RiverTierMap { cls: Path2D[]; dry: Path2D; special: Map<number,Path2D> }
    interface RiverPathsMap { cls: Path2D[]; dry: Path2D; byTier: RiverTierMap[]; measured: Map<number,Path2D> }
    interface RiverViewMap {
        app: {aux: {works: boolean}};
        d: RiverGeometryMap;
        newPath(): Path2D;
        paths: {rivers: Record<string, RiverPathsMap>};
        draftGeography(): {source: RiverGeometryMap; rivers: Record<string,RiverPathsMap>} | null;
    }
    MP.riverPaths = function (this: RiverViewMap, season: number | null, regime = false) {
        const withCanals = this.app.aux.works && !G.Timeline?.on;
        const key = (season == null ? 'ann' : 's' + season) + (withCanals ? '-canals' : '') + (regime ? '-regime' : '');
        const draft = this.draftGeography(), cache = draft?.rivers || this.paths.rivers;
        if (cache[key])
            return cache[key];
        const data = draft?.source || this.d;
        const { pts, offs, tiers, widths } = data.rivers, qth = data.qth;
        const measured = new Map<number, Path2D>();
        const np = () => this.newPath(), mk = (): RiverTierMap => ({ cls: [np(), np(), np(), np(), np()], dry: np(), special: new Map() });
        const byTier = [mk(), mk(), mk(), mk()], all = mk();
        const clsOf = (q: number) => { const r = q / qth; return r < 3 ? 0 : r < 10 ? 1 : r < 40 ? 2 : r < 150 ? 3 : 4; };
        // 运河与所接河流使用同一显示级别，缩小时也能看清两个入河口。
        const connected = new Set();
        if (withCanals) for (const work of data.works || []) {
            if (work.proto !== 'work-grand-canal') continue;
            for (const seg of work.segs) for (const end of seg.terminals) connected.add(end.river);
        }
        for (let r = 0; r < offs.length - 1; r++) {
            const T = byTier[connected.has(r) ? 0 : tiers ? Math.min(3, tiers[r]) : 3];
            const kind = data.geo?.rivers.regime[r] || 0;
            const thematic = kind === 5 || (regime && kind !== 0);
            // 沿用同一条显示折线及流量分级。定宽片段始终走 measured 原始路径。
            const reach = (cls: number, dry: boolean) => {
                if (!thematic) return dry ? T.dry : T.cls[cls];
                const code = kind * 5 + cls;
                const path = T.special.get(code);
                if (path) return path;
                const line = np();
                T.special.set(code, line);
                return line;
            };
            let prevC = -1, prevDry = false, prevMetres = 0;
            for (let k = offs[r]; k < offs[r + 1]; k++) {
                const x = pts[k * 7], y = pts[k * 7 + 1], qa = pts[k * 7 + 2], q = season == null ? qa : pts[k * 7 + 3 + season];
                const c = clsOf(season == null ? qa : Math.max(q, qth * 0.5)), isDry = season != null && q < qa * 0.25;
                if (k === offs[r]) {
                    prevC = c;
                    prevDry = isDry;
                    reach(c, isDry).moveTo(x, y);
                    (isDry ? all.dry : all.cls[c]).moveTo(x, y);
                    continue;
                }
                const px = pts[(k - 1) * 7], py = pts[(k - 1) * 7 + 1];
                const metres = widths?.[k - 1] || 0;
                if (metres) {
                    let path = measured.get(metres);
                    if (!path) measured.set(metres, path = np());
                    if (metres !== prevMetres) path.moveTo(px, py);
                    path.lineTo(x, y);
                    prevMetres = metres;
                    continue;
                }
                for (const S of [T, all]) {
                    const target = S === T ? reach(c, isDry) : isDry ? S.dry : S.cls[c];
                    if (prevMetres || c !== prevC || isDry !== prevDry)
                        target.moveTo(px, py);
                    target.lineTo(x, y);
                }
                prevC = c;
                prevDry = isDry;
                prevMetres = 0;
            }
        }
        return (cache[key] = { cls: all.cls, dry: all.dry, byTier, measured });
    };
    MP.strokeRegimeRivers = function (ctx: CanvasRenderingContext2D, tier: { special: Map<number, Path2D> },
        px: number, width: number, visiblePath: (path: Path2D) => Path2D = path => path): void {
        if (!tier.special.size) return;
        ctx.save();
        const sizes = [.55, .8, 1.15, 1.6, 2.3];
        for (const [code, path] of tier.special) {
            const kind = Math.floor(code / 5);
            ctx.strokeStyle = G.GeoAtlas.rivers[kind];
            ctx.lineWidth = Math.max(.9, sizes[code % 5] * width) * px;
            if (kind === 5) ctx.setLineDash([6 * px, 3 * px, px, 3 * px]);
            ctx.stroke(visiblePath(path));
            if (kind === 5) ctx.setLineDash([]);
        }
        ctx.restore();
    };
    MP.strokeMeasuredRivers = function (this: { kmPerGrid: number }, ctx: CanvasRenderingContext2D,
        rivers: Pick<RiverPathsMap, 'measured'>, scale: number, factor = 1, visiblePath: (path: Path2D) => Path2D = path => path) {
        for (const [metres, path] of rivers.measured) {
            ctx.lineWidth = G.Hydro.riverWidthPixels(metres, this.kmPerGrid * 1000 / scale) * factor / scale;
            ctx.stroke(visiblePath(path));
        }
    };
    // ---------- 视图 ----------
    // 改尺寸会清空画布：先把上一帧拷下来、立刻贴回新画布，新的一帧算好前也不会露出黑底。
    // 外壳开合抽屉时会先发来“右锚定”：画布左缘移动、右缘不动，镜头随之平移，地图在屏幕上纹丝不动。
    MP.resize = function (this: any) {
        const r = this.cv.getBoundingClientRect();
        if (!(r.width > 0 && r.height > 0 && Number.isFinite(r.width) && Number.isFinite(r.height))) {
            this.vw = 0;
            this.vh = 0;
            return;
        }
        const rawDpr = G.AtlasViewport.pixelRatio();
        const maxSide = 4096;
        const maxArea = touchDisplay ? 6_000_000 : 16_777_216;
        const dprCap = Math.min(rawDpr, maxSide / Math.max(1, r.width, r.height), Math.sqrt(maxArea / Math.max(1, r.width * r.height)));
        const dpr = Math.max(0.5, Number.isFinite(dprCap) && dprCap > 0 ? dprCap : 1);
        const w = Math.max(1, Math.min(maxSide, Math.round(r.width * dpr)));
        const h = Math.max(1, Math.min(maxSide, Math.round(r.height * dpr)));
        const oldW = this.vw, anchor = G.mapAnchor;
        if (w === this.cv.width && h === this.cv.height && dpr === this.dpr && r.width === this.vw && r.height === this.vh) {
            if (this.d && !this.fitted) {
                this.fit();
                this.fitted = true;
            }
            this.clamp();
            this.draw();
            this.scheduleFrame();
            return;
        }
        let snap: any = null;
        if (this.d && this.cv.width > 0 && this.cv.height > 0 && w > 0 && h > 0) {
            snap = this.snapCanvas || (this.snapCanvas = document.createElement('canvas'));
            if (snap.width !== this.cv.width || snap.height !== this.cv.height) {
                snap.width = this.cv.width;
                snap.height = this.cv.height;
            }
            const sc: any = snap.getContext('2d');
            if (sc) {
                sc.setTransform(1, 0, 0, 1, 0, 0);
                sc.clearRect(0, 0, snap.width, snap.height);
                sc.drawImage(this.cv, 0, 0);
            } else {
                snap = null;
            }
        }
        let dx: any = 0;
        if (anchor && anchor.until > performance.now() && Number.isFinite(oldW) && oldW > 0 && r.width !== oldW) {
            dx = r.width - oldW;
            G.mapAnchor = null;
        }
        this.dpr = dpr;
        this.vw = r.width;
        this.vh = r.height;
        this.cv.width = w;
        this.cv.height = h;
        if (dx && this.d)
            this.view.x += dx;
        if (snap) {
            const c = this.ctx, VS = VSTYLE[this.app.aux.style] || VSTYLE['default'];
            c.setTransform(1, 0, 0, 1, 0, 0);
            c.filter = 'none';
            c.globalAlpha = 1;
            c.fillStyle = this.app.topic() === 'magic' ? '#101523' : VS.bg;
            c.fillRect(0, 0, w, h);
            c.drawImage(snap, Math.round(dx * dpr), 0);
            releaseOffscreenCanvas(snap);
            this.snapCanvas = null;
        }
        if (this.d && !this.fitted) {
            this.fit();
            this.fitted = true;
        }
        this.clamp();
        this.draw();
        this.scheduleFrame();
    };
    MP.fitScale = function (this: any) { if (!this.d || this.vw <= 0 || this.vh <= 0)
        return 1; const f = Math.min(this.vw / this.W, this.vh / this.H); return this.vw < this.vh ? Math.max(f, this.vh / this.H * 0.62) : f; };
    MP.fit = function (this: any) { if (!this.d || this.vw <= 0 || this.vh <= 0)
        return; this.stopMotion(); this.detail.release(); if (this.terrain3d?.active) this.terrain3d.reset(); const s = this.fitScale(); this.view.s = s; this.view.x = (this.vw - this.W * s) / 2; this.view.y = (this.vh - this.H * s) / 2; };
    MP.minScale = function (this: any) { return this.fitScale() * 0.85; };
    MP.maxScale = function (this: { fitScale(): number; terrain3d?: { active: boolean } }) {
        return this.fitScale() * (this.terrain3d?.active ? 144 : 48);
    };
    MP.clamp = function (this: any) {
        if (!this.d)
            return;
        this.detail.constrain();
        const v = this.view, mh = this.H * v.s;
        if (mh <= this.vh)
            v.y = (this.vh - mh) / 2;
        else
            v.y = Math.min(0, Math.max(this.vh - mh, v.y));
    };
    MP.zoomRel = function (this: any) { return this.view.s / this.fitScale(); };
    MP.toGrid = function (this: any, sx: number, sy: number) {
        if (this.terrain3d?.active) return this.terrain3d.pick(sx, sy);
        return [(sx - this.view.x) / this.view.s, (sy - this.view.y) / this.view.s]; };
    MP.toScreen = function (this: any, gx: number, gy: number) {
        if (this.terrain3d?.active) return this.terrain3d.project(gx, gy);
        return [this.view.x + gx * this.view.s, this.view.y + gy * this.view.s]; };
    MP.clearMotionPreview = function (this: any) {
        this.stillView = null;
        this.motionFrame = false;
        this.lastViewKey = undefined;
        if (this.panImage) {
            releaseOffscreenCanvas(this.panImage);
            this.panImage = null;
        }
        if (this.settleTimer) {
            clearTimeout(this.settleTimer);
            this.settleTimer = 0;
        }
    };
    MP.setScaleAt = function (this: any, ns: number, sx: number, sy: number) {
        ns = this.detail.scale(ns, sx, sy);
        const [gx, gy] = this.toGrid(sx, sy);
        if (this.terrain3d?.active) this.terrain3d.place(gx, gy, sx, sy, ns);
        else Object.assign(this.view, { s: ns, x: sx - gx * ns, y: sy - gy * ns });
        this.clamp();
        this.draw();
    };
    // 动画缩放（三次缓出 280ms，与原版一致）
    MP.zoomAt = function (this: any, sx: number, sy: number, f: number, duration: number = 280) {
        if (this.detail.inTerrain) {
            this.terrain3d.scene?.zoomAt(sx, sy, f);
            return;
        }
        this.stopMotion();
        const s0 = this.view.s, s1 = this.detail.scale(s0 * f, sx, sy);
        if (s1 === s0)
            return;
        const lg = Math.log(s1 / s0), t0 = performance.now(), entry = this.detail.entry;
        // 3D 地形下锁定动画起点地理锚点，避免每帧重跑射线拾取在陡峭山脊处跳换命中点导致画面上下闪跳。
        const fixedAnchor = this.terrain3d?.active ? this.toGrid(sx, sy) : null;
        const step = (now: number) => {
            if (entry && entry !== this.detail.entry) { this.stopMotion(); return; }
            const p = duration > 0 ? Math.min(1, Math.max(0, now - t0) / duration) : 1, e = 1 - Math.pow(1 - p, 3), s = p === 1 ? s1 : s0 * Math.exp(lg * e);
            const [gx, gy] = (this.terrain3d?.active && fixedAnchor) ? fixedAnchor : this.toGrid(sx, sy);
            if (this.terrain3d?.active) this.terrain3d.place(gx, gy, sx, sy, s);
            else Object.assign(this.view, { s, x: sx - gx * s, y: sy - gy * s });
            this.clamp();
            if (p >= 1) {
                this.motion = 0;
                this.wheelGoal = null;
                this.clearMotionPreview();
            }
            this.draw();
            if (p < 1)
                this.motion = requestAnimationFrame(step);
            else
                this.scheduleFrame();
        };
        this.motion = requestAnimationFrame(step);
        return s1;
    };
    MP.stopMotion = function (this: any) {
        if (this.motion) cancelAnimationFrame(this.motion);
        if (this.wheelFrame) cancelAnimationFrame(this.wheelFrame);
        this.motion = this.wheelFrame = 0;
        this.wheelGoal = null;
        this.detail?.clearPendingReturnView?.();
    };
    // 可见区域的中心：右侧纸页、底部时间轴、左侧抽屉盖住的部分不算（每帧重算——纸页常在镜头起飞后才展开）
    const OCCLUDERS = '.tl-city,.tl-focus,.person-panel,#cityCard,#townBox,#timeline,#tlDrawer,#layerPanel,#infoPanel,#savedPanel,#stylePanel,#tipPanel,.mil-panel,#tlLegend:not(.min):has(.tl-pacts)';
    MP.focusCenter = function (this: any) {
        const cr = this.cv.getBoundingClientRect(), vw = this.vw, vh = this.vh;
        let l: any = 0, t: any = 0, r: any = vw, b: any = vh;
        for (const el of document.querySelectorAll(OCCLUDERS) as any) {
            if (el.hidden || !el.offsetParent && getComputedStyle(el).position !== 'fixed')
                continue;
            const q = el.getBoundingClientRect();
            if (q.width < 2 || q.height < 2)
                continue;
            const L = q.left - cr.left, T = q.top - cr.top, R = q.right - cr.left, B = q.bottom - cr.top;
            if (R < 0 || L > vw || B < 0 || T > vh)
                continue;
            if (el.id === 'tlLegend' && R < vw * .42)
                l = Math.max(l, R + 12);
            else if (el.id === 'tlFocus' && q.width > vw * .8 && B < vh * .45)
                t = Math.max(t, B + 8);
            else if (L > vw * 0.45 && q.height > vh * 0.25)
                r = Math.min(r, L - 12);
            else if (T > vh * 0.5 && q.width > vw * 0.35)
                b = Math.min(b, T - 12);
            else if (R < vw * 0.5 && q.height > vh * 0.3)
                l = Math.max(l, R + 12);
        }
        if (r - l < 220) {
            l = 0;
            r = vw;
        }
        if (b - t < 160) {
            t = 0;
            b = vh;
        }
        return [(l + r) / 2, (t + b) / 2];
    };
    // 镜头飞向某点：目标点在屏幕上沿直线滑向可见区域中心，同时按指数缩放——全程不会甩出画面、也不会先偏后回
    MP.flyTo = function (this: any, gx: any, gy: any, rel: any, onArrival: any) {
        this.detail.exit();
        this.app.onHover?.(null);
        this.stopMotion();
        if (!Number.isFinite(gx) || !Number.isFinite(gy) || !this.d)
            return;
        const v = this.view, s0 = v.s, s1 = Math.min(this.maxScale(), Math.max(this.minScale(), this.fitScale() * (rel || Math.max(3, this.zoomRel()))));
        const [fx0, fy0] = this.focusCenter();
        const is3d = !!this.terrain3d?.active;
        let [cx0, cy0] = this.toGrid(fx0, fy0);
        if (!Number.isFinite(cx0) || !Number.isFinite(cy0)) {
            cx0 = (this.vw / 2 - v.x) / Math.max(1e-6, v.s);
            cy0 = (this.vh / 2 - v.y) / Math.max(1e-6, v.s);
        }
        let tx: any = gx;
        while (tx - cx0 > this.W / 2)
            tx -= this.W;
        while (cx0 - tx > this.W / 2)
            tx += this.W;
        const [px0, py0] = is3d ? [fx0, fy0] : this.toScreen(tx, gy), t0 = performance.now(), dur = 720;
        const step = (now: number) => {
            const t = Math.min(1, Math.max(0, now - t0) / dur), e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
            const [fx, fy] = this.focusCenter(), s = t === 1 ? s1 : s0 * Math.pow(s1 / s0, e);
            if (this.terrain3d?.active) {
                // 3D 透视下直接在世界网格空间插值并将插值点对准视口焦点，避开背面/地平线上方 toScreen 投影奇点。
                const gxCur = cx0 + (tx - cx0) * e;
                const gyCur = cy0 + (gy - cy0) * e;
                this.terrain3d.place(gxCur, gyCur, fx, fy, s);
            }
            else {
                const sx = px0 + (fx - px0) * e, sy = py0 + (fy - py0) * e;
                Object.assign(v, { s, x: sx - tx * s, y: sy - gy * s });
            }
            this.clamp();
            if (t >= 1) {
                this.motion = 0;
                this.clearMotionPreview();
            }
            this.draw();
            if (t < 1)
                this.motion = requestAnimationFrame(step);
            else {
                this.scheduleFrame();
                onArrival?.();
            }
        };
        this.motion = requestAnimationFrame(step);
    };
    // ---------- 栅格 ----------
    MP.rasterTopic = function (this: any) {
        return G.Studio?.territoryDraft ? 'terrain' : this.app.topic();
    };
    interface RasterViewMap {
        gen?: number;
        surfaceEnabled: boolean;
        rasterTopic(): string;
        app: {
            aux: {
                naturals: boolean; elev: boolean; depth: boolean; lakes: boolean; snow: boolean; frost: boolean;
                landform: boolean; coast: boolean; nominal: boolean; style: string; gray: boolean; hum: string; humA: number;
            };
            topic(): string;
            geoView(topic: string): Omit<GeoRenderRequest, 'topic'>;
            tab: string;
            season: number;
            djRoot: boolean;
            data?: {geo: GeoDisplay; magic: object | null};
            magic?: {mode: string};
        };
    }
    MP.rasterKey = function (this: RasterViewMap) { const a = this.app, x = a.aux; return JSON.stringify([this.gen || 0, this.rasterTopic(), a.geoView(this.rasterTopic()), a.data?.geo?.rev, a.data?.geo?.geoV, a.topic() === 'magic' ? [a.magic?.mode, a.season] : 0, a.tab === 'season' && (this.rasterTopic() !== 'scurrent' || x.snow) ? a.season : 0, a.data?.magic && x.naturals, x.elev, x.depth, x.lakes, x.snow, x.frost, x.landform, x.coast, x.nominal, G.Render.analyticalTopics.has(this.rasterTopic()) ? 'thematic' : x.style, !!x.gray, !!this.surfaceEnabled, G.Studio?.terrainPreview?.key, a.topic() === 'compo' ? [x.hum, x.humA] : 0, !!a.djRoot]); };
    MP.setSurfaceMaskEnabled = function (this: any, enabled: boolean, refresh = true) {
        enabled = !!enabled;
        if (this.surfaceEnabled === enabled)
            return;
        this.surfaceEnabled = enabled;
        if (!enabled) {
            if (this.tex?.surfaceMask) {
                this.tex.surfaceMask.width = 0;
                this.tex.surfaceMask.height = 0;
                delete this.tex.surfaceMask;
            }
            if (this.surfaceCanvas) {
                this.surfaceCanvas.width = 0;
                this.surfaceCanvas.height = 0;
                this.surfaceCanvas = null;
            }
        }
        this.surfaceRevision = (this.surfaceRevision || 0) + 1;
        if (refresh) {
            this.refreshRaster();
            this.draw();
        }
    };
    // 概览始终覆盖整张星球。局部细节交给当前视口的瓦片处理。
    MP.overviewLayout = function (this: any) {
        const phone=compactRaster(this.vw);
        const base=Math.min(phone?1536:3072,Math.max(512,Math.ceil(this.W*this.fitScale()*this.dpr/64)*64));
        const w=Math.min(base,phone?512:this.rasterTopic()==='magic'?960:768);
        return {base,first:{w,h:w/2,x0:0,y0:0,s:this.W/w}};
    };
    MP.backdrop = function (this: any) {
        if (this.texDataKey===this.texKey || this.surfaceEnabled || G.Studio?.isOpen)
            return this.tex;
        return this.overviewPreviews?.get(this.texKey);
    };
    MP.retainPreview = function (this: any, key: string, image: HTMLCanvasElement) {
        const cache = this.overviewPreviews, budget = (compactRaster(this.vw) ? 12 : 40) * 1024 * 1024;
        cache.delete(key);
        cache.set(key, image);
        let bytes = 0;
        for (const item of cache.values()) bytes += item.width * item.height * 4;
        while (bytes > budget && cache.size > 1) {
            const oldest = cache.keys().next().value, item = cache.get(oldest);
            bytes -= item.width * item.height * 4;
            cache.delete(oldest);
            item.width = item.height = 0;
        }
    };
    MP.refreshRaster = async function (this: any) {
        if (this.deferRaster) return;
        if (!this.d)
            return;
        const key = this.rasterKey();
        if (key !== this.texKey) {
            this.texKey = key;
            this.waitingOverview = false;
            this.clearTiles();
            this.cancelTiles();
            if (this.textureRequest)
                this.app.cancelRender(this.textureRequest);
            this.textureRequest = null;
            const reuse = !this.surfaceEnabled && !G.Studio?.isOpen && !G.Studio?.terrainPreview;
            if (!reuse && this.previousOverview) {
              disposeRaster(this.previousOverview.img);
              this.previousOverview = null;
            }
            const layout = this.overviewLayout(), first = layout.first;
            this.fullOverviewWidth = reuse ? layout.base : 2048;
            const previews = this.overviewPreviews;
            const cached = reuse && previews.get(key);
            const install = (img: { close?: () => void; width?: number; height?: number; surfaceMask?: { close?: () => void; width?: number; height?: number } }) => {
              if (this.tex && this.tex !== img) {
                if (reuse && this.overviewReusable) {
                  disposeRaster(this.previousOverview?.img);
                  this.previousOverview = { key: this.texDataKey, img: this.tex };
                } else {
                  disposeRaster(this.tex);
                }
              }
              this.tex = img;
              this.texDataKey = key;
              this.waitingOverview = false;
              this.overviewReusable = reuse;
              this.draw();
              // 回切的旧整图可能比目标小，复用分支会在检查尺寸后调度。
              if (!reuse || this.textureRequest != null) this.updateTiles();
              G.Studio?.onMapDraw?.();
              this.app.onTexture?.(img, key);
            };
            if (reuse && this.previousOverview?.key === key) {
              const img = this.previousOverview.img;
              this.previousOverview = null;
              install(img);
              if (img.width >= layout.base * .96) {
                  this.updateTiles();
                  return;
              }
            }
            // A rapid A → B → A switch can return before B's overview arrives.
            if (reuse && this.tex && this.texDataKey === key && this.tex.width >= layout.base * .96) {
              this.draw();
              this.updateTiles();
              return;
            }
            if (cached) {
                previews.delete(key);
                previews.set(key, cached);
                this.draw();
            }
            this.waitingOverview = reuse && !cached && this.texDataKey !== key;
            const width = this.fullOverviewWidth;
            // 编辑也走可取消的分条渲染，但只安装完整分辨率的底图和遮罩。
            const opts = { w: width, h: width / 2, pad: 1, overview: true, surfaceMask: this.surfaceEnabled, terrainKey: G.Studio?.terrainPreview?.key,
                terrainBudget: (compactRaster(this.vw) ? 18 : 40) * 1024 * 1024,
                x0: 0, y0: 0, s: this.W / width, topic: this.rasterTopic(), ...this.app.geoView(this.rasterTopic()), season: this.app.season, aux: this.app.auxObj() };
            const slot = 'overview:' + opts.topic;
            const signature = (prefix: string) => JSON.stringify([prefix, this.app.earthGeography?.identity,
                key.slice(key.indexOf(',')), first.w, opts.aux?.dpr]);
            const present = (frame: { w: number; h: number; buf: Uint8ClampedArray<ArrayBuffer>; preview?: boolean }) => {
                const canvas = document.createElement('canvas');
                canvas.width = frame.w;
                canvas.height = frame.h;
                canvas.getContext('2d')!.putImageData(new ImageData(frame.buf, frame.w, frame.h), 0, 0);
                if (frame.preview) {
                    this.retainPreview(key, canvas);
                    this.waitingOverview = false;
                    this.draw();
                    // 磁盘预览可能先于渲染请求返回。请求登记后会统一调度一次。
                    if (this.textureRequest != null) this.updateTiles();
                } else {
                    install(canvas);
                }
            };
            // 只复用同世界同专题的底色。标签和三维地形始终按当前状态绘制，完整图继续在后台细化。
            if (this.waitingOverview && this.storeReady) {
                const ticket = this.overviewTicket = (this.overviewTicket || 0) + 1;
                const current = () => this.texKey === key && this.overviewTicket === ticket && this.overviewPreviews === previews;
                const read = async () => {
                    await this.storeReady;
                    const store = this.tileStore;
                    if (!current() || !store?.has(slot)) return;
                    const pixels = await store.read(slot, first.w * first.h * 4, signature(store.prefix));
                    if (pixels && current() && this.waitingOverview)
                        present({ ...first, buf: pixels, preview: true });
                };
                // 慢盘时并行请求首帧，磁盘与渲染器谁先返回就采用谁的预览。
                await Promise.race([read(), new Promise<void>(resolve => setTimeout(resolve, 240))]);
                if (!current()) return;
            }
            const receive = (frame: Parameters<typeof present>[0]) => {
                if (this.texKey !== key || this.textureRequest !== request.renderId) return;
                if (frame.preview && !this.waitingOverview) return;
                present(frame);
                const store = this.tileStore;
                if (frame.preview && store && frame.w === first.w && frame.h === first.h)
                    store.write(slot, frame.buf, signature(store.prefix));
            };
            let request: ReturnType<typeof this.app.render>;
            try {
                const firstFrame = this.waitingOverview ? first : null;
                request = this.app.render({ ...opts, firstFrame }, reuse ? receive : undefined);
            } catch (error) {
                if (this.texKey === key) {
                    this.waitingOverview = false;
                    if (!previews.has(key)) this.texKey = '';
                }
                console.warn(error);
                this.updateTiles();
                return;
            }
            this.textureRequest = request.renderId;
            const done = () => { if (this.textureRequest === request.renderId)
                this.textureRequest = null; };
            request.then((img: any) => {
                const current = this.textureRequest === request.renderId && this.texKey === key;
                done();
                if (reuse) return;
                if (!current) {
                    disposeRaster(img);
                    return;
                }
                install(img);
            }, (error: unknown) => {
                const current = this.textureRequest === request.renderId;
                done();
                if (current) {
                    this.waitingOverview = false;
                    if (this.texKey === key && !previews.has(key))
                        this.texKey = '';
                    else if (this.texKey === key)
                        this.updateTiles();
                    if (!(error instanceof Error && error.name === 'AbortError'))
                        console.warn(error);
                }
            });
        }
        this.updateTiles();
    };
    // ---------- 瓦片（类似谷歌/苹果地图的分块加载） ----------
    const TILE = 256;
    const MAX_TILE_Z = 10;
    const overviewCovers = (screenWidth: number, width: number) => screenWidth <= width * 1.04;
    MP.tileZoom = function (this: {
        d?: object; W: number; view: { s: number }; dpr: number; texDataKey?: string; texKey?: string;
        tex?: { width: number }; backdrop?(): { width: number } | undefined; fullOverviewWidth?: number;
        detail?: { active: boolean }; terrain3d?: { active: boolean };
    }): number {
        if (!this.d || !(this.W > 0))
            return 0;
        const screenWorldPx = this.view.s * this.dpr * this.W;
        const readyBase = this.texDataKey === this.texKey && this.tex
            ? this.tex.width
            : (this.backdrop?.()?.width || 0);
        const effectiveOverview = readyBase > 0 ? readyBase : (this.fullOverviewWidth || 2048);
        if (overviewCovers(screenWorldPx, effectiveOverview))
            return 0;
        const need = screenWorldPx / 2048;
        // 临界处仅容忍约 6% 轻微放大即切入下一级瓦片，避免卡在欠采样区间出现模糊海岸线与等高线。
        return Math.max(1, Math.min(this.detail?.active || this.terrain3d?.active ? MAX_TILE_Z : 7, Math.ceil(Math.log2(need) - 0.08)));
    };
    MP.tileGeom = function (this: any, z: number) { const g = (this.W / 2048) / Math.pow(2, z); return { g, span: TILE * g, nx: Math.ceil(this.W / (TILE * g)), ny: Math.ceil(this.H / (TILE * g)) }; };
    MP.visibleTiles = function (this: { view: { x: number; y: number; s: number }; tileGeom(z: number): { span: number; nx: number; ny: number }; dpr: number; vw: number; vh: number; H: number; terrain3d?: {active: boolean; bounds: TerrainRect} }, z: number, prioritize: boolean = true): MapTileCoord[] {
        const v = this.view;
        if (!(v.s > 0) || !Number.isFinite(v.s)) return [];
        const { span, nx, ny } = this.tileGeom(z);
        if (!(span > 0) || !Number.isFinite(span)) return [];
        const area = this.terrain3d?.active ? this.terrain3d.bounds : null;
        const gx0 = area?.left ?? -v.x / v.s, gx1 = area?.right ?? (this.vw - v.x) / v.s;
        const gy0 = area?.top ?? Math.max(0, -v.y / v.s), gy1 = area?.bottom ?? Math.min(this.H, (this.vh - v.y) / v.s);
        const out: MapTileCoord[] = [], cx = (gx0 + gx1) / 2, cy = (gy0 + gy1) / 2;
        let x0 = Math.floor(gx0 / span), x1 = Math.floor(gx1 / span);
        let y0 = Math.max(0, Math.floor(gy0 / span)), y1 = Math.min(ny - 1, Math.floor(gy1 / span));
        if (!area) {
            // 与 drawTiles 使用相同的像素边界。贴着画布外侧但不占一个像素的瓦片不应触发降级。
            const size = span * v.s, dpr = this.dpr;
            if (Math.round((v.x + (x0 + 1) * size) * dpr) <= 0) x0++;
            if (Math.round((v.x + x1 * size) * dpr) >= Math.round(this.vw * dpr)) x1--;
            if (Math.round((v.y + (y0 + 1) * size) * dpr) <= 0) y0++;
            if (Math.round((v.y + y1 * size) * dpr) >= Math.round(this.vh * dpr)) y1--;
        }
        for (let ty = y0; ty <= y1; ty++)
            for (let tx = x0; tx <= x1; tx++)
                out.push({ z, tx, ty, txm: ((tx % nx) + nx) % nx, d: Math.hypot((tx + 0.5) * span - cx, (ty + 0.5) * span - cy) });
        if (prioritize) out.sort((a, b) => a.d - b.d);
        return out;
    };
    MP.tileKey = function (this: any, z: number, txm: number, ty: number): string { return this.texKey + '|' + z + '|' + txm + '|' + ty; };
    MP.cappedTileZoom = function (this: any, rawZ?: number): number {
        let z = rawZ ?? this.tileZoom();
        if (!(z > 0)) return 0;
        const compact = compactRaster(this.vw);
        const limit = compact
            ? (G.AtlasViewport.android ? (this.surfaceEnabled ? 48 : 80) : (this.surfaceEnabled ? 96 : 160))
            : 512;
        const maxVisible = this.terrain3d?.active ? (compact ? 48 : 96) : compact || this.surfaceEnabled ? limit : 384;
        while (z > 0 && this.visibleTiles(z, false).length > maxVisible)
            z--;
        return z;
    };
    MP.scheduleFrame = function (this: any) {
        if (this.tileTimer) {
            clearTimeout(this.tileTimer);
            this.tileTimer = 0;
        }
        this.lastTileScheduleAt = performance.now();
        this.updateTiles();
    };
    MP.scheduleTiles = function (this: any, moving: boolean = false) {
        const now = performance.now();
        if (!moving) {
            this.scheduleFrame();
            return;
        }
        // 连续滚轮或拖拽期间按 140ms 节流推进瓦片预热，杜绝持续运动将瓦片请求无限饿死。
        if (now - (this.lastTileScheduleAt || 0) >= 140) {
            this.scheduleFrame();
        } else if (!this.tileTimer) {
            this.tileTimer = setTimeout(() => {
                this.tileTimer = 0;
                this.lastTileScheduleAt = performance.now();
                this.updateTiles();
            }, 90);
        }
    };
    MP.requestTileDraw = function (this: any, immediate: boolean = false) {
        const now = performance.now();
        const interval = this.terrain3d?.active ? 130 : 55;
        if (immediate || now - (this.lastTileDrawAt || 0) >= interval) {
            if (this.tileDrawTimer) {
                clearTimeout(this.tileDrawTimer);
                this.tileDrawTimer = 0;
            }
            this.lastTileDrawAt = now;
            this.draw();
            return;
        }
        if (!this.tileDrawTimer) {
            const wait = Math.max(16, interval - (now - (this.lastTileDrawAt || 0)));
            this.tileDrawTimer = setTimeout(() => {
                this.tileDrawTimer = 0;
                this.lastTileDrawAt = performance.now();
                this.draw();
            }, wait);
        }
    };
    MP.cancelTiles = function (this: any) {
        this.queue = [];
        this.displayZ = 0;
        this.tilePins = null;
        this.pendingLevels = null;
        if (this.tileTimer) {
            clearTimeout(this.tileTimer);
            this.tileTimer = 0;
        }
        if (this.tileDrawTimer) {
            clearTimeout(this.tileDrawTimer);
            this.tileDrawTimer = 0;
        }
        if (!this.inflight)
            return;
        for (const tile of this.inflight.values()) {
            if (tile.id != null) this.app.cancelRender(tile.id);
            releaseTile(tile);
        }
        this.inflight.clear();
    };
    MP.bestCachedAncestorZ = function (this: any, z: number, txm: number, ty: number): number {
        for (let az = z - 1; az >= 1; az--) {
            const shift = z - az;
            if ((TILE >> shift) < 2) continue;
            if (this.tiles.has(this.tileKey(az, txm >> shift, ty >> shift)))
                return az;
        }
        return 0;
    };
    MP.collectFallbackPins = function (this: any, z: number, missing: MapTileCoord[], pins: Set<string>) {
        if (!this.tiles || !this.tiles.size || !missing.length)
            return;
        const ny1 = z < MAX_TILE_Z ? this.tileGeom(z + 1).ny : 0;
        const ny2 = z + 1 < MAX_TILE_Z ? this.tileGeom(z + 2).ny : 0;
        for (const t of missing) {
            const az = this.bestCachedAncestorZ(z, t.txm, t.ty);
            if (az > 0) {
                const shift = z - az;
                pins.add(this.tileKey(az, t.txm >> shift, t.ty >> shift));
            }
            if (z >= MAX_TILE_Z) continue;
            for (let dy = 0; dy < 2; dy++) {
                const cy1 = (t.ty << 1) + dy;
                if (cy1 >= ny1) continue;
                for (let dx = 0; dx < 2; dx++) {
                    const cx1 = (t.txm << 1) + dx;
                    const k1 = this.tileKey(z + 1, cx1, cy1);
                    if (this.tiles.has(k1)) {
                        pins.add(k1);
                    } else if (z + 1 < MAX_TILE_Z) {
                        for (let dy2 = 0; dy2 < 2; dy2++) {
                            const cy2 = (cy1 << 1) + dy2;
                            if (cy2 >= ny2) continue;
                            for (let dx2 = 0; dx2 < 2; dx2++) {
                                const k2 = this.tileKey(z + 2, (cx1 << 1) + dx2, cy2);
                                if (this.tiles.has(k2)) pins.add(k2);
                            }
                        }
                    }
                }
            }
        }
    };
    MP.updateTiles = function (this: any) {
        if (this.deferRaster || this.detail.opaque || G.DeepMap?.opaque || !this.d || !this.texKey || this.waitingOverview)
            return;
        this.tiles ||= new Map();
        this.inflight ||= new Map();
        const compact = compactRaster(this.vw);
        const limit = compact
            ? (G.AtlasViewport.android ? (this.surfaceEnabled ? 48 : 80) : (this.surfaceEnabled ? 96 : 160))
            : 512;
        // 精绘中的整图已能覆盖当前视口时，避免预览刚出现就排满高优先级瓦片、反过来阻塞整图。
        // 仍以当前可见底图绘制。放大超出整图分辨率时立即按新视口调度。
        const refining = this.textureRequest != null && overviewCovers(this.view.s * this.dpr * this.W, this.fullOverviewWidth);
        let z = refining ? 0 : this.tileZoom();
        let want: MapTileCoord[] = z ? this.visibleTiles(z) : [];
        const maxVisible = this.terrain3d?.active ? (compact ? 48 : 96) : compact || this.surfaceEnabled ? limit : 384;
        while (want.length > maxVisible && z > 0) {
            z--;
            want = z ? this.visibleTiles(z) : [];
        }
        const previous = this.wantZ;
        this.wantZ = z;
        const keys = new Set<string>(want.map(t => this.tileKey(z, t.txm, t.ty)));
        const fallback = this.completeLevel(z);
        const missingWant = want.filter(t => !this.tiles.has(this.tileKey(z, t.txm, t.ty)));
        // 冷启动跨多层深放大时：先直取视野中心核心高清瓦片，再辅以少量中间桥梁层覆盖外围，最后向外铺满高清层。
        let preview: MapTileCoord[] = [];
        if (missingWant.length > 16 && z >= 3 && fallback < z - 2) {
            const bridgeZ = z - 2;
            const neededBridge = new Set<string>();
            for (const t of missingWant.slice(4)) {
                if (this.bestCachedAncestorZ(z, t.txm, t.ty) < bridgeZ)
                    neededBridge.add((t.txm >> 2) + ':' + (t.ty >> 2));
            }
            if (neededBridge.size) {
                preview = this.visibleTiles(bridgeZ).filter((bt: MapTileCoord) => neededBridge.has(bt.txm + ':' + bt.ty));
                for (const t of preview) keys.add(this.tileKey(t.z, t.txm, t.ty));
            }
        }
        const pins = new Set<string>(keys);
        if (fallback && fallback !== z) {
            for (const t of this.visibleTiles(fallback, false))
                pins.add(this.tileKey(fallback, t.txm, t.ty));
        }
        this.collectFallbackPins(z, missingWant, pins);
        let keptAncestors = 0;
        for (const [key, tile] of this.inflight as Map<string, MapTileEntry>) {
            if (keys.has(key))
                continue;
            const iz = tile.z || 0, ix = tile.txm ?? -1, iy = tile.ty ?? -1;
            const usefulAncestor = iz > 0 && iz < z && keptAncestors < 2 && (TILE >> (z - iz)) >= 2 &&
                missingWant.some(t => (t.txm >> (z - iz)) === ix && (t.ty >> (z - iz)) === iy &&
                    this.bestCachedAncestorZ(z, t.txm, t.ty) < iz);
            if (usefulAncestor) {
                keptAncestors++;
                pins.add(key);
                continue;
            }
            this.inflight.delete(key);
            if (tile.id != null) this.app.cancelRender(tile.id);
            releaseTile(tile);
        }
        this.tilePins = pins;
        this.tileLimit = Math.max(this.terrain3d?.active ? Math.min(limit, maxVisible * 2) : limit, pins.size);
        this.trimTiles();
        const ordered = preview.length
            ? missingWant.slice(0, 4).concat(preview, missingWant.slice(4))
            : missingWant;
        this.queue = ordered.filter(t => !this.tiles.has(this.tileKey(t.z, t.txm, t.ty)));
        this.pendingLevels = new Map<number, Set<string>>();
        for (const tile of this.queue) {
            if (!this.pendingLevels.has(tile.z)) this.pendingLevels.set(tile.z, new Set());
            this.pendingLevels.get(tile.z).add(this.tileKey(tile.z, tile.txm, tile.ty));
        }
        if (previous !== z) this.draw();
        this.pump();
    };
    MP.pump = function (this: any) {
        const maxInflight = (G.AtlasViewport.constrained ?? G.AtlasViewport.android) ? 2 : 4;
        while (this.inflight.size < maxInflight && this.queue.length) {
            const t: MapTileCoord = this.queue.shift(), key = this.tileKey(t.z, t.txm, t.ty);
            if (this.tiles.has(key) || this.inflight.has(key))
                continue;
            const { g, span } = this.tileGeom(t.z);
            const makeCanvas = () => { const cv = document.createElement('canvas'); cv.width = cv.height = TILE; return cv; };
            const imgCv = makeCanvas(), maskCv = this.surfaceEnabled ? makeCanvas() : null;
            const tile: MapTileEntry = { img: imgCv, mask: maskCv, z: t.z, txm: t.txm, ty: t.ty };
            const color = imgCv.getContext('2d')!, mask = maskCv ? maskCv.getContext('2d') : null;
            const store = !this.surfaceEnabled && !G.Studio?.isOpen && !G.Studio?.terrainPreview ? this.tileStore : null;
            // Replace only the session generation in rasterKey with the stable world digest.
            const diskKey = store && store.prefix + key.slice(key.indexOf(','));
            let pixels: Uint8ClampedArray;
            const onPixels = (m: MapTileStripMsg) => {
                const y = m.y || 0, rows = m.h || TILE;
                pixels.set(new Uint8ClampedArray(m.buf.buffer, m.buf.byteOffset, m.buf.byteLength), y * TILE * 4);
                if (m.mask && mask)
                    mask.putImageData(new ImageData(new Uint8ClampedArray(m.mask.buffer as ArrayBuffer, m.mask.byteOffset, m.mask.byteLength), TILE, rows), 0, y);
            };
            this.inflight.set(key, tile);
            const load = async (): Promise<Uint8ClampedArray | undefined> => {
                if (store?.has(diskKey)) {
                    const cached: Uint8ClampedArray | null = await store.read(diskKey);
                    if (this.inflight.get(key) !== tile) return undefined;
                    if (cached) {
                        this.diskHits++;
                        return cached;
                    }
                }
                pixels = new Uint8ClampedArray(TILE * TILE * 4);
                // Partial images are never presented, including when editing with a mask.
                const job = this.app.render({ w: TILE, h: TILE, pad: 1, surfaceMask: this.surfaceEnabled,
                    terrainKey: G.Studio?.terrainPreview?.key, x0: t.txm * span, y0: t.ty * span, s: g,
                    topic: this.rasterTopic(), ...this.app.geoView(this.rasterTopic()), season: this.app.season, aux: this.app.auxObj(), strips: 1, nativeBands: true }, onPixels);
                tile.id = job.renderId;
                await job;
                if (store && this.inflight.get(key) === tile) store.write(diskKey, pixels);
                return pixels;
            };
            load().then((data: Uint8ClampedArray | undefined) => {
                if (!data || this.inflight.get(key) !== tile)
                    return;
                color.putImageData(new ImageData(new Uint8ClampedArray(data.buffer as ArrayBuffer, data.byteOffset, data.byteLength), TILE, TILE), 0, 0);
                this.inflight.delete(key);
                this.tiles.set(key, tile);
                this.tilePins?.add(key);
                this.trimTiles();
                const pending: Set<string> | undefined = this.pendingLevels?.get(t.z);
                pending?.delete(key);
                const levelDone = !pending || pending.size === 0;
                this.requestTileDraw(levelDone || (!this.queue.length && !this.inflight.size));
                this.pump();
            }).catch((error: unknown) => {
                if (this.inflight.get(key) !== tile)
                    return;
                this.inflight.delete(key);
                releaseTile(tile);
                if (!(error instanceof Error && error.name === 'AbortError'))
                    console.warn(error);
                this.requestTileDraw(true);
                this.pump();
            });
        }
    };
    MP.trimTiles = function (this: any) {
        // The displayed fallback stays pinned until its replacement is ready.
        for (const key of this.tiles.keys()) {
            if (this.tiles.size <= this.tileLimit) break;
            if (!this.tilePins?.has(key)) {
                releaseTile(this.tiles.get(key));
                this.tiles.delete(key);
            }
        }
    };
    MP.completeLevel = function (this: any, target: number): number {
        for (let z = target; z > 0; z--) {
            const visible = this.visibleTiles(z, false);
            if (visible.length && visible.every((t: MapTileCoord) => this.tiles.has(this.tileKey(z, t.txm, t.ty))))
                return z;
        }
        return 0;
    };
    MP.drawTiles = function (this: any, c: CanvasRenderingContext2D, _ks: number[], surface: boolean = false) {
        if (!this.tiles || !this.tiles.size) {
            this.displayZ = 0;
            return;
        }
        const z = this.cappedTileZoom();
        if (!z) {
            this.displayZ = 0;
            return;
        }
        const { dpr, view } = this;
        const size = this.tileGeom(z).span * view.s;
        const snap = (val: number) => Math.round(val * dpr) / dpr;
        const imgOf = (entry: MapTileEntry | undefined) => entry ? (surface ? entry.mask : entry.img) : null;
        const visible = this.visibleTiles(z, false);
        const ny1 = z < MAX_TILE_Z ? this.tileGeom(z + 1).ny : 0;
        const ny2 = z + 1 < MAX_TILE_Z ? this.tileGeom(z + 2).ny : 0;
        let allExact = visible.length > 0;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        for (const t of visible) {
            const left = snap(view.x + t.tx * size);
            const top = snap(view.y + t.ty * size);
            const width = snap(view.x + (t.tx + 1) * size) - left;
            const height = snap(view.y + (t.ty + 1) * size) - top;
            if (width <= 0 || height <= 0) continue;
            const exact = imgOf(this.tiles.get(this.tileKey(z, t.txm, t.ty)));
            if (exact) {
                if (surface) c.clearRect(left, top, width, height);
                c.drawImage(exact, left, top, width, height);
                continue;
            }
            allExact = false;
            // 1) 向上回退到最近一代已缓存的祖先瓦片局部裁块垫底，平移与继续放大时绝不整屏退回 z=0 模糊底图。
            const az = this.bestCachedAncestorZ(z, t.txm, t.ty);
            if (az > 0) {
                const anc = imgOf(this.tiles.get(this.tileKey(az, t.txm >> (z - az), t.ty >> (z - az))));
                if (anc) {
                    const shift = z - az, sub = TILE >> shift, maskBits = (1 << shift) - 1;
                    const sx = (t.txm & maskBits) * sub, sy = (t.ty & maskBits) * sub;
                    if (surface) c.clearRect(left, top, width, height);
                    c.drawImage(anc, sx, sy, sub, sub, left, top, width, height);
                }
            }
            // 2) 向下复用已缓存的更高清子瓦片（z+1 / z+2），从放大状态缩小时全程保持锐利线条。
            if (z >= MAX_TILE_Z) continue;
            for (let dy = 0; dy < 2; dy++) {
                const cy1 = (t.ty << 1) + dy;
                if (cy1 >= ny1) continue;
                const qy0 = snap(view.y + (t.ty + dy * 0.5) * size);
                const qh = snap(view.y + (t.ty + (dy + 1) * 0.5) * size) - qy0;
                if (qh <= 0) continue;
                for (let dx = 0; dx < 2; dx++) {
                    const cx1 = (t.txm << 1) + dx;
                    const qx0 = snap(view.x + (t.tx + dx * 0.5) * size);
                    const qw = snap(view.x + (t.tx + (dx + 1) * 0.5) * size) - qx0;
                    if (qw <= 0) continue;
                    const child1 = imgOf(this.tiles.get(this.tileKey(z + 1, cx1, cy1)));
                    if (child1) {
                        if (surface) c.clearRect(qx0, qy0, qw, qh);
                        c.drawImage(child1, qx0, qy0, qw, qh);
                    } else if (z + 1 < MAX_TILE_Z) {
                        for (let dy2 = 0; dy2 < 2; dy2++) {
                            const cy2 = (cy1 << 1) + dy2;
                            if (cy2 >= ny2) continue;
                            const sy0 = snap(view.y + (t.ty + dy * 0.5 + dy2 * 0.25) * size);
                            const sh = snap(view.y + (t.ty + dy * 0.5 + (dy2 + 1) * 0.25) * size) - sy0;
                            if (sh <= 0) continue;
                            for (let dx2 = 0; dx2 < 2; dx2++) {
                                const child2 = imgOf(this.tiles.get(this.tileKey(z + 2, (cx1 << 1) + dx2, cy2)));
                                if (!child2) continue;
                                const sx0 = snap(view.x + (t.tx + dx * 0.5 + dx2 * 0.25) * size);
                                const sw = snap(view.x + (t.tx + dx * 0.5 + (dx2 + 1) * 0.25) * size) - sx0;
                                if (sw <= 0) continue;
                                if (surface) c.clearRect(sx0, sy0, sw, sh);
                                c.drawImage(child2, sx0, sy0, sw, sh);
                            }
                        }
                    }
                }
            }
        }
        this.displayZ = allExact ? z : this.completeLevel(z);
    };
    // ---------- 绘制 ----------
    // Ordinary changes invalidate the static frame. Moving people and event rings
    // reuse it at the exact same viewport size and device pixel ratio.
    MP.draw = function (this: any) { this.baseRevision = (this.baseRevision || 0) + 1; this.drawDynamic(); };
    MP.drawDynamic = function (this: any) {
        if (this.raf) return;
        this.raf = requestAnimationFrame(() => {
            this.raf = 0;
            const before = this.surfaceRevision;
            // 透视、对照继续显示地表，完全覆盖时省去整屏渲染与地表瓦片请求。
            this.detail.update();
            this.terrain3d?.available(!!this.d && (!this.detail.entry || this.detail.inTerrain) && !G.Studio?.isOpen && !G.Timeline?.on && document.getElementById('globeWrap')?.hidden !== false);
            if (this.terrain3d?.active) {
                this.terrain3d.draw();
                return;
            }
            if (!G.DeepMap?.opaque) {
                if (this.detail.opaque) this.app.onViewChange?.();
                else this.render();
                this.detail.paint();
            }
            G.DeepMap?.draw();
            if (G.DeepMap?.opaque) this.app.onViewChange?.();
            if (this.surfaceRevision !== before) G.Studio?.onMapDraw?.();
        });
    };
    MP.frameKey = function (this: any) {
        const v = this.view;
        const styleFilter = G.Render.analyticalTopics.has(this.app.topic())
            ? VSTYLE['default'].filter
            : (VSTYLE[this.app.aux.style] || VSTYLE['default']).filter;
        return [this.baseRevision || 0, this.cv.width, this.cv.height, this.dpr, v.x, v.y, v.s, styleFilter || 'none'].join(':');
    };
    MP.saveFrame = function (this: any, styled: any, key: any) {
        const copy = (name: any, source: any) => { const cv = this[name] || (this[name] = document.createElement('canvas')); if (cv.width !== this.cv.width || cv.height !== this.cv.height) {
            cv.width = this.cv.width;
            cv.height = this.cv.height;
        } const c: any = cv.getContext('2d'); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height); c.drawImage(source, 0, 0); };
        copy('baseCanvas', this.cv);
        if (styled)
            copy('vectorCanvas', this.vcv);
        this.baseKey = key;
    };
    MP.presentFrame = function (this: any, ks: any, style: any, restore: any) {
        const main = this.ctx, styled = style.filter !== 'none';
        main.setTransform(1, 0, 0, 1, 0, 0);
        main.filter = 'none';
        if (restore) {
            main.clearRect(0, 0, this.cv.width, this.cv.height);
            main.drawImage(this.baseCanvas, 0, 0);
        }
        let c: any = main;
        if (styled) {
            c = this.vcv.getContext('2d');
            if (restore) {
                c.setTransform(1, 0, 0, 1, 0, 0);
                c.clearRect(0, 0, this.vcv.width, this.vcv.height);
                c.drawImage(this.vectorCanvas, 0, 0);
            }
        }
        this.app.drawHistoryDynamic?.(c, this, ks);
        if (styled) {
            main.filter = style.filter;
            main.drawImage(this.vcv, 0, 0);
            main.filter = 'none';
        }
        if (!this.surfacePass && !G.Render.analyticalTopics.has(this.app.topic())) this.drawDecor(main, this.app.aux.style || 'default');
    };
    MP.copies = function (this: any) { const v = this.view, W = this.W * v.s, out: any = []; if (!(W >= this.W * this.minScale() * .99) || !isFinite(v.x))
        return [0]; const k0 = Math.floor(-v.x / W), k1 = Math.floor((this.vw - v.x) / W); for (let k: any = k0; k <= k1; k++)
        out.push(k); return out; };
    // The editor composites against the exact map texture and tile coast/lake alpha.
    MP.renderSurfaceMask = function (this: any, ks: any, moving: any) {
        const cv = this.surfaceCanvas || (this.surfaceCanvas = document.createElement('canvas'));
        if (cv.width !== this.cv.width || cv.height !== this.cv.height) {
            cv.width = this.cv.width;
            cv.height = this.cv.height;
        }
        const c: any = cv.getContext('2d'), v = this.view, dpr = this.dpr;
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, cv.width, cv.height);
        c.imageSmoothingEnabled = true;
        c.imageSmoothingQuality = moving ? 'low' : 'high';
        const base = this.tex?.surfaceMask;
        if (base)
            for (const k of ks) {
                c.setTransform(dpr, 0, 0, dpr, 0, 0);
                c.drawImage(base, v.x + k * this.W * v.s, v.y, this.W * v.s, this.H * v.s);
            }
        this.drawTiles(c, ks, true);
        const aux = this.app.aux, lv = levelOf(this.zoomRel());
        const smallLakes = this.draftGeography()?.smallLakes || this.paths?.smallLakes;
        if (aux.lakes !== false && lv >= 1 && this.app.tab !== 'plates' && smallLakes) {
            c.save();
            c.globalCompositeOperation = 'destination-out';
            c.fillStyle = '#fff';
            c.strokeStyle = '#fff';
            c.lineWidth = 1.2 / v.s;
            for (const k of ks) {
                c.setTransform(dpr * v.s, 0, 0, dpr * v.s, dpr * (v.x + k * this.W * v.s), dpr * v.y);
                for (const n of lv >= 2 ? [0, 1] : [0]) {
                    const P = smallLakes[n], p = P?._view ? P._view(-v.x / v.s - k * this.W, -v.y / v.s, (this.vw - v.x) / v.s - k * this.W, (this.vh - v.y) / v.s) : P;
                    if (p) {
                        c.stroke(p);
                        c.fill(p);
                    }
                }
            }
            c.restore();
        }
        this.surfaceRevision = (this.surfaceRevision || 0) + 1;
    };
    MP.drawSurfaceMask = function (this: any, ctx: CanvasRenderingContext2D, w: number, h: number) { if (!this.surfaceEnabled || !this.surfaceCanvas || !this.tex?.surfaceMask || this.texDataKey !== this.texKey)
        return false; ctx.drawImage(this.surfaceCanvas, 0, 0, w, h); return true; };
    MP.render = function (this: any) {
        let c: CanvasRenderingContext2D = this.ctx;
        const dpr = this.dpr, v = this.view, mainCtx = this.ctx;
        const VS = G.Render.analyticalTopics.has(this.app.topic()) ? VSTYLE['default'] : VSTYLE[this.app.aux.style] || VSTYLE['default'];
        FONT = VS.font || SERIFMap;
        // Keep the last complete screen until the selected topic has its own pixels.
        if (this.waitingOverview) return;
        // 镜头运动时只采一次静止画面（仅限移动端或重符号专题）。桌面端地形专题直接实时重绘清晰矢量与四叉树瓦片。
        const old = this.stillView, appTopic = this.app.topic();
        const allowPreview = !this.surfacePass && !this.detail.regionFade && !G.Studio?.isOpen && !this.surfaceEnabled && !this.app.aux.gray &&
            !G.DeepMap?.layer && (!this.app.tool || this.app.tool==='info') && !G.Timeline?.on &&
            (G.AtlasViewport.android || appTopic === 'magic' || appTopic === 'compo');
        if (allowPreview && old && old.key === this.texKey && old.d === this.d &&
            old.w === this.cv.width && old.h === this.cv.height && old.dpr===dpr &&
            (old.x!==v.x || old.y!==v.y || old.s!==v.s)) {
            const zoom=v.s/old.s, period=this.W*v.s;
            let dx = v.x-old.x*zoom;
            dx-=Math.round((dx+this.vw*(zoom-1)/2)/period)*period;
            const dy=v.y-old.y*zoom;
            if (zoom>.68 && zoom<1.55 && dx<this.vw*.78 && dy<this.vh*.78 &&
                dx+this.vw*zoom>this.vw*.22 && dy+this.vh*zoom>this.vh*.22) {
                const cv: HTMLCanvasElement = this.panImage ||= document.createElement('canvas');
                if (!old.captured) {
                    if (G.AtlasViewport.android) this.cancelTiles();
                    cv.width=old.w; cv.height=old.h;
                    cv.getContext('2d')!.drawImage(this.cv,0,0);
                    old.captured=true;
                }
                c.save();
                c.setTransform(dpr,0,0,dpr,0,0);
                c.imageSmoothingQuality='low';
                c.fillStyle=appTopic==='magic'?'#101523':VS.bg;
                c.fillRect(0,0,this.vw,this.vh);
                const base=this.backdrop();
                if(base)
                    for(const k of this.copies()) c.drawImage(base,v.x+k*period,v.y,period,this.H*v.s);
                // 原视图上下缘可能包含投影外的背景，不能盖住新露出的底图。
                c.beginPath();
                c.rect(0,v.y,this.vw,this.H*v.s);
                c.clip();
                c.drawImage(cv,dx,dy,this.vw*zoom,this.vh*zoom);
                c.restore();
                this.motionFrame=true;
                this.app.onViewChange?.();
                this.scheduleTiles(true);
                clearTimeout(this.settleTimer);
                this.settleTimer=setTimeout(()=>{
                    this.settleTimer=0;
                    this.stillView=null;
                    this.lastViewKey=undefined;
                    this.draw();
                    this.scheduleFrame();
                },110);
                return;
            }
        }
        this.stillView=null;
        const frameKey = this.frameKey();
        const wantStyled = VS.filter !== 'none';
        const cacheReady = !!(this.baseCanvas && this.baseCanvas.width === this.cv.width && this.baseCanvas.height === this.cv.height
            && (!wantStyled || (this.vcv && this.vcv.width === this.cv.width && this.vcv.height === this.cv.height
                && this.vectorCanvas && this.vectorCanvas.width === this.cv.width && this.vectorCanvas.height === this.cv.height)));
        if (this.d && this.baseKey === frameKey && cacheReady) {
            this.presentFrame(this.copies(), VS, true);
            return;
        }
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.filter = 'none';
        c.fillStyle = this.app.topic() === 'magic' ? '#101523' : VS.bg;
        c.fillRect(0, 0, this.cv.width, this.cv.height);
        if (!this.d)
            return;
        const ks = this.copies(), W = this.W, H = this.H, s = v.s;
        // 镜头移动中的帧用较快的插值缩放底图与瓦片；停下约 0.15 秒后按高质量重画一帧
        const viewKey = [this.cv.width, this.cv.height, v.x, v.y, v.s].join(':');
        const moving = this.lastViewKey !== undefined && viewKey !== this.lastViewKey;
        this.lastViewKey = viewKey;
        clearTimeout(this.settleTimer);
        if (moving) {
            this.motionFrame = true;
            this.settleTimer = setTimeout(() => {
                this.settleTimer = 0;
                if (this.motionFrame) {
                    this.motionFrame = false;
                    this.draw();
                    this.scheduleFrame();
                }
            }, 130);
        }
        else
            this.motionFrame = false;
        c.imageSmoothingEnabled = true;
        c.imageSmoothingQuality = moving ? 'low' : 'high';
        const overview = this.backdrop();
        if (overview)
            for (const k of ks) {
                c.setTransform(dpr, 0, 0, dpr, 0, 0);
                c.drawImage(overview, v.x + k * W * s, v.y, W * s, H * s);
            }
        this.drawTiles(c, ks);
        if (this.surfaceEnabled)
            this.renderSurfaceMask(ks, moving);
        else if (!this.surfacePass && Object.hasOwn(this, 'surfaceCanvas') && this.surfaceCanvas) {
            releaseOffscreenCanvas(this.surfaceCanvas);
            this.surfaceCanvas = null;
        }
        if (this.app.drawHistory)
            this.app.drawHistory(c, this, this.lineCopies()); // 历史时间线：区块着色（在河流、海岸等矢量层之下）
        // 风格滤镜：矢量层先画到离屏图层，最后整体套一次滤镜合成（避免逐个绘制调用加滤镜）
        let styled = wantStyled;
        if (styled) {
            if (!this.vcv) {
                this.vcv = document.createElement('canvas');
            }
            if (this.vcv.width !== this.cv.width || this.vcv.height !== this.cv.height) {
                this.vcv.width = this.cv.width;
                this.vcv.height = this.cv.height;
            }
            const vctx = this.vcv.getContext('2d');
            if (vctx) {
                c = vctx;
                c.setTransform(1, 0, 0, 1, 0, 0);
                c.clearRect(0, 0, this.vcv.width, this.vcv.height);
                this.ctx = c;
            } else {
                styled = false;
            }
        } else if (!this.surfacePass) {
            if (Object.hasOwn(this, 'vcv') && this.vcv) {
                releaseOffscreenCanvas(this.vcv);
                this.vcv = null;
            }
            if (Object.hasOwn(this, 'vectorCanvas') && this.vectorCanvas) {
                releaseOffscreenCanvas(this.vectorCanvas);
                this.vectorCanvas = null;
            }
        }
        try {
        const app = this.app, aux = app.aux, tab = app.tab, zr = this.zoomRel(), lv = levelOf(zr), topic = app.topic(), px = 1 / s, d = this.d, terrainDraft = G.Studio?.terrainDraft;
        let curK = 0; // 当前世界副本：V(path) 取该副本视口附近的子路径
        const V = (P: Path2D & Partial<MapSPathInstance>) => P && P._view ? P._view(-v.x / s - curK * W, -v.y / s, (this.vw - v.x) / s - curK * W, (this.vh - v.y) / s) : P;
        const lineCopies = this.lineCopies();
        const each = (fn: (k: number) => void) => { for (const k of lineCopies) {
            curK = k;
            c.setTransform(dpr * s, 0, 0, dpr * s, dpr * (v.x + k * W * s), dpr * v.y);
            fn(k);
        } };
        c.lineJoin = 'round';
        c.lineCap = 'round';
        const historical = !!G.Timeline?.on;
        const POL = !!VS.political && !historical; // 政区图：不画陆地等高线，始终显示国界与经纬网
        const draftGeo = this.draftGeography(), smallLakes = draftGeo?.smallLakes || this.paths.smallLakes;
        if (aux.coast && !POL && topic !== 'compo' && !G.Render.analyticalTopics.has(topic))
            each(() => {
                c.strokeStyle = VS.coast || 'rgba(110,150,185,.3)';
                c.lineWidth = 0.7 * px;
                c.stroke(V(draftGeo?.sea || this.paths.cont.sea));
                // 陆地 35 层等高线改在栅格里按设色地表逐像素描出（core/render.js），与海岸线、色带同源，不再在此叠矢量线
            });
        // 城市建成区（新城市生成器）：在原位绘制建成区、街区、干道、城墙
        // 小型湖泊：区域级起显示较大的，地方级起显示全部（全图不画，节省绘制）
        const compo = topic === 'compo', ovT: any = compo && aux.humA > 0.04 ? aux.hum : null; // 综合地图：叠了哪张人文图
        if (aux.lakes !== false && lv >= 1 && tab !== 'plates')
            each(() => {
                c.fillStyle = compo ? '#cec5b5' : '#a9d2e6';
                c.strokeStyle = compo ? 'rgba(110,89,57,.85)' : 'rgba(72,122,160,.55)';
                c.lineWidth = 1.2 * px;
                const ks: any = lv >= 2 ? [0, 1] : [0];
                for (const k of ks)
                    c.stroke(V(smallLakes[k]));
                for (const k of ks)
                    c.fill(V(smallLakes[k]));
            }); // 先描边后填色：相邻小湖融为一体，不出现内部轮廓
        if (compo && G.CompoMap)
            G.CompoMap.draw(this, c, app); // 山、林、草、沙符号：在河流与交通之下
        // 1.6.6 重大工程融合绘制辅助：按原版地图图层顺序分 4 层自然嵌入（运河→河流后、长城→界线后、驰道/铁路→路网后、点标→符号层）
        const isPoiTopic = tab === 'human' && (topic === 'poi' || topic === 'heritage');
        const pf = app.poiFilter || { wonders: 1, works: 1, naturals: 1, heritage: 1, status: 'all' };
        const showWorksLayer = !terrainDraft && !(G.Timeline && G.Timeline.on) && tab !== 'plates' && d.works && d.works.length && (isPoiTopic ? pf.works !== 0 : !!aux.works);
        const riverCol = compo ? '#4d7590' : ((VSTYLE[aux.style] || VSTYLE['default']).river || '#4b8fc6');
        const workView: any = showWorksLayer && G.PoiRender ? { W, vx: v.x, vy: v.y, s, vw: this.vw, vh: this.vh, lv, zr, copies: lineCopies } : null;
        const workBaseOpts: any = workView ? {
            detailed: isPoiTopic,
            catFilter: isPoiTopic ? (app.workCat || null) : null,
            onlyAlive: isPoiTopic && pf.status === 'alive',
            compo,
            riverColor: riverCol
        } : null;
        const workCache: any = workView ? { workHits: [], workPoints: [] } : null;
        const drawWorkLayer = (layers: string[]) => {
            if (!workView) return;
            c.setTransform(dpr, 0, 0, dpr, 0, 0);
            const res = G.PoiRender.drawWorks(c, workView, d.works, { ...workBaseOpts, layers });
            if (res.workHits.length) workCache.workHits.push(...res.workHits);
            if (res.workPoints.length) workCache.workPoints.push(...res.workPoints);
        };
        // 河流
        const seasonal = tab === 'season' && app.sx.srivers;
        if ((aux.rivers || seasonal) && !G.Studio?.replacesMapRivers) {
            const rp: RiverPathsMap = this.riverPaths(seasonal ? app.season : null, topic === 'basin' && app.basinMode === 'regime'), wf = Math.min(2.4, 0.85 + 0.35 * Math.log2(Math.max(1, zr)));
            // 视觉层次：全图只显示世界级干流；放大逐级显示区域、地方、细部支流（细一级的河更细更淡）
            const print = this.illustrated && !historical;
            const widths = print ? [.65, .9, 1.24, 1.78, 2.45] : [.55, .8, 1.15, 1.6, 2.3];
            const tierMax = Math.min(3, lv);
            const scale = print ? Math.min(1.85, wf) : wf * (lv === 0 ? 1.3 : 1) * (historical ? .76 : compo ? .7 : 1);
            const riverWidth = (i: number) => Math.max(lv === 0 ? .9 : .5, widths[i] * scale) * px;
            each(() => {
                for (let t = tierMax; t >= 0; t--) {
                    const T = rp.byTier[t], fade = t < tierMax ? 1 : lv === 0 ? 1 : 0.8;
                    const RC = compo ? '#4d7590' : (VSTYLE[this.app.aux.style] || VSTYLE['default']).river;
                    c.strokeStyle = historical ? (fade < 1 ? 'rgba(78,129,154,.53)' : 'rgba(69,122,152,.73)') : RC ? (fade < 1 ? RC + 'd9' : RC) : fade < 1 ? 'rgba(75,143,198,.85)' : '#4b8fc6';
                    // Keep the original terrain RGB under the 3D rivers. The shader
                    // uses inverse alpha for channel coverage, including subpixel banks.
                    if (print) {
                        c.save();
                        c.globalCompositeOperation = 'destination-out';
                        c.strokeStyle = 'rgba(0,0,0,.8)';
                        c.globalAlpha = fade;
                    }
                    else if (compo) {
                        c.save();
                        c.translate(0.8 * px, 0.9 * px);
                        c.strokeStyle = 'rgba(244,237,224,.8)';
                        for (let i = 0; i < widths.length; i++) {
                            c.lineWidth = Math.max(lv === 0 ? 0.8 : 0.6, widths[i] * wf * 0.75) * px;
                            c.stroke(V(T.cls[i]));
                        }
                        c.restore();
                        c.strokeStyle = fade < 1 ? 'rgba(77,117,144,.85)' : '#4d7590';
                    } // 压印高光
                    for (let i = 0; i < widths.length; i++) {
                        c.lineWidth = riverWidth(i);
                        c.stroke(V(T.cls[i]));
                    }
                    if (print) {
                        if (t === 0) this.strokeMeasuredRivers(c, rp, s, 1, V);
                        c.restore();
                    }
                    this.strokeRegimeRivers(c, T, px, wf * (compo ? .76 : 1), V);
                    if (seasonal) {
                        c.setLineDash([2 * px, 2.5 * px]);
                        c.strokeStyle = 'rgba(75,143,198,.7)';
                        c.lineWidth = 0.7 * wf * px;
                        c.stroke(V(T.dry));
                        c.setLineDash([]);
                    }
                }
                if (!print) {
                    c.strokeStyle = compo ? '#4d7590' : (VSTYLE[this.app.aux.style] || VSTYLE['default']).river || '#4b8fc6';
                    this.strokeMeasuredRivers(c, rp, s, 1, V);
                }
            });
        }
        // 运河紧随原版河流层绘制，色宽同源、自然位于边界与桥梁之下
        drawWorkLayer(['canal']);
        // 边界（矢量）：省界 < 名义宣称 < 部族边疆 < 国界
        const human = tab === 'human' || !!ovT, bTopic = ovT || topic, polTopic = human && POLITICAL_TOPIC[bTopic], showStates = !historical && (topic === 'trade' || topic === 'resources' || aux.borders || polTopic || (human && bTopic === 'system') || POL);
        if (tab !== 'plates' && tab !== 'season' && !terrainDraft && !G.Studio?.politicalDraft)
            each(() => {
                if (polTopic && (bTopic === 'province' || (lv >= 2 && !compo))) {
                    this.strokeProvinces(c, px, V(this.paths.borders.province), this.paths.borders.provinceFief ? V(this.paths.borders.provinceFief) : undefined, this.paths.borders.provinceSpecial ? V(this.paths.borders.provinceSpecial) : undefined);
                } else if (polTopic && bTopic === 'country' && lv === 1 && !compo && this.paths.borders.provinceFief) {
                    // 国家图层中景即显现国内封国/公国/大藩点划线边界
                    this.strokeProvinces(c, px, undefined, V(this.paths.borders.provinceFief), undefined);
                }
                if (human && bTopic === 'dejure') { // 法理疆域：头衔之间是深色实线，法理与无法理之地之间是细虚线
                    const DB = this.app.djRoot && this.paths.borders.dejureRoot ? this.paths.borders.dejureRoot : this.paths.borders.dejure;
                    if (this.app.djRoot) {
                        c.setLineDash([2.5 * px, 2 * px]);
                        c.strokeStyle = 'rgba(64,48,40,.38)';
                        c.lineWidth = 0.8 * px;
                        c.stroke(V(this.paths.borders.dejure));
                        c.setLineDash([]);
                    } // 按法统看：法统内部各帝国之间是淡虚线
                    c.strokeStyle = 'rgba(255,255,255,.55)';
                    c.lineWidth = 2.6 * px;
                    c.stroke(V(DB));
                    c.strokeStyle = 'rgba(64,48,40,.82)';
                    c.lineWidth = 1.15 * px;
                    c.stroke(V(DB));
                    c.setLineDash([2 * px, 2.5 * px]);
                    c.strokeStyle = 'rgba(96,80,70,.6)';
                    c.lineWidth = 0.9 * px;
                    c.stroke(V(this.paths.borders.dejureEdge));
                    c.setLineDash([]);
                }
                if (aux.nominal) {
                    c.setLineDash([6 * px, 4 * px]);
                    c.strokeStyle = 'rgba(150,70,60,.6)';
                    c.lineWidth = 1.1 * px;
                    c.stroke(V(this.paths.borders.claim));
                    c.setLineDash([]);
                }
                if (showStates && (POL || topic === 'trade' || topic === 'resources')) { // 政区/贸易/资源图：温润暖褐细国界，宗藩虚线，邦联蓝色粗虚线外框，部族边疆细虚线
                    this.strokeCountries(c, px, V(this.paths.borders.country), V(this.paths.borders.frontier), this.paths.borders.vassal ? V(this.paths.borders.vassal) : undefined, this.paths.borders.confederation ? V(this.paths.borders.confederation) : undefined, lv);
                }
                else if (showStates && compo) { // 综合地图：棕墨细国界，外侧一道淡淡的纸色，像旧地图集上手描的界线
                    c.strokeStyle = 'rgba(240,232,212,.45)';
                    c.lineWidth = 2.4 * px;
                    c.stroke(V(this.paths.borders.country));
                    c.strokeStyle = 'rgba(84,54,34,.9)';
                    c.lineWidth = 1.15 * px;
                    c.stroke(V(this.paths.borders.country));
                    if (this.paths.borders.vassal) {
                        c.setLineDash([6 * px, 3.5 * px]);
                        c.strokeStyle = 'rgba(240,232,212,.38)';
                        c.lineWidth = 2 * px;
                        c.stroke(V(this.paths.borders.vassal));
                        c.strokeStyle = 'rgba(92,58,42,.82)';
                        c.lineWidth = 1.0 * px;
                        c.stroke(V(this.paths.borders.vassal));
                        c.setLineDash([]);
                    }
                    if (this.paths.borders.confederation) {
                        c.setLineDash([7 * px, 4.5 * px]);
                        c.strokeStyle = 'rgba(240,232,212,.52)';
                        c.lineWidth = 3.6 * px;
                        c.stroke(V(this.paths.borders.confederation));
                        c.strokeStyle = 'rgba(42,92,158,.78)';
                        c.lineWidth = 2.0 * px;
                        c.stroke(V(this.paths.borders.confederation));
                        c.setLineDash([]);
                    }
                    if (lv >= 1) {
                        c.setLineDash([1.2 * px, 2.6 * px]);
                        c.strokeStyle = 'rgba(110,80,60,.45)';
                        c.lineWidth = 0.8 * px;
                        c.stroke(V(this.paths.borders.frontier));
                        c.setLineDash([]);
                    }
                }
                else if (showStates) {
                    c.strokeStyle = 'rgba(255,255,255,.55)';
                    c.lineWidth = 3 * px;
                    c.stroke(V(this.paths.borders.country));
                    c.strokeStyle = 'rgba(70,52,44,.8)';
                    c.lineWidth = 1.25 * px;
                    c.stroke(V(this.paths.borders.country));
                    if (this.paths.borders.vassal) {
                        c.setLineDash([6 * px, 3.5 * px]);
                        c.strokeStyle = 'rgba(255,255,255,.42)';
                        c.lineWidth = 2.2 * px;
                        c.stroke(V(this.paths.borders.vassal));
                        c.strokeStyle = 'rgba(79,53,58,.78)';
                        c.lineWidth = 1.0 * px;
                        c.stroke(V(this.paths.borders.vassal));
                        c.setLineDash([]);
                    }
                    if (this.paths.borders.confederation) {
                        c.setLineDash([9.5 * px, 5.5 * px]);
                        c.strokeStyle = 'rgba(255,255,255,.68)';
                        c.lineWidth = 4.0 * px;
                        c.stroke(V(this.paths.borders.confederation));
                        c.strokeStyle = 'rgba(42,96,178,.88)';
                        c.lineWidth = 2.4 * px;
                        c.stroke(V(this.paths.borders.confederation));
                        c.setLineDash([]);
                    }
                    c.setLineDash([1.5 * px, 2.5 * px]);
                    c.strokeStyle = 'rgba(110,80,60,.6)';
                    c.lineWidth = 1 * px;
                    c.stroke(V(this.paths.borders.frontier));
                    c.setLineDash([]);
                }
            });
        // 长城 / 烽燧 / 海防紧随界线层绘制，与疆界协调共生
        drawWorkLayer(['defense']);
        // 交通（按分级显示）
        const showTransport = this.transportVisible();
        if (showTransport && compo && this.cv.width > 0 && this.cv.height > 0) { // 综合地图：道路先画在单独一层，再用正片叠底“吃”进纸里——墨色随底下的地形深浅变化，不浮在上面
            const L = this.roadLayer || (this.roadLayer = document.createElement('canvas'));
            if (L.width !== this.cv.width || L.height !== this.cv.height) {
                L.width = this.cv.width;
                L.height = this.cv.height;
            }
            const lc: any = L.getContext('2d'), main = c, R = this.paths.roads, rw = Math.min(1.45, 0.85 + 0.17 * Math.log2(Math.max(1, zr)));
            lc.setTransform(1, 0, 0, 1, 0, 0);
            lc.clearRect(0, 0, L.width, L.height);
            c = lc;
            c.lineJoin = 'round';
            const st = (P: any, col: any, w: any, d: any, cap?: any, op?: any) => { c.globalCompositeOperation = op || 'source-over'; c.lineCap = cap || 'round'; c.setLineDash(d ? d.map((x: any) => x * rw * px) : []); c.strokeStyle = col; c.lineWidth = w * rw * px; c.stroke(V(P)); c.setLineDash([]); c.globalCompositeOperation = 'source-over'; };
            each(() => {
                st(R.sea, lv ? 'rgba(60,92,112,.68)' : 'rgba(48,84,107,.50)', lv ? 0.8 : 0.75, lv ? [3, 3.5] : [2.5, 3]);
                st(R.seaTrunk, 'rgba(52,84,106,.82)', 1.25, [5, 3.5]);
                if (R.seaMonsoon)
                    st(R.seaMonsoon, 'rgba(34,104,114,.82)', 1.15, [6, 2.5, 2, 2.5]);
                st(lv >= 1 ? R.river : R.riverTrunk, 'rgba(46,78,104,.75)', 1.2, [4, 3]);
                // 驿道、官道、乡道用生成的手绘路面贴图，画在山林符号层里（见 compo-map.js）；这里只留航线与内河航道
            });
            c = main;
            c.save();
            c.setTransform(1, 0, 0, 1, 0, 0);
            c.globalCompositeOperation = 'multiply';
            c.globalAlpha = 0.92;
            c.drawImage(L, 0, 0);
            c.restore();
            this.drawSeaArrows(ks, lv, true);
        }
        if (showTransport && !compo) {
            const light = VS === VSTYLE['modern'];
            // 三维路基与桥面使用地形深度。航线仍由底图绘制。
            const strokes = this.surfacePass ? [] : MapView.roadStrokes(zr, light);
            const land = !this.surfacePass && this.roadView().paths;
            each(() => {
                const R = this.paths.roads;
                c.save();
                if (light) c.globalAlpha = .56;
                // 海运航线：区域航线细虚线，干线航线（顺洋流/信风主航道）粗一些，季风航道以青碧点划线区分
                c.setLineDash(lv ? [4 * px, 3.5 * px] : [2.5 * px, 3 * px]);
                c.strokeStyle = lv ? 'rgba(47,100,152,.58)' : 'rgba(39,85,129,.51)';
                c.lineWidth = (lv ? 1 : 0.78) * px;
                c.stroke(V(R.sea));
                c.setLineDash([6 * px, 4 * px]);
                c.strokeStyle = 'rgba(36,88,140,.76)';
                c.lineWidth = 1.55 * px;
                c.stroke(V(R.seaTrunk));
                if (R.seaMonsoon) {
                    c.setLineDash([6.5 * px, 2.6 * px, 2 * px, 2.6 * px]);
                    c.strokeStyle = 'rgba(26,112,126,.82)';
                    c.lineWidth = 1.45 * px;
                    c.stroke(V(R.seaMonsoon));
                }
                c.setLineDash([]);
                {
                    const RV = lv >= 1 ? R.river : R.riverTrunk, k = lv >= 2 ? 1.15 : 1;
                    c.setLineDash([5 * px * k, 3.2 * px * k]);
                    c.strokeStyle = light ? '#3069c2' : 'rgba(16,62,112,.78)';
                    c.lineWidth = 1.15 * px * k;
                    c.stroke(V(RV));
                    c.setLineDash([]);
                }
                for (const { key, color, width, alpha, bed } of strokes) {
                    c.globalAlpha = alpha;
                    c.strokeStyle = bed ? color : (this.d.modVisuals?.roadColor || color);
                    c.lineWidth = width * px;
                    c.stroke(V(land[key]));
                }
                c.restore();
            });
            this.drawSeaArrows(ks, lv, false);
        }
        // 手绘底图也使用真实铁路路径。路基与深色轨道间的浅色枕木独立于工程开关。
        if (showTransport && !this.surfacePass) each(() => {
            const tracks = V(this.paths.roads.rail);
            c.save();
            c.lineCap = 'butt';
            c.strokeStyle = '#f6eed7'; c.lineWidth = 4.4 * px; c.stroke(tracks);
            c.strokeStyle = '#303941'; c.lineWidth = 3 * px; c.stroke(tracks);
            c.setLineDash([4 * px, 4 * px]);
            c.strokeStyle = '#fcf5e2'; c.lineWidth = 1.45 * px; c.stroke(tracks);
            c.restore();
        });
        // 驰道 / 栈道 / 铁路干线紧随路网层、位于桥梁之前
        drawWorkLayer(['transport']);
        if (showTransport && !this.surfacePass && lv >= 1)
            this.drawBridges(ks, lv);
        if (topic === 'plates') {
            each(() => { c.strokeStyle = '#d14b42'; c.lineWidth = 2 * px; c.stroke(V(this.paths.plates[1])); c.strokeStyle = '#e09a37'; c.lineWidth = 1.7 * px; c.setLineDash([5 * px, 3 * px]); c.stroke(V(this.paths.plates[2])); c.setLineDash([]); c.strokeStyle = '#2f5b4f'; c.lineWidth = 2.4 * px; c.stroke(V(this.paths.plates[0])); });
            this.drawPlateMarks(ks);
        }
        if (tab === 'season') {
            const weather = draftGeo?.source || this.d;
            const pressure = topic !== 'scurrent' && app.sx.pressure;
            const isobars = pressure && (draftGeo || this.paths).isobars[app.season];
            if (isobars)
                each(() => { c.strokeStyle = 'rgba(90,100,120,.5)'; c.lineWidth = 0.9 * px; c.stroke(V(isobars)); });
            if ((topic === 'scurrent' || topic === 'ocean') && app.sx.currents)
                MapView.drawCurrentPaths(c, this, weather.currents);
            if (topic !== 'scurrent' && app.sx.wind && weather.winds)
                MapView.drawWindArrows(c, this, ks, weather.winds[app.season], weather.weatherGridWidth);
            if (pressure)
                MapView.drawPressureMarks(c, this, weather.isobars?.[app.season]?.ext, ks);
        }
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (d.magic && topic === 'magic' && !terrainDraft && !app.aux.gray) {
            G.MagicMap.weather(c,d,this,app.magic,app.season,ks);
            G.MagicMap.draw(c, d, v, this.vw, this.vh, lv, app.magic, app.season, this.raisedLabels);
        }
        // 点状重大工程坐标标（大坝、河堤枢纽、渠首、梯田、大桥、隧道等）
        drawWorkLayer(['point']);
        this.workHitCache = workCache;
        if (aux.grid || POL)
            this.drawGraticule(zr, POL);
        if (aux.polar)
            this.drawPolar();
        if (aux.landform && tab !== 'plates')
            this.drawSymbols(ks, zr);
        app.drawTools && app.drawTools(c, this, ks);
        if (!this.surfacePass && (!this.detail.active || !this.detail.regionFade)) this.drawLabels(ks, zr, lv);
        } finally {
            this.ctx = mainCtx;
        }
        // A moving camera invalidates its snapshot before it can ever be reused.
        // Build the full-resolution cache only once the same static view is drawn again.
        if (this.lastFrameKey === frameKey)
            this.saveFrame(styled, frameKey);
        this.lastFrameKey = frameKey;
        this.presentFrame(ks, VS, false);
        if (this.surfacePass) return;
        if(allowPreview) this.stillView={key:this.texKey,d:this.d,w:this.cv.width,h:this.cv.height,dpr,x:v.x,y:v.y,s:v.s};
        app.onViewChange && app.onViewChange();
        this.scheduleTiles(moving);
    };
    // 海运航线沿线航向标：环流/顺流单向航道画单向航标，季风往返航道画双向换季标
