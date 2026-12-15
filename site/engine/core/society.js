/* 人文推演 —— 按用户生成器（world_atlas 1.4.0.dev164）的社会管线移植，在半分辨率网格上运行。
 * 顺序：自然承载人口 → 文明发源地与范围 → 语言 → 早期交通骨架 → 信仰 → 城市（配额+缺口审计）
 *      → 道路网重建与海运 → 国家（文明配额、无国家边疆、城市腹地控制区、自然分隔、区块图扩张、边界整定）
 *      → 省份 → 名义宣称与实际治理 → 边塞与商镇 → 文化库命名。 */
(function (G) {
    'use strict';
    const { mulberry32, simplex2 } = G.Noise;
    const D2R = Math.PI / 180;
    const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
    const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    // 与原版一致的八邻接顺序；反方向 = 7 - d
    const DY = [-1, -1, -1, 0, 0, 1, 1, 1], DX = [-1, 0, 1, -1, 1, -1, 0, 1], DL = [Math.SQRT2, 1, Math.SQRT2, 1, 1, Math.SQRT2, 1, Math.SQRT2];
    const FRONT_PEERS = { 1: [[5, 1, -1], [7, 1, 1]], 3: [[2, -1, 1], [7, 1, 1]], 4: [[0, -1, -1], [5, 1, -1]], 6: [[0, -1, -1], [2, -1, 1]] };
    // 时代：行政响应与交通速度（km/日），取自 governance.ADMINISTRATION_ERAS
    const ADMIN = {
        preindustrial: { label: '前工业时代', response: 80, walk: 24, road: 90, river: 80, sea: 160, rail: 0 },
        industrial: { label: '工业时代', response: 18, walk: 28, road: 140, river: 150, sea: 300, rail: 400 }
    };
    const YIELD = { preindustrial: 1.2, industrial: 4.8 };
    // The same physical criteria decide a province seat in a simulated or painted province.
    function seatScore(hab, pot, coastal, river) { return hab + pot + 0.3 * coastal + 0.2 * (river ? 1 : 0); }
    function provinceSeatScores({ hab, pot, oceanCoast, order }) {
        return Float64Array.from(hab, (v, i) => seatScore(v, pot[i], oceanCoast[i], order[i]));
    }
    // World-space town coordinates use the same fine climate grid as the town view.
    function settlementClimateAt(h, x, y) {
        const width = h.FW, height = h.H * 2;
        if (!(y >= 0 && y < height)) return false;
        const i = Math.floor(y) * width + ((Math.floor(x) % width + width) % width);
        const snow = h.fineSnow[i];
        if (i === h.treePixel) return true;
        if (snow === 2) return i === h.refugeCell;
        if (snow === 4) return false;
        // The detailed terrain fades into snow over a 120 m relief band. Keep the
        // settlement below that fringe, including on slopes between cell centres.
        return G.Noise.surface(h.fineElevation, width, height, x, y) + 120 <
            G.Noise.surface(h.snowLine, width, height, x, y);
    }
    const ROAD_NEIGHBORS = [1, 2, 3];
    const KM_REF = 10; // 原版原生格距的参考公里数，用于把“格内代价”换算到本网格
    // 粗网格中的交通节点不一定在细海岸的陆上。共用节点只选一次岸内格心，
    // 四周留出一个采样步长，确保最早接入的道路也有实际陆段，而不是水中的半条渡线。
    function landRoadAnchor(point, width, height, dry) {
        const cx = Math.floor(point[0]), cy = Math.floor(point[1]);
        let best = null, distance = Infinity;
        const inland = (x, y) => y >= 0 && y < height && dry(x, y) && dry(x - .25, y) && dry(x + .25, y) && dry(x, y - .25) && dry(x, y + .25);
        const originalX = ((cx % width) + width) % width + .5;
        if (inland(originalX, cy + .5))
            return [originalX, cy + .5];
        for (let dy = -4; dy <= 4; dy++)
            for (let dx = -4; dx <= 4; dx++) {
                const y = cy + dy + .5;
                if (y < 0 || y >= height)
                    continue;
                const x = ((cx + dx) % width + width) % width + .5;
                let gap = x - point[0];
                gap -= Math.round(gap / width) * width;
                const d = gap * gap + (y - point[1]) ** 2;
                if (d >= distance)
                    continue;
                if (!inland(x, y))
                    continue;
                best = [x, y];
                distance = d;
            }
        return best;
    }
    // 仅修复已经存在的路网接入关系；水段剪裁后投影到目标路实际保留的线段，不跨水、不连接无关道路。
    function repairRoadLinks({ lines, links, width, segDry }) {
        const wrapDistance = (x, z) => { let dx = x - z; if (dx > width / 2)
            dx -= width;
        else if (dx < -width / 2)
            dx += width; return dx; };
        const nearest = (target, x, y, limit) => {
            let best = null, min = limit;
            for (let t = 0; t < target.length; t++) {
                const l = target[t];
                for (let j = 2; j < l.length; j += 2) {
                    const ax = l[j - 2], ay = l[j - 1], dx = l[j] - ax, dy = l[j + 1] - ay;
                    if (Math.abs(dx) > 8)
                        continue;
                    const shift = Math.round((x - ax) / width) * width, px = ax + shift, len = dx * dx + dy * dy;
                    const u = len ? Math.max(0, Math.min(1, ((x - px) * dx + (y - ay) * dy) / len)) : 0, qx = px + u * dx, qy = ay + u * dy, d = Math.hypot(qx - x, qy - y);
                    if (d < min) {
                        min = d;
                        best = { x: qx, y: qy, d, line: t, segment: j / 2 - 1, t: u };
                    }
                }
            }
            return best;
        };
        for (const link of links) {
            if (link.target < 0) {
                link.status = 'unresolved';
                continue;
            }
            const source = lines.get(link.source), target = lines.get(link.target);
            if (!source || !source.length || !target || !target.length) {
                link.status = 'missing';
                continue;
            }
            const li = link.end ? source.length - 1 : 0, line = source[li];
            if (!line || line.length < 4) {
                link.status = 'missing';
                continue;
            }
            const x = link.end ? line[line.length - 2] : line[0], y = link.end ? line[line.length - 1] : line[1];
            if (Math.hypot(wrapDistance(x, link.x), y - link.y) > 0.5) {
                link.status = 'displaced';
                continue;
            }
            const best = nearest(target, x, y, 12);
            if (!best) {
                link.status = 'too_far';
                continue;
            }
            if (!segDry(x, y, best.x, best.y)) {
                link.status = 'water';
                continue;
            }
            if (best.d > 0)
                source[li] = Float32Array.from(link.end ? [...line, best.x, best.y] : [best.x, best.y, ...line]);
            link.status = 'connected';
        }
        // 其他支路可能在目标路开头追加点，所有修改结束后再记录最终线段号。
        for (const link of links)
            if (link.status === 'connected') {
                const source = lines.get(link.source), line = source[link.end ? source.length - 1 : 0], x = link.end ? line[line.length - 2] : line[0], y = link.end ? line[line.length - 1] : line[1];
                const best = nearest(lines.get(link.target), x, y, 1e-4);
                if (!best) {
                    link.status = 'post_weld_gap';
                    continue;
                }
                link.sourcePoint = [x, y];
                link.targetLine = best.line;
                link.targetSegment = best.segment;
                link.targetT = best.t;
            }
        return links;
    }
    // ---------- 小顶堆（Float64，避免平台精度导致的重复松弛） ----------
    function Heap(cap) { this.k = new Int32Array(cap); this.v = new Float64Array(cap); this.n = 0; }
    Heap.prototype.push = function (key, val) {
        if (this.n >= this.k.length) {
            const k = new Int32Array(this.k.length * 2);
            k.set(this.k);
            this.k = k;
            const v = new Float64Array(this.v.length * 2);
            v.set(this.v);
            this.v = v;
        }
        let i = this.n++;
        const k = this.k, v = this.v;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (v[p] <= val)
                break;
            k[i] = k[p];
            v[i] = v[p];
            i = p;
        }
        k[i] = key;
        v[i] = val;
    };
    Heap.prototype.pop = function () {
        const k = this.k, v = this.v, top = k[0];
        this.top = v[0];
        const lk = k[--this.n], lv = v[this.n];
        let i = 0;
        for (;;) {
            let c = 2 * i + 1;
            if (c >= this.n)
                break;
            if (c + 1 < this.n && v[c + 1] < v[c])
                c++;
            if (v[c] >= lv)
                break;
            k[i] = k[c];
            v[i] = v[c];
            i = c;
        }
        k[i] = lk;
        v[i] = lv;
        return top;
    };
    // 以终局开通的路线与河道求交，补修道路也在同一处生成桥位。
    function roadBridges(P, Hy, roadOut) {
        const FW=P.W, qth=Hy.qth, bridges=[];
        const rv = Hy.rivers, cellH = new Map(), key = (x, y) => (Math.floor(y / 4) * 4096 + Math.floor(((x % FW) + FW) % FW / 4));
        for (let s0 = 0; s0 < rv.offs.length - 1; s0++)
            for (let v = rv.offs[s0] + 1; v < rv.offs[s0 + 1]; v++) {
                const q = rv.pts[v * 7 + 2] / qth;
                if (q < 3)
                    continue;
                const ax = rv.pts[v * 7 - 7], ay = rv.pts[v * 7 - 6], bx = rv.pts[v * 7], by = rv.pts[v * 7 + 1];
                if (Math.abs(bx - ax) > 8)
                    continue;
                const k1 = key(ax, ay), k2 = key(bx, by);
                for (const kk of new Set([k1, k2])) {
                    (cellH.get(kk) || cellH.set(kk, []).get(kk)).push([ax, ay, bx, by, q, rv.tiers ? rv.tiers[s0] : 3]);
                }
            }
        // Only neighbouring rows can contain a duplicate. Keep the original
        // coordinate comparisons and first-crossing order, including at the seam.
        const seen = new Map();
        function duplicate(x, y) {
            const row = Math.floor(y);
            for (let r = row - 1; r <= row + 1; r++) {
                const points = seen.get(r);
                if (points?.some(o => Math.abs(o[0] - x) < 0.6 && Math.abs(o[1] - y) < 0.6))
                    return true;
            }
            if (!seen.has(row)) seen.set(row, []);
            seen.get(row).push([x, y]);
            return false;
        }
        for (const [cls, imp] of [['trunk', 0], ['regional', 1], ['local', 2]])
            for (const [index, l] of roadOut[cls].entries())
                for (let i = 2; i < l.length; i += 2) {
                    const px0 = l[i - 2], py0 = l[i - 1], px1 = l[i], py1 = l[i + 1];
                    if (Math.abs(px1 - px0) > 8)
                        continue;
                    const cand = new Set([key(px0, py0), key(px1, py1)]);
                    for (const kk of cand)
                        for (const [ax, ay, bx, by, q, tier] of cellH.get(kk) || []) {
                            const d1x = px1 - px0, d1y = py1 - py0, d2x = bx - ax, d2y = by - ay, den = d1x * d2y - d1y * d2x;
                            if (Math.abs(den) < 1e-9)
                                continue;
                            const t = ((ax - px0) * d2y - (ay - py0) * d2x) / den, u = ((ax - px0) * d1y - (ay - py0) * d1x) / den;
                            if (t < 0 || t > 1 || u < 0 || u > 1)
                                continue;
                            const x = px0 + d1x * t, y = py0 + d1y * t;
                            if (bridges.length >= 8000)
                                return bridges;
                            if (!duplicate(x, y))
                                bridges.push([x, y, Math.atan2(d1y, d1x), imp, Math.min(4, Math.floor(Math.log2(q))), tier, index, i]);
                        }
                }
        return bridges;
    }
    // 保留细网格选出的山口和渡口。只在相邻断面内选路心，转弯以外不作整段拟合。
    function shapeRoad(P, Hy, line, imp, clear) {
        if (line.length < 6) return line;
        const { W, H, elev } = P, local = imp === 'local';
        const height = (x, y) => G.Noise.surfaceRaw(elev, W, H, x, y);
        const flow = (x, y) => Hy.q[Math.floor(y) * W + ((Math.floor(x) % W + W) % W)] / Hy.qth;
        const points = [line[0], line[1]];
        for (let i = 2; i < line.length - 2; i += 2) {
            const ax = line[i-2], ay = line[i-1], bx = line[i+2], by = line[i+3];
            const x = line[i], y = line[i+1], dx = bx-ax, dy = by-ay, len = Math.hypot(dx,dy);
            if (len < .001) { points.push(x,y); continue; }
            // 平原上化开八方向网格的台阶。陡坡、谷底和涉水点保留更多原始偏转。
            const left = points.at(-2), top = points.at(-1);
            const ha = local ? height(left,top) : height(ax,ay), hb = height(bx,by), h = height(x,y);
            const relief = Math.abs(ha-h) + Math.abs(hb-h);
            const ford = flow(x,y) > 1;
            const blend = ford ? .08 : (local ? .46 : .61) / (1 + relief / 125);
            const mx = x + ((ax+bx)*.5-x)*blend, my = y + ((ay+by)*.5-y)*blend;
            const options = [];
            const offsets = local ? [0, -.12, .12, -.24, .24, -.4, .4, -.55, .55] : [0, -.16, .16, -.32, .32];
            for (const offset of ford ? [0] : offsets) {
                const u = mx - dy*offset/len, v = my + dx*offset/len;
                if (v < 0 || v >= H || (!ford && flow(u,v) > 1)) continue;
                const z = height(u,v), l = height(((local ? left : ax)+u)*.5,((local ? top : ay)+v)*.5), r = height((bx+u)*.5,(by+v)*.5);
                const climb = Math.abs(l-ha)+Math.abs(z-l)+Math.abs(r-z)+Math.abs(hb-r);
                // 局部起伏相近时优先平顺延伸，保留真正绕坡的拐点。
                const bend = local ? Math.hypot(2*u-left-bx, 2*v-top-by) : 0;
                if (local && !ford && (Math.hypot(u-left,v-top) < .15 || Math.hypot(u-bx,v-by) < .15)) continue;
                const cost = climb + Math.abs(z-(ha+hb)*.5)*.36 + offset*offset*(local ? 15 : 38) + bend * 6;
                if (cost < Infinity) options.push({u,v,cost});
            }
            // 候选只依赖相邻断面。按代价稳定排序，找到最优可行路心后停止岸线检测。
            options.sort((a,b)=>a.cost-b.cost);
            const best = options.find(p=>clear(left,top,p.u,p.v) && clear(p.u,p.v,bx,by));
            if (best) points.push(best.u,best.v);
            else points.push(x,y);
        }
        points.push(line.at(-2),line.at(-1));
        // 在干燥的缓坡上拉直不必要的格点绕行。比较新旧路段的真实断面，
        // 不能抄近道穿过水体、另开渡口或切上山脊。正反交替，避免偏向一端。
        const gradeCost = (ax,ay,bx,by) => {
            const dx=bx-ax,dy=by-ay, length=Math.hypot(dx,dy);
            const steps=Math.max(2,Math.ceil(length*4));
            let h=height(ax,ay), climb=0;
            for(let k=1;k<=steps;k++) {
                const x=ax+dx*k/steps, y=ay+dy*k/steps;
                if (flow(x,y)>1) return Infinity;
                const z=height(x,y);
                climb+=Math.abs(z-h);
                h=z;
            }
            return length+climb/(local?67:105);
        };
        for (let pass=0;pass<3;pass++) {
            const step=pass%2 ? -2 : 2, start=step<0 ? points.length-4 : 2;
            for(let i=start;i>=2 && i<points.length-2;i+=step) {
                const ax=points[i-2],ay=points[i-1],x=points[i],y=points[i+1],bx=points[i+2],by=points[i+3];
                const l=Math.hypot(x-ax,y-ay), r=Math.hypot(x-bx,y-by);
                if (l+r<.01 || flow(x,y)>1 || flow(ax,ay)>1 || flow(bx,by)>1) continue;
                const t=Math.max(.25,Math.min(.75,l/(l+r)));
                const dx=ax+(bx-ax)*t-x,dy=ay+(by-ay)*t-y;
                if (dx*dx+dy*dy<.00004) continue;
                const old=gradeCost(ax,ay,x,y)+gradeCost(x,y,bx,by);
                if(!Number.isFinite(old))continue;
                for (const pull of [local ? .54 : .74,.26]) {
                    const u=x+dx*pull,v=y+dy*pull;
                    if (gradeCost(ax,ay,u,v)+gradeCost(u,v,bx,by)>old+.002 ||
                        !clear(ax,ay,u,v) || !clear(u,v,bx,by))continue;
                    points[i]=u; points[i+1]=v;
                    break;
                }
            }
        }
        // 在弯心两侧有限距离内圆角。较长直段、城址和路口保持不动。
        const result = [points[0],points[1]];
        for (let i=2; i<points.length-2; i+=2) {
            const x=points[i], y=points[i+1], ax=points[i-2]-x, ay=points[i-1]-y;
            const bx=points[i+2]-x, by=points[i+3]-y;
            const l=Math.hypot(ax,ay), r=Math.hypot(bx,by);
            // 紧贴等高线时少切弯，避免圆角越过刚绕开的山肩。
            const cut=Math.min(l*.46, r*.46, local ? .49/(1+Math.abs(height(x,y)-height(x+(ax+bx)*.16,y+(ay+by)*.16))/18) : .64);
            if (cut<.01 || Math.abs(ax*by-ay*bx)<.025*l*r) { result.push(x,y); continue; }
            const u=ax*cut/l, v=ay*cut/l, p=bx*cut/r, q=by*cut/r;
            // 岸边单个转弯不能切角时，只保留这一处折点。
            const cx=x+.25*(u+p), cy=y+.25*(v+q);
            if (clear(x+u,y+v,cx,cy) && clear(cx,cy,x+p,y+q))
                result.push(x+u,y+v,cx,cy,x+p,y+q);
            else result.push(x,y);
        }
        result.push(points.at(-2),points.at(-1));
        const out = Float32Array.from(result);
        for (let i=2; i<out.length; i+=2)
            if (!clear(out[i-2],out[i-1],out[i],out[i+1])) {
                const sharp=Float32Array.from(points);
                for(let k=2;k<sharp.length;k+=2)
                    if(!clear(sharp[k-2],sharp[k-1],sharp[k],sharp[k+1]))return line;
                return sharp;
            }
        return out;
    }
    // 同一城外的两条路若在几格内再次相交，沿先建的道路共用进城段，过交点再分岔。
    function roadApproaches(width, clear) {
        const paths = new Map();
        function anchor(line, end) {
            const i = end ? line.length-2 : 0;
            return Math.round((line[i]+width)*1000)%(width*1000) + ',' + Math.round(line[i+1]*1000);
        }
        function remember(line) {
            for (const end of [false,true]) {
                const key=anchor(line,end);
                if (!paths.has(key)) paths.set(key,[]);
                paths.get(key).push({line,end});
            }
        }
        function prefix(line,end) {
            const pts=[];
            let len=0;
            for (let k=0; k<line.length; k+=2) {
                const i=end ? line.length-k-2 : k, x=line[i], y=line[i+1];
                if (k) len+=Math.hypot(x-pts.at(-1).x,y-pts.at(-1).y);
                pts.push({x,y,len,i});
                if (len>=4) break;
            }
            return pts;
        }
        function share(line,end,branch) {
            const near=paths.get(anchor(line,end));
            if (!near) return line;
            const a=prefix(line,end);
            for (const prev of near) {
                const b=prefix(prev.line,prev.end);
                const shift=width*Math.round((a[0].x-b[0].x)/width);
                // 同向并行的进城路不一定相交。先合用旧线，到分路处才离开。
                for(let j=b.length-1;j>0;j--) {
                    const t=b[j];
                    if(t.len<.55)break;
                    const x=t.x+shift, y=t.y;
                    for(let i=a.length-2;i>0;i--) {
                        const s=a[i], tail=a[i+1];
                        if (s.len<t.len-.25 || s.len>t.len+.25 ||
                            Math.hypot(s.x-x,s.y-y)>Math.min(.22,t.len*.16))continue;
                        const dx=tail.x-x, dy=tail.y-y;
                        if (Math.hypot(dx,dy)<.12 || dx*(tail.x-s.x)+dy*(tail.y-s.y)<=0 ||
                            !clear(x,y,tail.x,tail.y))continue;
                        const stub=b.slice(0,j+1);
                        if (!end)return Float32Array.from([...stub.flatMap(p=>[p.x+shift,p.y]),...line.subarray(tail.i)]);
                        return Float32Array.from([...line.subarray(0,tail.i+2),...stub.reverse().flatMap(p=>[p.x+shift,p.y])]);
                    }
                }
                // 两条乡道同向离城，借一段已经通行的路，在平缓处才分岔。
                // 新建里程至少减少 16%，往来聚落的行程最多增加 14%。
                if(branch) {
                    const tail=a.find(p=>p.len>=1.85) || a.at(-1);
                    for(let j=b.length-1;j>0 && tail.len>1.3;j--) {
                        const t=b[j],x=t.x+shift,y=t.y;
                        if(t.len>tail.len*.58 || t.len<.38)continue;
                        const gap=Math.hypot(x-tail.x,y-tail.y);
                        if (gap>.84*tail.len || gap+t.len>1.14*tail.len || gap<.48*tail.len) continue;
                        const path=branch(x,y,tail.x,tail.y);
                        if(!path)continue;
                        const joined=b.slice(0,j).map(p=>[p.x+shift,p.y]).concat(path);
                        if(!end)return Float32Array.from([...joined.flat(),...line.subarray(tail.i)]);
                        return Float32Array.from([...line.subarray(0,tail.i+2),...joined.reverse().flat()]);
                    }
                }
                for (let i=a.length-1; i>=1; i--) {
                    const s=a[i-1], dx=a[i].x-s.x, dy=a[i].y-s.y;
                    for (let j=b.length-1; j>=1; j--) {
                        const t=b[j-1], ux=b[j].x-t.x, uy=b[j].y-t.y, det=dx*uy-dy*ux;
                        if (Math.abs(det)<1e-7) continue;
                        const rx=t.x+shift-s.x, ry=t.y-s.y;
                        const f=(rx*uy-ry*ux)/det, g=(rx*dy-ry*dx)/det;
                        if (f<=0 || f>=.99999 || g<=0 || g>1) continue;
                        const x=Math.fround(s.x+dx*f), y=Math.fround(s.y+dy*f);
                        const d=s.len+f*Math.hypot(dx,dy), old=t.len+g*Math.hypot(ux,uy);
                        if (d<.3 || d>4 || old>d*1.28 || Math.hypot(x-a[0].x,y-a[0].y)<.2) continue;
                        if (!clear(t.x+shift,t.y,x,y) || !clear(x,y,a[i].x,a[i].y)) continue;
                        const points=b.slice(0,j).flatMap(p=>[p.x+shift,p.y]);
                        points.push(x,y);
                        const k=a[i].i;
                        if (!end) return Float32Array.from([...points,...line.subarray(k)]);
                        const out=Array.from(line.subarray(0,k+2));
                        for (let m=points.length-2; m>=0; m-=2) out.push(points[m],points[m+1]);
                        return Float32Array.from(out);
                    }
                }
            }
            return line;
        }
        function add(line,branch) {
            const path=share(share(line,false,branch),true,branch);
            remember(path);
            return path;
        }
        return {remember,add};
    }
    // 细化结束后再按实际端点查连通性。小路网从已有城址同时出发，沿最便宜的陆路
    // 并入另一个路网。每次只合并两个原本不相通的分组，孤岛不会向对岸画线。
    function connectRoads(P, Hy, cities, roads, surface) {
        const { W, H, elev } = P;
        const wrap = x => (x % W + W) % W;
        const center = j => [j % W + .5, Math.floor(j / W) + .5];
        const clear = (x,y,u,v) => surface.segment(x,y,u,v,0);
        const parent = new Map();
        function root(i) {
            let a=i;
            while (parent.has(a)) a=parent.get(a);
            if (a!==i) parent.set(i,a);
            return a;
        }
        const key = (x,y) => Math.round(wrap(x)*20)%(W*20) + ',' + Math.round(y*20);
        for (const r of roads) {
            for (const line of r.lines) {
                const a=root(key(line[0],line[1])), b=root(key(line.at(-2),line.at(-1)));
                if (a!==b) parent.set(a,b);
            }
        }
        const groups = new Map(), target = new Map(), entries = [], turns = new Map();
        cities.forEach((c,i) => {
            if (!c || c.tier==='site') return;
            const x=Math.fround(c.x), y=Math.fround(c.y);
            const group=root(key(x,y)), base=Math.floor(y)*W+wrap(Math.floor(x));
            let entry=base;
            if (!clear(x,y,...center(entry))) {
                // 玩家放在岸边的城址不移动，从临近可达的陆格接出。
                let best=Infinity;
                for (let d=0; d<8; d++) {
                    const px=Math.floor(x)+DX[d]+.5, py=Math.floor(y)+DY[d]+.5;
                    const cost=(px-x)**2+(py-y)**2;
                    if (cost<best && clear(x,y,px,py)) {
                        best=cost;
                        entry=Math.floor(py)*W+wrap(Math.floor(px));
                    }
                }
                // 紧贴曲折岸线时，先沿岸走一小段再转向内陆。两段都要留出实际路宽。
                if (!isFinite(best)) {
                    for (const radius of [.12,.35,.7]) {
                        for (let k=0; k<32; k++) {
                            const angle=k*Math.PI/16;
                            const u=Math.fround(x+Math.cos(angle)*radius), v=Math.fround(y+Math.sin(angle)*radius);
                            if (!clear(x,y,u,v)) continue;
                            for (let d=-1; d<8; d++) {
                                const px=Math.floor(x)+(d<0?0:DX[d])+.5, py=Math.floor(y)+(d<0?0:DY[d])+.5;
                                const cost=radius+Math.hypot(u-px,v-py);
                                if (cost>=best || !clear(u,v,px,py)) continue;
                                best=cost;
                                entry=Math.floor(py)*W+wrap(Math.floor(px));
                                turns.set(i,[u,v]);
                            }
                        }
                        if (isFinite(best)) break;
                    }
                }
                if (!isFinite(best)) return;
            }
            entries[i]=entry;
            if (!groups.has(group)) groups.set(group,[]);
            groups.get(group).push(i);
            if (!target.has(entry)) target.set(entry,[]);
            target.get(entry).push(i);
        });
        if (groups.size<2) return [];
        const pending = Array.from(groups.values()).sort((a,b)=>a.length-b.length);
        const owner = [];
        for (const group of pending)
            for (const i of group) owner[i]=group;
        const dist = new Float64Array(W*H), pred = new Int32Array(W*H), visited = [];
        const queue = new Heap(256), links = [];
        function relax(j, cost, from) {
            if (!dist[j]) visited.push(j);
            dist[j]=cost;
            pred[j]=from;
            queue.push(j,cost);
        }
        function closest(group) {
            for (const j of visited) dist[j]=0;
            visited.length=queue.n=0;
            for (const i of group) relax(entries[i],1,-i-1);
            while (queue.n) {
                const a=queue.pop(), cost=queue.top;
                if (cost!==dist[a]) continue;
                const next=target.get(a)?.find(i=>owner[i]!==group);
                if (next!==undefined) {
                    const path=[];
                    let at=a;
                    while (at>=0) { path.push(at); at=pred[at]; }
                    return { sa:-at-1, sb:next, path:path.reverse() };
                }
                const x=a%W, y=Math.floor(a/W);
                for (let d=0; d<8; d++) {
                    const yy=y+DY[d];
                    if (yy<0 || yy>=H) continue;
                    const b=yy*W+wrap(x+DX[d]);
                    if (elev[b]<=0 || Hy.lake[b] || (dist[b] && dist[b]<=cost)) continue;
                    const flow=Hy.q[b]/Hy.qth;
                    const step=DL[d]*(1+Math.max(0,elev[b]-2200)/750) + Math.abs(elev[b]-elev[a])/86
                        + (flow>1 ? .6+Math.min(5,Math.log2(flow)*.85) : 0);
                    if (dist[b] && cost+step>=dist[b]) continue;
                    if (clear(x+.5,y+.5,x+DX[d]+.5,yy+.5)) relax(b,cost+step,a);
                }
            }
            return null;
        }
        for (let n=0; n<pending.length-1; n++) {
            const group=pending[n], match=closest(group);
            if (!match) continue;
            const { sa,sb,path }=match, a=cities[sa], b=cities[sb], pts=[a.x,a.y];
            const append = (x,y) => {
                x+=Math.round((pts.at(-2)-x)/W)*W;
                if (x!==pts.at(-2) || y!==pts.at(-1)) pts.push(x,y);
            };
            if (turns.has(sa)) append(...turns.get(sa));
            for (let k=0; k<path.length; k++) {
                if (k===0 && path.length>1 && clear(pts.at(-2),pts.at(-1),...center(path[1]))) continue;
                if (k===path.length-1 && clear(pts.at(-2),pts.at(-1),b.x,b.y)) continue;
                append(...center(path[k]));
            }
            if (turns.has(sb) && !clear(pts.at(-2),pts.at(-1),b.x,b.y)) append(...turns.get(sb));
            append(b.x,b.y);
            const imp=a.tier==='town' && b.tier==='town' ? 'local' : 'regional';
            const line=shapeRoad(P,Hy,Float32Array.from(pts),imp,clear);
            if (line.length<4) continue;
            links.push({sa,sb,imp,lines:[line]});
            const other=owner[sb];
            for (const i of group) { other.push(i); owner[i]=other; }
        }
        return links;
    }
    function nearbyRouteTest(graph) {
        // 用实际山口、坡度与渡河代价比较绕行；只搜索直达成本数倍以内的路段。
        const distance = new Float64Array(graph.length);
        const visited = new Uint32Array(graph.length);
        let search = 0;
        return function hasNearbyRoute(start, goal, limit) {
            const queue = new Heap(32);
            search++;
            queue.push(start, 0);
            distance[start] = 0;
            visited[start] = search;
            while (queue.n) {
                const at = queue.pop(), cost = queue.top;
                if (at === goal) return true;
                if (cost !== distance[at]) continue;
                for (const [to, step] of graph[at]) {
                    const total = cost + step;
                    if (total > limit || (visited[to] === search && total >= distance[to])) continue;
                    distance[to] = total;
                    visited[to] = search;
                    queue.push(to, total);
                }
            }
            return false;
        };
    }

    // 国家、县治形成以后，按当地需求补市场之间的横路。候选沿用地形寻路产生的相邻走廊。
    // 不改变决定早期聚落和疆域的骨干网，也不让尚未修通的线路参与绕行计算。
    function marketRoads(nodes, built, reserve, density, meanDensity, level, width, build) {
        const graph = Array.from(nodes, () => []);
        const link = r => {
            graph[r.a].push([r.b, r.cost]);
            graph[r.b].push([r.a, r.cost]);
        };
        for (const r of built) link(r);
        const nearby = nearbyRouteTest(graph);
        const demand = nodes.map(({s,cell}) => {
            if (!s) return 0;
            const people = density[cell] / Math.max(.01,meanDensity);
            const hub = s.tier === 'metropolis' ? .28 : s.tier === 'city' ? .14 : 0;
            return Math.min(1, smoothstep(.55,3.5,people) + hub);
        });
        const limit = nodes.map(({s},i) => 2 + (demand[i] >= .25) + (demand[i] >= .65) +
            (demand[i] >= .8 && s.tier !== 'town'));
        // 不沿已有出城方向再挤一条平行路。跨经度接缝的相邻聚落取短弧。
        const position = ({s,cell}) => s?.fx!==undefined ? [s.fx/2,s.fy/2] : [cell%width+.5,Math.floor(cell/width)+.5];
        const positions = nodes.map(position);
        const angle = (a,b) => {
            const [x,y]=positions[a], [u,v]=positions[b], dx=u-x;
            return Math.atan2(v-y,dx-Math.round(dx/width)*width);
        };
        function openSide(a,b) {
            if (graph[a].length >= limit[a]) return false;
            const heading=angle(a,b);
            return !graph[a].some(([u]) => Math.cos(angle(a,u)-heading)>.83);
        }
        const pairs = [];
        for (const r of reserve) {
            const {a,b,cost}=r;
            if (!nodes[a].s || !nodes[b].s || !(cost>0)) continue;
            const trade = Math.sqrt(demand[a]*demand[b]);
            if (trade < .17) continue;
            const steps = Math.max(1,r.cells.length-1);
            const friction = cost/steps;
            // 陡坡、湿地、大河和过远的联络线需要更大的绕行收益。
            if (friction > 5 + trade*2 || cost > (4+level*2)*(1+trade)) continue;
            const ratio = [2.3,1.87,1.62][level] + 1.6*(1-trade) + .25*Math.max(0,friction-2);
            const access = graph[a].length===1 || graph[b].length===1 ? .78 : 1;
            pairs.push({r, ratio, priority:cost*access/(.4+trade)});
        }
        pairs.sort((a,b)=>a.priority-b.priority || a.r.a-b.r.a || a.r.b-b.r.b);
        for (const {r,ratio} of pairs) {
            const {a,b}=r;
            // 两个小镇已有多条出口时，需要更明显的绕行才值得单铺一条路。
            const busy = Math.min(graph[a].length,graph[b].length);
            const secondary = nodes[a].s.tier==='town' && nodes[b].s.tier==='town';
            const hurdle = ratio + (secondary ? .48 : .22)*Math.max(0,busy-1);
            if (!openSide(a,b) || !openSide(b,a) || nearby(a,b,r.cost*hurdle)) continue;
            if (build(r)) link(r);
        }
    }

    // 初期干线先占用走廊，乡道先接通聚落，保留能大幅缩短行程的次通道。
    function localRoadPlan(nodes, backbone, candidates, limitRatio, busy) {
        const graph = Array.from(nodes, () => []);
        const parent = nodes.map((_, i) => i);
        const root = n => {
            while (n !== parent[n]) {
                parent[n] = parent[parent[n]];
                n = parent[n];
            }
            return n;
        };
        const selected = new Set();
        function retain(r) {
            selected.add(r);
            parent[root(r.a)] = root(r.b);
            graph[r.a].push([r.b, r.cost, r]);
            graph[r.b].push([r.a, r.cost, r]);
        }
        const local = candidates.slice().sort((a, b) => a.cost - b.cost || a.a - b.a || a.b - b.b);
        for (const r of backbone) retain(r);
        // 同一市镇已有两条通道时，先尝试沿线城镇接力。山口唯一可行的路仍然保留。
        // 度数只增不减，出堆时再计入路口代价，不需要重排所有候选。
        const pending = new Heap(Math.max(1, local.length));
        local.forEach((r, i) => pending.push(i, r.cost));
        const junctionCost = n => Math.max(0, graph[n].length - 1) * (busy?.[n] ? .52 : .16);
        while (pending.n) {
            const i = pending.pop(), r = local[i];
            if (root(r.a) === root(r.b)) continue;
            const cost = r.cost * (1 + junctionCost(r.a) + junctionCost(r.b));
            if (cost > pending.top) pending.push(i, cost);
            else retain(r);
        }

        const hasNearbyRoute = nearbyRouteTest(graph);
        for (const r of limitRatio ? local : []) {
            if (selected.has(r) || !nodes[r.a].s || !nodes[r.b].s) continue;
            const a = graph[r.a], b = graph[r.b];
            const crowded = busy[r.a] || busy[r.b];
            const maxDegree = crowded ? 2 : 3;
            if (a.length >= maxDegree || b.length >= maxDegree) continue;
            if (a.some(([u]) => b.some(([v]) => u === v))) continue;
            if (!hasNearbyRoute(r.a, r.b, r.cost * limitRatio * (crowded ? 1.65 : 1))) retain(r);
        }
        // 候选路撤下后，山口或汇流点有时会成为没有聚落的尽头。从末梢向内修剪。
        const degree = graph.map(edges => edges.length);
        const tips = [];
        for (let n = 0; n < nodes.length; n++)
            if (!nodes[n].s && degree[n] === 1) tips.push(n);
        for (const n of tips) {
            for (const [next, , r] of graph[n]) {
                if (r.imp !== 'local' || !selected.delete(r)) continue;
                if (--degree[next] === 1 && !nodes[next].s) tips.push(next);
            }
        }
        return selected;
    }
    function gridDistance(W) {
        return (a, b) => {
            const ya = (a / W) | 0, yb = (b / W) | 0;
            let dx = Math.abs(a - ya * W - (b - yb * W));
            dx = Math.min(dx, W - dx);
            return Math.hypot(dx, ya - yb);
        };
    }
    // 城址、路网和地名采用同一组有明显相对高度的山峰。
    function representativePeaks(P, Hy, R) {
        const FE = P.elev, FH = P.H, FWd = P.W, peaks = [];
        for (let y = 2; y < FH - 2; y++)
            for (let x = 0; x < FWd; x++) {
                const i = y * FWd + x, h = FE[i];
                if (h < 700 || Hy.lake[i])
                    continue;
                let ok = true;
                for (let dy = -2; dy <= 2 && ok; dy++)
                    for (let dx = -2; dx <= 2; dx++) {
                        const j = (y + dy) * FWd + ((x + dx) % FWd + FWd) % FWd;
                        if (Hy.lake[j] || FE[j] <= 0) {
                            ok = false;
                            break;
                        }
                    } // 不标在湖中小岛、海中礁石上
                if (!ok)
                    continue;
                for (let dy = -1; dy <= 1 && ok; dy++)
                    for (let dx = -1; dx <= 1; dx++) {
                        if (!dx && !dy)
                            continue;
                        if (FE[(y + dy) * FWd + ((x + dx) % FWd + FWd) % FWd] >= h) {
                            ok = false;
                            break;
                        }
                    }
                if (!ok)
                    continue;
                let base0 = -1e9;
                for (const [dx, dy] of [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]]) {
                    let m = 1e9;
                    for (let r = 1; r <= 6; r++) {
                        const yy = y + dy * r;
                        if (yy < 0 || yy >= FH)
                            break;
                        const v = FE[yy * FWd + ((x + dx * r) % FWd + FWd) % FWd];
                        if (v < m)
                            m = v;
                    }
                    if (m > base0)
                        base0 = m;
                }
                if (h - base0 >= 150)
                    peaks.push([h, x, y]);
            }
        peaks.sort((a, b) => b[0] - a[0]);
        const sel = [], spacing = 250 / (2 * Math.PI * R / FWd);
        for (const p of peaks) {
            if (sel.length >= 260)
                break;
            const cl = Math.cos((90 - p[2] / FH * 180) * Math.PI / 180);
            if (sel.some(q => { let dx = Math.abs(q[1] - p[1]); dx = Math.min(dx, FWd - dx); return Math.hypot(dx * cl, q[2] - p[2]) < spacing; }))
                continue;
            sel.push(p);
        }
        return sel;
    }
    // 每个地块只取一次地貌修正。面状地貌读取实际覆盖区域，灵泉在原有影响半径内衰减。
    function magicLandUse(M, { W, H, cellKm, cosL }) {
        if (!M?.settings.terrain || M.settings.enabled === false || !M.sites.length) return null;
        const rates = [], springs = new Map();
        for (const s of M.sites) {
            const effect = G.DataNaturals.BY_ID[s.proto].effect;
            if (s.metrics.region && s.proto !== 'magic-maelstrom') {
                // 承载损失或蓄水收益的一半折算为适耕面积变化。
                rates[s.metrics.region] = ((effect.carry || 0) - (effect.drought || 0)) / 200;
            }
            if (s.proto !== 'magic-spring') continue;
            const cx = s.x * W / M.W, cy = s.y * H / M.H, radius = effect.radius / cellKm;
            for (let y = Math.max(0, Math.floor(cy-radius)); y < H && y <= cy+radius; y++) {
                const span = Math.min(W/2, radius / cosL[y]);
                for (let x = Math.floor(cx-span); x <= cx+span; x++) {
                    const d = Math.hypot((x+.5-cx)*cosL[y], y+.5-cy);
                    if (d >= radius) continue;
                    const i = y*W + (x+W)%W, gain = (1-d/radius) * effect.carry/100;
                    springs.set(i, Math.max(springs.get(i) || 0, gain));
                }
            }
        }
        const {zone,strength} = M.surface;
        return (i,y) => {
            const j = 2*y*M.W + 2*(i%W);
            // 一个聚落格对应四格地表。荒地边缘保留耕地，灼热、冻土和裂隙核心大幅减产。
            let rate = 0;
            for (let k=0;k<4;k++) {
                const p=j+(k&1)+(k>>1)*M.W, id=zone[p], a=strength[p]/255;
                if (!id) continue;
                const barren = id===2 || id===3 || id===6 ? .72 : id===4 ? .45 : id===8 ? .22 : 0;
                rate += ((rates[id] || 0)*a - barren*a*a)*.25;
            }
            return rate < 0 ? rate : Math.max(rate, springs.get(i) || 0);
        };
    }

    function run(P, Cl, Hy, cfg, progress, options = {}) {
        const speciesLibraries = G.HumanRules.species(cfg);
        const rnd = mulberry32(cfg.seed + 3030);
        const W = P.W / 2, H = P.H / 2, N = W * H, FW = P.W;
        const R = cfg.radius, cellKm = 2 * Math.PI * R / W;
        const era = cfg.era === 2 ? 'industrial' : 'preindustrial', AD = ADMIN[era];
        const histV = cfg.histV | 0; // 1.6.5 起的世界：通用的人口、城市与列国史规则（以地球史为参照校准）；没有它的旧世界按原规则重放
        const lat = new Float32Array(H), cosL = new Float32Array(H), area = new Float32Array(H);
        for (let y = 0; y < H; y++) {
            lat[y] = 90 - (y + 0.5) / H * 180;
            cosL[y] = Math.max(0.02, Math.cos(lat[y] * D2R));
            const a = (90 - y / H * 180) * D2R, b = (90 - (y + 1) / H * 180) * D2R;
            area[y] = R * R * (2 * Math.PI / W) * Math.abs(Math.sin(a) - Math.sin(b));
        }
        const kmScale = KM_REF / cellKm; // 原版代价预算 × kmScale = 本网格代价预算
        const nb = (i, d) => { const y = (i / W) | 0, yy = y + DY[d]; if (yy < 0 || yy >= H)
            return -1; let xx = i - y * W + DX[d]; if (xx < 0)
            xx += W;
        else if (xx >= W)
            xx -= W; return yy * W + xx; };
        const NB = new Int32Array(N * 8);
        for (let i = 0; i < N; i++)
            for (let d = 0; d < 8; d++)
                NB[i * 8 + d] = nb(i, d);
        const gdist = gridDistance(W);
        const gcKm = (a, b) => {
            const ya = (a / W) | 0, xa = a - ya * W, yb = (b / W) | 0, xb = b - yb * W;
            const la1 = lat[ya] * D2R, la2 = lat[yb] * D2R, dl = (xb - xa) / W * 2 * Math.PI;
            const h = Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dl / 2) ** 2;
            return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
        };
        const toFull = i => { const y = (i / W) | 0, x = i - y * W; return [(x + 0.5) * 2, (y + 0.5) * 2]; };
        const n2 = simplex2(cfg.seed + 9191);
        // ================= 0. 自然场 =================
        progress('人文 · 自然地理', 0.865);
        const land = new Uint8Array(N), sea = new Uint8Array(N), lake = new Uint8Array(N), ice = new Uint8Array(N);
        const e = new Float32Array(N), eN = new Float32Array(N), T = new Float32Array(N), Pr = new Float32Array(N), q = new Float32Array(N);
        const kop = new Uint8Array(N), biome = new Uint8Array(N), seaIce = new Uint8Array(N);
        const dryStress = new Uint8Array(N), wetStress = new Uint8Array(N), thermalStress = new Uint8Array(N), irrigationReliability = new Uint8Array(N), riverCell = new Int32Array(N).fill(-1);
        const PE = P.elev, HQ = Hy.q, HL = Hy.lake, CTa = Cl.Tann, CP = Cl.Pann, CS = Cl.snow;
        const settlementTerrain = { FW, H, fineSnow: CS, fineElevation: PE, snowLine: Cl.snowLine };
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x, f = (2 * y) * FW + 2 * x;
                let lc = 0, es = 0, ts = 0, ps = 0, qm = 0, lk = 0, ic = 0;
                let dryLand = 0, landTemp = 0, landRain = 0, deficit = 0, excess = 0, thermal = 0, landSample = -1;
                for (let k = 0; k < 4; k++) {
                    const j = f + (k & 1) + (k >> 1) * FW;
                    const h = PE[j];
                    if (h > 0) {
                        lc++;
                        es += h;
                        const qq = HQ[j];
                        if (qq > qm && !HL[j]) {
                            qm = qq;
                            riverCell[i] = j;
                            irrigationReliability[i] = Hy.irrigationReliability[j];
                        }
                    }
                    ts += CTa[j];
                    ps += CP[j];
                    if (h > 0 && !HL[j]) {
                      if (landSample < 0) landSample = j;
                      dryLand++;
                      landTemp += CTa[j];
                      landRain += CP[j];
                      deficit += Cl.dryStress[j];
                      excess += Cl.wetStress[j];
                      thermal += Cl.thermalStress[j];
                    }
                    lk += HL[j];
                    const sn = CS[j];
                    if (sn === 2)
                        ic++;
                    else if (sn === 4)
                        seaIce[i] = 1;
                }
                lake[i] = lk >= 2 ? 1 : 0;
                land[i] = lc >= 2 && !lake[i] ? 1 : 0;
                sea[i] = !land[i] && !lake[i] ? 1 : 0;
                ice[i] = land[i] && ic >= 2 ? 1 : 0;
                e[i] = lc ? es / lc : 0;
                eN[i] = land[i] ? clamp(e[i] / 6500, 0, 1) : 0;
                T[i] = dryLand && land[i] ? landTemp / dryLand : ts / 4;
                Pr[i] = dryLand && land[i] ? landRain / dryLand : ps / 4;
                if (dryLand) {
                  dryStress[i] = Math.round(deficit / dryLand);
                  wetStress[i] = Math.round(excess / dryLand);
                  thermalStress[i] = Math.round(thermal / dryLand);
                }
                q[i] = qm;
                kop[i] = land[i] && landSample >= 0 ? Cl.koppen[landSample] : 255;
                biome[i] = land[i] && landSample >= 0 ? Cl.biome[landSample] : 255;
            }
        // A narrow island or an ice-free valley can be smaller than the coarse
        // water/ice majority. Represent each disconnected area at its land anchor.
        const unresolved = new Uint8Array(FW * P.H);
        const coarse = f => (Math.floor(f / FW) >> 1) * W + ((f % FW) >> 1);
        const worldTree = P.ancient?.tree, ringSea = P.ancient?.ring;
        const treePixel = worldTree ? worldTree.y * FW + worldTree.x : -1;
        const treeCell = worldTree ? coarse(treePixel) : -1;
        // 巨树干心是隆起的陆地。海岸或积雪占粗格多数时，保留板根遮护的这一个细格。
        if (worldTree && PE[treePixel] > 0 && !HL[treePixel]) {
            settlementTerrain.treePixel = treePixel;
            land[treeCell] = 1;
            sea[treeCell] = lake[treeCell] = ice[treeCell] = 0;
        }
        for (let f=0; f<unresolved.length; f++) {
            const cell = coarse(f);
            if (PE[f]>0 && !HL[f] && CS[f]!==2 && (!land[cell] || ice[cell])) unresolved[f]=1;
        }
        for (let f=0; f<unresolved.length; f++) {
            if (!unresolved[f]) continue;
            const group=[f]; unresolved[f]=0;
            let linked=false, best=f;
            for(let k=0;k<group.length;k++) {
                const a=group[k], x=a%FW, y=Math.floor(a/FW);
                if (PE[a]>PE[best]) best=a;
                for(const b of [y? a-FW:-1, y+1<P.H?a+FW:-1, y*FW+(x+FW-1)%FW,y*FW+(x+1)%FW]) {
                    if(b<0 || PE[b]<=0 || HL[b] || CS[b]===2) continue;
                    const cell = coarse(b);
                    if(land[cell] && !ice[cell]) linked=true;
                    if(unresolved[b]) {unresolved[b]=0;group.push(b);}
                }
            }
            if(linked) continue;
            const i=coarse(best);
            land[i]=1; lake[i]=0; sea[i]=0; ice[i]=0;
            T[i]=CTa[best]; Pr[i]=CP[best]; eN[i]=clamp(e[i]/6500,0,1);
            kop[i]=Cl.koppen[best]; biome[i]=Cl.biome[best];
        }
        // 1.6.5 流域：每个河流格顺流而下到入海口（或内流湖），以出口格编号作流域号；同一条大河的上下游同属一个流域
        function riverBasins() {
            const out = new Int32Array(N).fill(-1), memo = new Int32Array(P.W * P.H).fill(-2), path = [];
            for (let i = 0; i < N; i++) {
                if (!order[i] || riverCell[i] < 0)
                    continue;
                let j = riverCell[i], steps = 0;
                path.length = 0;
                while (memo[j] === -2 && steps++ < 20000) {
                    path.push(j);
                    const d = Hy.down[j];
                    if (d < 0 || (P.elev[d] <= 0 && !HL[d])) { // 外流湖照常穿过，流到海或内流终点为止
                        memo[j] = d >= 0 ? d : j;
                        break;
                    }
                    j = d;
                }
                const b = memo[j] >= 0 ? memo[j] : j;
                for (const k of path)
                    memo[k] = b;
                out[i] = b;
            }
            return out;
        }
        const qth = Hy.qth;
        const order = new Uint8Array(N); // 河流等级（地图尺度）
        for (let i = 0; i < N; i++)
            if (land[i] && q[i] >= qth)
                order[i] = q[i] >= qth * 120 ? 4 : q[i] >= qth * 25 ? 3 : q[i] >= qth * 5 ? 2 : 1;
        // 汇流口：上游有两个以上不同河流格汇入
        const incoming = new Uint8Array(N);
        {
            const fw = FW, seen = new Map();
            for (let j = 0; j < P.W * P.H; j++) {
                if (Hy.q[j] < qth || P.elev[j] <= 0)
                    continue;
                const d = Hy.down[j];
                if (d < 0)
                    continue;
                const a = ((((j / fw) | 0) >> 1) * W) + ((j % fw) >> 1), b = ((((d / fw) | 0) >> 1) * W) + ((d % fw) >> 1);
                if (a === b)
                    continue;
                const key = b * 8 + (a % 8);
                if (seen.has(key))
                    continue;
                seen.set(key, 1);
                if (incoming[b] < 255)
                    incoming[b]++;
            }
        }
        const annualN = new Float32Array(N);
        for (let i = 0; i < N; i++)
            annualN[i] = Pr[i] / 2500;
        // 坡度（相对，原版量纲：归一化高程/格）
        const slopeN = new Float32Array(N);
        for (let y = 1; y < H - 1; y++)
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (!land[i])
                    continue;
                const gx = (eN[NB[i * 8 + 4]] - eN[NB[i * 8 + 3]]) / 2, gy = (eN[NB[i * 8 + 6]] - eN[NB[i * 8 + 1]]) / 2;
                slopeN[i] = Math.hypot(gx / Math.max(0.2, cosL[y]), gy) * (KM_REF / cellKm) * 3.5;
            }
        // 海岸 / 湖岸
        const oceanCoast = new Uint8Array(N), lakeCoast = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            if (land[i])
                for (const d of [1, 3, 4, 6]) {
                    const j = NB[i * 8 + d];
                    if (j < 0)
                        continue;
                    if (sea[j])
                        oceanCoast[i] = 1;
                    if (lake[j])
                        lakeCoast[i] = 1;
                }
        // 距海（格）
        const coastSea = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            if (sea[i])
                for (const d of [1, 3, 4, 6]) {
                    const j = NB[i * 8 + d];
                    if (j >= 0 && land[j]) {
                        coastSea[i] = 1;
                        break;
                    }
                }
        const dCoast = bfsDist(i => coastSea[i], () => true);
        function bfsDist(isSrc, pass, limit = 1e9) {
            const dist = new Float32Array(N).fill(1e9), qq = new Int32Array(N);
            let h = 0, t = 0;
            for (let i = 0; i < N; i++)
                if (isSrc(i)) {
                    dist[i] = 0;
                    qq[t++] = i;
                }
            while (h < t) {
                const i = qq[h++];
                if (dist[i] >= limit)
                    continue;
                for (const d of [1, 3, 4, 6]) {
                    const j = NB[i * 8 + d];
                    if (j >= 0 && dist[j] > dist[i] + 1 && pass(j)) {
                        dist[j] = dist[i] + 1;
                        qq[t++] = j;
                    }
                }
            }
            return dist;
        }
        function proximity(mask, r) {
            const d = bfsDist(i => mask[i], () => true, r + 1), out = new Float32Array(N);
            for (let i = 0; i < N; i++)
                out[i] = d[i] <= r ? 1 - d[i] / (r + 1) : 0;
            return out;
        }
        // 宜居度 / 土地潜力
        // 1.6.3 土壤：新世界（sv ≥ 1）按土类肥力计入农业潜力——冲积土、黑土、火山灰土最肥，盐碱、冻土、泥炭与石质薄土最瘦；
        // 旧世界仍按柯本带粗估，原样重放
        const soilF = cfg.soilV >= 1 && G.Soil ? G.Soil.coarseFertility({ P, Cl, Hy, cfg }, W, H) : null;
        const pot = new Float32Array(N), hab = new Float32Array(N);
        const magicLand = magicLandUse(options.M, { W, H, cellKm, cosL });
        const canopyCover = worldTree ? new Uint8Array(N) : null;
        for (let i = 0; i < N; i++) {
            if (!land[i] || ice[i])
                continue;
            const riv = order[i] ? Math.min(1, 0.45 + 0.15 * order[i]) : 0;
            const waterSupply = riv * irrigationReliability[i] / 255;
            const fy = (i / W) | 0, fi = 2 * fy * FW + 2 * (i % W);
            let fitRain = 0, fitHeat = 0, dryCells = 0;
            for (let k = 0; k < 4; k++) {
                const j = fi + (k & 1) + (k >> 1) * FW;
                if (PE[j] <= 0 || HL[j]) continue;
                fitRain += Cl.cropRain[j]; fitHeat += Cl.cropHeat[j]; dryCells++;
            }
            const cells = 255 * Math.max(1, dryCells);
            const rainfed = fitRain / cells;
            const irrigated = fitHeat / cells * (0.4 + 0.54 * waterSupply) * waterSupply;
            const productiveWindow = Math.max(rainfed, irrigated);
            const fs = 1 - smoothstep(0.03, 0.14, slopeN[i]), fe = 1 - smoothstep(0.42, 0.72, eN[i]);
            const k = kop[i], soil = soilF ? Math.min(1, 0.15 + 0.95 * soilF[i]) : k === 0 ? 0.6 : G.Climate.isPolar(k) ? 0.2 : 1;
            const dry = dryStress[i] / 255, excess = wetStress[i] / 255, thermal = thermalStress[i] / 255;
            // 灌溉可缓冲暖季缺水；湿季盈水在平坦河漫滩更容易积涝。
            const drought = dry * (1 - 0.65 * waterSupply), flooding = excess * fs * (0.6 + 0.4 * riv);
            const harvest = (1 - 0.30 * drought) * (1 - 0.20 * flooding) * (1 - 0.12 * thermal);
            const soilResponse = Math.pow(soil, 0.78);
            pot[i] = productiveWindow * fs * fe * soilResponse * harvest;
            if (histV >= 2) {
                // 1.6.5 农业潜力（只看气候、河流与地势，不看位置；以地球前工业时代的人口分布为参照校准系数）：
                // 干旱区的大河冲积平原靠漫灌与淤泥成为最早的粮仓；湿热雨林土壤淋溶、疫病多，前工业时代人口稀疏；
                // 夏雨温暖的冲积低地可种水稻，养活最密的人口。
                const rivSize = order[i] >= 4 ? 1 : order[i] === 3 ? 0.85 : order[i] === 2 ? 0.55 : order[i] === 1 ? 0.25 : 0;
                const lowland = fs * (1 - smoothstep(0.08, 0.3, eN[i]));
                const floodplain = rivSize * lowland;
                const flood = fitHeat / cells * (0.55 + 0.45 * irrigationReliability[i] / 255) * floodplain * (1 - 0.25 * thermal);
                const alluvial = Math.max(soilResponse, 0.9 * floodplain);
                pot[i] = Math.max(pot[i], flood * alluvial * fe);
                const tropic = k === 0 ? 0.4 : k === 1 ? 0.6 : k === 2 ? 0.76 : 1;
                if (tropic < 1) // 季风与稀树草原的河谷可以种稻、放牧；雨林里的河岸仍然湿热多病
                    pot[i] *= 1 - (1 - tropic) * (1 - (k === 0 ? 0.25 : 0.65) * floodplain);
                const paddy = smoothstep(12, 18, T[i]) * smoothstep(700, 1300, Pr[i]) * lowland * (0.45 + 0.55 * Math.max(floodplain, oceanCoast[i] ? 0.6 : 0));
                if (k >= 7) // 水稻精耕：亚热带、暖温带的夏雨低地（热带的高温多病另计在上面）
                    pot[i] = Math.min(1, pot[i] * (1 + 0.45 * paddy));
            }
            if (magicLand) {
                // 蓄水能改善旱地，仍受热量、坡度和土壤限制。宜居度只经下方食物供给项计入一次。
                const gain = magicLand(i, fy);
                const base = gain > 0 ? Math.max(pot[i], .28 * fs * fe * soilResponse * fitHeat/cells) : pot[i];
                pot[i] = clamp(pot[i] + gain * base, 0, 1);
            }
            if (worldTree) {
                const forest = G.WorldTree.sample(worldTree, 2*(i%W)+.5,2*fy+.5);
                if (forest) {
                    // 林缘保水，浓荫与木质板根挤占耕地。可采食的林下物产仍受气候限制。
                    const {root,crown,shade}=forest;
                    canopyCover[i]=Math.round(255*crown);
                    const shelter=clamp(.18*crown+.12*shade,0,.28)*drought;
                    const crops=pot[i]*(1+shelter)*(1-.42*root)*(1-.29*shade);
                    const understory=crown*(1-.52*root)*fs*fe*soilResponse*(fitHeat/cells)*.34;
                    pot[i]=clamp(Math.max(crops,understory),0,1);
                }
            }
            const comfort = smoothstep(-6, 8, T[i]) * (1 - smoothstep(27, 33, T[i])) * (1 - 0.65 * thermal) * (histV >= 2 && k <= 1 ? 0.7 : 1);
            const freshwater = smoothstep(60, 300, Pr[i] + 400 * waterSupply) * (1 - 0.35 * drought);
            // Access to water supports a coastal settlement within the local food and heat limits.
            const access = Math.max(waterSupply, lakeCoast[i] ? 0.74 : 0, oceanCoast[i] ? 0.38 : 0);
            const safeWater = Math.max(freshwater, waterSupply, lakeCoast[i] ? 0.72 : 0);
            const settlement = 0.58 * pot[i] + 0.27 * comfort * (0.4 + 0.6 * fs) * safeWater +
                0.15 * access * safeWater * (0.30 + 0.70 * fitHeat / cells);
            hab[i] = clamp(settlement * (1 - 0.12 * flooding), 0, 1);
        }
        // 新大陆
        const newW = new Uint8Array(N);
        if (P.newWorld) {
            const cf = P.cW / W;
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++) {
                    const c = P.cores[P.coreOf[Math.min(P.cH - 1, (y * cf) | 0) * P.cW + Math.min(P.cW - 1, (x * cf) | 0)]];
                    if (c && c.isNew)
                        newW[y * W + x] = 1;
                }
        }
        // 国家可建立的陆地（无冰盖）
        const domain = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            domain[i] = land[i] && !ice[i] ? 1 : 0;
        // 陆块
        const landComp = components(domain);
        function components(mask, four) {
            const lab = new Int32Array(N).fill(0);
            let id = 0;
            const st = new Int32Array(N);
            for (let s = 0; s < N; s++) {
                if (!mask[s] || lab[s])
                    continue;
                id++;
                let t = 0;
                st[t++] = s;
                lab[s] = id;
                while (t) {
                    const i = st[--t];
                    for (let d = 0; d < 8; d++) {
                        if (four && (d === 0 || d === 2 || d === 5 || d === 7))
                            continue;
                        const j = NB[i * 8 + d];
                        if (j >= 0 && mask[j] && !lab[j]) {
                            lab[j] = id;
                            st[t++] = j;
                        }
                    }
                }
            }
            lab.count = id;
            return lab;
        }
        const terrainPeaks = representativePeaks(P, Hy, R);
        const terrainSites = G.NaturalWonders.survey(P, Cl, Hy, cfg,
            terrainPeaks.map(([h, x, y]) => ({ type: 'peak', x: x + .5, y: y + .5, h: Math.round(h) })));
        const siting = G.NaturalWonders.siting(terrainSites,
            { W, H, cellKm, cosL, land, oceanCoast, lakeCoast, slopeN, e, order, wetStress, pot });
        // ================= 1. 自然承载人口（粮食当量模型） =================
        progress('人文 · 承载人口', 0.87);
        const yearEarthDays = cfg.yearDays * cfg.day / 24;
        const idealDensity = YIELD[era] * 100 * 1000 * 3340 * 0.25 * 0.5 / (2100 * yearEarthDays); // 人/km²·单位潜力面积
        // 先按生境形成相连的原始聚居区。此时尚未选定任何文明、语言或宗教。
        const founders = new Int16Array(N).fill(-1);
        const habitats = speciesLibraries.map((_, k) => simplex2((cfg.seed | 0) + 12719 + k * 1879));
        const support = new Float64Array(N);
        let total = 0;
        for (let i = 0; i < N; i++) {
            if (!domain[i] || hab[i] <= 0)
                continue;
            const y = (i / W) | 0, a = area[y], res = Math.pow(hab[i], 1.1);
            let s = Math.pow(pot[i], 1.55) * res * a;
            // 非农生计：采集、游牧、海岸（取最大值，不叠加）
            const b = biome[i];
            const forag = (b === 2 || b === 4 || b === 5 || b === 10 || b === 11 || b === 13 || b === 1) ? 0.6 + 0.4 * smoothstep(300, 1500, Pr[i]) : 0.3;
            // 游牧承载：半干旱草原（BS）与温带草原最宜放牧；湿润的稀树草原多为农牧兼营；真正的荒漠（BW）只能稀疏放牧
            const kk = kop[i], past = (kk === 5 || kk === 6) ? 1 : (b === 3 || b === 14) ? 0.85 : b === 6 ? 0.5 : kk === 2 ? 0.45 : kk === 4 ? 0.22 : kk === 3 ? 0.12 : 0.1;
            const coastal = oceanCoast[i] ? (seaIce[i] ? 0.4 : 1) : 0;
            for (const [o, dens] of [[forag, 0.06], [past, 0.22], [coastal, 0.18]])
                s = Math.max(s, o * dens / idealDensity * res * a);
            if (worldTree || ringSea && !ringSea.basin) {
                // 板根林果、潮间带贝场和海峡渔场也是食物来源。与农作竞争劳力，仍只取收益最高的一项。
                const x=2*(i%W)+.5, yy=y*2+.5;
                const reach=(cx,cy,radius)=>{
                    const dx=Math.abs(x-cx);
                    return 1-smoothstep(.4,1,Math.hypot(Math.min(dx,FW-dx)*cosL[y],yy-cy)/radius);
                };
                const forest=canopyCover ? canopyCover[i]/255 : 0;
                const estuary=worldTree && coastal ? reach(worldTree.portX,worldTree.portY,Math.max(4,.52*worldTree.radius)) : 0;
                const strait=ringSea && !ringSea.basin && coastal ? reach(ringSea.mouthX,ringSea.mouthY,Math.max(4,.38*ringSea.radius)) : 0;
                const food=Math.max(forest*(.72+.64*forag),coastal*(4.8*estuary+3.6*strait));
                if(food>0) {
                    const warm=smoothstep(-8,12,T[i]);
                    s=Math.max(s,food*(.32+.68*warm)*a*(.38+.62*res)/idealDensity);
                }
            }
            if (newW[i])
                s *= histV >= 2 ? 0.12 + 0.3 * pot[i] * hab[i] : 0.18 + 0.32 * pot[i] * hab[i];
            // Shared land has one food budget: species do not each get a copy.
            // The best feasible physiology sets the initial potential; actual consumption
            // and allocation by population are resolved by HumanEconomy in history.
            let physiology = 0, bestFit = 0;
            for (let k = 0; k < speciesLibraries.length; k++) {
                const fit = G.HumanAnchors.temperatureFit(speciesLibraries[k], T[i]);
                if (fit <= .02) continue;
                const score = fit * (speciesLibraries.length === 1 ? 1 : 1 + .74 * habitats[k]((i % W) * 15 / W, y * 15 / W));
                if (score > bestFit) {
                    bestFit = score;
                    founders[i] = k;
                    physiology = fit;
                }
            }
            if (physiology <= 0.02)
                continue;
            support[i] = s * physiology;
            total += support[i];
        }
        // 树心周围的菌圃、林果和根下蓄水供养一个小镇。只补足本格欠缺的承载量。
        if (worldTree && domain[treeCell]) {
            const extra = Math.max(0, 8000 / idealDensity - support[treeCell]);
            support[treeCell] += extra;
            total += extra;
        }
        if (options.geographyOnly) {
            const weight = Float32Array.from(support, value => total > 0 ? value / total : 0);
            return { agri: pot, hab, land, ice, oceanCoast, order, weight, domain, area, eN, slopeN,
                aridity: dryStress, excessWater: wetStress,
                supportRange: [Math.floor(total * idealDensity * .75), Math.ceil(total * idealDensity * 1.25)],
                ...(options.authored && { W, H, N, R, cellKm, NB, cosL, era, admin: AD }) };
        }
        const ERA_RANGE = [[1e8, 1.6e8], [2.5e8, 4e8], [6.5e8, 9.5e8]][cfg.popIdx !== undefined ? cfg.popIdx : cfg.era]; // 人口规模（与文明时代分开）
        let popMin, popMax;
        const capMin = Math.floor(total * idealDensity * 0.75), capMax = Math.ceil(total * idealDensity * 1.25);
        if (cfg.popMode === 'range' && cfg.popRange) {
            popMin = cfg.popRange[0];
            popMax = Math.min(cfg.popRange[1], capMax);
            popMin = Math.min(popMin, popMax);
        }
        else if (capMax > ERA_RANGE[1]) {
            popMax = ERA_RANGE[1];
            popMin = Math.floor(capMin * ERA_RANGE[1] / capMax);
        }
        else {
            popMin = capMin;
            popMax = capMax;
        }
        const popTotal = (popMin + popMax) / 2;
        if (!(popTotal > 0))
            throw new Error('所选种族无法在这个世界建立人口，请调整种族适温或世界气候');
        const weight = new Float32Array(N), density = new Float32Array(N);
        let wmax = 0;
        for (let i = 0; i < N; i++) {
            weight[i] = total > 0 ? support[i] / total : 0;
            density[i] = weight[i] * popTotal / area[(i / W) | 0];
            if (weight[i] > wmax)
                wmax = weight[i];
        }
        const popRel = new Float32Array(N);
        for (let i = 0; i < N; i++)
            popRel[i] = weight[i] / wmax;
        let meanDensity = 0, domArea = 0;
        for (let i = 0; i < N; i++)
            if (domain[i]) {
                const a = area[(i / W) | 0];
                meanDensity += density[i] * a;
                domArea += a;
            }
        meanDensity /= Math.max(1, domArea);
        const posPop = [];
        for (let i = 0; i < N; i++)
            if (popRel[i] > 0)
                posPop.push(popRel[i]);
        posPop.sort((a, b) => a - b);
        const popFloor = posPop.length ? posPop[Math.floor(posPop.length * 0.22)] : 0;
        // 城镇最低供养（500 人）
        const supportsTown = (i) => { let s = 0; const y = (i / W) | 0, x = i - y * W; for (let dy = -2; dy <= 2; dy++)
            for (let dx = -2; dx <= 2; dx++) {
                const yy = y + dy;
                if (yy < 0 || yy >= H)
                    continue;
                s += weight[yy * W + ((x + dx + W) % W)];
            } return s * popMax * 0.25 >= 500; };
        // ================= 2. 物理过渡代价（山脊 / 陡坎 / 大河两岸） =================
        progress('人文 · 自然分隔', 0.875);
        const phys = new Float32Array(8 * N);
        for (let i = 0; i < N; i++) {
            if (!land[i])
                continue;
            const h = eN[i], oi = order[i];
            for (let d = 0; d < 8; d++) {
                const j = NB[i * 8 + d];
                if (j < 0 || !land[j])
                    continue;
                const ht = eN[j], relief = Math.abs(ht - h), ridge = Math.max(ht, h);
                let crest = 0;
                for (let s = 1; s <= 2; s++) {
                    let b = i, a = j;
                    let ok = true;
                    for (let k = 0; k < s && ok; k++) {
                        b = NB[b * 8 + (7 - d)];
                        if (b < 0 || !land[b])
                            ok = false;
                    }
                    for (let k = 0; k < s && ok; k++) {
                        a = NB[a * 8 + d];
                        if (a < 0 || !land[a])
                            ok = false;
                    }
                    if (!ok)
                        continue;
                    const sup = Math.min(h - eN[b], ht - eN[a]);
                    if (sup > 0)
                        crest = Math.max(crest, sup / s);
                }
                const oj = order[j], bank = (oi >= 3) !== (oj >= 3), sec = (oi >= 2) !== (oj >= 2), rs = Math.max(oi, oj);
                phys[d * N + i] = 34 * Math.pow(relief * 3, 1.2) + 52 * crest * 3 * (1 + 2 * clamp(ridge - 0.4, 0, 0.6)) + (bank ? 5 + 2.8 * clamp(rs - 2, 0, 3) : 0) + (sec ? 1.8 : 0);
            }
        }
        const civFriction = new Float32Array(N);
        for (let i = 0; i < N; i++)
            civFriction[i] = land[i] ? Math.max(0.25, 1 + 6.2 * eN[i] * eN[i] + 2.6 * (1 - pot[i]) + 3.8 * (1 - hab[i]) + 4.2 * slopeN[i]) : 0;
        // ================= 通用：连续前沿领土扩张（原版 simulate_territories） =================
        function territory(seeds, o) {
            const valid = o.valid, fr = o.friction, tr = o.trans, road = o.road, oc = o.owner || null, maxC = o.max || Infinity;
            const labels = new Int32Array(N).fill(0), cost = new Float64Array(N).fill(Infinity), acc = new Uint8Array(N);
            const hp = new Heap(N);
            const seedAt = new Map();
            seeds.forEach((s, k) => { if (cost[s.cell] === 0)
                return; labels[s.cell] = k + 1; cost[s.cell] = 0; seedAt.set(s.cell, k + 1); hp.push(s.cell, 0); });
            const frx = (i) => road ? fr[i] * (1 - 0.15 * road[i]) : fr[i];
            while (hp.n) {
                const i = hp.pop(), c = hp.top;
                if (acc[i] || c !== cost[i])
                    continue;
                acc[i] = 1;
                const lb = labels[i], sd = seeds[lb - 1], dom = sd.domain || 0, sm = sd.steppe && o.steppeMul ? o.steppeMul : null;
                const str = (sd.strength || 1) / (sm ? sm[i] : 1); // 草原文明：在草原上推进快，进入森林与农耕区较慢（允许溢出，离开草原的政权在历史推演中会定居）
                const fi = frx(i);
                for (let d = 0; d < 8; d++) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || acc[j] || !valid[j])
                        continue;
                    const fs = seedAt.get(j);
                    if (fs !== undefined && fs !== lb)
                        continue;
                    if (oc) {
                        const req = oc[j];
                        if (req > 0 && req !== dom)
                            continue;
                    }
                    const strJ = sm ? (sd.strength || 1) / (0.5 * (sm[i] + sm[j])) : str;
                    const edge = 0.5 * (fi + frx(j)) / strJ + (tr ? tr[d * N + i] : 0);
                    let nc = c + edge * DL[d];
                    const peers = FRONT_PEERS[d];
                    if (peers) { // 三角前沿连续到达时间
                        for (const [pd, dy, dx] of peers) {
                            const yj = (j / W) | 0, py = yj + dy;
                            if (py < 0 || py >= H)
                                continue;
                            let px = j - yj * W + dx;
                            if (px < 0)
                                px += W;
                            else if (px >= W)
                                px -= W;
                            const p = py * W + px;
                            if (!acc[p] || labels[p] !== lb)
                                continue;
                            const diff = c - cost[p];
                            const cross = tr ? tr[(7 - pd) * N + p] : 0;
                            const slow = Math.max(edge, 0.5 * (frx(p) + frx(j)) / strJ + cross);
                            if (diff < 0 || diff >= slow / Math.SQRT2)
                                continue;
                            const cand = c + Math.sqrt(slow * slow - diff * diff);
                            if (cand < nc)
                                nc = cand;
                        }
                    }
                    if (nc > maxC)
                        continue;
                    if (nc < cost[j] - 1e-12 || (Math.abs(nc - cost[j]) <= 1e-12 && lb < labels[j])) {
                        cost[j] = nc;
                        labels[j] = lb;
                        hp.push(j, nc);
                    }
                }
            }
            return { labels, cost };
        }
        function spacedSelect(order, count, minDist, occupied) {
            const out = [], BS = Math.max(4, Math.ceil(minDist)), grid = new Map();
            const key = (x, y) => Math.floor(y / BS) * 100000 + Math.floor(x / BS);
            const add = (i) => { const y = (i / W) | 0, x = i - y * W, k = key(x, y); if (!grid.has(k))
                grid.set(k, []); grid.get(k).push(i); };
            for (const i of occupied)
                add(i);
            const rc = Math.ceil(minDist / BS) + 1;
            for (const i of order) {
                if (out.length >= count)
                    break;
                const y = (i / W) | 0, x = i - y * W;
                let ok = true;
                for (let by = -rc; by <= rc && ok; by++)
                    for (let bx = -rc; bx <= rc && ok; bx++) {
                        const L = grid.get(key(((x + bx * BS) % W + W) % W, y + by * BS));
                        if (!L)
                            continue;
                        for (const o of L)
                            if (gdist(o, i) < minDist) {
                                ok = false;
                                break;
                            }
                    }
                if (!ok)
                    continue;
                out.push(i);
                occupied.push(i);
                add(i);
            }
            return out;
        }
        const byScore = (mask, score) => { const a = []; for (let i = 0; i < N; i++)
            if (mask[i] && isFinite(score[i]))
                a.push(i); a.sort((p, q2) => score[q2] - score[p] || p - q2); return a; };
        // 文化库：使用世界设置里冻结的所选文化库（与原版一致：至少一个；按生计大类匹配）
        const LIBS = G.NameGen.libraries(cfg);
        const nr = mulberry32(cfg.seed + 7);
        const usedNames = new Set((options.preserveCities || []).map(c => c.name));
        const draw = G.NameGen.drawer(usedNames, nr);
        const draftLibrary = row => G.NameGen.draftLibrary(row, LIBS, cfg.seed);
        function administrativeCosts(accessFinal, language) {
            const stateFr = new Float32Array(N);
            let maxDen = 0;
            for (let i = 0; i < N; i++)
                if (density[i] > maxDen)
                    maxDen = density[i];
            for (let i = 0; i < N; i++)
                stateFr[i] = domain[i] ? Math.max(0.25, 1 + 7.2 * eN[i] * eN[i] + 18 * slopeN[i] + 1.9 * (1 - pot[i]) + 2.6 * (1 - hab[i]) - 0.08 * (order[i] ? 1 : 0) - 0.22 * density[i] / (maxDen || 1) - 0.68 * accessFinal[i]) : 0;
            const stateTrans = new Float32Array(8 * N);
            for (let d = 0; d < 8; d++)
                for (let i = 0; i < N; i++) {
                    if (!land[i])
                        continue;
                    const j = NB[i * 8 + d];
                    if (j < 0 || !land[j])
                        continue;
                    const oi = order[i], oj = order[j], mb = (oi >= 2) !== (oj >= 2), amb = (oi >= 3) !== (oj >= 3), rs = Math.max(oi, oj);
                    let p = 3.65 * phys[d * N + i];
                    const physRiver = (amb ? 5 + 2.8 * clamp(rs - 2, 0, 3) : 0) + (mb ? 1.8 : 0);
                    p -= (3.65 - 2.75) * physRiver;
                    const rd = Math.min(accessFinal[i], accessFinal[j]);
                    p *= mb ? 1 - 0.1 * rd : 1 - 0.15 * rd;
                    if (mb)
                        p += 11 + 2.2 * clamp(rs - 2, 0, 3);
                    if (language && language[i] > 0 && language[j] > 0 && language[i] !== language[j])
                        p += 8;
                    stateTrans[d * N + i] = Math.max(0, p) * 0.35; // 本网格格距较大：按比例缩放到与摩擦同量级
                }
            return { stateFr, stateTrans, maxDen };
        }
        function draftLandRoutes(roads) {
            const routes = [];
            for (const road of roads) {
                if (road.kind !== 'land' || road.needsRebuild)
                    continue;
                const cells = [];
                G.Creation.forEachRoadCell(road.pts, 1, (x, y) => {
                    const cell = y * W + (x % W + W) % W;
                    if (land[cell] && cells[cells.length - 1] !== cell)
                        cells.push(cell);
                });
                routes.push({ cells, imp: road.cls });
            }
            return routes;
        }
        function draftAccessibility(roads, cities) {
            const ports = cities.filter(c => c.type === 'port' || c.type === 'island-port' || c.type === 'lake-port')
                .map(c => Math.floor(c.y) * W + (Math.floor(c.x) % W + W) % W);
            return accessibility(draftLandRoutes(roads), ports);
        }
        // 自动划省早于全世界选城。两条入口共用同一套城址占用规则。
        const sitePixel = (x,y) => Math.floor(y)*FW+((Math.floor(x)%FW)+FW)%FW;
        const occupiedSites = new Set();
        let routeSurface;
        if (options.provinceDraft) {
            progress('人文 · 按现有国界和交通划省', 0.93);
            const draft = options.provinceDraft;
            for (const c of draft.cities) occupiedSites.add(sitePixel(c.x*2,c.y*2));
            routeSurface = G.NavigationOverland.surface(P, Hy);
            const access = draftAccessibility(draft.roads || [], draft.cities);
            const movement = administrativeCosts(access, draft.language);
            const seats = provinceSeatScores({ hab, pot, oceanCoast, order });
            const libraries = new Map((draft.cultures || []).map(c => [c.id, draftLibrary(c)]));
            const families = new Map((draft.languages || []).map(l => [l.id, l.culture]));
            for (const name of draft.usedNames || [])
                usedNames.add(name);
            return provincesWithin(draft, movement, access, [], seats, cell => draw(libraries.get(families.get(draft.language?.[cell])) || libraries.get(draft.culture?.[cell]) || LIBS[0], 'provinces'), seats);
        }
        // ================= 3. 文明发源地与范围 =================
        progress('人文 · 文明发源地', 0.88);
        const urbanPhysical = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            urbanPhysical[i] = domain[i] && eN[i] < 0.72 && slopeN[i] < 0.105 ? 1 : 0;
        const civScore = new Float32Array(N);
        for (let i = 0; i < N; i++)
            civScore[i] = domain[i] ? 0.5 * popRel[i] + 0.25 * pot[i] + 0.15 * hab[i] + 0.1 * (order[i] ? 1 : 0) + 0.04 * n2((i % W) * 0.2, ((i / W) | 0) * 0.2) : -Infinity;
        const buildable = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            buildable[i] = urbanPhysical[i] && founders[i] >= 0 && popRel[i] >= popFloor * 0.6 ? 1 : 0;
        let nBuild = 0;
        for (let i = 0; i < N; i++)
            nBuild += buildable[i];
        // 生境交界处减慢文明扩张。跨种族贸易和迁徙仍由独立的交通与人口模拟处理。
        if (speciesLibraries.length > 1)
            for (let i = 0; i < N; i++) {
                if (founders[i] < 0) continue;
                const west = i % W ? i - 1 : i + W - 1, north = i < W ? i : i - W;
                if (founders[west] >= 0 && founders[i] !== founders[west] || founders[north] >= 0 && founders[i] !== founders[north])
                    civFriction[i] *= 1.22;
            }
        const civOrder = byScore(buildable, civScore);
        let validCount = 0;
        for (let i = 0; i < N; i++)
            validCount += domain[i];
        // The agricultural field already includes soils, growing seasons and dependable irrigation.
        // Store these two distinct livelihoods once for culture origins, regional history and roads.
        const grazing = new Uint8Array(N), woodland = new Uint8Array(N);
        for (let i = 0; i < N; i++) {
            if (!domain[i]) continue;
            const b = biome[i], k = kop[i];
            const steppe = k === 5 || k === 6;
            const cover = b === 3 ? 1 : b === 9 ? 0.83 : b === 14 ? 0.72 :
                b === 12 ? 0.55 : steppe ? 0.9 : b === 6 ? 0.44 : b === 1 ? 0.22 :
                (b === 7 || b === 8) ? 0.17 : 0.05;
            const water = Math.max(smoothstep(50, 300, Pr[i]), 0.65 * irrigationReliability[i] / 255, lakeCoast[i] ? 0.64 : 0);
            const farm = smoothstep(0.29, 0.77, pot[i]);
            const gentle = 1 - 0.73 * smoothstep(0.05, 0.20, slopeN[i]);
            const forage = cover * (0.17 + 0.83 * water) * gentle * (1 - 0.78 * farm);
            grazing[i] = Math.round(255 * forage);
            const canopy = b === 2 ? 1 : b === 13 ? 0.88 : b === 4 || b === 5 || b === 11 ? 0.78 : b === 10 ? 0.59 : b === 14 ? 0.36 : 0;
            const market = density[i] / (density[i] + Math.max(0.01, meanDensity));
            const riverMarket = order[i] >= 3 ? 0.18 : 0;
            woodland[i] = Math.round(255 * canopy * (1 - 0.76 * farm) * (1 - 0.40 * market - riverMarket));
            if (canopyCover?.[i]) woodland[i] = Math.max(woodland[i], canopyCover[i]);
        }
        const pastureOf = i => grazing[i] / 255;
        function generateCultureOrigins() {
            const civTarget = Math.max(1, Math.min(cfg.cultures, nBuild));
            // 按陆块人口分配发源地配额（每个有足够人口的陆块至少一个）
            const compPop = new Float64Array(landComp.count + 1);
            for (let i = 0; i < N; i++)
                if (landComp[i])
                    compPop[landComp[i]] += weight[i];
            const candidateByComp = new Map();
            for (const i of civOrder) {
                const k = landComp[i];
                if (!candidateByComp.has(k))
                    candidateByComp.set(k, []);
                candidateByComp.get(k).push(i);
            }
            const compOrder = [...compPop.keys()].filter(k => k > 0 && compPop[k] > 0.004 && candidateByComp.has(k)).sort((a, b) => compPop[b] - compPop[a]);
            const compQuota = new Map();
            let left = civTarget;
            for (const k of compOrder)
                if (left > 0) {
                    compQuota.set(k, 1);
                    left--;
                }
            while (left > 0 && compOrder.length) {
                let best = compOrder[0], bv = -1;
                for (const k of compOrder) {
                    const v = compPop[k] / (compQuota.get(k) + 1);
                    if (v > bv) {
                        bv = v;
                        best = k;
                    }
                }
                compQuota.set(best, compQuota.get(best) + 1);
                left--;
            }
            const hearthCells = [], occH = [], placed = new Map(), exhausted = new Set();
            const minHD = Math.max(1, Math.sqrt(validCount / civTarget) * 0.45);
            for (const [k, qn] of compQuota) {
                const selected = spacedSelect(candidateByComp.get(k), qn, minHD, occH);
                hearthCells.push(...selected);
                placed.set(k, selected.length);
                if (selected.length < qn)
                    exhausted.add(k);
            }
            // 被间距限制占用不了的配额交给仍有候选的陆块，不产生无人区种子。
            while (hearthCells.length < civTarget) {
                let best = 0, bv = -1;
                for (const k of compOrder)
                    if (!exhausted.has(k)) {
                        const v = compPop[k] / ((placed.get(k) || 0) + 1);
                        if (v > bv) {
                            best = k;
                            bv = v;
                        }
                    }
                if (!best)
                    break;
                const selected = spacedSelect(candidateByComp.get(best), 1, minHD, occH);
                if (!selected.length) {
                    exhausted.add(best);
                    continue;
                }
                hearthCells.push(selected[0]);
                placed.set(best, (placed.get(best) || 0) + 1);
            }
        // 各聚居带先有种族，再形成文明。没有发源地的种族从自己的宜居格中选址。
        if (speciesLibraries.length > 1) {
            const represented = new Set(hearthCells.map(i => founders[i]));
            for (const cell of civOrder) {
                const s = founders[cell];
                if (s < 0 || represented.has(s)) continue;
                hearthCells.push(cell);
                represented.add(s);
                if (represented.size === speciesLibraries.length) break;
            }
        }
            const civSeeds = hearthCells.map((c, k) => ({ cell: c, strength: 0.88 + 0.2 * civScore[c], primary: true }));
            let CV = territory(civSeeds, { valid: domain, friction: civFriction, trans: phys });
            // 未被触及的有人口陆块：独立地方文化
            {
                const unreached = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    unreached[i] = domain[i] && !CV.labels[i] && founders[i] >= 0 && weight[i] > 0 ? 1 : 0;
                const comp = components(unreached), best = new Map();
                for (let i = 0; i < N; i++)
                    if (comp[i]) {
                        const b = best.get(comp[i]);
                        if (b === undefined || civScore[i] > civScore[b])
                            best.set(comp[i], i);
                    }
                const cpop = new Float64Array(comp.count + 1);
                for (let i = 0; i < N; i++)
                    if (comp[i])
                        cpop[comp[i]] += weight[i];
                let added = 0;
                let sizeC = new Int32Array(comp.count + 1);
                for (let i = 0; i < N; i++)
                    sizeC[comp[i]]++;
                for (const [k, cell] of best)
                    if (cpop[k] > 0.004 && sizeC[k] >= 60 && added < Math.max(2, Math.round(civTarget * 0.5))) {
                        civSeeds.push({ cell, strength: 0.8, primary: false });
                        added++;
                    }
                if (added)
                    CV = territory(civSeeds, { valid: domain, friction: civFriction, trans: phys });
            }
            // 草原游牧文明：发源地按人口与地力挑选，总落在农耕沃土上；而大片连续的草原（BS 半干旱草原、温带草原）
            // 历来自成一系——游牧民族是草原的主人。只有足够大的草原才会孕育游牧文明，荒漠（BW）不算草原。
            // 数量随草原规模而定，最多约为文明数的 1/7，不再因为“干旱”就把大片疆域判成游牧。
            let steppeMul = null;
            {
                const steppe = new Uint8Array(N);
                let nDom = 0;
                for (let i = 0; i < N; i++) {
                    if (!domain[i])
                        continue;
                    nDom++;
                    if (!newW[i] && eN[i] <= 0.38 && pastureOf(i) >= 0.65 && weight[i] > 0)
                        steppe[i] = 1;
                }
                const comp = components(steppe), size = new Int32Array(comp.count + 1), best = new Int32Array(comp.count + 1).fill(-1);
                for (let i = 0; i < N; i++) {
                    const k = comp[i];
                    if (!k)
                        continue;
                    size[k]++;
                }
                // 种子取草原腹地（离草原边缘远）里人口最多的格
                const inner = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    if (steppe[i]) {
                        let all = 1;
                        for (let d = 0; d < 8 && all; d++) {
                            const j = NB[i * 8 + d];
                            if (j >= 0 && !steppe[j])
                                all = 0;
                        }
                        inner[i] = all;
                    }
                for (let i = 0; i < N; i++) {
                    const k = comp[i];
                    if (!k || !inner[i])
                        continue;
                    if (best[k] < 0 || weight[i] > weight[best[k]])
                        best[k] = i;
                }
                const minSize = Math.max(30, nDom * 0.0045), maxN = Math.max(1, Math.round(civTarget / 7));
                const ks = [];
                for (let k = 1; k <= comp.count; k++)
                    if (size[k] >= minSize && best[k] >= 0)
                        ks.push(k);
                ks.sort((a, b) => size[b] - size[a]);
                const occ = civSeeds.map(sd => sd.cell);
                let added = 0;
                for (const k of ks) {
                    if (added >= maxN)
                        break;
                    const cand = [];
                    for (let i = 0; i < N; i++)
                        if (comp[i] === k && inner[i] && founders[i] >= 0)
                            cand.push(i);
                    cand.sort((p, q) => weight[q] - weight[p] || p - q);
                    const sp = spacedSelect(cand, 1, minHD * 0.8, occ);
                    if (!sp.length)
                        continue;
                    civSeeds.push({ cell: sp[0], strength: 0.85, primary: false, steppe: true });
                    added++;
                }
                if (added) {
                    steppeMul = new Float32Array(N);
                    for (let i = 0; i < N; i++) {
                        const v = pastureOf(i);
                        steppeMul[i] = v >= 0.5 ? 1.2 : v >= 0.2 ? 0.85 : biome[i] === 7 || biome[i] === 8 ? 0.7 : 0.55;
                    }
                    CV = territory(civSeeds, { valid: domain, friction: civFriction, trans: phys, steppeMul });
                }
            }
            return { civSeeds, CV };
        }
        // A draft's culture IDs are stable editor IDs. Convert its inhabited regions to
        // the native seed order and measure influence with the world's own travel costs.
        function readCultureOrigins(draft) {
            const rows = new Map(draft.cultures.map(c => [c.id, c])), best = new Map();
            for (let i = 0; i < N; i++) {
                const id = draft.layer[i];
                if (domain[i] && rows.has(id) && (!best.has(id) || civScore[i] > civScore[best.get(id)]))
                    best.set(id, i);
            }
            if (options.languageScope) {
                // Multiple authored civilizations can occupy distinct fine pixels of one
                // simulation cell. They each retain an origin even without a coarse majority.
                for (let f = 0; f < options.fineCultures.length; f++) {
                    const id = options.fineCultures[f];
                    if (!best.has(id) && rows.has(id) && P.elev[f] > 0 && !Hy.lake[f])
                        best.set(id, (Math.floor(f / FW) >> 1) * W + ((f % FW) >> 1));
                }
            }
            if (!best.size)
                return null;
            const civSeeds = [], ids = new Map();
            for (const row of rows.values()) {
                if (!best.has(row.id))
                    continue;
                let cell = best.get(row.id);
                if (row.origin) {
                    const at = Math.floor(row.origin[1]) * W + ((Math.floor(row.origin[0]) % W + W) % W);
                    if (domain[at] && draft.layer[at] === row.id)
                        cell = at;
                }
                civSeeds.push({ cell, primary: true, strength: Number.isFinite(civScore[cell]) ? 0.88 + 0.2 * civScore[cell] : 1, row });
                ids.set(row.id, civSeeds.length);
            }
            const owner = Int32Array.from(draft.layer, id => ids.get(id) || 0);
            const CV = territory(civSeeds.map((s, k) => ({ ...s, domain: k + 1 })), { valid: domain, friction: civFriction, trans: phys, owner });
            for (let i = 0; i < N; i++)
                if (owner[i] && (domain[i] || options.languageScope?.has(draft.layer[i])))
                    CV.labels[i] = owner[i];
            return { civSeeds, CV };
        }
        const { civSeeds, CV } = (options.draftCultures && readCultureOrigins(options.draftCultures)) || generateCultureOrigins();
        // 远离大陆的岛屿：经海路由最近的有人陆地传播（沿岸与跨海航行），使群岛也有文化、语言与宗教归属。
        // 跨海代价 1.6 倍于陆路，最远约 1500 km；更远的孤岛仍保持无人。
        function fillIslands(T) {
            const lab = T.labels, cost = T.cost, dist = new Float32Array(N).fill(Infinity), carry = new Int32Array(N), cc = new Float64Array(N), hp = new Heap(N), maxD = 1500 / cellKm;
            for (let i = 0; i < N; i++)
                if (lab[i] > 0) {
                    dist[i] = 0;
                    carry[i] = lab[i];
                    cc[i] = isFinite(cost[i]) ? cost[i] : 0;
                    hp.push(i, 0);
                }
            while (hp.n) {
                const i = hp.pop(), d = dist[i];
                for (let k = 0; k < 8; k++) {
                    const j = NB[i * 8 + k];
                    if (j < 0 || ice[j] || lab[j] > 0)
                        continue;
                    const step = DL[k] * (land[j] ? 1 : 1.6), nd = d + step;
                    if (nd > maxD || nd >= dist[j])
                        continue;
                    dist[j] = nd;
                    carry[j] = carry[i];
                    cc[j] = cc[i] + step * 2.2;
                    hp.push(j, nd);
                }
            }
            let n = 0;
            for (let i = 0; i < N; i++)
                if (domain[i] && !lab[i] && carry[i] > 0) {
                    lab[i] = carry[i];
                    cost[i] = cc[i];
                    n++;
                }
            return n;
        }
        fillIslands(CV);
        const civ = CV.labels; // 1..nCiv
        const nCiv = civSeeds.length;
        const influence = new Uint8Array(N);
        {
            const byCiv = Array.from({ length: nCiv + 1 }, () => []);
            for (let i = 0; i < N; i++)
                if (civ[i] && Number.isFinite(CV.cost[i]))
                    byCiv[civ[i]].push(CV.cost[i]);
            const qs = byCiv.map(a => { a.sort((x, y) => x - y); return [a[Math.floor(a.length * 0.34)] || 0, a[Math.floor(a.length * 0.72)] || 0]; });
            for (let i = 0; i < N; i++)
                if (civ[i])
                    influence[i] = CV.cost[i] <= qs[civ[i]][0] ? 3 : CV.cost[i] <= qs[civ[i]][1] ? 2 : 1;
        }
        // 生计类型：看文明的整片疆域里“人住在哪里”。草原（BS、温带草原）是牧场；荒漠（BW）只算很小的放牧价值——
        // 荒漠里的人口集中在河谷与绿洲，以灌溉农业为生（古埃及式），不能因为疆域大半是沙漠就判成游牧。
        // 按人口（承载）加权为主、面积为辅；大河沿岸与良田不计为牧场。
        const aridShare = new Float64Array(nCiv + 1);
        {
            const n = new Float64Array(nCiv + 1), pw = new Float64Array(nCiv + 1), ps = new Float64Array(nCiv + 1), wsum = new Float64Array(nCiv + 1);
            for (let i = 0; i < N; i++) {
                const k = civ[i];
                if (!k || !land[i])
                    continue;
                const v = pastureOf(i);
                n[k]++;
                ps[k] += v;
                pw[k] += v * weight[i];
                wsum[k] += weight[i];
            }
            for (let k = 1; k <= nCiv; k++)
                aridShare[k] = n[k] ? 0.65 * (wsum[k] > 0 ? pw[k] / wsum[k] : 0) + 0.35 * ps[k] / n[k] : 0;
        }
        const subsistence = civSeeds.map((s, k) => {
            if (s.row?.subsistence)
                return s.row.subsistence;
            const c = s.cell, b = biome[c];
            if (newW[c])
                return 'new-world';
            if (eN[c] > 0.38)
                return 'highland';
            if (s.steppe || aridShare[k + 1] >= 0.5 || (aridShare[k + 1] >= 0.32 && (kop[c] === 5 || kop[c] === 6 || b === 3) && !order[c] && pot[c] < 0.35))
                return 'pastoral'; // 人口以草原牧场为主，或起源于贫瘠且无河的草原
            if (oceanCoast[c] || dCoast[c] <= 2)
                return pot[c] > 0.45 ? 'agrarian' : 'maritime';
            if (woodland[c] >= 140 || pot[c] < 0.25)
                return 'tribal';
            return 'agrarian';
        });
        const libFor = (() => {
            const usedLib = new Set();
            return (cat) => {
                let pool = LIBS.filter(l => l.cat === cat && !usedLib.has(l.id));
                if (!pool.length)
                    pool = LIBS.filter(l => l.cat === cat);
                if (!pool.length)
                    pool = LIBS.filter(l => !usedLib.has(l.id) && l.cat !== 'new-world');
                if (!pool.length)
                    pool = LIBS.filter(l => l.cat !== 'new-world');
                if (!pool.length)
                    pool = LIBS;
                const l = pool[Math.floor(nr() * pool.length)];
                usedLib.add(l.id);
                return l;
            };
        })();
        const civLib = civSeeds.map((s, k) => s.row ? draftLibrary(s.row) : libFor(subsistence[k]));
        const libAt = cell => (siteLanguage && langLib[language[cell] - 1]) || civLib[civ[cell] - 1] || langLib[language?.[cell] - 1] || LIBS[0];
        const shortDraw = (lib, key, max) => G.NameGen.shortDraw(draw, lib, key, max);
        function cultureRows() {
            return civSeeds.map((s, k) => {
                const lib = civLib[k];
                const row = s.row ? { ...s.row, creation: s.row.id } : {
                    name: shortDraw(lib, 'states', 4) + '文明', style: lib.label,
                    subsistence: subsistence[k], primary: s.primary,
                    species: speciesLibraries[founders[s.cell]].id
                };
                G.HumanRules.cultureSpecies(speciesLibraries, row);
                return { ...row, library: lib.label, libraryId: lib.id };
            });
        }
        function languageRows() {
            const used = new Set(options.languageUsedNames), pools = new Map();
            return langSeeds.map((s, k) => {
                let name = s.row?.name;
                if (!name && options.languageScope) {
                    const id = civSeeds[langFamily[k] - 1].row.id;
                    if (!pools.has(id)) {
                        const rnd = mulberry32(cfg.seed ^ Math.imul(id, 7919));
                        pools.set(id, { rnd, draw: G.NameGen.drawer(used, rnd) });
                    }
                    const pool = pools.get(id);
                    name = G.NameGen.languageName(langLib[k], pool.draw, used, pool.rnd);
                }
                name ||= shortDraw(langLib[k], 'regions', 4) + '语';
                return { ...(s.row && { creation: s.row.id }), name, family: langFamily[k] - 1, culture: langFamily[k] - 1 };
            });
        }
        function religionRows() {
            // 宗教：从所选宗教库生成；按发源地文明的生计大类与写实 / 架空风格匹配库，尽量不重复
            const RLIBS = G.ReligionLibrary.selected(cfg), usedR = new Map();
            return relSeeds.map((s, k) => {
                const lib = libAt(s.cell), cat = civ[s.cell] > 0 ? subsistence[civ[s.cell] - 1] : lib.cat, fantasy = lib.mode === 'fantasy';
                const score = rl => (rl.cats && rl.cats.includes(cat) ? 2 : 0) + ((rl.mode === 'fantasy') === fantasy ? 1.5 : 0) - 2.5 * (usedR.get(rl.id) || 0) + nr() * 0.8;
                let rl = null, bs = -1e9;
                for (const x of RLIBS) {
                    const v = score(x);
                    if (v > bs) {
                        bs = v;
                        rl = x;
                    }
                }
                if (!rl)
                    return { name: shortDraw(lib, 'regions', 3) + '教', type: 'polytheist', spread: 'missionary' };
                const nUsed = usedR.get(rl.id) || 0;
                usedR.set(rl.id, nUsed + 1);
                const name = G.ReligionLibrary.nameFor(rl, usedNames, nUsed, () => shortDraw(lib, 'regions', 3), nr);
                usedNames.add(name);
                const col = rl.color ? rl.color.map((v, i) => Math.max(0, Math.min(255, Math.round(v + (nUsed ? (i === nUsed % 3 ? 38 : -14) * Math.min(2, nUsed) : 0))))) : null;
                return { name, ...G.ReligionLibrary.attributes(rl, rl.type, nUsed + k), color: col };
            });
        }
        const theme = options.theme;
        const asLayer = (field) => Int16Array.from(field, (v, i) => domain[i] ? v - 1 : -1);
        if (theme === 'culture')
            return { W, H, land, culture: asLayer(civ), cultures: cultureRows() };
        // ================= 4. 语言（跨文明接触，不设硬边界） =================
        const langSeeds = [], langFamily = [];
        let langTrans;
        function languageTransitions() {
            if (!langTrans) {
                langTrans = new Float32Array(phys.length);
                for (let k = 0; k < phys.length; k++)
                    langTrans[k] = phys[k] * 0.8;
            }
            return langTrans;
        }
        // The site coverage audit reads native 1-based district labels and their origins.
        function siteDistricts(draft) {
            if (!draft)
                return null;
            const index = new Map(draft.rows.map((row, k) => [row.id, k + 1]));
            const labels = new Int32Array(N), origins = new Int32Array(index.size).fill(-1);
            for (let i = 0; i < N; i++) {
                const id = index.get(draft.layer[i]);
                if (!id || !domain[i])
                    continue;
                labels[i] = id;
                const old = origins[id - 1];
                if (old < 0 || civScore[i] > civScore[old])
                    origins[id - 1] = i;
            }
            const ids = new Int32Array(index.size + 1), seeds = [];
            for (let k = 0; k < origins.length; k++) {
                let cell = origins[k];
                if (cell < 0)
                    continue;
                const origin = draft.rows[k].origin;
                if (origin) {
                    const at = Math.floor(origin[1]) * W + (Math.floor(origin[0]) % W + W) % W;
                    if (labels[at] === k + 1)
                        cell = at;
                }
                ids[k + 1] = seeds.length + 1;
                seeds.push({ cell, strength: 1, row: draft.rows[k] });
            }
            if (!seeds.length)
                return null;
            for (let i = 0; i < N; i++)
                labels[i] = ids[labels[i]];
            return { labels, seeds };
        }
        let LG, language;
        const siteLanguage = !options.suitabilityOnly && siteDistricts(options.siteRegions?.language);
        if (siteLanguage) {
            language = siteLanguage.labels;
            const families = new Map(civSeeds.filter(s => s.row).map(s => [s.row.id, civ[s.cell]]));
            for (const seed of siteLanguage.seeds) {
                langSeeds.push(seed);
                langFamily.push(families.get(seed.row.culture) || civ[seed.cell]);
            }
            if (!theme && !options.citiesOnly && !options.transportKinds) {
                LG = territory(langSeeds.map((s, k) => ({ ...s, domain: k + 1 })), { valid: domain, friction: civFriction, trans: languageTransitions(), owner: language });
            }
        }
        else if (theme !== 'religion' && !options.transportKinds && !options.suitabilityOnly) {
            progress('人文 · 语言', 0.885);
            const langTarget = Math.max(civSeeds.filter(s => s.primary).length, cfg.languages);
            {
                const cnt = new Float64Array(nCiv + 1);
                for (let i = 0; i < N; i++)
                    if (civ[i] && buildable[i])
                        cnt[civ[i]]++;
                const totalC = cnt.reduce((a, b) => a + b, 0) || 1;
                const quotas = [];
                let sum = 0;
                for (let c = 1; c <= nCiv; c++) {
                    const qv = Math.max(1, Math.floor(langTarget * cnt[c] / totalC));
                    quotas[c] = civSeeds[c - 1].primary ? qv : 1;
                    sum += quotas[c];
                }
                const big = [];
                for (let c = 1; c <= nCiv; c++)
                    if (civSeeds[c - 1].primary && cnt[c] > 50)
                        big.push(c);
                big.sort((a, b) => cnt[b] - cnt[a]);
                for (let guard = 0; sum < langTarget && big.length && guard < 1000; guard++) {
                    const c = big[guard % big.length];
                    quotas[c]++;
                    sum++;
                }
                for (let c = 1; c <= nCiv; c++) {
                    if (options.languageScope && !options.languageScope.has(civSeeds[c - 1].row?.id))
                        continue;
                    if (options.languageCount != null)
                        quotas[c] = options.languageCount;
                    const cand = civOrder.filter(i => civ[i] === c);
                    if (!cand.length)
                        cand.push(civSeeds[c - 1].cell);
                    const occ = [civSeeds[c - 1].cell];
                    const chosen = [civSeeds[c - 1].cell].concat(spacedSelect(cand, quotas[c] - 1, Math.max(2, Math.sqrt(cnt[c] / Math.max(1, quotas[c])) * 0.6), occ.slice()));
                    for (const s of chosen) {
                        langSeeds.push({ cell: s, strength: Number.isFinite(civScore[s]) ? 0.9 + 0.2 * civScore[s] : 1, domain: c });
                        langFamily.push(c);
                    }
                }
            }
            const scoped = !!options.languageScope;
            const valid = scoped ? Uint8Array.from(domain, (v, i) => Number(v && options.draftCultures.layer[i] >= 0)) : domain;
            LG = territory(langSeeds, { valid, friction: civFriction, trans: languageTransitions(), owner: scoped ? civ : null });
            if (!scoped)
                fillIslands(LG);
            language = LG.labels;
        }
        const langLib = langSeeds.map((s, k) => civLib[langFamily[k] - 1] || LIBS[0]); // 同一文明下的各语言共用该文明的文化库：命名风格在文明内部一致
        if (theme === 'language') {
            const base = { W, H, land, language: asLayer(language), languages: languageRows(), culture: asLayer(civ), cultures: cultureRows() };
            const result = base;
            if (!options.languageScope)
                return result;
            const byId = new Map(result.cultures.map((c, k) => [c.creation, k])), members = Array.from({ length: civSeeds.length }, () => []);
            for (let k = 0; k < langSeeds.length; k++)
                members[langFamily[k] - 1].push(k);
            result.cultureF = new Int16Array(P.elev.length).fill(-1);
            result.languageF = new Int16Array(P.elev.length).fill(-1);
            for (let f = 0; f < P.elev.length; f++) {
                if (P.elev[f] <= 0 || Hy.lake[f])
                    continue;
                const id = options.fineCultures[f], family = byId.get(id);
                if (family == null)
                    continue;
                result.cultureF[f] = family;
                if (!options.languageScope.has(id))
                    continue;
                const i = (Math.floor(f / FW) >> 1) * W + ((f % FW) >> 1), branch = language[i] - 1;
                if (options.draftCultures.layer[i] === id && branch >= 0 && langFamily[branch] === family + 1)
                    result.languageF[f] = branch;
                else {
                    let best = Infinity;
                    for (const k of members[family]) {
                        const dist = gdist(i, langSeeds[k].cell);
                        if (dist < best) {
                            best = dist;
                            result.languageF[f] = k;
                        }
                    }
                }
            }
            return result;
        }
        // ================= 5. 自然通道与建城条件 =================
        progress('人文 · 山口与沿岸选址', 0.89);
        const broad = boxBlur(eN, 3);
        function boxBlur(a, r) { const out = new Float32Array(N), tmp = new Float32Array(N); for (let y = 0; y < H; y++) {
            let s = 0;
            for (let k = -r; k <= r; k++)
                s += a[y * W + ((k + W) % W)];
            for (let x = 0; x < W; x++) {
                tmp[y * W + x] = s / (2 * r + 1);
                s += a[y * W + ((x + r + 1) % W)] - a[y * W + ((x - r + W) % W)];
            }
        } for (let x = 0; x < W; x++)
            for (let y = 0; y < H; y++) {
                let s = 0, n = 0;
                for (let k = -r; k <= r; k++) {
                    const yy = y + k;
                    if (yy < 0 || yy >= H)
                        continue;
                    s += tmp[yy * W + x];
                    n++;
                }
                out[y * W + x] = s / n;
            } return out; }
        // 过河：进入/离开 2 级以上河流格时的桥梁代价
        const crossCost = (i, j) => { const a = order[i], b = order[j]; if (a === b)
            return 0; const m = Math.max(a, b); return m >= 4 ? 7 : m >= 3 ? 4 : m >= 2 ? 1.6 : 0.4; };
        // 成本空间 Voronoi 路网：一次多源 Dijkstra，邻接即候选边
        function buildNetwork(nodes, level, opts = {}) {
            const label = new Int32Array(N).fill(-1), dist = new Float64Array(N).fill(Infinity), pred = new Int32Array(N).fill(-1);
            const hp = new Heap(N);
            const discount = opts.discount || null;
            nodes.forEach((nd, k) => { if (dist[nd.cell] === 0) {
                nd.alias = label[nd.cell];
                return;
            } label[nd.cell] = k; dist[nd.cell] = 0; hp.push(nd.cell, 0); });
            const ec = (i, j, d) => (0.5 * (roadFr[i] + roadFr[j]) * (discount ? (1 - 0.45 * Math.max(discount[i], discount[j])) : 1) + crossCost(i, j) + Math.abs(e[j] - e[i]) / 160) * DL[d] * (d === 1 || d === 6 ? 1 : cosL[(i / W) | 0] * 0.5 + 0.5); // 爬升代价：道路走河谷与山口，不直翻山体
            while (hp.n) {
                const i = hp.pop(), c = hp.top;
                if (c !== dist[i])
                    continue;
                for (let d = 0; d < 8; d++) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || roadFr[j] === Infinity)
                        continue;
                    const nc = c + ec(i, j, d);
                    if (nc < dist[j]) {
                        dist[j] = nc;
                        label[j] = label[i];
                        pred[j] = i;
                        hp.push(j, nc);
                    }
                }
            }
            const best = new Map();
            for (let i = 0; i < N; i++) {
                const a = label[i];
                if (a < 0)
                    continue;
                for (const d of [2, 4, 6, 7]) {
                    const j = NB[i * 8 + d];
                    if (j < 0)
                        continue;
                    const b = label[j];
                    if (b < 0 || b === a)
                        continue;
                    const c = dist[i] + dist[j] + ec(i, j, d);
                    const key = a < b ? a * 65536 + b : b * 65536 + a;
                    const o = best.get(key);
                    if (!o || c < o[0])
                        best.set(key, a < b ? [c, i, j] : [c, j, i]);
                }
            }
            const edges = [...best.entries()].map(([key, [c, i, j]]) => ({ a: Math.floor(key / 65536), b: key % 65536, c, i, j }));
            edges.sort((p, q2) => p.c - q2.c);
            // Regional markets justify alternate roads. Sparse hinterlands retain a physical backbone.
            const k = ROAD_NEIGHBORS[level], keep = new Set();
            const market = nodes.map(node => {
                const i = node.cell, city = node.s;
                const people = density[i] / (density[i] + Math.max(0.01, meanDensity));
                const urban = !city ? 0 : city.tier === 'metropolis' ? 1 : city.tier === 'city' ? 0.8 : 0.35;
                const clearing = 1 - 0.52 * woodland[i] / 255 - 0.20 * wetStress[i] / 255;
                return (0.54 * people + 0.30 * pot[i] + 0.16 * urban) * clearing;
            });
            const inc = Array.from({ length: nodes.length }, () => []);
            edges.forEach((edge, index) => {
                inc[edge.a].push(index);
                inc[edge.b].push(index);
            });
            for (let n = 0; n < nodes.length; n++) {
                const score = index => {
                    const edge = edges[index], other = edge.a === n ? edge.b : edge.a;
                    return edge.c / (0.72 + 0.78 * market[other]);
                };
                inc[n].sort((a, b) => score(a) - score(b) || a - b);
                const count = Math.max(1, Math.round(k - 1.55 + 3.1 * market[n]));
                for (const index of inc[n].slice(0, count)) keep.add(index);
            }
            const parent = nodes.map((_, i) => i);
            const find = x => { while (parent[x] !== x) {
                parent[x] = parent[parent[x]];
                x = parent[x];
            } return x; };
            for (const idx of keep) {
                const ed = edges[idx];
                parent[find(ed.a)] = find(ed.b);
            }
            edges.forEach((ed, idx) => { if (keep.has(idx))
                return; const ra = find(ed.a), rb = find(ed.b); if (ra !== rb) {
                parent[ra] = rb;
                keep.add(idx);
            } });
            const out = [];
            for (const idx of keep) {
                const ed = edges[idx];
                const pa = [];
                let x = ed.i;
                while (x >= 0) {
                    pa.push(x);
                    x = pred[x];
                }
                const pb = [];
                x = ed.j;
                while (x >= 0) {
                    pb.push(x);
                    x = pred[x];
                }
                out.push({ a: ed.a, b: ed.b, cost: ed.c, cells: pa.reverse().concat(pb) });
            }
            return { routes: out, label, dist, component: nodes.map((_, i) => find(i)) };
        }
        // 机会节点：发源地、海岸登陆点、河流汇口、山口、资源点
        const anchors = [];
        {
            const occ = [];
            const add = (c, kind, s) => { anchors.push({ cell: c, kind, score: s }); occ.push(c); };
            civSeeds.forEach(s => { if (s.primary)
                add(s.cell, 'hearth', s.strength); });
            const count = Math.max(4, Math.min(96, 2 * civSeeds.filter(s => s.primary).length)), spacing = Math.max(3, Math.min(W, H) / 36);
            const sel = (kind, mask, score, quota) => spacedSelect(byScore(mask, score), quota, spacing, occ.slice()).forEach(c => add(c, kind, score[c]));
            const shelter = boxBlur(Float32Array.from(domain), 2);
            const s1 = new Float32Array(N);
            for (let i = 0; i < N; i++)
                s1[i] = pot[i] + 0.6 * shelter[i];
            sel('coastal-landing', Uint8Array.from(oceanCoast, (v, i) => v && domain[i] ? 1 : 0), s1, count);
            const s2 = new Float32Array(N);
            for (let i = 0; i < N; i++)
                s2[i] = pot[i] + order[i] / 8;
            sel('river-junction', Uint8Array.from(incoming, (v, i) => v >= 2 && order[i] && domain[i] ? 1 : 0), s2, count >> 1);
            const saddle = new Uint8Array(N), s3 = new Float32Array(N);
            for (let y = 2; y < H - 2; y++)
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (!domain[i] || eN[i] < 0.15)
                        continue;
                    const nn = broad[i - 2 * W], ss = broad[i + 2 * W], ee = broad[y * W + (x + 2) % W], ww = broad[y * W + (x - 2 + W) % W], b = broad[i];
                    const ns = Math.min(nn, ss) - b, ew = Math.min(ee, ww) - b;
                    if ((ns > 0 && Math.max(ee, ww) < b) || (ew > 0 && Math.max(nn, ss) < b)) {
                        saddle[i] = 1;
                        s3[i] = Math.max(ns, ew) + pot[i] * 0.1;
                    }
                }
            sel('pass', saddle, s3, count >> 1);
            const maxima = new Uint8Array(N);
            for (let i = 0; i < N; i++) {
                if (!domain[i] || pot[i] < 0.55)
                    continue;
                let m = true;
                for (let d = 0; d < 8 && m; d++) {
                    const j = NB[i * 8 + d];
                    if (j >= 0 && pot[j] > pot[i])
                        m = false;
                }
                maxima[i] = m ? 1 : 0;
            }
            sel('resource', maxima, pot, count);
        }
        // Before cities exist, accessibility comes from natural gateways and confluences.
        const gateways = new Uint8Array(N);
        for (const a of anchors)
            if (a.kind !== 'resource')
                gateways[a.cell] = 1;
        const access = proximity(gateways, Math.max(3, Math.round(Math.min(W, H) / 64)));
        const inRouteCulture = options.routeCulture == null ? null : i => options.fineCultures[i] === options.routeCulture;
        const roadFr = options.citiesOnly || theme === 'religion' ? null : new Float32Array(N);
        if (roadFr) {
            const riverCorr = proximity(order, 2);
            for (let i = 0; i < N; i++) {
                if (!domain[i] || eN[i] > 0.88) {
                    roadFr[i] = Infinity;
                    continue;
                }
                if (inRouteCulture) {
                    const p = Math.floor(i / W) * 2 * FW + (i % W) * 2;
                    if (!(inRouteCulture(p) || inRouteCulture(p + 1) || inRouteCulture(p + FW) || inRouteCulture(p + FW + 1))) {
                        roadFr[i] = Infinity;
                        continue;
                    }
                }
                const h = eN[i];
                const pull = density[i] / (density[i] + Math.max(0.01, meanDensity));
                const marsh = wetStress[i] / 255 * (1 - smoothstep(0.01, 0.055, slopeN[i]));
                const upkeep = 0.65 * woodland[i] / 255 + 0.70 * marsh + 0.45 * (1 - pull);
                roadFr[i] = Math.max(0.72, 1 + upkeep - 0.60 * pull + 12 * clamp(h - 0.25, 0, 0.75) + 60 * Math.pow(clamp(h - 0.42, 0, 0.58), 2) + 76 * slopeN[i] * 0.45 + 30 * clamp(h - broad[i], 0, 1) + 1.6 * (1 - pot[i]) - 0.48 * riverCorr[i] - 0.42 * clamp(order[i] / 3, 0, 1)) * siting.roads[i];
            }
        }
        if (theme !== 'religion')
            routeSurface = G.NavigationOverland.surface(P, Hy, inRouteCulture);
        function locatedCities(cities, scores) {
            const sites = [];
            for (const c of cities) {
                const cell = Math.floor(c.y) * W + ((Math.floor(c.x) % W) + W) % W;
                const type = c.type ?? (oceanCoast[cell] ? 'port' : lakeCoast[cell] ? 'lake-port' : order[cell] || [1, 3, 4, 6].some(d => order[NB[cell * 8 + d]]) ? 'river-city' : 'market');
                sites.push({ cell, score: Math.max(0.01, scores?.[cell] || 0.3), type,
                    tier: c.size === 'metropolis' ? 'metropolis' : c.size === 'town' ? 'town' : 'city',
                    role: 'urban', creation: c.id, name: c.name, pop: c.pop, existing: c.existing ?? (Number.isInteger(c.sourceIndex) || Number.isInteger(c.sourceCreation)), editX: c.x * 2, editY: c.y * 2,
                    fx: c.x * 2, fy: c.y * 2, fcell: Math.floor(c.y * 2) * FW + Math.floor(c.x * 2), coastalTrue: !!oceanCoast[cell] });
            }
            return sites;
        }
        function accessibility(routes, ports) {
            const corr = new Float32Array(N);
            for (const r of routes) {
                const v = r.imp === 'trunk' ? 0.86 : r.imp === 'regional' ? 0.68 : 0.46;
                for (const c of r.cells)
                    if (corr[c] < v)
                        corr[c] = v;
            }
            for (const p of ports)
                corr[p] = Math.max(corr[p], 0.7);
            for (let pass = 0; pass < 3; pass++) {
                const nx = Float32Array.from(corr);
                for (let i = 0; i < N; i++) {
                    let m = corr[i];
                    for (const d of [1, 3, 4, 6]) {
                        const j = NB[i * 8 + d];
                        if (j >= 0 && corr[j] * 0.8 > m)
                            m = corr[j] * 0.8;
                    }
                    nx[i] = m;
                }
                corr.set(nx);
            }
            return corr;
        }
        if (options.transportKinds) {
            const sites = locatedCities(options.transportCities).filter(s => !inRouteCulture || inRouteCulture(s.fcell));
            const network = transportNetwork(sites, options.transportKinds.includes('land'), options.transportKinds.includes('water'));
            const routes = refineTransport(sites, network, sites, [], null);
            if (options.transportKinds.includes('land')) {
                const cities = sites.map(s=>({ x:s.fx, y:s.fy, tier:s.tier }));
                for (const r of connectRoads(P, Hy, cities, routes.roadRecords, routeSurface)) {
                    routes.roadRecords.push({...r, a:sites[r.sa].cell, b:sites[r.sb].cell, cells:[]});
                    routes.roadOut[r.imp].push(...r.lines);
                }
            }
            return { cities: sites, roads: routes.roadOut, hist: { roads: routes.roadRecords, seaLanes: routes.seaLanes } };
        }
        // ================= 6. 信仰 =================
        const siteReligion = siteDistricts(options.siteRegions?.religion);
        let RG, religionRaw, relSeeds;
        if (siteReligion) {
            religionRaw = siteReligion.labels;
            relSeeds = siteReligion.seeds;
        }
        else {
            progress(options.suitabilityOnly ? '人文 · 圣地选址' : '人文 · 信仰', 0.895);
            const relTarget = Math.max(1, cfg.religions);
            const relCand = byScore(buildable, Float32Array.from(civScore, (v, i) => v + 0.3 * access[i] + (influence[i] === 3 ? 0.2 : 0)));
            relSeeds = spacedSelect(relCand, relTarget, Math.max(4, Math.sqrt(validCount / relTarget) * 0.55), []).map(c => ({ cell: c, strength: 1 }));
            if (!options.suitabilityOnly) {
                const relValid = new Uint8Array(N), relFr = new Float32Array(N);
                for (let i = 0; i < N; i++) {
                    if (domain[i]) {
                        relValid[i] = 1;
                        relFr[i] = civFriction[i] * (1 - 0.5 * access[i]);
                    }
                    else if (sea[i] && dCoast[i] <= 4 && !seaIce[i]) {
                        relValid[i] = 1;
                        relFr[i] = 3.2;
                    }
                }
                RG = territory(relSeeds, { valid: relValid, friction: relFr, trans: languageTransitions() });
                fillIslands(RG);
                religionRaw = RG.labels;
            }
        }
        if (theme === 'religion')
            return { W, H, land, religion: asLayer(religionRaw), religions: religionRows() };
        // 精细城市坐标映射到原有人文交通网格，保留城市自身位置。
        function anchorCity(c, usedCells) {
            const x = ((Math.floor(c.x) % W) + W) % W, y = Math.max(0, Math.min(H - 1, Math.floor(c.y)));
            const fx = ((Math.floor(c.x * 2) % FW) + FW) % FW, fy = Math.max(0, Math.min(P.H - 1, Math.floor(c.y * 2))), fi = fy * FW + fx;
            if ((P.elev[fi] <= 0 || Hy.lake[fi]) && !c.existing)
                throw Error('城市「' + (c.name || '未命名') + '」位于水面或湖泊，请先移到陆地');
            // 港口可能贴着细海岸而落在粗网格的水侧；同格也可能有多座城市。
            // 仅为原交通网络找到邻近可用的粗网格锚点，精细寻路端点仍是玩家的原始坐标。
            let cell = -1, best = Infinity;
            for (let dy = -3; dy <= 3; dy++)
                for (let dx = -3; dx <= 3; dx++) {
                    const yy = y + dy;
                    if (yy < 0 || yy >= H)
                        continue;
                    const xx = (x + dx + W) % W, j = yy * W + xx;
                    if (!land[j] || !isFinite(roadFr[j]) || usedCells.has(j))
                        continue;
                    const distance = (xx + 0.5 - c.x + (x + dx < 0 ? -W : x + dx >= W ? W : 0)) ** 2 + (yy + 0.5 - c.y) ** 2;
                    if (distance < best && routeSurface.segment(c.x * 2, c.y * 2, xx * 2 + 1, yy * 2 + 1, 0)) {
                        best = distance;
                        cell = j;
                    }
                }
            if (cell >= 0)
                usedCells.add(cell);
            return cell;
        }
        // ================= 7. 城市选址（配额 + 缺口审计） =================
        progress(options.transportCities ? '人文 · 读取现有城址' : '人文 · 城市选址', 0.9);
        const streams = Uint8Array.from(order, v => v > 0 ? 1 : 0), major = Uint8Array.from(order, v => v >= 2 ? 1 : 0);
        const sc = Math.min(W, H);
        const riverAccess = proximity(streams, Math.max(2, Math.min(12, Math.round(sc / 96)))), majorAccess = proximity(major, Math.max(2, Math.min(10, Math.round(sc / 110))));
        const lakeAccess = proximity(lake, Math.max(1, Math.min(5, Math.round(sc / 180))));
        const confluence = proximity(Uint8Array.from(incoming, (v, i) => v >= 2 && order[i] ? 1 : 0), Math.max(2, Math.min(8, Math.round(sc / 144))));
        const groundwater = new Float32Array(N);
        {
            let ref = 1;
            const qs = [];
            for (let i = 0; i < N; i++)
                if (domain[i] && q[i] > 0)
                    qs.push(q[i]);
            qs.sort((a, b) => a - b);
            ref = Math.max(1, qs[Math.floor(qs.length * 0.96)] || 1);
            for (let i = 0; i < N; i++)
                if (domain[i])
                    groundwater[i] = clamp(Math.log1p(q[i]) / Math.log1p(ref), 0, 1) * (0.52 + 0.48 * smoothstep(150, 900, Pr[i]));
        }
        const fresh = new Float32Array(N);
        for (let i = 0; i < N; i++)
            fresh[i] = domain[i] ? Math.max(riverAccess[i], lakeAccess[i], groundwater[i]) : 0;
        const riverBank = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            if (domain[i] && (order[i] || [1, 3, 4, 6].some(d => { const j = NB[i * 8 + d]; return j >= 0 && order[j]; })))
                riverBank[i] = 1;
        const riverCorridor = Uint8Array.from(majorAccess, (v, i) => v > 0 && domain[i] ? 1 : 0);
        const sacred = new Uint8Array(N);
        relSeeds.forEach(s => sacred[s.cell] = 1);
        const junction = new Uint8Array(N), landing = new Uint8Array(N);
        for (const a of anchors) {
            if (a.kind === 'river-junction' || a.kind === 'pass')
                junction[a.cell] = 1;
            if (a.kind === 'coastal-landing')
                landing[a.cell] = 1;
        }
        const ir = Math.max(2, Math.min(12, Math.round(sc / 96)));
        const pSacred = proximity(sacred, ir), pJunction = proximity(junction, ir), pLanding = proximity(landing, ir);
        const layout = new Float32Array(N);
        {
            const lr = mulberry32(cfg.seed + 77);
            for (let i = 0; i < N; i++)
                layout[i] = lr() * 2 - 1;
            const b = boxBlur(layout, 2);
            let m = 0;
            for (let i = 0; i < N; i++)
                m = Math.max(m, Math.abs(b[i]));
            for (let i = 0; i < N; i++)
                layout[i] = b[i] / (m || 1);
        }
        const siteScore = new Float32Array(N);
        if (options.M) G.MagicCivil.attract(options.M, W, H, siting.towns);
        for (let i = 0; i < N; i++) {
            if (!domain[i] || !civ[i] || (options.siteCulture != null && options.draftCultures.layer[i] !== options.siteCulture)) {
                siteScore[i] = -Infinity;
                continue;
            }
            const riverScore = 0.58 * riverAccess[i] + 0.42 * majorAccess[i];
            const dryNeed = clamp((0.16 - annualN[i]) / 0.16, 0, 1);
            const terrainPen = 0.62 * clamp(slopeN[i] / 0.06, 0, 1) + 0.38 * clamp((eN[i] - 0.48) / 0.3, 0, 1);
            const human = 0.16 * access[i] + 0.05 * influence[i] / 3 + 0.08 * pSacred[i] + 0.07 * pJunction[i] + 0.04 * pLanding[i];
            siteScore[i] = 0.4 * popRel[i] + 0.15 * pot[i] + 0.14 * hab[i] + 0.1 * fresh[i] + 0.03 * riverScore + 0.03 * confluence[i] + 0.05 * oceanCoast[i] + 0.06 * lakeCoast[i] + 0.1 * hab[i]
                - 0.18 * dryNeed * (1 - fresh[i]) - 0.22 * terrainPen + human + 0.035 * layout[i] + siting.towns[i];
        }
        const watered = (i) => (oceanCoast[i] || lakeCoast[i] || fresh[i] >= 0.26) && popRel[i] >= popFloor * 0.45;
        const urbanValid = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            urbanValid[i] = urbanPhysical[i] && civ[i] && isFinite(siteScore[i]) && (popRel[i] >= popFloor || watered(i)) ? 1 : 0;
        if (options.suitabilityOnly) {
            const values = new Float32Array(N);
            let low = Infinity, high = -Infinity;
            for (let i = 0; i < N; i++)
                if (urbanValid[i]) {
                    low = Math.min(low, siteScore[i]);
                    high = Math.max(high, siteScore[i]);
                }
            for (let i = 0; i < N; i++)
                if (urbanValid[i])
                    values[i] = 0.01 + 0.99 * (siteScore[i] - low) / (high - low || 1);
            return { values, seatScores: provinceSeatScores({ hab, pot, oceanCoast, order }) };
        }
        let eligibleCells = 0, settledArea = 0, residents = 0;
        for (let i = 0; i < N; i++) {
            eligibleCells += urbanValid[i];
            if (!domain[i] || (options.siteCulture != null && options.draftCultures.layer[i] !== options.siteCulture))
                continue;
            const people = weight[i] * popTotal;
            residents += people;
            // 极稀疏的土地按实际供养人口折算服务范围。面积以平方公里计，与地图分辨率无关。
            settledArea += Math.min(area[Math.floor(i / W)], people / 2);
        }
        const estimate = residents / 125000 + settledArea / 100000;
        const target = Math.min(eligibleCells, Math.max(1, Math.round(cfg.towns || estimate)));
        const lateReserve = Math.round(target * .07), preservedCells = new Set();
        // 海峡先由两岸地形确定。预留成对的港址后，其余城市按同一套间距、人口与供养规则生成。
        const straitSites = [], straitPorts = new Map();
        const oasisSites = new Map();
        // 远古地貌优先在有居民供养、确有临海陆格的岸段留出港址。
        // 城市仍由通常的文明、政权、人口、道路与历史流程生成。
        const ancientPorts = new Map();
        function reserveHarbor(kind, ax, ay, radius) {
            if (!Number.isFinite(ax) || !Number.isFinite(ay) || straitPorts.size >= target) return;
            const reach = Math.max(5, Math.min(36, Math.ceil(radius*.56)));
            const cos = Math.max(.22,Math.sin(Math.PI*(ay+.5)/P.H));
            let best;
            for (let dy=-reach; dy<=reach; dy++) {
                const y=ay+dy;
                if (y<=0 || y>=P.H-1) continue;
                const range=Math.ceil(reach/cos);
                for (let dx=-range; dx<=range; dx++) {
                    const x=(ax+dx+FW)%FW, j=y*FW+x, i=coarse(j), d=Math.hypot(dx*cos,dy);
                    if (d>reach || PE[j]<=0 || HL[j] || !domain[i] || !civ[i] || !Number.isFinite(siteScore[i]) ||
                    i===treeCell || ancientPorts.has(i) || !oceanCoast[i] || !settlementClimateAt(settlementTerrain,x+.5,y+.5)) continue;
                    let open=false, inland=0;
                    for (const k of [j-FW,j+FW,y*FW+(x+1)%FW,y*FW+(x+FW-1)%FW]) {
                        if (PE[k]<=0 && !HL[k] && CS[k]!==4) open=true;
                        if (PE[k]>0 && !HL[k] && CS[k]!==2) inland++;
                    }
                    if (!open || !inland || !supportsTown(i)) continue;
                    // 窗口里的水格必须能驶向海面，不能只数近旁四格。
                    let landing=false;
                    for(let k=0;k<8;k++) {
                        const q=NB[i*8+k];
                        if(q>=0 && sea[q] && !seaIce[q]) {landing=true;break;}
                    }
                    // 岛外隔水的耕地不能算进港址的陆路腹地。
                    const row=(i/W)|0,col=i%W;
                    let food=0;
                    for(let v=Math.max(0,row-2);v<=Math.min(H-1,row+2);v++)for(let u=-2;u<=2;u++) {
                        const q=v*W+(col+u+W)%W;
                        if(landComp[q]===landComp[i]) food+=weight[q]*popTotal/(1+Math.hypot(u,v-row));
                    }
                    const quality=2*hab[i]+pot[i]+.38*inland-.005*PE[j]-9*slopeN[i]-.77*d+
                        (landing ? 2.6 : 0)+Math.log1p(food/800)+.55*Math.log1p(weight[i]*popTotal/200);
                    if (!best || quality>best.quality) best={i,j,quality};
                }
            }
            if (!best) return;
            straitPorts.set(best.i,best.j);
            ancientPorts.set(best.i,kind);
            siteScore[best.i] += .24;
        }
        // 沙漠水源和城址在修路前配对。保留水边的可居住陆格，城镇仍须满足最低供养条件。
        function selectOasisTowns(limit) {
            if (!limit) return;
            const candidates = [];
            const desert = i => Cl.biome[i] === 7 || Cl.biome[i] === 8;
            for (let y = 4; y < P.H - 4; y++) for (let x = 0; x < FW; x++) {
                const i = y * FW + x;
                if (!desert(i) || HQ[i] <= qth * .35 || PE[i] <= 0 || HL[i]) continue;
                const cell = (y >> 1) * W + (x >> 1);
                if (!urbanPhysical[cell] || !Number.isFinite(siteScore[cell]) || oceanCoast[cell] || lakeCoast[cell]) continue;
                let dry = 0;
                for (let dy = -3; dy <= 3; dy += 2) for (let dx = -3; dx <= 3; dx += 2)
                    if (desert((y + dy) * FW + (x + dx + FW) % FW)) dry++;
                if (dry < 9 || !supportsTown(cell)) continue;
                const px = (x ^ 1) + .5, py = (y ^ 1) + .5;
                if (!settlementClimateAt(settlementTerrain, px, py) || !routeSurface.segment(px, py, x+.5, y+.5, 0)) continue;
                candidates.push({ cell, x: x+.5, y: y+.5, px, py, q: HQ[i], elev: PE[i],
                    score: dry * Math.log1p(HQ[i] / qth) * (1 + Math.max(0, siteScore[cell])) });
            }
            candidates.sort((a,b) => b.score - a.score);
            const spacing = G.DataNaturals.BY_ID['nat-oasis'].minSpacingKm * clamp(R / 6371, .55, 1.6);
            for (const site of candidates) {
                if ([...straitPorts.keys()].some(c => gdist(c, site.cell) * cellKm < 360)) continue;
                if ([...oasisSites.keys()].some(c => gdist(c, site.cell) * cellKm < spacing)) continue;
                oasisSites.set(site.cell, site);
                if (oasisSites.size >= limit) break;
            }
        }
        function selectStraitPorts(limit) {
            if (!limit) return;
            const wrap = x => (x + FW) % FW;
            const at = (x, y) => y * FW + wrap(x);
            const open = i => PE[i] <= 0 && !HL[i] && CS[i] !== 2;
            const viable = c => oceanCoast[c] && urbanValid[c] && domain[c] && supportsTown(c);
            const candidates = [];
            for (let a = 0; a < N; a++) {
                if (!viable(a)) continue;
                const x0 = (a % W) * 2, y0 = Math.floor(a / W) * 2;
                if (y0 < 8 || y0 >= P.H - 16) continue;
                for (let y = y0; y < y0 + 2; y++) for (let x = x0; x < x0 + 2; x++) {
                    const i = at(x, y);
                    if (PE[i] <= 0 || HL[i] || CS[i] === 2) continue;
                    for (const [dx, dy] of [[1, 0], [0, 1]]) {
                        let d = 1;
                        while (d <= 8 && open(at(x + d*dx, y + d*dy))) d++;
                        if (d < 3 || d > 8) continue;
                        const bx = wrap(x + d*dx), by = y + d*dy, j = at(bx, by);
                        const b = Math.floor(by / 2)*W + Math.floor(bx / 2);
                        if (PE[j] <= 0 || HL[j] || CS[j] === 2 || !viable(b)) continue;
                        const mx = x + dx*Math.floor(d/2), my = y + dy*Math.floor(d/2);
                        // 沿水道纵向须通海，两个出口还要向侧方展开，排除狭长海湾的尽头。
                        let clear = true, spread = 0;
                        for (const side of [-1, 1]) {
                            for (let k = 1; k <= 6; k++)
                                if (!open(at(mx - side*k*dy, my + side*k*dx))) { clear = false; break; }
                            if (!clear) break;
                            let width = 0;
                            for (let t = -5; t <= 5; t++)
                                if (open(at(mx - side*6*dy + t*dx, my + side*6*dx + t*dy))) width++;
                            if (width <= d - 1) { clear = false; break; }
                            spread += width;
                        }
                        if (!clear) continue;
                        const score = Math.min(siteScore[a], siteScore[b]) + .02*(spread - 2*d) - .0004*(PE[i]+PE[j]);
                        candidates.push({ x: wrap(mx)+.5, y: my+.5, heading: dx ? Math.PI/2 : 0,
                            cells: [a,b], banks: [i,j], score, width: d-1 });
                    }
                }
            }
            candidates.sort((a,b) => b.score - a.score);
            for (const s of candidates) {
                if (s.cells.some(cell=>ancientPorts.has(cell))) continue;
                if (straitSites.some(o => gdist(o.cells[0], s.cells[0])*cellKm < 1250)) continue;
                straitSites.push(s);
                s.cells.forEach((cell,k) => straitPorts.set(cell,s.banks[k]));
                if (straitSites.length >= limit) break;
            }
        }
        function selectSettlements() {
            const spacing = Math.max(1, Math.sqrt(eligibleCells / (Math.max(1, target) * Math.PI)) * 0.58 * Math.sqrt(4)); // 本网格更粗，按 4 倍格面积补偿
            const strategic = target >= 40;
            const qn = f => strategic ? Math.round(target * f) : 0;
            const gatewayN = qn(0.025), coastN = qn(0.075), riverN = qn(0.035), lakeN = qn(0.04), valleyN = qn(0.065), plainN = qn(0.39);
            const baseN = target - gatewayN - coastN - riverN - lakeN - valleyN - plainN;
            // Editor supplementation passes existing settlements into the same selection,
            // spacing and coverage checks used for a newly generated world.
            const preservedCities = new Map();
            for (const c of options.preserveCities || []) {
                if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || c.y < 0 || c.y >= H)
                    throw Error('城市「' + (c.name || '未命名') + '」位置无效');
                const cell = Math.floor(c.y) * W + ((Math.floor(c.x) % W + W) % W);
                preservedCells.add(cell);
                if (!preservedCities.has(cell))
                    preservedCities.set(cell, []);
                preservedCities.get(cell).push(c);
            }
            const occupied = Array.from(preservedCells);
            const resolved = occupied.map((cell) => [cell, siteScore[cell], null, 'urban']);
            const push = (cells, scoreArr, forced, cat) => cells.forEach(c => resolved.push([c, scoreArr[c], forced, cat]));
            const budget = count => options.preserveCities?.length ? Math.max(0, Math.min(count, target - resolved.length)) : count;
            if (!preservedCells.size && !options.citiesOnly) {
                if (worldTree) reserveHarbor('root',worldTree.portX,worldTree.portY,worldTree.radius);
                if (ringSea && !ringSea.basin) reserveHarbor('strait',ringSea.mouthX,ringSea.mouthY,ringSea.radius);
            }
            if (!preservedCells.size && strategic) selectStraitPorts(Math.min(9, Math.max(1,Math.floor(target*.0125))));
            for (const cell of straitPorts.keys()) {
                occupied.push(cell);
                resolved.push([cell, siteScore[cell], 'port', 'urban']);
            }
            if (!preservedCells.size && routeSurface && G.DataNaturals) {
                const quota = Math.round(G.DataNaturals.BY_ID['nat-oasis'].quota[1] * clamp(R / 6371, .55, 1.6));
                selectOasisTowns(Math.min(quota, Math.floor(target / 30), Math.max(0, baseN - straitPorts.size)));
            }
            for (const cell of oasisSites.keys()) {
                occupied.push(cell);
                resolved.push([cell, siteScore[cell], 'oasis', 'urban']);
            }
            push(spacedSelect(byScore(urbanValid, siteScore), budget(baseN - straitPorts.size - oasisSites.size), spacing, occupied), siteScore, null, 'urban');
            // 海峡/内海出口的门户港
            const narrow = new Uint8Array(N);
            for (let i = 0; i < N; i++)
                if (sea[i]) {
                    const n_ = NB[i * 8 + 1], s_ = NB[i * 8 + 6], e_ = NB[i * 8 + 4], w_ = NB[i * 8 + 3];
                    if ((n_ >= 0 && s_ >= 0 && land[n_] && land[s_]) || (land[e_] && land[w_]))
                        narrow[i] = 1;
                }
            const gatewayReach = proximity(narrow, Math.max(3, Math.min(12, Math.round(sc / 120))));
            const gScore = new Float32Array(N), gValid = new Uint8Array(N);
            for (let i = 0; i < N; i++) {
                gValid[i] = oceanCoast[i] && domain[i] && civ[i] && gatewayReach[i] >= 0.32 && eN[i] < 0.64 && slopeN[i] < 0.095 ? 1 : 0;
                gScore[i] = gValid[i] ? siteScore[i] + 0.3 * gatewayReach[i] + 0.12 * hab[i] + 0.08 * fresh[i] : -Infinity;
            }
            push(spacedSelect(byScore(gValid, gScore), budget(gatewayN), Math.max(1.5, spacing * 0.58), occupied), gScore, 'port', 'urban');
            const coastScore = Float32Array.from(siteScore, (v, i) => oceanCoast[i] ? v : -Infinity);
            push(spacedSelect(byScore(Uint8Array.from(oceanCoast, (v, i) => v && domain[i] && civ[i] ? 1 : 0), coastScore), budget(coastN), Math.max(2, spacing * 0.78), occupied), coastScore, null, 'urban');
            const rvScore = Float32Array.from(siteScore, (v, i) => riverBank[i] || riverCorridor[i] ? v + 0.2 * confluence[i] : -Infinity);
            push(spacedSelect(byScore(Uint8Array.from(riverCorridor, (v, i) => (v || riverBank[i]) && civ[i] ? 1 : 0), rvScore), budget(riverN), Math.max(2, spacing * 0.72), occupied), rvScore, null, 'urban');
            const lkScore = Float32Array.from(siteScore, (v, i) => lakeCoast[i] ? v + 0.24 : -Infinity);
            push(spacedSelect(byScore(Uint8Array.from(lakeCoast, (v, i) => v && domain[i] && civ[i] ? 1 : 0), lkScore), budget(lakeN), Math.max(2, spacing * 0.72), occupied), lkScore, null, 'urban');
            const valleyValid = new Uint8Array(N), vScore = new Float32Array(N).fill(-Infinity);
            for (let i = 0; i < N; i++)
                if (domain[i] && civ[i] && riverAccess[i] >= 0.34 && pot[i] >= 0.4 && popRel[i] >= popFloor * 0.42 && hab[i] >= 0.32 && (annualN[i] >= 0.07 || fresh[i] >= 0.55) && eN[i] < 0.54 && slopeN[i] < 0.058) {
                    valleyValid[i] = 1;
                    vScore[i] = siteScore[i] + 0.22 * hab[i] + 0.18 * riverAccess[i] + 0.12 * confluence[i] + 0.08 * (1 - clamp(slopeN[i] / 0.058, 0, 1));
                }
            push(spacedSelect(byScore(valleyValid, vScore), budget(valleyN), Math.max(2, spacing * 0.58), occupied), vScore, null, 'urban');
            const plainValid = new Uint8Array(N), plScore = new Float32Array(N).fill(-Infinity);
            for (let i = 0; i < N; i++)
                if (domain[i] && civ[i] && !oceanCoast[i] && !lakeCoast[i] && !order[i] && pot[i] >= 0.52 && popRel[i] >= popFloor * 0.24 && hab[i] >= 0.48 && eN[i] < 0.43 && slopeN[i] < 0.036) {
                    plainValid[i] = 1;
                    plScore[i] = siteScore[i] + 0.24 * pot[i] + 0.14 * hab[i] + 0.1 * popRel[i] + 0.06 * fresh[i];
                }
            push(spacedSelect(byScore(plainValid, plScore), budget(plainN), Math.max(1.2, spacing * 0.52), occupied), plScore, 'market', 'plain-town');
            const missing = target - resolved.length;
            if (missing > 0)
                push(spacedSelect(byScore(urbanValid, siteScore), missing, 1, occupied), siteScore, null, 'urban');
            // 缺口审计：长海岸、长河段、行政空白（按预算逐个补点）
            const strategicCoast = new Set(), strategicRiver = new Set(), adminCentres = new Set();
            function gapAudit(domainMask, isCovered, radius, budget, scoreFn, forced, set) {
                const cov = bfsDist(i => isCovered(i), () => true, radius + 1), qq = new Int32Array(N);
                const cand = [];
                for (let i = 0; i < N; i++)
                    if (domainMask[i] && (options.siteCulture == null || options.draftCultures.layer[i] === options.siteCulture)) {
                        const v = scoreFn(i);
                        if (isFinite(v))
                            cand.push([i, v]);
                    }
                cand.sort((p, q2) => q2[1] - p[1]);
                const minGap = Math.max(6, radius), half = Math.max(2, radius >> 1);
                let ptr = 0;
                for (let k = 0; k < budget; k++) {
                    let best = -1;
                    while (ptr < cand.length) {
                        const [i] = cand[ptr];
                        if (cov[i] <= radius) {
                            ptr++;
                            continue;
                        }
                        // 局部缺口规模：半径一半范围内未覆盖的同类格数
                        let gap = 0;
                        const y = (i / W) | 0, x = i - y * W;
                        for (let dy = -half; dy <= half && gap < minGap; dy++) {
                            const yy = y + dy;
                            if (yy < 0 || yy >= H)
                                continue;
                            for (let dx = -half; dx <= half; dx++) {
                                const j = yy * W + ((x + dx) % W + W) % W;
                                if (domainMask[j] && cov[j] > radius)
                                    gap++;
                            }
                        }
                        ptr++;
                        if (gap >= Math.min(minGap, half * 2)) {
                            best = i;
                            break;
                        }
                    }
                    if (best < 0)
                        break;
                    resolved.push([best, scoreFn(best), forced, 'urban']);
                    occupied.push(best);
                    set.add(best);
                    let h = 0, t = 0;
                    cov[best] = 0;
                    qq[t++] = best;
                    while (h < t) {
                        const i = qq[h++];
                        if (cov[i] >= radius + 1)
                            continue;
                        for (const d of [1, 3, 4, 6]) {
                            const j = NB[i * 8 + d];
                            if (j >= 0 && cov[j] > cov[i] + 1) {
                                cov[j] = cov[i] + 1;
                                qq[t++] = j;
                            }
                        }
                    }
                }
            }
            if (strategic) {
                const isPort = new Uint8Array(N);
                const refresh = () => { isPort.fill(0); for (const [c] of resolved)
                    if (oceanCoast[c])
                        isPort[c] = 1; };
                refresh();
                const usableCoast = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    usableCoast[i] = oceanCoast[i] && domain[i] && civ[i] && eN[i] < 0.66 && slopeN[i] < 0.1 && (pot[i] >= 0.18 || popRel[i] >= popFloor * 0.38 || fresh[i] >= 0.26) ? 1 : 0;
                gapAudit(usableCoast, i => { if (isPort[i])
                    return true; return false; }, Math.max(9, Math.min(17, Math.round(sc / 56))), Math.max(10, Math.min(36, Math.round(target * 0.06))), i => siteScore[i] + 0.12 * fresh[i], 'port', strategicCoast);
                const majorRiver = Uint8Array.from(order, (v, i) => v >= 3 && domain[i] && civ[i] ? 1 : 0);
                const onRiver = new Uint8Array(N);
                for (const [c] of resolved)
                    if (riverAccess[c] >= 0.56)
                        onRiver[c] = 1;
                gapAudit(majorRiver, i => onRiver[i], Math.max(12, Math.min(22, Math.round(sc / 48))), Math.max(4, Math.min(14, Math.round(target * 0.025))), i => (urbanValid[i] ? rvScore[i] : -1e9), 'river-city', strategicRiver);
                const adminDomain = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    adminDomain[i] = domain[i] && civ[i] && weight[i] > 0 && pot[i] >= 0.08 && hab[i] >= 0.14 && eN[i] < 0.68 && slopeN[i] < 0.09 ? 1 : 0;
                const prov = resolved.filter(r => r[3] === 'urban').sort((a, b) => b[1] - a[1]);
                const metroN0 = Math.min(28, Math.max(8, Math.round(Math.sqrt(prov.length) * 1.45)));
                prov.slice(0, Math.min(prov.length, metroN0 + Math.max(12, Math.round(prov.length * 0.3)))).forEach(r => adminCentres.add(r[0]));
                strategicCoast.forEach(c => adminCentres.add(c));
                strategicRiver.forEach(c => adminCentres.add(c));
                gapAudit(adminDomain, i => adminCentres.has(i), Math.max(12, Math.min(29, Math.round(sc / 36))), Math.max(16, Math.min(72, Math.round(target * 0.14))), i => siteScore[i] + 0.14 * fresh[i] + 0.1 * hab[i] + 0.08 * pot[i], null, adminCentres);
            }
            // 每个有供养的独立陆块至少一个聚落；每个主要文明/语言/信仰区至少一个
            {
                const rep = new Set(resolved.map(r => landComp[r[0]]));
                const best = new Map();
                for (let i = 0; i < N; i++)
                    if (urbanPhysical[i] && civ[i] && isFinite(siteScore[i]) && !rep.has(landComp[i])) {
                        const b = best.get(landComp[i]);
                        if (b === undefined || siteScore[i] > siteScore[b])
                            best.set(landComp[i], i);
                    }
                const lp = new Float64Array(landComp.count + 1);
                for (let i = 0; i < N; i++)
                    lp[landComp[i]] += weight[i];
                for (const [k, c] of best)
                    if (lp[k] * popMax >= 500 * 4)
                        resolved.push([c, siteScore[c], oceanCoast[c] ? 'island-port' : null, 'urban']);
            }
            for (const [field, seeds] of [[civ, civSeeds], [language, langSeeds], [religionRaw, relSeeds]]) {
                const rep = new Set(resolved.map(r => field[r[0]]));
                seeds.forEach((s, k) => { const id = k + 1; if (rep.has(id))
                    return; let b = -1; for (let i = 0; i < N; i++)
                    if (field[i] === id && urbanPhysical[i] && isFinite(siteScore[i]) && (b < 0 || siteScore[i] > siteScore[b]))
                        b = i; if (b >= 0) {
                    resolved.push([b, siteScore[b], null, 'urban']);
                    rep.add(id);
                } });
            }
            // 去重 + 城镇最低供养
            const seenCell = new Set();
            const finalSites = [];
            resolved.sort((a, b) => b[1] - a[1]);
            for (const r of resolved) {
                if (seenCell.has(r[0]))
                    continue;
                if (!preservedCells.has(r[0]) && !supportsTown(r[0]))
                    continue;
                seenCell.add(r[0]);
                finalSites.push(r);
            }
            if (finalSites.length < target) { // 补足城镇数量目标
                for (const mult of [0.45, 0.3, 0.18]) {
                    if (finalSites.length >= target)
                        break;
                    const extra = spacedSelect(byScore(urbanValid, siteScore), target - finalSites.length, Math.max(1, spacing * mult), finalSites.map(r => r[0]));
                    extra.forEach(c => { if (!seenCell.has(c) && supportsTown(c)) {
                        seenCell.add(c);
                        finalSites.push([c, siteScore[c], null, 'urban']);
                    } });
                }
                finalSites.sort((a, b) => b[1] - a[1]);
            }
            const urbanR = finalSites.filter(r => r[3] === 'urban'), plainR = finalSites.filter(r => r[3] === 'plain-town');
            const metroN = Math.min(28, Math.max(8, Math.round(Math.sqrt(urbanR.length) * 1.45)));
            const cityLimit = Math.min(urbanR.length, metroN + Math.max(12, Math.round(urbanR.length * 0.3)));
            const settlements = [];
            urbanR.concat(plainR).forEach((r, rank) => {
                const [c, score, forced, cat] = r;
                let type = ancientPorts.has(c) ? 'port' : oasisSites.has(c) ? 'oasis' : forced || (oceanCoast[c] ? 'port' : lakeCoast[c] ? 'lake-port' : riverBank[c] ? 'river-city' : annualN[c] < 0.065 ? 'oasis' : 'market');
                let tier = cat === 'plain-town' ? 'town' : rank < metroN ? 'metropolis' : rank < cityLimit ? 'city' : 'town';
                if (tier === 'town' && ((type === 'port' || type === 'island-port') && gatewayReach[c] >= 0.32 || straitPorts.has(c) || oasisSites.has(c) || strategicRiver.has(c) || strategicCoast.has(c) || adminCentres.has(c)))
                    tier = 'city';
                const prior = preservedCities.get(c);
                if (prior)
                    for (const site of prior)
                        settlements.push({ cell: c, score, type: site.type ?? type, tier: site.size ?? tier,
                            role: 'urban', creation: site.id, existing: site.existing, editX: site.x * 2, editY: site.y * 2 });
                else
                    settlements.push({ cell: c, score, type, tier, role: 'urban',
                        ...(ancientPorts.has(c) && { ancientPort: ancientPorts.get(c) }) });
            });
            return settlements;
        }
        const settlements = options.transportCities ? locatedCities(options.transportCities, siteScore) : selectSettlements();
        // 树城的城心就是中空树干的圆心。外缘的根港仍使用自己的岸线坐标。
        if (worldTree) {
            const fx = worldTree.x+.5, fy = worldTree.y+.5, cell = treeCell, fcell = treePixel;
            const existing = settlements.find(s=>s.cell===cell && (s.editX===undefined || (s.editX===fx && s.editY===fy)));
            // 手工锁定整张城市清单时只关联已有城镇，其余世界保留唯一树城。
            if (existing || !options.transportCities) {
                const town = existing || {cell,score:Number.isFinite(siteScore[cell]) ? siteScore[cell] : .35};
                if (!existing) settlements.push(town);
                if (town.editX === undefined) Object.assign(town,{fx,fy,fcell});
                Object.assign(town,{treeCity:true,type:'market',tier:'town',role:'urban'});
            }
        }
        if (options.M?.settings.terrain && options.M.settings.enabled && !options.transportCities && !options.citiesOnly && !options.authored && !preservedCells.size) {
            const refuge = G.IceRefuge.select({ P, Cl, Hy, M:options.M, domain, civ, weight, popTotal, pot, oceanCoast, seaIce,
                cosL, cellKm, supportsTown, settlements, surface:routeSurface });
            if (refuge) {
                settlementTerrain.refugeCell = refuge.fcell;
                settlements.push(refuge);
            }
        }
        // A permanent island harbour must exist before the shipping graph is built.
        // Fishing camps remain map sites. Use support and physical area at all resolutions.
        const islandCamps = [];
        if (!options.transportCities) {
            const comp = components(land, true), groups = new Map();
            for (let i = 0; i < N; i++) {
                const id = comp[i];
                if (!id) continue;
                let group = groups.get(id);
                if (!group) { group = { area: 0, people: 0, cells: [], sites: [] }; groups.set(id, group); }
                group.area += area[(i / W) | 0];
                group.people += weight[i] * popTotal;
                if (group.area <= 2000000 && domain[i] && civ[i] > 0 && !ice[i]) group.cells.push(i);
            }
            for (const site of settlements) groups.get(comp[site.cell])?.sites.push(site.cell);
            for (const group of groups.values()) {
                if (group.area > 2000000 || group.people < 20) continue;
                const want = Math.min(4, Math.ceil(group.area / 52000)) - group.sites.length;
                if (want <= 0) continue;
                group.cells.sort((a, b) => oceanCoast[b] - oceanCoast[a] || (pot[b] + hab[b]) - (pot[a] + hab[a]) || a - b);
                let made = 0;
                for (const cell of group.cells) {
                    if (made >= want) break;
                    if (group.sites.some(other => gdist(other, cell) < 3)) continue;
                    const port = !!oceanCoast[cell], town = !made && group.people >= 650;
                    const site = { cell, score: 0.25, type: port ? 'island-port' : 'market', tier: town ? 'town' : 'site', role: 'island' };
                    if (town) settlements.push(site);
                    else islandCamps.push(site);
                    group.sites.push(cell);
                    made++;
                }
            }
        }
        // ================= 8. 道路网重建（经过城市）与海运 =================
        // 城址落到真实地物上：港口贴海岸线、湖港贴湖岸、河城落在河道上（全分辨率）
        {
            const FHh = P.H, PEe = P.elev, HQq = Hy.q, HLk = Hy.lake, HLs = Hy.lakeSoft;
            const isSeaF = j => PEe[j] <= 0 && !HLk[j];
            // 港口靠岸时优先选有陆侧出口的岸段。邻近的离岸岩礁不能抢走大陆城址。
            const outlets = new Map();
            function shorePenalty(start) {
                if (outlets.has(start)) return outlets.get(start);
                const cells = new Set([start]);
                for (const i of cells) {
                    const x=i%FW, y=Math.floor(i/FW);
                    for (const d of [1,3,4,6]) {
                        const xx=(x+DX[d]+FW)%FW, yy=y+DY[d], j=yy*FW+xx;
                        if (yy<0 || yy>=FHh || cells.has(j) || PEe[j]<=0 || HLk[j]) continue;
                        if (routeSurface.segment(x+.5,y+.5,xx+.5,yy+.5,0)) cells.add(j);
                    }
                    if (cells.size>=8) break;
                }
                const penalty=Math.max(0,8-cells.size)*1.4;
                outlets.set(start,penalty);
                return penalty;
            }
            const bilF = (A, x, y) => A === PEe ? G.Noise.coastSurface(A, FW, FHh, x, y) : G.Noise.surface(A, FW, FHh, x, y);
            for (const st of settlements) {
                if (st.editX !== undefined) {
                    st.fx = st.editX;
                    st.fy = st.editY;
                    st.fcell = Math.floor(st.fy) * FW + Math.floor(st.fx);
                    st.coastalTrue = !!oceanCoast[st.cell];
                    continue;
                }
            if (st.refuge || st.treeCity) continue;
                const oasis = oasisSites.get(st.cell);
                if (oasis) {
                    st.fx = oasis.px;
                    st.fy = oasis.py;
                    st.fcell = Math.floor(st.fy) * FW + Math.floor(st.fx);
                    continue;
                }
                const y0 = ((st.cell / W) | 0) * 2, x0 = (st.cell % W) * 2, cx = x0 + 1, cy = y0 + 1;
                let best = null, bd = 1e9;
                const want = st.type === 'port' || st.type === 'island-port' || oceanCoast[st.cell] ? 'sea' : st.type === 'lake-port' ? 'lake' : st.type === 'river-city' ? 'river' : null;
                if (want)
                    for (let dy = -4; dy <= 5; dy++)
                        for (let dx = -4; dx <= 5; dx++) {
                            const yy = y0 + dy;
                            if (yy < 1 || yy >= FHh - 1)
                                continue;
                            const xx = ((x0 + dx) % FW + FW) % FW, j = yy * FW + xx;
                            if (PEe[j] <= 0 || HLk[j] || CS[j] === 2)
                                continue;
                            let tx = null, ty = null;
                            if (want === 'river') {
                                if (HQq[j] < qth)
                                    continue;
                                tx = xx + 0.5;
                                ty = yy + 0.5;
                            }
                            else
                                for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                                    const k = (yy + oy) * FW + ((xx + ox) % FW + FW) % FW;
                                    if (want === 'sea' ? isSeaF(k) : HLk[k]) {
                                        // 沿该方向求连续地表的真实岸线交点，城址退到岸线内侧（陆上），不落进水里
                                        const wet = (t) => { const px = xx + 0.5 + ox * t, py = yy + 0.5 + oy * t; return want === 'sea' ? bilF(PEe, px, py) <= 0 : bilF(HLs, px, py) >= 0.5; };
                                        let lo = 0, hi = 1;
                                        for (let it = 0; it < 20; it++) {
                                            const m = (lo + hi) / 2;
                                            if (wet(m))
                                                hi = m;
                                            else
                                                lo = m;
                                        }
                                        const margin = st.ancientPort ? Math.min(.22, 1.8 / cellKm) : .22;
                                        let t = Math.max(0, lo - margin);
                                        while (t > 0 && (wet(t) || (want === 'sea' && bilF(PEe, xx + 0.5 + ox * t, yy + 0.5 + oy * t) < 0.2)))
                                            t -= 0.05;
                                        tx = xx + 0.5 + ox * Math.max(0, t);
                                        ty = yy + 0.5 + oy * Math.max(0, t);
                                        break;
                                    }
                                }
                            if (tx === null || !settlementClimateAt(settlementTerrain, tx, ty))
                                continue;
                            const delta=(dx-.5)**2+(dy-.5)**2;
                            const d = straitPorts.get(st.cell) === j ? -1 : delta +
                                (want!=='river' && st.role!=='island' && delta<bd ? shorePenalty(j) : 0);
                            if (d < bd) {
                                bd = d;
                                best = [tx, ty, j];
                            }
                        }
                if (best) {
                    st.fx = best[0];
                    st.fy = best[1];
                    st.fcell = best[2];
                    if (want === 'sea')
                        st.coastalTrue = true;
                }
                else {
                    st.fx = cx;
                    st.fy = cy;
                    st.fcell = cy * FW + cx;
                }
            }
        }
        // Resolve the shared map/transport shoreline before any road takes its endpoints.
        // 两个城址若吸附到同一像素，后写入的区块会抹掉先前的国籍。先给手绘锚点留位。
        for (const s of settlements)
            if (s.editX !== undefined || s.treeCity) occupiedSites.add(s.fcell);
        function settleOnLand(st) {
            if (st.editX !== undefined || st.treeCity)
                return true;
            const [x, y] = st.fx === undefined ? toFull(st.cell) : [st.fx, st.fy];
            const dry = (px, py) => py >= 0 && py < P.H && !occupiedSites.has(sitePixel(px,py)) && settlementClimateAt(settlementTerrain, px, py)
                && routeSurface.segment(px, py, Math.floor(px)+.5, Math.floor(py)+.5, 0);
            function place(px, py) {
                st.fx = (px % FW + FW) % FW;
                st.fy = py;
                st.fcell = Math.floor(py) * FW + Math.floor(st.fx);
                occupiedSites.add(st.fcell);
                return true;
            }
            if (dry(x, y)) {
                const c = st.cell;
                // 普通内陆市镇在原社会格内择平缓低地。每格独立取样，方向均匀，不推进其他推演的随机序列。
                if (st.type === 'market' && st.role === 'urban' && st.creation == null && !st.refuge && !st.ancientPort &&
                    !oceanCoast[c] && !lakeCoast[c] && !riverBank[c] && !oasisSites.has(c) &&
                    x === (c % W) * 2 + 1 && y === Math.floor(c / W) * 2 + 1) {
                    const random = mulberry32(cfg.seed ^ Math.imul(c + 1, 0x9e3779b1));
                    const phase = random() * Math.PI * 2;
                    const height = (u, v) => G.Noise.surface(P.elev, FW, P.H, u, v);
                    let bx = x, by = y, best = Infinity;
                    for (let k = 0; k < 6; k++) {
                        const a = phase + k * Math.PI / 3, r = .2 + .55 * random();
                        const px = x + r * Math.cos(a), py = y + r * Math.sin(a), f = sitePixel(px, py);
                        if (Hy.q[f] >= qth || Hy.lake[f] || P.elev[f] <= 0 || !dry(px, py) ||
                            !routeSurface.segment(x, y, px, py, 0) || G.Noise.coastSurface(P.elev, FW, P.H, px, py, true) <= 0 ||
                            G.Noise.surface(Hy.lakeView || Hy.lakeSoft, FW, P.H, px, py) >= .35) continue;
                        const z = height(px, py);
                        const relief = Math.hypot(height(px + .15, py) - height(px - .15, py),
                            height(px, py + .15) - height(px, py - .15));
                        const score = relief + .08 * z;
                        if (score < best) { best = score; bx = px; by = py; }
                    }
                    return place(bx, by);
                }
                return place(x, y);
            }
            for (let step = 1; step <= 40; step++) {
                const r = step / 10;
                for (let k = 0; k < 24; k++) {
                    const angle = k * Math.PI / 12, dx = Math.cos(angle), dy = Math.sin(angle);
                    if (dry(x + dx * r, y + dy * r) && dry(x + dx * (r + 0.12), y + dy * (r + 0.12)))
                        return place(x + dx * r, y + dy * r);
                }
            }
            return false;
        }
        for (let i = settlements.length - 1; i >= 0; i--)
            if (!settleOnLand(settlements[i]))
                settlements.splice(i, 1);
        function nameSettlements(sites) {
            for (const site of sites) {
                const lib = libAt(site.cell);
                site.name = draw(lib, 'cities');
                const suffixes = G.CultureExt?.ext(lib).places?.port;
                if ((site.type === 'port' || site.type === 'island-port') && suffixes?.length && nr() < 0.25) {
                    const suffix = suffixes[Math.floor(nr() * suffixes.length)];
                    if (!site.name.endsWith(suffix) && site.name.length <= 4 && !usedNames.has(site.name + suffix)) {
                        site.name += suffix;
                        usedNames.add(site.name);
                    }
                }
            }
        }
        function populateSettlements(sites) {
            const urbanShare = era === 'industrial' ? 0.24 : 0.11;
            const tierWeight = { metropolis: 3.2, city: 1.4, town: 0.55, site: 0.12 };
            let totalWeight = 0;
            for (const site of sites) {
                const y = Math.floor(site.cell / W), x = site.cell % W;
                let localWeight = 0;
                for (let row = Math.max(0, y - 2); row <= Math.min(H - 1, y + 2); row++) {
                    for (let dx = -2; dx <= 2; dx++)
                        localWeight += weight[row * W + (x + dx + W) % W];
                }
                site.lw = localWeight * tierWeight[site.tier] * (site.capital !== undefined ? 1.6 : 1);
                totalWeight += site.lw;
            }
            for (const site of sites) {
                const population = totalWeight ? popTotal * urbanShare * site.lw / totalWeight : 0;
                site.pop = Math.max(site.tier === 'site' ? 300 : 500, Math.round(population / 100) * 100);
                if (site.treeCity) site.pop = 4500 + Math.round(2000 * mulberry32(worldTree.seed ^ 0x238f7b17)());
            }
        }
        if (options.citiesOnly) {
            const sites = settlements.filter(st => !preservedCells.has(st.cell));
            nameSettlements(sites);
            populateSettlements(settlements);
            return { target, cities: sites.map(st => ({ x: st.fx / 2, y: st.fy / 2, size: st.tier, name: st.name, type: st.type, pop: st.pop })) };
        }
        function transportNetwork(settlements, landRoutes, waterRoutes) {
            progress(options.transportKinds?.length === 1 ? (landRoutes ? '人文 · 陆路选线' : '人文 · 水路选线') : '人文 · 道路与海运', 0.91);
            const cityNodes = [], usedTransportCells = new Set();
            for (const s of settlements) {
                const c = { x: s.fx / 2, y: s.fy / 2, name: s.name, existing: s.editX === undefined || s.existing };
                const anchor = anchorCity(c, usedTransportCells);
                s.isolated = anchor < 0;
                if (!s.isolated)
                    cityNodes.push({ cell: anchor, kind: 'city', s });
            }
            const allNodes = cityNodes.length >= 2 ? cityNodes.concat(anchors.filter(a => a.kind !== 'resource' && (!inRouteCulture || Number.isFinite(roadFr[a.cell])))) : cityNodes;
            const net = landRoutes ? buildNetwork(allNodes, cfg.transport) : { routes: [], component: [] };
            const citiesInComponent = new Uint32Array(allNodes.length);
            for (let i = 0; i < cityNodes.length; i++)
                citiesInComponent[net.component[i]]++;
            const tierRank = s => !s ? -1 : s.tier === 'metropolis' ? 2 : s.tier === 'city' ? 1 : 0;
            const roads = net.routes.filter(r => citiesInComponent[net.component[r.a]] >= 2)
                .map(r => ({ ...r, imp: 'local', mode: 'road' }));
            // 剪掉通向无人锚点的断头路：发源地、登陆点、河口、山口只是选线的中途点；没有城镇、又只连着一条路的锚点，连同这条路一起删掉（反复剪，直到每条路的两端都是城镇或路口）
            {
                const isTown = n => !!allNodes[n].s;
                let changed = true;
                while (changed) {
                    changed = false;
                    const deg = new Int32Array(allNodes.length);
                    for (const r of roads) {
                        deg[r.a]++;
                        deg[r.b]++;
                    }
                    for (let k = roads.length - 1; k >= 0; k--) {
                        const r = roads[k];
                        if ((!isTown(r.a) && deg[r.a] <= 1) || (!isTown(r.b) && deg[r.b] <= 1)) {
                            deg[r.a]--;
                            deg[r.b]--;
                            roads.splice(k, 1);
                            changed = true;
                        }
                    }
                }
            }
            // 网络分级：干道连通所有大都会与发源地；每座城市以区域道路接入干道；其余为地方道路（各级显示时均连通）
            {
                const nN = allNodes.length, adjR = Array.from({ length: nN }, () => []);
                roads.forEach((r, k) => { adjR[r.a].push([r.b, k, r.cost]); adjR[r.b].push([r.a, k, r.cost]); });
                const isTrunkNode = n => (allNodes[n].s && allNodes[n].s.tier === 'metropolis') || allNodes[n].kind === 'hearth';
                const lab = new Int32Array(nN).fill(-1), dist = new Float64Array(nN).fill(Infinity), predE = new Int32Array(nN).fill(-1), predN = new Int32Array(nN).fill(-1), hp = new Heap(64);
                function seedRoute(n) {
                    if (dist[n] === 0) return;
                    lab[n] = n;
                    dist[n] = 0;
                    predN[n] = predE[n] = -1;
                    hp.push(n, 0);
                }
                function propagateRoutes() {
                    while (hp.n) {
                        const u = hp.pop(), du = hp.top;
                        if (du !== dist[u])
                            continue;
                        for (const [v, k, c] of adjR[u]) {
                            const nd = du + c;
                            if (nd < dist[v]) {
                                dist[v] = nd;
                                lab[v] = lab[u];
                                predE[v] = k;
                                predN[v] = u;
                                hp.push(v, nd);
                            }
                        }
                    }
                }
                for (let n = 0; n < nN; n++)
                    if (isTrunkNode(n)) seedRoute(n);
                propagateRoutes();
                const markPath = (n, imp) => { let g = 0; while (n >= 0 && predE[n] >= 0 && g++ < 10000) {
                    const r = roads[predE[n]];
                    if (imp === 'trunk' || r.imp === 'local')
                        r.imp = imp;
                    n = predN[n];
                } };
                // 干道：在“干道节点 Voronoi”之间取最小生成树，再给每个节点补最近的一条
                const cand = new Map();
                roads.forEach((r, k) => { const la = lab[r.a], lb = lab[r.b]; if (la < 0 || lb < 0 || la === lb)
                    return; const c = dist[r.a] + dist[r.b] + r.cost, key = Math.min(la, lb) + ':' + Math.max(la, lb); const o = cand.get(key); if (!o || c < o.c)
                    cand.set(key, { c, k, la, lb }); });
                const list = [...cand.values()].sort((p, q2) => p.c - q2.c), par = new Map(), find = x => { while (par.has(x) && par.get(x) !== x)
                    x = par.get(x); return x; };
                const nearest = new Map();
                for (const ed of list) {
                    for (const t of [ed.la, ed.lb])
                        if (!nearest.has(t))
                            nearest.set(t, ed);
                    const ra = find(ed.la), rb = find(ed.lb);
                    const take = ra !== rb || nearest.get(ed.la) === ed || nearest.get(ed.lb) === ed;
                    if (ra !== rb)
                        par.set(ra, rb);
                    if (!take)
                        continue;
                    const r = roads[ed.k];
                    r.imp = 'trunk';
                    markPath(r.a, 'trunk');
                    markPath(r.b, 'trunk');
                }
                // 没有都会或发源地的陆块也要有区域中心，避免全岛城市只在三级路层可见。
                const centers = new Map();
                for (let i=0; i<cityNodes.length; i++) {
                    if (lab[i]>=0) continue;
                    const group = net.component[i], old = centers.get(group);
                    if (old === undefined || (allNodes[i].s.pop || 0) > (allNodes[old].s.pop || 0)) centers.set(group, i);
                }
                for (const i of centers.values()) seedRoute(i);
                // 区域道路就近汇入已经选定的整条干线。
                for (const r of roads) {
                    if (r.imp !== 'trunk') continue;
                    seedRoute(r.a);
                    seedRoute(r.b);
                }
                propagateRoutes();
                for (let n = 0; n < nN; n++) {
                    const st = allNodes[n].s;
                    if (st && st.tier !== 'town')
                        markPath(n, 'regional');
                } // 登陆点不是聚落，不再单独拉区域道路
                // 分级显示不留断头：每一级（干道 / 区域道路及以上）在无人锚点处只剩一条时，这条降一级，直到锚点在每一级都是 0 条或 ≥2 条
                const RK = { trunk: 0, regional: 1, local: 2 }, DOWN = ['regional', 'local'];
                for (let pass = 0, changed = true; changed && pass < 50; pass++) {
                    changed = false;
                    for (const lvl of [0, 1]) {
                        const cnt = new Int32Array(nN), last = new Int32Array(nN).fill(-1);
                        roads.forEach((r, k) => { if (RK[r.imp] > lvl)
                            return; for (const n of [r.a, r.b]) {
                            cnt[n]++;
                            last[n] = k;
                        } });
                        for (let n = 0; n < nN; n++)
                            if (cnt[n] === 1 && !allNodes[n].s) {
                                const r = roads[last[n]];
                                r.imp = DOWN[RK[r.imp]];
                                changed = true;
                            }
                    }
                }
            }
            const backbone = roads.filter(r => r.imp !== 'local');
            const local = roads.filter(r => r.imp === 'local');
            const busy = allNodes.map(n => density[n.cell] > meanDensity * 1.5);
            const plan = localRoadPlan(allNodes, backbone, local, [4.5, 3.6, 2.9][cfg.transport], busy);
            const reserveRoads = roads.filter(r => !plan.has(r));
            const retainedRoads = roads.filter(r => plan.has(r));
            // 海运：受季风风场与表层洋流共同塑造的航道网（顺洋流/信风形成环流双轨干线，季风海区形成夏去冬返季风航道，支线港口汇入主航道而非简单港口直连）
            const shippingWater = Uint8Array.from(sea, (v, i) => v || (lake[i] ? 2 : 0));
            const ports = settlements.map((s, k) => [s, k]).filter(([s]) => s.type === 'port' || s.type === 'island-port' || s.type === 'lake-port' || s.coastalTrue || (oceanCoast[s.cell] && s.tier !== 'town') || lakeCoast[s.cell] || s.isolated);
            const seaRoutes = [], coastalAlternatives = [];
            if (waterRoutes) {
                const portWater = [];
                for (const [s, k] of ports) {
                    // Seed at the fine water cell the city can actually board from. Across
                    // an isthmus the closest coarse neighbour can belong to a different bay.
                    let best = -1, distance = Infinity;
                    const requiredWater = s.type === 'lake-port' ? 2 : s.type === 'port' || s.type === 'island-port' ? 1 : 0;
                    const cx = Math.floor(s.fx), cy = Math.floor(s.fy);
                    for (let dy = -3; dy <= 3; dy++)
                        for (let dx = -3; dx <= 3; dx++) {
                            const y = cy + dy + .5;
                            if (y < 0 || y >= P.H)
                                continue;
                            const x = cx + dx + .5, d = (x - s.fx) ** 2 + (y - s.fy) ** 2;
                            if (d >= distance || d > 9)
                                continue;
                            const c = Math.floor(y / 2) * W + ((Math.floor(x / 2) % W) + W) % W, medium = shippingWater[c];
                            if (!medium || (requiredWater && medium !== requiredWater) || seaIce[c] || !routeSurface.berth(s.fx, s.fy, x, y, medium))
                                continue;
                            best = c;
                            distance = d;
                        }
                    if (best >= 0)
                        portWater.push({ cell: best, k, s, lake: shippingWater[best] === 2 });
                }
                if (portWater.length >= 2) {
                    // 从气候场双线性采样表层洋流与夏/冬季风到人文半分辨率网格（+x 向东，+y 向南，故北向分量取负）
                    const weather = Cl.weather;
                    const hasWeather = !!(weather && weather.curU && weather.U && weather.U.length >= 4);
                    const shipEra = G.Navigation?.maritimeEra
                        ? G.Navigation.maritimeEra(cfg.endYear, era)
                        : {
                            tier: era === 'industrial' ? 4 : 3, steam: era === 'industrial',
                            maxKm: era === 'industrial' ? 9600 : 5000, maxOceanHubKm: era === 'industrial' ? 13800 : 6600,
                            hubLimit: era === 'industrial' ? 28 : 20, curWeight: era === 'industrial' ? 0.22 : 0.62,
                            windWeight: era === 'industrial' ? 0.11 : 0.50, calmPen: era === 'industrial' ? 0 : 0.42,
                            stormPen: era === 'industrial' ? 0 : 0.045, openPenBase: era === 'industrial' ? 0 : 0.022,
                            openCoastBand: era === 'industrial' ? 0 : 5, openDeepMul: era === 'industrial' ? 0.92 : 0.95,
                            flowMin: era === 'industrial' ? 0.58 : 0.30, flowMax: era === 'industrial' ? 1.75 : 3.6,
                            rejectAvgMul: era === 'industrial' ? 1.38 : 1.32, gyreSplit: era !== 'industrial',
                            hubCrossLand: true, hWeight: era === 'industrial' ? 0.52 : 0.32, maxIter: era === 'industrial' ? 420000 : 320000
                        };
                    const isInd = shipEra.steam;
                    let curX = null, curY = null, curSpd = null, w1X = null, w1Y = null, w3X = null, w3Y = null, monIdx = null, easeCell = null;
                    if (hasWeather) {
                        const cW = weather.cW, cH = weather.cH;
                        curX = new Float32Array(N);
                        curY = new Float32Array(N);
                        curSpd = new Float32Array(N);
                        w1X = new Float32Array(N);
                        w1Y = new Float32Array(N);
                        w3X = new Float32Array(N);
                        w3Y = new Float32Array(N);
                        monIdx = new Float32Array(N);
                        easeCell = new Float32Array(N);
                        const sampleW = (arr, fx, fy) => {
                            const x0 = ((Math.floor(fx) % cW) + cW) % cW, x1 = (x0 + 1) % cW;
                            const y0 = Math.max(0, Math.min(cH - 1, Math.floor(fy))), y1 = Math.min(cH - 1, y0 + 1);
                            const tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
                            const r0 = y0 * cW, r1 = y1 * cW;
                            return (arr[r0 + x0] * (1 - tx) + arr[r0 + x1] * tx) * (1 - ty) + (arr[r1 + x0] * (1 - tx) + arr[r1 + x1] * tx) * ty;
                        };
                        const { curU, curV, U, V, monsoon } = weather;
                        for (let y = 0; y < H; y++) {
                            const fy = (y + 0.5) * cH / H - 0.5;
                            for (let x = 0; x < W; x++) {
                                const i = y * W + x;
                                if (shippingWater[i] !== 1)
                                    continue;
                                const fx = (x + 0.5) * cW / W - 0.5;
                                const cx0 = sampleW(curU, fx, fy), cy0 = -sampleW(curV, fx, fy);
                                const u1 = sampleW(U[1], fx, fy), v1 = -sampleW(V[1], fx, fy);
                                const u3 = sampleW(U[3], fx, fy), v3 = -sampleW(V[3], fx, fy);
                                const m1 = monsoon ? sampleW(monsoon[1], fx, fy) : 0;
                                const m3 = monsoon ? sampleW(monsoon[3], fx, fy) : 0;
                                const cs = Math.hypot(cx0, cy0);
                                const s1 = Math.hypot(u1, v1), s3 = Math.hypot(u3, v3);
                                curX[i] = cx0;
                                curY[i] = cy0;
                                curSpd[i] = cs;
                                w1X[i] = u1;
                                w1Y[i] = v1;
                                w3X[i] = u3;
                                w3Y[i] = v3;
                                // 季风逆转指数：冬夏风向反转且风速可观，或海陆季风分量冬夏差显著
                                const revCos = (s1 > 1.8 && s3 > 1.8) ? -(u1 * u3 + v1 * v3) / (s1 * s3) : 0;
                                const mDiff = Math.abs(m1 - m3);
                                const mon = clamp(Math.max(0, revCos) * 0.72 + clamp((mDiff - 0.45) / 2.2, 0, 1) * 0.55, 0, 1);
                                monIdx[i] = mon;
                                // 航道亲和度：强洋流带、强季风区与稳定信风/西风带更容易吸引远洋航道，无风带偏慢
                                const bestWind = Math.max(s1, s3);
                                const calm = bestWind < 2.4 ? 1.28 : 1;
                                const highway = 1 - Math.min(0.32, cs * 0.42 + mon * 0.16 + (bestWind > 5 ? 0.08 : 0));
                                easeCell[i] = calm * highway;
                            }
                        }
                    }
                    // 各向异性的海运步长代价（区分夏航季 s=1 与冬航季 s=3；内湖保持简单平滑代价）
                    const stepHeadingX = new Float64Array(H * 8), stepHeadingY = new Float64Array(H * 8);
                    for (let y = 0; y < H; y++) {
                        const cl = Math.max(0.12, cosL[y]);
                        for (let d = 0; d < 8; d++) {
                            const dxp = DX[d] * cl, dyp = DY[d], nrm = Math.hypot(dxp, dyp) || 1;
                            stepHeadingX[y * 8 + d] = dxp / nrm;
                            stepHeadingY[y * 8 + d] = dyp / nrm;
                        }
                    }
                    const laneCnt = new Uint16Array(N), laneDirX = new Float32Array(N), laneDirY = new Float32Array(N);
                    const seaStepMul = (i, j, y, d, seasonMode, isLake) => {
                        if (isLake || !hasWeather) {
                            const cf = dCoast[j] <= 1 ? 1.25 : 0.96;
                            return cf * (laneCnt[j] ? 0.7 : 1);
                        }
                        const hx = stepHeadingX[y * 8 + d], hy = stepHeadingY[y * 8 + d];
                        const cu = 0.5 * (curX[i] + curX[j]), cv = 0.5 * (curY[i] + curY[j]);
                        const cAlong = cu * hx + cv * hy;
                        const cNorm = clamp(cAlong / 0.46, -1.75, 1.95);
                        const curMul = Math.exp(-shipEra.curWeight * cNorm);
                        const wx = seasonMode === 1 ? 0.5 * (w1X[i] + w1X[j]) : 0.5 * (w3X[i] + w3X[j]);
                        const wy = seasonMode === 1 ? 0.5 * (w1Y[i] + w1Y[j]) : 0.5 * (w3Y[i] + w3Y[j]);
                        const wAlong = wx * hx + wy * hy, wSpd = Math.hypot(wx, wy);
                        const wNorm = clamp(wAlong / 8.2, -1.55, 1.55);
                        const calmPen = shipEra.calmPen > 0 && wSpd < 2.6 ? 1 + shipEra.calmPen * (1 - wSpd / 2.6) : 1;
                        const stormPen = shipEra.stormPen > 0 && wSpd > 14 && wAlong < -1.5 ? 1 + shipEra.stormPen * (wSpd - 14) : 1;
                        const windMul = Math.exp(-shipEra.windWeight * wNorm) * calmPen * stormPen;
                        const flowMul = clamp(curMul * windMul, shipEra.flowMin, shipEra.flowMax);
                        // 时代决定远洋能力：青铜/古典时代船只忌惮深海离岸；大航海时代借顺风洋流放开远洋；近现代蒸汽轮无惧无风带与深海
                        const reef = dCoast[j] <= 1 ? (shipEra.tier <= 1 ? 1.12 : 1.26) : 1;
                        let openPen = shipEra.openDeepMul;
                        if (shipEra.openPenBase > 0 && dCoast[j] > shipEra.openCoastBand) {
                            const extraOff = Math.min(18, dCoast[j] - shipEra.openCoastBand);
                            if (shipEra.tier <= 1) {
                                // 早期桨帆船离岸即大幅增阻，仅在顺风季风海区略微缓解
                                const relief = flowMul < 0.78 ? 0.65 : 1;
                                openPen = 1 + shipEra.openPenBase * extraOff * relief;
                            }
                            else if (shipEra.tier === 2) {
                                // 中世纪商船可在顺风海区离岸，但仍对大洋深处偏谨慎
                                openPen = flowMul < 0.80 ? 1 + shipEra.openPenBase * 0.35 * extraOff : 1 + shipEra.openPenBase * extraOff * clamp((flowMul - 0.72) / 0.65, 0.3, 1.15);
                            }
                            else {
                                // 大航海时代：顺流顺风的远洋不再被离岸惩罚压回海岸
                                openPen = flowMul < 0.86 ? shipEra.openDeepMul : 1 + shipEra.openPenBase * Math.min(12, extraOff) * clamp((flowMul - 0.82) / 0.65, 0, 1);
                            }
                        }
                        // 同向干道汇流成束；反向航道不吸附，从而在信风/西风与洋流环流带自然拉开双轨环线
                        let bundle = 1;
                        if (laneCnt[j] > 0) {
                            const align = laneDirX[j] * hx + laneDirY[j] * hy;
                            bundle = align > 0.35 ? 0.86 : align < -0.25 ? 1.03 : 0.96;
                        }
                        return flowMul * reef * openPen * bundle;
                    };
                    // 1) 按洋流/季风航道亲和度做海上成本 Voronoi，发现自然通航邻接
                    const label = new Int32Array(N).fill(-1), dist = new Float64Array(N).fill(Infinity), pred = new Int32Array(N).fill(-1), hp = new Heap(N);
                    portWater.forEach((p, k) => {
                        if (dist[p.cell] === 0)
                            return;
                        label[p.cell] = k;
                        dist[p.cell] = 0;
                        hp.push(p.cell, 0);
                    });
                    const sc2 = i => {
                        const coastal = dCoast[i] <= 1 ? (shipEra.tier <= 1 ? 1.15 : 1.35) : dCoast[i] <= 4 ? 1 : (shipEra.tier <= 1 ? 1 + 0.08 * Math.min(12, dCoast[i] - 3) : shipEra.steam ? 0.88 : 0.92);
                        if (hasWeather && shippingWater[i] === 1)
                            return coastal * (shipEra.steam ? (0.85 + 0.15 * easeCell[i]) : easeCell[i]);
                        return coastal;
                    };
                    while (hp.n) {
                        const i = hp.pop(), c = hp.top;
                        if (c !== dist[i])
                            continue;
                        const y = (i / W) | 0;
                        for (let d = 0; d < 8; d++) {
                            const j = NB[i * 8 + d];
                            if (j < 0 || shippingWater[j] !== shippingWater[i] || seaIce[j])
                                continue;
                            const len = DL[d] * (d === 1 || d === 6 ? 1 : 0.5 + 0.5 * cosL[y]);
                            const nc = c + len * sc2(j);
                            if (nc < dist[j]) {
                                dist[j] = nc;
                                label[j] = label[i];
                                pred[j] = i;
                                hp.push(j, nc);
                            }
                        }
                    }
                    const best = new Map();
                    for (let i = 0; i < N; i++) {
                        const a = label[i];
                        if (a < 0)
                            continue;
                        for (const d of [2, 4, 6, 7]) {
                            const j = NB[i * 8 + d];
                            if (j < 0 || shippingWater[i] !== shippingWater[j])
                                continue;
                            const b = label[j];
                            if (b < 0 || b === a)
                                continue;
                            const c = dist[i] + dist[j] + 1;
                            const key = a < b ? a * 65536 + b : b * 65536 + a;
                            const o = best.get(key);
                            if (!o || c < o[0])
                                best.set(key, a < b ? [c, i, j] : [c, j, i]);
                        }
                    }
                    // 2) 远洋枢纽候选：航程上限与枢纽规模随历史时代提升（古典仅近海季风，大航海跨洋，近现代蒸汽轮可全球跨洋直航）
                    const maxKm = shipEra.maxKm;
                    const maxOceanHubKm = shipEra.maxOceanHubKm;
                    // 用真实可通航海洋连通分量判断两座大港是否位于同一片连通海洋
                    const seaBody = new Int32Array(N).fill(-1);
                    if (shipEra.hubLimit > 0 && maxOceanHubKm > 0) {
                        const bfsQ = new Int32Array(N);
                        let bid = 0;
                        for (const p of portWater) {
                            if (p.lake || seaBody[p.cell] >= 0 || shippingWater[p.cell] !== 1 || seaIce[p.cell])
                                continue;
                            let head = 0, tail = 0;
                            seaBody[p.cell] = bid;
                            bfsQ[tail++] = p.cell;
                            while (head < tail) {
                                const u = bfsQ[head++];
                                for (let d = 0; d < 8; d++) {
                                    const v = NB[u * 8 + d];
                                    if (v >= 0 && seaBody[v] < 0 && shippingWater[v] === 1 && !seaIce[v]) {
                                        seaBody[v] = bid;
                                        bfsQ[tail++] = v;
                                    }
                                }
                            }
                            bid++;
                        }
                    }
                    // Neighbouring ports share a catchment. A smaller port on another
                    // coast can be a regional hub without outranking every port worldwide.
                    const hubPorts = [];
                    if (shipEra.hubLimit && maxOceanHubKm) {
                        const pool = portWater.map((p, idx) => ({ p, idx, distance: Infinity,
                            rank: 0.65 + tierRank(p.s) * 0.36 + 0.45 * pot[p.s.cell] + (p.s.ancientPort ? .75 : 0) +
                                (p.s.type === 'port' || p.s.type === 'island-port' ? 0.24 : 0) }))
                            .filter(h => !h.p.lake && seaBody[h.p.cell] >= 0);
                        const radius = Math.min(2400, maxOceanHubKm * 0.45);
                        while (hubPorts.length < shipEra.hubLimit && pool.length) {
                            let bestIndex = 0, bestScore = -1;
                            for (const [i, h] of pool.entries()) {
                                const score = h.rank * (0.12 + 0.88 * Math.min(1, h.distance / radius));
                                if (score > bestScore) { bestScore = score; bestIndex = i; }
                            }
                            const hub = pool.splice(bestIndex, 1)[0];
                            hubPorts.push(hub);
                            for (const h of pool) if (seaBody[h.p.cell] === seaBody[hub.p.cell])
                                h.distance = Math.min(h.distance, gcKm(h.p.cell, hub.p.cell));
                        }
                    }
                    for (let hi = 0; hi < hubPorts.length; hi++) {
                        const A = hubPorts[hi];
                        for (let hj = hi + 1; hj < hubPorts.length; hj++) {
                            const B = hubPorts[hj];
                            if (seaBody[A.p.cell] < 0 || seaBody[A.p.cell] !== seaBody[B.p.cell])
                                continue;
                            const key = A.idx < B.idx ? A.idx * 65536 + B.idx : B.idx * 65536 + A.idx;
                            if (best.has(key))
                                continue;
                            const gkm = gcKm(A.p.cell, B.p.cell);
                            if (gkm < 550 || gkm > maxOceanHubKm)
                                continue;
                            // 估测跨洋风流是否顺畅（取中点附近的流/风强度；大航海与近现代允许绕过半岛/海角连线）
                            const ay = (A.p.cell / W) | 0, ax = A.p.cell - ay * W;
                            const by = (B.p.cell / W) | 0, bx = B.p.cell - by * W;
                            let ddx = bx - ax;
                            if (ddx > W / 2) ddx -= W;
                            if (ddx < -W / 2) ddx += W;
                            const mx = ((Math.round(ax + ddx * 0.5) % W) + W) % W, my = Math.round((ay + by) * 0.5);
                            const mi = my * W + mx;
                            const midOpen = shippingWater[mi] === 1 && !seaIce[mi];
                            if (!midOpen && !shipEra.hubCrossLand)
                                continue;
                            const weatherEase = hasWeather && midOpen ? (shipEra.steam ? (0.86 + 0.14 * easeCell[mi]) : Math.min(1.05, easeCell[mi] * 1.05)) : (midOpen ? 1.0 : 1.18);
                            const estC = (gkm / cellKm) * weatherEase;
                            best.set(key, A.idx < B.idx ? [estC, -1, -1, 1] : [estC, -1, -1, 1]);
                        }
                    }
                    // 2b) 新大陆航线：掌握远洋航海（大航海帆船、蒸汽轮船）的时代，新大陆沿岸的主要港口各自与跨洋最近的旧大陆大港开辟跨洋航线。
                    //     新大陆港口多是部落聚落，排不进上面的大港枢纽，单靠枢纽对连接不到新大陆。
                    //     这些航线在历史时间线上要等到远洋航海与新大陆发现之后才开通，并决定哪些国家的船队最先抵达新大陆。
                    if (P.newWorld && shipEra.tier >= 3 && maxOceanHubKm > 0) {
                        const isNWPort = p => !p.lake && newW[p.s.cell] === 1 && seaBody[p.cell] >= 0;
                        const isOWPort = p => !p.lake && newW[p.s.cell] !== 1 && seaBody[p.cell] >= 0;
                        const rankOf = p => tierRank(p.s) * 1000 + (p.s.score || 0) + (p.s.type === 'port' || p.s.type === 'island-port' ? 400 : 0);
                        const nwPorts = portWater.map((p, idx) => ({ p, idx, rank: rankOf(p) })).filter(h => isNWPort(h.p)).sort((a, b) => b.rank - a.rank || a.idx - b.idx);
                        const owPorts = portWater.map((p, idx) => ({ p, idx, rank: rankOf(p) })).filter(h => isOWPort(h.p)).sort((a, b) => b.rank - a.rank || a.idx - b.idx).slice(0, 60);
                        // 新大陆登陆港：彼此相隔足够远，覆盖新大陆不同海岸
                        const nwPick = [], nwMax = shipEra.steam ? 7 : 5, nwGap = shipEra.steam ? 1300 : 1700;
                        for (const h of nwPorts) {
                            if (nwPick.length >= nwMax)
                                break;
                            if (nwPick.every(o => gcKm(o.p.cell, h.p.cell) >= nwGap))
                                nwPick.push(h);
                        }
                        const perNW = shipEra.steam ? 3 : 2;
                        for (const B of nwPick) {
                            const near = owPorts.filter(A => seaBody[A.p.cell] === seaBody[B.p.cell])
                                .map(A => ({ A, km: gcKm(A.p.cell, B.p.cell) }))
                                .filter(o => o.km >= 450 && o.km <= maxOceanHubKm)
                                .sort((a, b) => (a.km - a.A.rank * 0.35) - (b.km - b.A.rank * 0.35));
                            for (const { A, km } of near.slice(0, perNW)) {
                                const key = A.idx < B.idx ? A.idx * 65536 + B.idx : B.idx * 65536 + A.idx;
                                const prev = best.get(key);
                                const estC = km / cellKm;
                                best.set(key, [prev ? Math.min(prev[0], estC) : estC, prev ? prev[1] : -1, prev ? prev[2] : -1, 1, 1]);
                            }
                        }
                    }
                    const edges = [...best.entries()].map(([key, v]) => ({
                        a: Math.floor(key / 65536), b: key % 65536, c: v[0], i: v[1], j: v[2], hub: !!v[3], nw: !!v[4]
                    })).filter(ed => ed.c * cellKm < (ed.hub ? maxOceanHubKm : maxKm))
                        .sort((p, q2) => p.c - q2.c || p.a - q2.a || p.b - q2.b);
                    // 3) 选线：先以大港干线与自然通航骨架连通，再择优补全真正顺风省程的跨洋/季风干线，避免小港间密密麻麻硬连
                    const kk = Math.max(1, ROAD_NEIGHBORS[cfg.transport]);
                    const nP = portWater.length, par = new Int32Array(nP).map((_, i) => i), deg = new Int32Array(nP), padj = Array.from({ length: nP }, () => []);
                    const find = x => { while (par[x] !== x) {
                        par[x] = par[par[x]];
                        x = par[x];
                    } return x; };
                    const netDist = (a, b, lim) => { const d = new Map([[a, 0]]), hp2 = new Heap(64); hp2.push(a, 0); while (hp2.n) {
                        const u = hp2.pop(), du = hp2.top;
                        if (du !== d.get(u))
                            continue;
                        if (u === b)
                            return du;
                        if (du > lim)
                            break;
                        for (const [v, w] of padj[u]) {
                            const nd = du + w;
                            if (nd < (d.get(v) ?? Infinity)) {
                                d.set(v, nd);
                                hp2.push(v, nd);
                            }
                        }
                    } return Infinity; };
                    const chosen = [];
                    for (const ed of edges) {
                        const ra = find(ed.a), rb = find(ed.b);
                        const essential = ra !== rb;
                        const majorPair = tierRank(portWater[ed.a].s) + tierRank(portWater[ed.b].s) >= 3;
                        const detourRatio = ed.hub ? (shipEra.steam ? 1.32 : 1.48) : majorPair ? 1.38 : 1.55;
                        const degLim = majorPair ? kk + (shipEra.steam ? 2 : 1) : Math.min(2, kk);
                        if (essential)
                            par[ra] = rb;
                        else if (!ed.nw && (Math.min(deg[ed.a], deg[ed.b]) >= degLim || netDist(ed.a, ed.b, ed.c * detourRatio) <= ed.c * detourRatio))
                            continue;
                        deg[ed.a]++;
                        deg[ed.b]++;
                        padj[ed.a].push([ed.b, ed.c]);
                        padj[ed.b].push([ed.a, ed.c]);
                        chosen.push({ ...ed, essential });
                    }
                    // 4) 有向季风与洋流 A*：对每一对港口同时推演“夏航季 / 冬航季”的去程与返程
                    const stamp = new Int32Array(N), gS = new Float64Array(N), from = new Int32Array(N), hpA = new Heap(4096);
                    let stampN = 0;
                    const hWeight = shipEra.hWeight;
                    const hx = (i, t) => {
                        const yi = (i / W) | 0, yt = (t / W) | 0;
                        let dx = Math.abs((i - yi * W) - (t - yt * W));
                        dx = Math.min(dx, W - dx);
                        return Math.hypot(dx * Math.min(cosL[yi], cosL[yt]), yi - yt) * hWeight;
                    };
                    const routeDir = (s0, t0, seasonMode, isLake, maxIter = shipEra.maxIter) => {
                        stampN++;
                        hpA.n = 0;
                        stamp[s0] = stampN;
                        gS[s0] = 0;
                        from[s0] = -1;
                        hpA.push(s0, hx(s0, t0));
                        for (let it = 0; hpA.n && it < maxIter; it++) {
                            const i = hpA.pop();
                            if (i === t0)
                                break;
                            const gi = gS[i], y = (i / W) | 0;
                            for (let d = 0; d < 8; d++) {
                                const j = NB[i * 8 + d];
                                if (j < 0 || shippingWater[j] !== shippingWater[i] || seaIce[j])
                                    continue;
                                const len = DL[d] * (d === 1 || d === 6 ? 1 : 0.5 + 0.5 * cosL[y]);
                                const ng = gi + len * seaStepMul(i, j, y, d, seasonMode, isLake);
                                if (stamp[j] === stampN && ng >= gS[j])
                                    continue;
                                stamp[j] = stampN;
                                gS[j] = ng;
                                from[j] = i;
                                hpA.push(j, ng + hx(j, t0));
                            }
                        }
                        if (stamp[t0] !== stampN)
                            return null;
                        const path = [];
                        for (let x = t0; x >= 0; x = from[x])
                            path.push(x);
                        path.reverse();
                        // 统计该航段的真实距离、平均顺流/顺风增益与季风指数
                        let km = 0, rawLen = 0, curAssist = 0, windAssist = 0, monSum = 0;
                        for (let k = 1; k < path.length; k++) {
                            const a = path[k - 1], b = path[k];
                            const stepKm = gcKm(a, b);
                            km += stepKm;
                            const ya = (a / W) | 0, xa = a - ya * W, yb = (b / W) | 0, xb = b - yb * W;
                            let dx = xb - xa;
                            if (dx > W / 2) dx -= W;
                            if (dx < -W / 2) dx += W;
                            const dy = yb - ya, cl = Math.max(0.12, cosL[ya]);
                            const dxp = dx * cl, nrm = Math.hypot(dxp, dy) || 1;
                            rawLen += nrm;
                            if (hasWeather && !isLake) {
                                const ux = dxp / nrm, uy = dy / nrm;
                                const cu = 0.5 * (curX[a] + curX[b]), cv = 0.5 * (curY[a] + curY[b]);
                                const wx = seasonMode === 1 ? 0.5 * (w1X[a] + w1X[b]) : 0.5 * (w3X[a] + w3X[b]);
                                const wy = seasonMode === 1 ? 0.5 * (w1Y[a] + w1Y[b]) : 0.5 * (w3Y[a] + w3Y[b]);
                                curAssist += (cu * ux + cv * uy) * stepKm;
                                windAssist += (wx * ux + wy * uy) * stepKm;
                                monSum += monIdx[b] * stepKm;
                            }
                        }
                        const denom = Math.max(1, km);
                        return {
                            path, km, cost: gS[t0], season: seasonMode,
                            avgMul: rawLen > 0 ? gS[t0] / rawLen : 1,
                            curScore: curAssist / denom,
                            windScore: windAssist / denom,
                            monScore: monSum / denom
                        };
                    };
                    const recordLane = (path, weight = 1) => {
                        for (let k = 1; k < path.length; k++) {
                            const a = path[k - 1], b = path[k];
                            const ya = (a / W) | 0, xa = a - ya * W, yb = (b / W) | 0, xb = b - yb * W;
                            let dx = xb - xa;
                            if (dx > W / 2) dx -= W;
                            if (dx < -W / 2) dx += W;
                            const dy = yb - ya, dxp = dx * Math.max(0.12, cosL[ya]), nrm = Math.hypot(dxp, dy) || 1;
                            const ux = dxp / nrm, uy = dy / nrm;
                            const prev = laneCnt[b];
                            const next = prev + weight;
                            laneDirX[b] = (laneDirX[b] * prev + ux * weight) / next;
                            laneDirY[b] = (laneDirY[b] * prev + uy * weight) / next;
                            laneCnt[b] = Math.min(65000, next);
                        }
                    };
                    const pathDivergence = (pA, pB) => {
                        const samples = 14;
                        let sum = 0, maxD = 0, cnt = 0;
                        const stepB = Math.max(1, Math.floor(pB.length / 40));
                        for (let s = 2; s < samples - 1; s++) {
                            const ca = pA[Math.floor(s * (pA.length - 1) / samples)];
                            const ya = (ca / W) | 0, xa = ca - ya * W;
                            let bestD = Infinity;
                            for (let j = 0; j < pB.length; j += stepB) {
                                const cb = pB[j], yb = (cb / W) | 0, xb = cb - yb * W;
                                let dx = Math.abs(xa - xb);
                                dx = Math.min(dx, W - dx);
                                const dd = Math.hypot(dx * cosL[ya], ya - yb);
                                if (dd < bestD)
                                    bestD = dd;
                            }
                            if (bestD < Infinity) {
                                sum += bestD;
                                if (bestD > maxD)
                                    maxD = bestD;
                                cnt++;
                            }
                        }
                        return { mean: cnt ? sum / cnt : 0, max: maxD };
                    };
                    function localPassage(ed, limitKm) {
                        if (ed.i < 0 || ed.j < 0) return null;
                        const fromA = [], fromB = [], A = portWater[ed.a], B = portWater[ed.b];
                        for (let k = ed.i; k >= 0; k = pred[k]) fromA.push(k);
                        for (let k = ed.j; k >= 0; k = pred[k]) fromB.push(k);
                        const path = fromA.reverse().concat(fromB);
                        let km = 0, offshore = 0;
                        for (let i = 1; i < path.length; i++) {
                            km += gcKm(path[i - 1], path[i]);
                            offshore = Math.max(offshore, dCoast[path[i]] * cellKm);
                        }
                        if (km > limitKm || (!A.lake && shipEra.tier <= 1 && offshore > 180)) return null;
                        return { a: A.k, b: B.k, cells: [A.s.cell, ...path, B.s.cell], km,
                            imp: 'regional', mode: 'sea', lake: A.lake, flow: A.lake ? 'lake' : 'coastal', oneWay: false, season: 0 };
                    }
                    // Keep alternate local approaches for ports cut off by the fine shoreline.
                    const primaryPairs = new Set(chosen.map(ed => ed.a * 65536 + ed.b));
                    const reserves = new Uint8Array(nP);
                    for (const ed of edges) {
                        if (ed.i < 0 || ed.j < 0 || (reserves[ed.a] >= 2 && reserves[ed.b] >= 2) || primaryPairs.has(ed.a * 65536 + ed.b)) continue;
                        const link = localPassage(ed, Math.min(1550, maxKm));
                        if (link) { coastalAlternatives.push(link); reserves[ed.a]++; reserves[ed.b]++; }
                    }
                    // 大港干线先铺，奠定洋流与季风主航道；中小港口随后并入主航道
                    chosen.sort((p, q2) => (tierRank(portWater[q2.a].s) + tierRank(portWater[q2.b].s)) - (tierRank(portWater[p.a].s) + tierRank(portWater[p.b].s)) || p.c - q2.c);
                    for (const ed of chosen) {
                        const A = portWater[ed.a], B = portWater[ed.b];
                        const isLake = A.lake || B.lake;
                        const imp = (tierRank(A.s) + tierRank(B.s) >= 3 || ed.hub) ? 'trunk' : 'regional';
                        const laneW = imp === 'trunk' ? 2 : 1;
                        if (!isLake && ed.c * cellKm < 400 && !ed.hub) {
                            const local = localPassage(ed, Math.min(420, maxKm));
                            if (local && local.cells.every(cell => dCoast[cell] * cellKm <= 100)) {
                                local.imp = imp;
                                recordLane(local.cells.slice(1, -1), laneW);
                                seaRoutes.push(local);
                                continue;
                            }
                        }
                        if (isLake || !hasWeather) {
                            let res = routeDir(A.cell, B.cell, 1, isLake, 180000);
                            const local = res ? { a: A.k, b: B.k, cells: [A.s.cell, ...res.path, B.s.cell], km: res.km,
                                mode: 'sea', lake: isLake, flow: isLake ? 'lake' : 'coastal', oneWay: false, season: 0 } : localPassage(ed, maxKm);
                            if (local && local.km <= maxKm) {
                                local.imp = imp;
                                recordLane(local.cells.slice(1, -1), laneW);
                                seaRoutes.push(local);
                            }
                            continue;
                        }
                        // 对海洋航段分别试算夏航季与冬航季的去程 A→B 与返程 B→A
                        const ab1 = routeDir(A.cell, B.cell, 1, false), ab3 = routeDir(A.cell, B.cell, 3, false);
                        const ab = (!ab1 || (ab3 && ab3.cost < ab1.cost)) ? ab3 : ab1;
                        const ba1 = routeDir(B.cell, A.cell, 1, false), ba3 = routeDir(B.cell, A.cell, 3, false);
                        const ba = (!ba1 || (ba3 && ba3.cost < ba1.cost)) ? ba3 : ba1;
                        if (!ab && !ba) {
                            const local = localPassage(ed, maxKm);
                            if (local) { local.imp = imp; seaRoutes.push(local); }
                            continue;
                        }
                        // 航程上限校验：避免早期时代绕出远超当时船只能力的超远洋航线
                        const routeCapKm = (ed.hub ? maxOceanHubKm : maxKm) * 1.28;
                        const bestKm = Math.min(ab ? ab.km : Infinity, ba ? ba.km : Infinity);
                        if (bestKm > routeCapKm && !(ed.essential && bestKm <= Math.max(maxKm * 1.4, 1500)))
                            continue;
                        // 非必需捷径若去返双程都严重逆风逆流（无季风/洋流助力），舍弃硬连
                        if (!ed.essential && !ed.nw && ab && ba && Math.min(ab.avgMul, ba.avgMul) > shipEra.rejectAvgMul)
                            continue;
                        if (ab && ba) {
                            const div = pathDivergence(ab.path, ba.path);
                            const minKm = Math.min(ab.km, ba.km);
                            const divScale = W / 1088;
                            const isGyreSplit = shipEra.gyreSplit && minKm >= 480 && div.mean >= 6.5 * divScale && div.max >= 12 * divScale;
                            const isIndSplit = isInd && minKm >= 2400 && div.mean >= 11.0 * divScale && div.max >= 20 * divScale;
                            if (isGyreSplit || isIndSplit) {
                                // 洋流/信风/西风环流双轨：去程与返程分别顺着不同的流带与风带弯曲成环
                                recordLane(ab.path, laneW);
                                recordLane(ba.path, laneW);
                                seaRoutes.push({ a: A.k, b: B.k, cells: [A.s.cell].concat(ab.path, [B.s.cell]), km: ab.km, imp, mode: 'sea', lake: false, flow: 'gyre', oneWay: true, season: ab.season });
                                seaRoutes.push({ a: B.k, b: A.k, cells: [B.s.cell].concat(ba.path, [A.s.cell]), km: ba.km, imp, mode: 'sea', lake: false, flow: 'gyre', oneWay: true, season: ba.season });
                            }
                            else {
                                // 季风往返航道：冬夏换季反航、处于真正季风逆转海区且换季带来可观省程；否则按洋流主干或沿岸航线归类
                                const abOther = ab === ab1 ? ab3 : ab1;
                                const baOther = ba === ba1 ? ba3 : ba1;
                                const abGain = abOther ? (abOther.cost - ab.cost) / Math.max(1e-6, abOther.cost) : 0;
                                const baGain = baOther ? (baOther.cost - ba.cost) / Math.max(1e-6, baOther.cost) : 0;
                                const monsoonFlip = minKm >= 260 && ab.season !== ba.season && Math.max(ab.monScore, ba.monScore) >= 0.34 && (abGain >= 0.10 || baGain >= 0.10);
                                const pick = ab.cost <= ba.cost ? ab : ba;
                                const fromPort = pick === ab ? A : B, toPort = pick === ab ? B : A;
                                const strongCur = minKm >= 260 && pick.curScore >= 0.14;
                                const flow = monsoonFlip ? 'monsoon' : strongCur ? 'current' : 'coastal';
                                const oneWay = !monsoonFlip && (Math.abs(ab.avgMul - ba.avgMul) > 0.24 || (strongCur && Math.abs(ab.cost - ba.cost) / Math.max(1e-6, Math.min(ab.cost, ba.cost)) > 0.18));
                                recordLane(pick.path, laneW);
                                seaRoutes.push({ a: fromPort.k, b: toPort.k, cells: [fromPort.s.cell].concat(pick.path, [toPort.s.cell]), km: pick.km, imp, mode: 'sea', lake: false, flow, oneWay, season: pick.season });
                            }
                        }
                        else {
                            const pick = ab || ba, fromPort = ab ? A : B, toPort = ab ? B : A;
                            recordLane(pick.path, laneW);
                            seaRoutes.push({ a: fromPort.k, b: toPort.k, cells: [fromPort.s.cell].concat(pick.path, [toPort.s.cell]), km: pick.km, imp, mode: 'sea', lake: false, flow: pick.curScore >= 0.16 ? 'current' : 'coastal', oneWay: true, season: pick.season });
                        }
                    }
                }
            }
            return { allNodes, roads: retainedRoads, reserveRoads, ports, seaRoutes, coastalAlternatives };
        }
        function countryTransport(draft) {
            const ports = settlements.map((site, i) => [site, i]).filter(([s]) => s.type === 'port' || s.type === 'island-port' || s.type === 'lake-port' || s.coastalTrue);
            const cityIndex = new Map(settlements.map((s, i) => [s.creation, i]));
            const seaRoutes = [];
            for (const road of draft) {
                if (road.kind !== 'water' || road.needsRebuild || !cityIndex.has(road.a) || !cityIndex.has(road.b))
                    continue;
                let km = 0;
                for (let i = 2; i < road.pts.length; i += 2) {
                    let dx = road.pts[i] - road.pts[i - 2];
                    dx -= W * Math.round(dx / W);
                    const dy = road.pts[i + 1] - road.pts[i - 1], lat = (0.5 - (road.pts[i + 1] + road.pts[i - 1]) / (2 * H)) * Math.PI;
                    km += cellKm * Math.hypot(dx * Math.cos(lat), dy);
                }
                seaRoutes.push({ a: cityIndex.get(road.a), b: cityIndex.get(road.b), km });
            }
            return { roads: draftLandRoutes(draft), ports, seaRoutes, coastalAlternatives: [] };
        }
        const network = options.countryRoads ? countryTransport(options.countryRoads) : transportNetwork(settlements, true, true);
        const { roads, ports, seaRoutes } = network;
        const allNodes = 'allNodes' in network ? network.allNodes : undefined;
        const roadTier = new Uint8Array(N);
        for (const r of roads) {
            const t = r.imp === 'trunk' ? 1 : r.imp === 'regional' ? 2 : 3;
            for (const c of r.cells)
                if (!roadTier[c] || roadTier[c] > t)
                    roadTier[c] = t;
        }
        const accessFinal = accessibility(roads, ports.map(([s]) => s.cell));
        // 桥梁：道路穿越 2 级以上河流
        // ================= 9. 国家 =================
        progress('人文 · 国家形成', 0.92);
        const urban = settlements.filter(s => s.tier !== 'site');
        const byCiv = new Map();
        for (const s of urban) {
            const c = civ[s.cell];
            if (c > 0) {
                if (!byCiv.has(c))
                    byCiv.set(c, []);
                byCiv.get(c).push(s);
            }
        }
        for (const a of byCiv.values())
            a.sort((p, q2) => q2.score - p.score);
        let stateCount = Math.min(cfg.countries, urban.length);
        const civPop = new Map(), civUrb = new Map(), civAcc = new Map();
        for (let i = 0; i < N; i++) {
            const c = civ[i];
            if (!byCiv.has(c))
                continue;
            civPop.set(c, (civPop.get(c) || 0) + weight[i]);
            civAcc.set(c, (civAcc.get(c) || 0) + weight[i] * accessFinal[i]);
        }
        for (const [c, a] of byCiv)
            civUrb.set(c, a.reduce((s, x) => s + x.score, 0));
        const shares = m => { const t = [...m.values()].reduce((a, b) => a + b, 0) || 1; return new Map([...m].map(([k, v]) => [k, v / t])); };
        const sP = shares(civPop), sU = shares(civUrb), sA = shares(civAcc);
        const profileMul = c => ({ pastoral: 0.7, 'new-world': 0.55, tribal: 0.75, maritime: 1.15, highland: 1.1, agrarian: 1 })[subsistence[c - 1]] || 1;
        const qw = new Map([...byCiv.keys()].map(c => [c, (0.46 * sP.get(c) + 0.36 * sU.get(c) + 0.18 * (sA.get(c) || 0)) * profileMul(c)]));
        const quotas = new Map();
        {
            const keys = [...byCiv.keys()];
            const tw = keys.reduce((s, c) => s + qw.get(c), 0) || 1;
            let used = 0;
            const rem = [];
            for (const c of keys) {
                const exact = stateCount * qw.get(c) / tw;
                let v = Math.max(1, Math.floor(exact));
                v = Math.min(v, byCiv.get(c).length);
                quotas.set(c, v);
                used += v;
                rem.push([exact - Math.floor(exact), c]);
            }
            rem.sort((a, b) => b[0] - a[0]);
            for (const [, c] of rem) {
                if (used >= stateCount)
                    break;
                if (quotas.get(c) < byCiv.get(c).length) {
                    quotas.set(c, quotas.get(c) + 1);
                    used++;
                }
            }
            stateCount = used;
        }
        // 状态形成场
        const { stateFr, stateTrans, maxDen } = administrativeCosts(accessFinal, language);
        // 有治理的核心腹地（有界可达）
        const urbanSeeds = urban.filter(s => civ[s.cell] > 0).map(s => ({ cell: s.cell, strength: 1, domain: civ[s.cell] }));
        const nuclei = territory(urbanSeeds, { valid: domain, friction: stateFr, trans: stateTrans, road: accessFinal, owner: civ, max: 11.5 * kmScale * 3 }).labels;
        if (P.newWorld) {
            const nwSeeds = urbanSeeds.filter(sd => newW[sd.cell]);
            if (nwSeeds.length) {
                const nw = territory(nwSeeds, { valid: domain, friction: stateFr, trans: stateTrans, road: accessFinal, owner: civ, max: 11.5 * kmScale * 9 }).labels;
                for (let i = 0; i < N; i++)
                    if (nw[i] && newW[i])
                        nuclei[i] = 1;
            }
        }
        // 无国家边疆（游牧、部族与弱治理带）
        const FRONTIER_FS = 2.3; // 约相当于类地世界三成的可居土地；草原荒漠、密林冻原多的世界边疆更广
        const frontier = new Uint8Array(N);
        {
            let nwFront = 0;
            if (era !== 'industrial')
                for (let i = 0; i < N; i++)
                    if (newW[i] && domain[i] && !nuclei[i])
                        nwFront++;
            // 边疆的多少由地理决定：人烟稀少、交通不便、土地贫瘠的草原、荒漠、密林、冻原与高山才是无国家的边疆（不再按问卷给定的比例划出）
            const legacyTarget = Number.isFinite(cfg.tribal) ? Math.max(0, Math.round(validCount * cfg.tribal) - nwFront) : null;
            const prop = new Float32Array(N);
            for (let i = 0; i < N; i++)
                if (domain[i]) {
                    const b = biome[i];
                    prop[i] = 0.94 * (1 - density[i] / maxDen) + 0.76 * (1 - accessFinal[i]) + 0.56 * (1 - pot[i]) + 0.48 * (b === 3 || b === 9 ? 1 : 0) + 0.42 * (b === 7 || b === 8 ? 1 : 0) + 0.32 * (b === 2 || b === 4 || b === 5 || b === 10 || b === 11 || b === 13 ? 1 : 0) + 0.58 * (b === 1 || b === 12 ? 1 : 0) + 0.42 * clamp((eN[i] - 0.42) / 0.34, 0, 1) + 0.3 * clamp((0.1 - annualN[i]) / 0.1, 0, 1) + 0.28 * (civ[i] <= 0 ? 1 : 0) - 0.16 * clamp(order[i] / 5, 0, 1);
                }
            const r = Math.max(4, Math.round(Math.min(W, H) / 54 * 1.4));
            const sup = boxBlur(Float32Array.from(domain), r), mac = boxBlur(prop, r);
            const fs = new Float32Array(N);
            for (let i = 0; i < N; i++)
                if (domain[i]) {
                    let mx = 0;
                    for (let d = 0; d < 8; d++)
                        mx = Math.max(mx, stateTrans[d * N + i]);
                    fs[i] = 0.82 * (sup[i] > 1e-6 ? mac[i] / sup[i] : 0) + 0.18 * prop[i] + 0.012 * mx;
                }
            const protectedC = new Uint8Array(N);
            for (const s of urban) {
                protectedC[s.cell] = 1;
                for (let d = 0; d < 8; d++) {
                    const j = NB[s.cell * 8 + d];
                    if (j >= 0)
                        protectedC[j] = 1;
                }
            }
            const cand = [];
            for (let i = 0; i < N; i++) {
                if (!domain[i] || protectedC[i] || nuclei[i])
                    continue;
                const rel = density[i] / Math.max(meanDensity, 1e-9);
                const settled = rel >= 0.75 || (rel >= 0.45 && (accessFinal[i] >= 0.25 || pot[i] >= 0.45));
                if (settled)
                    continue;
                cand.push(i);
            }
            cand.sort((a, b) => fs[b] - fs[a]);
            const take = legacyTarget !== null ? Math.min(legacyTarget, cand.length) : cand.filter(i => fs[i] >= FRONTIER_FS).length;
            for (let k = 0; k < take; k++)
                frontier[cand[k]] = 1;
            // 新大陆：未治理部分全部为边疆
            for (let i = 0; i < N; i++)
                if (newW[i] && domain[i] && !nuclei[i] && era !== 'industrial')
                    frontier[i] = 1;
            // 去掉零碎小块
            const comp = components(frontier), size = new Int32Array(comp.count + 1);
            for (let i = 0; i < N; i++)
                size[comp[i]]++;
            const minC = Math.max(12, Math.round(validCount * 0.0004));
            for (let i = 0; i < N; i++)
                if (frontier[i] && size[comp[i]] < minC)
                    frontier[i] = 0;
        }
        const governed = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            governed[i] = domain[i] && !frontier[i] && civ[i] > 0 ? 1 : 0;
        // 城市腹地（控制区）→ 按自然分隔切成微区
        const ctrlSeeds = urban.filter(s => governed[s.cell]).map(s => ({ cell: s.cell, strength: clamp(0.92 + 0.18 * s.score + 0.12 * accessFinal[s.cell], 0.82, 1.35), domain: civ[s.cell], s }));
        const CT = territory(ctrlSeeds, { valid: governed, friction: stateFr, trans: stateTrans, road: accessFinal, owner: civ });
        // 自然分隔：跨越强屏障（≥ 阈值）的邻接被切断
        const BARRIER = 14 * 0.35;
        const region = new Int32Array(N).fill(0);
        let nReg = 0;
        {
            const st = new Int32Array(N);
            for (let s = 0; s < N; s++) {
                if (!CT.labels[s] || region[s])
                    continue;
                nReg++;
                let t = 0;
                st[t++] = s;
                region[s] = nReg;
                const lb = CT.labels[s];
                while (t) {
                    const i = st[--t];
                    for (const d of [1, 3, 4, 6]) {
                        const j = NB[i * 8 + d];
                        if (j < 0 || region[j] || CT.labels[j] !== lb)
                            continue;
                        if (stateTrans[d * N + i] >= BARRIER)
                            continue;
                        region[j] = nReg;
                        st[t++] = j;
                    }
                }
            }
        }
        // 合并过碎的微区（< 3 格）到同腹地邻区
        const regCtrl = new Int32Array(nReg + 1), regSize = new Int32Array(nReg + 1), regRes = new Float64Array(nReg + 1), regCiv = new Int32Array(nReg + 1), regArea = new Float64Array(nReg + 1);
        for (let i = 0; i < N; i++) {
            const r = region[i];
            if (!r)
                continue;
            regCtrl[r] = CT.labels[i];
            regSize[r]++;
            regCiv[r] = civ[i];
            regArea[r] += area[(i / W) | 0];
            regRes[r] += 0.52 * density[i] / maxDen + 0.28 * pot[i] + 0.2 * accessFinal[i];
        }
        for (let i = 0; i < N; i++) {
            const r = region[i];
            if (!r || regSize[r] >= 3)
                continue;
            for (const d of [1, 3, 4, 6]) {
                const j = NB[i * 8 + d];
                if (j >= 0 && region[j] && region[j] !== r && regCtrl[region[j]] === regCtrl[r] && regSize[region[j]] >= 3) {
                    region[i] = region[j];
                    break;
                }
            }
        }
        // 区块邻接图
        const edgesMap = new Map();
        for (let i = 0; i < N; i++) {
            const a = region[i];
            if (!a)
                continue;
            for (const d of [4, 6]) {
                const j = NB[i * 8 + d];
                if (j < 0)
                    continue;
                const b = region[j];
                if (!b || b === a || regCiv[a] !== regCiv[b])
                    continue;
                const key = a < b ? a * 1048576 + b : b * 1048576 + a;
                let ed = edgesMap.get(key);
                if (!ed) {
                    ed = { a: Math.min(a, b), b: Math.max(a, b), n: 0, sum: 0, hard: 0, road: 0, min: Infinity };
                    edgesMap.set(key, ed);
                }
                const v = stateTrans[d * N + i] / 0.35;
                ed.n++;
                ed.sum += v;
                if (v >= 5)
                    ed.hard++;
                ed.road += Math.min(accessFinal[i], accessFinal[j]);
                ed.min = Math.min(ed.min, v);
            }
        }
        const gEdges = [...edgesMap.values()].map(ed => { const mean = ed.sum / ed.n, hard = ed.hard / ed.n, rd = ed.road / ed.n; return { ...ed, mean, hardShare: hard, roadShare: rd, cross: Math.max(0.25, 0.85 + 0.62 * ed.min * 0.2 + 0.1 * mean * 0.2 + 0.85 * hard - 0.55 * rd) }; });
        const adj = Array.from({ length: nReg + 1 }, () => []);
        gEdges.forEach(ed => { adj[ed.a].push([ed.b, ed]); adj[ed.b].push([ed.a, ed]); });
        // 区块之间的行进天数估计
        const regDays = ed => { const dist = 0.5 * (Math.sqrt(regArea[ed.a]) + Math.sqrt(regArea[ed.b])); const r = clamp(ed.roadShare, 0, 1); return Math.max(0.01, dist * ((1 - r) / AD.walk + r / AD.road) * (1 + 0.12 * ed.cross)); };
        // 选择国家核心（跨自然分区优先）
        const cores = [];
        for (const [c, list] of byCiv) {
            const quota = quotas.get(c) || 0;
            if (!quota)
                continue;
            let cells = 0;
            for (let i = 0; i < N; i++)
                if (governed[i] && civ[i] === c)
                    cells++;
            const minD = Math.max(1, Math.sqrt(Math.max(cells, 1) / quota) * 0.42 * 1.6);
            const ranked = list.filter(s => region[s.cell]).sort((a, b) => (b.score + 0.3 * accessFinal[b.cell] + (b.tier === 'metropolis' ? 0.16 : b.tier === 'city' ? 0.08 : 0)) - (a.score + 0.3 * accessFinal[a.cell] + (a.tier === 'metropolis' ? 0.16 : a.tier === 'city' ? 0.08 : 0)));
            const sel = [], def = [];
            for (const s of ranked) {
                if (sel.length >= quota)
                    break;
                if (sel.every(o => region[o.cell] !== region[s.cell] && gdist(o.cell, s.cell) >= minD))
                    sel.push(s);
                else
                    def.push(s);
            }
            for (const s of def) {
                if (sel.length >= quota)
                    break;
                if (sel.every(o => region[o.cell] !== region[s.cell]))
                    sel.push(s);
            }
            sel.forEach(s => cores.push({ s, civ: c }));
        }
        // 国家实力
        {
            const byC = new Map();
            cores.forEach(k => { if (!byC.has(k.civ))
                byC.set(k.civ, []); byC.get(k.civ).push(k); });
            for (const [c, list] of byC) {
                const vals = list.map(k => k.s.score), lo = Math.min(...vals), span = Math.max(Math.max(...vals) - lo, 1e-12);
                const sorted = list.slice().sort((a, b) => b.s.score - a.s.score);
                const major = Math.max(1, Math.round(list.length * 0.18));
                list.forEach(k => { k.strength = clamp(0.72 + 0.6 * (k.s.score - lo) / span + 0.24 * accessFinal[k.s.cell] + (sorted.indexOf(k) < major ? 0.35 : 0) + (k.s.cell === civSeeds[c - 1].cell ? 0.4 : 0), 0.68, 1.75); });
            }
        }
        // 区块图上的国家扩张（优先队列近似原版同步轮次）
        function formStates(coreList) {
            const owner = new Int32Array(nReg + 1), cost = new Float64Array(nReg + 1).fill(Infinity), days = new Float64Array(nReg + 1).fill(Infinity), depth = new Int32Array(nReg + 1);
            const nS = coreList.length, res = new Float64Array(nS + 1), cnt = new Int32Array(nS + 1), budget = new Float64Array(nS + 1), cap = new Float64Array(nS + 1);
            const meanArea = regArea.reduce((a, b) => a + b, 0) / Math.max(1, nReg);
            const hp = new Heap(1024), prop = [];
            coreList.forEach((k, idx) => { const st = idx + 1, r = region[k.s.cell]; if (owner[r])
                return; owner[r] = st; cost[r] = 0; days[r] = 0; res[st] = Math.max(0.05, regRes[r]); cnt[st] = 1; budget[st] = AD.response * k.strength * (1 + 0.18 * Math.log1p(regRes[r] / 10)) * (era === 'industrial' ? 3.5 : 1); });
            // 软容量：同文明区块数 × 实力权重
            {
                const civRegions = new Map();
                for (let r = 1; r <= nReg; r++)
                    civRegions.set(regCiv[r], (civRegions.get(regCiv[r]) || 0) + 1);
                const byC = new Map();
                coreList.forEach((k, idx) => { if (!byC.has(k.civ))
                    byC.set(k.civ, []); byC.get(k.civ).push(idx + 1); });
                for (const [c, sts] of byC) {
                    const w = sts.map(st => Math.pow(coreList[st - 1].strength, 1.35) * Math.pow(Math.max(0.2, regRes[region[coreList[st - 1].s.cell]] / 10), 0.28));
                    const tw = w.reduce((a, b) => a + b, 0);
                    sts.forEach((st, k) => cap[st] = Math.max(1, (civRegions.get(c) || 1) * w[k] / tw));
                }
            }
            const score = (st, parent, target, ed) => {
                const k = coreList[st - 1], power = k.strength * (1 + 0.16 * Math.log1p(res[st]));
                const load = cnt[st] / cap[st], dep = depth[parent] + 1;
                const travel = (0.5 + Math.sqrt(Math.max(1, regArea[target]) / meanArea)) / Math.max(0.35, power);
                const nd = days[parent] + regDays(ed);
                return cost[parent] + ed.cross + travel + 0.3 * load * load + 0.055 * dep * dep - 0.16 * Math.log1p(regRes[target]) - 0.1 * Math.log1p(ed.n) + 0.6 * nd / Math.max(1, budget[st]);
            };
            const offer = (parent) => { const st = owner[parent]; for (const [t, ed] of adj[parent]) {
                if (owner[t])
                    continue;
                const nd = days[parent] + regDays(ed);
                if (nd > budget[st])
                    continue;
                prop.push([st, parent, t, ed]);
                hp.push(prop.length - 1, score(st, parent, t, ed));
            } };
            for (let r = 1; r <= nReg; r++)
                if (owner[r])
                    offer(r);
            while (hp.n) {
                const pi = hp.pop(), sv = hp.top;
                const [st, parent, t, ed] = prop[pi];
                if (owner[t])
                    continue;
                const now = score(st, parent, t, ed);
                if (now > sv + 1e-9 && hp.n && now > hp.v[0]) {
                    prop.push([st, parent, t, ed]);
                    hp.push(prop.length - 1, now);
                    continue;
                }
                owner[t] = st;
                cost[t] = now;
                days[t] = days[parent] + regDays(ed);
                depth[t] = depth[parent] + 1;
                cnt[st]++;
                res[st] += regRes[t];
                offer(t);
            }
            return { owner, days, budget };
        }
        let F = formStates(cores);
        // 边界整定：把开阔接缝上的边缘区块转给邻国，使边界落在可防御的屏障上
        function settle(owner, coreList) {
            const coreReg = new Set(coreList.map(k => region[k.s.cell]));
            const members = new Map();
            for (let r = 1; r <= nReg; r++)
                if (owner[r]) {
                    if (!members.has(owner[r]))
                        members.set(owner[r], new Set());
                    members.get(owner[r]).add(r);
                }
            const energy = (r, cand) => { let en = 0; for (const [nbR, ed] of adj[r]) {
                const lw = 1 + 0.1 * Math.log1p(ed.n);
                if (owner[nbR] === cand)
                    en += Math.max(0, 0.18 * ed.mean * 0.2 + 1.8 * ed.hardShare) * lw;
                else
                    en += (4.5 * (1 - ed.hardShare) + 0.3 * Math.max(0, 5 - ed.mean * 0.2) + 0.05) * lw;
            } return en; };
            const connectedWithout = (r, st) => { const rem = members.get(st); if (!rem || rem.size <= 1)
                return false; const start = [...rem].find(x => x !== r); const seen = new Set([start]), stack = [start]; while (stack.length) {
                const c = stack.pop();
                for (const [nbR] of adj[c])
                    if (nbR !== r && rem.has(nbR) && !seen.has(nbR)) {
                        seen.add(nbR);
                        stack.push(nbR);
                    }
            } return seen.size === rem.size - 1; };
            for (let pass = 0; pass < 6; pass++) {
                let moved = 0;
                for (let r = 1; r <= nReg; r++) {
                    const def = owner[r];
                    if (!def || coreReg.has(r))
                        continue;
                    const cands = new Set();
                    for (const [nbR] of adj[r])
                        if (owner[nbR] && owner[nbR] !== def)
                            cands.add(owner[nbR]);
                    if (!cands.size)
                        continue;
                    const cur = energy(r, def);
                    let best = def, bv = cur - 0.6;
                    for (const c of cands) {
                        const v = energy(r, c);
                        if (v < bv) {
                            bv = v;
                            best = c;
                        }
                    }
                    if (best !== def && connectedWithout(r, def)) {
                        owner[r] = best;
                        members.get(def).delete(r);
                        members.get(best).add(r);
                        moved++;
                    }
                }
                if (!moved)
                    break;
            }
            return owner;
        }
        F.owner = settle(F.owner, cores);
        // 每格国家
        let state = new Int16Array(N).fill(-1);
        for (let i = 0; i < N; i++)
            if (region[i] && F.owner[region[i]])
                state[i] = F.owner[region[i]] - 1;
        // 孤立的有城市区块：海运连接到母国（在响应天数内），否则独立城邦
        const cityByRegion = new Map();
        urban.forEach(s => { const r = region[s.cell]; if (r && !F.owner[r]) {
            if (!cityByRegion.has(r) || cityByRegion.get(r).score < s.score)
                cityByRegion.set(r, s);
        } });
        const extraCores = [];
        for (const [r, s] of cityByRegion) {
            let attached = false;
            const myPorts = seaRoutes.filter(sr => settlements[sr.a] === s || settlements[sr.b] === s);
            for (const sr of myPorts) {
                const other = settlements[sr.a] === s ? settlements[sr.b] : settlements[sr.a];
                const st = state[other.cell];
                if (st >= 0 && sr.km / AD.sea < F.budget[st + 1] * 0.5 && civ[other.cell] === civ[s.cell]) { // 同文明海外领地
                    const stack = [r], seen = new Set([r]);
                    while (stack.length) {
                        const c = stack.pop();
                        F.owner[c] = st + 1;
                        for (const [nbR] of adj[c])
                            if (!F.owner[nbR] && !seen.has(nbR)) {
                                seen.add(nbR);
                                stack.push(nbR);
                            }
                    }
                    attached = true;
                    break;
                }
            }
            if (!attached && regSize[r] >= 2)
                extraCores.push({ s, civ: civ[s.cell], strength: 0.8, island: true });
        }
        if (extraCores.length) {
            const base = cores.length;
            extraCores.forEach((k, idx) => { const st = base + idx + 1; const stack = [region[k.s.cell]], seen = new Set(stack); let n = 0; while (stack.length && n < 40) {
                const c = stack.pop();
                if (F.owner[c])
                    continue;
                F.owner[c] = st;
                n++;
                for (const [nbR] of adj[c])
                    if (!F.owner[nbR] && !seen.has(nbR)) {
                        seen.add(nbR);
                        stack.push(nbR);
                    }
            } });
            cores.push(...extraCores);
        }
        state.fill(-1);
        for (let i = 0; i < N; i++)
            if (region[i] && F.owner[region[i]])
                state[i] = F.owner[region[i]] - 1;
        // 仍未分配的有治理土地 → 边疆
        for (let i = 0; i < N; i++)
            if (domain[i] && state[i] < 0)
                frontier[i] = 1;
        // 去掉无供养的小国：人口过少且只有一个区块 → 并入同文明邻国或成为边疆
        {
            const sPop = new Float64Array(cores.length), sReg = new Int32Array(cores.length);
            for (let i = 0; i < N; i++)
                if (state[i] >= 0)
                    sPop[state[i]] += weight[i];
            for (let r = 1; r <= nReg; r++)
                if (F.owner[r])
                    sReg[F.owner[r] - 1]++;
            const minPop = 0.0006;
            cores.forEach((k, st) => { if (sPop[st] >= minPop || sReg[st] > 2)
                return; k.dead = true; });
            for (let r = 1; r <= nReg; r++) {
                const st = F.owner[r] - 1;
                if (st < 0 || !cores[st].dead)
                    continue;
                let best = -1;
                for (const [nbR, ed] of adj[r]) {
                    const o = F.owner[nbR] - 1;
                    if (o >= 0 && !cores[o].dead && regCiv[nbR] === regCiv[r] && (best === -1 || ed.cross < best[1]))
                        best = [o, ed.cross];
                }
                F.owner[r] = best !== -1 ? best[0] + 1 : 0;
            }
        }
        // 重新编号
        const alive = cores.map((k, i) => [k, i]).filter(([k]) => !k.dead);
        const remap = new Int32Array(cores.length).fill(-1);
        alive.forEach(([, i], n) => remap[i] = n);
        const finalCores = alive.map(([k]) => k);
        state.fill(-1);
        for (let i = 0; i < N; i++)
            if (region[i] && F.owner[region[i]]) {
                const st = remap[F.owner[region[i]] - 1];
                if (st >= 0)
                    state[i] = st;
            }
        for (let i = 0; i < N; i++) {
            frontier[i] = domain[i] && state[i] < 0 ? 1 : 0;
        }
        // 无路可达的远方不算实控：从首都沿道路计行程天数，超出行政响应很多、且离本国道路网很远的格子剥离为边疆（仍为名义宣称，交给部族）
        {
            const roadD = new Uint8Array(N).fill(255), q = [];
            for (let i = 0; i < N; i++)
                if (roadTier[i] && state[i] >= 0) {
                    roadD[i] = 0;
                    q.push(i);
                }
            for (let h = 0; h < q.length; h++) {
                const i = q[h];
                if (roadD[i] >= 6)
                    continue;
                for (let d = 0; d < 8; d++) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || state[j] !== state[i] || roadD[j] <= roadD[i] + 1)
                        continue;
                    roadD[j] = roadD[i] + 1;
                    q.push(j);
                }
            }
            const hp = new Heap(N), dd = new Float64Array(N).fill(Infinity);
            finalCores.forEach(k => { if (state[k.s.cell] < 0)
                return; dd[k.s.cell] = 0; hp.push(k.s.cell, 0); });
            while (hp.n) {
                const i = hp.pop(), c = hp.top;
                if (c !== dd[i])
                    continue;
                const st = state[i], y = (i / W) | 0;
                for (let d = 0; d < 8; d++) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || state[j] !== st)
                        continue;
                    const len = DL[d] * cellKm * (d === 1 || d === 6 ? 1 : 0.5 + 0.5 * cosL[y]);
                    const sp = roadTier[j] ? AD.road : AD.walk / Math.max(1, stateFr[j] * 0.5);
                    const nc = c + len / sp;
                    if (nc < dd[j]) {
                        dd[j] = nc;
                        hp.push(j, nc);
                    }
                }
            }
            let released = 0;
            for (let i = 0; i < N; i++) {
                const st = state[i];
                if (st < 0)
                    continue;
                const k = finalCores[st];
                if (i === k.s.cell)
                    continue;
                const bud = AD.response * k.strength * (era === 'industrial' ? 3.5 : 1) * 0.35;
                if (isFinite(dd[i]) && dd[i] > bud * (G.debugSociety && G.debugSociety.k || 2.2) && roadD[i] > (G.debugSociety && G.debugSociety.r || 5)) { /* 海外领地（陆路不可达）保留 */
                    state[i] = -1;
                    frontier[i] = domain[i] || land[i] && !ice[i] ? 1 : 0;
                    released++;
                }
            }
            if (G.debugSociety) {
                G.debugSociety.released = released;
                let own = 0;
                for (let i = 0; i < N; i++)
                    if (state[i] >= 0)
                        own++;
                G.debugSociety.owned = own;
            }
        }
        const nK = finalCores.length;
        finalCores.forEach((k, st) => { state[k.s.cell] = st; frontier[k.s.cell] = 0; k.s.capital = st; });
        function attachNearshoreIslands(province, claimed) {
            // 近海岛屿归属：小岛（< 60 格）在国家海岸 250 km 内并入该国最近的省；450 km 内为名义宣称
            {
                const comp = components(land), csize = new Map(), cstate = new Map();
                for (let i = 0; i < N; i++)
                    if (comp[i]) {
                        csize.set(comp[i], (csize.get(comp[i]) || 0) + 1);
                        if (state[i] >= 0)
                            cstate.set(comp[i], 1);
                    }
                const dist = new Float32Array(N).fill(Infinity), src = new Int32Array(N).fill(-1), hp = new Heap(N), maxD = 450 / cellKm;
                for (let i = 0; i < N; i++)
                    if (state[i] >= 0) {
                        dist[i] = 0;
                        src[i] = i;
                        hp.push(i, 0);
                    }
                while (hp.n) {
                    const i = hp.pop(), d = dist[i];
                    for (let k = 0; k < 8; k++) {
                        const j = NB[i * 8 + k];
                        if (j < 0)
                            continue;
                        const nd = d + DL[k];
                        if (nd > maxD || nd >= dist[j])
                            continue;
                        if (land[j] && state[j] < 0 && cstate.get(comp[j]))
                            continue;
                        dist[j] = nd;
                        src[j] = src[i];
                        if (!land[j] || state[j] < 0)
                            hp.push(j, nd);
                    }
                }
                for (let i = 0; i < N; i++) {
                    if (!land[i] || ice[i] || state[i] >= 0 || src[i] < 0 || cstate.get(comp[i]))
                        continue;
                    const st = state[src[i]];
                    if (dist[i] * cellKm <= 250 && (csize.get(comp[i]) || 0) < 60) {
                        state[i] = st;
                        frontier[i] = 0;
                        if (province)
                            province[i] = province[src[i]];
                        if (claimed)
                            claimed[i] = st;
                    }
                    else if (claimed)
                        claimed[i] = st;
                }
            }
        }
        function countryRows(cityCounts) {
            const kPop = new Float64Array(nK), kArea = new Float64Array(nK), kRegions = new Int32Array(nK);
            const grassArea = new Float64Array(nK), forestArea = new Float64Array(nK);
            for (let i = 0; i < N; i++)
                if (state[i] >= 0) {
                    kPop[state[i]] += weight[i] * popTotal;
                    const a = area[(i / W) | 0];
                    kArea[state[i]] += a;
                    grassArea[state[i]] += a * grazing[i] / 255;
                    forestArea[state[i]] += a * woodland[i] / 255;
                }
            for (let r = 1; r <= nReg; r++) {
                const st = F.owner[r] ? remap[F.owner[r] - 1] : -1;
                if (st >= 0)
                    kRegions[st]++;
            }
            const maxPopByCiv = new Map();
            finalCores.forEach((k, st) => maxPopByCiv.set(k.civ, Math.max(maxPopByCiv.get(k.civ) || 0, kPop[st])));
            return finalCores.map((k, st) => {
                const sub = subsistence[k.civ - 1], cities = cityCounts[st];
                let form = 'monarchy';
                const area = Math.max(1, kArea[st]);
                const pasture = 0.65 * grassArea[st] / area + 0.35 * pastureOf(k.s.cell);
                const woods = 0.65 * forestArea[st] / area + 0.35 * woodland[k.s.cell] / 255;
                const autonomy = cfg.nomadShare / 0.25;
                if (cities <= 6 && nr() < Math.min(0.93, smoothstep(0.21, 0.73, pasture) * (sub === 'pastoral' ? 1 : 0.78) * autonomy))
                    form = 'nomadic';
                else if (sub === 'new-world' || sub === 'tribal' || (cities <= 3 && nr() < smoothstep(0.33, 0.75, woods) * 0.8 * autonomy))
                    form = cities <= 2 ? 'chiefdom' : 'league';
                else if (cities <= 1 || k.island)
                    form = sub === 'maritime' ? 'cityRepublic' : 'cityRepublic';
                else if (sub === 'maritime' && cities <= 6)
                    form = nr() < 0.5 ? 'republic' : 'league';
                if (kPop[st] >= (maxPopByCiv.get(k.civ) || 0) && kRegions[st] >= 10 && kPop[st] > popTotal * 0.03)
                    form = 'empire';
                const lib = libAt(k.s.cell), titles = lib.t[form] || lib.t.monarchy || ['国'];
                // 君主国按大小分级：小国（≤3 城，或不到本文明最大国四分之一的人口）用王国之下一级的后缀（公国、伯国、雅尔国……），文化里不设这一级的大小都叫同一个后缀（国、汗国……）
                const duchy = form === 'monarchy' && lib.t.duchy && lib.t.duchy.length && (cities <= 3 || kPop[st] < (maxPopByCiv.get(k.civ) || 0) * 0.25) ? lib.t.duchy : null;
                const base = draw(lib, 'states'), r0 = nr(), title = duchy ? duchy[Math.floor(r0 * duchy.length)] : titles[Math.floor(r0 * titles.length)];
                const FORM = { monarchy: '君主制王国', empire: '帝国', republic: '共和国', cityRepublic: '城邦', nomadic: '游牧政权', chiefdom: '酋邦', league: '联盟' };
                return { name: base + title, short: base, bare: G.CultureExt && G.CultureExt.bareName ? G.CultureExt.bareName(base) : base, form, formLabel: FORM[form], capital: settlements.indexOf(k.s), civ: k.civ - 1, culture: k.civ - 1, language: Math.max(0, language[k.s.cell] - 1), religion: Math.max(0, religionRaw[k.s.cell] - 1), pop: Math.round(kPop[st]), area: Math.round(kArea[st]), cities: cities, strength: k.strength };
            });
        }
        if (theme === 'country') {
            const cityCounts = new Uint32Array(nK);
            for (const site of urban)
                if (state[site.cell] >= 0)
                    cityCounts[state[site.cell]]++;
            attachNearshoreIslands(null, null);
            const countries = countryRows(cityCounts);
            const religions = siteReligion ? siteReligion.seeds.map(s => ({ ...s.row, creation: s.row.id })) : religionRows();
            progress('人文 · 山川形便', 0.97);
            const countryF = G.Borders.countryBoundaries(P, Hy, Cl, state, land, cfg.seed, urban);
            return { W, H, land, country: state, countryF, countries, religion: asLayer(religionRaw), religions };
        }
        // ================= 10. 省份 =================
        progress('人文 · 省份', 0.93);
        function partitionProvinces(state, nK, urban, { stateFr, stateTrans }, accessFinal, targetCount, allowSeedTowns = !options.transportCities) {
            const factor = [0.65, 1, 1.4][cfg.admin] || 1;
            const sCities = Array.from({ length: nK }, () => []), sArea = new Float64Array(nK), sPop2 = new Float64Array(nK);
            urban.forEach(s => { const st = state[s.cell]; if (st >= 0)
                sCities[st].push(s); });
            for (let i = 0; i < N; i++)
                if (state[i] >= 0) {
                    sArea[state[i]] += area[(i / W) | 0];
                    sPop2[state[i]] += weight[i];
                }
            const totPop2 = sPop2.reduce((a, b) => a + b, 0);
            const provTarget = Math.max(nK, targetCount || Math.round(urban.length * 0.32 * factor));
            // 先有国家、再分省：每个国家按“人口为主、面积兜底”定省数；城市不够时在人口相对集中处新设县城为省会
            const provSeeds = [], provState = [], provSeat = [], newSeats = [];
            const sCells = Array.from({ length: nK }, () => []);
            for (let i = 0; i < N; i++)
                if (state[i] >= 0 && !ice[i])
                    sCells[state[i]].push(i);
            const cellsPerProv = sCells.reduce((a, b) => a + b.length, 0) / Math.max(1, provTarget);
            for (let st = 0; st < nK; st++) {
                const cells = sCells[st];
                if (!cells.length)
                    continue;
                const list = sCities[st].slice().sort((a, b) => Number(b.capital === st) - Number(a.capital === st) || b.score - a.score);
                const popShare = sPop2[st] / Math.max(1e-9, totPop2);
                const nPop = provTarget * popShare, nArea = cells.length / (cellsPerProv * 2.6); // 稀疏地区的省最多约为平均面积的 2.6 倍
                let n = Math.round(Math.max(nPop * 0.85 + nArea * 0.15, nArea));
                const jit = ((st * 2654435761) >>> 0) / 4294967296 - 0.5, floorN = cells.length >= 30 ? (0.95 * Math.log2(cells.length / 18) + jit) * Math.sqrt(factor) : 1; // 面积保底随面积连续增长（对数），带个体差异
                if (!targetCount)
                    n = Math.max(n, Math.round(floorN));
                else if (nK === 1)
                    n = targetCount;
                n = Math.max(1, Math.min(n, Math.floor(cells.length / 9) || 1));
                const meanDen = sPop2[st] / Math.max(1e-9, sArea[st]);
                const relDen = c => Math.min(3, (weight[c] / area[(c / W) | 0]) / Math.max(1e-12, meanDen));
                const sepAt = (c, base) => base * Math.max(0.35, Math.min(2.2, Math.pow(1 / Math.max(0.05, relDen(c)), 0.5)));
                const chosen = list.length ? [list[0]] : [];
                let sep = Math.sqrt(sArea[st] / n) / cellKm * 0.62;
                for (let pass = 0; pass < 5 && chosen.length < n; pass++) {
                    for (const c0 of list) {
                        if (chosen.length >= n)
                            break;
                        if (chosen.includes(c0))
                            continue;
                        if (chosen.every(o => gdist(o.cell, c0.cell) >= Math.min(sepAt(o.cell, sep), sepAt(c0.cell, sep))))
                            chosen.push(c0);
                    }
                    sep *= 0.72;
                }
                // 补足：在离现有省会最远、且人口相对集中的地方新设县城
                const seedCells = chosen.map(c0 => c0.cell);
                while (allowSeedTowns && chosen.length < n) {
                    let best = -1, bv = -1, bd = 0;
                    for (let k = 0; k < cells.length; k += cells.length > 3000 ? 2 : 1) {
                        const c = cells[k];
                        let md = seedCells.length ? Infinity : 1e3;
                        for (const o of seedCells) {
                            const d = gdist(o, c);
                            if (d < md)
                                md = d;
                        }
                        const v = md * Math.pow(0.3 + relDen(c), 0.35) * (0.6 + 0.4 * hab[c]);
                        if (v > bv) {
                            bv = v;
                            best = c;
                            bd = md;
                        }
                    }
                    if (best < 0 || (seedCells.length && bd < 3.5))
                        break;
                    let c = best, cv = -1;
                    {
                        const y0 = (best / W) | 0, x0 = best - y0 * W;
                        for (let dy = -2; dy <= 2; dy++)
                            for (let dx = -2; dx <= 2; dx++) {
                                const yy = y0 + dy;
                                if (yy < 0 || yy >= H)
                                    continue;
                                const j = yy * W + ((x0 + dx) % W + W) % W;
                                if (state[j] !== st || ice[j])
                                    continue;
                                const v = seatScore(hab[j], pot[j], oceanCoast[j], order[j]);
                                if (v > cv) {
                                    cv = v;
                                    c = j;
                                }
                            }
                    }
                    const seat = { cell: c, score: 0.3, type: oceanCoast[c] ? 'port' : order[c] ? 'river-city' : 'market', tier: 'town', role: 'seat', newSeat: true };
                    if (!settleOnLand(seat))
                        break;
                    newSeats.push(seat);
                    chosen.push(seat);
                    seedCells.push(c);
                }
                chosen.forEach((c0, k) => { provSeeds.push({ cell: c0.cell, strength: k === 0 ? 1.15 : 1, domain: st + 1 }); provState.push(st); provSeat.push(c0); c0.seat = provSeeds.length - 1; });
            }
            const stOwner = new Int32Array(N);
            for (let i = 0; i < N; i++)
                stOwner[i] = state[i] + 1;
            const stateValid = Uint8Array.from(state, v => v >= 0 ? 1 : 0);
            // 省域扩张：人口越稠密代价越高 → 稠密区的省小而紧凑，稀疏区的省辽阔
            const provFr = new Float32Array(N);
            {
                let md = 0;
                for (let i = 0; i < N; i++)
                    if (density[i] > md)
                        md = density[i];
                for (let i = 0; i < N; i++)
                    provFr[i] = stateFr[i] * (1 + 2.2 * Math.sqrt(density[i] / Math.max(1e-9, md)));
            }
            const PV = territory(provSeeds, { valid: stateValid, friction: provFr, trans: stateTrans, road: accessFinal, owner: stOwner });
            const province = new Int16Array(N).fill(-1);
            for (let i = 0; i < N; i++)
                if (state[i] >= 0)
                    province[i] = PV.labels[i] ? PV.labels[i] - 1 : -1;
            // 飞地：取同国最近省
            for (let i = 0; i < N; i++)
                if (state[i] >= 0 && province[i] < 0) {
                    const st = state[i];
                    let b = -1, bd = 1e9;
                    provSeeds.forEach((p, k) => { if (provState[k] !== st)
                        return; const dd = gdist(p.cell, i); if (dd < bd) {
                        bd = dd;
                        b = k;
                    } });
                    province[i] = b;
                }
            return { province, provSeeds, provState, provSeat, newSeats, sCities };
        }
        function provincesWithin(draft, movement, access, urban, siteScore, nameAt, seatScores) {
            const countries = draft.countries;
            const index = new Map(countries.map((c, i) => [c.creation, i]));
            const coarse = new Int32Array(N).fill(-1), fine = new Int32Array(FW * P.H).fill(-1);
            const first = new Int32Array(countries.length).fill(-1);
            for (let i = 0; i < N; i++) {
                const f = Math.floor(i / W) * 2 * FW + (i % W) * 2;
                let best = -1, votes = 0;
                for (const j of [f, f + 1, f + FW, f + FW + 1]) {
                    const id = draft.country[j], owner = index.get(id);
                    if (!draft.land[j] || owner === undefined)
                        continue;
                    fine[j] = owner;
                    if (first[owner] < 0)
                        first[owner] = j;
                    const weight = Number(draft.country[f] === id) + Number(draft.country[f + 1] === id) +
                        Number(draft.country[f + FW] === id) + Number(draft.country[f + FW + 1] === id);
                    if (weight > votes) {
                        best = owner;
                        votes = weight;
                    }
                }
                coarse[i] = best;
            }
            const sites = draft.cities.length ? draft.cities.map(c => {
                const cell = Math.floor(c.y) * W + ((Math.floor(c.x) % W + W) % W);
                return { cell, score: Number.isFinite(siteScore[cell]) ? siteScore[cell] : 0,
                    capital: c.capital ? coarse[cell] : undefined };
            }).filter(s => s.cell >= 0 && s.cell < N && coarse[s.cell] >= 0) : urban.filter(s => coarse[s.cell] >= 0).map(s => ({ ...s }));
            const { province, provSeeds, provState } = partitionProvinces(coarse, countries.length, sites, movement, access, draft.count, true);
            const byCountry = countries.map(() => []);
            provState.forEach((st, k) => byCountry[st].push(k));
            // A country can occupy only the minority pixels of every 2x2 block.
            // Give it its own province, including islands smaller than one simulation cell.
            for (let st = 0; st < countries.length; st++)
                if (!byCountry[st].length && first[st] >= 0) {
                    const f = first[st], cell = (Math.floor(f / FW) >> 1) * W + ((f % FW) >> 1);
                    byCountry[st].push(provSeeds.length);
                    provSeeds.push({ cell });
                    provState.push(st);
                }
            const provinces = provSeeds.map((s, k) => ({ name: nameAt(s.cell), country: provState[k], cell: s.cell }));
            const fixed = draft.cities.map(c => ({ x: c.x * 2, y: c.y * 2 }));
            const provinceF = G.Borders.provinceBoundaries(P, Hy, fine, province, provinces, fixed, cfg.seed, new Int32Array(fine.length));
            return { human: { W: FW, H: P.H, land: draft.land, layers: { country: fine, province: provinceF } },
                countries, province, seatScores, provinces, cities: [] };
        }
        const generatedProvinces = options.countryDraft && provincesWithin(options.countryDraft, { stateFr, stateTrans }, accessFinal, urban, siteScore, cell => draw(libAt(cell), 'provinces'), provinceSeatScores({ hab, pot, oceanCoast, order }));
        const { province, provSeeds, provState, provSeat, newSeats, sCities } = partitionProvinces(state, nK, urban, { stateFr, stateTrans }, accessFinal);
        for (const seat of newSeats)
            settlements.push(seat);
        // 接入路网：沿道路代价寻最近的既有道路，修一条地方道路（新设县城、边塞共用）
        function linkToRoads(site) {
            const dist = new Map(), pred = new Map(), hp = new Heap(256);
            dist.set(site.cell, 0);
            hp.push(site.cell, 0);
            let hit = -1;
            while (hp.n) {
                const i = hp.pop(), c = hp.top;
                if (c > dist.get(i))
                    continue;
                if (roadTier[i] && i !== site.cell) {
                    hit = i;
                    break;
                }
                if (c > 400)
                    break;
                for (let d = 0; d < 8; d++) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || roadFr[j] === Infinity)
                        continue;
                    const nc = c + 0.5 * (roadFr[i] + roadFr[j]) * DL[d];
                    if (nc < (dist.has(j) ? dist.get(j) : Infinity)) {
                        dist.set(j, nc);
                        pred.set(j, i);
                        hp.push(j, nc);
                    }
                }
            }
            if (hit < 0)
                return false;
            const path = [];
            let x = hit;
            while (x !== undefined) {
                path.push(x);
                x = pred.get(x);
            }
            path.reverse();
            const a = allNodes.push({ cell: site.cell, kind: 'city', s: site }) - 1, b = allNodes.push({ cell: hit, kind: 'junction' }) - 1;
            roads.push({ a, b, cells: path, imp: 'local', mode: 'road' });
            for (const c of path)
                if (!roadTier[c])
                    roadTier[c] = 3;
            return true;
        }
        for (const seat of newSeats) {
            linkToRoads(seat);
        }
        // ================= 11. 名义宣称与实际治理 =================
        progress('人文 · 疆域与治理', 0.94);
        const claimSeeds = [], claimed = new Int16Array(N).fill(-1);
        for (let i = 0; i < N; i++)
            if (state[i] >= 0) {
                claimed[i] = state[i];
                for (const d of [1, 3, 4, 6]) {
                    const j = NB[i * 8 + d];
                    if (j >= 0 && frontier[j]) {
                        claimSeeds.push({ cell: i, strength: 1, domain: 0, st: state[i] });
                        break;
                    }
                }
            }
        const claimValid = new Uint8Array(N);
        for (let i = 0; i < N; i++)
            claimValid[i] = (frontier[i] || (land[i] && ice[i] === 0 && state[i] >= 0)) ? 1 : 0;
        if (claimSeeds.length) {
            const CLM = territory(claimSeeds, { valid: claimValid, friction: stateFr, trans: stateTrans, max: 11.5 * kmScale * 7 });
            for (let i = 0; i < N; i++)
                if (frontier[i] && CLM.labels[i])
                    claimed[i] = claimSeeds[CLM.labels[i] - 1].st;
        }
        attachNearshoreIslands(province, claimed);
        // 实际治理：从首都出发的行程天数（道路加速），超出响应预算的比例
        const gov = new Uint8Array(N), govDays = new Float32Array(N).fill(Infinity);
        {
            const hp = new Heap(N), dd = new Float64Array(N).fill(Infinity);
            finalCores.forEach((k, st) => { dd[k.s.cell] = 0; hp.push(k.s.cell, 0); });
            while (hp.n) {
                const i = hp.pop(), c = hp.top;
                if (c !== dd[i])
                    continue;
                const st = state[i];
                const y = (i / W) | 0;
                for (let d = 0; d < 8; d++) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || state[j] !== st)
                        continue;
                    const len = DL[d] * cellKm * (d === 1 || d === 6 ? 1 : 0.5 + 0.5 * cosL[y]);
                    const sp = roadTier[j] ? AD.road : AD.walk / Math.max(1, stateFr[j] * 0.5);
                    const nc = c + len / sp;
                    if (nc < dd[j]) {
                        dd[j] = nc;
                        hp.push(j, nc);
                    }
                }
            }
            for (let i = 0; i < N; i++)
                if (state[i] >= 0) {
                    govDays[i] = dd[i];
                    const k = finalCores[state[i]];
                    const bud = AD.response * k.strength * (era === 'industrial' ? 3.5 : 1) * 0.35;
                    gov[i] = Math.round(255 * clamp(1.1 - dd[i] / bud, 0.12, 1));
                }
        }
        // ================= 12. 边塞、关隘与商镇 =================
        progress('人文 · 边塞与商镇', 0.945);
        const late = islandCamps;
        if (!options.transportCities) {
            const near = (c, r) => settlements.some(s => gdist(s.cell, c) <= r) || late.some(s => gdist(s.cell, c) <= r);
            // 边界防御设施由历史阶段结合实际疆界、道路绕行与供养条件建立。
            const jn = [];
            {
                const cnt = new Uint8Array(N);
                for (const r of roads)
                    for (const c of r.cells)
                        if (cnt[c] < 255)
                            cnt[c]++;
                for (let i = 0; i < N; i++)
                    if (cnt[i] >= 3 && state[i] >= 0 && domain[i])
                        jn.push(i);
            }
            jn.sort((a, b) => accessFinal[b] - accessFinal[a]);
            let trade = 0;
            for (const c of jn) {
                if (trade >= Math.round(lateReserve * 0.5))
                    break;
                if (near(c, 5))
                    continue;
                late.push({ cell: c, score: 0.35, type: 'market', tier: 'town', role: 'trade' });
                trade++;
            }

        }
        // ================= 13. 命名（文化库） =================
        progress('人文 · 文化库命名', 0.95);
        // 河名、湖名一律带通名：库里的音译名（卡尔巴赫、普里普亚特）和库用完后组合出的名字（苏奥、高特）原本没有“河 / 江 / 川 / 水”，
        // 地图上分不清是河是地。通名取该文化库自己最常用的那个（日本库 → 川，汉语库 → 河 / 江 / 水，音译库 → 河），按名字定，不占随机数（同一种子其余地名不变）
        const RIVER_END = /(河|江|川|水|溪|涧|渠|泾|藏布)$/, LAKE_END = /(湖|泊|潭|池|淖|淖尔|诺尔|错|潟|沼|泽|陂|海|荡|塘|洼|淀)$/;
        const endCache = new Map();
        const genericOf = (lib, key, re, chars, dflt, name) => {
            const ck = lib.id + ':' + key;
            let w = endCache.get(ck);
            if (!w) {
                w = {};
                for (const n of lib.n[key] || []) {
                    const m = re.exec(n);
                    if (m && chars.includes(m[1]))
                        w[m[1]] = (w[m[1]] || 0) + 1;
                }
                endCache.set(ck, w);
            }
            const ks = Object.keys(w);
            if (!ks.length)
                return dflt;
            const tot = ks.reduce((a, k) => a + w[k], 0);
            let h = 0;
            for (const ch of name)
                h = (h * 31 + ch.codePointAt(0)) >>> 0;
            let t = (h % 1000) / 1000 * tot;
            for (const k of ks) {
                t -= w[k];
                if (t < 0)
                    return k;
            }
            return ks[0];
        };
        const riverName = (lib) => { const n = draw(lib, 'rivers'); return RIVER_END.test(n) || /[a-zA-Z]/.test(n) ? n : n + genericOf(lib, 'rivers', RIVER_END, ['河', '江', '川', '水'], '河', n); };
        const lakeName = (lib) => { const n = draw(lib, 'lakes'); return LAKE_END.test(n) || /[a-zA-Z]/.test(n) ? n : n + genericOf(lib, 'lakes', LAKE_END, ['湖', '池', '沼', '泽'], '湖', n); };
        const allSettlements = settlements.concat(late.filter(settleOnLand));
        nameSettlements(allSettlements);
        // 国家政体与名称
        const countries = countryRows(sCities.map(cities => cities.length));
        const provinces = provSeeds.map((p, k) => ({ name: draw(libAt(p.cell), 'provinces'), country: provState[k], seat: settlements.indexOf(provSeat[k]) }));
        const cultures = cultureRows(), languages = languageRows(), religions = religionRows();
        // ---------- 蛮族与羁縻 ----------
        // 称谓取自文化库：t.nomad（游牧部族）、t.tribe（部落）、t.jimi（羁縻制度）；库里没有时用通用称谓
        const TT = (lib, key, def) => (lib && lib.t && Array.isArray(lib.t[key]) && lib.t[key].length ? lib.t[key] : def);
        const pickT = (a) => a[Math.floor(nr() * a.length)];
        const rootName = (lib) => {
            const C = lib.c && lib.c.roots && lib.c.roots.length ? lib.c : G.CultureExt.autoComposition(lib);
            for (let t = 0; t < 40; t++) {
                const w = t % 2 ? pickT(C.roots) + pickT(C.roots) : (C.prefixes && C.prefixes.length ? pickT(C.prefixes) : '') + pickT(C.roots);
                if (w.length >= 2 && w.length <= 4 && !usedNames.has(w)) {
                    usedNames.add(w);
                    return w;
                }
            }
            return pickT(C.roots) + pickT(C.roots);
        };
        const groupInfo = (lab, keep) => {
            const info = new Map();
            for (let i = 0; i < N; i++) {
                const g = lab[i];
                if (!g || (keep && !keep(i, g)))
                    continue;
                let o = info.get(g);
                if (!o) {
                    o = { n: 0, pop: 0, sx: 0, sy: 0, x0: i % W, best: i, steppe: 0, desert: 0, forest: 0, coast: 0, high: 0, cells: [] };
                    info.set(g, o);
                }
                const y = (i / W) | 0;
                let x = i - y * W;
                if (x - o.x0 > W / 2)
                    x -= W;
                if (o.x0 - x > W / 2)
                    x += W;
                o.n++;
                o.pop += weight[i];
                o.sx += x;
                o.sy += y;
                o.cells.push(i);
                if (weight[i] > weight[o.best])
                    o.best = i;
                const b = biome[i], kk = kop[i];
                if (kk === 5 || kk === 6 || b === 3)
                    o.steppe++;
                else if (b === 7 || b === 8)
                    o.desert++;
                if (b === 2 || b === 4 || b === 5 || b === 10 || b === 11 || b === 13)
                    o.forest++;
                if (oceanCoast[i])
                    o.coast++;
                if (eN[i] > 0.4)
                    o.high++;
            }
            return info;
        };
        const centreOf = (o) => ({ x: ((((o.sx / o.n) % W) + W) % W + 0.5) * 2, y: (o.sy / o.n + 0.5) * 2 });
        // 1) 蛮族：无主的可居土地（含无路可达而被剥离的远方）。草原荒漠 → 游牧；森林 → 部落；山地、海岸各有其称
        const tribe = new Int16Array(N).fill(-1), tribes = [];
        {
            const valid = new Uint8Array(N), fCells = [];
            for (let i = 0; i < N; i++)
                if (state[i] < 0 && land[i] && !ice[i] && (frontier[i] || hab[i] > 0.12) && biome[i] !== 0) {
                    valid[i] = 1;
                    fCells.push(i);
                }
            const want = Math.max(6, Math.min(60, Math.round(fCells.length / 350))), fsp = Math.max(8, Math.sqrt(fCells.length / want) * 0.85);
            fCells.sort((a, b) => (weight[b] - weight[a]) || (hab[b] - hab[a]));
            const fseeds = spacedSelect(fCells, want, fsp, []).map(c => ({ cell: c, strength: 1 }));
            const lab = fseeds.length ? territory(fseeds, { valid, friction: civFriction, trans: phys }).labels : new Int32Array(N);
            for (const [, o] of groupInfo(lab)) {
                if (o.n < 25)
                    continue;
                const live = o.steppe + 0.4 * o.desert > o.n * 0.45 ? 'pastoral' : o.high > o.n * 0.4 ? 'highland' : o.forest > o.n * 0.35 ? 'forest' : o.coast > o.n * 0.2 ? 'maritime' : 'foraging';
                const lib = libAt(o.best);
                const suf = live === 'pastoral' ? TT(lib, 'nomad', ['部', '部落', '汗帐']) : TT(lib, 'tribe', ['部落', '部', '氏族']);
                const name = rootName(lib) + pickT(suf), c = centreOf(o);
                const id = tribes.length;
                tribes.push({ name, livelihood: live, pop: Math.round(o.pop * popTotal), x: c.x, y: c.y, size: o.n, claimedBy: claimed[o.best] });
                for (const i of o.cells)
                    tribe[i] = id;
            }
        }
        // 2) 羁縻：国内实际治理薄弱的大片地区，由土官、旗、边区等自治；名号 = 当地名 + 本国文化库的羁縻称谓
        const jimi = new Int16Array(N).fill(-1), jimis = [];
        {
            const weak = new Uint8Array(N), wcells = [];
            for (let i = 0; i < N; i++)
                if (state[i] >= 0 && land[i] && !ice[i] && gov[i] < 0.34 * 255) {
                    weak[i] = 1;
                    wcells.push(i);
                }
            const comp = new Int32Array(N), seeds = [];
            for (const s0 of wcells) {
                if (comp[s0])
                    continue;
                const list = [s0];
                comp[s0] = 1;
                for (let h = 0; h < list.length; h++)
                    for (let d = 0; d < 8; d++) {
                        const j = NB[list[h] * 8 + d];
                        if (j >= 0 && weak[j] && !comp[j] && state[j] === state[s0]) {
                            comp[j] = 1;
                            list.push(j);
                        }
                    }
                if (list.length < 40)
                    continue;
                const k = Math.max(1, Math.min(3, Math.round(list.length / 220)));
                list.sort((a, b) => weight[b] - weight[a]);
                for (const c of spacedSelect(list, k, Math.max(4, Math.sqrt(list.length / k) * 0.8), []))
                    seeds.push({ cell: c, strength: 1 });
            }
            const lab = seeds.length ? territory(seeds, { valid: weak, friction: stateFr, trans: stateTrans }).labels : new Int32Array(N);
            for (const [g, o] of groupInfo(lab, (i, g2) => state[i] === state[seeds[g2 - 1].cell])) {
                if (o.n < 20)
                    continue;
                const st = state[seeds[g - 1].cell];
                if (jimis.filter(q => q.country === st).length >= 4)
                    continue;
                const klib = libAt(finalCores[st].s.cell);
                const title = pickT(TT(klib, 'jimi', ['羁縻州', '土司', '自治领'])), name = rootName(libAt(o.best)) + title, c = centreOf(o);
                const id = jimis.length;
                jimis.push({ name, title, country: st, pop: Math.round(o.pop * popTotal), x: c.x, y: c.y, size: o.n });
                for (const i of o.cells)
                    jimi[i] = id;
            }
        }
        // 山脊线：沿山体主轴分段，每段取高处（按超出基准高度的平方加权）的重心，平滑后作为山名的排字路径（全分辨率坐标）
        const ridgeOf = (cells, th, base) => {
            const ca = Math.cos(th), sa = Math.sin(th);
            let mx = 0, my = 0;
            for (const c of cells) {
                mx += c[0];
                my += c[1];
            }
            mx /= cells.length;
            my /= cells.length;
            let t0 = 1e9, t1 = -1e9;
            const ts = cells.map(c => { const t = (c[0] - mx) * ca + (c[1] - my) * sa; if (t < t0)
                t0 = t; if (t > t1)
                t1 = t; return t; });
            const L = t1 - t0;
            if (L < 4)
                return undefined;
            const nb = Math.max(3, Math.min(24, Math.round(L / 2.5))), bins = Array.from({ length: nb }, () => [0, 0, 0, 0]);
            cells.forEach((c, k) => { const b = Math.min(nb - 1, Math.floor((ts[k] - t0) / L * nb)), w = Math.pow(Math.max(1, c[2] - base), 2); const o = bins[b]; o[0] += c[0] * w; o[1] += c[1] * w; o[2] += w; o[3]++; });
            let P = bins.filter(o => o[3] >= 2 && o[2] > 0).map(o => [o[0] / o[2], o[1] / o[2]]);
            if (P.length < 3)
                return undefined;
            for (let it = 0; it < 3; it++)
                P = P.map((p, k) => k === 0 || k === P.length - 1 ? p : [(P[k - 1][0] + 2 * p[0] + P[k + 1][0]) / 4, (P[k - 1][1] + 2 * p[1] + P[k + 1][1]) / 4]);
            const out = [];
            for (const [x, y] of P)
                out.push(Math.round((x + 0.5) * 20) / 10, Math.round((y + 0.5) * 20) / 10);
            return out;
        };
        // 自然地名：山脉/高原、海、河、湖、大陆/岛
        const labels = [];
        // 山名分级：词库里的山名混着“××山 / ××峰 / ××山脉”，按所注对象统一结尾——山脉一律“××山脉”，山峰一律是一座山或一座峰
        const rangeName = n => /(山脉|山系)$/.test(n) ? n : /[^火雪]山$/.test(n) ? n + '脉' : n.replace(/(火山|雪山|山地|群山|岭|峰|岳|嶂|峦)$/, '') + '山脉';
        const peakName = n => /(山脉|山地|群山|山系|岭|嶂|峦)$/.test(n) ? n.replace(/(山脉|山地|群山|山系|岭|嶂|峦)$/, '') + '峰' : /(山|峰|岳|雪山)$/.test(n) ? n : n + '峰';
        {
            const mt = new Int32Array(N);
            let id = 0;
            for (let s0 = 0; s0 < N; s0++) {
                if (mt[s0] || !land[s0] || e[s0] < 1500)
                    continue;
                id++;
                const comp = [s0];
                mt[s0] = id;
                for (let h = 0; h < comp.length; h++)
                    for (let d = 0; d < 8; d++) {
                        const j = NB[comp[h] * 8 + d];
                        if (j >= 0 && !mt[j] && land[j] && e[j] >= 1500) {
                            mt[j] = id;
                            comp.push(j);
                        }
                    }
                if (comp.length < 40)
                    continue;
                const y0 = (comp[0] / W) | 0, x0 = comp[0] - y0 * W;
                let sx = 0, sy = 0, se = 0, best = comp[0];
                const pts = comp.map(i => { const y = (i / W) | 0; let x = i - y * W; if (x - x0 > W / 2)
                    x -= W; if (x0 - x > W / 2)
                    x += W; if (e[i] > e[best])
                    best = i; se += e[i]; sx += x; sy += y; return [x, y]; });
                const mx = sx / comp.length, my = sy / comp.length;
                let cxx = 0, cyy = 0, cxy = 0;
                for (const [x, y] of pts) {
                    cxx += (x - mx) ** 2;
                    cyy += (y - my) ** 2;
                    cxy += (x - mx) * (y - my);
                }
                const th = 0.5 * Math.atan2(2 * cxy, cxx - cyy), l1 = (cxx + cyy) / 2 + Math.sqrt(((cxx - cyy) / 2) ** 2 + cxy * cxy), l2 = (cxx + cyy) / 2 - Math.sqrt(((cxx - cyy) / 2) ** 2 + cxy * cxy);
                const plateau = se / comp.length > 2700 && Math.sqrt(l1 / Math.max(1, l2)) < 2.2;
                const cx = ((Math.round(mx) % W) + W) % W, cy = Math.round(my), lib = libAt(cy * W + cx);
                let name = draw(lib, 'mountains');
                if (plateau)
                    name = name.replace(/(山脉|山地|群山|山系|山|岭|峰|岳)$/, '') + '高原';
                else
                    name = rangeName(name); // 整条山脉统一叫“××山脉”，具体的山、岭、峰留给放大后的山峰与支脉
                const [px, py] = toFull(best);
                labels.push({ type: plateau ? 'plateau' : 'range', name, x: (mx + 0.5) * 2, y: (my + 0.5) * 2, angle: th, len: Math.sqrt(l1 / comp.length) * 8, size: comp.length, peak: Math.round(e[best]), px, py, ridge: plateau ? undefined : ridgeOf(comp.map((i, k) => [pts[k][0], pts[k][1], e[i]]), th, 1500) });
            }
        }
        {
            const cand = [];
            for (let i = 0; i < N; i++)
                if (sea[i] && dCoast[i] > 6)
                    cand.push(i);
            cand.sort((a, b) => dCoast[b] - dCoast[a]);
            const seas = [];
            for (const i of cand) {
                if (seas.length >= 10)
                    break;
                if (seas.every(s => gcKm(s, i) > R * 0.8))
                    seas.push(i);
            }
            const bays = [];
            for (const i of cand) {
                if (bays.length >= 16)
                    break;
                if (dCoast[i] > 30 || dCoast[i] < 7)
                    continue;
                if (seas.concat(bays).every(s => gcKm(s, i) > R * 0.3))
                    bays.push(i);
            }
            const nearLib = (i) => { const y = (i / W) | 0, x = i - y * W; for (let r = 2; r < 90; r += 3)
                for (let k = 0; k < 16; k++) {
                    const a = k / 16 * 2 * Math.PI, xx = ((x + Math.round(Math.cos(a) * r)) % W + W) % W, yy = y + Math.round(Math.sin(a) * r);
                    if (yy < 0 || yy >= H)
                        continue;
                    const j = yy * W + xx;
                    if (land[j] && civ[j] > 0)
                        return libAt(j);
                } return LIBS[0]; };
            const rank = seas.slice().sort((a, b) => dCoast[b] - dCoast[a]);
            seas.forEach(i => { const big = dCoast[i] * cellKm > 1300 && rank.indexOf(i) < 5; const [x, y] = toFull(i); let n = draw(nearLib(i), 'seas'); if (big)
                n = n.replace(/(海峡|海湾|海|湾|峡)$/, '') + '洋'; labels.push({ type: big ? 'ocean' : 'sea', name: n, x, y }); });
            bays.forEach(i => { const [x, y] = toFull(i); labels.push({ type: 'sea', name: draw(nearLib(i), 'seas'), x, y }); });
        }
        {
            const comp = components(land);
            const info = new Map();
            let tl = 0;
            for (let i = 0; i < N; i++)
                if (comp[i]) {
                    tl++;
                    let o = info.get(comp[i]);
                    if (!o) {
                        o = { n: 0, best: i, ice: 0 };
                        info.set(comp[i], o);
                    }
                    o.n++;
                    if (dCoast[i] > dCoast[o.best])
                        o.best = i;
                    if (ice[i])
                        o.ice++;
                }
            for (const [, o] of info) {
                const fr = o.n / tl;
                if (fr < 0.0025)
                    continue;
                const [x, y] = toFull(o.best);
                const lib = libAt(o.best);
                const big = fr > 0.04;
                let n = draw(lib, 'regions').replace(/(地区|平原)$/, '');
                n += big ? (nr() < 0.5 ? '大陆' : '洲') : '岛';
                labels.push({ type: big ? 'continent' : 'island', name: n, x, y, frac: fr, polar: o.ice / o.n > 0.6 });
            }
        }
        // ---- 地貌名称（参照原版 names.py / landforms.py）：高原、平原、盆地、半岛、海湾、雪山、山峰 ----
        {
            const ring = (i, k) => NB[i * 8 + k];
            const comps = (mask, minSize) => {
                const lab = new Int32Array(N), out = [];
                let id = 0;
                for (let s0 = 0; s0 < N; s0++) {
                    if (!mask[s0] || lab[s0])
                        continue;
                    id++;
                    const c = [s0];
                    lab[s0] = id;
                    for (let h = 0; h < c.length; h++)
                        for (let k = 0; k < 8; k += 2) {
                            const j = ring(c[h], k);
                            if (j >= 0 && mask[j] && !lab[j]) {
                                lab[j] = id;
                                c.push(j);
                            }
                        }
                    if (c.length >= minSize)
                        out.push(c);
                }
                return out;
            };
            // 组件内离边缘最远处作注记锚点
            const anchorOf = (c) => {
                const set = new Set(c), dd = new Map(), q = [];
                for (const i of c) {
                    for (let k = 0; k < 8; k += 2) {
                        const j = ring(i, k);
                        if (j < 0 || !set.has(j)) {
                            dd.set(i, 0);
                            q.push(i);
                            break;
                        }
                    }
                }
                for (let h = 0; h < q.length; h++) {
                    const i = q[h];
                    for (let k = 0; k < 8; k += 2) {
                        const j = ring(i, k);
                        if (j >= 0 && set.has(j) && !dd.has(j)) {
                            dd.set(j, dd.get(i) + 1);
                            q.push(j);
                        }
                    }
                }
                let best = c[0], bv = -1;
                for (const i of c) {
                    const v = dd.get(i) || 0;
                    if (v > bv) {
                        bv = v;
                        best = i;
                    }
                }
                return [best, bv];
            };
            const TAIL = /(群岛|半岛|地区|平原|高原|盆地|草原|山地|低地|河谷|谷地|台地|丘陵|海岸|沙漠|荒漠|湿地|岛|口|州|郡)$/;
            const base = (lib, key, re) => { let n = draw(lib, key); for (let t = 0; t < 3; t++)
                n = n.replace(re, '').replace(TAIL, ''); return n || draw(lib, key); };
            // 局地起伏（5×5）与大尺度地形位置（17×17 均值）
            const relief = new Float32Array(N), tpi = new Float32Array(N);
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (!land[i])
                        continue;
                    let hi = -1e9, lo = 1e9, sum = 0, n = 0;
                    for (let dy = -8; dy <= 8; dy += 2) {
                        const yy = y + dy;
                        if (yy < 0 || yy >= H)
                            continue;
                        for (let dx = -8; dx <= 8; dx += 2) {
                            const j = yy * W + ((x + dx) % W + W) % W;
                            if (!land[j])
                                continue;
                            sum += e[j];
                            n++;
                            if (Math.abs(dy) <= 2 && Math.abs(dx) <= 2) {
                                if (e[j] > hi)
                                    hi = e[j];
                                if (e[j] < lo)
                                    lo = e[j];
                            }
                        }
                    }
                    relief[i] = hi > lo ? hi - lo : 0;
                    tpi[i] = n ? e[i] - sum / n : 0;
                }
            const kind = new Uint8Array(N); // 1 平原 2 高原 3 盆地
            for (let y = 0; y < H; y++)
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (!land[i] || ice[i])
                        continue;
                    const h = e[i];
                    // 盆地：四周八个方向中至少六个方向在 14 格内抬升 400 m 以上，本身起伏不大
                    let up = 0;
                    if (relief[i] < 260 && h < 1800)
                        for (let k = 0; k < 8; k++) {
                            const dx = [1, 1, 0, -1, -1, -1, 0, 1][k], dy = [0, 1, 1, 1, 0, -1, -1, -1][k];
                            let m = -1e9;
                            for (let r = 3; r <= 14; r++) {
                                const yy = y + dy * r;
                                if (yy < 0 || yy >= H)
                                    break;
                                const j = yy * W + ((x + dx * r) % W + W) % W;
                                if (!land[j]) {
                                    m = -1e9;
                                    break;
                                }
                                if (e[j] > m)
                                    m = e[j];
                            }
                            if (m > h + 400)
                                up++;
                        }
                    if (up >= 6 && tpi[i] < -120)
                        kind[i] = 3;
                    else if (h >= 800 && relief[i] < 380 && tpi[i] >= 100)
                        kind[i] = 2;
                    else if (h < 260 && relief[i] < 140)
                        kind[i] = 1;
                }
            const areaFeat = (k, minSize, limit, type, suffix) => {
                const cs = comps(kind.map(v => v === k ? 1 : 0), minSize).sort((a, b) => b.length - a.length).slice(0, limit);
                for (const c of cs) {
                    const [a, d] = anchorOf(c);
                    const [x, y] = toFull(a);
                    labels.push({ type, name: base(libAt(a), 'regions', /(地区|平原|高原|盆地|草原|山地)$/) + suffix, x, y, size: c.length, depth: d });
                }
            };
            areaFeat(3, 18, 10, 'basin', '盆地');
            areaFeat(2, 22, 12, 'plateau', '高原');
            areaFeat(1, 50, 14, 'plain', '平原');
            // 半岛：开运算去掉窄于约 2×5 格的陆地突出部，留下与大陆相连的部分
            {
                const R = 5, core = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    core[i] = land[i] && dCoast[i] >= R ? 1 : 0;
                const dc = bfsDist(i => core[i], () => true), opened = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    opened[i] = land[i] && dc[i] <= R ? 1 : 0;
                const pen = new Uint8Array(N);
                for (let i = 0; i < N; i++)
                    pen[i] = land[i] && !opened[i] && !ice[i] ? 1 : 0;
                const cs = comps(pen, 14).filter(c => c.some(i => { for (let k = 0; k < 8; k += 2) {
                    const j = ring(i, k);
                    if (j >= 0 && opened[j])
                        return true;
                } return false; })).sort((a, b) => b.length - a.length).slice(0, 14);
                for (const c of cs) {
                    const [a] = anchorOf(c);
                    const [x, y] = toFull(a);
                    labels.push({ type: 'peninsula', name: base(libAt(a), 'regions', /(地区|平原|高原|盆地|草原|山地|半岛)$/) + '半岛', x, y, size: c.length });
                }
            }
            // 海湾：三面环陆的近岸海域
            {
                const bay = new Uint8Array(N);
                for (let y = 0; y < H; y++)
                    for (let x = 0; x < W; x++) {
                        const i = y * W + x;
                        if (!sea[i] || dCoast[i] > 9)
                            continue;
                        let l = 0, n = 0;
                        for (let dy = -9; dy <= 9; dy += 3) {
                            const yy = y + dy;
                            if (yy < 0 || yy >= H)
                                continue;
                            for (let dx = -9; dx <= 9; dx += 3) {
                                if (dx * dx + dy * dy > 81)
                                    continue;
                                n++;
                                if (land[yy * W + ((x + dx) % W + W) % W])
                                    l++;
                            }
                        }
                        if (l / n >= 0.5)
                            bay[i] = 1;
                    }
                const cs = comps(bay, 10).sort((a, b) => b.length - a.length).slice(0, 16);
                for (const c of cs) {
                    const [a] = anchorOf(c);
                    let lc = a;
                    for (let r = 1; r < 12 && !(land[lc] && civ[lc]); r++) {
                        const y = (a / W) | 0, x = a - y * W;
                        for (let k = 0; k < 16; k++) {
                            const j = Math.min(H - 1, Math.max(0, y + Math.round(Math.sin(k / 16 * 6.283) * r))) * W + ((x + Math.round(Math.cos(k / 16 * 6.283) * r)) % W + W) % W;
                            if (land[j] && civ[j]) {
                                lc = j;
                                break;
                            }
                        }
                    }
                    const [x, y] = toFull(a);
                    labels.push({ type: 'bay', name: base(libAt(lc), 'seas', /(海峡|海湾|海|湾|峡|洋)$/) + '湾', x, y, size: c.length });
                }
            }
            // 雪山：山脉中有常年积雪的高峰（不含极地冰盖）
            // 山峰：全分辨率严格局部极大、局地相对高度 ≥ 150 m，同一陆块内间距 ≥ 250 km（原版 representative_summits）
            {
                const FWd = P.W, FH = P.H, sel = terrainPeaks;
                const snowy = [];
                sel.forEach((p, rank) => {
                    const ci = Math.min(H - 1, (p[2] / 2) | 0) * W + Math.min(W - 1, (p[1] / 2) | 0), lib = libAt(ci), fi = p[2] * FWd + p[1];
                    const permSnow = Cl.snow[fi] === 2 && Math.abs(90 - p[2] / FH * 180) < 62;
                    let name = peakName(draw(lib, 'mountains', '山'));
                    if (permSnow && snowy.length < 18 && p[0] > 3000) {
                        name = name.replace(/(山脉|火山|雪山|山|岭|峰)$/, '') + '雪山';
                        snowy.push(rank);
                    }
                    labels.push({ type: permSnow && /雪山$/.test(name) ? 'snow' : 'peak', name, x: p[1] + 0.5, y: p[2] + 0.5, h: Math.round(p[0]), rank });
                });
            }
        }
        // ---- 岛屿与群岛名称：相距 ≤ 6 格的小岛归为同一群岛（≥ 3 岛称“群岛”），单独的岛按大小分级 ----
        {
            const comp = components(land), info = new Map();
            for (let i = 0; i < N; i++) {
                const k = comp[i];
                if (!k || ice[i])
                    continue;
                let o = info.get(k);
                if (!o) {
                    o = { n: 0, sx: 0, sy: 0, x0: i % W, best: i };
                    info.set(k, o);
                }
                o.n++;
                let x = i % W;
                if (x - o.x0 > W / 2)
                    x -= W;
                if (o.x0 - x > W / 2)
                    x += W;
                o.sx += x;
                o.sy += (i / W) | 0;
                if (dCoast[i] > dCoast[o.best])
                    o.best = i;
            }
            const isl = [...info.values()].filter(o => o.n >= 1 && o.n < 1500).map(o => ({ ...o, cx: o.sx / o.n, cy: o.sy / o.n, g: -1 }));
            let ng = 0;
            for (const a of isl) {
                if (a.g >= 0)
                    continue;
                a.g = ng;
                const st = [a];
                while (st.length) {
                    const u = st.pop();
                    for (const b of isl) {
                        if (b.g >= 0)
                            continue;
                        let dx = Math.abs(b.cx - u.cx);
                        dx = Math.min(dx, W - dx);
                        if (Math.hypot(dx, b.cy - u.cy) <= 6 + Math.sqrt(u.n + b.n) * 0.5) {
                            b.g = ng;
                            st.push(b);
                        }
                    }
                }
                ng++;
            }
            const groups = new Map();
            for (const a of isl) {
                if (!groups.has(a.g))
                    groups.set(a.g, []);
                groups.get(a.g).push(a);
            }
            const out = [];
            for (const [, m] of groups) {
                const n = m.reduce((s, o) => s + o.n, 0), cx = m.reduce((s, o) => s + o.cx * o.n, 0) / n, cy = m.reduce((s, o) => s + o.cy * o.n, 0) / n;
                out.push({ m, n, cx, cy });
            }
            out.sort((a, b) => b.n - a.n);
            for (const gp of out.slice(0, 90)) {
                const big = gp.m.slice().sort((a, b) => b.n - a.n)[0], arch = gp.m.length >= 3;
                if (!arch && gp.n < 2)
                    continue;
                const lib = libAt(big.best);
                let nm = draw(lib, 'regions').replace(/(群岛|列岛|半岛|地区|平原|高原|盆地|草原|山地|低地|河谷|岛|州|郡)$/, '') + (arch ? (gp.m.length >= 6 ? '群岛' : '列岛') : '岛');
                const x = ((((arch ? gp.cx : big.cx) % W) + W) % W + 0.5) * 2, y = ((arch ? gp.cy : big.cy) + 0.5) * 2;
                if (labels.some(l => (l.type === 'island' || l.type === 'continent') && Math.hypot(l.x - x, l.y - y) < 4 + Math.sqrt(gp.n) * 2)) {
                    usedNames.delete(nm);
                    continue;
                } // 已有岛名 / 大陆名的不重复命名
                labels.push({ type: 'island', name: nm, x, y, size: gp.n, arch });
            }
        }
        // 主要河流与湖泊名称
        const riverNames = [];
        {
            const mouths = [];
            for (let k = 0; k < Hy.mouths.length; k += 3)
                mouths.push([Hy.mouths[k], Hy.mouths[k + 1], Hy.mouths[k + 2]]);
            mouths.sort((a, b) => b[2] - a[2]);
            for (const [x, y, qq] of mouths.slice(0, 40)) {
                const ci = Math.min(H - 1, (y / 2) | 0) * W + Math.min(W - 1, (x / 2) | 0);
                let cell = ci;
                for (let r = 1; r < 6 && !(land[cell] && civ[cell]); r++)
                    for (let d = 0; d < 8; d++) {
                        const j = NB[ci * 8 + d];
                        if (j >= 0 && land[j] && civ[j])
                            cell = j;
                    }
                riverNames.push({ x, y, q: qq, name: riverName(libAt(cell)) });
            }
        }
        {
            const comp = components(lake);
            const info = new Map();
            for (let i = 0; i < N; i++)
                if (comp[i]) {
                    let o = info.get(comp[i]);
                    if (!o) {
                        o = { n: 0, sx: 0, sy: 0, any: i };
                        info.set(comp[i], o);
                    }
                    o.n++;
                    o.sx += i % W;
                    o.sy += (i / W) | 0;
                }
            for (const [, o] of info)
                if (o.n >= 12) {
                    let lib = LIBS[0];
                    for (let d = 0; d < 8; d++) {
                        const j = NB[o.any * 8 + d];
                        if (j >= 0 && civ[j] > 0) {
                            lib = libAt(j);
                            break;
                        }
                    }
                    labels.push({ type: 'lake', name: lakeName(lib), x: (o.sx / o.n + 0.5) * 2, y: (o.sy / o.n + 0.5) * 2, size: o.n });
                }
        }
        // 国家注记锚点：域内离边界最远处
        {
            const dd = new Float32Array(N).fill(1e9), qq = new Int32Array(N);
            let h = 0, t = 0;
            for (let i = 0; i < N; i++) {
                if (state[i] < 0)
                    continue;
                for (const d of [1, 3, 4, 6]) {
                    const j = NB[i * 8 + d];
                    if (j < 0 || state[j] !== state[i]) {
                        dd[i] = 0;
                        qq[t++] = i;
                        break;
                    }
                }
            }
            while (h < t) {
                const i = qq[h++];
                for (const d of [1, 3, 4, 6]) {
                    const j = NB[i * 8 + d];
                    if (j >= 0 && state[j] === state[i] && dd[j] > dd[i] + 1) {
                        dd[j] = dd[i] + 1;
                        qq[t++] = j;
                    }
                }
            }
            const best = new Int32Array(nK).fill(-1);
            for (let i = 0; i < N; i++) {
                const k = state[i];
                if (k >= 0 && (best[k] < 0 || dd[i] > dd[best[k]]))
                    best[k] = i;
            }
            countries.forEach((c, k) => { if (best[k] >= 0) {
                const [x, y] = toFull(best[k]);
                c.lx = x;
                c.ly = y;
                c.lsize = dd[best[k]];
            } });
        }
        // 宗教：国家奉行
        const religion = new Int16Array(N).fill(-1);
        for (let i = 0; i < N; i++)
            if (domain[i])
                religion[i] = state[i] >= 0 ? countries[state[i]].religion : religionRaw[i] - 1;
        const culture = new Int16Array(N).fill(-1), langOut = new Int16Array(N).fill(-1);
        for (let i = 0; i < N; i++)
            if (domain[i]) {
                culture[i] = civ[i] - 1;
                langOut[i] = language[i] - 1;
            }
        // ================= 14. 城市人口与输出 =================
        populateSettlements(allSettlements);
        const cityOut = allSettlements.map((s, k) => { const [x, y] = s.fx !== undefined ? [s.fx, s.fy] : toFull(s.cell); return { x, y, ...(s.creation != null && { creation: s.creation }), ...(s.ancientPort && {ancientPort:s.ancientPort}), ...(s.refuge && {refuge:s.refuge}), ...(s.treeCity && {treeCity:true}), name: s.name, pop: s.pop, tier: s.tier, type: s.type, role: s.role, country: state[s.cell], capital: s.capital, seat: s.seat, prov: state[s.cell] >= 0 ? province[s.cell] : -1, gate: s.gate, coastal: !!(s.coastalTrue || oceanCoast[s.cell]), lib: libAt(s.cell).id, civ: civ[s.cell] - 1, lang: language[s.cell] - 1, rel: religion[s.cell] }; });
        function refineTransport(settlements, network, allSettlements, cityOut, state) {
            const { roads, allNodes, seaRoutes } = network;
            const roadOut = { trunk: [], regional: [], local: [], sea: [], rail: [], seaTrunk: [] };
            const routeList = [];
            // ---- 道路细化：在全分辨率地形上沿粗路线走廊重新寻路（贴合河谷、垭口与等高线） ----
            progress(options.transportKinds?.length === 1 && options.transportKinds[0] === 'water' ? '人文 · 航道细化' : '人文 · 道路细化', 0.955);
            const FH = P.H, FN = FW * FH, fcellKm = 2 * Math.PI * R / FW, fe = P.elev;
            const stamp = new Int32Array(FN), dstamp = new Int32Array(FN), fdist = new Float64Array(FN), fpred = new Int32Array(FN);
            const fqth = qth;
            const eastWidth = Float64Array.from({ length: FH }, (_, y) =>
                Math.max(.12, Math.cos(Math.PI * ((y + .5) / FH - .5))));
            const segDry = (ax, ay, bx, by) => routeSurface.segment(ax, ay, bx, by, 0);
            const ptWet = (x, y) => routeSurface.medium(x, y) !== 0;
            const fullCenter = (j) => [j % FW + .5, Math.floor(j / FW) + .5];
            const mediumAtCenter = new Int8Array(FN).fill(-2);
            const centerMedium = j => mediumAtCenter[j] === -2 ? (mediumAtCenter[j] = routeSurface.medium(...fullCenter(j))) : mediumAtCenter[j];
            const cWet = j => centerMedium(j) !== 0;
            const edgeSeen = new Uint8Array(FN), edgeOpen = new Uint8Array(FN);
            function clearEdge(i, j, d, medium) {
                if (centerMedium(i) !== medium || centerMedium(j) !== medium) return false;
                const bit = 1 << d;
                if (!(edgeSeen[i] & bit)) {
                    const a = fullCenter(i), b = fullCenter(j), back = 1 << (7 - d);
                    // 未判定的边只标记首次访问的方向。延后检测仍从原端点逐点取样，
                    // 避免跨日界线和对角线反向取样时产生不同的浮点舍入。
                    const ok = edgeOpen[j] & back ? routeSurface.segment(...b, ...a, medium) : routeSurface.segment(...a, ...b, medium);
                    edgeSeen[i] |= bit;
                    edgeSeen[j] |= back;
                    if (ok) {
                        edgeOpen[i] |= bit;
                        edgeOpen[j] |= back;
                    } else {
                        edgeOpen[i] &= ~bit;
                        edgeOpen[j] &= ~back;
                    }
                }
                return !!(edgeOpen[i] & bit);
            }
            // 缓存四邻高差。沿谷底和缓坡的代价低于横切山脊，沿大河走岸边比反复过河便宜。
            const roadFactor = j => siting.roads[(Math.floor(j / FW) >> 1) * W + ((j % FW) >> 1)];
            const groundCost = new Float32Array(FN);
            function ffr(j) {
                if (groundCost[j]) return groundCost[j];
                const h = fe[j];
                if (h <= 0 || Hy.lake[j] || cWet(j)) return groundCost[j] = Infinity;
                const x = j % FW;
                const west = x ? j-1 : j+FW-1, east = x+1 < FW ? j+1 : j-FW+1;
                const north = j >= FW ? j-FW : j, south = j+FW < FN ? j+FW : j;
                const across = Math.max(0, h-Math.max(0, fe[west])) + Math.max(0, h-Math.max(0, fe[east]));
                const along = Math.max(0, h-Math.max(0, fe[north])) + Math.max(0, h-Math.max(0, fe[south]));
                const river = Hy.q[j] / fqth;
                const ford = river > 1 ? .45 + Math.min(5, Math.log2(river)*.84) : 0;
                return groundCost[j] = roadFactor(j) * (1 + Math.min(6,(across+along)/(fcellKm*12)) + ford
                    + Math.max(0,h-2400)/850 + (Cl.snow[j] === 2 ? 6 : 0));
            }
            // 主路保持原有坡度和渡河选择，支路对坡脊与沿河绕行更敏感。
            const mainCost = new Float32Array(FN);
            function mainGround(j) {
                if (mainCost[j]) return mainCost[j];
                if (!isFinite(ffr(j))) return Infinity;
                const h = fe[j], east = (j+1)%FW ? j+1 : j+1-FW, south = j+FW<FN ? j+FW : j;
                const rise = Math.abs(fe[east]-h) + Math.abs(fe[south]-h);
                const flow = Hy.q[j] / fqth;
                return mainCost[j] = roadFactor(j) * (1 + .06*rise/fcellKm + Math.max(0,h-2600)/900
                    + (Cl.snow[j] === 2 ? 6 : 0) + (flow>5 ? 2.5 : flow>1 ? .6 : 0));
            }
            let routeId = 0;
            const fineOn = new Uint8Array(FN); // 已细化道路经过的全分辨率格：后修的路就近并入旧路（共线不再并排两条），支路以它为终点
            // 走廊：沿折线盖章（全分辨率，半径 rad）
            function corridor(pts, rad) {
                let n = 0;
                const r2 = rad * rad + 1;
                for (let k = 0; k < pts.length; k++) {
                    const [x0, y0] = pts[k], [x1, y1] = pts[Math.min(pts.length - 1, k + 1)];
                    let dx = x1 - x0;
                    if (dx > FW / 2)
                        dx -= FW;
                    if (dx < -FW / 2)
                        dx += FW;
                    const steps = Math.max(1, Math.ceil(Math.hypot(dx, y1 - y0)));
                    for (let t = 0; t <= steps; t++) {
                        const cx = x0 + dx * t / steps, cy = y0 + (y1 - y0) * t / steps;
                        for (let oy = -rad; oy <= rad; oy++)
                            for (let ox = -rad; ox <= rad; ox++) {
                                if (ox * ox + oy * oy > r2)
                                    continue;
                                const yy = Math.floor(cy) + oy;
                                if (yy < 0 || yy >= FH)
                                    continue;
                                const j = yy * FW + ((Math.floor(cx) + ox) % FW + FW) % FW;
                                if (stamp[j] !== routeId) {
                                    stamp[j] = routeId;
                                    n++;
                                }
                            }
                    }
                }
                return n;
            }
            const cellAtF = p => Math.min(FH - 1, Math.max(0, Math.floor(p[1]))) * FW + ((Math.floor(p[0]) % FW) + FW) % FW;
            // Only replace a run of vertices when the direct connection to the actual
            // settlement stays on land. The last validated grid centre is kept otherwise.
            function attach(line, point, start) {
                if (!point || line.length < 2)
                    return line;
                const end = start ? 0 : line.length - 2, direction = start ? 2 : -2;
                const x = point[0] + Math.round((line[end] - point[0]) / FW) * FW, y = point[1];
                let at = end;
                for (let k = end + direction; k >= 0 && k < line.length; k += direction) {
                    if (Math.hypot(line[k] - x, line[k + 1] - y) > 1.45 || !segDry(x, y, line[k], line[k + 1]))
                        break;
                    at = k;
                }
                return Float32Array.from(start ? [x, y, ...line.subarray(at)] : [...line.subarray(0, at + 2), x, y]);
            }
            // 航线沿用水域切角，每一步都检查陆地和海冰。
            const chaikin = (a0, clear) => {
                let a = Array.from(a0);
                for (let it = 0; it < 3; it++) {
                    if (a.length < 6)
                        break;
                    const q = [a[0], a[1]];
                    let rx = a[0], ry = a[1];
                    for (let i = 0; i < a.length - 2; i += 2) {
                        const x0 = a[i], y0 = a[i + 1], x1 = a[i + 2], y1 = a[i + 3], qx = x0 * 0.75 + x1 * 0.25, qy = y0 * 0.75 + y1 * 0.25;
                        if (i > 0 && !clear(rx, ry, qx, qy))
                            q.push(x0, y0);
                        q.push(qx, qy);
                        rx = x0 * 0.25 + x1 * 0.75;
                        ry = y0 * 0.25 + y1 * 0.75;
                        q.push(rx, ry);
                    }
                    q.push(a[a.length - 2], a[a.length - 1]);
                    a = q;
                }
                return Float32Array.from(a);
            };
            const refineStats = { fine: 0, wide: 0, unreachable: 0, merged: 0, ms: 0 }, tRoad0 = Date.now();
            // Re-run at full resolution in progressively wider corridors without changing transport mode.
            // toNet：支路——碰到已修好的道路即止（真正接在路上，不靠事后找最近点）
            function refine(cells, pa, pb, imp, water, toNet) {
                if (!cells.length)
                    return null;
                const main = !water && imp !== 'local';
                const local = !water && !main;
                // 乡道可借用低代价谷道，直线距离会高估。按累计地形代价选路和入网点。
                const estimate = (dx, dy) => local ? 0 : Math.hypot(dx, dy);
                const ground = main ? mainGround : ffr;
                const medium = water ? (water === 'lake' ? 2 : 1) : 0;
                const passable = water ? (j => centerMedium(j) === medium && Cl.snow[j] !== 4) : null;
                const clear = water ? (ax, ay, bx, by) => {
                    if (!routeSurface.segment(ax, ay, bx, by, medium)) return false;
                    const dx = bx - ax - Math.round((bx - ax) / FW) * FW, dy = by - ay;
                    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 2));
                    for (let k = 0; k <= steps; k++) {
                        const x = (Math.floor(ax + dx * k / steps) % FW + FW) % FW;
                        if (Cl.snow[Math.floor(ay + dy * k / steps) * FW + x] === 4) return false;
                    }
                    return true;
                } : segDry;
                const pts = cells.map(c => toFull(c));
                if (pa)
                    pts.unshift(pa);
                if (pb)
                    pts.push(pb);
                function endpoint(point, terminal) {
                    const base = cellAtF(point), cx = base % FW, cy = Math.floor(base / FW);
                    let best = -1, distance = Infinity;
                    for (let dy = -3; dy <= 3; dy++)
                        for (let dx = -3; dx <= 3; dx++) {
                            const yy = cy + dy;
                            if (yy < 0 || yy >= FH)
                                continue;
                            const xx = ((cx + dx) % FW + FW) % FW, j = yy * FW + xx;
                            const x = cx + dx + .5, y = yy + .5, d = (x - point[0]) ** 2 + (y - point[1]) ** 2;
                            if (d >= distance || (water ? !passable(j) : ffr(j) === Infinity))
                                continue;
                            if (terminal && !(water ? routeSurface.berth(...point, x, y, medium) : clear(...point, x, y)))
                                continue;
                            distance = d;
                            best = j;
                        }
                    return best;
                }
                const start = endpoint(pts[0], pa), goal = endpoint(pts[pts.length - 1], pb);
                if (start < 0 || goal < 0)
                    return null;
                const allClear = shape => {
                    for (let j = 2; j < shape.length; j += 2)
                        if (!clear(shape[j - 2], shape[j - 1], shape[j], shape[j + 1]))
                            return false;
                    return true;
                };
                // 远洋/湖面快速路径：半分辨率已避开陆地与海冰，只要逐段实测完全在水中即可直接平滑输出，
                // 避免在开阔大洋上按海底起伏跑数万格全分辨率寻路；遇狭窄海峡或小岛时自动退回全分辨率细化
                if (water && cells.length >= 3) {
                    const direct = [];
                    const pushPt = (cx, cy) => {
                        const x = direct.length ? cx + Math.round((direct[direct.length - 2] - cx) / FW) * FW : cx;
                        direct.push(x, cy);
                    };
                    const [sxF, syF] = fullCenter(start), [gxF, gyF] = fullCenter(goal);
                    pushPt(sxF, syF);
                    for (let k = 1; k < cells.length - 1; k++) {
                        const [cx, cy] = toFull(cells[k]);
                        pushPt(cx, cy);
                    }
                    pushPt(gxF, gyF);
                    let line = Float32Array.from(direct);
                    if (allClear(line)) {
                        const smooth = chaikin(line, clear);
                        if (allClear(smooth))
                            line = smooth;
                        const ax = pa[0] + Math.round((line[0] - pa[0]) / FW) * FW;
                        const bx = pb[0] + Math.round((line.at(-2) - pb[0]) / FW) * FW;
                        line = Float32Array.from([ax, pa[1], ...line, bx, pb[1]]);
                        refineStats.fine++;
                        return line.length >= 4 ? [line] : null;
                    }
                }
                const gy = (goal / FW) | 0, gx = goal - gy * FW, sy0 = (start / FW) | 0, sx0 = start - sy0 * FW;
                const search = rad => {
                    routeId++;
                    const nC = corridor(pts, rad);
                    stamp[start] = routeId;
                    stamp[goal] = routeId;
                    const hp = new Heap(4096), cap = Math.max(60000, nC * 10);
                    dstamp[start] = routeId;
                    fdist[start] = 0;
                    fpred[start] = -1;
                    hp.push(start, 0);
                    let end = -1, guard = 0, goalHit = false;
                    while (hp.n && guard++ < cap) {
                        const i = hp.pop(), fv = hp.top;
                        const y = (i / FW) | 0, x = i - y * FW;
                        let ddx = Math.abs(x - gx);
                        ddx = Math.min(ddx, FW - ddx);
                        if (fv - estimate(ddx, y - gy) > fdist[i] + 1e-9)
                            continue;
                        if (i === goal) {
                            if (!toNet) {
                                end = i;
                                break;
                            }
                            goalHit = true;
                        } // 支路：粗格接入点只是方向，真正的终点是已修好的路
                        if (toNet && fineOn[i]) {
                            let sx = Math.abs(x - sx0);
                            sx = Math.min(sx, FW - sx);
                            if (Math.hypot(sx, y - sy0) > 2.5) {
                                end = i;
                                break;
                            }
                        }
                        const fi = passable ? 1 : ground(i) * (local && fineOn[i] ? .74 : 1);
                        for (let d = 0; d < 8; d++) {
                            const yy = y + DY[d];
                            if (yy < 0 || yy >= FH)
                                continue;
                            let xx = x + DX[d];
                            if (xx < 0)
                                xx += FW;
                            else if (xx >= FW)
                                xx -= FW;
                            const j = yy * FW + xx;
                            if (stamp[j] !== routeId)
                                continue;
                            // 已有路径更短时，无须为这条边再做逐点岸线检测。尚未写入
                            // 地表代价缓存的陆格仍沿用原检查顺序，保留首次取值的精度。
                            const deferred = dstamp[j] === routeId && (passable || (main ? mainCost[j] : groundCost[j]));
                            if (deferred) {
                                if (!(edgeSeen[i] & (1<<d)) && !(edgeOpen[j] & (1<<(7-d)))) edgeOpen[i] |= 1<<d;
                                if (fdist[j] <= fdist[i]) continue;
                            } else if (!clearEdge(i, j, d, medium)) continue;
                            let fj;
                            if (passable) {
                                if (!passable(j))
                                    continue;
                                fj = 1 + (dCoastF(j) < 2 ? .6 : 0);
                            }
                            else {
                                fj = ground(j);
                                if (fj === Infinity)
                                    continue;
                                if (fineOn[j])
                                    fj *= main ? .69 : .74;
                            }
                            const rise = passable ? 0 : Math.abs(fe[j] - fe[i]);
                            let step = .5 * (fi + fj) * DL[d] + rise / 120;
                            if (local) {
                                // 按当地经度格宽计算坡降。对角线也采样中点，避免切过窄脊或深沟。
                                const km = fcellKm * Math.hypot(DX[d] * eastWidth[y], DY[d]);
                                let climb = rise;
                                if (DX[d] && DY[d]) {
                                    const mid = (fe[i] + fe[j] + fe[y * FW + xx] + fe[yy * FW + x]) * .25;
                                    climb = Math.abs(mid - fe[i]) + Math.abs(fe[j] - mid);
                                }
                                const grade = climb / km;
                                step = .5 * (fi + fj) * km / fcellKm + climb / 68 + Math.max(0, grade - 6) * .44;
                            }
                            const nd = fdist[i] + step;
                            if (dstamp[j] !== routeId || nd < fdist[j]) {
                                if (deferred && !clearEdge(i, j, d, medium)) continue;
                                dstamp[j] = routeId;
                                fdist[j] = nd;
                                fpred[j] = i;
                                let hx = Math.abs(xx - gx);
                                hx = Math.min(hx, FW - hx);
                                hp.push(j, nd + estimate(hx, yy - gy));
                            }
                        }
                    }
                    if (end < 0 && goalHit)
                        end = goal;
                    if (end < 0)
                        return null;
                    const path = [];
                    let x = end;
                    while (x >= 0) {
                        path.push(x);
                        x = x === start ? -1 : fpred[x];
                    }
                    path.reverse();
                    return path;
                };
                let path = search(local ? 7 : 3), how = 'fine';
                if (!path && !local) {
                    path = search(7);
                    how = 'wide';
                }
                if (!path)
                    path = search(15);
                if (!path)
                    return null;
                refineStats[how]++;
                const merged = toNet && path[path.length - 1] !== goal;
                if (merged)
                    refineStats.merged++;
                // Keep the entire route in
                // one continuous longitude interval so crossing the dateline cannot split
                // the relationship between a line and its terminal cities.
                const coords = [];
                let since = 2, previous = -1;
                for (const [k, c] of path.entries()) {
                    const end = k === 0 || k === path.length - 1;
                    let keep = !water || end || since >= 2;
                    if (!keep && previous >= 0)
                        keep = !clear(...fullCenter(previous), ...fullCenter(path[k + 1]));
                    if (!keep) {
                        since++;
                        continue;
                    }
                    previous = c;
                    since = 1;
                    const [cx, y] = fullCenter(c), x = coords.length ? cx + Math.round((coords.at(-2) - cx) / FW) * FW : cx;
                    coords.push(x, y);
                }
                let line = Float32Array.from(coords);
                if (!water) {
                    line = attach(line, pa, true);
                    line = attach(line, merged ? null : pb, false);
                }
                const smooth = water ? chaikin(line, clear) : shapeRoad(P, Hy, line, imp, clear);
                // shapeRoad 仅在整条细化线通过同一 clear 时返回新对象。
                if ((!water && smooth !== line) || allClear(smooth))
                    line = smooth;
                else if (smooth === line || !allClear(line))
                    return null;
                if (water) {
                    const ax = pa[0] + Math.round((line[0] - pa[0]) / FW) * FW;
                    const bx = pb[0] + Math.round((line.at(-2) - pb[0]) / FW) * FW;
                    line = Float32Array.from([ax, pa[1], ...line, bx, pb[1]]);
                }
                else {
                    for (const c of path)
                        fineOn[c] = 1;
                }
                return line.length >= 4 ? [line] : null;
            }
            // 道路在缩放图的局部起伏上复核。只在省下爬坡时向两侧择线，
            // 干线优先直行，乡道多沿谷地。城址、过水点和每段的通行性不变。
            const relief=G.Noise.reliefSampler(FW,simplex2(cfg.seed+4242),simplex2(cfg.seed+4343));
            function followTerrain(line,imp) {
                const local=imp==='local', step=local ? .30 : .38;
                const pts=[line[0],line[1]];
                for(let i=2;i<line.length;i+=2) {
                    const ax=line[i-2],ay=line[i-1],dx=line[i]-ax,dy=line[i+1]-ay;
                    const n=Math.ceil(Math.hypot(dx,dy)/step);
                    for(let k=1;k<=n;k++)pts.push(ax+dx*k/n,ay+dy*k/n);
                }
                const height=(x,y)=>{
                    const z=G.Noise.surfaceRaw(fe,FW,FH,x,y);
                    return z+relief(x,y,2,Math.min(70,16+Math.max(0,z)*.04));
                };
                const river=(x,y)=>Hy.q[Math.floor(y)*FW+((Math.floor(x)%FW+FW)%FW)]>=fqth;
                const cost=local?12:imp==='regional'?20:32;
                const out=Float32Array.from(pts);
                for(let i=2;i<out.length-2;i+=2) {
                    const x=out[i],y=out[i+1],ax=out[i-2],ay=out[i-1],bx=out[i+2],by=out[i+3];
                    const dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy);
                    if(len<.18 || river(x,y) || river(ax,ay) || river(bx,by))continue;
                    const ha=height(ax,ay),hb=height(bx,by);
                    const offset=Math.min(.13,len*.21);
                    let best=Infinity,u=x,v=y;
                    for(const f of [0,-.45,.45,-1,1]) {
                        const px=x-f*offset*dy/len, py=y+f*offset*dx/len;
                        if(py<0 || py>=FH || river(px,py))continue;
                        const z=height(px,py),bend=Math.hypot(2*px-ax-bx,2*py-ay-by)/len;
                        const score=Math.abs(z-ha)+Math.abs(z-hb)+cost*(f*f*.58+bend*bend*5);
                        if(score<best) {best=score;u=px;v=py;}
                    }
                    if(u===x && v===y)continue;
                    const px=Math.fround((x+u)*.5),py=Math.fround((y+v)*.5);
                    if(segDry(ax,ay,px,py) && segDry(px,py,bx,by)){
                        out[i]=px;out[i+1]=py;
                    }
                }
                return out.length>=4 ? out : line;
            }
            function branchOnPlain(ax,ay,bx,by) {
                if(!segDry(ax,ay,bx,by))return null;
                const n=Math.ceil(Math.hypot(bx-ax,by-ay)*4);
                let previous=G.Noise.surfaceRaw(fe,FW,FH,ax,ay);
                const path=[];
                for(let k=0;k<=n;k++) {
                    const x=ax+(bx-ax)*k/n,y=ay+(by-ay)*k/n;
                    const h=G.Noise.surfaceRaw(fe,FW,FH,x,y);
                    if(Math.abs(h-previous)>1.1*fcellKm || Hy.q[cellAtF([x,y])]>=fqth)return null;
                    if(k<n)path.push([x,y]);
                    previous=h;
                }
                return path;
            }
            const fineByRoute = new Map(), approaches = roadApproaches(FW, segDry);
            const dCoastF = j => { const y = (j / FW) | 0, x = j - y * FW; for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const yy = y + oy;
                if (yy < 0 || yy >= FH)
                    continue;
                if (fe[yy * FW + ((x + ox) % FW + FW) % FW] > 0)
                    return 1;
            } return 9; };
            const landAnchors = new Map();
            const posOfNode = nd => {
                if (!nd)
                    return null;
                if (nd.s)
                    return nd.s.fx !== undefined ? [nd.s.fx, nd.s.fy] : toFull(nd.cell);
                if (nd.kind === 'junction')
                    return null; // 支路的终点由实际路网决定
                if (!landAnchors.has(nd.cell)) {
                    const point = landRoadAnchor(toFull(nd.cell), FW, FH, (x, y) => !ptWet(x, y) && ffr(cellAtF([x, y])) !== Infinity);
                    landAnchors.set(nd.cell, point);
                }
                return landAnchors.get(nd.cell);
            };
            // 修路顺序：干道 → 区域道路 → 地方道路 → 支路（新设县城接入路网）；后修的就近并入先修的
            {
                const rank = r => (allNodes[r.b] && allNodes[r.b].kind === 'junction') ? 3 : r.imp === 'trunk' ? 0 : r.imp === 'regional' ? 1 : 2;
                const order = roads.map((r, k) => k).sort((p, q2) => rank(roads[p]) - rank(roads[q2]) || p - q2);
                function buildRoad(r, k) {
                    const A = allNodes[r.a], B = allNodes[r.b], pa = posOfNode(A), pb = posOfNode(B);
                    const junction = B?.kind === 'junction';
                    const lines = pa && (pb || junction) ? refine(r.cells, pa, pb, r.imp, false, junction) : null;
                    if (!lines?.length) refineStats.unreachable++;
                    else {
                        const aligned=followTerrain(lines[0],r.imp);
                        lines[0]=junction ? aligned : approaches.add(aligned,r.imp==='local' ? branchOnPlain : null);
                    }
                    fineByRoute.set(k, lines || []);
                    return !!lines?.length;
                }
                const built = [], branches = [];
                let failed = false;
                for (const k of order) {
                    const r = roads[k];
                    if (allNodes[r.b].kind === 'junction') branches.push(k);
                    else if (buildRoad(r, k)) built.push(r);
                    else failed = true;
                }
                // 粗格上相邻的两岸在细地形上可能隔水。只为断掉的通路换线，然后才接入新城和关隘。
                let reserve = network.reserveRoads;
                while (failed && reserve?.length) {
                    failed = false;
                    const repairs = localRoadPlan(allNodes, built, reserve, 0);
                    const pending = [];
                    for (const r of reserve) {
                        if (!repairs.has(r)) {
                            pending.push(r);
                            continue;
                        }
                        const k = roads.length;
                        if (buildRoad(r, k)) {
                            roads.push(r);
                            built.push(r);
                        }
                        else {
                            fineByRoute.delete(k);
                            failed = true;
                        }
                    }
                    reserve = pending;
                }
                // 细化失败的候选不能记入历史或导航。手绘道路没有自动候选。
                if (reserve?.length) marketRoads(allNodes, built, reserve, density, meanDensity, cfg.transport, W, r => {
                    if (!buildRoad(r, roads.length)) {
                        fineByRoute.delete(roads.length);
                        return false;
                    }
                    roads.push(r);
                    return true;
                });
                for (const k of branches) buildRoad(roads[k], k);
            }
            // 焊接：每条路两端必须落在城址或另一条路上；端点离路网还有缝（含经度接缝外的端点）就补一段接上
            refineStats.ms = Date.now() - tRoad0;
            const weldStats = { welded: 0, open: 0, maxGap: 0 }, weldLinks = [];
            {
                const CELL = 4, grid = new Map(), gk = (x, y) => Math.floor(y / CELL) * 65536 + Math.floor((((x % FW) + FW) % FW) / CELL);
                const segs = []; // [route, lineIdx]
                fineByRoute.forEach((ls, k) => ls.forEach((l, li) => {
                    const id = segs.push([k, li]) - 1;
                    const seen = new Set();
                    const add = (x, y) => { const kk = gk(x, y); if (!seen.has(kk)) {
                        seen.add(kk);
                        (grid.get(kk) || grid.set(kk, []).get(kk)).push(id);
                    } };
                    if (l.length >= 2)
                        add(l[0], l[1]);
                    for (let i = 2; i < l.length; i += 2) {
                        const dx = l[i] - l[i - 2], dy = l[i + 1] - l[i - 1];
                        if (Math.abs(dx) > 8)
                            continue;
                        const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (CELL / 2)));
                        for (let t = 1; t <= steps; t++)
                            add(l[i - 2] + dx * t / steps, l[i - 1] + dy * t / steps);
                    }
                }));
                const RKw = { trunk: 0, regional: 1, local: 2 };
                const nearestOn = (x, y, self, R) => {
                    let best = null, bd = R;
                    const myRk = RKw[roads[self].imp]; /* 只接到同级或更高级的路上：分级显示时也连着 */
                    const r = Math.ceil(R / CELL), seen = new Set();
                    for (let oy = -r; oy <= r; oy++)
                        for (let ox = -r; ox <= r; ox++)
                            for (const id of grid.get(gk(x + ox * CELL, y + oy * CELL)) || []) {
                                if (seen.has(id))
                                    continue;
                                seen.add(id);
                                const [k, li] = segs[id];
                                if (k === self || RKw[roads[k].imp] > myRk)
                                    continue;
                                const l = fineByRoute.get(k)[li];
                                for (let i = 2; i < l.length; i += 2) {
                                    const ax = l[i - 2], ay = l[i - 1];
                                    if (Math.abs(l[i] - ax) > 8)
                                        continue;
                                    const sh = Math.round((x - ax) / FW) * FW, axs = ax + sh, ex = l[i] - ax, ey = l[i + 1] - ay;
                                    if (Math.abs(axs - x) > R + 8 || Math.abs(ay - y) > R + 8)
                                        continue;
                                    const L2 = ex * ex + ey * ey, t = L2 ? Math.max(0, Math.min(1, ((x - axs) * ex + (y - ay) * ey) / L2)) : 0, qx = axs + ex * t, qy = ay + ey * t, d = Math.hypot(qx - x, qy - y);
                                    if (d < bd && segDry(x, y, qx, qy)) {
                                        bd = d;
                                        best = [qx, qy, d, (i === 2 && t === 0) || (i === l.length - 2 && t === 1), k];
                                    }
                                }
                            }
                    return best;
                };
                fineByRoute.forEach((ls, k) => {
                    if (!ls.length)
                        return;
                    const r = roads[k];
                    for (const [end, node] of [[0, allNodes[r.a]], [1, allNodes[r.b]]]) {
                        const li = end ? ls.length - 1 : 0, l = ls[li], x = end ? l[l.length - 2] : l[0], y = end ? l[l.length - 1] : l[1];
                        const P0 = posOfNode(node);
                        let tgt = null;
                        if (P0) {
                            const px0 = P0[0] + Math.round((x - P0[0]) / FW) * FW;
                            if (Math.hypot(px0 - x, P0[1] - y) > 0.05)
                                tgt = [px0, P0[1]];
                        }
                        else { // 接到路上：先剪掉贴着主路走的末梢（否则接点处折回成小钩），再从新端点垂直接上
                            let l2 = Array.from(l);
                            const pop = () => end ? l2.splice(l2.length - 2, 2) : l2.splice(0, 2), tip = () => end ? [l2[l2.length - 2], l2[l2.length - 1]] : [l2[0], l2[1]];
                            while (l2.length > 4) {
                                const [ax, ay] = tip(), q = nearestOn(ax, ay, k, 1.2);
                                if (!q || q[3])
                                    break;
                                pop();
                            } // 碰到的是别的路的端点（路口处首尾相接）不剪
                            if (l2.length !== l.length) {
                                ls[li] = Float32Array.from(l2);
                            }
                            const [tx, ty] = tip(), q = nearestOn(tx, ty, k, 12);
                            if (!q) {
                                weldStats.open++;
                                weldLinks.push({ source: k, end, target: -1, x: tx, y: ty });
                                continue;
                            }
                            if (q[2] > 0) {
                                weldStats.maxGap = Math.max(weldStats.maxGap, +q[2].toFixed(2));
                                const L = ls[li];
                                ls[li] = Float32Array.from(end ? [...L, q[0], q[1]] : [q[0], q[1], ...L]);
                                weldStats.welded++;
                            }
                            weldLinks.push({ source: k, end, target: q[4], x: q[0], y: q[1] });
                            continue;
                        }
                        if (!tgt || !segDry(x, y, tgt[0], tgt[1]))
                            continue;
                        weldStats.maxGap = Math.max(weldStats.maxGap, +Math.hypot(tgt[0] - x, tgt[1] - y).toFixed(2));
                        ls[li] = Float32Array.from(end ? [...l, tgt[0], tgt[1]] : [tgt[0], tgt[1], ...l]);
                        weldStats.welded++;
                    }
                });
            }
            repairRoadLinks({ lines: fineByRoute, links: weldLinks, width: FW, segDry });
            // An unresolved branch has no junction. Remove the whole branch, then any
            // branch depending on it, so the map and navigation never publish a dead stub.
            let removedBranch;
            do {
                removedBranch = false;
                for (const link of weldLinks) {
                    if (!fineByRoute.get(link.source)?.length)
                        continue;
                    if (link.status === 'connected' && fineByRoute.get(link.target)?.length)
                        continue;
                    if (link.status === 'connected')
                        link.status = 'missing';
                    fineByRoute.set(link.source, []);
                    removedBranch = true;
                }
            } while (removedBranch);
            weldStats.verified = weldLinks.filter(x => x.status === 'connected').length;
            weldStats.unresolved = weldLinks.filter(x => x.status !== 'connected').length;
            roads.forEach((r, k) => { for (const l of fineByRoute.get(k))
                roadOut[r.imp].push(l); });
            // 集镇吸附到实际路线上（全分辨率）。
            {
                const lines = roadOut.trunk.concat(roadOut.regional, roadOut.local);
                allSettlements.forEach((st, ci) => {
                    if (st.role !== 'trade')
                        return;
                    const c = cityOut[ci];
                    let bx = 0, by = 0, bd = 7;
                    for (const l of lines) {
                        if (Math.abs(l[0] - c.x) > 400 && Math.abs(l[l.length - 2] - c.x) > 400)
                            continue;
                        for (let i = 2; i < l.length; i += 2) {
                            const ax = l[i - 2], ay = l[i - 1], ex = l[i] - ax, ey = l[i + 1] - ay;
                            if (Math.abs(ax - c.x) > 8 || Math.abs(ay - c.y) > 8)
                                continue;
                            const L2 = ex * ex + ey * ey, t = L2 ? Math.max(0, Math.min(1, ((c.x - ax) * ex + (c.y - ay) * ey) / L2)) : 0, qx = ax + ex * t, qy = ay + ey * t, d = Math.hypot(qx - c.x, qy - c.y);
                            if (d < bd) {
                                bd = d;
                                bx = qx;
                                by = qy;
                            }
                        }
                    }
                    if (bd < 7 && (sitePixel(bx,by)===sitePixel(c.x,c.y) || !occupiedSites.has(sitePixel(bx,by))) && settlementClimateAt(settlementTerrain, bx, by) && G.Noise.coastSurface(P.elev, FW, P.H, bx, by) > 0.2 && G.Noise.surface(Hy.lakeSoft, FW, P.H, bx, by) < 0.35) {
                        occupiedSites.delete(sitePixel(c.x,c.y));
                        occupiedSites.add(sitePixel(bx,by));
                        c.x = bx;
                        c.y = by;
                    }
                });
            }
            // A shipping record owns one continuous, validated polyline between two actual settlements.
            const seaLanes = [], builtSea = [];
            const connectedPorts = new Set();
            function publishLane(r) {
                const A = settlements[r.a], B = settlements[r.b];
                const lines = refine(r.cells, [A.fx, A.fy], [B.fx, B.fy], r.imp, r.lake ? 'lake' : true);
                if (!lines?.length)
                    return;
                for (const l of lines) {
                    roadOut.sea.push(l);
                    if (r.imp === 'trunk')
                        roadOut.seaTrunk.push(l);
                }
                const sheltered = r.lake || (r.km <= 840 && r.cells.every(c => dCoast[c] * cellKm <= 120));
                connectedPorts.add(r.a);
                connectedPorts.add(r.b);
                seaLanes.push({ sheltered, imp: r.imp, sa: r.a, sb: r.b, km: Math.round(r.km), flow: r.flow || 'coastal', oneWay: !!r.oneWay, season: r.season || 0, lines });
                builtSea.push(r);
            }
            for (const r of seaRoutes) publishLane(r);
            for (const r of network.coastalAlternatives)
                if (!connectedPorts.has(r.a) || !connectedPorts.has(r.b)) publishLane(r);
            // 内河航运：流量足够的大河可以行船——从最上游的河港起，顺流而下直到入海（或入湖）口，在河口接上海运；支流的航道在汇流处并入干流
            const riverLanes = [];
            roadOut.river = [];
            roadOut.riverTrunk = [];
            if (state) {
                const RV = Hy.rivers, rp = RV.pts, ro = RV.offs, nRch = ro.length - 1, NAVQ = Hy.qth * 25, BIGQ = Hy.qth * 120, NBX = Math.ceil(FW / 4);
                const key = (x, y) => (Math.round(x * 4) % (FW * 4) + FW * 4) % (FW * 4) + ',' + Math.round(y * 4); // 经度接缝：河段端点可落在 0..W 之外，按经度取模比对
                const startOf = new Map();
                for (let r = 0; r < nRch; r++)
                    if (ro[r + 1] > ro[r])
                        startOf.set(key(rp[ro[r] * 7], rp[ro[r] * 7 + 1]), r);
                const downR = new Int32Array(nRch).fill(-1), indeg = new Int32Array(nRch);
                for (let r = 0; r < nRch; r++) {
                    const k = ro[r + 1] - 1;
                    if (k < ro[r])
                        continue;
                    const t = startOf.get(key(rp[k * 7], rp[k * 7 + 1]));
                    if (t !== undefined && t !== r) {
                        downR[r] = t;
                        indeg[t]++;
                    }
                }
                const bucket = new Map(), bx = x => Math.floor((((x % FW) + FW) % FW) / 4);
                for (let r = 0; r < nRch; r++)
                    for (let k = ro[r]; k < ro[r + 1]; k++)
                        if (rp[k * 7 + 2] >= NAVQ) {
                            const b = bx(rp[k * 7]) + ':' + Math.floor(rp[k * 7 + 1] / 4);
                            let L = bucket.get(b);
                            if (!L)
                                bucket.set(b, L = []);
                            L.push(k, r);
                        }
                const head = new Int32Array(nRch).fill(-1), users = Array.from({ length: nRch }, () => []);
                allSettlements.forEach((st, si) => {
                    if (st.fx === undefined || st.tier === 'site')
                        return;
                    let bd = 3.2, bkk = -1, br = -1;
                    const cx = bx(st.fx), cy = Math.floor(st.fy / 4);
                    for (let dy = -1; dy <= 1; dy++)
                        for (let dx = -1; dx <= 1; dx++) {
                            const L = bucket.get(((cx + dx + NBX) % NBX) + ':' + (cy + dy));
                            if (!L)
                                continue;
                            for (let t = 0; t < L.length; t += 2) {
                                const k = L[t];
                                let ddx = Math.abs(rp[k * 7] - st.fx);
                                ddx = Math.min(ddx, FW - ddx);
                                const d = Math.hypot(ddx, rp[k * 7 + 1] - st.fy);
                                if (d < bd) {
                                    bd = d;
                                    bkk = k;
                                    br = L[t + 1];
                                }
                            }
                        }
                    if (br < 0)
                        return;
                    if (head[br] < 0 || bkk < head[br])
                        head[br] = bkk;
                    users[br].push(si);
                });
                // 自上游向下游：有河港的河段，其下游河段整段通航（直到河口）
                const queue = [];
                for (let r = 0; r < nRch; r++)
                    if (!indeg[r])
                        queue.push(r);
                for (let qi = 0; qi < queue.length; qi++) {
                    const r = queue[qi], t = downR[r];
                    if (t < 0)
                        continue;
                    if (head[r] >= 0) {
                        let k0 = ro[t];
                        while (k0 < ro[t + 1] - 1 && rp[k0 * 7 + 2] < NAVQ)
                            k0++;
                        if (head[t] < 0 || k0 < head[t])
                            head[t] = k0;
                        for (const u of users[r])
                            if (users[t].length < 8 && !users[t].includes(u))
                                users[t].push(u);
                    }
                    if (--indeg[t] === 0)
                        queue.push(t);
                }
                for (let r = 0; r < nRch; r++) {
                    if (head[r] < 0 || ro[r + 1] - head[r] < 2)
                        continue;
                    const pts = [];
                    for (let k = head[r]; k < ro[r + 1]; k++)
                        pts.push(rp[k * 7], rp[k * 7 + 1]);
                    const line = Float32Array.from(pts), imp = rp[head[r] * 7 + 2] >= BIGQ ? 'trunk' : 'regional';
                    roadOut.river.push(line);
                    if (imp === 'trunk')
                        roadOut.riverTrunk.push(line);
                    riverLanes.push({ imp, lines: [line], sas: users[r].slice(0, 8), q: Math.round(rp[(ro[r + 1] - 1) * 7 + 2] / Hy.qth) });
                }
            }
            // 导航图：节点 = 城市/锚点，边 = 道路/海路（含长度与地形）
            function traceRoute(r, lines, a, b) {
                const cells = [];
                let km = 0, climb = 0;
                const record = (x, y) => {
                    const c = Math.min(H - 1, Math.max(0, Math.floor(y / 2))) * W + ((Math.floor(x / 2) % W) + W) % W;
                    if (c !== cells.at(-1))
                        cells.push(c);
                };
                for (const line of lines) {
                    record(line[0], line[1]);
                    for (let k = 2; k < line.length; k += 2) {
                        const x = line[k - 2], y = line[k - 1], dx = line[k] - x, dy = line[k + 1] - y;
                        const n = Math.max(1, Math.ceil(Math.hypot(dx, dy)));
                        km += fcellKm * Math.hypot(dx * Math.cos((.5 - (y + dy / 2) / FH) * Math.PI), dy);
                        if (r.mode === 'road')
                            climb += Math.max(0, fe[cellAtF([line[k], line[k + 1]])] - fe[cellAtF([x, y])]);
                        for (let t = 1; t <= n; t++)
                            record(x + dx * t / n, y + dy * t / n);
                    }
                }
                r.cells = cells;
                routeList.push({ a, b, km, climb, grade: climb / Math.max(1, km * 1000), mode: r.mode, imp: r.imp, cells });
                return km;
            }
            for (const [i, r] of roads.entries()) {
                const lines = fineByRoute.get(i);
                if (lines.length)
                    traceRoute(r, lines, allNodes[r.a].cell, allNodes[r.b].cell);
            }
            for (const [i, r] of builtSea.entries()) {
                const lane = seaLanes[i];
                lane.km = Math.round(traceRoute(r, lane.lines, settlements[r.a].cell, settlements[r.b].cell));
            }
            const roadRecords = (() => { const idxOf = new Map(allSettlements.map((s, k) => [s, k])); return roads.map((r, k) => { const A = allNodes[r.a], B = allNodes[r.b]; return { imp: r.imp, a: A ? A.cell : -1, b: B ? B.cell : -1, sa: A && A.s && idxOf.has(A.s) ? idxOf.get(A.s) : -1, sb: B && B.s && idxOf.has(B.s) ? idxOf.get(B.s) : -1, cells: r.cells, lines: fineByRoute.get(k) }; }).filter(r => r.lines.length); })();
            return { roadOut, routeList, seaLanes, builtSea, riverLanes, refineStats, weldStats, weldLinks, roadRecords };
        }
        const { roadOut, routeList, seaLanes, builtSea, riverLanes, refineStats, weldStats, weldLinks, roadRecords } = refineTransport(settlements, network, allSettlements, cityOut, state);
        // 早期划区用粗路网，现世交通表只登记实际成路经过的格子。
        roadTier.fill(0);
        for (const r of routeList) if (r.mode==='road') {
            const rank = r.imp==='trunk' ? 1 : r.imp==='regional' ? 2 : 3;
            for (const c of r.cells) if (!roadTier[c] || rank<roadTier[c]) roadTier[c]=rank;
        }
        let tribalArea = 0, claimArea = 0;
        for (let i = 0; i < N; i++)
            if (domain[i]) {
                claimArea += area[(i / W) | 0];
                if (state[i] < 0)
                    tribalArea += area[(i / W) | 0];
            }
        const stats = {
            worldName: draw(LIBS[(cfg.seed >>> 0) % LIBS.length] || LIBS[0], 'regions').replace(/(地区|平原|高原)$/, ''),
            population: Math.round(popTotal), popRange: [popMin, popMax], supportRange: [capMin, capMax], countries: nK, provinces: provinces.length,
            settlements: cityOut.length, townTarget: target, cultures: cultures.length, languages: languages.length, religions: religions.length, tribalShare: tribalArea / Math.max(1, claimArea),
            landArea: Math.round(claimArea), cellKm, era, eraLabel: AD.label, tribes: tribes.length, jimis: jimis.length, roads: routeList.length - builtSea.length, seaRoutes: builtSea.length, bridges: 0, roadBuild: Object.assign({}, refineStats, weldStats)
        };
        // ---- 细部自然地名（放在所有原有命名之后，不改变已有地名）：支脉、丘陵、各级河流 ----
        {
            const comps8 = (mask, minN) => {
                const lab = new Int32Array(N), out = [];
                let id = 0;
                for (let s0 = 0; s0 < N; s0++) {
                    if (!mask(s0) || lab[s0])
                        continue;
                    id++;
                    const c = [s0];
                    lab[s0] = id;
                    for (let h = 0; h < c.length; h++)
                        for (let d = 0; d < 8; d++) {
                            const j = NB[c[h] * 8 + d];
                            if (j >= 0 && !lab[j] && mask(j)) {
                                lab[j] = id;
                                c.push(j);
                            }
                        }
                    if (c.length >= minN)
                        out.push(c);
                }
                return out;
            };
            const geom = (comp) => {
                const y0 = (comp[0] / W) | 0, x0 = comp[0] - y0 * W;
                let sx = 0, sy = 0, best = comp[0];
                const pts = comp.map(i => { const y = (i / W) | 0; let x = i - y * W; if (x - x0 > W / 2)
                    x -= W; if (x0 - x > W / 2)
                    x += W; if (e[i] > e[best])
                    best = i; sx += x; sy += y; return [x, y, e[i]]; });
                const mx = sx / comp.length, my = sy / comp.length;
                let cxx = 0, cyy = 0, cxy = 0;
                for (const [x, y] of pts) {
                    cxx += (x - mx) ** 2;
                    cyy += (y - my) ** 2;
                    cxy += (x - mx) * (y - my);
                }
                const th = 0.5 * Math.atan2(2 * cxy, cxx - cyy), l1 = (cxx + cyy) / 2 + Math.sqrt(((cxx - cyy) / 2) ** 2 + cxy * cxy);
                return { pts, mx, my, th, len: Math.sqrt(l1 / comp.length) * 8, best, cell: Math.round(my) * W + ((Math.round(mx) % W) + W) % W };
            };
            const fine = [];
            // 支脉：大山脉内部更高的一段（阈值取山脉基准与主峰之间），只在放大后出现
            for (const par of comps8(i => land[i] && e[i] >= 1500, 150)) {
                let pk = 0;
                for (const i of par)
                    if (e[i] > pk)
                        pk = e[i];
                const thr = 1500 + 0.42 * (pk - 1500), inPar = new Uint8Array(N);
                for (const i of par)
                    inPar[i] = 1;
                for (const c of comps8(i => inPar[i] && e[i] >= thr, 10)) {
                    if (c.length > par.length * 0.6)
                        continue;
                    const g = geom(c), [x, y] = toFull(c.reduce((b, i) => e[i] > e[b] ? i : b, c[0]));
                    fine.push({ type: 'ridge', g, size: c.length, base: thr, peak: Math.round(e[g.best]), x, y });
                }
            }
            // 丘陵：不含 1500 m 以上山体的独立低山丘陵区
            const hill = new Uint8Array(N);
            for (let i = 0; i < N; i++)
                hill[i] = land[i] && !ice[i] && e[i] >= 550 ? 1 : 0;
            for (const c of comps8(i => hill[i], 18)) {
                if (c.some(i => e[i] >= 1500))
                    continue;
                const g = geom(c);
                fine.push({ type: 'hills', g, size: c.length, base: 550, peak: Math.round(e[g.best]) });
            }
            fine.sort((a, b) => b.size - a.size);
            let nRidge = 0, nHill = 0;
            for (const f of fine) {
                if (f.type === 'ridge' ? nRidge++ >= 70 : nHill++ >= 60)
                    continue;
                const lib = libAt(f.g.cell);
                let name = draw(lib, 'mountains', f.type === 'ridge' ? '岭' : '山');
                if (f.type === 'hills')
                    name = name.replace(/(山脉|山地|群山|山系|山|岭|峰|岳)$/, '') + (f.size > 60 ? '丘陵' : '岭');
                else if (/(山脉|山地|群山|山系)$/.test(name))
                    name = name.replace(/(山脉|山地|群山|山系)$/, '') + '岭'; // 支脉是山脉里的一段山岭，不再叫“山脉”
                else if (!/(山|岭|峰|岳|嶂|峦|梁|岗|冈|坂|ー)$/.test(name))
                    name += '岭';
                const [x, y] = [(f.g.mx + 0.5) * 2, (f.g.my + 0.5) * 2];
                labels.push({ type: f.type, name, x, y, angle: f.g.th, len: f.g.len, size: f.size, peak: f.peak, ridge: ridgeOf(f.g.pts, f.g.th, f.base) });
            }
            // 各级河流：原有的 40 条大河认领各自的干流，其余干支流按长度依次命名（放大逐级显示）
            const RV = Hy.rivers, stems = RV.stems || [], rp = RV.pts, ro = RV.offs;
            const endOf = st => { const r = st.r[0], k = ro[r + 1] - 1; return [rp[k * 7], rp[k * 7 + 1]]; };
            const taken = new Set();
            riverNames.forEach(rn => { let bi = -1, bd = 5; stems.forEach((st, si) => { if (st.mouth !== 'ocean' || taken.has(si))
                return; const [x, y] = endOf(st), d = Math.hypot(x - rn.x, y - rn.y); if (d < bd) {
                bd = d;
                bi = si;
            } }); if (bi >= 0) {
                taken.add(bi);
                rn.stem = bi;
                rn.tier = stems[bi].tier;
                rn.km = stems[bi].km;
            } });
            const midOf = st => { let n = 0; for (const r of st.r)
                n += ro[r + 1] - ro[r]; let h = n / 2; for (let j = st.r.length - 1; j >= 0; j--) {
                const r = st.r[j], m = ro[r + 1] - ro[r];
                if (h < m) {
                    const k = ro[r] + Math.floor(h);
                    return [rp[k * 7], rp[k * 7 + 1]];
                }
                h -= m;
            } return endOf(st); };
            const minKm = 2 * Math.PI * R * 0.0005, cand = stems.map((st, si) => [st, si]).filter(([st, si]) => !taken.has(si) && (st.tier <= 2 || st.km >= minKm)).sort((a, b) => a[0].tier - b[0].tier || b[0].km - a[0].km).slice(0, 2200);
            for (const [st, si] of cand) {
                const [x, y] = midOf(st), ci = Math.min(H - 1, Math.max(0, (y / 2) | 0)) * W + ((((x / 2) | 0) % W) + W) % W;
                let cell = ci;
                if (!(land[cell] && civ[cell]))
                    for (let d = 0; d < 8; d++) {
                        const j = NB[ci * 8 + d];
                        if (j >= 0 && land[j] && civ[j]) {
                            cell = j;
                            break;
                        }
                    }
                riverNames.push({ x, y, q: 0, name: riverName(libAt(cell)), stem: si, tier: st.tier, km: st.km, minor: 1 });
            }
        }
        // 历史推演（core/history.js）所需的中间量：只留在 Worker 内，不随 ready 消息发往页面
        const hist = {
            ...settlementTerrain, speciesLibraries, founders, terrainSites, aridity: dryStress, excessWater: wetStress, straitSites, oasisSites: Array.from(oasisSites.values()),
            W, H, N, FW, R, cellKm, lat, cosL, area, NB, gdist, era: cfg.era | 0, seed: cfg.seed, endYear: cfg.endYear || 0,
            land, ice, domain, oceanCoast, dCoast, e, eN, slopeN, T, Pr, kop, biome, order, grazing, woodland, pot, hab, weight, density, newW, stateFr,
            histV, basin: histV >= 2 ? riverBasins() : null, civ, civCost: CV.cost, civSeeds: civSeeds.map(s => ({ cell: s.cell, primary: s.primary })), civLib, subsistence,
            relSeeds: relSeeds.map(s => s.cell), relRaw: religionRaw, relCost: RG.cost, religion, culture,
            country: state, province, frontier, claimed,
            settlements: allSettlements.map(s => ({ cell: s.cell, ...(s.ancientPort && {ancientPort:s.ancientPort}), ...(s.creation != null && { creation: s.creation }), ...(s.refuge && {refuge:s.refuge}), ...(s.treeCity && {treeCity:true}), name: s.name, pop: s.pop, score: s.score || 0, tier: s.tier, type: s.type, role: s.role, capital: s.capital, seat: s.seat, newSeat: !!s.newSeat })),
            LIBS, usedNames, popTotal,
            // 道路：两端的格与聚落（用于推算修建年代），以及最终绘制的全分辨率折线
            ...(G.debugSociety && G.debugSociety.roadConnections ? { roadConnections: weldLinks } : {}),
            seaLanes, riverLanes,
            roads: roadRecords
        };
        return {
            hist, ...(generatedProvinces && { generatedProvinces }),
            W, H, country: state, province, culture, language: langOut, religion, gov, nominal: claimed, tribe, jimi, popDensity: density, agri: pot, hab,
            countries, provinces, cultures, languages, religions, tribes, jimis, cities: cityOut, roads: roadOut, bridges: [], labels, riverNames,
            plates: P.plates.map(p => { const x = (p.lon + 180) / 360 * P.W, y = (90 - p.lat) / 180 * P.H; const ci = Math.min(H - 1, (y / 2) | 0) * W + Math.min(W - 1, (x / 2) | 0); const lib = land[ci] && civ[ci] > 0 ? libAt(ci) : LIBS[p.id % LIBS.length]; const desc = !p.continental ? (p.area > 0.06 * 4 * Math.PI ? '大洋' : '海') : (T[ci] < -4 ? '冻原' : e[ci] > 1500 ? '高原' : '平原'); return { name: draw(lib, 'regions').replace(/(地区|平原|高原)$/, '') + desc + '板块', x, y, ve: p.ve, vn: p.vn, speed: p.speed, continental: p.continental }; }),
            symbols: P.volcanoes.filter(([x, y]) => P.elev[Math.floor(y) * P.W + Math.floor(x)] > -400).map(([x, y]) => ['volcano', x, y]),
            // 文明 / 语言影响强度：到本文明（语言）起源核心的扩散代价，按各自 90% 分位归一 → 核心浓、边缘淡（与实际治理同样的渐变）
            ...(() => {
                const inf = (lab, cost) => {
                    let mx = 0;
                    for (let i = 0; i < N; i++)
                        if (lab[i] > mx)
                            mx = lab[i];
                    const n = mx + 1, buckets = Array.from({ length: n }, () => []);
                    for (let i = 0; i < N; i += 3)
                        if (lab[i] >= 0 && isFinite(cost[i]))
                            buckets[lab[i]].push(cost[i]);
                    const q = buckets.map(b => { if (!b.length)
                        return 1; b.sort((x, y) => x - y); return Math.max(1e-6, b[Math.floor(b.length * 0.9)]); });
                    const out = new Uint8Array(N);
                    for (let i = 0; i < N; i++)
                        if (lab[i] >= 0) {
                            const c = isFinite(cost[i]) ? cost[i] / q[lab[i]] : 1.2;
                            out[i] = Math.round(255 * Math.max(0.14, Math.min(1, 1.12 - 0.95 * Math.pow(c, 0.85))));
                        }
                    return out;
                };
                return { civInf: inf(culture, CV.cost), langInf: inf(langOut, LG.cost) };
            })(),
            libs: LIBS.map(l => ({ id: l.id, label: l.label, style: l.style, mode: l.mode, x: l.x?.city ? { city: l.x.city } : undefined, cat: l.cat, base: l.base, c: l.c, cities: l.n.cities, rivers: l.n.rivers, lakes: l.n.lakes, mountains: l.n.mountains, regions: l.n.regions, streets: l.n.streets || [] })), civ, oceanCoast,
            stats, routes: routeList, cost: roadFr, roadTier, land, ice, cellKm, govDays, era, admin: AD
        };
    }
    G.Society = { run, marketRoads, roadApproaches, roadBridges, connectRoads, shapeRoad, gridDistance, repairRoadLinks, landRoadAnchor, provinceSeatScores, settlementClimateAt };
})(typeof self !== 'undefined' ? self : this);
