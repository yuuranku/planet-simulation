/* ==========================================================================
   星球推演 · 首页星球
   把世界的等距圆柱地形图（2:1）投影成一颗正射球体，用有序网点渲染：
   陆地是米白网点，海岸是地图色，海面只留经纬网。可拖动转动、自转、溶入。
   同一个渲染器也画星图里的小星球。
   ========================================================================== */
(() => {
    'use strict';
    const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21].map(v => (v + .5) / 64);
    const TEX_W = 360, TEX_H = 180;
    const textures = new Map();
    /* ---------- 地形图 → 陆海、海岸、高差 ---------- */
    function analyse(img, realms) {
        const c = document.createElement('canvas');
        c.width = TEX_W;
        c.height = TEX_H;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(img, 0, 0, TEX_W, TEX_H);
        const px = g.getImageData(0, 0, TEX_W, TEX_H).data;
        const n = TEX_W * TEX_H;
        const land = new Uint8Array(n), tone = new Float32Array(n);
        let landCount = 0;
        for (let i = 0; i < n; i++) {
            const r = px[i * 4], gg = px[i * 4 + 1], b = px[i * 4 + 2];
            const lum = (r * 2 + gg * 3 + b) / 6;
            // 魔法地貌只参与陆海识别和网点明度，与其他地表共用墨色和海岸线。
            let zone = 0;
            if (realms) {
                const col = Math.floor((i % TEX_W + .5) * realms.cW / TEX_W);
                const row = Math.floor((Math.floor(i / TEX_W) + .5) * realms.cH / TEX_H);
                zone = realms.regions[row * realms.cW + col];
            }
            const water = zone ? zone === 1 : b - r > 20 && b >= gg - 8;
            if (water) {
                tone[i] = Math.max(0, Math.min(1, (lum - 150) / 90)) * .5;
                continue;
            }
            land[i] = 1;
            landCount++;
            const snow = lum > 222 && Math.abs(r - b) < 26;
            tone[i] = zone===3 ? .91 : snow ? 1 : Math.max(.34, Math.min(1, .5 + (r - gg) / 110 + (1 - lum / 255) * .32));
        }
        c.width = 0;
        return { land, tone, landShare: landCount / n };
    }
    function loadTexture(src, realms) {
        if (!src)
            return Promise.resolve(null);
        if (!realms && textures.has(src))
            return textures.get(src);
        const p = new Promise(resolve => {
            const img = new Image();
            img.decoding = 'async';
            img.onload = () => { try {
                resolve(analyse(img, realms));
            }
            catch (_) {
                resolve(null);
            } };
            img.onerror = () => resolve(null);
            img.src = src;
        });
        if (!realms) textures.set(src, p);
        if (textures.size > 40)
            textures.delete(textures.keys().next().value);
        return p;
    }
    /* ---------- 主题色 ---------- */
    function hex(v) {
        v = v.trim();
        if (v.startsWith('#')) {
            if (v.length === 4)
                v = '#' + [...v.slice(1)].map(ch => ch + ch).join('');
            const n = parseInt(v.slice(1, 7), 16);
            return [n >> 16 & 255, n >> 8 & 255, n & 255];
        }
        const m = v.match(/\d+(\.\d+)?/g);
        return m ? m.slice(0, 3).map(Number) : [255, 255, 255];
    }
    function palette() {
        const cs = getComputedStyle(document.documentElement);
        const get = k => hex(cs.getPropertyValue(k) || '#888');
        return { ink: get('--ink'), ink3: get('--ink-3'), ground: get('--ground'), plate: get('--plate'), plate3: get('--plate-3'), rule: get('--rule'), rule2: get('--rule-2'), survey: get('--survey'), light: document.documentElement.dataset.theme === 'light' };
    }
    /* ---------- 球体 ---------- */
    class Sphere {
        constructor(cells, tilt = .32) { this.resize(cells, tilt); }
        resize(cells, tilt = this.tilt) {
            this.cells = cells;
            this.tilt = tilt;
            const N = cells, R = N / 2, ct = Math.cos(tilt), st = Math.sin(tilt);
            const lx = -.58, ly = -.5, lz = .64, ll = Math.hypot(lx, ly, lz);
            const idx = [], row = [], lon = [], lit = [], latLine = [], seed = [], rim = [], wave = [];
            const latAt = (x, y) => {
                const nx = (x + .5 - R) / R, ny = (y + .5 - R) / R, rr = nx * nx + ny * ny;
                if (rr > 1)
                    return null;
                const nz = Math.sqrt(1 - rr);
                return Math.asin(Math.max(-1, Math.min(1, -ny * ct + nz * st))) * 180 / Math.PI;
            };
            for (let y = 0; y < N; y++)
                for (let x = 0; x < N; x++) {
                    const nx = (x + .5 - R) / R, ny = (y + .5 - R) / R, rr = nx * nx + ny * ny;
                    if (rr > 1)
                        continue;
                    const nz = Math.sqrt(1 - rr);
                    const wy = -ny * ct + nz * st, wz = ny * st + nz * ct;
                    const lat = Math.asin(Math.max(-1, Math.min(1, wy)));
                    const lo = Math.atan2(nx, wz);
                    idx.push(y * N + x);
                    row.push(Math.min(TEX_H - 1, Math.max(0, Math.floor((.5 - lat / Math.PI) * TEX_H))));
                    lon.push((lo / (2 * Math.PI) + 1) * TEX_W);
                    lit.push(Math.max(0, (nx * lx + ny * ly + nz * lz) / ll));
                    const latDeg = lat * 180 / Math.PI, up = latAt(x, y - 1);
                    latLine.push(up != null && Math.floor(up / 30) !== Math.floor(latDeg / 30) && Math.abs(latDeg) < 80 ? 1 : 0);
                    seed.push(Math.random());
                    rim.push(nz);
                    wave.push(.96 * (.88 * x / N + .12 * Math.random()));
                }
            this.idx = Int32Array.from(idx);
            this.row = Int16Array.from(row);
            this.lon = Float32Array.from(lon);
            this.lit = Float32Array.from(lit);
            this.latLine = Uint8Array.from(latLine);
            this.seed = Float32Array.from(seed);
            this.rim = Float32Array.from(rim);
            this.wave = Float32Array.from(wave);
            this.image = null;
            this.mask = null;
        }
        /* fx：{ prev, mix, scan }。prev→tex 按自左向右的扫描波溶变，波前一道地图色细线；
           scan 是连接引擎时绕球走的一条子午线（纹理经度）。 */
        draw(ctx, tex, rot, pal, reveal = 1, fx = null) {
            const N = this.cells, n = this.idx.length;
            if (!this.image || this.image.width !== N)
                this.image = ctx.createImageData(N, N);
            if (!this.mask || this.mask.length !== N * N) {
                this.mask = new Uint8Array(N * N);
                this.tix = new Int32Array(n);
                this.src = new Uint8Array(n);
            }
            const out = this.image.data, mask = this.mask, tix = this.tix, from = this.src;
            out.fill(0);
            mask.fill(0);
            const { ink, ink3, plate, plate3, rule2, survey, light } = pal;
            const sea = light ? [plate[0] - 6, plate[1] - 6, plate[2] - 6] : [plate[0] + 4, plate[1] + 4, plate[2] + 4];
            const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
            const grid = ink3.map((v, i) => (v + sea[i]) / 2);
            const off = rot * TEX_W / 360;
            const lonStep = TEX_W / 12;
            const prev = fx?.prev || null, mix = fx?.mix ?? 1, morph = mix < 1;
            const scan = fx?.scan ?? null, scanAmp = fx?.scanAmp ?? 1;
            // 第一遍：每格取哪张图、陆还是海（海岸在屏幕格上判定，线宽恒为一格）
            for (let k = 0; k < n; k++) {
                const p = this.idx[k];
                const ui = ((Math.floor(this.lon[k] + off) % TEX_W) + TEX_W) % TEX_W;
                const t = this.row[k] * TEX_W + ui;
                tix[k] = t;
                const useNew = !morph || this.wave[k] <= mix;
                from[k] = useNew ? 1 : 0;
                const m = useNew ? tex : prev;
                mask[p] = m && m.land[t] ? 1 : 2;
            }
            for (let k = 0; k < n; k++) {
                if (this.seed[k] > reveal)
                    continue;
                const p = this.idx[k], x = p % N, y = (p / N) | 0;
                const th = BAYER[(y & 7) * 8 + (x & 7)];
                const t = tix[k], m = from[k] ? tex : prev;
                const L = .14 + .86 * this.lit[k];
                let c = sea, a = 255;
                if (mask[p] === 1) {
                    const coast = (x > 0 && mask[p - 1] === 2) || (x < N - 1 && mask[p + 1] === 2) || (y > 0 && mask[p - N] === 2) || (y < N - 1 && mask[p + N] === 2);
                    const v = m.tone[t] * (.2 + .8 * L);
                    if (coast)
                        c = mixc(plate3, survey, Math.min(1, .25 + .85 * L));
                    else
                        c = v > th ? ink : plate3;
                }
                else {
                    const u = this.lon[k] + off;
                    const um = ((u % lonStep) + lonStep) % lonStep;
                    const lonLine = (um < .55 || um > lonStep - .55) && this.rim[k] > .18;
                    if (this.latLine[k] || lonLine)
                        c = L > .35 ? rule2 : grid;
                    else if (m && m.tone[t] * L * .9 > th + .42)
                        c = rule2;
                }
                if (scan != null && this.rim[k] > .08) {
                    const ds = (((this.lon[k] + off - scan) % TEX_W) + TEX_W) % TEX_W;
                    if (ds < 14) {
                        const f = 1 - ds / 14;
                        if (f * f * (.35 + .65 * L) * scanAmp > th * .9)
                            c = mixc(c, survey, (ds < 1.2 ? .95 : .55 * f) * scanAmp);
                    }
                }
                if (morph) {
                    const d = mix - this.wave[k];
                    if (d >= 0 && d < .022) {
                        const f = 1 - d / .022;
                        if (f > th * .8)
                            c = mixc(c, survey, f * (.35 + .5 * L));
                    }
                }
                if (this.rim[k] < .12)
                    a = 255 * (.45 + this.rim[k] * 4.5);
                const o = p * 4;
                out[o] = c[0];
                out[o + 1] = c[1];
                out[o + 2] = c[2];
                out[o + 3] = a;
            }
            return this.image;
        }
    }
    /* ---------- 首页大星球：自转、拖动、溶入、经度尺 ---------- */
    class Globe {
        constructor(canvas, options = {}) {
            this.canvas = canvas;
            this.ctx = canvas.getContext('2d');
            this.buf = document.createElement('canvas');
            this.bctx = this.buf.getContext('2d');
            this.onDemand = !!options.onDemand;
            this.reduced = !!options.reduced || this.onDemand;
            this.rot = 140;
            this.vel = 0;
            this.spin = this.reduced ? 0 : 3.2;
            this.reveal = this.reduced ? 1 : 0;
            this.tex = null;
            this.src = null;
            this.prev = null;
            this.mix = 1;
            this.pending = false;
            this.scan = 0;
            this.scanFade = 0;
            this.pal = palette();
            this.running = false;
            this.geo = null;
            this.onLayout = options.onLayout;
            this.drag = null;
            this.last = 0;
            this.dirty = true;
            this.raf = null;
            this.cellPx = 2;
            this._ro = new ResizeObserver(() => this.layout());
            if (canvas.parentElement) this._ro.observe(canvas.parentElement);
            this._mo = new MutationObserver(() => { this.pal = palette(); this.invalidate(); });
            this._mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
            this._onDown = e => this.down(e);
            this._onMove = e => this.move(e);
            this._onUp = e => this.up(e);
            canvas.addEventListener('pointerdown', this._onDown);
            addEventListener('pointermove', this._onMove);
            addEventListener('pointerup', this._onUp);
            addEventListener('pointercancel', this._onUp);
            this.layout();
        }
        destroy() {
            this.stop();
            this._ro?.disconnect();
            this._mo?.disconnect();
            this.canvas.removeEventListener('pointerdown', this._onDown);
            removeEventListener('pointermove', this._onMove);
            removeEventListener('pointerup', this._onUp);
            removeEventListener('pointercancel', this._onUp);
            this.drag = null;
        }
        setSource(src, realms) {
            const realmKey = realms?.key;
            if (src === this.src && realmKey === this.realmKey)
                return;
            this.src = src;
            this.realmKey = realmKey;
            loadTexture(src, realms).then(tex => {
                if (this.src !== src || this.realmKey !== realmKey || tex === this.tex)
                    return;
                // 换星球：旧地形按扫描波溶成新地形，而不是一帧跳过去
                this.prev = this.reduced ? null : this.mix < .5 && this.prev ? this.prev : this.tex;
                this.tex = tex;
                this.mix = this.reduced || (!this.prev && !tex) ? 1 : 0;
                this.invalidate();
            });
        }
        /* 等待引擎时：一条地图色子午线绕球扫过；连上后它淡出 */
        setPending(on) { on = !!on; if (on === this.pending)
            return; this.pending = on; if (on)
            this.scanFade = 1; if (!this.reduced)
            this.invalidate(); }
        layout() {
            if (!this.canvas.parentElement) return;
            const box = this.canvas.parentElement.getBoundingClientRect();
            if (!(box.width > 0 && box.height > 0)) return;
            const dpr = window.AtlasViewport.pixelRatio();
            const W = Math.max(1, box.width), H = Math.max(1, box.height);
            const pixelWidth = Math.round(W * dpr), pixelHeight = Math.round(H * dpr);
            if (this.canvas.width !== pixelWidth) this.canvas.width = pixelWidth;
            if (this.canvas.height !== pixelHeight) this.canvas.height = pixelHeight;
            this.canvas.style.width = W + 'px';
            this.canvas.style.height = H + 'px';
            this.dpr = dpr;
            const phone = window.AtlasViewport.compactLandscape.matches;
            const androidPortrait = window.AtlasViewport.android && window.AtlasViewport.compactPortrait.matches;
            const compact = innerWidth <= 820 && !phone;
            const stage = this.canvas.parentElement, sb = stage.getBoundingClientRect();
            const nameEl = stage.querySelector('.ob-name'), baseEl = stage.querySelector('.ob-base');
            const nb = nameEl ? nameEl.getBoundingClientRect() : { right: sb.left + 150, bottom: sb.top + 120 };
            const baseH = baseEl ? baseEl.getBoundingClientRect().height : 140;
            let R, cx, cy, tight = false;
            if (androidPortrait) {
                R = Math.min(W * .16, (H - 56) / 2, 88);
                cx = W * .78;
                cy = H * .48;
            }
            else if (phone) {
                /* 手机横屏：名字、读数和按钮在左栏，星球居右栏正中，下方留出经度尺 */
                const left = Math.min(W * .46, 300);
                R = Math.min((W - left) / 2 - 30, (H - 86) / 2, 170);
                cx = left + (W - left) / 2;
                cy = Math.max(R + 30, Math.min(H / 2 - 12, H - R - 56));
            }
            else if (compact) {
                R = Math.min(W * .38, 220);
                cx = W / 2;
                cy = nb.bottom - sb.top + 44 + R;
            }
            else {
                const clear = nb.right - sb.left + 40;
                const bottom = baseH + 40 + 64;
                R = Math.min(H * .36, (W - clear - 200) / 2, (H - bottom - 56) / 2);
                if (R >= Math.min(140, H * .22)) {
                    cx = Math.min(Math.max(W * .5, clear + R), W - R - 200);
                    cy = Math.min(H * .46, H - bottom - R);
                }
                else {
                    tight = true;
                    const top = 150;
                    R = Math.min((W - clear - 30) / 2, (H - top - bottom) / 2);
                    cx = clear + (W - clear) / 2;
                    cy = top + R;
                }
            }
            R = Math.max(40, Math.floor(R));
            const cells = Math.max(40, Math.round(2 * R / this.cellPx));
            if (!this.sphere || this.sphere.cells !== cells)
                this.sphere = new Sphere(cells);
            this.buf.width = cells;
            this.buf.height = cells;
            const shown = this.view && this.geo ? this.view() : null;
            this.geo = { W, H, R, cx, cy, compact, tight, phone };
            // 名字换长短、引擎答复后布局变了：星球从原位置滑到新位置，不跳
            this.from = shown && !this.reduced && Math.abs(shown.W - W) < 2 && Math.abs(shown.H - H) < 2 && (Math.abs(shown.R - R) > 1 || Math.hypot(shown.cx - cx, shown.cy - cy) > 1) ? shown : null;
            this.tween = 0;
            this.invalidate();
            if (this.onLayout)
                this.onLayout(this.geo);
        }
        view() {
            const g = this.geo;
            if (!this.from || this.tween >= 1)
                return g;
            const f = this.from, t = this.smooth(this.ease(this.tween));
            return { ...g, R: f.R + (g.R - f.R) * t, cx: f.cx + (g.cx - f.cx) * t, cy: f.cy + (g.cy - f.cy) * t };
        }
        hit(e) {
            if (!this.geo)
                return false;
            const b = this.canvas.getBoundingClientRect();
            return Math.hypot(e.clientX - b.left - this.geo.cx, e.clientY - b.top - this.geo.cy) <= this.geo.R * 1.04;
        }
        down(e) {
            if (this.drag || !this.hit(e))
                return;
            this.drag = { id: e.pointerId, x: e.clientX, t: performance.now(), rot: this.rot };
            this.canvas.setPointerCapture?.(e.pointerId);
            this.canvas.classList.add('grabbing');
            this.vel = 0;
        }
        move(e) {
            if (!this.drag) {
                this.canvas.classList.toggle('grab', this.hit(e));
                return;
            }
            if (e.pointerId !== this.drag.id) return;
            const now = performance.now(), dx = e.clientX - this.drag.x;
            const deg = -dx / this.geo.R * 57.3;
            this.vel = Math.max(-720, Math.min(720, deg / Math.max(8, now - this.drag.t) * 1000 * .5 + this.vel * .5));
            this.rot += deg;
            this.drag.x = e.clientX;
            this.drag.t = now;
            this.invalidate();
        }
        up(e) {
            if (!this.drag) return;
            if (e && e.pointerId !== undefined && e.pointerId !== this.drag.id) return;
            this.drag = null;
            this.canvas.classList.remove('grabbing');
        }
        invalidate() {
            this.dirty = true;
            if (this.onDemand)
                this.schedule();
        }
        schedule() {
            if (!this.running || this.raf !== null)
                return;
            this.raf = requestAnimationFrame(t => {
                this.raf = null;
                if (this.onDemand) {
                    this.dirty = false;
                    this.paint();
                }
                else {
                    this.frame(t);
                    this.schedule();
                }
            });
        }
        start() {
            if (this.running)
                return;
            this.running = true;
            this.last = performance.now();
            if (!this.onDemand || this.dirty)
                this.schedule();
        }
        stop() {
            this.running = false;
            cancelAnimationFrame(this.raf);
            this.raf = null;
            if (this.onDemand)
                this.up();
        }
        frame(t) {
            const dt = Math.min(.1, (t - this.last) / 1000);
            if (dt < 1 / 40 && !this.dirty)
                return;
            this.last = t;
            if (!this.drag) {
                this.vel *= Math.pow(.06, dt);
                if (Math.abs(this.vel) < .05)
                    this.vel = 0;
                this.rot += (this.spin + this.vel) * dt;
            }
            if (this.reveal < 1)
                this.reveal = Math.min(1, this.reveal + dt / 1.6);
            if (this.from && this.tween < 1) {
                this.tween = Math.min(1, this.tween + dt / .7);
                if (this.tween >= 1)
                    this.from = null;
            }
            if (this.mix < 1) {
                this.mix = Math.min(1, this.mix + dt / 1.25);
                if (this.mix >= 1)
                    this.prev = null;
            }
            if (this.pending || this.scanFade > 0)
                this.scan = (this.scan + dt * 150) % TEX_W;
            if (!this.pending && this.scanFade > 0)
                this.scanFade = Math.max(0, this.scanFade - dt / .5);
            this.dirty = false;
            this.paint();
        }
        paint() {
            const { ctx, geo } = this;
            if (!geo)
                return;
            const { W, H, R, cx, cy, compact } = this.view(), dpr = this.dpr, pal = this.pal;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, W, H);
            const scanning = !this.reduced && (this.pending || this.scanFade > .02);
            const img = this.sphere.draw(this.bctx, this.tex, this.rot, pal, this.ease(this.reveal), { prev: this.prev, mix: this.mix < 1 ? this.smooth(this.mix) : 1, scan: scanning ? this.scan : null, scanAmp: this.pending ? 1 : this.scanFade });
            this.bctx.putImageData(img, 0, 0);
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(this.buf, cx - R, cy - R, R * 2, R * 2);
            const rgb = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
            const rev = this.ease(Math.min(1, this.reveal * 1.4));
            // 轨道环：一圈刻度，随自转缓慢反向走
            ctx.lineWidth = 1;
            ctx.strokeStyle = rgb(pal.rule2, .9 * rev);
            ctx.beginPath();
            ctx.arc(cx, cy, R + 14, 0, Math.PI * 2);
            ctx.stroke();
            const turn = -this.rot * Math.PI / 180 * .25;
            for (let i = 0; i < 120; i++) {
                const a = turn + i / 120 * Math.PI * 2, long = i % 10 === 0;
                const r0 = R + 14, r1 = R + 14 + (long ? 9 : 4);
                ctx.strokeStyle = rgb(long ? pal.ink3 : pal.rule2, rev);
                ctx.beginPath();
                ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
                ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
                ctx.stroke();
            }
            // 经度尺：中央经线读数
            const tapeY = cy + R + (compact || this.geo.phone ? 34 : 46), tapeW = Math.min(R * 1.5, W - 40), x0 = cx - tapeW / 2;
            const lon = ((-this.rot % 360) + 540) % 360 - 180;
            const pxPerDeg = tapeW / 120;
            ctx.save();
            ctx.beginPath();
            ctx.rect(x0, tapeY - 16, tapeW, 40);
            ctx.clip();
            ctx.font = '500 10px "Plex Mono", Consolas, monospace';
            ctx.textAlign = 'center';
            for (let d = Math.floor(lon - 62); d <= lon + 62; d++) {
                const x = cx + (d - lon) * pxPerDeg, edge = 1 - Math.min(1, Math.abs(x - cx) / (tapeW / 2));
                const major = d % 30 === 0, mid = d % 10 === 0;
                if (!major && !mid && d % 2)
                    continue;
                ctx.strokeStyle = rgb(major ? pal.ink3 : pal.rule2, edge * rev);
                ctx.beginPath();
                ctx.moveTo(x, tapeY);
                ctx.lineTo(x, tapeY - (major ? 10 : mid ? 6 : 3));
                ctx.stroke();
                if (major) {
                    const v = ((d % 360) + 540) % 360 - 180;
                    ctx.fillStyle = rgb(pal.ink3, edge * rev);
                    ctx.fillText(Math.abs(v) + (v === 0 || v === 180 || v === -180 ? '°' : v > 0 ? '°E' : '°W'), x, tapeY + 14);
                }
            }
            ctx.restore();
            ctx.fillStyle = rgb(pal.survey, rev);
            ctx.beginPath();
            ctx.moveTo(cx, tapeY - 12);
            ctx.lineTo(cx - 4, tapeY - 19);
            ctx.lineTo(cx + 4, tapeY - 19);
            ctx.closePath();
            ctx.fill();
            this.lonText = (Math.abs(lon).toFixed(1)) + '°' + (lon >= 0 ? 'E' : 'W');
        }
        ease(t) { return t < 1 ? 1 - Math.pow(1 - t, 3) : 1; }
        smooth(t) { return t * t * (3 - 2 * t); }
    }
    /* ---------- 星图小星球 ---------- */
    const painters = new Set();
    new MutationObserver(() => { for (const entry of painters) {
        if (entry[0].isConnected)
            entry[1]();
        else
            painters.delete(entry);
    } })
        .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    function mini(canvas, src, options = {}) {
        const dpr = window.AtlasViewport.pixelRatio(window.AtlasViewport.android ? 1 : 2);
        const size = options.size || 64;
        const cells = Math.round(size * dpr / (options.cellPx || 1.25));
        canvas.width = cells;
        canvas.height = cells;
        canvas.style.width = size + 'px';
        canvas.style.height = size + 'px';
        const sphere = new Sphere(cells, .3);
        const ctx = canvas.getContext('2d');
        const state = { rot: options.rot ?? Math.random() * 360, tex: null, hover: false, raf: 0 };
        const paint = () => { if (!canvas.isConnected) return; ctx.putImageData(sphere.draw(ctx, state.tex, state.rot, palette()), 0, 0); };
        loadTexture(src).then(tex => { state.tex = tex; if (canvas.isConnected) paint(); });
        paint();
        const spin = () => { if (!state.hover || !canvas.isConnected) {
            state.hover = false;
            return;
        } state.rot += 1.6; paint(); state.raf = requestAnimationFrame(spin); };
        const host = options.host || canvas;
        if (!options.onDemand) {
            host.addEventListener('pointerenter', () => { state.hover = true; cancelAnimationFrame(state.raf); spin(); });
            host.addEventListener('pointerleave', () => { state.hover = false; cancelAnimationFrame(state.raf); state.raf = 0; });
        }
        for (const entry of painters)
            if (!entry[0].isConnected)
                painters.delete(entry);
        painters.add([canvas, paint]);
        return state;
    }
    window.AtlasPlanet = { Globe, mini, loadTexture };
})();
