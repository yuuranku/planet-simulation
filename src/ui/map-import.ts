/* 普通图片先自动转换为高度图；原图和推演输入分别保存。 */
interface MapImportScope {
    WorldAssets: {
        get(hash: string): Promise<Blob>;
        put(file: File): Promise<{ hash: string; name: string; mime: string; byteLength: number }>;
    };
    TerrainImport: any;
    PngDecoder: {
        rgba(bytes: Uint8Array): { width: number; height: number; bitDepth: number; data: Uint8Array | Uint16Array };
    };
    Config: { gridOf(state: unknown): { W: number; H: number } };
    MapImport: object;
    [key: string]: unknown;
}

(function (G: MapImportScope) {
    'use strict';
    const drafts = new WeakMap();
    const domOwners = new WeakMap<Element, unknown>();
    const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));
    const esc = (value: unknown) => String(value).replace(/[&<>"']/g, (c: string) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
    const seaPercent = (m: { seaGray: number; bitDepth: number }) => m.seaGray * 100 / (2 ** m.bitDepth - 1);
    const meters = (value: number) => `${Math.round(value).toLocaleString('zh-CN')} 米`;
    interface GrayDraft {
        gray: Uint8Array | Uint16Array | null;
        histogramGray?: Uint8Array | Uint16Array;
        histogram?: Uint32Array;
    }
    function landCount(d: GrayDraft, m: { bitDepth: number; invert: boolean; seaGray: number }): number | null {
        if (!d.gray)
            return null;
        if (!d.histogram || d.histogramGray !== d.gray) {
            const histogram = new Uint32Array(2 ** m.bitDepth + 1);
            for (const value of d.gray)
                histogram[value + 1]++;
            for (let i = 1; i < histogram.length; i++)
                histogram[i] += histogram[i - 1];
            d.histogram = histogram;
            d.histogramGray = d.gray;
        }
        return m.invert ? d.histogram[Math.ceil(m.seaGray)] : d.gray.length - d.histogram[Math.floor(m.seaGray) + 1];
    }
    interface ImportState { terrainInput?: unknown; [key: string]: unknown }
    function state(st: ImportState) {
        let d = drafts.get(st);
        if (!d) {
            d = { input: st.terrainInput || null, gray: null, pending: false, failed: false, messageBad: false, message: '', serial: 0, frame: 0 };
            drafts.set(st, d);
        }
        return d;
    }
    function level(value: number) {
        if (value === 0)
            return '保留图纸：按调整后的海陆与高程生成。';
        if (value <= 25)
            return '轻度修整：细修岸线，平滑地形，补充小范围起伏。';
        if (value <= 50)
            return '地理补全：逐步加入造山与盆地。';
        if (value < 100)
            return '强化自然过程：明显重塑山脉、盆地，加入侵蚀。';
        return '深度重塑山脉与盆地，消除岸线的像素台阶；保留大陆轮廓、小岛与水道，也可形成新湖。';
    }
    function html(st: ImportState) {
        const d = state(st), m = d.input, accept = 'image/png,image/jpeg,image/webp,image/bmp,.png,.jpg,.jpeg,.webp,.bmp';
        const slider = (key: string, label: string, min: number, max: number, step: number, value: number | string, out: number | string, note: string, outAttr: string) => `<div class="mi-slider"><label><span>${label}</span><input data-map-key="${key}" type="range" min="${min}" max="${max}" step="${step}" value="${value}"><b ${outAttr}>${out}</b></label><small${key === 'intervention' ? ' data-map-level' : ''}>${note}</small></div>`;
        return `<div class="q mi-wrap" data-map-import aria-busy="${d.pending}">
      <label class="mi-drop${m ? ' has' : ''}${d.pending ? ' busy' : ''}"><input data-map-file type="file" accept="${accept}" aria-label="${m || d.pending ? '更换世界地图图片' : '上传世界地图图片'}">
        <svg viewBox="0 0 48 48"><rect x="6" y="10" width="36" height="28" rx="4"/><path d="M6 32l10-10 8 7 6-5 12 9"/><circle cx="33" cy="18" r="3"/></svg>
        <span><b>${d.pending ? '正在处理图片…' : m ? '更换图片' : '选择或拖入一张世界地图'}</b><small>PNG、JPG、WebP、BMP · 彩色地图或灰度高度图都可以 · 宽幅（2:1）效果最好</small></span>
      </label>
      <p data-map-message role="status" aria-live="polite" class="mi-msg${d.failed || d.messageBad ? ' bad' : ''}">${esc(d.message || (m ? '已处理：可以继续设置世界。' : ''))}</p>
      ${m ? `<div data-map-ready>
        <p class="mi-file">${esc((m.source?.asset || m.asset).name)}</p>
        ${m.source ? `<label>原图解读方式 <select data-map-method ${d.pending ? 'disabled' : ''}>
          <option value="grayscale" ${m.processing.method === 'grayscale' ? 'selected' : ''}>按高程读取</option>
          <option value="color-map" ${m.processing.method === 'color-map' ? 'selected' : ''}>按彩色地图估算</option>
        </select></label><p class="mi-foot">使用灰度高度图时请选择高程，线稿与彩色地图请选择估算。切换时用原图重算，保留海平面与地形设置。</p>` : ''}
        <div class="mi-previews"><figure><canvas data-map-preview width="512" height="256"></canvas><figcaption>地形预览</figcaption></figure><figure><canvas data-map-gray-preview width="512" height="256"></canvas><figcaption>自动高度图 · 越亮越高</figcaption></figure></div>
        <p data-map-coverage role="status" aria-live="polite" class="mi-cov">正在更新地形预览…</p>
        <div class="mi-group"><h6>海陆与高程</h6>
        ${slider('seaGray', '海平面', 0, 100, 0.1, seaPercent(m).toFixed(1), seaPercent(m).toFixed(1) + '%', '调高会淹没低地、扩大海与湖；调低会露出陆地。', 'data-map-sea-value')}
        ${slider('maxElevation', '地形起伏', 500, 12000, 100, m.maxElevation, meters(m.maxElevation), '图纸高程的最高值，海底同比调整；算法介入后仍可能继续造山。', 'data-map-height-value')}</div>
        <div class="mi-group"><h6>算法介入</h6>
        ${slider('intervention', '介入程度', 0, 100, 1, m.intervention, m.intervention, level(m.intervention), 'data-map-value')}</div>
        <p class="mi-foot">彩色图的高程由画面估算。原图完整保留，非宽幅图片会保持比例补齐海域。</p>
        <button class="btn ghost mi-alt" data-map-remove type="button">不用图纸，改为程序生成</button></div>` : `<button class="btn ghost mi-alt" data-map-remove type="button">不用图纸，改为程序生成</button>`}</div>`;
    }
    interface ProcessedImage {
        input: { bitDepth: number; seaGray: number };
        gray: Uint16Array;
        landFraction: number;
    }
    function processFile(file: unknown, grid: { W: number; H: number }, { signal, method = 'auto', onProgress = () => { } }: { signal?: AbortSignal; method?: string; onProgress?: (msg: string) => void } = {}) {
        if (!(file instanceof Blob) || !file.size || file.size > 128 * 1024 * 1024)
            return Promise.reject(new Error('请选择 128 MB 以内的图片。'));
        return new Promise<ProcessedImage>((resolve, reject) => {
            let worker: Worker;
            try {
                worker = new Worker('app/image-import-worker.js?build=180010');
            } catch (err: unknown) {
                reject(err instanceof Error ? err : new Error('无法启动图片处理线程，请重试。'));
                return;
            }
            let finished = false;
            const timer = setTimeout(() => done(new Error('图片处理超时，请缩小图片尺寸后重试。')), 90000);
            const done = (error: unknown, value?: ProcessedImage) => {
                if (finished) return;
                finished = true;
                clearTimeout(timer);
                worker.terminate();
                signal?.removeEventListener('abort', abort);
                if (value) resolve(value);
                else reject(error);
            };
            const abort = () => done(new DOMException('图片处理已取消', 'AbortError'));
            signal?.addEventListener('abort', abort, { once: true });
            if (signal?.aborted) {
                abort();
                return;
            }
            worker.onerror = event => { event.preventDefault(); done(new Error('图片处理失败，请重新选择图片。')); };
            worker.onmessageerror = () => done(new Error('图片处理结果无法读取，请重试。'));
            worker.onmessage = async ({ data }) => {
                if (data.type === 'progress') {
                    onProgress(data.message);
                    return;
                }
                if (data.type === 'error') {
                    done(new Error(data.message));
                    return;
                }
                if (data.type !== 'ready')
                    return;
                try {
                    if (finished || signal?.aborted)
                        return;
                    onProgress('正在保存原图与高度图…');
                    const original = new File([file], file instanceof File && file.name || '世界地图', { type: data.mime });
                    const heightmap = new File([data.bytes], '自动高度图.png', { type: 'image/png' });
                    const [sourceAsset, asset] = await Promise.all([G.WorldAssets.put(original), G.WorldAssets.put(heightmap)]);
                    if (finished || signal?.aborted)
                        return;
                    const input = G.TerrainImport.validateInput({ version: 1, kind: 'heightmap-png', bitDepth: 16, asset,
                        source: { asset: sourceAsset, width: data.sourceWidth, height: data.sourceHeight },
                        processing: { method: data.method, sourceRect: data.sourceRect },
                        width: data.width, height: data.height, projection: 'equirectangular', seaGray: data.seaGray,
                        minElevation: data.minElevation, maxElevation: data.maxElevation, invert: false,
                        intervention: 0, protectCoast: true, protectIslands: true, protectLakes: true, regions: [] });
                    done(null, { input, gray: data.gray, landFraction: data.landFraction });
                }
                catch (error) {
                    done(error);
                }
            };
            try {
                worker.postMessage({ file, grid: { W: grid.W, H: grid.H }, method });
            } catch (err: unknown) {
                done(err instanceof Error ? err : new Error('图片发送至处理线程失败，请重试。'));
            }
        });
    }
    async function read(blob: Blob) {
        const bytes = new Uint8Array(await blob.arrayBuffer()), header = G.TerrainImport.inspectPNG(bytes), decoded = G.PngDecoder.rgba(bytes);
        if (decoded.width !== header.width || decoded.height !== header.height || decoded.bitDepth !== header.bitDepth)
            throw new Error('高度图样本与文件头不一致。');
        return decoded;
    }
    interface PreparedRaster {
        width: number;
        height: number;
        gray: Uint8Array | Uint16Array;
    }
    const prepareInFlight = new Map<string, Promise<PreparedRaster>>();
    function prepare(input: unknown): Promise<PreparedRaster> {
        const m = G.TerrainImport.validateInput(input);
        const cacheKey = `${m.asset.hash}:${m.asset.byteLength}:${m.width}x${m.height}:${m.bitDepth}`;
        const existing = prepareInFlight.get(cacheKey);
        if (existing)
            return existing;
        const run = async (): Promise<PreparedRaster> => {
            const blob = await G.WorldAssets.get(m.asset.hash);
            if (blob.size !== m.asset.byteLength)
                throw new Error('高度图文件长度与清单不一致。');
            const decoded = await read(blob);
            if (decoded.width !== m.width || decoded.height !== m.height || decoded.bitDepth !== m.bitDepth)
                throw new Error('高度图样本与清单不一致。');
            return G.TerrainImport.decodePixels(decoded.data, m);
        };
        const task = run();
        prepareInFlight.set(cacheKey, task);
        const cleanup = () => {
            if (prepareInFlight.get(cacheKey) === task)
                prepareInFlight.delete(cacheKey);
        };
        task.then(cleanup, cleanup);
        return task;
    }
    async function paint(st: ImportState, root: HTMLElement) {
        const d = state(st), m = d.input;
        if (!m)
            return;
        try {
            const gray = d.gray || (await prepare(m)).gray;
            if (!root.isConnected || d.input !== m)
                return;
            d.gray = gray;
            if (d.failed) {
                d.failed = false;
                if (d.messageBad) message(st, '', false);
            }
            const land = landCount(d, m);
            if (land === null) return;
            for (const selector of ['[data-map-preview]', '[data-map-gray-preview]']) {
                const canvas = root.querySelector<HTMLCanvasElement>(selector);
                if (!canvas)
                    continue;
                if (selector === '[data-map-gray-preview]' && d.grayCanvas === canvas && d.grayPainted === gray)
                    continue;
                const ctx = canvas.getContext('2d')!, image = ctx.createImageData(canvas.width, canvas.height);
                const mask = selector === '[data-map-preview]' ? new Uint8Array(canvas.width * canvas.height) : null;
                for (let y = 0; y < canvas.height; y++)
                    for (let x = 0; x < canvas.width; x++) {
                        const i = Math.min(m.height - 1, Math.floor((y + .5) * m.height / canvas.height)) * m.width + Math.min(m.width - 1, Math.floor((x + .5) * m.width / canvas.width)), k = (y * canvas.width + x) * 4;
                        if (selector === '[data-map-gray-preview]')
                            image.data[k] = image.data[k + 1] = image.data[k + 2] = Math.round(gray[i] * 255 / (2 ** m.bitDepth - 1));
                        else {
                            const h = G.TerrainImport.grayElevation(gray[i], m);
                            if (h <= 0) {
                                const depth = Math.min(1, -h / 6000);
                                image.data[k] = 120 - 65 * depth;
                                image.data[k + 1] = 182 - 65 * depth;
                                image.data[k + 2] = 201 - 45 * depth;
                            }
                            else {
                                if (mask) mask[k >> 2] = 1;
                                const t = Math.min(1, h / 6000);
                                image.data[k] = 133 + 108 * t;
                                image.data[k + 1] = 167 + 69 * t;
                                image.data[k + 2] = 110 + 112 * t;
                            }
                        }
                        image.data[k + 3] = 255;
                    }
                if (mask) {
                    // 与推演共用环绕连通规则，标注按预览尺寸估算的内湖与小岛。
                    const W = canvas.width, H = canvas.height, lakes = G.TerrainImport.inlandLakes(mask, W, H);
                    const color = (i: number,r: number,g: number,b: number) => { image.data[i*4]=r; image.data[i*4+1]=g; image.data[i*4+2]=b; };
                    for (let i = 0; i < lakes.length; i++)
                        if (lakes[i]) color(i, 48, 211, 222);
                    G.TerrainImport.components(mask, W, H, true, (cells: readonly number[]) => {
                        if (cells.length <= Math.max(8, mask.length * .0012))
                            for (const i of cells) color(i, 255, 202, 83);
                    });
                }
                ctx.putImageData(image, 0, 0);
                if (selector === '[data-map-gray-preview]') {
                    d.grayCanvas = canvas;
                    d.grayPainted = gray;
                }
                else {
                    const coverage = root.querySelector('[data-map-coverage]'), fraction = land / gray.length;
                    if (coverage)
                        coverage.textContent = `预览陆地约 ${(fraction * 100).toFixed(1)}% · 水域约 ${((1 - fraction) * 100).toFixed(1)}% · 高程 ${meters(m.minElevation)} 至 ${meters(m.maxElevation)} · 亮青为内湖，金黄为小岛`;
                }
            }
        }
        catch (error: unknown) {
            if (root.isConnected && d.input === m) {
                d.failed = true;
                message(st, error instanceof Error ? error.message : String(error));
            }
        }
    }
    function schedulePaint(st: Record<string, unknown>, root: HTMLElement) {
        const d = state(st);
        if (d.frame)
            return;
        d.frame = requestAnimationFrame(() => { d.frame = 0; if (root.isConnected)
            paint(st, root); });
    }
    function isOwnedContainer(d: { container?: ParentNode }): boolean {
        const root = d.container?.querySelector('[data-map-import]');
        return !root || !domOwners.has(root) || domOwners.get(root) === d;
    }
    function message(st: ImportState, text: string, bad = false) {
        const d = state(st);
        d.message = text;
        d.messageBad = bad;
        if (!isOwnedContainer(d)) return;
        const el = d.container?.querySelector('[data-map-message]');
        if (el) {
            el.textContent = text;
            el.classList.toggle('bad', bad || d.failed);
        }
    }
    function redraw(st: Record<string, unknown>) {
        const d = state(st);
        if (d.frame) {
            if (typeof cancelAnimationFrame === 'function')
                cancelAnimationFrame(d.frame);
            d.frame = 0;
        }
        const root = d.container?.querySelector('[data-map-import]');
        if (!root || (domOwners.has(root) && domOwners.get(root) !== d))
            return;
        const holder = document.createElement('div');
        holder.innerHTML = html(st);
        const nextRoot = holder.firstElementChild;
        if (!nextRoot) return;
        root.replaceWith(nextRoot);
        bind(d.container, st);
    }
    function cancel(st: { [key: string]: unknown } | null | undefined) {
        if (!st) return;
        const d = drafts.get(st);
        if (!d) return;
        d.serial++;
        d.warmingSerial = undefined;
        d.warmingInput = undefined;
        d.controller?.abort();
        d.controller = null;
        if (d.frame) {
            if (typeof cancelAnimationFrame === 'function')
                cancelAnimationFrame(d.frame);
            d.frame = 0;
        }
        if (d.pending) {
            d.pending = false;
            if (!d.input) {
                d.failed = true;
                d.message = '处理已取消，请重新上传图片。';
            } else {
                d.message = '已取消重算，继续使用上次结果。';
            }
        }
    }
    function bind(container: ParentNode, st: ImportState) {
        const root = container.querySelector<HTMLElement>('[data-map-import]');
        if (!root)
            return;
        const d = state(st);
        d.container = container;
        domOwners.set(root, d);
        root.addEventListener('change', async (event: Event) => {
            const t = event.target as HTMLInputElement;
            if (t.matches('[data-map-method]')) {
                const prevSerial = d.serial;
                t.disabled = true;
                let aborted = false;
                try {
                    await ensureGrid(st, t.value);
                }
                catch (error: unknown) {
                    const errObj = error instanceof Error ? error : new Error(String(error));
                    if (errObj.name === 'AbortError') { aborted = true; return; }
                    message(st, '原图重算失败，已保留上次结果。' + errObj.message, true);
                }
                finally {
                    // ensureGrid 会将 d.serial 自增 1；只有被后续新任务覆盖（d.serial > prevSerial + 1）时才跳过重绘。
                    if (!aborted && (d.serial === prevSerial || d.serial === prevSerial + 1) && root.isConnected) redraw(st);
                    else if (t.isConnected) t.disabled = false;
                }
                return;
            }
            if (!t.matches('[data-map-file]'))
                return;
            const file = t.files?.[0];
            t.value = '';
            if (!file)
                return;
            cancel(st);
            const serial = d.serial, controller = new AbortController();
            d.controller = controller;
            d.input = null;
            d.gray = null;
            d.pending = true;
            d.failed = false;
            d.messageBad = false;
            delete st.terrainInput;
            d.message = '正在读取图片…';
            redraw(st);
            try {
                const result = await processFile(file, G.Config.gridOf(st), { signal: controller.signal, onProgress: (text: string) => { if (serial === d.serial)
                        message(st, text); } });
                if (serial !== d.serial)
                    return;
                st.terrainInput = d.input = result.input;
                d.gray = result.gray;
                d.pending = false;
                d.messageBad = false;
                d.message = '已处理：海陆与高度图已生成，可以继续设置世界。';
                redraw(st);
            }
            catch (error: unknown) {
                if (serial !== d.serial)
                    return;
                d.pending = false;
                d.failed = true;
                d.messageBad = true;
                d.message = error instanceof Error ? error.message : String(error);
                redraw(st);
            }
            finally {
                if (serial === d.serial)
                    d.controller = null;
            }
        });
        root.addEventListener('input', event => {
            const t = event.target;
            if (!(t instanceof HTMLInputElement)) return;
            const key = t.dataset['mapKey'], value = Number(t.value);
            if (!d.input || !Number.isFinite(value))
                return;
            if (key === 'intervention') {
                d.input.intervention = clamp(value, 0, 100);
                root.querySelector('[data-map-value]')!.textContent = d.input.intervention;
                root.querySelector('[data-map-level]')!.textContent = level(d.input.intervention);
            }
            else if (key === 'seaGray') {
                const maximum = 2 ** d.input.bitDepth - 1;
                d.input.seaGray = clamp(Math.round(value * maximum / 100), 1, maximum - 1);
                root.querySelector('[data-map-sea-value]')!.textContent = `${seaPercent(d.input).toFixed(1)}%`;
                const land = landCount(d, d.input);
                if (land !== null) {
                    const invalid = land === 0 || land === d.gray.length;
                    message(st, land === 0 ? '当前海平面使地图全部成为水域，请调低海平面。' : land === d.gray.length ? '当前海平面使地图全部成为陆地，请调高海平面。' : '已处理：海陆与高程已按当前设置更新。', invalid);
                }
                schedulePaint(st, root);
            }
            else if (key === 'maxElevation') {
                const height = clamp(value, 500, 12000);
                d.input.minElevation = clamp(d.input.minElevation * height / d.input.maxElevation, -30000, -0.01);
                d.input.maxElevation = height;
                root.querySelector('[data-map-height-value]')!.textContent = meters(height);
                schedulePaint(st, root);
            }
            else
                return;
            st.terrainInput = d.input;
        });
        root.addEventListener('click', event => {
            if (!(event.target instanceof Element) || !event.target.closest('[data-map-remove]'))
                return;
            cancel(st);
            delete st.terrainInput;
            d.input = null;
            d.gray = null;
            d.failed = false;
            d.message = '';
            container.dispatchEvent(new CustomEvent('mapinputchanged', { detail: { source: 'procedural' } }));
        });
        paint(st, root);
    }
    async function ensureGrid(st: any, method = st.terrainInput?.processing?.method) {
        const m = st.terrainInput, grid = G.Config.gridOf(st);
        if (!m?.source || (m.width === grid.W && m.height === grid.H && method === m.processing.method))
            return;
        const d = state(st), controller = new AbortController(), serial = ++d.serial;
        d.controller?.abort();
        d.controller = controller;
        d.pending = true;
        try {
            message(st, '正在按世界设置适配高度图…');
            const blob = await G.WorldAssets.get(m.source.asset.hash);
            const result = await processFile(new File([blob], m.source.asset.name, { type: m.source.asset.mime }), grid, { method, signal: controller.signal, onProgress: (text: string) => { if (serial === d.serial)
                    message(st, text); } });
            if (serial !== d.serial)
                throw new DOMException('图片处理已取消', 'AbortError');
            const seaMax = Math.max(1, 2 ** result.input.bitDepth - 2);
            let seaGray = Math.max(1, Math.min(seaMax, Math.round(seaPercent(m) * (2 ** result.input.bitDepth - 1) / 100)));
            const probeDraft: GrayDraft = { gray: result.gray };
            const keptLand = landCount(probeDraft, { bitDepth: result.input.bitDepth, invert: m.invert, seaGray });
            const seaAdjusted = keptLand === 0 || keptLand === result.gray.length;
            if (seaAdjusted)
                seaGray = result.input.seaGray;
            const input = G.TerrainImport.validateInput({ ...result.input,
                seaGray, minElevation: m.minElevation, maxElevation: m.maxElevation, invert: m.invert,
                intervention: m.intervention, protectCoast: m.protectCoast, protectIslands: m.protectIslands, protectLakes: m.protectLakes, regions: m.regions });
            st.terrainInput = d.input = input;
            d.gray = result.gray;
            d.histogram = probeDraft.histogram;
            d.histogramGray = probeDraft.histogramGray;
            d.failed = false;
            d.messageBad = false;
            d.message = seaAdjusted ? '已处理：高度图已重算，并按新结果自动校准了海平面。' : '已处理：高度图已适配世界设置。';
        }
        catch (error: unknown) {
            const errObj = error instanceof Error ? error : new Error(String(error));
            if (serial === d.serial && errObj.name !== 'AbortError') {
                message(st, '原图重算失败，已保留上次结果。' + errObj.message, true);
            }
            throw error;
        }
        finally {
            if (serial === d.serial) {
                d.pending = false;
                d.controller = null;
            }
        }
    }
    function warm(st: ImportState): Promise<void> {
        const d = state(st);
        if (!d.input || d.gray || d.pending) return Promise.resolve();
        if (d.warmingSerial === d.serial && d.warmingInput === d.input) return Promise.resolve();
        const input = d.input;
        const serial = d.serial;
        d.warmingSerial = serial;
        d.warmingInput = input;
        return prepare(input).then(prepared => {
            if (d.serial !== serial || d.input !== input) return;
            d.gray = prepared.gray;
            d.failed = false;
            d.messageBad = false;
            if (d.message === '正在加载高度图预览，请稍候再生成。')
                message(st, '已就绪：高度图已加载，可以开始推演。', false);
        }).catch((error: unknown) => {
            if (d.serial !== serial || d.input !== input) return;
            d.failed = true;
            d.messageBad = true;
            message(st, error instanceof Error ? error.message : String(error), true);
        }).finally(() => {
            if (d.warmingSerial === serial && d.warmingInput === input) {
                d.warmingSerial = undefined;
                d.warmingInput = undefined;
            }
        });
    }
    function validateForGenerate(st: ImportState, container: Element) {
        const d = state(st);
        if (!d.pending && !d.failed) {
            if (!d.input) return true;
            const land = landCount(d, d.input);
            if (land === null) {
                d.container = container;
                message(st, '正在加载高度图预览，请稍候再生成。', true);
                void warm(st);
                container.querySelector('[data-map-import]')?.scrollIntoView({ block: 'center' });
                return false;
            }
            if (land > 0 && land < d.gray.length)
                return true;
            d.container = container;
            message(st, land === 0 ? '当前海平面使地图全部成为水域，请调低海平面。' : '当前海平面使地图全部成为陆地，请调高海平面。', true);
            container.querySelector('[data-map-import]')?.scrollIntoView({ block: 'center' });
            return false;
        }
        d.container = container;
        message(st, d.pending ? '正在处理图片，完成后即可继续。' : '请重新上传有效图片，或点击「不用图纸，改为程序生成」。', true);
        container.querySelector('[data-map-import]')?.scrollIntoView({ block: 'center' });
        return false;
    }
    G.MapImport = { html, bind, processFile, prepare, warm, ensureGrid, cancel, validateForGenerate };
})(window as unknown as MapImportScope);
