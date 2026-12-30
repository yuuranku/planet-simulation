/* 重大工程终局几何细化器（1.6.7 · 原版地理融合版）
 * 核心设计原则：一切重大工程都必须 100% 有机融入原版水系、路网与区块边界，绝不生硬另画割裂图形：
 *   1. 大运河 / 地峡运河：必须真正连通「不同流域的真实大河/大湖/海域」或「凿穿真实地峡」，找不到合理两端则宁缺毋滥；
 *   2. 长城 / 烽燧线 / 海防线：直接复用原版 G.Edges.chains 从全分辨率 Hc.regionF 提取真实山川边疆/海岸界线；
 *   3. 驰道 / 栈道 / 铁路干线：优先直接匹配并复用 Cv.roads 的真实道路折线；
 *   4. 大河堤防 / 海塘：精准吸附在真实大河干流或海岸节点，表现为类似大坝的具体水利枢纽点；
 *   5. 灌溉渠系 / 坎儿井 / 围海圩田 / 梯田 / 屯田 / 排沼：全部落位在具体真实地点（不画大范围重叠网纹多边形框）。 */
(function (G: any) {
    'use strict';

    function hashHex(str: string) {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 16777619) >>> 0;
        }
        return h.toString(16).padStart(8, '0').slice(0, 6);
    }

    interface WorkCanalPoint {
        x: number;
        y: number;
    }
    interface WorkTerminal {
        kind: string;
        x: number;
        y: number;
        river?: unknown;
        vertex?: unknown;
    }
    interface WorkCrossingMatch {
        x: number;
        y: number;
        travelPts?: number[] | Float32Array;
    }
    interface WorkSegmentOut {
        pts: Float32Array | number[];
        sourceId: string;
        regions: number[];
        cities: number[];
        edges: number[];
        builder: {
            p: number;
            q: number;
            lin: number;
            country: string;
            ruler: string;
        };
        start: number;
        done: number | null;
        log: [number, string, string, string?][];
        eventId?: string;
        geoCell?: number;
        canalId?: number;
        magic?: string;
        now: string;
        terminals?: WorkTerminal[];
        travelPts?: number[] | Float32Array;
        id?: string;
        lenKm?: number;
        supersededBy?: string;
    }
    interface WorkRiverMouth {
        river: unknown;
        vertex: unknown;
    }

    // 这些原型在世界地图上统一表现为具体地点工程（不画粗糙范围框或跑偏蓝线）
    const POINT_WORK_PROTOS = new Set([
        'work-levee', 'work-seawall', 'work-dam', 'work-bridge', 'work-tunnel',
        'work-irrigation', 'work-qanat', 'work-polder', 'work-terraces', 'work-marsh-drain', 'work-tuntian'
    ]);

    function build(world: any, Hc: any, shortFn: any) {
        const DW = G.DataWorks;
        if (!DW || !world || !Hc || !Hc.Pol || !Hc.R) return [];
        const { P, Hy, Cv, cfg } = world;
        const geo: GeoWorldData | null = world.Geo?.geoV >= 2 ? world.Geo : null;
        const { R, C, Pol } = Hc;
        const regionF = Hc.regionF || null;
        const W = P.W, H = P.H, elev = P.elev, lake = Hy.lake;
        const Rkm = (cfg && cfg.radius) || 6371;
        const wrapX = (x: number) => ((x % W) + W) % W;
        const wrapD = (d: number) => d - Math.round(d / W) * W;
        const km = (ax: number, ay: number, bx: number, by: number) => {
            const la = (0.5 - ay / H) * Math.PI, lb = (0.5 - by / H) * Math.PI;
            const dl = wrapD(bx - ax) * 2 * Math.PI / W;
            const s = Math.sin((lb - la) / 2) ** 2 + Math.cos(la) * Math.cos(lb) * Math.sin(dl / 2) ** 2;
            return 2 * Rkm * Math.asin(Math.sqrt(Math.max(0, Math.min(1, s))));
        };
        const rawList = Pol.worksRaw;
        if (cfg?.workScale === 'off' || !rawList?.length) return [];

        const dated = (list: Array<[number, string]> | null | undefined, y: number) => {
            if (!list || !list.length) return [0, ''];
            let v = list[0];
            for (const row of list) { if (row[0] > y) break; v = row; }
            return v;
        };
        const polityShort = (q: any, y: number) => {
            if (!q) return '';
            if (shortFn) return shortFn(q, y);
            const nm = dated(q.names, y)[1];
            return nm || q.short || '';
        };
        const settlements = new Map<number, number[]>();
        for (const c of C?.cities || []) {
            const city = Cv.cities[c.idx];
            if (!city || city.ruined || city.pop <= 0 || city.tier === 'site') continue;
            if (!settlements.has(c.r)) settlements.set(c.r, []);
            settlements.get(c.r)!.push(c.idx);
        }
        const cityInR = (r: number) => {
            let best = null, bp = -1;
            for (const c of C?.cities || []) {
                if (c.r === r && !c.fort && (c.final || 0) > bp) { bp = c.final || 0; best = c; }
            }
            return best;
        };
        const cityNameAt = (c: any, y: number) => {
            if (!c) return '';
            if (c.names && c.names.length) return dated(c.names, y)[1] || c.name;
            return c.name || '';
        };
        const nearestRiverName = (x: number, y: number) => {
            let best = null, bd = 480;
            for (const rv of (Cv.riverNames || [])) {
                if (!rv || !rv.name) continue;
                const d = km(x, y, rv.x, rv.y);
                if (d < bd) { bd = d; best = rv.name; }
            }
            return best;
        };
        const nearestPeakName = (x: number, y: number) => {
            let best = null, bd = 480;
            for (const l of (Cv.labels || [])) {
                if (!l || !l.name || (l.type !== 'peak' && l.type !== 'snow' && l.type !== 'mountain')) continue;
                const d = km(x, y, l.x, l.y);
                if (d < bd) { bd = d; best = l.name; }
            }
            return best;
        };

        // 预采集真实通航河道节点（带流域/河流编号，供大运河跨流域精准接驳与大河堤防吸附）
        const riverNodes: any = [], riverVertices = new Set();
        const Rv = Hy.riversView || Hy.rivers;
        if (Rv && Rv.offs && Rv.pts) {
            for (let k = 0; k < Rv.offs.length - 1; k++) {
                const a = Rv.offs[k], z = Rv.offs[k + 1];
                for (let v = a; v < z; v++) {
                    const rx = wrapX(Rv.pts[v * 7]), ry = Rv.pts[v * 7 + 1], rq = Rv.pts[v * 7 + 2];
                    if (rq < 120) continue; // 只接驳够宽的通航河段
                    // 主支流在汇合处可引用同一个物理顶点。河段编号不同并不代表两个端点。
                    const key = rx + ':' + ry;
                    if (riverVertices.has(key)) continue;
                    riverVertices.add(key);
                    riverNodes.push({ x: rx, y: ry, q: rq, rid: k, vertex: v });
                }
            }
        }

        // 查找指定坐标附近最近的真实大河节点（用于大河堤防/大坝吸附）
        function snapToRiver(tx: number, ty: number, maxKm = 260) {
            let best = null, bestSc = Infinity;
            for (const rn of riverNodes) {
                const d = km(tx, ty, rn.x, rn.y);
                if (d > maxKm) continue;
                const sc = d - Math.min(80, Math.sqrt(rn.q) * 0.4);
                if (sc < bestSc) { bestSc = sc; best = rn; }
            }
            return best;
        }

        // 查找指定坐标附近最近的真实海岸点（用于海塘吸附）
        const CARDINAL = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        function nearestShore(tx: number, ty: number, rx: number, ry: number, maxKm: number, includeLake: boolean) {
            const ix = Math.floor(tx), iy = Math.floor(ty);
            let best = null, bd = maxKm;
            for (let y = Math.max(0, iy - ry); y <= Math.min(H - 1, iy + ry); y++) {
                for (let x = ix - rx; x <= ix + rx; x++) {
                    const c = y * W + wrapX(x);
                    if (elev[c] <= 0 || lake?.[c]) continue;
                    for (const [dx, dy] of CARDINAL) {
                        if (y + dy < 0 || y + dy >= H) continue;
                        const n = (y + dy) * W + wrapX(x + dx);
                        const kind = lake?.[n] ? (includeLake ? 'lake' : null) : elev[n] <= 0 ? 'coast' : null;
                        if (!kind) continue;
                        const px = x + 0.5 + dx / 2, py = y + 0.5 + dy / 2, d = km(tx, ty, px, py);
                        if (d <= bd) { bd = d; best = { x: px, y: py, kind, dx, dy }; }
                    }
                }
            }
            return best;
        }
        function continuous(pts: ArrayLike<number>) {
            const out = Float32Array.from(pts);
            let previous = wrapX(out[0]);
            for (let i = 0; i < out.length; i += 2) {
                previous += wrapD(out[i] - previous);
                out[i] = previous;
            }
            return out;
        }
        function simplifyAndSmoothBoundary(pts: any, eps = 1.6, iters = 3) {
            pts = continuous(pts);
            const keep = new Uint8Array(pts.length / 2);
            keep[0] = keep[keep.length - 1] = 1;
            const stack: any = [[0, pts.length - 2]];
            while (stack.length) {
                const [a, b] = stack.pop(), ax = pts[a], ay = pts[a + 1];
                const dx = pts[b] - ax, dy = pts[b + 1] - ay, l2 = dx * dx + dy * dy;
                let max = eps * eps, split = 0;
                for (let i = a + 2; i < b; i += 2) {
                    const px = pts[i] - ax, py = pts[i + 1] - ay;
                    const t = l2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / l2)) : 0;
                    const d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
                    if (d > max) { split = i; max = d; }
                }
                if (split) { keep[split / 2] = 1; stack.push([a, split], [split, b]); }
            }
            const simple = [];
            for (let i = 0; i < keep.length; i++) if (keep[i]) simple.push(pts[i * 2], pts[i * 2 + 1]);
            let resampled = resample(simple);
            for (let it = 0; it < iters; it++) for (const f of [0.48, -0.50]) {
                const next = resampled.slice();
                for (let i = 2; i < next.length - 2; i++) next[i] += f * ((resampled[i - 2] + resampled[i + 2]) / 2 - resampled[i]);
                resampled = next;
            }
            return resampled;
        }
        function resample(pts: any) {
            const length: any = [0];
            for (let i = 2; i < pts.length; i += 2) length.push(length.at(-1) + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
            const total = length.at(-1), steps = Math.max(3, Math.ceil(total / .72));
            const out = new Float32Array((steps + 1) * 2);
            let i = 1;
            for (let s = 0; s <= steps; s++) {
                const at = total * s / steps;
                while (i < length.length - 1 && length[i] < at) i++;
                const t = (at - length[i - 1]) / (length[i] - length[i - 1] || 1);
                out[s * 2] = pts[i * 2 - 2] + t * (pts[i * 2] - pts[i * 2 - 2]);
                out[s * 2 + 1] = pts[i * 2 - 1] + t * (pts[i * 2 + 1] - pts[i * 2 - 1]);
            }
            return out;
        }

        // Route in unwrapped grid coordinates. Only canal mouths may touch the sea.
        function terrainRoute(ax: number,ay: number,bx: number,by: number,mode: string) {
            bx=ax+wrapD(bx-ax);
            const canal=mode==='canal', rail=mode==='rail';
            const cell=(x: number,y: number)=>y*W+wrapX(x);
            const dry=(x: number,y: number)=>y>=0&&y<H&&elev[cell(x,y)]>0&&!lake[cell(x,y)]&&(!canal||elev[cell(x,y)]<1350);
            const anchor=(x: number,y: number)=>{
                let best=null,bd=2;
                for(let j=Math.floor(y)-1;j<=Math.floor(y)+1;j++)for(let i=Math.floor(x)-1;i<=Math.floor(x)+1;i++){
                    const distance=Math.hypot(i+.5-x,j+.5-y);
                    if(dry(i,j)&&distance<bd){best=[i,j];bd=distance;}
                }
                return bd<=.72?best:null;
            };
            const a=anchor(ax,ay), b=anchor(bx,by);
            if(!a||!b)return null;
            const pad=Math.ceil(Math.min(38,5+Math.hypot(b[0]-a[0],b[1]-a[1])*.26));
            const x0=Math.min(a[0],b[0])-pad, y0=Math.max(0,Math.min(a[1],b[1])-pad);
            const width=Math.max(a[0],b[0])+pad-x0+1, height=Math.min(H-1,Math.max(a[1],b[1])+pad)-y0+1;
            const idx=(x: number,y: number)=>(y-y0)*width+x-x0, start=idx(a[0],a[1]), end=idx(b[0],b[1]);
            const costs=new Float64Array(width*height).fill(Infinity),parent=new Int32Array(costs.length).fill(-1);
            const heap=new G.HistoryRegions.Heap(128),closed=new Uint8Array(costs.length);
            costs[start]=0;heap.push(start,0);
            while(heap.n){
                const k=heap.pop();if(closed[k])continue;if(k===end)break;closed[k]=1;
                const x=x0+k%width,y=y0+Math.floor(k/width),z=elev[cell(x,y)];
                for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
                    const i=x+dx,j=y+dy;
                    if(!(dx||dy)||i<x0||j<y0||i>=x0+width||j>=y0+height||!dry(i,j))continue;
                    if(dx&&dy&&(!dry(i,y)||!dry(x,j)))continue;
                    const n=idx(i,j),nz=elev[cell(i,j)],length=dx&&dy?Math.SQRT2:1;
                    const candidate=costs[k]+length*(1+(canal?.0016:.00018)*nz)+Math.abs(nz-z)*(canal?.023:rail?.012:.0055);
                    if(candidate>=costs[n])continue;
                    costs[n]=candidate;parent[n]=k;heap.push(n,candidate+Math.hypot(i-b[0],j-b[1]));
                }
            }
            if(!Number.isFinite(costs[end]))return null;
            const nodes=[];
            for(let k=end;k>=0;k=parent[k])nodes.push([x0+k%width+.5,y0+Math.floor(k/width)+.5]);
            nodes.reverse();
            const line=[ax,ay];
            for(let i=0;i<nodes.length;i++){
                const [x,y]=nodes[i], prev=nodes[i-1]||[ax,ay], next=nodes[i+1]||[bx,by];
                line.push(.18*prev[0]+.82*x,.18*prev[1]+.82*y,.82*x+.18*next[0],.82*y+.18*next[1]);
            }
            line.push(bx,by);return Float32Array.from(line);
        }

        const canalSites: WorkTerminal[][]=[];
        const usedCanal=(a: WorkCanalPoint,b: WorkCanalPoint)=>canalSites.some(([p,q]: WorkTerminal[])=>
            Math.min(Math.max(km(a.x,a.y,p.x,p.y),km(b.x,b.y,q.x,q.y)),Math.max(km(a.x,a.y,q.x,q.y),km(b.x,b.y,p.x,p.y)))<58);

        // 大运河连接两条不同的通航河道。
        function buildRealGrandCanal(regions: readonly number[]) {
            if (!regions || !regions.length || !riverNodes.length) return null;
            const r0 = regions[0];
            const cx = R.cx[r0], cy = R.cy[r0];
            // 收集周边 550km 内全部通航河道点，按河流编号分组
            const near = [];
            for (const rn of riverNodes) {
                if (km(cx, cy, rn.x, rn.y) <= 580) near.push(rn);
            }
            // 找分属不同河流、陆地跨距在 85~440km 且沿程低平的接驳对
            let bestPair = null, bestScore = 1e9;
            for (let i = 0; i < near.length; i++) {
                const a = near[i];
                for (let j = i + 1; j < near.length; j++) {
                    const b = near[j];
                    if (a.rid === b.rid || usedCanal(a,b)) continue; // 关键：绝不在同一条河上自己绕弯！
                    const d = km(a.x, a.y, b.x, b.y);
                    if (d < 85 || d > 440) continue;
                    // 中点高程预筛：平原/低谷越低越好
                    const mx = wrapX(a.x + wrapD(b.x - a.x) * 0.5);
                    const my = Math.max(1, Math.min(H - 2, (a.y + b.y) * 0.5));
                    const mc = Math.floor(my) * W + Math.floor(mx);
                    if (elev[mc] <= 0 || lake[mc] || elev[mc] > 950) continue;
                    const sc = d + km(cx,cy,mx,my)*.72 + elev[mc] * 0.45 - Math.min(120, Math.sqrt(a.q + b.q) * 0.25);
                    if (sc < bestScore) { bestScore = sc; bestPair = [a, b]; }
                }
            }
            if (!bestPair) return null;
            const [a,b] = bestPair;
            const pts = terrainRoute(a.x, a.y, b.x, b.y, 'canal');
            return pts && { pts, mouths: bestPair.map(p => ({ river: p.rid, vertex: p.vertex })) };
        }


        // 3. 长城 / 烽燧线 / 海防线：直接复用原版 G.Edges.chains 从全分辨率 regionF 提取真实山川边疆/海岸界线
        function extractRegionBoundaryLine(pairs: any, regions: any, coastOnly: boolean) {
            const pairStride = Math.max(65536, (R.nR || 0) + 1);
            const key = (a: number, b: number) => Math.min(a, b) * pairStride + Math.max(a, b);
            const allowed = new Set(pairs.map(([a, b]: any) => key(a, b)));
            const nearby: any = new Set(coastOnly ? regions : pairs.flatMap(([a, b]: any) => [a, b]));
            if (!regionF || !G.Edges?.chains || !nearby.size) return null;
            // 计算集合 A 的包围盒以实现毫秒级局部构链（绝不扫描全图浪费耗时）
            let minX = W, maxX = -1, minY = H, maxY = -1;
            const refX = R.cx[nearby.values().next().value];
            for (const r of nearby) {
                const x = refX + wrapD(R.cx[r] - refX), y = R.cy[r];
                const pad = Math.min(64, Math.sqrt(Math.max(50, R.area?.[r] || 600)) * 0.45 + 10);
                if (x - pad < minX) minX = x - pad;
                if (x + pad > maxX) maxX = x + pad;
                if (y - pad < minY) minY = y - pad;
                if (y + pad > maxY) maxY = y + pad;
            }
            const y0 = Math.max(0, Math.floor(minY)), y1 = Math.min(H - 1, Math.ceil(maxY));
            const x0 = Math.floor(minX) - 1, x1 = Math.ceil(maxX) + 1;
            const bw = Math.min(W, Math.max(8, x1 - x0 + 1)), bh = y1 - y0 + 1;
            if (!(bh > 1)) return null;

            // 构建局部二值/三值标签块：1 = 己方区块, 2 = 敌方/游牧/海面, 0 = 其他
            const sub = new Int32Array(bw * bh).fill(-1);
            for (let j = 0; j < bh; j++) {
                const gy = y0 + j;
                for (let i = 0; i < bw; i++) {
                    const gx = wrapX(x0 + i);
                    const cell = gy * W + gx;
                    const r = regionF[cell];
                    if (coastOnly && elev[cell] <= 0 && !lake?.[cell]) sub[j * bw + i] = 0;
                    else if (r > 0 && nearby.has(r)) sub[j * bw + i] = r;
                }
            }
            const ch = G.Edges.chains(sub, bw, bh, (a: any, b: any) =>
                a >= 0 && b >= 0 && (coastOnly ? Math.min(a, b) === 0 : allowed.has(key(a, b))));
            if (!ch || !ch.off || ch.off.length < 2) return null;

            const runs = [];
            for (let k = 0; k < ch.off.length - 1; k++) {
                const a = ch.off[k], z = ch.off[k + 1], line = [];
                let prev = ch.pts[a], valid = true;
                for (let i = a; i < z; i += 2) {
                    let x = ch.pts[i];
                    x += Math.round((prev - x) / bw) * bw;
                    // Edges.chains 的局部切片也会环绕。拒绝计算窗口的假接缝，不拒绝真实经度接缝。
                    if (bw !== W && (x < 0.001 || x >= bw - 0.001)) { valid = false; break; }
                    line.push(x0 + x, y0 + ch.pts[i + 1]);
                    prev = x;
                }
                if (valid && line.length >= 4) runs.push(line);
            }
            const sameVertex = (a: any, i: number, b: any, j: number) => Math.abs(wrapD(a[i] - b[j])) < 0.001 && Math.abs(a[i + 1] - b[j + 1]) < 0.001;
            const reverse = (line: any) => {
                const out = [];
                for (let i = line.length - 2; i >= 0; i -= 2) out.push(line[i], line[i + 1]);
                return out;
            };
            let longest = null, length = 0;
            while (runs.length) {
                let chain: any = runs.pop();
                for (let i = 0; i < runs.length;) {
                    let next = runs[i], end = chain.length - 2, nEnd = next.length - 2;
                    if (sameVertex(chain, 0, next, 0) || sameVertex(chain, 0, next, nEnd)) { chain = reverse(chain); end = chain.length - 2; }
                    if (sameVertex(chain, end, next, nEnd)) next = reverse(next);
                    if (!sameVertex(chain, end, next, 0)) { i++; continue; }
                    chain = chain.concat(next.slice(2));
                    runs.splice(i, 1);
                    i = 0;
                }
                const len = lineStats(chain).len;
                if (len > length) { length = len; longest = chain; }
            }
            return longest ? simplifyAndSmoothBoundary(longest, .48, 2) : null;
        }

        // 4. 驰道 / 栈道 / 铁路干线：优先直接复用 Cv.roads 中已存在的真实道路折线
        function matchExistingRoad(regions: any) {
            if (!Cv.roads || !regions || regions.length < 2) return null;
            const cA = cityInR(regions[0]), cB = cityInR(regions[regions.length - 1]);
            const ax = cA ? cA.x : R.cx[regions[0]], ay = cA ? cA.y : R.cy[regions[0]];
            const bx = cB ? cB.x : R.cx[regions[regions.length - 1]], by = cB ? cB.y : R.cy[regions[regions.length - 1]];
            const pools = [Cv.roads.trunk || [], Cv.roads.regional || []];
            let bestLine = null, bestSc = 1e9, flip = false;
            for (const list of pools) {
                for (const line of list) {
                    if (!line || line.length < 6) continue;
                    const x0 = line[0], y0 = line[1], x1 = line[line.length - 2], y1 = line[line.length - 1];
                    const d1 = km(ax, ay, x0, y0) + km(bx, by, x1, y1);
                    const d2 = km(ax, ay, x1, y1) + km(bx, by, x0, y0);
                    const d = Math.min(d1, d2);
                    if (d < Math.min(145,km(ax,ay,bx,by)*.32) && d < bestSc) { bestSc = d; bestLine = line; flip = d2 < d1; }
                }
            }
            if (!bestLine) return null;
            const pts = Float32Array.from(bestLine);
            if (flip) reverseLine(pts);
            return pts;
        }

        function lineStats(pts: ArrayLike<number>) {
            let len = 0, climb = 0, prevZ: number | null = null;
            for (let i = 0; i + 3 < pts.length; i += 2) {
                const ax = pts[i], ay = pts[i + 1], bx = pts[i + 2], by = pts[i + 3];
                len += km(ax, ay, bx, by);
                const z = elev[Math.max(0, Math.min(H - 1, Math.floor(by))) * W + Math.floor(wrapX(bx))];
                if (prevZ !== null && z > prevZ) climb += z - prevZ;
                prevZ = z;
            }
            return { len, climb };
        }
        function publishableLine(pts: number[] | Float32Array, minKm = 85) {
            return pts.length >= 8 && !pts.some((v: number, i: number) => !Number.isFinite(v) ||
                i >= 2 && i % 2 === 0 && Math.abs(v - pts[i - 2]) > W / 4) && lineStats(pts).len >= minKm;
        }

        function nearestFeature<T extends { x: number; y: number }>(items: T[] | null | undefined, x: number, y: number, max: number, kind: string, test: (item: T) => boolean = () => true) {
            let best: { kind: string; x: number; y: number } | null = null, bd = max;
            const dyMax = max * H / (Math.PI * Rkm);
            for (const item of items || []) {
                if (!item || Math.abs(item.y - y) > dyMax || !test(item)) continue;
                const d = km(x, y, item.x, item.y);
                if (d <= bd) { bd = d; best = { kind, x: item.x, y: item.y }; }
            }
            return best;
        }
        function geographyAt(x: number, y: number) {
            const fort = nearestFeature<{ x: number; y: number }>(Cv.forts, x, y, 75, 'fort');
            if (fort) return fort;
            const dy = 65 * H / (Math.PI * Rkm);
            const dx = dy * W / H / 2 / Math.max(0.015, Math.sin(Math.PI * y / H));
            const shore = nearestShore(x, y, Math.min(W / 2, Math.ceil(dx) + 1), Math.ceil(dy) + 1, 65, true);
            if (shore) return shore;
            const peak = nearestFeature<{ x: number; y: number; type?: string }>(Cv.labels, x, y, 75, 'peak', (l) => l.type === 'peak' || l.type === 'snow');
            if (peak) return peak;
            const river = nearestFeature<{ x: number; y: number }>(riverNodes, x, y, 65, 'river');
            return river || nearestFeature<{ x: number; y: number; pop?: number }>(Cv.cities, x, y, 60, 'city', (c) => c.pop !== 0) || { kind: 'none', x, y };
        }
        function anchorLineTerminals(pts: number[] | Float32Array, kinds: string[] | undefined, road: boolean): WorkTerminal[] {
            return [0, 1].map((end: number): WorkTerminal => {
                const i = end ? pts.length - 2 : 0, x = pts[i], y = pts[i + 1];
                // 已连通真实水系的船闸不能被附近的陆上锚点拖离河道/海岸。
                if (kinds) return { kind: kinds[end], x, y };
                const near = geographyAt(x, y);
                if(road && near.kind==='fort'){
                    const dx=wrapD(near.x-x),dy=near.y-y;
                    const steps=Math.ceil(Math.hypot(dx,dy)*8);
                    let dry=true;
                    for(let j=0;j<=steps;j++){
                        const t=j/Math.max(1,steps),k=Math.floor(y+dy*t)*W+wrapX(Math.floor(x+dx*t));
                        if(!(elev[k]>0)||lake[k]){dry=false;break;}
                    }
                    if(dry && Math.hypot(dx,dy)<=.85){
                        pts[i]=x+dx;pts[i+1]=near.y;
                        return {kind:'fort',x:pts[i],y:pts[i+1]};
                    }
                }
                return {kind:km(x,y,near.x,near.y)<15?near.kind:'none',x,y};
            });
        }
        function reverseLine(pts: number[] | Float32Array): void {
            for (let a = 0, b = pts.length - 2; a < b; a += 2, b -= 2) {
                [pts[a], pts[b]] = [pts[b], pts[a]];
                [pts[a + 1], pts[b + 1]] = [pts[b + 1], pts[a + 1]];
            }
        }
        const flip = (seg: WorkSegmentOut): void => { reverseLine(seg.pts); seg.terminals!.reverse(); };
        function joinLineSegments(input: WorkSegmentOut[]): WorkSegmentOut[][] {
            const groups: WorkSegmentOut[][] = [];
            for (const seg of input) {
                const group = groups.at(-1), last = group?.at(-1);
                if (!last) { groups.push([seg]); continue; }
                let near = .01001, a = -1, b = -1;
                for (const u of group!.length === 1 ? [0, 1] : [1]) for (const v of [0, 1]) {
                    const p = last.terminals![u], q = seg.terminals![v], d = km(p.x, p.y, q.x, q.y);
                    if (d < near) { near = d; a = u; b = v; }
                }
                if (a < 0) { groups.push([seg]); continue; }
                if (a === 0) flip(last);
                if (b === 1) flip(seg);
                const lastEndX = last.pts[last.pts.length - 2], lastEndY = last.pts[last.pts.length - 1];
                const shift = Math.round((lastEndX - seg.pts[0]) / W) * W;
                if (shift) for (let i = 0; i < seg.pts.length; i += 2) seg.pts[i] += shift;
                seg.terminals![0].x = seg.pts[0]; seg.terminals![1].x = seg.pts[seg.pts.length - 2];
                seg.pts[0] = seg.terminals![0].x = lastEndX;
                seg.pts[1] = seg.terminals![0].y = lastEndY;
                group!.push(seg);
            }
            return groups;
        }

        const out = [], walls = [];
        const source = new Map<WorkSegmentOut, { seg: any; si: number }>();
        const usedNames = new Set();
        const usedPointSpots: [number, number][] = [];
        const pointFarEnough = (x: number, y: number) => usedPointSpots.every((p: [number, number]) => km(x, y, p[0], p[1]) >= 85);
        // 桥址取自路网与河道的交点。隧道采用已有越岭道路的高点，门户与导航共享道路顶点。
        function crossingSite(proto: string, seg: { regions: number[] }, x: number, y: number): WorkCrossingMatch | null {
            const bridge = proto === 'work-bridge';
            const inside = (px: number, py: number) => !regionF || seg.regions.includes(regionF[Math.floor(py) * W + Math.floor(wrapX(px))]);
            let best = Infinity, match: WorkCrossingMatch | undefined;
            if (bridge) {
                for (const [bx, by, , rank, flow] of Cv.bridges || []) {
                    if (!inside(bx, by) || !pointFarEnough(bx, by)) continue;
                    const cost = km(x, y, bx, by) + rank * 16 - flow * 12;
                    if (cost < best) { best = cost; match = { x: bx, y: by }; }
                }
                if (!match) return null;
            }
            best = Infinity;
            const at = (line: ArrayLike<number>, i: number) => elev[Math.floor(line[i + 1]) * W + Math.floor(wrapX(line[i]))];
            for (const kind of ['trunk','regional','local']) for (const line of Cv.roads[kind] || []) {
                for (let i = 2; i < line.length; i += 2) {
                    const ax = line[i - 2], ay = line[i - 1], bx = line[i], by = line[i+1];
                    if (Math.abs(ax-bx) > W / 2) continue;
                    if (bridge && match) {
                        const dx = bx - ax, dy = by - ay;
                        const t = ((match.x-ax)*dx + (match.y-ay)*dy) / (dx*dx + dy*dy || 1);
                        if (t < 0 || t > 1 || Math.hypot(ax+t*dx-match.x, ay+t*dy-match.y) > .001) continue;
                        match.travelPts = line.slice(i-2, i+2);
                        return match;
                    }
                    if (i + 3 >= line.length || !inside(bx, by)) continue;
                    const z = at(line, i), left = at(line, i-2), right = at(line, i+2);
                    if (z < 220 || z < Math.max(left, right)) continue;
                    const cost = km(x, y, bx, by) - Math.min(120, (z - (left+right)/2) * .25);
                    if (cost >= best || !pointFarEnough(bx, by)) continue;
                    best = cost;
                    match = { x: bx, y: by, travelPts: line.slice(i-2, i+4) };
                }
            }
            return match?.travelPts ? match : null;
        }

        function landSite(cell: number): { x: number; y: number } | undefined {
            const x = cell % (W / 2) * 2, y = Math.floor(cell / (W / 2)) * 2;
            for (let k = 0; k < 4; k++) {
                const px = x + (k & 1), py = y + (k >> 1), f = py * W + px;
                if (elev[f] > 0 && !lake[f]) return { x: px + .5, y: py + .5 };
            }
            return undefined;
        }


        for (const raw of rawList) {
            const proto = DW.BY_ID[raw.proto];
            if (!proto || !raw.segs || !raw.segs.length) continue;

            // 区域类工程与河堤/海塘在世界地图上统一表现为具体工程坐标点（不画重叠网纹多边形或歪蓝线）
            const effectiveGeom = POINT_WORK_PROTOS.has(proto.id) ? 'point' : proto.geom;
            const segsOut = [];
            let totalArea = 0;

            for (let si = 0; si < raw.segs.length; si++) {
                const seg = raw.segs[si];
                delete seg.unlocatedReason;
                const qObj = Pol.polities?.[seg.builderP];
                const stateName = polityShort(qObj, seg.start) || '古国';
                let pts: Float32Array | number[] = [], terminalKinds: string[] | undefined = undefined, travelPts: number[] | Float32Array | undefined = undefined, mouths: WorkRiverMouth[] | undefined = undefined, servedTowns: number[] | undefined = undefined;

                const cut: number | undefined = geo ? seg.canalId : undefined;
                const site: number | undefined = geo ? seg.geoCell : undefined;
                if (effectiveGeom === 'line') {
                    if (geo && cut !== undefined) {
                        // 沿入选鞍部的原剖面开凿，海门退到岸线，河门留在两流域河道上。
                        const c = geo.canals, a = c.fromCell[cut], b = c.toCell[cut], saddle = c.saddleCell[cut];
                        const coast = c.kind[cut] === 0;
                        const dx = coast ? .5 * Math.sign(wrapD(b%W - a%W)) : 0;
                        const dy = coast ? .5 * Math.sign(Math.floor(b/W) - Math.floor(a/W)) : 0;
                        pts = [a%W+.5+dx, Math.floor(a/W)+.5+dy, saddle%W+.5, Math.floor(saddle/W)+.5,
                            b%W+.5-dx, Math.floor(b/W)+.5-dy];
                        terminalKinds = coast ? ['coast', 'coast'] : ['river', 'river'];
                    } else if (proto.id === 'work-grand-canal') {
                        const cp = buildRealGrandCanal(seg.regions);
                        if (!cp) { seg.unlocatedReason = '缺少可跨接的独立流域'; continue; } // 无真实不同流域可连则放弃，绝不瞎造绕路假运河
                        ({ pts, mouths } = cp);
                        terminalKinds = ['river', 'river'];
                    } else if (proto.id === 'work-isthmus-canal') {
                        if (!seg.cut) { seg.unlocatedReason = '缺少地峡两侧岸线'; continue; }
                        const cut = seg.cut as [number, number, number, number];
                        const canalPts = terrainRoute(cut[0], cut[1], cut[2], cut[3], 'canal');
                        if (!canalPts) { seg.unlocatedReason = '运河无法跨越地形'; continue; }
                        pts = canalPts;
                        terminalKinds = ['coast', 'coast'];
                    } else if (proto.id === 'work-great-wall' || proto.id === 'work-beacon-line') {
                        // 直接从全分辨率 regionF 提取真实边疆山脊界线（100% 与原版国界同源！）
                        const chain = extractRegionBoundaryLine(seg.frontierPairs || [], seg.regions, false);
                        if(!chain){ seg.unlocatedReason = '边区未形成连续界线'; continue; }
                        pts=chain;
                    } else if (proto.id === 'work-coast-defense') {
                        const chain = extractRegionBoundaryLine(seg.frontierPairs || [], seg.regions || [], true);
                        if (!chain) { seg.unlocatedReason = '未找到连续海岸线'; continue; }
                        pts = chain;
                    } else {
                        // 驰道 / 栈道 / 铁路干线：优先直接复用真实已有道路折线
                        const existing = proto.style === 'rail' ? null : matchExistingRoad(seg.regions);
                        if (existing) {
                            pts = existing;
                        } else {
                            const anchors: [number, number][] = [];
                            for (const r of seg.regions) {
                                const c = cityInR(r);
                                if (proto.style === 'rail') {
                                    const town = (settlements.get(r) || []).map((i: number) => Cv.cities[i]).sort((a: { pop: number }, b: { pop: number }) => b.pop - a.pop)[0];
                                    if (town) anchors.push([town.x, town.y]);
                                } else anchors.push(c ? [c.x, c.y] : [R.cx[r], R.cy[r]]);
                            }
                            if (anchors.length < 2) { seg.unlocatedReason = '缺少有效起终点'; continue; }
                            const road: number[] = [];
                            for(let j=1;j<anchors.length;j++){
                                const [ax, ay] = anchors[j - 1], [bx, by] = anchors[j];
                                const leg=terrainRoute(ax, ay, bx, by, proto.style);
                                if(!leg){road.length=0;break;}
                                for(let i=j===1?0:2;i<leg.length;i++)road.push(leg[i]);
                            }
                            if(!road.length){ seg.unlocatedReason = '道路无连续可行走廊'; continue; }
                            pts=Float32Array.from(road);
                        }
                    }
                    pts = continuous(pts);
                    if (pts.length < 8) pts = resample(pts);
                    if (pts.some((x: number, i: number) => !Number.isFinite(x) || i >= 2 && i % 2 === 0 && Math.abs(x - pts[i - 2]) > W / 4)) { seg.unlocatedReason = '线路坐标不连续'; continue; }
                } else {
                    // 具体工程坐标点（河堤吸附真实大河、海塘吸附真实海岸、渠系/梯田/屯田/大坝/大桥/隧道落位真实地理核心点）
                    const r = seg.regions[0] || 1;
                    const anchor = Number.isInteger(seg.siteCell) ? landSite(seg.siteCell) : cityInR(r);
                    let px = anchor?.x ?? R.cx[r], py = anchor?.y ?? R.cy[r];
                    if (site !== undefined) {
                        px = site%W + .5;
                        py = Math.floor(site/W) + .5;
                    } else if (proto.id === 'work-bridge' || proto.id === 'work-tunnel') {
                        const site = crossingSite(proto.id, seg, px, py);
                        if (!site) { seg.unlocatedReason = '未匹配现有道路上的河谷或山岭'; continue; }
                        px = site.x; py = site.y; travelPts = site.travelPts;
                    } else if (proto.id === 'work-levee' || proto.id === 'work-dam') {
                        const river = snapToRiver(px, py, 180);
                        if (!river) { seg.unlocatedReason = '附近没有可依托的干流'; continue; }
                        px = river.x; py = river.y;
                    } else if (proto.id === 'work-seawall' || proto.id === 'work-polder') {
                        const coast = nearestShore(px, py, 5, 5, 65, false);
                        if (!coast) { seg.unlocatedReason = '未找到适用海岸'; continue; }
                        // 圩田标在向陆一侧，海塘沿海岸线。
                        const inset = proto.id === 'work-polder' ? .45 : 0;
                        px = wrapX(coast.x - coast.dx * inset);
                        py = coast.y - coast.dy * inset;
                    }
                    const crossing = proto.id === 'work-bridge' || proto.id === 'work-tunnel';
                    const reach = crossing ? 140 : proto.id === 'work-dam' ? 90 : 65;
                    servedTowns = (seg.regions as number[]).flatMap((r: number) => settlements.get(r) || [])
                        .map((idx: number) => ({ idx, distance: km(px, py, Cv.cities[idx].x, Cv.cities[idx].y) }))
                        .filter((c: { idx: number; distance: number }) => c.distance <= reach)
                        .sort((a: { idx: number; distance: number }, b: { idx: number; distance: number }) => a.distance - b.distance)
                        .slice(0, 3).map((c: { idx: number; distance: number }) => c.idx);
                    if (site === undefined && !servedTowns.length && DW.strength(seg.state)) { seg.unlocatedReason = '影响范围内没有常住城镇'; continue; }
                    if (si === 0 && !pointFarEnough(px, py)) { seg.unlocatedReason = '与邻近工程落点过近'; continue; }
                    pts = Float32Array.from([px, py]);
                    if (proto.geom === 'area') {
                        for (const rr of seg.regions) totalArea += (R.area[rr] || 1200) * 0.35;
                    }
                }

                const terminals: WorkTerminal[] | null = effectiveGeom === 'line' ? anchorLineTerminals(pts, terminalKinds, proto.id==="work-imperial-road") : null;
                if (terminals && !publishableLine(pts, cut === undefined ? 85 : .01)) { seg.unlocatedReason = '端点校正后线路不可用'; continue; }
                if (mouths && terminals) terminals.forEach((t: WorkTerminal, i: number) => Object.assign(t, mouths![i]));
                if(proto.style==='canal' && terminals && terminals.length >= 2){if(usedCanal(terminals[0], terminals[1])){ seg.unlocatedReason = '运河端点与既有水道重复'; continue; }canalSites.push(terminals);}
                // 铁路在途经城址设置站点，不能按区域人口另选不在线上的城市。
                const railCities: number[] = [];
                if (proto.style === 'rail') {
                    const stops: { idx: number; j: number }[] = [];
                    for (const r of seg.regions) for (const idx of settlements.get(r) || []) {
                        const city = Cv.cities[idx];
                        for (let j = 0; j < pts.length; j += 2) {
                            if (Math.abs(wrapD(pts[j] - city.x)) < .002 && Math.abs(pts[j+1] - city.y) < .002) {
                                stops.push({idx, j}); break;
                            }
                        }
                    }
                    stops.sort((a,b) => a.j - b.j);
                    for (const { idx } of stops) if (!railCities.includes(idx)) railCities.push(idx);
                    if (railCities.length < 2) { seg.unlocatedReason = '沿线未匹配两座车站'; continue; }
                }
                let segRuler = seg.builder?.ruler || '';
                if (!segRuler && qObj && Array.isArray(qObj.rulers) && qObj.rulers.length) {
                    let cur: [number, string, string?] = qObj.rulers[0];
                    for (const row of qObj.rulers) {
                        if (row[0] > seg.start) break;
                        cur = row;
                    }
                    if (cur) segRuler = cur[2] ? cur[2] + cur[1] : (cur[1] || '');
                }
                const record: WorkSegmentOut = {
                    pts,
                    sourceId: seg.sourceId, regions: seg.regions.slice(),
                    cities: servedTowns ?? (railCities.length ? railCities : seg.regions.flatMap((r: number) => settlements.get(r) || [])
                        .sort((a: number, b: number) => Cv.cities[b].pop - Cv.cities[a].pop).slice(0, 3)),
                    edges: (seg.edges || []).slice(),
                    builder: {
                        p: seg.builderP,
                        q: seg.builder?.q ?? seg.builderP,
                        lin: seg.builder?.lin ?? (qObj ? qObj.lin : -1),
                        country: stateName,
                        ruler: segRuler
                    },
                    start: seg.start,
                    done: seg.done ?? null,
                    log: (seg.log || []).slice(),
                    ...(site !== undefined ? { geoCell: site } : {}),
                    ...(cut !== undefined ? { canalId: cut } : {}),
                    ...(geo && seg.eventId ? { eventId: seg.eventId } : {}),
                    ...(seg.magic ? { magic: seg.magic } : {}),
                    now: seg.state || 'ruin'
                };
                if (terminals) record.terminals = terminals;
                if (travelPts) record.travelPts = travelPts;
                source.set(record, { seg, si });
                segsOut.push(record);
                // 点状工程只需一个核心代表坐标点
                if (effectiveGeom === 'point') {
                    for (let j = si + 1; j < raw.segs.length; j++)
                        raw.segs[j].unlocatedReason = '同一工程只标注一个代表点，本段没有独立地理位置';
                    break;
                }
            }

            if (!segsOut.length) continue;

            const groups = effectiveGeom === 'line' ? joinLineSegments(segsOut) : [segsOut];
            const original = raw.segs.reduce((a: any, b: any) => b.start < a.start ? b : a);
            for (const segsOut of groups) {
                const firstSeg = segsOut.map(s => source.get(s)!.seg).reduce((a, b) => b.start < a.start ? b : a);
                const firstR = firstSeg.regions[0] || 1;
                const suffix = firstSeg === original ? '' : ':part:' + raw.seq + ':' + source.get(segsOut[0])!.si;
                const workId = 'k_' + hashHex(`${proto.id}:${firstR}:${firstSeg.start}${suffix}`);
                let totalLen = 0, totalClimb = 0;
                for (const seg of segsOut) {
                    seg.id = workId + '_s' + source.get(seg)!.si;
                    if (!seg.terminals) continue;
                    const { len, climb } = lineStats(seg.pts);
                    seg.lenKm = len;
                    totalLen += len;
                    totalClimb += climb;
                }

                const q0 = Pol.polities?.[firstSeg.builderP];
                const country0 = polityShort(q0, firstSeg.start) || '古国';
                const bare0 = country0.replace(/(部族邦联|部族|帝国|王国|公国|汗国|共和国|城邦|联邦|教国|王朝)$/, '') || country0;
                const cA = effectiveGeom === 'point' ? C.cities.find((c: any) => c.idx === segsOut[0].cities[0]) : cityInR(firstSeg.regions[0]);
                const cB = cityInR(firstSeg.regions[firstSeg.regions.length - 1]);
                const p0x = segsOut[0].pts[0], p0y = segsOut[0].pts[1];
                // 工程只取沿线地名和设施类型。每段的魔法效果仍记在工程介绍和历史中。
                const mountain = ['work-plank-road', 'work-tunnel', 'work-terraces'].includes(proto.id);
                const river = ['work-levee', 'work-dam', 'work-bridge'].includes(proto.id);
                const landmark = mountain ? nearestPeakName(p0x, p0y)?.replace(/(雪山|山脉|山峰|山|峰)$/, '')
                    : river ? nearestRiverName(p0x, p0y)?.replace(/(河|江)$/, '') : '';
                const places = [landmark, cityNameAt(cA, firstSeg.start), cityNameAt(cB, firstSeg.start), bare0];
                const place = places.find(p => p && !usedNames.has(p + proto.suffix)) || places.find(Boolean);
                let name = place + proto.suffix;
                for (let n = 2; usedNames.has(name); n++) name = place + n + '号' + proto.suffix;
                const magic = segsOut.find(s => s.magic)?.magic;
                usedNames.add(name);

                // 长城自动把沿途要塞升格为“关”
                const passes = [];
                if (proto.id === 'work-great-wall' && Array.isArray(Cv.forts)) {
                    for (const fort of Cv.forts) {
                        if (!fort) continue;
                        let near = false;
                        for (const s of segsOut) {
                            for (let i = 0; i + 1 < s.pts.length; i += 2) {
                                if (km(fort.x, fort.y, s.pts[i], s.pts[i + 1]) < 95) { near = true; break; }
                            }
                            if (near) break;
                        }
                        if (near) {
                            fort.wallWork = workId;
                            fort.isWallPass = true;
                            passes.push(fort.id);
                        }
                    }
                }

                const locks = (proto.id === 'work-grand-canal' || proto.id === 'work-isthmus-canal') ? Math.max(2, Math.min(36, Math.round(totalClimb / 18 + totalLen / 160))) : 0;
                const spanTxt = effectiveGeom === 'line'
                    ? `全长约 ${Math.round(totalLen).toLocaleString('zh-CN')} 公里${locks ? `，沿线设水闸 ${locks} 座` : ''}`
                    : totalArea > 0
                        ? `泽被周边田土约 ${Math.round(totalArea).toLocaleString('zh-CN')} 平方公里`
                        : `地当水陆往来要冲`;
                const segDesc = segsOut.length > 1
                    ? `前后分 ${segsOut.length} 期兴筑，递次延伸（${segsOut.map(s => `${s.builder.country}·${G.HistoryDate.shortLabel(s.start)}`).join(' → ')}）。`
                    : `由${country0}${firstSeg.builder?.ruler ? firstSeg.builder.ruler : ''}于${G.HistoryDate.label(firstSeg.start)}兴工${segsOut[0].done ? `，${G.HistoryDate.label(segsOut[0].done)}告成` : '，工未告竣'}。`;
                const nowState = ['active', 'decay', 'breach', 'build', 'ruin', 'abandoned']
                    .find(state => segsOut.some(s => s.now === state)) || 'ruin';

                const legend = `${proto.desc}${segDesc}${spanTxt}。` + (magic ? DW.MAGIC[magic].desc : '');
                const midSeg = segsOut[Math.floor(segsOut.length / 2)];
                const midIdx = Math.floor(midSeg.pts.length / 4) * 2;
                const mx = wrapX(midSeg.pts[midIdx]), my = midSeg.pts[midIdx + 1];
                if (effectiveGeom === 'point') usedPointSpots.push([mx, my]);

                const item = {
                    id: workId, proto: proto.id, cat: proto.cat, geom: effectiveGeom, style: proto.style, glyph: proto.glyph,
                    name, alias: [], x: mx, y: my, city: -1,
                    segs: segsOut, now: nowState,
                    lenKm: Math.round(totalLen), areaKm2: Math.round(totalArea), locks, passes,
                    legend, prestige: proto.prestige + Math.min(10, segsOut.length * 3)
                };
                out.push(item);
                if (proto.id === 'work-great-wall') for (const seg of segsOut) walls.push({ seq: raw.seq, item, seg });
            }
        }

        // Only a wall that survives geometry publication may hide a beacon. Reconcile old histories
        // without storing a dangling id or mutating their physical state machine.
        for (const item of out) {
            if (item.proto !== 'work-beacon-line') continue;
            for (const seg of item.segs) {
                const raw = source.get(seg)!.seg, edges = [...new Set(seg.edges)];
                const candidates = edges.length ? walls.filter(w => edges.filter(e => w.seg.edges.includes(e)).length / edges.length >= 0.30) : [];
                const cover = candidates.find(w => w.seq === raw.supersededBy) ||
                    candidates.sort((a, b) => a.seg.start - b.seg.start)[0];
                const event = seg.log.find(row => row[1] === 'superseded');
                seg.log = seg.log.filter(row => row[1] !== 'superseded');
                if (!cover) continue;
                seg.supersededBy = cover.item.id;
                const year = Math.max(seg.start, cover.seg.start);
                seg.log.push(event?.[0] === year ? event : [year, 'superseded', '改筑砖石长城，旧烽燧并入新墙']);
                seg.log.sort((a, b) => a[0] - b[0]);
            }
            if (item.segs.every(s => s.supersededBy)) item.now = 'superseded';
        }
        return out;
    }


    function createMicroWork(world: any, protoId: string, city: any, builder: any, startYear: number, nowState: any) {
        const proto = G.DataWorks && G.DataWorks.BY_ID[protoId];
        if (!proto || !city || world.cfg?.workScale === 'off') return null;
        if (world.Cv.works?.some((w: any) => w.proto === protoId && w.city === city.idx)) return null;
        const W = world.P.W, H = world.P.H, elev = world.P.elev;
        const wrapX = (x: number) => ((x % W) + W) % W;
        let dx = 0, dy = 0, best = -Infinity;
        const lakeCrossing = protoId === 'work-causeway';
        const aqueduct = protoId === 'work-aqueduct';
        for (let oy = -3; oy <= 3; oy++) for (let ox = -3; ox <= 3; ox++) {
            const d = Math.hypot(ox, oy);
            if (!d || d > 3.25) continue;
            const yy = Math.floor(city.y + oy);
            if (yy < 1 || yy >= H-1) continue;
            const i = yy * W + Math.floor(wrapX(city.x + ox)), z = elev[i];
            if (aqueduct ? z <= 0 || world.Hy.lake[i] : lakeCrossing ? !world.Hy.lake[i] : z > 0 || world.Hy.lake[i]) continue;
            let tx = ox, ty = oy;
            if (lakeCrossing) {
                // 从湖畔城市穿过连续湖格，走到对岸第一块陆地。
                let water = false, landed = false;
                for (let step = .25; step <= 8; step += .25) {
                    const y = Math.floor(city.y + step * oy/d);
                    if (y < 0 || y >= H) break;
                    const k = y * W + Math.floor(wrapX(city.x + step * ox/d));
                    if (world.Hy.lake[k]) { water = true; continue; }
                    if (elev[k] <= 0) break;
                    if (!water) continue;
                    tx = step * ox/d; ty = step * oy/d; landed = true; break;
                }
                if (!landed) continue;
            }
            const score = aqueduct ? z - 20 * d : -Math.hypot(tx, ty);
            if (score > best) { best = score; dx = tx; dy = ty; }
        }
        if (!Number.isFinite(best)) return null;
        const pts = Float32Array.from([city.x, city.y, city.x + dx, Math.max(1, Math.min(H - 2, city.y + dy))]);
        const id = 'k_' + hashHex(`${protoId}:c${city.idx}:${startYear}`);
        const cName = city.name;
        const name = cName + proto.suffix;
        const endYear = world?.Hc?.D?.E;
        const finishedYear = startYear + 14;
        const ongoing = nowState === 'build' || (Number.isFinite(endYear) && finishedYear > endYear);
        const effectiveNow = ongoing ? 'build' : (nowState || 'active');
        const log: [number, string, string][] = [[startYear, 'build', '随城兴筑']];
        if (!ongoing) log.push([finishedYear, 'active', '工竣启用']);
        return {
            id, proto: proto.id, cat: proto.cat, geom: 'micro', style: proto.style, glyph: proto.glyph,
            name, alias: [], x: city.x, y: city.y, city: city.idx,
            segs: [{
                id: id + '_s0', pts, travelPts: lakeCrossing ? pts : undefined, regions: city.r ? [city.r] : [], cities: [city.idx], edges: [],
                builder: builder || { q: -1, lin: -1, country: '', ruler: '' },
                start: startYear, done: ongoing ? null : finishedYear,
                log,
                now: effectiveNow
            }],
            now: effectiveNow,
            lenKm: aqueduct ? 28 : lakeCrossing ? Math.max(1, Math.round(Math.hypot(dx * Math.cos((.5-city.y/H)*Math.PI),dy) * 2*Math.PI*world.cfg.radius/W)) : 6,
            areaKm2: 0, locks: 0, passes: [],
            legend: `${proto.desc}此工依${cName}而建，${G.HistoryDate.label(startYear)}兴工；点开城市可见城中实景。`,
            prestige: proto.prestige
        };
    }

    // 三条独立海路汇集的商港可自行修建防波堤，无需恰好抽到港口奇观。
    function equipHarbor(world: any, Hc: any) {
        const { C, D } = Hc, { Cv } = world;
        if (!C?.lanes || !D?.Y || world.cfg.workScale === 'off') return;
        const routes = new Map();
        function connect(a: number, b: number, year: number) {
            if (a < 0 || b < 0 || year > D.E - 14) return;
            const port = Cv.cities[a], peer = Cv.cities[b];
            if (!port?.coastal || port.ruined || !port.pop || !peer?.pop || peer.ruined) return;
            if (!routes.has(a)) routes.set(a, new Map());
            routes.get(a).set(b, year);
        }
        for (const l of C.lanes) if (l.kind === 'sea') {
            connect(l.sa, l.sb, l.year);
            connect(l.sb, l.sa, l.year);
        }
        const ports = C.cities.filter((c: any) => c.idx >= 0 && !c.fort && routes.get(c.idx)?.size >= 3);
        ports.sort((a: any,b: any) => routes.get(b.idx).size - routes.get(a.idx).size || Cv.cities[b.idx].pop - Cv.cities[a.idx].pop);
        for (const port of ports) {
            const served = routes.get(port.idx) as Map<number, number>;
            const opened = Array.from(served.values()).sort((a: number, b: number) => a - b)[2];
            const start = Math.ceil(Math.max(opened, port.founded, D.Y[5 * D.NN + port.r]));
            if (!Number.isFinite(start) || start + 14 > D.E) continue;
            const work = createMicroWork(world, 'work-breakwater', port, null, start, 'active');
            if (!work) continue;
            work.legend += '港中海路通达' + served.size + '座城镇，船只进出候潮的时日因之缩短。';
            Cv.works.push(work);
            break;
        }
    }
    // 工业早期只开放少数示范线。干线与地方铁路共享名额，每国先通一条。
    function earlyRail(world: any, Hc: any) {
        const { Cv, P, cfg } = world, { C, D } = Hc;
        const tracks: any = Cv.roads.rail = [], links: any = Cv.railLinks = [];
        if (Cv.era !== 'industrial' || D.E < 4800 || D.STEAM < 0) return;
        const served = new Set();
        const main = Cv.works.filter((w: any) => w.proto === 'work-railway');
        for (const w of main) for (const s of w.segs)
            for (const i of s.cities) served.add(Cv.cities[i].country);
        const slots = [4800, 4815, 4830].slice(main.length).filter(y => y <= D.E);
        if (!slots.length) return;

        const towns: any = new Map(C.cities.filter((c: any) => c.idx >= 0 && !c.fort && !c.ruined).map((c: any) => [c.idx,c]));
        const candidates = [];
        const steam = (c: any) => D.ideaA[D.STEAM * D.NN + c.r];
        for (const rd of C.roads) {
            if (rd.imp === 'local' || rd.lines.length !== 1) continue;
            const a = towns.get(rd.sa), b = towns.get(rd.sb);
            if (!a || !b) continue;
            const A = Cv.cities[a.idx], B = Cv.cities[b.idx];
            if (A.country < 0 || A.country !== B.country || served.has(A.country)) continue;
            if (Math.min(A.pop,B.pop) < 3000 || Math.max(A.pop,B.pop) < 12000) continue;
            const ready = Math.ceil(Math.max(rd.year, a.founded, b.founded, Math.min(steam(a),steam(b))) + 5);
            if (!(ready <= D.E)) continue;
            const line = rd.lines[0];
            // 只使用端点就在城内的连续道路走廊，不把渡口、岔路或锚点当车站。
            if (line.length < 4 || Math.hypot(line[0]-A.x,line[1]-A.y) > .002 ||
                Math.hypot(line.at(-2)-B.x,line.at(-1)-B.y) > .002) continue;
            let km = 0;
            for (let i=2; i<line.length; i+=2) {
                const dx = (line[i]-line[i-2])/P.W, dy = (line[i+1]-line[i-1])/P.H;
                const cos = Math.sin(Math.PI*(line[i+1]+line[i-1])/(2*P.H));
                km += cfg.radius*Math.PI*Math.hypot(2*(dx-Math.round(dx))*cos,dy);
            }
            if (km < 20 || km > 160) continue;
            const score = Math.sqrt(A.pop*B.pop) * (A.coastal || B.coastal ? 1.6 : 1) *
                (Math.max(steam(a),steam(b)) <= D.E ? 1.4 : 1) / (km+50);
            candidates.push({a:a.idx,b:b.idx,line,country:A.country,ready,score});
        }
        candidates.sort((a,b)=>b.score-a.score);
        for (const year of slots) {
            const best = candidates.find(o => o.ready <= year && !served.has(o.country));
            if (!best) continue;
            served.add(best.country);
            tracks.push(best.line.slice());
            links.push({a:best.a,b:best.b,year});
        }
    }
    G.HistoryWorksGeo = { build, createMicroWork, equipHarbor, earlyRail, hashHex };
})(typeof self !== 'undefined' ? self : globalThis);
