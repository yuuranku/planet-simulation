/* 导出线程：把高程场描成分层设色的 SVG（每个高度档一层闭合多边形，奇偶填充），另附湖泊、海岸线、河流、经纬网与图例。 */
'use strict';
const PAD_LOW = -1e7;
const MAX_GEO_VERTICES = 400_000;

interface SvgPaths {
    w: number;
    h: number;
    minArea: number;
    smooth: boolean;
    tol: number;
}

interface SvgRequest {
    w: number;
    h: number;
    field: Float32Array;
    lake: Uint8Array | null;
    levels: { v: number; label: string; short: string; color: string }[];
    opts: Pick<SvgPaths, 'tol' | 'smooth' | 'minArea'> & {
        scale: number;
        shift: number;
        legend: boolean;
        title: string;
        desc: string;
        scaleNote: string;
        lines: boolean;
        lineW: number;
        coast: boolean;
        graticule: number;
        baseColor: string;
        baseLabel: string;
        lakeColor: string;
        smallLakes: Float32Array | null;
        riverW: number;
        rivers: (Pick<GeoHydroChannels, 'pts' | 'offs' | 'tiers'> & {
            qth: number;
            maxTier: number;
            widths: Float32Array | null;
            measuredStrokes: Record<string, number>;
        }) | null;
        hydro: {
            regime: Uint8Array;
            colors: string[];
            labels: string[];
            springs: GeoSpringTable;
        } | null;
        belts: GeoBeltPatch[];
    };
}

// 外扩两圈：第一圈复制边缘样本（色带铺满画幅），第二圈取极低值（所有等值线在画幅外闭合）
function padField(src: ArrayLike<number>, w: number, h: number) {
    const W2 = w + 4, H2 = h + 4, out = new Float32Array(W2 * H2).fill(PAD_LOW);
    for (let j = -1; j <= h; j++) {
        const sj = Math.min(h - 1, Math.max(0, j)), row = (j + 2) * W2;
        for (let i = -1; i <= w; i++)
            out[row + i + 2] = src[sj * w + Math.min(w - 1, Math.max(0, i))];
    }
    return { f: out, W2, H2 };
}

// 有向行进方格：沿每格顺时针一圈找出“外→内”(I) 与“内→外”(O) 两类交点，I 连向 O；
// 相邻格共享的边在两格里方向相反，所以整张图的线段首尾相接成闭合环，内侧恒在同一边。
function trace(P: ReturnType<typeof padField>, L: number): number[][] {
    const { f, W2, H2 } = P, next = new Map<number, number>();
    const cx = new Int32Array(4), ct = new Int8Array(4);
    for (let j = 0; j < H2 - 1; j++) {
        const r0 = j * W2, r1 = r0 + W2;
        for (let i = 0; i < W2 - 1; i++) {
            const a = f[r0 + i], b = f[r0 + i + 1], c = f[r1 + i + 1], d = f[r1 + i];
            const ia = a >= L, ib = b >= L, ic = c >= L, id = d >= L;
            if (ia === ib && ib === ic && ic === id)
                continue;
            // 顺时针四边：上(a→b) 右(b→c) 下(c→d) 左(d→a)；边号 = 2·起点格点 + 方向（0 横 1 竖）
            let n = 0;
            if (ia !== ib) { cx[n] = 2 * (r0 + i); ct[n++] = ia ? 0 : 1; }
            if (ib !== ic) { cx[n] = 2 * (r0 + i + 1) + 1; ct[n++] = ib ? 0 : 1; }
            if (ic !== id) { cx[n] = 2 * (r1 + i); ct[n++] = ic ? 0 : 1; }
            if (id !== ia) { cx[n] = 2 * (r0 + i) + 1; ct[n++] = id ? 0 : 1; }
            if (n === 2) {
                if (ct[0] === 1)
                    next.set(cx[0], cx[1]);
                else
                    next.set(cx[1], cx[0]);
            }
            else { // 鞍点：中心在内则切掉外角（I 连前一个 O），中心在外则切掉内角（I 连后一个 O）
                const inside = (a + b + c + d) / 4 >= L;
                for (let k = 0; k < 4; k++)
                    if (ct[k] === 1)
                        next.set(cx[k], inside ? cx[(k + 3) & 3] : cx[(k + 1) & 3]);
            }
        }
    }
    const rings = [];
    for (const start of next.keys()) {
        if (!next.has(start))
            continue;
        const pts = [];
        let e = start;
        for (let guard = 0; guard < 1e8; guard++) {
            const p = e >> 1, vert = e & 1, x0 = p % W2, y0 = (p / W2) | 0, v0 = f[p], v1 = f[vert ? p + W2 : p + 1];
            if (!Number.isFinite(v0) || !Number.isFinite(v1)) {
                const nx = next.get(e);
                next.delete(e);
                if (nx === undefined || nx === start) break;
                e = nx;
                continue;
            }
            const t = Math.max(0, Math.min(1, (L - v0) / (v1 - v0 || 1e-9)));
            // 格点 (i,j) 对应样本中心：x = i − 2 + 0.5
            pts.push(vert ? x0 - 1.5 : x0 - 1.5 + t, vert ? y0 - 1.5 + t : y0 - 1.5);
            const nx = next.get(e);
            next.delete(e);
            if (nx === undefined || nx === start)
                break;
            e = nx;
        }
        if (pts.length >= 6)
            rings.push(pts);
    }
    return rings;
}

function ringArea(p: number[]): number {
    let s = 0;
    for (let k = 0, n = p.length; k < n; k += 2) {
        const j = (k + 2) % n;
        s += p[k] * p[j + 1] - p[j] * p[k + 1];
    }
    return s / 2;
}

// Douglas–Peucker。等值环先在首点与最远点处切成两段，河道始终保留端点和接缝交点。
function simplify(p: number[], tol: number, closed = true): number[] {
    const n = p.length >> 1;
    if (n < (closed ? 5 : 3) || tol <= 0)
        return p;
    let far = n - 1, fd = -1;
    for (let k = 1; closed && k < n; k++) {
        const d = (p[2 * k] - p[0]) ** 2 + (p[2 * k + 1] - p[1]) ** 2;
        if (d > fd) { fd = d; far = k; }
    }
    const keep = new Uint8Array(n), t2 = tol * tol;
    keep[0] = keep[far] = 1;
    const stack: [number, number][] = [[0, far]];
    if (closed) stack.push([far, n]);
    while (stack.length) {
        const [s, e] = stack.pop()!;
        if (e - s < 2)
            continue;
        const ax = p[2 * s], ay = p[2 * s + 1], ei = e % n, bx = p[2 * ei], by = p[2 * ei + 1];
        const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1e-12;
        let best = -1, bd = -1;
        for (let k = s + 1; k < e; k++) {
            const px = p[2 * k] - ax, py = p[2 * k + 1] - ay;
            const u = Math.max(0, Math.min(1, (px * dx + py * dy) / len2)), qx = px - u * dx, qy = py - u * dy, d = qx * qx + qy * qy;
            if (d > bd) { bd = d; best = k; }
        }
        if (bd > t2) {
            keep[best] = 1;
            stack.push([s, best], [best, e]);
        }
    }
    const out = [];
    for (let k = 0; k < n; k++)
        if (keep[k])
            out.push(p[2 * k], p[2 * k + 1]);
    return out;
}

const num = (v: number) => { const r = Math.round(v * 10) / 10; return Number.isInteger(r) ? String(r) : r.toFixed(1); };

// 环 → 路径：平滑时走二次贝塞尔（中点为端点、原顶点为控制点），否则折线
function ringPath(p: number[], smooth: boolean, w = 0, h = 0): string {
    const n = p.length >> 1;
    let s = '';
    if (!smooth || n < 4) {
        s = 'M' + num(p[0]) + ' ' + num(p[1]);
        for (let k = 1; k < n; k++)
            s += 'L' + num(p[2 * k]) + ' ' + num(p[2 * k + 1]);
        return s + 'Z';
    }
    const mx = (k: number) => (p[2 * (k % n)] + p[2 * ((k + 1) % n)]) / 2, my = (k: number) => (p[2 * (k % n) + 1] + p[2 * ((k + 1) % n) + 1]) / 2;
    s = 'M' + num(mx(n - 1)) + ' ' + num(my(n - 1));
    // 画幅边上的顶点保持尖角：外框不被圆成椭圆
    const edge = (k: number) => w && (p[2 * k] <= 0 || p[2 * k] >= w || p[2 * k + 1] <= 0 || p[2 * k + 1] >= h);
    for (let k = 0; k < n; k++)
        s += (edge(k) ? 'L' + num(p[2 * k]) + ' ' + num(p[2 * k + 1]) + 'L' : 'Q' + num(p[2 * k]) + ' ' + num(p[2 * k + 1]) + ' ') + num(mx(k)) + ' ' + num(my(k));
    return s + 'Z';
}

function ringsToPath(rings: number[][], o: SvgPaths) {
    const parts = [];
    for (const r of rings) {
        if (Math.abs(ringArea(r)) < o.minArea)
            continue;
        const q = simplify(r, o.tol);
        if (q.length >= 6)
            parts.push(ringPath(q, o.smooth, o.w, o.h));
    }
    return parts.join('');
}

const entities: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const xmlEsc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => entities[c]);
const idOf = (v: number) => (v < 0 ? 'm' : 'p') + Math.abs(Math.round(v));

// 在连续经度上求等值线，再按图幅左右两侧切环。裁出的闭合多边形可以在矢量编辑器中独立选取。
function clipBeltRing(points: number[], edge: number, keepRight: boolean): number[] {
    const out: number[] = [];
    let ax = points[points.length - 2], ay = points[points.length - 1];
    for (let i = 0; i < points.length; i += 2) {
        const x = points[i], y = points[i + 1];
        const inside = keepRight ? x >= edge : x <= edge;
        if (inside !== (keepRight ? ax >= edge : ax <= edge))
            out.push(edge, ay + (y - ay) * (edge - ax) / (x - ax));
        if (inside) out.push(x, y);
        ax = x;
        ay = y;
    }
    return out;
}

function build(m: SvgRequest): Blob {
    const { w, h, field, lake, levels, opts } = m;
    const out: string[] = [], P = padField(field, w, h), total = levels.length + 3 + Number(!!opts.belts?.length) + Number(!!opts.hydro);
    let step = 0;
    const tick = (label: string) => self.postMessage({ type: 'progress', p: ++step / total, label });
    const sc = opts.scale; // 网格 → SVG 坐标
    const GW = w / sc, shift = opts.shift || 0, wrapX = (x: number) => { const r = (x - shift) % GW, v = r < 0 ? r + GW : r; return v >= GW || v === 0 ? 0 : v; }; // 图幅平移：网格 x 环形移到新原点
    const legendH = opts.legend ? Math.round(Math.max(90, w * 0.055)) : 0;
    const geo = { tol: opts.tol, smooth: opts.smooth, minArea: opts.minArea, w, h };
    let remaining = MAX_GEO_VERTICES;
    const countVertices = (n: number) => {
        if (!Number.isFinite(n) || n < 0) throw new Error('地理专题顶点计数无效');
        remaining -= n;
        if (remaining < 0) throw new Error('地理专题顶点超过 40 万，请选择网格原样或减少图层');
    };
    out.push(`<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${w}" height="${h + legendH}" viewBox="0 0 ${w} ${h + legendH}">\n`);
    out.push(`<title>${xmlEsc(opts.title)}</title>\n<desc>${xmlEsc(opts.desc)}</desc>\n`);
    out.push(`<defs><clipPath id="mapClip"><rect width="${w}" height="${h}"/></clipPath></defs>\n`);
    out.push(`<g id="elevation" inkscape:groupmode="layer" inkscape:label="分层设色" clip-path="url(#mapClip)">\n<rect id="base" width="${w}" height="${h}" fill="${xmlEsc(opts.baseColor)}"/>\n`);
    let coast = '', lakeLayer = '';
    for (const lv of levels) {
        const d = ringsToPath(trace(P, lv.v), geo);
        if (lv.v === 0)
            coast = d;
        if (d)
            out.push(`<g id="band_${idOf(lv.v)}" inkscape:groupmode="layer" inkscape:label="${xmlEsc(lv.label)}"><path d="${d}" fill="${xmlEsc(lv.color)}" fill-rule="evenodd"${opts.lines ? ` stroke="${lv.v < 0 ? '#5a87a6' : '#6b5a46'}" stroke-opacity="${lv.v < 0 ? 0.28 : 0.32}" stroke-width="${opts.lineW}"` : ''}/></g>\n`);
        tick(lv.label);
    }
    out.push('</g>\n');
    if (opts.belts?.length) {
        out.push('<g id="mineral-belts" inkscape:groupmode="layer" inkscape:label="大矿带等值圈" clip-path="url(#mapClip)">\n');
        for (const belt of opts.belts) {
            const { cell, side, scores } = belt;
            const x = wrapX(cell % GW + .5) * sc, y = (Math.floor(cell / GW) + .5) * sc;
            const samples = padField(scores, side, side), half = side * sc / 2;
            const shifts = x < half ? [0, w] : x > w - half ? [0, -w] : [0];
            out.push(`<g id="belt-${xmlEsc(belt.id)}" inkscape:groupmode="layer" inkscape:label="${xmlEsc(belt.name)}" data-resource="${xmlEsc(belt.resource)}" fill="${xmlEsc(belt.ink)}" stroke="${xmlEsc(belt.ink)}" stroke-width="${num(opts.lineW)}" stroke-linejoin="round">\n`);
            // 矿晕强度的 35% 与 60% 等值线。保留孤立露头的小环，避开高程图的去小岛阈值。
            for (const level of [89, 153]) {
                let d = '';
                for (const ring of trace(samples, level)) {
                    const q = simplify(ring, Math.min(.1, opts.tol / sc));
                    for (const dx of shifts) {
                        const placed = q.map((v, i) => v * sc - half + (i % 2 ? y : x + dx));
                        const clipped = clipBeltRing(clipBeltRing(placed, 0, true), w, false);
                        if (clipped.length < 6 || Math.abs(ringArea(clipped)) < .001) continue;
                        countVertices(clipped.length / 2);
                        d += ringPath(clipped, false);
                    }
                }
                if (d) out.push(`<path d="${d}" data-level="${level}" fill-rule="evenodd" fill-opacity="${level === 89 ? .25 : .55}"/>\n`);
            }
            out.push('</g>\n');
        }
        out.push('</g>\n');
        tick('大矿带等值圈');
    }
    // 湖泊：栅格湖面描边 + 小湖矢量
    if (lake) {
        const lf = new Float32Array(w * h);
        for (let k = 0; k < lf.length; k++)
            lf[k] = lake[k];
        const d = ringsToPath(trace(padField(lf, w, h), 0.5), geo);
        let small = '';
        const SL = opts.smallLakes || [];
        for (let k = 0; k < SL.length; k += 5) {
            const x0 = wrapX(SL[k]), y = SL[k + 1], r = SL[k + 2], sd = SL[k + 3];
            for (const x of x0 < 2 * r + 1 ? [x0, x0 + GW] : x0 > GW - 2 * r - 1 ? [x0, x0 - GW] : [x0]) {
            const n = 11, a0 = (sd % 628) / 100, ex = 0.65 + ((sd >> 3) % 70) / 100, rot = ((sd >> 6) % 314) / 100, ring = [];
            for (let j = 0; j < n; j++) {
                const a = j / n * Math.PI * 2, wob = 1 + 0.22 * Math.sin(a * 3 + a0) + 0.12 * Math.sin(a * 5 - a0 * 2), rx = Math.cos(a) * r * wob, ry = Math.sin(a) * r * wob * ex;
                ring.push((x + rx * Math.cos(rot) - ry * Math.sin(rot)) * sc, (y + rx * Math.sin(rot) + ry * Math.cos(rot)) * sc);
            }
            small += ringPath(ring, true);
            }
        }
        if (d || small)
            lakeLayer = `<g id="lakes" inkscape:groupmode="layer" inkscape:label="湖泊" clip-path="url(#mapClip)"><path d="${d}${small}" fill="${xmlEsc(opts.lakeColor)}" stroke="#4f7fa3" stroke-width="${opts.lineW * 1.2}" stroke-opacity="0.7"/></g>\n`;
    }
    tick('湖泊');
    // 河流：按流量分五档线宽。图层顺序 分层设色 → 河流 → 湖泊 → 海岸线：河流按本图的海岸裁齐（只画在陆地上），
    // 末端离水不到半格时顺流补到水边——入海、入湖处与本图描出的岸线严丝合缝，不伸进海里，也不在岸前断开
    if (opts.rivers) {
        const { pts, offs, tiers, qth, maxTier, widths, measuredStrokes } = opts.rivers;
        const groups = new Map<number, string[]>();
        const measuredPairs: [number, number][] = Object.entries(measuredStrokes || {})
            .map(([k, v]): [number, number] => [Number(k), Number(v)])
            .filter(([m, s]) => Number.isFinite(m) && Number.isFinite(s));
        const metres = measuredPairs.map(([m]) => m);
        const measuredClasses = new Map(metres.map((m, i) => [m, 5 + i]));
        const clsOf = (q: number) => { const r = q / qth; return r < 3 ? 0 : r < 10 ? 1 : r < 40 ? 2 : r < 150 ? 3 : 4; };
        const strokeClass = (sample: number, i: number) => measuredClasses.get(widths?.[sample] ?? 0) ?? clsOf(pts[i * 7 + 2]);
        const fieldAt = (x: number, y: number) => { // SVG 坐标处的地表（双线性；像素中心在 i + 0.5）
            const fx = Math.max(0, Math.min(w - 1.001, x - 0.5)), fy = Math.max(0, Math.min(h - 1.001, y - 0.5)), i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, o = j * w + i;
            return (field[o] * (1 - tx) + field[o + 1] * tx) * (1 - ty) + (field[o + w] * (1 - tx) + field[o + w + 1] * tx) * ty;
        };
        const wetAt = (x: number, y: number) => { if (x < 0 || y < 0 || x >= w || y >= h)
            return false; if (fieldAt(x, y) < 0)
            return true; return !!(lake && lake[Math.min(h - 1, y | 0) * w + Math.min(w - 1, x | 0)]); };
        const reachWater = (x: number, y: number, dx: number, dy: number) => { // 沿 (dx,dy) 向前找水面，最多半格；找到则返回补到水下 1 个线宽处的点
            const l = Math.hypot(dx, dy);
            if (!(l > 0) || wetAt(x, y))
                return null;
            const ux = dx / l, uy = dy / l, step = Math.max(0.25, sc / 24);
            for (let t = step; t <= sc * 0.5; t += step)
                if (wetAt(x + ux * t, y + uy * t)) {
                    const e = t + Math.max(1, opts.riverW * 2);
                    return [x + ux * e, y + uy * e];
                }
            return null;
        };
        for (let r = 0; r < offs.length - 1; r++) {
            const visible = !tiers || tiers[r] <= maxTier;
            if (!visible && !widths?.subarray(offs[r], offs[r + 1]).some(Boolean)) continue;
            const k0 = offs[r], k1 = offs[r + 1] - 1;
            if (k1 <= k0)
                continue;
            const mode = opts.hydro?.regime[r] ?? 0;
            let cls = groups.get(mode);
            if (!cls) {
                cls = new Array<string>(5 + metres.length).fill('');
                groups.set(mode, cls);
            }
            const P = (k: number) => [wrapX(pts[k * 7]) * sc, pts[k * 7 + 1] * sc];
            const head = (() => { const a = P(k0), b = P(k0 + 1); return Math.abs(a[0] - b[0]) > w / 2 ? null : reachWater(a[0], a[1], a[0] - b[0], a[1] - b[1]); })();
            const tail = (() => { const a = P(k1), b = P(k1 - 1); return Math.abs(a[0] - b[0]) > w / 2 ? null : reachWater(a[0], a[1], a[0] - b[0], a[1] - b[1]); })();
            let [px, py] = P(k0), prev = -1;
            const line: number[] = [];
            const flush = () => {
                if (line.length >= 4) {
                    const q = opts.hydro ? simplify(line, opts.tol, false) : line;
                    if (opts.hydro) countVertices(q.length / 2);
                    let d = '';
                    for (let j = 0; j < q.length; j += 2) d += (j ? 'L' : 'M') + num(q[j]) + ' ' + num(q[j + 1]);
                    cls[prev] += d;
                }
                line.length = 0;
            };
            for (let k = k0 + 1; k <= k1; k++) {
                const [x, y] = P(k), c = strokeClass(k - 1, k);
                if (prev !== c || line.length >= 4096) flush();
                prev = c;
                if (visible || c >= 5) {
                    if (!line.length) {
                        if (k === k0 + 1 && head) line.push(head[0], head[1]);
                        line.push(px, py);
                    }
                    if (Math.abs(x - px) > w / 2) {
                        const edge = x > px ? 0 : w, dx = x > px ? -w : w;
                        const denom = x + dx - px;
                        const crossY = Math.abs(denom) < 1e-9 ? (py + y) * 0.5 : py + (y - py) * (edge - px) / denom;
                        line.push(edge, crossY);
                        flush();
                        line.push(w - edge, crossY);
                    }
                    line.push(x, y);
                    if (k === k1 && tail) line.push(tail[0], tail[1]);
                }
                px = x;
                py = y;
            }
            flush();
        }
        if (coast)
            out.push(`<clipPath id="landClip"><path d="${coast}" clip-rule="evenodd"/></clipPath>\n`);
        out.push(`<g id="rivers" inkscape:groupmode="layer" inkscape:label="河流" clip-path="url(#${coast ? 'landClip' : 'mapClip'})" fill="none" stroke="#4b8fc6" stroke-linecap="round" stroke-linejoin="round">\n`);
        for (const [mode, cls] of groups) {
            if (opts.hydro) {
                const dash = mode === 5 ? ` stroke-dasharray="${[6, 3, 1, 3].map(v => num(v * opts.riverW)).join(' ')}"` : '';
                const modeLabel = opts.hydro.labels?.[mode] ?? '其他流域';
                const modeColor = opts.hydro.colors?.[mode] ?? '#4b8fc6';
                out.push(`<g id="regime-${mode}" inkscape:groupmode="layer" inkscape:label="${xmlEsc(modeLabel)}" stroke="${xmlEsc(modeColor)}"${dash}>\n`);
            }
            cls.forEach((d, i) => { if (d)
                out.push(`<path d="${d}" stroke-width="${i < 5 ? num(opts.riverW * (0.45 + i * 0.4)) : Number(measuredPairs[i - 5][1].toFixed(5))}"${i < 5 ? '' : ` data-width-metres="${metres[i - 5]}"`}/>\n`); });
            if (opts.hydro) out.push('</g>\n');
        }
        out.push('</g>\n');
    }
    tick('河流');
    if (lakeLayer)
        out.push(lakeLayer);
    if (opts.hydro) {
        const springs = opts.hydro.springs;
        countVertices(springs.count);
        out.push(`<g id="springs" inkscape:groupmode="layer" inkscape:label="涌泉与潜流出口" clip-path="url(#mapClip)" stroke="#176779" stroke-width="${num(opts.lineW)}">\n`);
        for (let k = 0; k < springs.count; k++) {
            const cell = springs.cell[k], x = wrapX(cell % GW + .5) * sc, y = (Math.floor(cell / GW) + .5) * sc;
            const r = (1 + springs.flow[k] / 255) * Math.max(1, opts.riverW), edge = r + opts.lineW;
            for (const cx of x < edge ? [x, x + w] : x > w - edge ? [x, x - w] : [x]) {
                if (cx !== x) countVertices(1);
                out.push(`<circle cx="${num(cx)}" cy="${num(y)}" r="${num(r)}" data-flow="${springs.flow[k]}" fill="${springs.kind[k] === 4 ? '#d9fff1' : '#75d6de'}"/>\n`);
            }
        }
        out.push('</g>\n');
        tick('泉眼');
    }
    if (coast && opts.coast)
        out.push(`<g id="coastline" inkscape:groupmode="layer" inkscape:label="海岸线" clip-path="url(#mapClip)"><path d="${coast}" fill="none" stroke="#3d5a73" stroke-width="${opts.lineW * 2.2}" stroke-linejoin="round"/></g>\n`);
    if (Number.isFinite(opts.graticule) && opts.graticule > 0) {
        let d = '';
        for (let lon = -180; lon < 180; lon += opts.graticule) {
            const x = wrapX((lon + 180) / 360 * GW) * sc;
            d += `M${num(x)} 0V${h}`;
        }
        if (!shift)
            d += `M${w} 0V${h}`;
        for (let lat = -90 + opts.graticule; lat < 90; lat += opts.graticule) {
            const y = (90 - lat) / 180 * h;
            d += `M0 ${num(y)}H${w}`;
        }
        out.push(`<g id="graticule" inkscape:groupmode="layer" inkscape:label="经纬网"><path d="${d}" fill="none" stroke="#ffffff" stroke-opacity="0.55" stroke-width="${opts.lineW * 1.6}"/><path d="M0 ${h / 2}H${w}" fill="none" stroke="#ffffff" stroke-opacity="0.8" stroke-width="${opts.lineW * 2.4}"/></g>\n`);
    }
    if (opts.legend) {
        const items = [{ color: opts.baseColor, label: opts.baseLabel, short: '' }, ...levels], pad = legendH * 0.22, fs = Math.round(legendH * 0.16);
        const sw = Math.min((w - pad * 2) / items.length, legendH * 1.6), sh = legendH * 0.26, y0 = h + pad * 1.6;
        out.push(`<g id="legend" inkscape:groupmode="layer" inkscape:label="图例"><rect y="${h}" width="${w}" height="${legendH}" fill="#f4f1ea"/>`);
        out.push(`<text x="${pad}" y="${h + pad * 1.1}" font-family="sans-serif" font-size="${fs}" fill="#2b2a28" font-weight="700">${xmlEsc(opts.title)}</text>`);
        out.push(`<text x="${w - pad}" y="${h + pad * 1.1}" font-family="sans-serif" font-size="${Math.round(fs * 0.8)}" fill="#5b5a56" text-anchor="end">${xmlEsc(opts.scaleNote)}</text>`);
        items.forEach((it, k) => {
            const x = pad + k * sw;
            out.push(`<rect x="${num(x)}" y="${num(y0)}" width="${num(sw)}" height="${num(sh)}" fill="${xmlEsc(it.color)}" stroke="#00000022" stroke-width="1"/>`);
            if (k)
                out.push(`<text x="${num(x)}" y="${num(y0 + sh + fs * 1.05)}" font-family="sans-serif" font-size="${Math.round(fs * 0.72)}" fill="#3b3a37" text-anchor="middle">${xmlEsc(it.short)}</text>`);
        });
        out.push('</g>\n');
    }
    tick('图例');
    out.push('</svg>\n');
    return new Blob(out, { type: 'image/svg+xml' });
}

self.onmessage = ({ data }: MessageEvent<SvgRequest>) => {
    try {
        const blob = build(data);
        self.postMessage({ type: 'done', blob });
    }
    catch (error: unknown) {
        self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
    }
};
