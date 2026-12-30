// 道路分级制图。只生成屏幕用线，推演、导航、编辑和道路图层导出都用原路线。
(function (scope: unknown) {
    'use strict';
    const grades = ['trunk', 'regional', 'local'] as const;
    type Grade = typeof grades[number];
    type Ground = { segment(x: number, y: number, u: number, v: number, medium: number): boolean };
    type Height = (x: number, y: number) => number;
    type RoadWorld = {
        P: { W: number; H: number; elev: Float32Array };
        Hy: { lake: ArrayLike<number> };
        Cv: {
            cities: { x: number; y: number; pop: number; capital?: number; tier: string }[];
            roads: Record<Grade, Float32Array[]>;
            roadSources?: Partial<Record<Grade, { src: string }[]>>;
            bridges: number[][];
        };
    };
    const G = scope as {
        NavigationOverland: { surface(p: RoadWorld['P'], hy: RoadWorld['Hy']): Ground };
        Noise: { surfaceRaw(elevation: Float32Array, w: number, h: number, x: number, y: number): number };
        roadDisplay: typeof roadDisplay;
    };
    type Layer = Record<Grade, Float32Array[]> & { zoom: number; bridges: number[][]; cityRoads: Int16Array };
    type Edge = {
        a: Junction; b: Junction; rank: number; grade: Grade; length: number; authored: boolean;
        pts: Float32Array; bridges: number[][]; zoom: number; live: boolean; shown: boolean;
    };
    class Junction {
        root: Junction = this;
        links: Edge[] = [];
        city?: number;
        score = 0;
        major = 0;
        degree = 0;
        reached = false;
        x: number;
        y: number;
        constructor(x: number, y: number) { this.x = x; this.y = y; }
    }

    // 在两个固定点之间去掉小弧，山口和岸边限制截弯的幅度。
    function generalize(line: Float32Array, start: number, end: number, locks: Set<number> | null, land: Ground, height: Height) {
        const out = [line[start], line[start+1]];
        // 分段递归时投影点随弦变化，原始折点的高程只需在这条边上采一次。
        const heights: number[] = [];
        function append(a: number, b: number) {
            const x = line[a], y = line[a+1], u = line[b], v = line[b+1];
            const dx = u-x, dy = v-y, len2 = dx*dx + dy*dy;
            let cut = -1, max = -1;
            for (let j = a+2; j < b; j += 2) {
                const px = line[j], py = line[j+1];
                const t = len2 ? Math.min(1, Math.max(0, ((px-x)*dx + (py-y)*dy)/len2)) : 0;
                const cx = x+t*dx, cy = y+t*dy;
                const z = heights[(j-start)/2] ??= height(px, py);
                const error = Math.max(Math.hypot(px-cx, py-cy)/.053, Math.abs(z-height(cx,cy))/32);
                if (error > max) { cut = j; max = error; }
            }
            if (cut >= 0 && (max > 1 || !land.segment(x,y,u,v,0))) {
                append(a,cut);
                append(cut,b);
            } else out.push(u,v);
        }
        // 锁定的桥头原本总是第一个断点，先按原顺序分开，避免重复检查桥前的所有折点。
        let left = start;
        if (locks) for (let j = start+2; j < end; j += 2) {
            if (!locks.has(j)) continue;
            append(left,j);
            left = j;
        }
        append(left,end);
        return Float32Array.from(out);
    }

    function roadDisplay({ P, Hy, Cv }: RoadWorld): Layer[] {
        const { W, H, elev } = P;
        const land = G.NavigationOverland.surface(P, Hy);
        const height = (x: number,y: number) => G.Noise.surfaceRaw(elev,W,H,x,y);
        const key = (x: number,y: number) => Math.round(y*1000)*W*1000 + (Math.round(x*1000) % (W*1000) + W*1000) % (W*1000);
        // 一条路也可能直接经过城址，没有另一条路在此起止。
        const nodes = new Map<number, Junction>(), visited = new Set(Cv.cities.map(c => key(c.x,c.y))), edges: Edge[] = [];
        const crossings = new Map<Float32Array, number[][]>();
        for (const bridge of Cv.bridges) {
            const line = Cv.roads[grades[bridge[3]]][bridge[6]];
            if (!crossings.has(line)) crossings.set(line, []);
            crossings.get(line)!.push(bridge);
        }
        // 其他路线在中途接入时也要保留交点。经度在接缝两侧共用同一节点。
        for (const grade of grades) for (const line of Cv.roads[grade]) {
            for (let j = 0; j < line.length; j += 2) {
                const x = line[j], y = line[j+1], id = key(x,y);
                if ((!j || j === line.length-2 || visited.has(id)) && !nodes.has(id)) {
                    nodes.set(id, new Junction((x%W+W)%W, y));
                }
                visited.add(id);
            }
        }
        for (const [index,city] of Cv.cities.entries()) {
            const n = nodes.get(key(city.x,city.y));
            if (!n) continue;
            n.major = +(city.capital !== undefined || city.tier === 'metropolis');
            n.city = index;
            n.score = Math.max(1,city.pop || 0) * (city.tier === 'city' ? 2 : 1);
        }
        for (const [rank, grade] of grades.entries()) for (const [index, line] of Cv.roads[grade].entries()) {
            // 在自动路网中新增或改过的道路，按用户画出的折点和走向保留。
            const source = Cv.roadSources?.[grade]?.[index]?.src;
            const authored = source === 'manual' || source === 'edited';
            const bridges = crossings.get(line) || [];
            const locks = bridges.length ? new Set(bridges.flatMap(b => [b[7]-2,b[7]])) : null;
            let a = nodes.get(key(line[0],line[1]))!, start = 0, length = 0;
            for (let j = 2; j < line.length; j += 2) {
                length += Math.hypot(line[j]-line[j-2],line[j+1]-line[j-1]);
                const b = nodes.get(key(line[j],line[j+1]));
                if (!b) continue;
                // 首尾同点的完整环道不能简化成零长度线。
                if (a !== b || authored || (j-start >= 6 && length > 0)) edges.push({a,b,rank,grade,length,authored, zoom:0, live:false, shown:false,
                    pts:authored || a === b ? line.subarray(start,j+2) : generalize(line,start,j,locks,land,height),
                    bridges:bridges.filter(br => br[7]>start && br[7]<=j)});
                start = j; a = b; length = 0;
            }
        }
        // 从高等级、短距离的连接开始，先保住贯通线。小环线留到近看。
        function root(n: Junction): Junction {
            while (n.root !== n) { n.root = n.root.root; n = n.root; }
            return n;
        }
        edges.sort((a,b) => a.rank-b.rank || a.length-b.length);
        for (const edge of edges) {
            const a = root(edge.a), b = root(edge.b);
            // 已有通路只推迟显示联络线。短于 10 级聚落间距的乡道环线在 13 级展开。
            const loop = a === b && edge.rank > 0 && !edge.authored;
            if (edge.rank < 2) edge.zoom = loop ? 7 : 2.5;
            else edge.zoom = !loop ? 7 : edge.length < W/172 ? 13 : 10;
            a.root = b;
            edge.a.links.push(edge);
            edge.b.links.push(edge);
        }
        const towns = [...nodes.values()].filter(n => n.score).sort((a,b) => b.major-a.major || b.score-a.score);
        // 代表聚落按整张地图选定，平移镜头不会改变已显示的通道。
        const selected = new Set<Junction>();
        const layers = [];
        for (const [zoom, cols] of [[2.5,72],[5,102],[7,132],[10,172],[13,233],[16,322]]) {
            const gap = W/cols, bins = new Map<number, Junction[]>();
            const bin = (i: number,j: number) => j*cols + (i+cols)%cols;
            for (const n of towns) {
                const x = Math.floor(n.x/gap), y = Math.floor(n.y/gap);
                let crowded = false;
                if (!n.major && !selected.has(n)) {
                    for (let i=x-1;i<=x+1;i++) for (let j=y-1;j<=y+1;j++) {
                        for (const p of bins.get(bin(i,j)) || []) {
                            const dx = Math.abs(p.x-n.x);
                            if (Math.hypot(Math.min(dx,W-dx),p.y-n.y)<gap) crowded = true;
                        }
                    }
                }
                if (crowded) continue;
                selected.add(n);
                const k = bin(x,y);
                if (!bins.has(k)) bins.set(k,[]);
                bins.get(k)!.push(n);
            }
            const tips = [], reached = [];
            const cityRoads = new Int16Array(Cv.cities.length);
            for (const edge of edges) edge.live = zoom >= edge.zoom;
            for (const n of nodes.values()) {
                n.degree = 0;
                n.reached = selected.has(n);
                for (const edge of n.links) if (edge.live) {
                    n.degree++;
                    if (edge.authored || (edge.rank === 0 && n.city !== undefined)) n.reached = true;
                }
                if (n.reached) reached.push(n);
                else if (n.degree === 1) tips.push(n);
                if (n.city !== undefined && n.links.length) cityRoads[n.city] = -1;
            }
            // 逐段收起末梢，整条通往代表聚落的道路保留，不在路中间截断。
            for (const n of tips) {
                const edge = n.links.find(e=>e.live);
                if (!edge) continue;
                edge.live = false;
                n.degree = 0;
                const other = edge.a === n ? edge.b : edge.a;
                if (--other.degree === 1 && !other.reached) tips.push(other);
            }
            // 无端点的孤环不会被剪枝，只从代表聚落、干线城镇和编辑道路遍历。
            // -1 为通路暂时收起，0 为原本无陆路，正值为本层累计可见度数。
            const layer: Layer = {zoom, trunk:[], regional:[], local:[], bridges:[], cityRoads};
            for (const n of reached) {
                if (n.city !== undefined && n.degree) cityRoads[n.city] = n.degree;
                for (const edge of n.links) {
                    if (!edge.live) continue;
                    const other = edge.a === n ? edge.b : edge.a;
                    if (!other.reached) { other.reached = true; reached.push(other); }
                    if (edge.shown) continue;
                    layer[edge.grade].push(edge.pts);
                    layer.bridges.push(...edge.bridges);
                    edge.shown = true;
                }
            }
            layers.push(layer);
        }
        return layers;
    }
    G.roadDisplay = roadDisplay;
})(self);
