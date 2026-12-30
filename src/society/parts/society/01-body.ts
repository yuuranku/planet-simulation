    const { mulberry32, simplex2 } = G.Noise;
    const D2RSoc = Math.PI / 180;
    const clampSoc = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
    const smoothstep = (a: number, b: number, x: number) => { const t = clampSoc((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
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
    function seatScore(hab: number, pot: number, coastal: number, river: number, portScore?: number) {
        const harbor = portScore === undefined ? coastal : (portScore > 0 ? portScore / 128 : 0.2 * coastal);
        return hab + pot + 0.3 * harbor + 0.2 * (river ? 1 : 0);
    }
    interface SeatFieldsSoc {
        hab: ArrayLike<number>; pot: ArrayLike<number>; oceanCoast: ArrayLike<number>; order: ArrayLike<number>;
        portScores?: Uint8Array | undefined;
    }
    function provinceSeatScores({ hab, pot, oceanCoast, order, portScores }: SeatFieldsSoc) {
        return Float64Array.from(hab, (v, i) => seatScore(v, pot[i], oceanCoast[i], order[i], portScores?.[i]));
    }
    // World-space town coordinates use the same fine climate grid as the town view.
    function settlementClimateAt(h: any, x: number, y: number) {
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
    function landRoadAnchor(point: any, width: number, height: number, dry: any) {
        const cx = Math.floor(point[0]), cy = Math.floor(point[1]);
        let best: any = null, distance = Infinity;
        const inland = (x: number, y: number) => y >= 0 && y < height && dry(x, y) && dry(x - .25, y) && dry(x + .25, y) && dry(x, y - .25) && dry(x, y + .25);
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
    function repairRoadLinks({ lines, links, width, segDry }: any) {
        const wrapDistance = (x: number, z: number) => { let dx = x - z; if (dx > width / 2)
            dx -= width;
        else if (dx < -width / 2)
            dx += width; return dx; };
        const nearest = (target: any, x: number, y: number, limit: number) => {
            let best: any = null, min = limit;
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
    function Heap(this: any, cap: number): any { this.k = new Int32Array(cap); this.v = new Float64Array(cap); this.n = 0; }
    Heap.prototype.push = function (this: any, key: number, val: number) {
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
    Heap.prototype.pop = function (this: any) {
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
    function roadBridges(P: any, Hy: any, roadOut: any) {
        const FW=P.W, qth=Hy.qth, bridges: any[]=[];
        const rv = Hy.rivers, cellH = new Map(), key = (x: number, y: number) => (Math.floor(y / 4) * 4096 + Math.floor(((x % FW) + FW) % FW / 4));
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
        const seen = new Map<number, any[]>();
        function duplicate(x: number, y: number) {
            const row = Math.floor(y);
            for (let r = row - 1; r <= row + 1; r++) {
                const points = seen.get(r);
                if (points?.some((o: any) => Math.abs(o[0] - x) < 0.6 && Math.abs(o[1] - y) < 0.6))
                    return true;
            }
            if (!seen.has(row)) seen.set(row, []);
            seen.get(row)!.push([x, y]);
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
    function shapeRoad(P: any, Hy: any, line: any, imp: any, clear: any) {
        if (line.length < 6) return line;
        const { W, H, elev } = P, local = imp === 'local';
        const height = (x: number, y: number) => G.Noise.surfaceRaw(elev, W, H, x, y);
        const flow = (x: number, y: number) => Hy.q[Math.floor(y) * W + ((Math.floor(x) % W + W) % W)] / Hy.qth;
        const points: any[] = [line[0], line[1]];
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
            const options: any[] = [];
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
            options.sort((a: any,b: any)=>a.cost-b.cost);
            const best = options.find((p: any)=>clear(left,top,p.u,p.v) && clear(p.u,p.v,bx,by));
            if (best) points.push(best.u,best.v);
            else points.push(x,y);
        }
        points.push(line.at(-2),line.at(-1));
        // 在干燥的缓坡上拉直不必要的格点绕行。比较新旧路段的真实断面，
        // 不能抄近道穿过水体、另开渡口或切上山脊。正反交替，避免偏向一端。
        const gradeCost = (ax: number,ay: number,bx: number,by: number) => {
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
    function roadApproaches(width: number, clear: any) {
        const paths = new Map();
        function anchor(line: any, end: any) {
            const i = end ? line.length-2 : 0;
            return Math.round((line[i]+width)*1000)%(width*1000) + ',' + Math.round(line[i+1]*1000);
        }
        function remember(line: any) {
            for (const end of [false,true]) {
                const key=anchor(line,end);
                if (!paths.has(key)) paths.set(key,[]);
                paths.get(key).push({line,end});
            }
        }
        function prefix(line: any,end: any) {
            const pts: any[]=[];
            let len=0;
            for (let k=0; k<line.length; k+=2) {
                const i=end ? line.length-k-2 : k, x=line[i], y=line[i+1];
                if (k) len+=Math.hypot(x-pts.at(-1).x,y-pts.at(-1).y);
                pts.push({x,y,len,i});
                if (len>=4) break;
            }
            return pts;
        }
        function share(line: any,end: any,branch: any) {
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
        function add(line: Float32Array, branch?: ((ax: number, ay: number, bx: number, by: number) => number[][] | null) | null) {
            const path=share(share(line,false,branch),true,branch);
            remember(path);
            return path;
        }
        return {remember,add};
    }
    // 细化结束后再按实际端点查连通性。小路网从已有城址同时出发，沿最便宜的陆路
    // 并入另一个路网。每次只合并两个原本不相通的分组，孤岛不会向对岸画线。
    interface RoadEdgesSoc { checked?: Uint8Array; open?: Uint8Array }
    type RoadHydroSoc = Required<Pick<GeoInput['Hy'], 'lake' | 'q' | 'qth'>>;
    function connectRoads(P: Pick<GeoInput['P'], 'W' | 'H' | 'elev'>, Hy: RoadHydroSoc,
        cities: readonly ({ x: number; y: number; tier?: string } | null)[], roads: readonly { lines: readonly Float32Array[] }[],
        surface: { segment(x: number, y: number, u: number, v: number, medium: number): boolean },
        Cl?: { P?: ArrayLike<number> }, edges: RoadEdgesSoc = {}) {
        const { W, H, elev } = P;
        const prArr = Cl?.P;
        const wrap = (x: number) => (x % W + W) % W;
        const center = (j: number): [number, number] => [j % W + .5, Math.floor(j / W) + .5];
        const clear: any = (x: number,y: number,u: number,v: number) => surface.segment(x,y,u,v,0);
        const parent = new Map();
        function root(i: any) {
            let a=i;
            while (parent.has(a)) a=parent.get(a);
            if (a!==i) parent.set(i,a);
            return a;
        }
        const key = (x: number,y: number) => Math.round(wrap(x)*20)%(W*20) + ',' + Math.round(y*20);
        for (const r of roads) {
            for (const line of r.lines) {
                const a=root(key(line[0],line[1])), b=root(key(line.at(-2)!,line.at(-1)!));
                if (a!==b) parent.set(a,b);
            }
        }
        const groups = new Map(), target = new Map(), entries: any[] = [], turns: any = new Map();
        cities.forEach((c, i) => {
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
        const owner: any[] = [];
        for (const group of pending)
            for (const i of group) owner[i]=group;
        const dist = new Float64Array(W*H), pred = new Int32Array(W*H), visited: number[] = [];
        const queue = new (Heap as any)(256), links: any[] = [];
        function relax(j: number, cost: number, from: number) {
            if (!dist[j]) visited.push(j);
            dist[j]=cost;
            pred[j]=from;
            queue.push(j,cost);
        }
        // 各连通组的搜索共用同一地表。按有向边缓存，保留跨经线的采样方向。
        const checked = edges.checked ??= new Uint8Array(W*H), openEdge = edges.open ??= new Uint8Array(W*H);
        function closest(group: any) {
            for (const j of visited) dist[j]=0;
            visited.length=queue.n=0;
            for (const i of group) relax(entries[i],1,-i-1);
            while (queue.n) {
                const a=queue.pop(), cost=queue.top;
                if (cost!==dist[a]) continue;
                const next=target.get(a)?.find((i: any)=>owner[i]!==group);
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
                    const dryPen = prArr && flow <= 0.6 && prArr[b] < 140 ? 3.8 * (1 - prArr[b] / 140) : 0;
                    const step=DL[d]*(1+Math.max(0,elev[b]-2200)/750 + dryPen) + Math.abs(elev[b]-elev[a])/86
                        + (flow>1 ? .6+Math.min(5,Math.log2(flow)*.85) : 0);
                    if (dist[b] && cost+step>=dist[b]) continue;
                    const bit = 1 << d;
                    if (!(checked[a] & bit)) {
                        checked[a] |= bit;
                        if (clear(x+.5,y+.5,x+DX[d]+.5,yy+.5)) openEdge[a] |= bit;
                    }
                    if (openEdge[a] & bit) relax(b,cost+step,a);
                }
            }
            return null;
        }
        for (let n=0; n<pending.length-1; n++) {
            const group=pending[n], match=closest(group);
            if (!match) continue;
            // 只有上面已找到入口的非空城址才会写进 groups 和 target。
            const { sa,sb,path }=match, a=cities[sa]!, b=cities[sb]!, pts=[a.x,a.y];
            const append: any = (x: number,y: number) => {
                x+=Math.round((pts.at(-2)!-x)/W)*W;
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
    function nearbyRouteTest(graph: any) {
        // 用实际山口、坡度与渡河代价比较绕行；只搜索直达成本数倍以内的路段。
        const distance = new Float64Array(graph.length);
        const visited = new Uint32Array(graph.length);
        let search = 0;
        return function hasNearbyRoute(start: number, goal: number, limit: number) {
            const queue = new (Heap as any)(32);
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
    function marketRoads(nodes: any, built: any, reserve: any, density: any, meanDensity: number, level: number, width: number, build: any) {
        const graph: any[] = Array.from(nodes, () => []);
        const link = (r: any) => {
            graph[r.a].push([r.b, r.cost]);
            graph[r.b].push([r.a, r.cost]);
        };
        for (const r of built) link(r);
        const nearby = nearbyRouteTest(graph);
        const demand: any = nodes.map(({s,cell}: any) => {
            if (!s) return 0;
            const people = density[cell] / Math.max(.01,meanDensity);
            const hub = s.tier === 'metropolis' ? .28 : s.tier === 'city' ? .14 : 0;
            return Math.min(1, smoothstep(.55,3.5,people) + hub);
        });
        const limit = nodes.map(({s}: any,i: number) => 2 + ((demand[i] >= .25) as any) + ((demand[i] >= .65) as any) +
            ((demand[i] >= .8 && s.tier !== 'town') as any));
        // 不沿已有出城方向再挤一条平行路。跨经度接缝的相邻聚落取短弧。
        const position = ({s,cell}: any) => s?.fx!==undefined ? [s.fx/2,s.fy/2] : [cell%width+.5,Math.floor(cell/width)+.5];
        const positions = nodes.map(position);
        const angle = (a: number,b: number) => {
            const [x,y]=positions[a], [u,v]=positions[b], dx=u-x;
            return Math.atan2(v-y,dx-Math.round(dx/width)*width);
        };
        function openSide(a: number,b: number) {
            if (graph[a].length >= limit[a]) return false;
            const heading=angle(a,b);
            return !graph[a].some(([u]: any) => Math.cos(angle(a,u)-heading)>.83);
        }
        const pairs: any[] = [];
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
    function localRoadPlan(nodes: any, backbone: any, candidates: any, limitRatio: any, busy: any) {
        const graph: any[] = Array.from(nodes, () => []);
        const parent = nodes.map((_ : any, i: number) => i);
        const root = (n: number) => {
            while (n !== parent[n]) {
                parent[n] = parent[parent[n]];
                n = parent[n];
            }
            return n;
        };
        const selected = new Set();
        function retain(r: any) {
            selected.add(r);
            parent[root(r.a)] = root(r.b);
            graph[r.a].push([r.b, r.cost, r]);
            graph[r.b].push([r.a, r.cost, r]);
        }
        const local = candidates.slice().sort((a: any, b: any) => a.cost - b.cost || a.a - b.a || a.b - b.b);
        for (const r of backbone) retain(r);
        // 同一市镇已有两条通道时，先尝试沿线城镇接力。山口唯一可行的路仍然保留。
        // 度数只增不减，出堆时再计入路口代价，不需要重排所有候选。
        const pending = new (Heap as any)(Math.max(1, local.length));
        local.forEach((r: any, i: number) => pending.push(i, r.cost));
        const junctionCost = (n: number) => Math.max(0, graph[n].length - 1) * (busy?.[n] ? .52 : .16);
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
            if (a.some(([u]: any) => b.some(([v]: any) => u === v))) continue;
            if (!hasNearbyRoute(r.a, r.b, r.cost * limitRatio * (crowded ? 1.65 : 1))) retain(r);
        }
        // 候选路撤下后，山口或汇流点有时会成为没有聚落的尽头。从末梢向内修剪。
        const degree = graph.map((edges: any) => edges.length);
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
    function gridDistance(W: number) {
        return (a: number, b: number) => {
            const ya = (a / W) | 0, yb = (b / W) | 0;
            let dx = Math.abs(a - ya * W - (b - yb * W));
            dx = Math.min(dx, W - dx);
            return Math.hypot(dx, ya - yb);
        };
    }
    // 城址、路网和地名采用同一组有明显相对高度的山峰。
    function representativePeaks(P: any, Hy: any, R: number) {
        const FE = P.elev, FH = P.H, FWd = P.W, peaks: any[] = [];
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
        peaks.sort((a: any, b: any) => b[0] - a[0]);
        const sel: any[] = [], spacing = 250 / (2 * Math.PI * R / FWd);
        for (const p of peaks) {
            if (sel.length >= 260)
                break;
            const cl = Math.cos((90 - p[2] / FH * 180) * Math.PI / 180);
            if (sel.some((q: any) => { let dx = Math.abs(q[1] - p[1]); dx = Math.min(dx, FWd - dx); return Math.hypot(dx * cl, q[2] - p[2]) < spacing; }))
                continue;
            sel.push(p);
        }
        return sel;
    }
    // 每个地块只取一次地貌修正。面状地貌读取实际覆盖区域，灵泉在原有影响半径内衰减。
    function magicLandUse(M: any, { W, H, cellKm, cosL }: any) {
        if (!M?.settings.terrain || M.settings.enabled === false || !M.sites.length) return null;
        const rates: any[] = [], springs = new Map();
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
        return (i: number,y: number) => {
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

