/* 导出台：高程图（SVG 矢量分层设色）、灰度地形（晕渲底图 PNG / 16·8 位高程数据 PNG）、各专题图（PNG，可多张打包 ZIP）。
   栅格全部由推演线程按条带渲染、边渲边压缩成 PNG，不经过大画布，分辨率只受时间约束。 */
(function (G: any) {
    'use strict';
    const SEASONS = ['春分', '夏至', '秋分', '冬至'];
    type ExportOption = [string, string, { topic: string; season: number }?];
    const seasonalTopics = (topic: string, label: string): ExportOption[] =>
        SEASONS.map((name, season) => [topic + '-' + season, label + ' · ' + name, { topic, season }]);
    const TOPICS: [string, string, ExportOption[]][] = [
        ['geo', '地理专题', [['terrain', '地形与水系'], ['compo', '综合地图'], ['koppen', '柯本气候分类'], ['biome', '生物群系'], ['soil', '土壤分析'], ['basin', '水文流域'], ['regime', '水文节律与地下水'], ['agri', '农业潜力'], ['habit', '宜居度'], ['veg', '植被覆盖'], ['resources', '资源分布'], ['magic', '魔法之风']]],
        ['human', '人文专题', [['pop', '人口分布'], ['species', '物种分布'], ['culture', '文明影响范围'], ['language', '语言影响范围'], ['religion', '宗教影响范围'], ['country', '国家疆域'], ['govern', '实际治理'], ['system', '行政制度'], ['province', '省份疆域'], ['dejure', '法理疆域'], ['poi', '兴趣点地图'], ['trade', '贸易地图']]],
        ['season', '季节与板块', [...seasonalTopics('sprecip', '降水'), ...seasonalTopics('stemp', '气温'),
            ...seasonalTopics('smonsoon', '季风风场'), ['scurrent', '洋流与沿岸气温 · 全年'],
            ...seasonalTopics('ocean', '海洋生态与航境'), ['plates', '板块构造'], ['geology', '岩性'], ['hazard', '自然灾害风险']]]
    ];
    const available = ([key]: [string, ...unknown[]]) => key !== 'magic' || !!app().data?.magic;
    const topicOptions = new Map(TOPICS.flatMap(([, , items]) => items.map(item => [item[0], item] as const)));
    const LAND: [number, string][] = [[0, '#a9d18a'], [150, '#bcd98f'], [450, '#dfe29c'], [900, '#efd796'], [1500, '#e6b878'], [2200, '#d09062'], [3000, '#ae7452'], [3900, '#94705e'], [4800, '#d9d2cc'], [5600, '#f7f5f2']];
    const SEA: [number, string][] = [[-7000, '#86bcdc'], [-4500, '#93c6e2'], [-2500, '#a6d2ea'], [-900, '#b9ddee'], [-180, '#cbe7f3'], [0, '#d7eef6']];
    const PREFS = 'planet-export-prefs';
    const $ = <T extends HTMLElement = HTMLElement>(sel: string, root?: ParentNode | null): T | null => (root || document).querySelector<T>(sel);
    const esc = (x: unknown) => String(x ?? '').replace(/[&<>"]/g, (c: string) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);
    const fmtM = (v: number) => (v < 0 ? '−' : '') + Math.abs(Math.round(v)).toLocaleString('zh-CN') + ' m';
    const fmtMP = (n: number) => n >= 1e6 ? (n / 1e6).toFixed(n >= 1e8 ? 0 : 1) + ' MP' : Math.round(n / 1e3) + ' K';
    const fmtBytes = (n: number) => n >= 1 << 30 ? (n / (1 << 30)).toFixed(2) + ' GB' : n >= 1 << 20 ? (n / (1 << 20)).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
    const fmtTime = (s: number) => s < 60 ? Math.max(1, Math.round(s)) + ' 秒' : Math.round(s / 60) + ' 分钟';
    const safeName = (s: unknown) => String(s || '星球').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60);
    const hex = (c: string): number[] => [1, 3, 5].map((i: number) => parseInt(c.slice(i, i + 2), 16));
    const toHex = (a: number[]) => '#' + a.map((v: number) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
    function ramp(stops: [number, string][], v: number): string {
        if (v <= stops[0][0])
            return stops[0][1];
        for (let k = 1; k < stops.length; k++)
            if (v <= stops[k][0]) {
                const [a, ca] = stops[k - 1], [b, cb] = stops[k], t = (v - a) / (b - a), A = hex(ca), B = hex(cb);
                return toHex(A.map((x, i) => x + (B[i] - x) * t));
            }
        return stops[stops.length - 1][1];
    }
    // ---------- CRC32 / PNG 流式编码 / ZIP（仅存储） ----------
    const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++)
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        t[n] = c >>> 0;
    } return t; })();
    function crcUpdate(c: number, buf: Uint8Array): number { for (let i = 0; i < buf.length; i++)
        c = CRC_T[(c ^ buf[i]) & 255] ^ (c >>> 8); return c; }
    const u32 = (v: number): Uint8Array => new Uint8Array([v >>> 24 & 255, v >>> 16 & 255, v >>> 8 & 255, v & 255]);
    const enc = new TextEncoder();
    function chunk(type: string, data: Uint8Array): Uint8Array[] {
        const t = enc.encode(type), c = (crcUpdate(crcUpdate(0xffffffff, t), data) ^ 0xffffffff) >>> 0;
        return [u32(data.length), t, data, u32(c)];
    }
    class PngStream {
        declare w: number;
        declare h: number;
        declare bpp: number;
        declare rowBytes: number;
        declare prev: Uint8Array | Uint8ClampedArray;
        declare head: Uint8Array[];
        declare writer: WritableStreamDefaultWriter<BufferSource>;
        declare out: Uint8Array[];
        declare done: Promise<void>;
        constructor(w: number, h: number, { depth = 8, color = 2, text = {} }: { depth?: number; color?: number; text?: Record<string, string> } = {}) {
            this.w = w;
            this.h = h;
            this.bpp = (color === 6 ? 4 : color === 2 ? 3 : 1) * (depth / 8);
            this.rowBytes = w * this.bpp;
            this.prev = new Uint8Array(this.rowBytes);
            const ihdr = new Uint8Array(13);
            ihdr.set(u32(w), 0);
            ihdr.set(u32(h), 4);
            ihdr[8] = depth;
            ihdr[9] = color;
            this.head = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), ...chunk('IHDR', ihdr)];
            for (const [k, v] of Object.entries(text)) { // iTXt：UTF-8 文字说明（灰度对应的海拔写在这里）
                const kb = enc.encode(k), vb = enc.encode(v as string), d = new Uint8Array(kb.length + 5 + vb.length);
                d.set(kb, 0);
                d.set(vb, kb.length + 5);
                this.head.push(...chunk('iTXt', d));
            }
            const cs = new CompressionStream('deflate');
            this.writer = cs.writable.getWriter();
            const reader = cs.readable.getReader();
            this.out = [];
            this.done = (async () => { for (;;) {
                const { value, done } = await reader.read();
                if (done)
                    break;
                this.out.push(value);
            } })();
        }
        // rows 行原始像素（无滤波字节）；统一用 Up 滤波
        async write(raw: Uint8Array | Uint8ClampedArray, rows: number): Promise<void> {
            const rb = this.rowBytes, buf = new Uint8Array(rows * (rb + 1));
            let prev = this.prev;
            for (let r = 0; r < rows; r++) {
                const row = raw.subarray(r * rb, (r + 1) * rb), o = r * (rb + 1);
                buf[o] = 2;
                for (let i = 0; i < rb; i++)
                    buf[o + 1 + i] = row[i] - prev[i];
                prev = row;
            }
            this.prev = prev.slice();
            await this.writer.write(buf);
        }
        async finish() {
            await this.writer.close();
            await this.done;
            const parts = [...this.head];
            for (const d of this.out)
                parts.push(...chunk('IDAT', d));
            parts.push(...chunk('IEND', new Uint8Array(0)));
            let c = 0xffffffff, size = 0;
            for (const p of parts) {
                c = crcUpdate(c, p);
                size += p.length;
            }
            return { blob: new Blob(parts as any, { type: 'image/png' }), crc: (c ^ 0xffffffff) >>> 0, size };
        }
        abort() {
            this.done.catch(() => { });
            this.writer.abort(new DOMException('导出已停止', 'AbortError')).catch(() => { });
        }
    }
    function zipStore(files: { name: string; crc: number; size: number; blob: Blob }[]): Blob {
        const parts: BlobPart[] = [], central: (DataView<ArrayBuffer>|Uint8Array<ArrayBuffer>)[] = [], now = new Date();
        const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1), date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
        let offset = 0;
        for (const f of files) {
            const name = enc.encode(f.name), lh = new DataView(new ArrayBuffer(30));
            lh.setUint32(0, 0x04034b50, true);
            lh.setUint16(4, 20, true);
            lh.setUint16(6, 0x0800, true);
            lh.setUint16(10, time, true);
            lh.setUint16(12, date, true);
            lh.setUint32(14, f.crc, true);
            lh.setUint32(18, f.size, true);
            lh.setUint32(22, f.size, true);
            lh.setUint16(26, name.length, true);
            parts.push(lh, name, f.blob);
            const ch = new DataView(new ArrayBuffer(46));
            ch.setUint32(0, 0x02014b50, true);
            ch.setUint16(4, 20, true);
            ch.setUint16(6, 20, true);
            ch.setUint16(8, 0x0800, true);
            ch.setUint16(12, time, true);
            ch.setUint16(14, date, true);
            ch.setUint32(16, f.crc, true);
            ch.setUint32(20, f.size, true);
            ch.setUint32(24, f.size, true);
            ch.setUint16(28, name.length, true);
            ch.setUint32(42, offset, true);
            central.push(ch, name);
            offset += 30 + name.length + f.size;
        }
        const cdSize = central.reduce((s: number, p: { byteLength: number }) => s + p.byteLength, 0), end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true);
        end.setUint16(8, files.length, true);
        end.setUint16(10, files.length, true);
        end.setUint32(12, cdSize, true);
        end.setUint32(16, offset, true);
        return new Blob([...parts, ...central, end], { type: 'application/zip' });
    }
    function save(blob: Blob, name: string): void {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = name;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 120000);
    }
    // ---------- 世界信息 ----------
    const app = (): any => G.app;
    const imageExport = G.MapImageExport;
    const layerExport = G.MapLayerExport;
    function world(): any {
        const a = app(), d = a.data, W = d.W, H = d.H, r = d.cfg?.radius || 6371;
        const name = (document.getElementById('worldName')?.textContent || (d.stats.worldName + '星')).trim();
        return { d, W, H, name, km: 2 * Math.PI * r / W, minE: d.info?.minE ?? -6000, maxE: d.info?.maxE ?? 6000 };
    }
    // 固定档 1/2/4/8×；再按这台机器实测的出图速度补一档“约五分钟”（整数倍，宽不超过画布上限 32 767；小内存设备限 1.5 亿像素）
    const LONG_S = 300;
    // ---------- 图幅平移：东西向首尾相接，整格平移，不切断任何陆地 ----------
    const worldKey = () => { const w = world(); return `${w.name}|${w.W}|${w.d.info?.ms ?? ''}`; };
    const mod = (a: number, n: number): number => ((a % n) + n) % n;
    function centerLon(): string {
        const w = world(), lon = -180 + mod(S.shift + w.W / 2, w.W) / w.W * 360, r = Math.round(lon);
        return r === 0 || r === 180 || r === -180 ? Math.abs(r) + '°' : Math.abs(r) + '°' + (r > 0 ? 'E' : 'W');
    }
    const lonTag = () => S.shift ? `-中心${centerLon().replace('°', '')}` : '';
    function sizes(W: number, H: number, speed?: number | null, format: string = 'png', selected: number = 0): {m:number; w:number; h:number; long?:boolean}[] {
        const limits = imageExport.limits(format);
        const lowMem = Boolean(G.AndroidDownload) || ((navigator as Navigator & { readonly deviceMemory?: number }).deviceMemory ?? 4) < 4;
        const pixels = lowMem && format === 'png' ? Math.min(limits.pixels, 1.5e8) : limits.pixels;
        const max = Math.min(Math.floor(limits.side / Math.max(W, H)), Math.floor(Math.sqrt(pixels / (W * H))));
        const out: {m:number; w:number; h:number; long?:boolean}[] = [1, 2, 4, 8].filter((m: number) => m <= max).map((m: number) => ({ m, w: W * m, h: H * m }));
        if (speed && out.length) {
            const m = Math.min(max, Math.round(Math.sqrt(LONG_S * speed / (W * H))));
            if (m > out[out.length - 1].m)
                out.push({ m, w: W * m, h: H * m, long: true });
        }
        if (Number.isInteger(selected) && selected >= 1 && selected <= max && !out.some((o: { m: number }) => o.m === selected)) {
            out.push({ m: selected, w: W * selected, h: H * selected });
            out.sort((a: {m:number}, b: {m:number}) => a.m - b.m);
        }
        return out;
    }
    // ---------- 推演线程：条带渲染 ----------
    const BAND_PX = 1 << 22; // 每条约 400 万像素：内存稳、进度细
    const bandRows = (w: number): number => Math.max(8, Math.min(1024, Math.floor(BAND_PX / w)));
    function renderBand(req: { w: number; h: number; [key: string]: unknown }, activeJob?: { activeRenderIds?: Set<number> }): Promise<Uint8Array> {
        let buf: ArrayBuffer | ArrayBufferView | null = null;
        const p = app().render(req, (m: { buf?: ArrayBuffer | ArrayBufferView | null }) => { buf = m.buf ?? null; });
        const rid = typeof p?.renderId === 'number' ? p.renderId : -1;
        if (rid >= 0 && activeJob?.activeRenderIds) activeJob.activeRenderIds.add(rid);
        return p.then(() => {
            if (!buf) throw new Error('渲染条带未返回像素数据');
            const need = req.w * req.h * 4;
            if (ArrayBuffer.isView(buf)) return new Uint8Array(buf.buffer, buf.byteOffset, Math.min(need, buf.byteLength));
            return new Uint8Array(buf, 0, Math.min(need, buf.byteLength));
        }).finally(() => {
            if (rid >= 0 && activeJob?.activeRenderIds) activeJob.activeRenderIds.delete(rid);
        });
    }
    interface HeightBand {
        height: Float32Array;
        lake: Uint8Array;
        belts?: GeoBeltPatch[];
    }
    async function heightBand(req: Record<string, unknown>): Promise<HeightBand> {
        const m = await app().call('exportHeight', { req });
        return m.data;
    }
    const HEIGHT_AUX = { elev: true, depth: true, lakes: true, snow: false, coast: true, landform: false, style: 'default', borders: false, nominal: false, gray: false };
    // ---------- 界面 ----------
    let dlg: any, S: any, job: any = null;
    function readPrefs(): any {
        try {
            return JSON.parse(localStorage.getItem(PREFS) as string) || {};
        }
        catch (e) {
            return {};
        }
    }
    const prefs = readPrefs();
    // 像素/秒：先用初估，导出一次后按实测更新并记住（“约五分钟”那一档的倍数由它算出）
    const rate: Record<string, number> = { height: 1.3e6, map: 1e6 };
    for (const k of ['height', 'map'] as string[])
        if (prefs.rate?.[k] > 2e5 && prefs.rate[k] < 3e7)
            rate[k] = prefs.rate[k];
    const keep = () => { try {
        localStorage.setItem(PREFS, JSON.stringify({ svg: S.svg, gray: S.gray, topics: { ...S.topics, picked: [...S.topics.picked] }, layers: S.layers, tab: S.tab, rate, shift: { key: worldKey(), x: S.shift } }));
    }
    catch (e) { } };
    // 选项键只用于 DOM 与本地偏好。制图参数从注册表取，先锁定四季及筛选条件，再开始分带。
    function exportTopicView(key: string) {
        const option = topicOptions.get(key);
        if (!option) throw new Error('未登记的专题');
        const a = app(), [, label, phase] = option;
        const topic = phase?.topic ?? (key === 'regime' ? 'basin' : key);
        const season: number = phase?.season ?? a.season;
        const geoView: Omit<GeoRenderRequest, 'topic'> | null = topic === 'basin'
            ? { basinMode: key === 'regime' ? 'regime' : 'basins' }
            : ['geology', 'hazard', 'ocean', 'resources', 'species', 'trade'].includes(topic) ? a.geoView(topic) : null;
        return { topic, label, season, geoView };
    }
    function initState(initialTab?: string): void {
        const w = world();
        const touchDevice = Boolean(G.AndroidDownload) || G.matchMedia('(pointer: coarse)').matches;
        const defaultScale = touchDevice ? 1 : sizes(w.W, w.H).filter((o: { w: number }) => o.w <= 11000).pop()?.m || 1;
        const p = readPrefs(), a = app(), topic = a.topic();
        const current = topic === 'basin' && a.basinMode === 'regime' ? 'regime' :
            [...topicOptions.values()].find(([, , phase]) => phase?.topic === topic && phase?.season === a.season)?.[0] ?? topic;
        const validTabs = ['svg', 'gray', 'topics', 'layers', 'pack'];
        const chosenTab = initialTab && validTabs.includes(initialTab) ? initialTab : (validTabs.includes(p.tab) ? p.tab : 'svg');
        S = {
            tab: chosenTab,
            svg: Object.assign({ levels: 'standard', step: 250, detail: touchDevice ? 1 : 2, sea: true, lines: true, smooth: true, lakes: true, rivers: true, coast: true, graticule: false, legend: true, mineralBelts: topic === 'resources' && !a.geoView(topic).balanceLayer, regime: current === 'regime' }, p.svg),
            gray: Object.assign({ kind: 'relief', sea: 'navy', rivers: true, coast: true, borders: false, graticule: false, depth: 16, range: 'full', m: defaultScale }, p.gray),
            layers: Object.assign({ country: true, province: false, roads: false, cities: false }, p.layers),
            topics: Object.assign({ m: defaultScale, rivers: true, borders: false, graticule: false, transparentSea: false, transparentLakes: false }, p.topics, { picked: new Set(Array.isArray(p.topics?.picked) ? p.topics.picked : [current]) })
        };
        S.svg.detail = [1, 2].includes(+S.svg.detail) ? +S.svg.detail : 1;
        S.svg.step = Math.max(10, Math.min(2000, Math.round(+S.svg.step || 250)));
        S.gray.kind = S.gray.kind === 'data' ? 'data' : 'relief';
        S.gray.depth = +S.gray.depth === 8 ? 8 : 16;
        for (const options of [S.gray, S.topics])
            if (!Number.isInteger(options.m) || options.m < 1) options.m = defaultScale;
        S.gray.format = imageExport.normalize(S.gray.format);
        S.topics.format = imageExport.normalize(S.topics.format);
        S.shift = p.shift?.key === worldKey() ? ((Math.round(+p.shift.x) % w.W) + w.W) % w.W || 0 : 0;
        S.topics.picked = new Set([...S.topics.picked].filter((k: string) => typeof k === 'string' && topicOptions.has(k) && available([k])));
        if (!S.topics.picked.size)
            S.topics.picked.add('terrain');
    }
    const seg = (key: string, field: string, list: any, cur: unknown) => `<div class="xp-seg" role="group">${list.map(([v, label, sub]: any) => `<button type="button" data-k="${key}" data-f="${field}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</button>`).join('')}</div>`;
    const chk = (key: string, field: string, label: string, on: boolean, hint?: string) => `<label class="xp-chk"><input type="checkbox" data-k="${key}" data-f="${field}"${on ? ' checked' : ''}><span>${esc(label)}${hint ? `<small>${esc(hint)}</small>` : ''}</span></label>`;
    const row = (title: string, body: string, note?: string) => `<div class="xp-row"><div class="xp-lab">${esc(title)}</div><div class="xp-ctl">${body}${note ? `<p class="xp-note">${note}</p>` : ''}</div></div>`;
    function rasterFormat(key: string): string {
        return key === 'layers' || (key === 'gray' && S.gray.kind === 'data') ? 'png' : S[key].format;
    }
    function formatRow(key: string): string {
        const options = [['png', 'PNG', key === 'topics' ? '支持透明' : '无损'], ['jpg', 'JPG', '通用'], ['webp', 'WebP', '压缩图片']];
        return row('文件格式', '<div class="xp-formats">' + seg(key, 'format', options, S[key].format) + '</div>');
    }
    function resList(key: string, cur: number, count: number, speed: number): string {
        const w = world(), format = rasterFormat(key), opts = sizes(w.W, w.H, speed, format, cur);
        if (!opts.length)
            return '<p class="xp-note">当前地图尺寸请使用 PNG 导出。</p>';
        const owner = key === 'layers' ? 'topics' : key;
        if (!opts.some(o => o.m === cur))
            cur = S[owner].m = (opts.filter(o => o.m <= cur).pop() || opts[0]).m;
        return seg(owner, 'm', opts.map(o => {
            const detail = `${o.m}× · ${fmtMP(o.w * o.h)}`;
            const estimate = key === 'layers' ? '' : ` · 约 ${fmtTime(o.w * o.h * count / speed)}`;
            return [o.m, `${o.w.toLocaleString('zh-CN')} × ${o.h.toLocaleString('zh-CN')}`, detail + estimate + (o.long ? ' · 最高' : '')];
        }), cur);
    }
    function svgLevels() {
        const w = world(), o = S.svg, hi = w.maxE + 150;
        let land: number[];
        if (o.levels === 'simple')
            land = [0, 200, 500, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000];
        else if (o.levels === 'fine')
            land = [0, ...(w.d.contourLevels || [])];
        else if (o.levels === 'step') {
            const st = Math.max(10, +o.step || 250);
            land = Array.from({ length: Math.min(160, Math.ceil(hi / st)) }, (_, i) => i * st);
        }
        else
            land = [0, 100, 200, 300, 500, 750, 1000, 1250, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000, 6000, 7000, 8000, 9000];
        land = [...new Set(land)].filter((v: number) => v === 0 || v < hi).sort((a: number, b: number) => a - b);
        const sea: number[] = o.sea ? [-10000, -9000, -8000, -7000, -6000, -5000, -4000, -3000, -2000, -1000, -500, -200].filter((v: number) => v > w.minE - 50) : [];
        const all: number[] = [...sea, ...land];
        const top = (v: number): number => { const i = all.indexOf(v); return i < all.length - 1 ? all[i + 1] : v + (v - (all[i - 1] ?? 0)); };
        const levels = all.map((v: number) => { const t = top(v), mid = (v + t) / 2; return { v, color: v < 0 ? ramp(SEA, mid) : ramp(LAND, v === 0 ? Math.min(mid, 60) : mid), label: `${fmtM(v)} – ${fmtM(t)}`, short: v.toLocaleString('zh-CN') }; });
        const base = o.sea ? { color: ramp(SEA, Math.min(w.minE, all[0] - 500)), label: `低于 ${fmtM(all[0])}` } : { color: '#cfe7f2', label: '海洋' };
        return { levels, base };
    }
    // 开台时按网格分辨率扫一遍实际地表（不到一秒）；放大后的山体细节会略高于网格峰值，白点上留余量，海底是平滑水深、只留一点
    interface ScanResult {
        d: unknown;
        mn: number;
        mx: number;
        col: Float64Array;
    }
    let scan: ScanResult | null = null, scanning: { d: unknown; token: { cancelled: boolean; d: unknown }; promise: Promise<ScanResult> } | null = null, panRevision = 0;
    function cancelScan(onlyForData?: unknown): void {
        if (!scanning) return;
        if (onlyForData !== undefined && scanning.d !== onlyForData) return;
        scanning.token.cancelled = true;
        scanning = null;
    }
    function scanRange(): Promise<ScanResult> {
        const d = app().data;
        if (scan && scan.d === d) return Promise.resolve(scan);
        if (scanning && scanning.d === d && !scanning.token.cancelled) return scanning.promise;
        if (scanning && scanning.d !== d) scanning.token.cancelled = true;
        const token = { cancelled: false, d };
        const task: { d: unknown; token: { cancelled: boolean; d: unknown }; promise: Promise<ScanResult> } = {
            d,
            token,
            promise: Promise.reject(CANCEL)
        };
        task.promise.catch(() => undefined);
        scanning = task;
        task.promise = measureRange(d, token).finally(() => { if (scanning === task) scanning = null; });
        return task.promise;
    }
    async function measureRange(d: unknown, token: { cancelled: boolean; d: unknown }): Promise<ScanResult> {
        const w = world();
        let mn = Infinity, mx = -Infinity;
        const col = new Float64Array(w.W);
        await heightField(token, w, 1, (f: HeightBand, y: number, n: number) => {
            for (const v of f.height) {
                if (v < mn)
                    mn = v;
                if (v > mx)
                    mx = v;
            }
            for (let r = 0; r < n; r++) { // 每列陆地量（按纬度余弦加权，极圈内不计：极地冰盖处处都有，不该左右接缝）
                const lat = 90 - (y + r + 0.5) / w.H * 180;
                if (Math.abs(lat) > 66)
                    continue;
                const cw = Math.cos(lat * Math.PI / 180), o = r * w.W;
                for (let x = 0; x < w.W; x++)
                    if (f.height[o + x] > 0 && !f.lake[o + x])
                        col[x] += cw;
            }
        });
        if (token.cancelled || app().data !== d) throw CANCEL;
        const result = { d, mn, mx, col };
        if (dlg?.open) scan = result;
        return result;
    }
    // 自动：找陆地最少的那片大洋（环形滑窗求每条经线带的陆地量，取接近最少的最长一段），接缝放在它正中——两侧海面对半，大陆落在图中间
    function autoShift(sc: { col: ArrayLike<number> }): number {
        const W = world().W, col = sc.col, R = Math.max(2, Math.round(W / 60)), win = new Float64Array(W);
        let acc = 0, lo = Infinity, hi = 0;
        for (let k = -R; k <= R; k++)
            acc += col[mod(k, W)];
        for (let x = 0; x < W; x++) {
            win[x] = acc;
            lo = Math.min(lo, acc);
            hi = Math.max(hi, acc);
            acc += col[mod(x + R + 1, W)] - col[mod(x - R, W)];
        }
        const thr = lo + (hi - lo) * 0.04;
        let start = 0;
        while (start < W && win[start] <= thr)
            start++;
        if (start === W)
            return 0; // 全是海或全是陆
        let best = -1, bx = 0, run = 0;
        for (let k = 1; k <= W; k++) { // 从一处陆地之后起绕一圈，环形连续段不会被 0 号格切断
            const x = (start + k) % W;
            if (win[x] <= thr)
                run++;
            else if (run) {
                if (run > best) {
                    best = run;
                    bx = mod(x - Math.ceil(run / 2), W);
                }
                run = 0;
            }
        }
        return bx;
    }
    function grayRange(): { lo: number; hi: number } {
        const w = world(), sc = scan && scan.d === w.d ? scan : { mn: w.minE, mx: w.maxE };
        const lo = S.gray.range === 'land' ? 0 : Math.floor((sc.mn - 100) / 100) * 100;
        const hi = Math.max(lo + 100, Math.ceil((sc.mx + 500) / 100) * 100);
        return { lo, hi };
    }
    function paneSvg(): string {
        const w = world(), o = S.svg, { levels } = svgLevels(), dw = w.W * o.detail;
        return panRow(false) + row('色阶', seg('svg', 'levels', [['simple', '简明', '约 10 档'], ['standard', '标准', '约 20 档'], ['fine', '精细', `${(w.d.contourLevels || []).length + 1} 档`], ['step', '等距', '自定间隔']], o.levels)
            + (o.levels === 'step' ? `<label class="xp-num">每 <input type="number" min="10" max="2000" step="10" data-k="svg" data-f="step" value="${o.step}"> 米一档</label>` : ''),
            `本次共 <b>${levels.length}</b> 个高度档（${o.sea ? '含海底' : '仅陆地'}），每档单独成一层。`)
            + row('精度', seg('svg', 'detail', [[1, '网格原样', `${w.W} × ${w.H}`], [2, '加密细节', `${dw === w.W ? w.W * 2 : dw} × ${w.H * 2}`]], o.detail), '加密细节会把地图放大时才出现的山体细节一并描进去，曲线更细，文件更大。')
            + row('图层', '<div class="xp-chks">' + chk('svg', 'sea', '海底深度', o.sea) + chk('svg', 'lines', '等高线描边', o.lines) + chk('svg', 'smooth', '平滑曲线', o.smooth) + chk('svg', 'lakes', '湖泊', o.lakes) + chk('svg', 'rivers', '河流', o.rivers) + chk('svg', 'coast', '海岸线', o.coast) + chk('svg', 'graticule', '经纬网 30°', o.graticule) + chk('svg', 'legend', '图例条', o.legend) + '</div>',
            '可在 Illustrator、Inkscape、Figma 里逐层显隐、改色。')
            + row('地理专题', '<div class="xp-chks">' + chk('svg', 'mineralBelts', '大矿带等值圈', o.mineralBelts)
                + chk('svg', 'regime', '水文节律与泉眼', o.regime) + '</div>',
                '矿带按名称分层。开启水文节律后，河流按类型分层，时令河用点划线，泉眼单列一层。');
    }
    // 晕渲底图：白色陆地只留山体明暗，海面深蓝（或深灰）沿岸泛光，湖面石板灰，岸线描黑
    const reliefAux = (o: any, ow: number) => ({ elev: true, depth: true, lakes: true, snow: false, frost: false, coast: o.coast, landform: false, style: o.sea === 'gray' ? 'reliefGray' : 'relief', borders: false, nominal: false, gray: false, hum: null, humA: 0, dpr: 1, relief: 2.4, lineK: Math.max(1, ow / 3600) });
    const reliefOverlay = (o: any) => ({ rivers: o.rivers, borders: o.borders, graticule: o.graticule, riverColor: o.sea === 'gray' ? 'rgba(128,132,140,.85)' : 'rgba(128,142,166,.88)', riverK: 0.62, borderColor: 'rgba(96,100,110,.75)', gratColor: 'rgba(255,255,255,.28)' });
    // 图幅预览：始终按不平移渲染一张小图并缓存，拖动时只在画布上环形重画，不再请求推演线程
    const previews = new Map<string, any>();
    let previewWorld: any = null;
    function dropPreview(key: string): void {
        const entry = previews.get(key);
        if (!entry) return;
        entry.cancelled = true;
        if (entry.cv) entry.cv.width = entry.cv.height = 0;
        previews.delete(key);
    }
    function getPreview(key: string, make: any): any {
        if (previewWorld !== app().data) {
            for (const key of previews.keys()) dropPreview(key);
            previewWorld = app().data;
        }
        const entry = previews.get(key);
        if (entry) return entry.cv || null;
        if (previews.size >= 6) dropPreview(previews.keys().next().value as string);
        const next: any = {};
        previews.set(key, next);
        make(next).then((cv: any) => {
            if (previews.get(key) !== next || previewWorld !== app().data || !dlg.open) {
                cv.width = cv.height = 0;
                if (previews.get(key) === next) dropPreview(key);
                return;
            }
            next.cv = cv;
            if (dlg.open && !job) paintPan();
        }, (error: unknown) => {
            if (previews.get(key) === next) previews.delete(key);
            const name = error && typeof error === 'object' && 'name' in error ? (error as { name?: unknown }).name : undefined;
            if (error !== CANCEL && name !== 'AbortError') console.warn(error);
        });
        return null;
    }
    function panSource(): any {
        const w = world(), a = app(), relief = S.tab === 'gray' && S.gray.kind === 'relief', pw = Math.min(w.W, relief ? 1088 : 816), ph = Math.round(pw * w.H / w.W);
        if (relief) {
            const o = S.gray;
            return getPreview(['relief', worldKey(), o.sea, o.rivers, o.coast, o.borders, o.graticule].join('|'), (token: any) => rasterImage(token, w, pw, ph, 'terrain', 0, reliefAux(o, pw), reliefOverlay(o), null, 'preview'));
        }
        const aux = Object.assign(a.auxObj(), { dpr: 1, gray: false, humA: 0 });
        return getPreview(['map', worldKey(), aux.style].join('|'), (token: any) => rasterImage(token, w, pw, ph, 'terrain', 0, aux, { rivers: true, riverK: 0.8 }, null, 'preview'));
    }
    function paintPan(): void {
        const cv = dlg && $('canvas[data-pan]', dlg);
        if (!cv)
            return;
        const lon = $('.xp-lon', dlg);
        if (lon)
            lon.innerHTML = `中心经度 <b>${centerLon()}</b>${S.shift ? ` · 东移 ${S.shift} 格` : ' · 未平移'}`;
        const src = panSource();
        if (!src)
            return;
        if (cv.width !== src.width || cv.height !== src.height) {
            cv.width = src.width;
            cv.height = src.height;
        }
        const ctx = cv.getContext('2d'), off = Math.round(S.shift / world().W * src.width);
        ctx.drawImage(src, -off, 0);
        ctx.drawImage(src, src.width - off, 0);
        cv.parentElement.classList.add('ready');
    }
    function panRow(big: boolean): string {
        return row('图幅', `<div class="xp-prev${big ? '' : ' sm'}"><canvas data-pan aria-label="左右拖动图幅"></canvas><span class="xp-wait">正在生成预览…</span><i class="xp-mid"></i></div>`
            + `<div class="xp-panbar"><span class="xp-lon"></span><span class="xp-sp"></span><button type="button" class="xp-link" data-xp="auto">自动：接缝避开大陆</button><button type="button" class="xp-link" data-xp="reset">复位</button></div>`,
            '左右拖动图幅调整中心经度。专题图与独立图层共用图幅，可直接对齐叠放。');
    }
    function paneGray(): string {
        const o = S.gray, kind = row('样式', seg('gray', 'kind', [['relief', '晕渲底图', '白色陆地 · 山体明暗 · 深色海面'], ['data', '高程数据', '海拔直接映射灰度 · 给引擎与建模']], o.kind));
        if (o.kind === 'relief') {
            return kind + formatRow('gray') + panRow(true)
                + row('海面', seg('gray', 'sea', [['navy', '深蓝', '沿岸泛光'], ['gray', '深灰', '整张纯灰阶']], o.sea))
                + row('线条', '<div class="xp-chks">' + chk('gray', 'coast', '海岸与湖岸描黑', o.coast) + chk('gray', 'rivers', '河流', o.rivers) + chk('gray', 'borders', '国界', o.borders) + chk('gray', 'graticule', '经纬网 30°', o.graticule) + '</div>', '岸线粗细随分辨率等比放大；地名注记不随栅格导出。')
                + row('分辨率', resList('gray', o.m, 1, rate['map']), '高于网格的分辨率会补上缩放细节（与地图放大后看到的山体一致），不是简单拉伸。');
        }
        const { lo, hi } = grayRange(), steps = o.depth === 16 ? 65535 : 255;
        return kind + panRow(false) + row('位深', seg('gray', 'depth', [[16, '16 位', '65 536 级 · 给引擎与建模'], [8, '8 位', '256 级 · 通用图片']], o.depth))
            + row('映射', seg('gray', 'range', [['full', '含海底', '最深处为黑'], ['land', '仅陆地', '海平面以下为黑']], o.range),
                `黑 = <b>${fmtM(lo)}</b> · 白 = <b>${fmtM(hi)}</b> · 每级约 ${((hi - lo) / steps).toFixed(o.depth === 16 ? 2 : 1)} m。对应关系同时写进 PNG 文字信息与文件名。`)
            + row('分辨率', resList('gray', o.m, 1, rate['height']), '高于网格的分辨率会补上缩放细节（与地图放大后看到的山体一致），不是简单拉伸。');
    }
    let loadingThumbs: any = null;
    async function loadTopicThumbs(): Promise<void> {
      const a = app(), d = a.data;
      if (!d || loadingThumbs === d) return;
      loadingThumbs = d;
      try {
        for (const [group, , entries] of TOPICS) {
          if (group === 'season') continue;
          for (const [key] of entries) {
            if (!dlg.open || S.tab !== 'topics' || job || a.data !== d) return;
            if (!available([key]) || a.thumbs[key]) continue;
            const { topic, season, geoView } = exportTopicView(key);
            const aux = { ...a.auxObj(), ...a.auxForTopic(topic), gray: false,
              humA: topic === 'compo' ? a.aux.humA : 0 };
            const img = await a.render({ w: 192, h: 96, x0: 0, y0: 0, s: d.W / 192, topic, ...geoView, season, aux });
            try {
              if (a.data !== d) return;
              if (JSON.stringify(geoView) !== JSON.stringify(exportTopicView(key).geoView)) continue;
              const cv = document.createElement('canvas');
              cv.width = 192;
              cv.height = 96;
              cv.getContext('2d')!.drawImage(img, 0, 0);
              const url = a.thumbs[key] = cv.toDataURL('image/jpeg', 0.82);
              const tile = dlg.querySelector(`[data-topic="${key}"] + .xp-th`);
              if (tile) {
                const preview = document.createElement('img');
                preview.alt = '';
                preview.src = url;
                tile.replaceChildren(preview);
              }
            } finally { img.close?.(); }
          }
        }
      } finally { if (loadingThumbs === d) loadingThumbs = null; }
    }
    function weatherPending(): boolean {
      if (app().data?.isobars) return false;
      return [...topicOptions.keys()].some(key => {
        if (!S.topics.picked.has(key)) return false;
        const { topic: t } = exportTopicView(key);
        if (!['sprecip', 'stemp', 'smonsoon', 'scurrent', 'ocean'].includes(t)) return false;
        const flags = app().weatherForTopic(t);
        return flags.pressure;
      });
    }
    function paneTopics(): string {
        const o = S.topics, thumbs = app().thumbs || {};
        const grid = TOPICS.map(([g, title, list]) => {
            const tiles = list.filter(available).map(([k, n]) => {
                const thumb = g === 'season' ? '' : `<span class="xp-th">${thumbs[k] ? `<img src="${thumbs[k]}" alt="">` : ''}</span>`;
                return `<label class="xp-tile${thumb ? '' : ' bare'}"><input type="checkbox" data-topic="${k}"${o.picked.has(k) ? ' checked' : ''}>${thumb}<span class="xp-tn">${esc(n)}</span></label>`;
            }).join('');
            return `<div class="xp-tg"><div class="xp-tgh"><b>${title}</b><button type="button" class="xp-link" data-all="${g}">全选</button></div><div class="xp-tiles">${tiles}</div></div>`;
        }).join('');
        const n = o.picked.size;
        const water = o.format === 'png' ? row('水域', '<div class="xp-chks">'
            + chk('topics', 'transparentSea', '海洋透明', o.transparentSea)
            + chk('topics', 'transparentLakes', '湖泊透明', o.transparentLakes) + '</div>') : '';
        return formatRow('topics') + water + panRow(false) + `<div class="xp-topics">${grid}</div>`
            + row('分辨率', resList('topics', o.m, Math.max(1, n), rate['map']), n > 1 ? `共 ${n} 张，导出后打包成一个 ZIP。时间按全部张数估算。` : '')
            + row('叠加', '<div class="xp-chks">' + chk('topics', 'rivers', '河流', o.rivers) + chk('topics', 'borders', '国界', o.borders) + chk('topics', 'graticule', '经纬网 30°', o.graticule) + '</div>', weatherPending() ? '正在准备本世界的等压线。' : '风场、洋流和等压线沿用各专题的叠图开关。城市点位可在「独立图层」导出。');
    }
    const pickedLayers = (): any[] => layerExport.layers.filter(([key]: any) => S.layers[key]);
    const borderLayersPending = (): boolean => (S.layers.country || S.layers.province) && !world().d.borders;
    function paneLayers(): string {
        const checks = layerExport.layers.map(([key, label]: any) => chk('layers', key, label, S.layers[key])).join('');
        const note = borderLayersPending()
            ? '国界和省界正在生成。'
            : '每层保存为透明 PNG。多选时打包成一个 ZIP。';
        return row('图层', '<div class="xp-chks">' + checks + '</div>', note)
            + row('分辨率', resList('layers', S.topics.m, 1, rate['map']), '与专题 PNG 共用分辨率。')
            + panRow(false);
    }
    interface PackEstimateView {
        worldName: string;
        W: number;
        H: number;
        hasHistory: boolean;
        campaignCount: number;
        peopleCount: number;
        markerCount: number;
        nameCount: number;
        customLabelCount: number;
        evidenceItemCount: number;
        photoCount: number;
        photoBytes: number;
        missingPhotoError: string | null;
        cityLayoutCount: number;
        cityLayoutBytes: number;
        assetCount: number;
        assetBytes: number;
        estimatedSnapshotBytes: number;
        estimatedTotalBytes: number;
    }
    let packInfo: { data: unknown; state: 'loading' | 'ready' | 'error'; info?: PackEstimateView; error?: string } | null = null;
    function loadPackEstimate(): void {
        const a = app(), curData = a?.data;
        if (!curData || typeof a.estimateWorldPack !== 'function') return;
        const entry = { data: curData, state: 'loading' as 'loading' | 'ready' | 'error' } as {
            data: unknown; state: 'loading' | 'ready' | 'error'; info?: PackEstimateView; error?: string;
        };
        packInfo = entry;
        a.estimateWorldPack().then((info: PackEstimateView) => {
            if (packInfo !== entry || app()?.data !== curData) return;
            entry.state = 'ready';
            entry.info = info;
            if (dlg?.open && !job && S?.tab === 'pack') draw();
        }, (err: unknown) => {
            if (packInfo !== entry || app()?.data !== curData) return;
            entry.state = 'error';
            entry.error = err instanceof Error ? err.message : String(err);
            if (dlg?.open && !job && S?.tab === 'pack') draw();
        });
    }
    function panePack(): string {
        const a = app();
        const curData = a?.data;
        if (!packInfo || packInfo.data !== curData) loadPackEstimate();
        const est = packInfo?.state === 'ready' ? packInfo.info : null;
        const sizeText = est ? fmtBytes(est.estimatedTotalBytes) : (packInfo?.state === 'error' ? '估算失败' : '正在统计…');
        const bigWarn = est && est.estimatedTotalBytes >= 50 * 1024 * 1024
            ? `<p class="xp-pack-warn">预计包体约 <b>${esc(fmtBytes(est.estimatedTotalBytes))}</b>，打包与写入可能需要数秒至数十秒，导出完成前请勿关闭页面。</p>`
            : '';
        const missingWarn = est?.missingPhotoError
            ? `<p class="xp-pack-err">检测到证据照片缺失：${esc(est.missingPhotoError)}。为避免生成残包，补齐或移除缺失照片引用前无法导出。</p>`
            : '';
        const itemsHtml = est
            ? `<div class="xp-pack-grid">
  <div class="xp-pack-item"><span>推演快照</span><b>${est.W} × ${est.H}</b><small>${est.hasHistory ? '含完整列国历史与军事日志' : '无历史推演'} · 约 ${esc(fmtBytes(est.estimatedSnapshotBytes))}</small></div>
  <div class="xp-pack-item"><span>人物与标记</span><b>${est.peopleCount} 人物 · ${est.markerCount} 标记</b><small>改名 ${est.nameCount} 处 · 嵌字 ${est.customLabelCount} 条</small></div>
  <div class="xp-pack-item"><span>标签与照片</span><b>${est.evidenceItemCount} 标签 · ${est.photoCount} 照片</b><small>${est.photoCount ? '照片体积 ' + esc(fmtBytes(est.photoBytes)) : '暂无附带照片'}</small></div>
  <div class="xp-pack-item"><span>城图与原图</span><b>${est.cityLayoutCount} 城图 · ${est.assetCount} 底图</b><small>${est.assetBytes ? '原图/底稿 ' + esc(fmtBytes(est.assetBytes)) : '纯程序或地球底图'}</small></div>
</div>`
            : `<p class="xp-note">${packInfo?.state === 'error' ? '统计失败：' + esc(packInfo.error) + ' <button type="button" class="btn ghost" data-xp="retryPack" style="margin-left:8px;height:26px;padding:0 10px;font-size:12px">重新统计</button>' : '正在统计当前世界快照、城图布局与覆盖层体积…'}</p>`;
        const appVer = String(G.Config?.APP_VERSION || '');
        const engVer = String(G.Config?.VERSION || '');
        return row('包含内容', itemsHtml, '完整世界数据包始终全量包含推演快照、城图布局、人物、标记、改名、嵌字、标签文档与照片，不设跳过开关；每块附带 SHA-256 校验，损坏即报错拒装。')
            + row('预计体积', `<div class="xp-pack-size"><b>${esc(sizeText)}</b><span>.planet-pack.zip（导入后直接点亮地图，免推演）</span></div>${bigWarn}${missingWarn}`)
            + row('版本说明', `<p class="xp-note">本数据包绑定当前引擎与规则版本（应用 <b>${esc(appVer)}</b> · 内核 <b>${esc(engVer)}</b>），仅支持在同版本下免推演导入。<br>跨版本备份或仅分享世界设定，请继续使用菜单中的「保存到世界文件」（.planet.zip 配方包）。</p>`);
    }
    function goLabel(): string {
        if (S.tab === 'pack')
            return '导出完整数据包';
        if (S.tab === 'svg')
            return '导出 SVG';
        if (S.tab === 'gray')
            return S.gray.kind === 'relief' ? '导出晕渲 ' + imageExport.formats[S.gray.format].label : `导出 ${S.gray.depth} 位 PNG`;
        if (S.tab === 'layers') {
            const n = pickedLayers().length;
            return n > 1 ? `导出 ${n} 层（ZIP）` : n ? '导出透明 PNG' : '先选图层';
        }
        const n = S.topics.picked.size;
        return n > 1 ? `导出 ${n} 张（ZIP）` : n ? '导出 ' + imageExport.formats[S.topics.format].label : '先选专题';
    }
    function draw(): void {
        const body = $('.xp-body', dlg);
        if (!body) return;
        const paneMap: Record<string, () => string> = { svg: paneSvg, gray: paneGray, topics: paneTopics, layers: paneLayers, pack: panePack };
        body.innerHTML = (paneMap[S.tab] || paneSvg)();
        if (dlg.open && S.tab !== 'pack') paintPan();
        if (S.tab === 'topics') queueMicrotask(() => loadTopicThumbs().catch(console.warn));
        dlg.querySelectorAll('.xp-tabs button').forEach((b: HTMLButtonElement) => b.setAttribute('aria-selected', String(b.dataset['tab'] === S.tab)));
        const go = $<HTMLButtonElement>('[data-xp="go"]', dlg);
        if (go) {
            go.textContent = goLabel();
            const w = world();
            const sizeAvailable = S.tab === 'svg' || S.tab === 'pack' || sizes(w.W, w.H, null, rasterFormat(S.tab)).length > 0;
            const packBlocked = S.tab === 'pack' && (packInfo?.state === 'loading' || packInfo?.state === 'error' || Boolean(packInfo?.state === 'ready' && packInfo.info?.missingPhotoError));
            go.disabled = !!job || !sizeAvailable || packBlocked
                || (S.tab === 'topics' && (!S.topics.picked.size || weatherPending()))
                || (S.tab === 'layers' && (!pickedLayers().length || borderLayersPending()));
        }
        dlg.querySelectorAll('.xp-tabs button').forEach((b: HTMLButtonElement) => { b.disabled = !!job; });
        body.classList.toggle('busy', !!job);
        keep();
    }
    function build(): void {
        dlg = document.createElement('dialog');
        dlg.className = 'xp';
        dlg.innerHTML = `<form method="dialog" class="xp-shell">
  <header class="xp-head"><div><h2>导出地图</h2><p class="xp-sub"></p></div><button type="button" class="xp-x" data-xp="close" aria-label="关闭">×</button></header>
  <nav class="xp-tabs" role="tablist">
    <button type="button" role="tab" data-tab="svg"><b>高程图</b><small>SVG 矢量 · 分层设色</small></button>
    <button type="button" role="tab" data-tab="gray"><b>灰度地形</b><small>晕渲底图 / 高程数据</small></button>
    <button type="button" role="tab" data-tab="topics"><b>专题图</b><small>PNG / JPG / WebP · 可批量</small></button>
    <button type="button" role="tab" data-tab="layers"><b>独立图层</b><small>透明 PNG · 可批量</small></button>
    <button type="button" role="tab" data-tab="pack"><b>世界数据包</b><small>完整存档 · 免推演</small></button>
  </nav>
  <div class="xp-body"></div>
  <footer class="xp-foot"><div class="xp-prog" hidden><i></i></div><span class="xp-status" aria-live="polite"></span><span class="xp-sp"></span><button type="button" class="btn ghost" data-xp="poiDoc" title="导出本世界奇观、重大工程与自然胜景Markdown典籍总表">奇观大工志</button><button type="button" class="btn ghost" data-xp="cancel" hidden>停止</button><button type="button" class="btn primary" data-xp="go"></button></footer>
</form>`;
        document.body.append(dlg);
        const shellForm = dlg.querySelector('form.xp-shell');
        shellForm?.addEventListener('submit', (e: Event) => {
            e.preventDefault();
            const ae = document.activeElement;
            if (ae instanceof HTMLInputElement) ae.blur();
        });
        G.addEventListener('planet-map-overlays', () => {
            if (dlg.open && !job && (S.tab === 'layers' || S.tab === 'topics')) draw();
        });
        dlg.addEventListener('click', (e: any) => {
            const t = e.target.closest('button,[data-topic]');
            if (e.target === dlg && !job)
                return dlg.close();
            if (!t || t.tagName !== 'BUTTON')
                return;
            if (t.dataset.xp === 'close') {
                if (job) {
                    // 仅请求中止，不提前清空 job，防止重开弹窗并发启动第二个导出抢占 Worker。
                    job.cancel();
                }
                return dlg.close();
            }
            if (t.dataset.xp === 'cancel')
                return job && job.cancel();
            if (t.dataset.xp === 'go')
                return run();
            if (job)
                return;
            if (t.dataset.xp === 'poiDoc')
                return exportPoiGazetteer();
            if (t.dataset.xp === 'retryPack') {
                packInfo = null;
                return draw();
            }
            if (t.dataset.xp === 'reset') {
                panRevision++;
                S.shift = 0;
                keep();
                return paintPan();
            }
            if (t.dataset.xp === 'auto') {
                t.disabled = true;
                const owner = S, revision = ++panRevision;
                return scanRange().then((sc: any) => {
                    if (!dlg.open || job || S !== owner || sc.d !== app().data || revision !== panRevision) return;
                    S.shift = autoShift(sc); keep(); paintPan();
                }, (error: any) => console.warn(error)).finally(() => { t.disabled = false; });
            }
            if (t.dataset.tab) {
                S.tab = t.dataset.tab;
                if (S.tab === 'pack') packInfo = null;
                status('');
                return draw();
            }
            if (t.dataset.all) {
                const group = TOPICS.find(g => g[0] === t.dataset.all);
                if (!group) return;
                const list = group[2].filter(available).map(x => x[0]), all = list.every(k => S.topics.picked.has(k));
                list.forEach((k: string) => all ? S.topics.picked.delete(k) : S.topics.picked.add(k));
                return draw();
            }
            if (t.dataset.k) {
                const v = t.dataset.v, cur = S[t.dataset.k][t.dataset.f];
                S[t.dataset.k][t.dataset.f] = typeof cur === 'number' ? +v : v;
                draw();
            }
        });
        dlg.addEventListener('change', (e: any) => {
            const t = e.target;
            if (job)
                return;
            if (t.dataset.topic) {
                t.checked ? S.topics.picked.add(t.dataset.topic) : S.topics.picked.delete(t.dataset.topic);
                return draw();
            }
            if (t.dataset.k) {
                S[t.dataset.k][t.dataset.f] = t.type === 'checkbox' ? t.checked : +t.value;
                draw();
            }
        });
        dlg.addEventListener('pointerdown', (e: any) => {
            const cv: any = e.target.closest('canvas[data-pan]');
            if (!cv || job || e.button > 0)
                return;
            e.preventDefault();
            panRevision++;
            cv.setPointerCapture(e.pointerId);
            const x0 = e.clientX, s0 = S.shift, W = world().W, cw = cv.getBoundingClientRect().width || 1;
            cv.classList.add('drag');
            const move = (ev: any) => { S.shift = mod(Math.round(s0 - (ev.clientX - x0) / cw * W), W); paintPan(); };
            const up = () => { cv.classList.remove('drag'); cv.removeEventListener('pointermove', move); cv.removeEventListener('pointerup', up); cv.removeEventListener('pointercancel', up); keep(); };
            cv.addEventListener('pointermove', move);
            cv.addEventListener('pointerup', up);
            cv.addEventListener('pointercancel', up);
        });
        dlg.addEventListener('close', () => {
            if (dlg.open) return;
            panRevision++;
            for (const key of previews.keys()) dropPreview(key);
            previewWorld = null;
            if (!job) cancelScan();
            scan = null;
        });
        dlg.addEventListener('cancel', (e: Event) => { if (job)
            e.preventDefault(); });
    }
    function status(text: string, p?: number | null): void {
        const st = $('.xp-status', dlg);
        if (st) st.innerHTML = text;
        const bar = $('.xp-prog', dlg);
        if (!bar) return;
        bar.hidden = p == null;
        if (p != null && bar.firstElementChild instanceof HTMLElement)
            bar.firstElementChild.style.width = (Math.max(0, Math.min(1, p)) * 100).toFixed(1) + '%';
    }
    let jobSeq = 0;
    let pendingReinit = false;
    let pendingOpenTab: string | undefined = undefined;
    function refreshOpenedDialog(): void {
        if (!app()?.data) return;
        const w = world();
        const sub = $('.xp-sub', dlg);
        if (sub) sub.textContent = `${w.name} · 网格 ${w.W} × ${w.H} · 每格约 ${w.km.toFixed(1)} km`;
        draw();
        if (!job) status('');
        if (dlg?.open && !job && S.tab !== 'layers' && S.tab !== 'pack' && (!scan || scan.d !== w.d)) {
            scanRange().then(() => { if (dlg.open && !job) draw(); }, (error: unknown) => console.warn(error));
        }
    }
    function open(initialTab?: string): void {
        if (!app()?.data)
            return app()?.toast?.('先创建或打开一个世界');
        if (!dlg)
            build();
        if (job && (job.cancelled || job.d !== app()?.data)) {
            // 不在旧任务未结束前强清空 job，避免并发启动第二个导出抢占 Worker；等待旧任务 finally 结束后自动重初始化。
            pendingReinit = true;
            pendingOpenTab = initialTab;
            if (!job.cancelled) job.cancel();
            if (!S) initState(initialTab);
            const w = world();
            const sub = $('.xp-sub', dlg);
            if (sub) sub.textContent = `${w.name} · 网格 ${w.W} × ${w.H} · 每格约 ${w.km.toFixed(1)} km`;
            draw();
            status('正在停止上一导出任务…', null);
            if (!dlg.open) {
                dlg.showModal();
                if (S.tab !== 'pack') paintPan();
            }
            return;
        }
        if (!job) {
            pendingReinit = false;
            pendingOpenTab = undefined;
            packInfo = null;
            initState(initialTab);
            const cancelBtn = $('[data-xp="cancel"]', dlg);
            if (cancelBtn) cancelBtn.hidden = true;
        }
        const w = world();
        const sub = $('.xp-sub', dlg);
        if (sub) sub.textContent = `${w.name} · 网格 ${w.W} × ${w.H} · 每格约 ${w.km.toFixed(1)} km`;
        draw();
        if (!job)
            status('');
        if (!dlg.open) {
            dlg.showModal();
            if (S.tab !== 'pack') paintPan();
        }
        if (S.tab !== 'layers' && S.tab !== 'pack' && (!scan || scan.d !== w.d))
            scanRange().then(() => { if (dlg.open && !job)
                draw(); }, (error: unknown) => console.warn(error));
    }
    // ---------- 导出任务 ----------
    function startJob(): { id: number; d: unknown; cancelled: boolean; t0: number; activeRenderIds: Set<number>; cancelPromise: Promise<never>; cancel(): void } {
        const activeRenderIds = new Set<number>();
        let rejectCancel!: (err: unknown) => void;
        const cancelPromise = new Promise<never>((_, reject) => { rejectCancel = reject; });
        cancelPromise.catch(() => undefined);
        const j = {
            id: ++jobSeq,
            d: app()?.data,
            cancelled: false,
            t0: performance.now(),
            activeRenderIds,
            cancelPromise,
            cancel() {
                this.cancelled = true;
                cancelScan(this.d);
                for (const rid of [...activeRenderIds]) {
                    activeRenderIds.delete(rid);
                    try { app()?.cancelRender?.(rid); } catch { /* 忽略已结束渲染 */ }
                }
                rejectCancel(CANCEL);
                if (job === this) status('正在停止…', null);
            }
        };
        job = j;
        const cancelBtn = $('[data-xp="cancel"]', dlg);
        if (cancelBtn) cancelBtn.hidden = false;
        draw();
        return j;
    }
    function endJob(j: { id: number }): void {
        if (job !== j) return;
        job = null;
        const cancelBtn = $('[data-xp="cancel"]', dlg);
        if (cancelBtn) cancelBtn.hidden = true;
        if (pendingReinit) {
            const tab = pendingOpenTab;
            pendingReinit = false;
            pendingOpenTab = undefined;
            if (app()?.data) {
                packInfo = null;
                initState(tab);
                refreshOpenedDialog();
                return;
            }
        }
        if (app()?.data) draw();
    }
    const CANCEL = new Error('已停止');
    const check = (j: { cancelled: boolean; d?: unknown }): void => {
        if (j.cancelled || (j.d !== undefined && app()?.data !== j.d))
            throw CANCEL;
    };
    async function exportWorldPackTask(j: { id: number; d: unknown; cancelled: boolean; t0: number; cancelPromise: Promise<never> }): Promise<void> {
        const a = app();
        if (typeof a?.exportWorldPack !== 'function' || typeof a?.saveWorldPackFile !== 'function') {
            throw new Error('完整世界数据包导出接口未就绪');
        }
        const result = await Promise.race([
            a.exportWorldPack((stage: string, fraction: number) => {
                if (job === j && !j.cancelled) {
                    status(`${esc(stage)} · ${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%`, fraction * 0.96);
                }
            }),
            j.cancelPromise
        ]);
        check(j);
        status('数据包 · 写入文件…', 0.98);
        const saved = await Promise.race([
            a.saveWorldPackFile(result.blob, result.suggestedName),
            j.cancelPromise
        ]);
        if (job !== j || j.cancelled)
            return;
        if (saved.cancelled) {
            status('已取消保存。');
            return;
        }
        const elapsed = fmtTime((performance.now() - j.t0) / 1000);
        status(`已导出完整世界数据包 <b>${esc(saved.fileName)}</b> · ${fmtBytes(result.blob.size)} · 用时 ${elapsed}`, 1);
    }
    async function run(): Promise<void> {
        if (job)
            return;
        const j = startJob(), w = world();
        try {
            if (S.tab === 'pack')
                await exportWorldPackTask(j);
            else if (S.tab === 'svg')
                await exportSvg(j, w);
            else if (S.tab === 'gray')
                await (S.gray.kind === 'relief' ? exportRelief(j, w) : exportGray(j, w));
            else if (S.tab === 'layers')
                await exportLayers(j, w);
            else
                await exportTopics(j, w);
        }
        catch (error) {
            if (job === j) {
                if (error === CANCEL)
                    status('已停止，没有生成文件。');
                else {
                    console.error(error);
                    status('导出失败：' + esc(error instanceof Error ? error.message : String(error)));
                }
            }
        }
        finally {
            endJob(j);
        }
    }
    function eta(j: { t0: number }, done: number, _total?: number): string {
        const el = (performance.now() - j.t0) / 1000;
        return done > 0.02 && el > 1.5 ? ` · 还需约 ${fmtTime(el * (1 - done) / done)}` : '';
    }
    async function heightField(j: { cancelled: boolean; d?: unknown }, w: { W: number; H: number }, m: number,
        onBand: (f: HeightBand, y: number, n: number, width: number, height: number) => void | Promise<void>,
        x0: number = 0, mineralBelts = false): Promise<void> {
        const ow = w.W * m, oh = w.H * m, s = 1 / m, rows = bandRows(ow);
        for (let y = 0; y < oh; y += rows) {
            check(j);
            const n = Math.min(rows, oh - y);
            const f = await heightBand({ w: ow, h: n, pad: 1, x0, y0: y * s, s, topic: 'terrain', mineralBelts: mineralBelts && !y, aux: HEIGHT_AUX });
            check(j);
            await onBand(f, y, n, ow, oh);
        }
    }
    async function exportSvg(j: ReturnType<typeof startJob>, w: any): Promise<void> {
        const o = S.svg, m = o.detail, ow = w.W * m, oh = w.H * m;
        const field = new Float32Array(ow * oh), lake = o.lakes ? new Uint8Array(ow * oh) : null;
        let mn = Infinity, mx = -Infinity;
        let belts: GeoBeltPatch[] = [];
        await heightField(j, w, m, (f, y, n) => {
            if (f.belts) belts = f.belts;
            field.set(f.height, y * ow);
            if (lake)
                lake.set(f.lake, y * ow);
            for (let i = 0; i < f.height.length; i++) {
                const v = f.height[i];
                if (v < mn)
                    mn = v;
                if (v > mx)
                    mx = v;
            }
            const p = (y + n) / oh;
            status(`读取地表 ${Math.round(p * 100)}%`, p * 0.45);
        }, S.shift, o.mineralBelts);
        check(j);
        const { levels, base } = svgLevels(), d = w.d;
        const use = levels.filter((l: { v: number }) => l.v === 0 || (l.v < mx && l.v > mn));
        const lineW = Math.max(0.35, ow / 6000);
        const measuredStrokes: Record<string, number> = {};
        const rivers = (o.rivers || o.regime) && d.rivers;
        if (rivers?.widths)
            for (const metres of new Set(d.rivers.widths) as Set<number>)
                if (metres) measuredStrokes[metres] = G.Hydro.riverWidthPixels(metres, w.km * 1000 / m);
        const opts = {
            scale: m, tol: 0.3, minArea: 1.5 * m, smooth: o.smooth, lines: o.lines, lineW, coast: o.coast, legend: o.legend,
            graticule: o.graticule ? 30 : 0, lakeColor: '#a7d3ea', baseColor: base.color, baseLabel: base.label,
            title: `${w.name} · 高程图`,
            shift: S.shift,
            desc: `${w.name}；等距圆柱投影 ${ow}×${oh}；中心经度 ${centerLon()}；每像素约 ${(w.km / m).toFixed(2)} km；海拔 ${Math.round(mn)} 至 ${Math.round(mx)} m；${use.length} 个高度档。`,
            scaleNote: `等距圆柱投影 · 每像素约 ${(w.km / m).toFixed(2)} km · 海拔 ${fmtM(mn)} 至 ${fmtM(mx)}`,
            smallLakes: o.lakes ? d.smallLakes : null,
            rivers: rivers ? { pts: rivers.pts, offs: rivers.offs, tiers: rivers.tiers, widths: rivers.widths, measuredStrokes, qth: d.qth, maxTier: m > 1 ? 3 : 2 } : null,
            hydro: o.regime && d.geo?.rivers?.regime ? { regime: d.geo.rivers.regime, colors: G.GeoAtlas.rivers, labels: G.GeoAtlas.riverName, springs: d.geo.springs || { count: 0, cell: new Int32Array(0), flow: new Uint8Array(0), kind: new Uint8Array(0) } } : null,
            belts: belts.map(b => ({ ...b, name: d.geo?.belts?.find((row: MineralBelt) => row.id === b.id)?.name ?? b.name })),
            riverW: Math.max(0.5, ow / 2600)
        };
        const worker = new Worker('app/export-worker.js?build=180010');
        const workerTask = new Promise<Blob>((resolve, reject) => {
            worker.onmessage = ({ data }: MessageEvent) => {
                if (data.type === 'progress')
                    status(`描绘 ${esc(data.label)}`, 0.45 + data.p * 0.55);
                else if (data.type === 'done')
                    resolve(data.blob);
                else
                    reject(new Error(data.message));
            };
            worker.onerror = (e: ErrorEvent) => reject(new Error(e.message || '描绘线程出错'));
            worker.onmessageerror = () => reject(new Error('无法读取高程图导出结果'));
            worker.postMessage({ w: ow, h: oh, field, lake, levels: use, opts }, [field.buffer, ...(lake ? [lake.buffer] : [])]);
        });
        const blob = await Promise.race([workerTask, j.cancelPromise]).finally(() => {
            worker.onmessage = null;
            worker.onerror = null;
            worker.onmessageerror = null;
            worker.terminate();
        });
        check(j);
        const name = `${safeName(w.name)}-高程图-${ow}x${oh}${lonTag()}.svg`;
        save(blob, name);
        status(`已导出 <b>${esc(name)}</b> · ${fmtBytes(blob.size)} · ${use.length} 个高度档 · 用时 ${fmtTime((performance.now() - j.t0) / 1000)}`, 1);
    }
    async function exportGray(j: ReturnType<typeof startJob>, w: any): Promise<void> {
        status('测算海拔范围…', 0);
        await Promise.race([scanRange(), j.cancelPromise]);
        check(j);
        if (!app()?.data)
            throw CANCEL;
        const o = S.gray, m = o.m, ow = w.W * m, oh = w.H * m, { lo, hi } = grayRange(), sixteen = o.depth === 16, top = sixteen ? 65535 : 255, k = top / (hi - lo);
        const text = {
            Title: `${w.name} 灰度高程`,
            Description: `Equirectangular heightmap ${ow}x${oh}, ${o.depth}-bit. black(0) = ${lo} m, white(${top}) = ${hi} m. elevation_m = ${lo} + value / ${top} * ${hi - lo}. ${o.range === 'land' ? 'Sea and seabed clamped to 0.' : 'Includes seabed.'}`,
            Comment: `黑 = ${lo} m，白 = ${hi} m；海拔 = ${lo} + 灰度 / ${top} × ${hi - lo}；每像素约 ${(w.km / m).toFixed(2)} km；中心经度 ${centerLon()}。`,
            Software: '星球推演 · 世界生成器'
        };
        const png = new PngStream(ow, oh, { depth: o.depth, color: 0, text });
        let mn = Infinity, mx = -Infinity, clipped = 0;
        try {
            await heightField(j, w, m, async (f: HeightBand, y: number, n: number) => {
                const H = f.height, raw = new Uint8Array(H.length * (sixteen ? 2 : 1));
                for (let i = 0; i < H.length; i++) {
                    const e = H[i];
                    if (e < mn)
                        mn = e;
                    if (e > mx)
                        mx = e;
                    let v = Math.round((Math.max(lo, e) - lo) * k);
                    if (v > top) {
                        v = top;
                        clipped++;
                    }
                    else if (v < 0)
                        v = 0;
                    if (o.range !== 'land' && e < lo)
                        clipped++;
                    if (sixteen) {
                        raw[2 * i] = v >> 8;
                        raw[2 * i + 1] = v & 255;
                    }
                    else
                        raw[i] = v;
                }
                await png.write(raw, n);
                const p = (y + n) / oh;
                status(`渲染并压缩 ${Math.round(p * 100)}%${eta(j, p)}`, p * 0.97);
            }, S.shift);
            check(j);
        }
        catch (error) {
            png.abort();
            throw error;
        }
        status('写入文件…', 0.98);
        const { blob } = await png.finish();
        check(j);
        rate['height'] = Math.min(3e7, Math.max(2e5, ow * oh / Math.max(1e-3, (performance.now() - j.t0) / 1000)));
        const name = `${safeName(w.name)}-灰度高程-${o.depth}bit-${ow}x${oh}-黑${lo}m-白${hi}m${lonTag()}.png`;
        save(blob, name);
        status(`已导出 <b>${esc(name)}</b> · ${fmtBytes(blob.size)} · 实际海拔 ${fmtM(mn)} 至 ${fmtM(mx)}${clipped ? ` · ${clipped} 个像素超出黑白点被截平` : ''} · 用时 ${fmtTime((performance.now() - j.t0) / 1000)}`, 1);
    }
    function overlayPainter(w: any, o: any, ow: number): any {
        const map = app().map, k = ow / w.W, paths = map?.paths;
        const rivers = o.rivers && paths && map.riverPaths ? map.riverPaths(o.weather?.srivers ? o.weather.season : null, o.geoView?.basinMode === 'regime') : null;
        const borders = o.borders && paths?.borders ? paths.borders : null;
        const weather = o.weather, flags = weather && (weather.wind || weather.currents || weather.pressure);
        if (!rivers && !borders && !o.graticule && !flags && !o.magic && !o.geoView)
            return null;
        const zoom = Math.max(1, ow / 2048) ** 0.7;
        const sh = o.shift || 0;
        const wrapShifts = [-w.W - sh, -sh, w.W - sh];
        return (ctx: CanvasRenderingContext2D, y: number, height: number) => {
          for (const dx of wrapShifts) {
            ctx.setTransform(k, 0, 0, k, dx * k, -y);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            if (rivers) {
                ctx.strokeStyle = o.riverColor || '#4b8fc6';
                for (let t = 0; t < 3; t++)
                    for (let i = 0; i < 5; i++) {
                        ctx.lineWidth = (0.35 + i * 0.42) * zoom * (t ? 0.8 : 1) * (o.riverK || 1) / k;
                        ctx.stroke(rivers.byTier[t].cls[i]);
                    }
                for (let t = 0; t < 3; t++)
                    map.strokeRegimeRivers(ctx, rivers.byTier[t], 1 / k, zoom * (o.riverK || 1));
                map.strokeMeasuredRivers(ctx, rivers, k, o.riverK || 1);
                if (weather?.srivers) {
                  ctx.setLineDash([2 / k, 2.5 / k]);
                  ctx.lineWidth = 0.75 / k;
                  ctx.strokeStyle = '#497fa4';
                  for (let t = 0; t < 3; t++) ctx.stroke(rivers.byTier[t].dry);
                  ctx.setLineDash([]);
                }
            }
            if (borders) {
                ctx.strokeStyle = o.borderColor || 'rgba(70,52,52,.85)';
                ctx.lineWidth = 1.1 * zoom / k;
                ctx.setLineDash([]);
                borders.country && ctx.stroke(borders.country);
                if (borders.vassal) {
                    ctx.lineWidth = 0.95 * zoom / k;
                    ctx.setLineDash([6 * zoom / k, 3.5 * zoom / k]);
                    ctx.stroke(borders.vassal);
                }
                ctx.lineWidth = 0.8 * zoom / k;
                ctx.setLineDash([4 * zoom / k, 3 * zoom / k]);
                borders.frontier && ctx.stroke(borders.frontier);
                ctx.setLineDash([]);
            }
            if (weather?.pressure && paths?.isobars?.[weather.season]) {
              ctx.strokeStyle = 'rgba(90,100,120,.5)';
              ctx.lineWidth = 0.9 / k;
              ctx.stroke(paths.isobars[weather.season]);
            }
          }
          if (o.graticule) {
            ctx.setTransform(k, 0, 0, k, 0, -y);
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.strokeStyle = o.gratColor || 'rgba(255,255,255,.6)';
            ctx.lineWidth = 0.9 * zoom / k;
            ctx.beginPath();
            for (let lon = 0; lon < 360; lon += 30) {
                const gx = mod(lon / 360 * w.W - sh, w.W);
                ctx.moveTo(gx, 0);
                ctx.lineTo(gx, w.H);
                if (gx === 0) {
                    ctx.moveTo(w.W, 0);
                    ctx.lineTo(w.W, w.H);
                }
            }
            for (let lat = 30; lat < 180; lat += 30) {
                ctx.moveTo(0, lat / 180 * w.H);
                ctx.lineTo(w.W, lat / 180 * w.H);
            }
            ctx.stroke();
          }
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          if (o.geoView) map.paintGeoMarks(ctx, o.topic, o.geoView, ow, sh, y, height);
          if (o.magic) G.MagicMap.draw(ctx, w.d, {x: -sh*k, y: -y, s:k}, ow, height, ow >= 4096 ? 2 : 1, o.magic, o.season);
          if (flags) {
            const view = { W: w.W, H: w.H, vw: ow, vh: height, dpr: 1, view: { x: -sh * k, y: -y, s: k } };
            const copies = sh ? [0, 1] : [-1, 0, 1], data = w.d;
            if (weather.currents && data.currents) G.MapView.drawCurrentPaths(ctx, view, data.currents);
            if (weather.wind && data.winds?.[weather.season]) G.MapView.drawWindArrows(ctx, view, copies, data.winds[weather.season], data.weatherGridWidth);
            if (weather.pressure && data.isobars?.[weather.season]) G.MapView.drawPressureMarks(ctx, view, data.isobars[weather.season]?.ext, copies);
          }
        };
    }
    // The worker renders the same strips for previews and all raster formats.
    async function rasterImage(j: any, w: any, ow: number, oh: number, topic: string, season: number, aux: any, ov: any, onProgress: any, output: string = 'png'): Promise<any> {
        const s = w.W / ow, rows = bandRows(ow), lines = overlayPainter(w, ov, ow);
        const symbols = topic === 'compo' ? await G.CompoMap.exportSymbols(app(), ow, ov.shift || 0, aux.humA) : null;
        const poiLayer = topic === 'poi' && (G.PoiRender || G.MapIcons) ? (ctx: any, y: number, height: number) => {
            const k = ow / w.W, sh = ov.shift || 0, d = w.d, scaleMul = Math.max(1, ow / 2048);
            const view = { W: w.W, vx: -sh * k, vy: -y, s: k, vw: ow, vh: height, lv: 2 };
            ctx.save();
            if (G.PoiRender && d.works && d.works.length) G.PoiRender.drawWorks(ctx, view, d.works, { detailed: true });
            if (G.MapIcons) {
                const margin = Math.ceil(36 * scaleMul);
                for (const cp of (sh ? [0, 1] : [-1, 0, 1])) {
                    for (const n of d.naturals || []) {
                        const px = (n.x + cp * w.W - sh) * k, py = n.y * k - y;
                        if (px < -margin || px > ow + margin || py < -margin || py > height + margin) continue;
                        G.MapIcons.drawNatural(ctx, px, py, n, { size: 8.5 * scaleMul });
                    }
                    for (const wn of d.wonders || []) {
                        if (wn.now === 'lost') continue;
                        const px = (wn.x + cp * w.W - sh) * k, py = wn.y * k - y;
                        if (px < -margin || px > ow + margin || py < -margin || py > height + margin) continue;
                        G.MapIcons.drawWonder(ctx, px, py, wn, { size: 10.5 * scaleMul });
                    }
                }
            }
            ctx.restore();
        } : null;
        const rawTrade: TradeDisplay | undefined = topic === 'trade' ? (await app().call('tradeMap', ov.geoView)).data : undefined;
        const trade: TradeDisplay | undefined = rawTrade ? (app().syncTradeNames?.(rawTrade) ?? rawTrade) : undefined;
        const paint = symbols || lines || poiLayer || trade ? (ctx: CanvasRenderingContext2D, y: number, height: number) => {
          symbols?.(ctx, y, height);
          lines?.(ctx, y, height);
          poiLayer?.(ctx, y, height);
          if (trade) {
              // 每条带使用同一幅全图的箭头位置，避免跨带重复标箭头。
              ctx.save();
              ctx.setTransform(1, 0, 0, 1, 0, -y);
              TradeView.draw(ctx, trade, (x, lat) => [(x - (ov.shift || 0)) / s, lat / s], [-1,0,1], w.W, ow, oh);
              ctx.restore();
          }
        } : null;
        const fullCanvas = output !== 'png', preview = output === 'preview';
        const transparentWater = !fullCanvas && ov.transparentWater;
        const cv = fullCanvas || paint ? document.createElement('canvas') : null;
        let ctx: any;
        if (cv) {
            cv.width = ow;
            cv.height = fullCanvas ? oh : rows;
            ctx = cv.getContext('2d', { willReadFrequently: !fullCanvas });
            if (!ctx)
                throw new Error('无法创建导出画布，请降低分辨率后重试');
        }
        const png = fullCanvas ? null : new PngStream(ow, oh, { depth: 8, color: transparentWater ? 6 : 2, text: ov.text });
        let failed = false;
        try {
            for (let y = 0; y < oh; y += rows) {
                check(j);
                const n = Math.min(rows, oh - y);
                const source = await renderBand({ w: ow, h: n, pad: 1, x0: ov.shift || 0, y0: y * s, s, topic, ...ov.geoView, season, aux, transparentWater }, j);
                check(j);
                if (ctx)
                    ctx.putImageData(new ImageData(new Uint8ClampedArray(source.buffer as ArrayBuffer, source.byteOffset, ow * n * 4), ow, n), 0, fullCanvas ? y : 0);
                if (png) {
                    let px: any = source;
                    if (paint) {
                        paint(ctx, y, n);
                        px = ctx.getImageData(0, 0, ow, n).data;
                    }
                    if (transparentWater) {
                        // Keep selected water transparent even below a line or graticule.
                        for (let i = 0; i < px.length; i += 4)
                            if (source[i + 3] === 0) px[i] = px[i + 1] = px[i + 2] = px[i + 3] = 0;
                        await png.write(px, n);
                    } else {
                        const rgb = new Uint8Array(ow * n * 3);
                        for (let i = 0, q = 0; q < rgb.length; i += 4, q += 3) {
                            rgb[q] = px[i];
                            rgb[q + 1] = px[i + 1];
                            rgb[q + 2] = px[i + 2];
                        }
                        await png.write(rgb, n);
                    }
                }
                onProgress?.((y + n) / oh);
            }
            if (png) {
                const result = await png.finish();
                check(j);
                return result;
            }
            paint?.(ctx, 0, oh);
            if (preview)
                return cv;
            const blob = await imageExport.encode(cv, output);
            let crc = 0xffffffff;
            const chunkSize = 1024 * 1024;
            for (let offset = 0; offset < blob.size; offset += chunkSize) {
                check(j);
                crc = crcUpdate(crc, new Uint8Array(await blob.slice(offset, offset + chunkSize).arrayBuffer()));
            }
            check(j);
            return { blob, crc: (crc ^ 0xffffffff) >>> 0, size: blob.size };
        }
        catch (error) {
            failed = true;
            png?.abort();
            throw error;
        }
        finally {
            if (cv && (!preview || j.cancelled || failed)) {
                cv.width = 0;
                cv.height = 0;
            }
        }
    }
    async function exportRelief(j: any, w: any): Promise<void> {
        const o = S.gray, m = o.m, ow = w.W * m, oh = w.H * m;
        const ov = Object.assign(reliefOverlay(o), { shift: S.shift, text: { Title: `${w.name} · 晕渲底图`, Description: `Shaded relief ${ow}x${oh}, equirectangular, ~${(w.km / m).toFixed(2)} km/px, center longitude ${centerLon()}.`, Software: '星球推演 · 世界生成器' } });
        const r = await rasterImage(j, w, ow, oh, 'terrain', 0, reliefAux(o, ow), ov, (p: number) => status(`渲染并压缩 ${Math.round(p * 100)}%${eta(j, p)}`, p * 0.98), o.format);
        rate['map'] = Math.min(3e7, Math.max(2e5, ow * oh / Math.max(1e-3, (performance.now() - j.t0) / 1000)));
        const name = `${safeName(w.name)}-晕渲底图-${o.sea === 'gray' ? '灰' : '蓝'}-${ow}x${oh}${lonTag()}.${o.format}`;
        save(r.blob, name);
        status(`已导出 <b>${esc(name)}</b> · ${fmtBytes(r.blob.size)} · 用时 ${fmtTime((performance.now() - j.t0) / 1000)}`, 1);
    }
    async function exportTopics(j: any, w: any): Promise<void> {
        const o = S.topics, m = o.m, ow = w.W * m, oh = w.H * m, format = o.format;
        const picked = [...topicOptions.keys()].filter(k => o.picked.has(k)).map(exportTopicView), files: { name: string; blob: Blob }[] = [];
        const transparentWater = format === 'png' && (o.transparentSea || o.transparentLakes)
            ? { sea: o.transparentSea, lakes: o.transparentLakes } : null;
        const waterTag = transparentWater ? (o.transparentSea && o.transparentLakes ? '-水域透明' : o.transparentSea ? '-海洋透明' : '-湖泊透明') : '';
        const a = app(), baseAux = Object.assign(a.auxObj(), { dpr: 1, gray: false });
        for (const [index, { topic, label, season, geoView }] of picked.entries()) {
            check(j);
            const weather = topic === 'ocean' ? { ...a.weatherForTopic(topic), season } : topic === 'scurrent' ? { currents: a.weatherForTopic(topic).currents, season } :
              ['sprecip', 'stemp', 'smonsoon'].includes(topic) ? { ...a.weatherForTopic(topic), currents: false, season } : null;
            const aux = { ...baseAux, ...a.auxForTopic(topic), dpr: 1, gray: false, humA: topic === 'compo' ? a.aux.humA : 0 };
            if (transparentWater) aux.lakes = true;
            const ov = { ...o, topic, geoView, shift: S.shift, transparentWater, weather, magic: topic === 'magic' && a.magic, season, riverColor: topic === 'compo' ? '#4d7590' : undefined, text: rasterText(w, label) };
            const file = await rasterImage(j, w, ow, oh, topic, season, aux, ov, (fraction: number) => {
                const progress = (index + fraction) / picked.length;
                const batch = picked.length > 1 ? '第 ' + (index + 1) + '/' + picked.length + ' 张 · ' : '';
                status(batch + esc(label) + ' ' + Math.round(fraction * 100) + '%' + eta(j, progress), progress * 0.98);
            }, format);
            const name = [safeName(w.name), safeName(label), ow + 'x' + oh + lonTag() + waterTag].join('-') + '.' + format;
            files.push({ name, ...file });
        }
        rate['map'] = Math.min(3e7, Math.max(2e5, picked.length * ow * oh / Math.max(1e-3, (performance.now() - j.t0) / 1000)));
        saveRasterSet(j, files, `${safeName(w.name)}-专题图-${files.length}张-${ow}x${oh}${lonTag()}${waterTag}.zip`);
    }
    function rasterText(w: { name: string }, label: string): Record<string, string> {
        return { Title: w.name + ' · ' + label, Projection: 'equirectangular', LongitudeShift: String(S.shift), Software: '星球推演 · 世界生成器' };
    }
    async function exportLayers(j: any, w: any): Promise<void> {
        const m = S.topics.m, ow = w.W * m, oh = w.H * m, rows = bandRows(ow);
        const paths = app().map.paths, picked = pickedLayers(), files: any[] = [];
        const canvas = document.createElement('canvas');
        canvas.width = ow;
        canvas.height = rows;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('无法创建图层画布，请降低分辨率后重试');
        try {
            for (const [index, [key, label]] of picked.entries()) {
                const paint = layerExport.painter(key, { width: w.W, outputWidth: ow, shift: S.shift }, paths, w.d.cities || [], app().customLabels || []);
                const png = new PngStream(ow, oh, { depth: 8, color: 6, text: rasterText(w, label) });
                try {
                    for (let y = 0; y < oh; y += rows) {
                        check(j);
                        const n = Math.min(rows, oh - y);
                        ctx.setTransform(1, 0, 0, 1, 0, 0);
                        ctx.clearRect(0, 0, ow, n);
                        paint(ctx, y, n);
                        await png.write(ctx.getImageData(0, 0, ow, n).data, n);
                        const p = (index + (y + n) / oh) / picked.length;
                        status(`${esc(label)} · 第 ${index + 1}/${picked.length} 层`, p * 0.98);
                        await new Promise(resolve => setTimeout(resolve, 0));
                    }
                    check(j);
                    const file = await png.finish();
                    const name = `${safeName(w.name)}-${label}图层-${ow}x${oh}${lonTag()}.png`;
                    files.push({ name, ...file });
                } catch (error) {
                    png.abort();
                    throw error;
                }
            }
            saveRasterSet(j, files, `${safeName(w.name)}-独立图层-${files.length}层-${ow}x${oh}${lonTag()}.zip`);
        } finally {
            canvas.width = 0;
            canvas.height = 0;
        }
    }
    function saveRasterSet(j: any, files: any[], zipName: string): void {
        check(j);
        let blob: any, name: any;
        const total2 = files.reduce((s2: number, f: { size: number }) => s2 + f.size, 0);
        if (files.length === 1) {
            blob = files[0].blob;
            name = files[0].name;
        }
        else if (total2 < 3.9e9) {
            blob = zipStore(files);
            name = zipName;
        }
        if (blob) {
            save(blob, name);
            status(`已导出 <b>${esc(name)}</b> · ${fmtBytes(blob.size)} · 用时 ${fmtTime((performance.now() - j.t0) / 1000)}`, 1);
        }
        else { // 超过 ZIP 上限：逐张下载
            for (const f of files)
                save(f.blob, f.name);
            status(`已分别导出 ${files.length} 个文件 · 共 ${fmtBytes(total2)}`, 1);
        }
    }
    function exportPoiGazetteer(): void {
        const a = app(), d = a && a.data;
        if (!d) return;
        const wn = d.wonders || [], wk = d.works || [], nt = d.naturals || [], wl = d.wonderLists || [];
        const st = G.PoiUI && G.PoiUI.STATE_LABEL || {};
        const fmtY = (y: number) => G.HistoryDate ? G.HistoryDate.label(y) : `第 ${y} 年`;
        const wName = (document.getElementById('worldName')?.textContent || '未命名世界').trim();
        const md = [`# ${wName} · 奇观、重大工程与自然胜景志`, '', `> 生成自 星球推演 ${G.Config.APP_VERSION} · 共收录奇观 ${wn.length} 座、重大工程 ${wk.length} 项、自然胜景 ${nt.length} 处。`, ''];
        const row = (...cells: unknown[]) => md.push('| ' + cells.map(v => String(v ?? '').replace(/\|/g, '｜').replace(/[\r\n]+/g, ' ').trim() || '—').join(' | ') + ' |');
        const nameOf = (k: string, fb: string) => typeof a.nameOf === 'function' ? a.nameOf(k, fb) : fb;
        if (wl.length) {
            md.push('## 一、历代世界奇观榜', '');
            for (const ls of wl) {
                md.push(`### ${ls.title || '世界奇观榜'}（${fmtY(ls.year)}）`, '');
                (ls.items || []).forEach(({ id }: { id: string | number }, i: number) => {
                    const o = wn.find((x: { id: string | number }) => x.id === id);
                    if (o) md.push(`${i + 1}. **${nameOf('wonder:' + o.id, o.name)}**（${o.form || o.base} · ${st[o.now] || o.now} · 营造国：${o.builder?.country || '古国'}）`);
                });
                md.push('');
            }
        }
        md.push('## 二、奇观总录', '', '| 名称 | 形制 | 状态 | 营造国 | 年代 | 声望 | 传说 / 备注 |', '|---|---|---|---|---|---:|---|');
        for (const o of wn) {
            row(nameOf('wonder:' + o.id, o.name), o.form || o.base, st[o.now] || o.now, o.builder?.country || '古国',
                `${fmtY(o.start)}–${Number.isFinite(o.done) ? fmtY(o.done) : '未完工'}`, o.prestige ?? 70, o.legend || o.core);
        }
        md.push('', '## 三、重大工程总录', '', '| 名称 | 类别 | 状态 | 主修国 | 长度/规模 | 年代 | 历史实效 |', '|---|---|---|---|---|---|---|');
        for (const k of wk) {
            if (!G.PoiUI) break;
            // 工程段按地理走向排列，始修段不一定排在首位。
            const parts = (k.segs || []).map((_seg: unknown, i: number) => G.PoiUI.workProfile(k, i));
            if (!parts.length) {
                row(nameOf('work:' + k.id, k.name), k.cat || '工程', st[k.now] || k.now, k.builder?.country || '历代王朝', '—', Number.isFinite(k.start) ? fmtY(k.start) : '—', '—');
                continue;
            }
            const first = parts.reduce((acc: any, b: any) => acc.seg0.start <= b.seg0.start ? acc : b);
            const effects = parts.map(({ seg0, effTags }: any, i: number) =>
                (parts.length > 1 ? `第${i + 1}段：` : '') + (seg0.siteLost ? '原址已失效' : effTags.join('、')));
            row(nameOf('work:' + k.id, k.name), `${first.cat.name} · ${first.proto.name}`, st[k.now] || k.now,
                first.seg0.builder?.country || '历代王朝', first.kpiVal, fmtY(first.seg0.start), effects.join('。'));
        }
        md.push('', '## 四、自然胜景总录', '', '| 名称 | 类别 | 规模参数 | 圣地 / 概述 |', '|---|---|---|---|');
        for (const n of nt) {
            if (!G.PoiUI) break;
            const { facts, metricLabel, metricVal, prose } = G.PoiUI.naturalProfile(a, n);
            const info = Object.fromEntries(facts);
            const holy = info['宗教圣地'] ? `宗教圣地：${info['宗教圣地']}。` : '';
            row(nameOf('natural:' + n.id, n.name), info['地貌分类'], `${metricLabel} ${metricVal}`, holy + prose);
        }
        const blob = new Blob([md.join('\n')], { type: 'text/markdown;charset=utf-8' });
        const safeWName = wName.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/[. ]+$/g, '').trim().slice(0, 100) || '世界';
        save(blob, `${safeWName}-奇观大工志.md`);
        status(`已导出《${esc(wName)} · 奇观大工志.md》`, 1);
    }
    function close(): void {
        if (job) job.cancel();
        if (dlg?.open) dlg.close();
    }
    G.ExportStudio = { open, close, _png: PngStream, _zip: zipStore, _state: () => S };
})(window);
