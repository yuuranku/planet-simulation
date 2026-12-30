// 工程沿用 PoiRender 已筛选、跨经线展开并按施工进度裁切的线路与地点。
interface TerrainWorkHit {
    work: { style?: string; proto?: string; now?: string };
    seg: { now?: string; supersededBy?: unknown; travelPts?: ArrayLike<number> };
}
interface TerrainWorkHits {
    workHits: (TerrainWorkHit & { pts: [number, number][] })[];
    workPoints: (TerrainWorkHit & { x: number; y: number })[];
}

interface TerrainRoadBridge {
    x: number;
    y: number;
    angle: number;
    length: number;
    width: number;
    grade: number;
}

const TerrainWorks = (() => {
    type V = [number, number, number];
    type Anchor = { x: number; y: number; z: number; dx: number; dy: number };
    const stone = 0xa29d90,
        coping = 0xc6bfae,
        slate = 0x485763,
        wood = 0x8d7662,
        dark = 0x343e44;
    const defense = new Set(['wall', 'beacon', 'coastdef']);
    const limit = 18000 * 18; // 顶点每个 6 个浮点数，每帧至多 1.3 MB。
    function build(
        hits: TerrainWorkHits,
        c: TerrainPose,
        scaleKm: number,
        height: (gx: number, gy: number) => number,
        bridges: readonly TerrainRoadBridge[] = [],
        spans?: TerrainRoadBridge[]
    ): Float32Array {
        const pxKm = c.scale / scaleKm;
        const works = pxKm >= 0.45 && (hits.workHits.length || hits.workPoints.length);
        if (!Number.isFinite(pxKm) || (!works && !bridges.length)) return new Float32Array();
        // 在大陆视野让位给制图符号，近景逐渐显出步道、墙垛与箭窗。
        const unit = Math.min(12, 0.46 + 0.67 * Math.sqrt(pxKm));
        const detail = unit > 2.5,
            fine = unit > 4;
        let data = new Float32Array(4096),
            used = 0;
        const ground = (x: number, y: number) => height(c.cx + x / c.scale, c.cy + y / c.scale);
        function vertex(p: V, color: number, light: number) {
            data[used++] = p[0];
            data[used++] = p[1];
            data[used++] = p[2];
            data[used++] = ((color >> 16) & 255) * light;
            data[used++] = ((color >> 8) & 255) * light;
            data[used++] = (color & 255) * light;
        }
        function face(a: V, b: V, d: V, e: V, color: number) {
            if (used + 36 > limit) return;
            if (used + 36 > data.length) {
                const larger = new Float32Array(Math.min(limit, data.length * 2));
                larger.set(data);
                data = larger;
            }
            const x = b[0] - a[0],
                y = b[1] - a[1],
                z = b[2] - a[2];
            const u = e[0] - a[0],
                v = e[1] - a[1],
                w = e[2] - a[2];
            const nx = y * w - z * v,
                ny = z * u - x * w,
                nz = x * v - y * u;
            const light = (0.83 + (0.42 * (-0.59 * nx - 0.43 * ny + 0.68 * nz)) / (Math.hypot(nx, ny, nz) || 1)) / 255;
            const base = nz === 0 ? light * 0.78 : light;
            vertex(a, color, base);
            vertex(b, color, base);
            vertex(d, color, light);
            vertex(a, color, base);
            vertex(d, color, light);
            vertex(e, color, light);
        }
        function point(p: Anchor, along: number, side: number, z: number): V {
            return [
                p.x + (p.dx * along - p.dy * side) * unit,
                p.y + (p.dy * along + p.dx * side) * unit,
                p.z + z * unit
            ];
        }
        // 沿线坐标下的台基、城楼和攒尖屋顶。上口可收分。
        function block(
            p: Anchor,
            x: number,
            y: number,
            low: number,
            high: number,
            width: number,
            depth: number,
            color: number,
            topWidth = width,
            topDepth = depth
        ) {
            const ring = (z: number, a: number, b: number) => [
                point(p, x - a / 2, y - b / 2, z),
                point(p, x + a / 2, y - b / 2, z),
                point(p, x + a / 2, y + b / 2, z),
                point(p, x - a / 2, y + b / 2, z)
            ];
            const base = ring(low, width, depth),
                cap = ring(high, topWidth, topDepth);
            for (let i = 0; i < 4; ++i) {
                const j = (i + 1) % 4;
                face(base[i], base[j], cap[j], cap[i], color);
            }
            face(cap[0], cap[1], cap[2], cap[3], color);
        }
        function tower(p: Anchor, style: string, n: number, broken: boolean) {
            const beacon = style === 'beacon',
                coast = style === 'coastdef';
            const w = beacon ? 1.9 : coast ? 3.3 : 2.3;
            const h = broken ? 0.68 : coast ? 1.25 : beacon ? 2.45 : 1.85;
            block(p, 0, 0, -1.4, h, w + 0.38, w + 0.38, beacon ? 0xab9579 : stone, w, w);
            if (broken) return;
            block(p, 0, 0, h, h + 0.18, w + 0.21, w + 0.21, coping);
            if (beacon || n % 3 === 1) {
                if (beacon) block(p, 0, 0, h + 0.18, h + 0.4, 1, 1, dark);
                if (detail)
                    for (const sign of [-1, 1]) {
                        for (let i = -1; i <= 1; i++) {
                            block(p, i * w * 0.42, sign * w * 0.43, h + 0.18, h + 0.55, 0.38, 0.38, stone);
                            if (!i) block(p, sign * w * 0.43, 0, h + 0.18, h + 0.55, 0.38, 0.38, stone);
                        }
                    }
                return;
            }
            block(p, 0, 0, h + 0.18, h + 1.28, 1.91, 1.72, coast ? 0xb8bcb2 : 0xbcb3a0);
            if (detail)
                for (const sign of [-1, 1]) {
                    for (const x of [-0.49, 0, 0.49]) block(p, x, sign * 0.86, h + 0.44, h + 0.99, 0.22, 0.05, dark);
                    block(p, sign * 0.96, 0, h + 0.18, h + 0.91, 0.04, 0.49, dark);
                }
            block(p, 0, 0, h + 1.25, h + 1.44, 2.52, 2.31, dark);
            block(p, 0, 0, h + 1.44, h + 2.08, 2.57, 2.36, slate, 1.58, 0.12);
            if (fine) block(p, 0, 0, h + 2.08, h + 2.2, 1.81, 0.18, 0x777b77);
        }
        // 连续断面共用接缝。底部插入地形，顶面逐段随山脊升降。
        function strip(
            a: Anchor,
            b: Anchor,
            offset: number,
            half: number,
            low: number,
            high: number,
            color: number,
            deck = color
        ) {
            const l = offset - half,
                r = offset + half;
            const al = point(a, 0, l, high),
                ar = point(a, 0, r, high),
                bl = point(b, 0, l, high),
                br = point(b, 0, r, high);
            face(al, bl, br, ar, deck);
            face(point(a, 0, l, low), point(b, 0, l, low), bl, al, color);
            face(point(b, 0, r, low), point(a, 0, r, low), ar, br, color);
        }
        function span(a: Anchor, b: Anchor, style: string, broken: boolean) {
            if (style === 'wall') {
                const h = broken ? 0.37 : 1.08;
                strip(a, b, 0, 0.56, -0.94, h, broken ? 0x938b7c : stone, 0xb0a48c);
                if (detail && !broken)
                    for (const side of [-0.48, 0.48]) strip(a, b, side, 0.09, h, h + 0.22, stone, coping);
            } else if (style === 'canal') {
                strip(a, b, 0, 1.2, -0.5, 0.08, stone, broken ? 0x7e8b83 : 0x6496a6);
                for (const side of [-1.23, 1.23]) strip(a, b, side, 0.19, -0.7, 0.29, stone, coping);
            } else if (style === 'rail') {
                strip(a, b, 0, 0.78, -0.65, 0.09, stone, 0x827c73);
                for (const side of [-0.41, 0.41]) strip(a, b, side, 0.09, 0.09, 0.2, dark, slate);
            } else if (style === 'plank') {
                strip(a, b, 0, 0.58, 0.19, 0.46, wood);
                strip(a, b, 0.52, 0.06, 0.46, 0.68, wood);
            } else if (style === 'road') strip(a, b, 0, 0.83, -0.35, 0.08, stone, 0xc0ae92);
        }

        // 裁剪后才采样高程。高程未知时，按最高山峰保守地放宽朝近端的裁面。
        const halfW = c.width * 0.5,
            halfH = c.height * 0.5;
        const far = -halfH / Math.max(0.035, c.tiltCos - (halfH * c.tiltSin) / c.focal) - 80;
        const near = (halfH + 12000 * c.lift * c.tiltSin) / (c.tiltCos + (halfH * c.tiltSin) / c.focal) + 80;
        const edge = (halfW * c.tiltSin) / c.focal;
        const visible = (x: number, y: number) => {
            const v = x * c.sin + y * c.cos;
            return v >= far && v <= near && Math.abs(x * c.cos - y * c.sin) + edge * v < halfW + 80;
        };
        function line(hit: TerrainWorkHits['workHits'][number], style: string, broken: boolean) {
            const posts = defense.has(style);
            const step = style === 'wall' ? 1 : style === 'beacon' ? 2 : 3;
            const spacing = step * pxKm * 2 ** Math.max(0, Math.ceil(Math.log2((19 * unit) / (step * pxKm))));
            // 排列相位以工程起点为准，平移镜头不会挪动烽火台。
            let length = 0,
                previous: Anchor | undefined;
            for (let i = 1; i < hit.pts.length && used < limit; i++) {
                const [a, b] = hit.pts[i - 1],
                    [d, e] = hit.pts[i];
                const x = (a - c.cx) * c.scale,
                    y = (b - c.cy) * c.scale;
                const len = Math.hypot(d - a, e - b) * c.scale;
                if (!(len > 0)) continue;
                const dx = ((d - a) * c.scale) / len,
                    dy = ((e - b) * c.scale) / len;
                const u = x * c.cos - y * c.sin,
                    v = x * c.sin + y * c.cos,
                    du = dx * c.cos - dy * c.sin,
                    dv = dx * c.sin + dy * c.cos;
                let start = 0,
                    end = len;
                const clip = (room: number, slope: number) => {
                    if (slope > 0) end = Math.min(end, room / slope);
                    else if (slope < 0) start = Math.max(start, room / slope);
                    else if (room < 0) end = -1;
                };
                clip(v - far, -dv);
                clip(near - v, dv);
                clip(halfW + 80 - u - edge * v, du + edge * dv);
                clip(halfW + 80 + u - edge * v, -du + edge * dv);
                const base = length;
                length += len;
                if (end <= start) {
                    previous = undefined;
                    continue;
                }
                const anchor = (t: number): Anchor => {
                    const px = x + t * dx,
                        py = y + t * dy;
                    return { x: px, y: py, dx, dy, z: ground(px, py) };
                };
                if (style !== 'beacon' && style !== 'coastdef') {
                    let p: Anchor = previous && !start ? previous : anchor(start);
                    const stride = detail ? 9 : 7;
                    for (let t = (Math.floor(start / stride) + 1) * stride; t < end && used < limit; t += stride) {
                        const q = anchor(t);
                        span(p, q, style, broken);
                        p = q;
                    }
                    const last = anchor(end),
                        next = hit.pts[i + 1];
                    if (end === len && next) {
                        // 相邻段沿夹角平分线汇合，避免城墙在急弯处自交或露出缝隙。
                        const gap = Math.hypot(next[0] - d, next[1] - e);
                        if (gap > 0) {
                            const ex = (next[0] - d) / gap,
                                ey = (next[1] - e) / gap;
                            const scale = Math.max(0.55, 1 + ex * dx + ey * dy);
                            last.dx = (dx + ex) / scale;
                            last.dy = (dy + ey) / scale;
                        }
                    }
                    span(p, last, style, broken);
                    previous = end === len ? last : undefined;
                }
                function repeat(distance: number, draw: (p: Anchor, n: number) => void) {
                    for (let n = Math.ceil((base + start) / distance); n * distance < base + end && used < limit; ++n) {
                        draw(anchor(n * distance - base), n);
                    }
                }
                if (posts) {
                    repeat(spacing, (p, n) => tower(p, style, n, broken));
                    if (i === hit.pts.length - 1 && end === len && length % spacing > 6 * unit)
                        tower(anchor(len), style, 0, broken);
                }
                if (fine && style === 'wall' && !broken)
                    repeat(unit * 1.13, (p) => {
                        for (const side of [-0.48, 0.48]) block(p, 0, side, 1.23, 1.63, 0.58, 0.19, coping);
                    });
                if (style === 'plank') repeat(2.3 * unit, (p) => block(p, 0, 0, -1, 0.22, 0.25, 1, wood));
                if (style === 'rail' && detail) repeat(1.1 * unit, (p) => block(p, 0, 0, 0.08, 0.16, 0.24, 1.3, wood));
            }
        }

        // 河路交点来自路网。桥台随两岸高程，桥身沿岸间坡度起拱，保留通水的拱腹。
        function crossing(b: TerrainRoadBridge) {
            const x = (b.x - c.cx) * c.scale,
                y = (b.y - c.cy) * c.scale;
            if (!visible(x, y) || !(b.width > 0 && b.length > 0)) return;
            const dx = Math.cos(b.angle),
                dy = Math.sin(b.angle),
                w = b.width / unit,
                half = b.length / 2;
            const start = ground(x - dx * half, y - dy * half),
                end = ground(x + dx * half, y + dy * half);
            const timber = b.grade === 2,
                close = b.width >= 3,
                triple = b.grade === 0 && b.width >= 4;
            const steps = triple ? 16 : close ? 8 : 4;
            const rise = b.width * (timber ? 0.23 : triple ? 0.67 : 0.51);
            const masonry = timber ? 0x75513b : 0x908374;
            let prev: Anchor | undefined,
                previousSoffit = 0;
            for (let i = 0; i <= steps; i++) {
                const t = i / steps,
                    d = b.length * (t - 0.5),
                    px = x + dx * d,
                    py = y + dy * d;
                const bed = i === 0 ? start : i === steps ? end : ground(px, py);
                const z = Math.max(bed, start + (end - start) * t + 4 * t * (1 - t) * rise) + 0.1 * b.width;
                const p = { x: px, y: py, z, dx, dy };
                // 驿道主拱两侧开小拱，官道用单拱。乡道由木排架承托横铺的桥板。
                const ends = i === 0 || i === steps;
                const pier = (triple || timber) && (t === 0.25 || t === 0.75);
                const bottom = (bed - z) / unit - 0.24 * w;
                const u = !triple ? t : t < 0.25 ? t * 4 : t > 0.75 ? t * 4 - 3 : t * 2 - 0.5;
                const soffit = bottom + (-0.16 * w - bottom) * Math.sqrt(4 * u * (1 - u));
                if (prev) {
                    const deck = timber ? (i % 2 ? 0xb48c60 : 0x98754e) : 0xc7b99d;
                    strip(prev, p, 0, 0.6 * w, -0.12 * w, 0, masonry, deck);
                    for (const s of [-0.54, 0.54])
                        strip(
                            prev,
                            p,
                            s * w,
                            0.06 * w,
                            timber ? 0.11 * w : 0,
                            0.2 * w,
                            masonry,
                            timber ? wood : coping
                        );
                    if (!timber) {
                        const a = point(prev, 0, -0.6 * w, previousSoffit),
                            b = point(p, 0, -0.6 * w, soffit),
                            d = point(p, 0, 0.6 * w, soffit),
                            e = point(prev, 0, 0.6 * w, previousSoffit);
                        face(a, b, point(p, 0, -0.6 * w, -0.12 * w), point(prev, 0, -0.6 * w, -0.12 * w), stone);
                        face(d, e, point(prev, 0, 0.6 * w, -0.12 * w), point(p, 0, 0.6 * w, -0.12 * w), stone);
                        face(a, e, d, b, 0x685d52);
                    }
                }
                if (pier && !timber) block(p, 0, 0, bottom, -0.1 * w, 0.32 * w, 1.42 * w, masonry, 0.18 * w, 1.18 * w);
                if ((ends || pier) && (close || timber)) {
                    for (const side of [-0.54, 0.54]) {
                        block(p, 0, side * w, timber ? bottom : -0.04 * w, 0.31 * w, 0.16 * w, 0.16 * w, masonry);
                        if (triple) block(p, 0, side * w, 0.31 * w, 0.39 * w, 0.21 * w, 0.21 * w, coping);
                    }
                }
                prev = p;
                previousSoffit = soffit;
            }
        }

        function bridge(p: Anchor, broken: boolean) {
            for (const x of [-4.8, -1.6, 1.6, 4.8]) block(p, x, 0, -1.4, 0.97, 0.78, 1.84, stone, 0.42, 1.53);
            for (const x of [-3.2, 0, 3.2]) {
                if (broken && !x) continue;
                // 拱腹留空，从侧面能看见地表和水道。
                const foot = (i: number, side: number) =>
                    point(p, x - 1.4 * Math.cos((i * Math.PI) / 8), side, 0.86 + 1.1 * Math.sin((i * Math.PI) / 8));
                for (let i = 0; i < 8; i++) {
                    const a = foot(i, -0.73),
                        b = foot(i + 1, -0.73),
                        d = foot(i + 1, 0.73),
                        e = foot(i, 0.73);
                    const top = (q: V): V => [q[0], q[1], p.z + 2.31 * unit];
                    face(a, b, top(b), top(a), stone);
                    face(d, e, top(e), top(d), stone);
                    face(e, d, b, a, 0x756e63);
                }
                block(p, x, 0, 2.3, 2.46, 3.2, 1.72, coping);
                for (const side of [-0.79, 0.79]) block(p, x, side, 2.45, 2.72, 3.2, 0.12, stone);
            }
        }
        function dam(p: Anchor, broken: boolean) {
            for (let i = -3; i <= 3; i++) {
                if (broken && !i) continue;
                block(p, i * 1.45, 0, -1.8, 2.42, 1.46, 3.24, stone, 1.46, 1.04);
                block(p, i * 1.45, 0, 2.41, 2.66, 1.46, 1.15, coping);
                if (Math.abs(i) < 3) {
                    block(p, i * 1.45, 0.54, 1.61, 2.4, 1.08, 0.48, slate);
                    if (!broken)
                        face(
                            point(p, i * 1.45 - 0.53, 0.78, 1.77),
                            point(p, i * 1.45 + 0.53, 0.78, 1.77),
                            point(p, i * 1.45 + 0.5, 2.9, 0.13),
                            point(p, i * 1.45 - 0.5, 2.9, 0.13),
                            0x89a9af
                        );
                }
            }
            if (!broken)
                for (const side of [-4.35, 4.35]) {
                    block(p, side, 0, 2.6, 3.54, 1.45, 1.35, stone);
                    block(p, side, 0, 3.52, 4, 1.75, 1.61, slate, 1, 0.1);
                }
        }
        function site(hit: TerrainWorkHits['workPoints'][number], broken: boolean) {
            const x = (hit.x - c.cx) * c.scale,
                y = (hit.y - c.cy) * c.scale;
            if (!visible(x, y)) return;
            const pts = hit.seg.travelPts;
            // 桥隧使用实际通行方向。只有代表点的堤坝和梯田沿局部等高线放置。
            const reach = unit * 3;
            const angle =
                pts && pts.length >= 4
                    ? Math.atan2(pts[pts.length - 1] - pts[1], pts[pts.length - 2] - pts[0])
                    : Math.atan2(
                          ground(x + reach, y) - ground(x - reach, y),
                          ground(x, y - reach) - ground(x, y + reach)
                      );
            const p = { x, y, z: ground(x, y), dx: Math.cos(angle), dy: Math.sin(angle) };
            const proto = hit.work.proto;
            if (proto === 'work-bridge') bridge(p, broken);
            else if (proto === 'work-dam') dam(p, broken);
            else if (proto === 'work-tunnel') {
                block(p, 0, 0, -1.1, 2.78, 2.7, 4.2, stone, 2.4, 3.56);
                block(p, 0, 0, 2.77, 3.08, 2.62, 3.84, coping);
                if (!broken) {
                    block(p, 0, 0, -0.1, 1.59, 2.76, 1.82, dark);
                    block(p, 0, 0, 1.59, 2.28, 2.76, 1.82, dark, 2.76, 0.8);
                }
                for (const s of [-1, 1]) block(p, 0, s * 1.61, -1, 0.73, 5.68, 0.61, stone);
            } else if (proto === 'work-levee' || proto === 'work-seawall') {
                for (let i = -2; i <= 2; i++) {
                    if (broken && !i) continue;
                    const [px, py] = point(p, i * 2, 0, 0);
                    const q = { ...p, x: px, y: py, z: ground(px, py) };
                    block(q, 0, 0, -1.25, 0.92, 2, 2.7, proto === 'work-levee' ? 0x998971 : stone, 2, 0.89);
                    block(q, 0, 0, 0.9, 1.08, 2, 0.92, coping);
                }
            } else if (proto === 'work-terraces') {
                for (let i = -2; i <= 2; i++) {
                    const [px, py] = point(p, 0, i * 1.28, 0);
                    const q = { ...p, x: px, y: py, z: ground(px, py) };
                    block(q, 0, 0, -1.6, 0.35, 8 - 0.43 * i * i, 1.37, stone);
                    block(q, 0, 0, 0.34, 0.45, 7.8 - 0.43 * i * i, 1.17, i % 2 ? 0x889573 : 0xa2a580);
                }
            } else if (proto === 'work-qanat') {
                // 沿坡串联的坎儿井竖井口，上窄下宽的井围与凹进的深色井眼。
                for (let i = -2; i <= 2; i++) {
                    const [px, py] = point(p, 0, i * 2.1, 0);
                    const q = { ...p, x: px, y: py, z: ground(px, py) };
                    block(q, 0, 0, -0.8, 0.47, 1.9, 1.9, 0xb2a180, 1.31, 1.31);
                    block(q, 0, 0, 0.47, 0.49, 0.72, 0.72, dark);
                }
            } else if (proto === 'work-tuntian') {
                block(p, 0, 0, -1.2, 0.24, 7.2, 6.1, 0x8a9270);
                for (const sign of [-1, 1]) {
                    block(p, sign * 3.36, 0, 0.24, 0.68, 0.3, 5.8, stone);
                    block(p, 0, sign * 2.9, 0.24, 0.68, 7, 0.3, stone);
                    block(p, sign * 1.55, 0, 0.24, 1.17, 1.6, 4.2, coping);
                    block(p, sign * 1.55, 0, 1.17, 2.1, 1.95, 4.6, slate, 0.13, 3.5);
                }
            } else if (proto === 'work-irrigation' || proto === 'work-polder' || proto === 'work-marsh-drain') {
                const polder = proto === 'work-polder',
                    drain = proto === 'work-marsh-drain';
                const water = broken ? 0x86887d : 0x779da2;
                block(p, 0, 0, -0.93, 0.23, 9, 6, drain ? 0x879282 : 0x9ba276);
                block(p, 0, 0, 0.23, 0.29, 8.9, 0.52, water);
                for (const i of [-3, -1, 1, 3]) block(p, i, 0, 0.23, 0.28, drain ? 0.49 : 0.27, 5.78, water);
                if (polder)
                    for (const sign of [-1, 1]) {
                        block(p, 0, sign * 3, -1, 0.77, 9.6, 0.84, stone, 9.4, 0.39);
                        block(p, sign * 4.5, 0, -1, 0.77, 0.84, 6, stone, 0.39, 6);
                    }
                if (!broken && !drain) {
                    block(p, 0, 0, 0.27, 1.33, 1.72, 1.4, coping);
                    block(p, 0, 0, 1.33, 1.97, 2.03, 1.7, slate, 1.1, 0.17);
                }
            }
        }

        function status(hit: TerrainWorkHit) {
            const state = hit.seg.now ?? hit.work.now;
            if (state === 'superseded' || hit.work.now === 'superseded' || hit.seg.supersededBy) return null;
            return state === 'ruin' || state === 'abandoned' || state === 'breach';
        }
        if (works) {
            for (const hit of hits.workPoints) {
                if (used >= limit) break;
                const broken = status(hit);
                if (broken !== null) site(hit, broken);
            }
            // 先保证防御工事。洲际视野下交通线只保留底图笔触。
            for (const pass of [true, false])
                for (const hit of hits.workHits) {
                    if (used >= limit) break;
                    const style = hit.work.style;
                    if (
                        !style ||
                        defense.has(style) !== pass ||
                        (!pass && (unit < 1.7 || !['canal', 'rail', 'road', 'plank'].includes(style)))
                    )
                        continue;
                    const broken = status(hit);
                    if (broken !== null) line(hit, style, broken);
                }
        }
        // 工程优先，预算不足时整座桥一起省略，不留下断桥。
        for (const bridge of bridges) {
            const start = used;
            crossing(bridge);
            if (used >= limit) {
                used = start;
                break;
            }
            if (used > start) spans?.push(bridge);
        }
        return data.subarray(0, used);
    }
    return { build };
})();
