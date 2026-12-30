/* 魔法之风 · 气候格上计算，所有矢量和地标均使用地形图坐标。 */
(function (G: any) {
    'use strict';

    interface MagicFieldGrid {
        cW: number;
        cH: number;
        f: number;
        U: Float32Array;
        V: Float32Array;
        dom: Uint8Array;
        [key: string]: unknown;
    }
    interface MagicFlowLine {
        points: [number, number][];
        tier: number;
        wind: number;
    }
    const unit = (x: number) => Math.max(0, Math.min(1, x));
    const wrap = (x: number, w: number) => x - Math.floor(x / w) * w;
    const delta = (x: number, w: number) => x - Math.round(x / w) * w;
    function cell(M: Pick<MagicFieldGrid, 'cW' | 'cH' | 'f'>, x: number, y: number): number {
        return Math.max(0, Math.min(M.cH - 1, Math.floor(y / M.f))) * M.cW +
            wrap(Math.floor(x / M.f), M.cW);
    }

    // 同一纬线周期连接；斑块权重描述距离板块边界或火山的远近。
    function crust(M: any, P: any) {
        const { cW, cH } = M;
        function edge(k: number) {
            const marked = new Uint8Array(cW * cH), segments = P.bSegs?.[k];
            if (segments) {
                for (let p = 0; p < segments.length; p += 4)
                    marked[cell(M, segments[p], segments[p + 1])] = 1;
            }
            const out = G.Climate.blur(marked, cW, cH, 2, 2);
            for (let i = 0; i < out.length; i++) out[i] = unit(4 * out[i] + .23 * marked[i]);
            return out;
        }
        const volcano = new Float32Array(cW * cH);
        for (const [x, y] of P.volcanoes || []) {
            const i = cell(M, x, y), px = i % cW, py = Math.floor(i / cW);
            for (let dy = -5; dy <= 5; dy++) {
                if (py + dy < 0 || py + dy >= cH) continue;
                for (let dx = -5; dx <= 5; dx++) {
                    const j = (py + dy) * cW + wrap(px + dx, cW);
                    volcano[j] = Math.max(volcano[j], 1 - (dx * dx + dy * dy) / 26);
                }
            }
        }
        return { convergence: edge(0), rift: edge(1), volcano };
    }

    function sources(M: any, world: any, rng: any, seed: number) {
        const { cW, cH, f, winds, dom, wind8, U, V, source, settings } = M;
        const { P, K, Cl, Hy, cfg } = world, N = cW * cH;
        const { convergence, rift, volcano } = crust(M, P);
        const noise = G.Noise.simplex3(seed), raw = new Float32Array(8);
        const potential = new Float32Array(N), affinity = new Float32Array(N);
        const site = new Uint8Array(N), coast = new Uint8Array(N), cold = new Float32Array(N);
        const turns = cfg.moonCount ?? (cfg.moons === 'many' ? 3 : 1);
        const phase = rng() * 2 * Math.PI;
        // 四元素将翠生归地、霜寂归水、辉光归火、幽影归气。自定义风系沿同一顺序分摊余项。
        const group = settings.system === 'four' ? [0,1,2,3,3,1,0,2] :
            raw.map((_, k) => k % winds.length);
        for (let y = 0; y < cH; y++) {
            const lat = 1 - 2 * (y + .5) / cH, sun = Math.cos(lat * Math.PI / 2);
            const z = Math.sin(lat * Math.PI / 2);
            for (let x = 0; x < cW; x++) {
                const lon = 2 * Math.PI * (x + .5) / cW, i = y * cW + x;
                const nx = sun * Math.cos(lon), ny = sun * Math.sin(lon);
                const drift = G.Noise.fbm3(noise, nx * 2, ny * 2, z * 2, 4);
                const eddy = noise(nx * 6, ny * 6, z * 6 + 19);
                const j = Math.floor((y + .5) * f) * P.W + Math.floor((x + .5) * f);
                const elev = P.elev[j], land = elev > 0 && !Hy.lake[j];
                const forest = [2,4,5,10,11,13].includes(Cl.biome[j]);
                const heat = unit((Cl.Tann[j] - 10) / 20), dry = unit(1 - Cl.Pann[j] / 700);
                const marsh = land && elev < 500 && Cl.wetStress[j] > 115;
                const river = unit(Math.log1p(Hy.q[j] / Math.max(1, Hy.qth)) / 3);
                const ridge = unit(elev / 2700), ice = unit((6 - Cl.Tann[j]) / 20);
                const water = !land ? .86 + unit(2 * Math.hypot(K.curU[i], K.curV[i])) * .6 :
                    Math.max(river, .68 * unit(1 - K.distOcean[i] / 220));
                coast[i] = (land ? K.distOcean[i] : K.distLand[i]) < 190 ? 1 : 0;
                for (let s = 0; s < K.U.length; s++) {
                    U[i] += K.U[s][i] / K.U.length;
                    V[i] += K.V[s][i] / K.V.length;
                }
                const breeze = unit(Math.hypot(U[i], V[i]) / 10);
                raw[0] = volcano[i] * 2.7 + convergence[i] * .87 + (land ? heat * dry * 1.5 : 0);
                raw[1] = water;
                raw[2] = .28 + breeze * 1.07 + ridge * .87;
                raw[3] = land ? .47 + .87 * ridge + dry * .36 + unit(1 - convergence[i] - rift[i]) * .23 : .11;
                raw[4] = land ? (forest ? .86 : .04) + Cl.veg[j] / 240 : 0;
                // 天然霜风仍沿高纬和雪线增强。只有少数湿润低地的涡团会成为独立冷源。
                if (settings.terrain && land && !Cl.snow[j] && !Cl.frost[j] &&
                    elev<1550 && Cl.Tann[j]>4 && Cl.Tann[j]<25) {
                    const front=noise(nx*8+49,ny*8-13,z*8+81);
                    cold[i]=unit((.79*front+.24*eddy+.16*breeze+.17*river-.16)/.68) *
                        (.68+.32*unit(Cl.Pann[j]/700));
                }
                raw[5] = ice * 1.6 + (Cl.snow[j] === 2 ? .33 : 0) + 2.35*cold[i];
                raw[6] = sun * sun * (1.04 + heat * .12);
                raw[7] = rift[i] * 1.92 + (marsh ? 1.77 : .16);
                let strongest = 0;
                for (let k = 0; k < 8; k++) {
                    const local = noise(nx * 3.6, ny * 3.6, z * 3.6 + 13 * k);
                    const s = (.08 + raw[k]) * (1 + .58 * local);
                    winds[group[k]][i] += s * s;
                    if (s > strongest) { strongest = s; wind8[i] = k; }
                }
                for (let k = 1; k < winds.length; k++)
                    if (winds[k][i] > winds[dom[i]][i]) dom[i] = k;
                const crustal = unit(Math.max(convergence[i], rift[i], volcano[i], ridge * .91));
                let weight;
                switch (source) {
                    case 'poles': weight = Math.abs(lat) ** 2.6; break;
                    case 'north': weight = Math.max(0, lat) ** 2; break;
                    case 'south': weight = Math.max(0, -lat) ** 2; break;
                    case 'ley': weight = crustal; break;
                    case 'sky': {
                        const orbit = cfg.moons === 'ring' ? 0 :
                            (cfg.tilt / 90) * Math.sin(lon * Math.max(1, turns) + phase);
                        weight = cfg.moons === 'none' ? .52 * sun :
                            Math.exp(-((lat - orbit) ** 2) / (cfg.moons === 'ring' ? .045 : .15));
                        break;
                    }
                    default: weight = .4 + .25 * eddy;
                }
                affinity[i] = weight + (land ? .22 : 0) + .19 * drift + .18 * rng();
                potential[i] = .19 + .30 * weight + .12 * crustal + .38 * drift + .125 * eddy + .085 * strongest;
                // 候选地貌先按硬条件筛选，再按最终魔力密度和局地相对优势取点。
                if (land && rift[i] > .5 && settings.danger && wind8[i] === 7) site[i] = 1;
                else if (marsh && settings.danger && wind8[i] === 7) site[i] = 2;
                else if (land && forest && wind8[i] === 4) site[i] = 3;
                else if (land && dry > .47 && ice < .3) site[i] = 4;
                else if (land && (ridge > .40 || coast[i])) site[i] = 5;
                else if (elev < 0 && !Hy.lake[j] && Cl.snow[j] === 0 &&
                         (wind8[i] === 1 || wind8[i] === 2) && breeze > .52) site[i] = 6;
            }
        }
        return { affinity, potential, site, coast, volcano, convergence, cold };
    }

    // 按球面经向间距筛选节点。最小间距随可用区域收缩，单极与密集方案也能布满指定数量。
    function plant(M: any, affinity: any, places: any) {
        const { cW, cH, f, nodes, settings, source } = M;
        const pole = ['poles', 'north', 'south'].includes(source);
        const ranked = [];
        const pitch = Math.max(1, Math.floor(cW / 94));
        for (let y = 1; y < cH - 1; y += pitch) {
            for (let x = 0; x < cW; x += pitch) {
                let best = y * cW + x;
                for (let j = y; j < Math.min(y + pitch, cH - 1); j++)
                    for (let i = j * cW + x; i < j * cW + Math.min(cW, x + pitch); i++)
                        if (affinity[i] > affinity[best]) best = i;
                ranked.push(best);
            }
        }
        ranked.sort((a, b) => affinity[b] - affinity[a]);
        const roots = ['连星','白鹿','铜镜','无眠','夜航','孤灯','燃砂','寒钟','远雷','回声','朝露','织云','古井','翠羽','眠龙','悬月'];
        const endings = ['泉','瞳','心','眼'];
        function add(x: number,y: number,i: number) {
            const id = nodes.length;
            nodes.push({ id, x, y, wind: M.dom[i], degree: 0,
                name: roots[(id + (M.seed >>> 0)) % roots.length] + endings[Math.floor(id / roots.length) % endings.length] });
        }
        // 指定的灵泉、交汇处就是风场和寻路的节点，其余节点依照原有魔源分布。
        if (places) for (const p of places)
            if (p.kind==='spring' || p.kind==='hub') add(p.x,p.y,cell(M,p.x,p.y));
        let gap = cW * (pole ? .11 : .39) / Math.sqrt(settings.nodes);
        for (let pass = 0; pass < 8 && nodes.length < settings.nodes; pass++, gap *= .6) {
            for (const i of ranked) {
                const x = (i % cW + .5) * f, y = (Math.floor(i / cW) + .5) * f;
                const cos = Math.max(.18, Math.sin(Math.PI * y / (cH * f)));
                if (nodes.some((n: { x: number; y: number }) => Math.hypot(delta(n.x - x, cW * f) * cos, n.y - y) < gap * f)) continue;
                add(x,y,i);
                if (nodes.length === settings.nodes) break;
            }
        }
    }

    function circulation(M: any, field: any, rng: any) {
        const { cW, cH, nodes, settings, winds, mana, U, V, storms } = M;
        const { potential } = field;
        const influence = new Float32Array(potential.length);
        function swell(x: number, y: number, radius: number, height: number) {
            const center = cell(M, x, y), cx = center % cW, cy = Math.floor(center / cW);
            const cos = Math.max(.25, Math.sin(Math.PI * y / M.H));
            const span = Math.min(Math.floor(cW / 2) - 1, Math.ceil(radius / cos));
            for (let dy = -radius; dy <= radius; dy++) {
                if (cy + dy < 0 || cy + dy >= cH) continue;
                for (let dx = -span; dx <= span; dx++) {
                    const d2 = ((dx * cos) ** 2 + dy * dy) / (radius * radius);
                    if (d2 > 1) continue;
                    const j = (cy + dy) * cW + wrap(cx + dx, cW);
                    influence[j] = Math.max(influence[j], height * (1 - d2) ** 3);
                }
            }
        }
        for (const n of nodes)
            swell(n.x, n.y, Math.max(4, Math.round(cW * (.05 + .04 * rng()))), .51 + rng() * .17);
        if (settings.flow === 'storm') {
            const count = Math.round(settings.storms * (12 + 10 * settings.intensity));
            for (let i = 0; i < count; i++) {
                const x = rng() * M.W, y = (.04 + .92 * rng()) * M.H;
                swell(x, y, Math.max(2, Math.round(cW * (.012 + .014 * rng()))), .32 + rng() * .24);
                storms.push({ x, y, wind: M.dom[cell(M, x, y)] });
            }
        }
        for (let i = 0; i < potential.length; i++) {
            potential[i] += influence[i];
            const level = Math.max(.006, potential[i]);
            // 饱和曲线保持任意浓度下的相对强弱，让弱魔世界最强节点依然有辨识度。
            mana[i] = 100 * (1 - Math.exp(-1.63 * settings.intensity * level ** 1.3));
            let sum = 0;
            for (const w of winds) sum += w[i];
            for (const w of winds) w[i] *= mana[i] / sum;
        }
        for (const point of [...nodes, ...storms]) point.power = Math.round(mana[cell(M, point.x, point.y)]);
        // 流函数的旋度给出东西、南北分量，叠加年均大气风。V 向北为正。
        const blur = settings.flow === 'storm' ? 1 : settings.flow === 'steady' ? 5 : 3;
        const psi = G.Climate.blur(potential, cW, cH, blur, 2);
        const scale = cW / 6 * Math.sqrt(settings.intensity);
        for (let y = 0; y < cH; y++) {
            const cos = Math.max(.24, Math.sin((y + .5) * Math.PI / cH));
            for (let x = 0; x < cW; x++) {
                const i = y * cW + x, west = x ? i - 1 : i + cW - 1, east = x + 1 < cW ? i + 1 : i - cW + 1;
                U[i] = U[i] * .38 + scale * (psi[y + 1 < cH ? i + cW : i] - psi[y ? i - cW : i]);
                V[i] = V[i] * .38 + scale * (psi[east] - psi[west]) / cos;
            }
        }
    }

    // 多源 Dijkstra 共用一次全图搜索。在两片最小代价流域相接处保留最低代价通道。
    function leyLines(M: any) {
        const { nodes, cW, cH, f, mana, settings } = M;
        if (!settings.density) return [];
        const N = cW * cH, owner = new Int16Array(N).fill(-1), path = new Int32Array(N).fill(-1);
        const dist = new Float64Array(N).fill(Infinity), done = new Uint8Array(N);
        const heap = new G.Hydro.Heap(1024), links = new Map();
        for (const n of nodes) {
            const i = cell(M, n.x, n.y);
            dist[i] = 0; owner[i] = n.id;
            heap.push(i, 0);
        }
        while (heap.n) {
            const i = heap.pop();
            if (done[i]) continue;
            done[i] = 1;
            const y = Math.floor(i / cW), x = i % cW;
            const cos = Math.max(.22, Math.sin(Math.PI * (y + .5) / cH));
            const diagonal = Math.hypot(1, cos);
            for (let dy = -1; dy <= 1; dy++) {
                if (y + dy < 0 || y + dy >= cH) continue;
                for (let dx = -1; dx <= 1; dx++) {
                    if (!dx && !dy) continue;
                    const j = (y + dy) * cW + wrap(x + dx, cW);
                    const step = dx && dy ? diagonal : dx ? cos : 1;
                    const d = dist[i] + step * (2.5 - .01 * (mana[i] + mana[j]));
                    if (!done[j] && d < dist[j]) {
                        dist[j] = d; owner[j] = owner[i]; path[j] = i;
                        heap.push(j, d);
                    } else if (done[j] && owner[i] !== owner[j]) {
                        const a = owner[i], b = owner[j], key = Math.min(a,b) * nodes.length + Math.max(a,b);
                        const total = d + dist[j];
                        if (!links.has(key) || links.get(key).total > total)
                            links.set(key, { a, b, i, j, total });
                    }
                }
            }
        }
        const trunk = [], extra = [], domain = nodes.map((n: any) => n.id);
        for (const e of [...links.values()].sort((a,b) => a.total - b.total)) {
            const a = domain[e.a], b = domain[e.b];
            if (a === b) extra.push(e);
            else {
                trunk.push(e);
                for (let k = 0; k < domain.length; k++) if (domain[k] === b) domain[k] = a;
            }
        }
        const budget = Math.round((nodes.length - 1) * 2.5 * settings.density);
        return trunk.concat(extra).slice(0, budget).map(({ a, b, i, j }) => {
            const chain = [];
            for (let k = i; k >= 0; k = path[k]) chain.push(k);
            chain.reverse();
            for (let k = j; k >= 0; k = path[k]) chain.push(k);
            nodes[a].degree++; nodes[b].degree++;
            let x = nodes[a].x;
            const pts = chain.map(k => {
                x += delta((k % cW + .5) * f - x, M.W);
                return [x, (Math.floor(k / cW) + .5) * f];
            });
            if (Array.isArray(settings.places)) {
                pts[0]=[nodes[a].x,nodes[a].y];
                pts[pts.length-1]=[x+delta(nodes[b].x-x,M.W),nodes[b].y];
            }
            return { a, b, pts };
        });
    }

    function flowLines(M: MagicFieldGrid, rng: () => number): MagicFlowLine[] {
        const { cW, cH, f, U, V, dom } = M, lines: MagicFlowLine[] = [];
        // 两阶中点积分。经线展开只发生在路径坐标，取样始终经度环绕。
        function vector(x: number, y: number): [number, number] | undefined {
            if (y < .5 || y >= cH - .5) return undefined;
            const ix = Math.floor(x - .5), iy = Math.floor(y - .5);
            const tx = x - .5 - ix, ty = y - .5 - iy;
            const a = iy * cW + wrap(ix, cW), b = iy * cW + wrap(ix + 1, cW);
            const interp = (arr: Float32Array) => (arr[a] * (1 - tx) + arr[b] * tx) * (1 - ty)
                + (arr[a+cW] * (1 - tx) + arr[b+cW] * tx) * ty;
            const u = interp(U) / Math.max(.24, Math.sin(y * Math.PI / cH)), v = -interp(V);
            const speed = Math.hypot(u, v);
            if (speed > .08) return [u / speed, v / speed];
            return undefined;
        }
        for (let tier = 0; tier < 3; tier++) {
            const pitch = cW / [33,63,107][tier];
            const res = pitch / 2, cols = Math.round(cW / res), rows = Math.ceil(cH / res);
            const seen = new Uint8Array(cols * rows);
            const occupied = (x: number,y: number) => seen[Math.floor(y / res) * cols + wrap(Math.floor(x / res), cols)];
            function mark(points: [number, number][]) {
                for (const [x,y] of points) {
                    const row = Math.floor(y / f / res), col = Math.floor(x / f / res);
                    for (let dy = -1; dy <= 1; dy++)
                        for (let dx = -1; dx <= 1; dx++)
                            seen[(row + dy) * cols + wrap(col + dx, cols)] = 1;
                }
            }
            for (const l of lines) mark(l.points);
            const step = Math.max(.58, cW / 450);
            const trace = (sx: number, sy: number, dt: number): [number, number][] & { closed?: boolean } => {
                const points: [number, number][] & { closed?: boolean } = [];
                let x = sx, y = sy;
                for (let k = 0; k < 3.6 * pitch / step; k++) {
                    const d = vector(x,y);
                    if (!d) break;
                    const mid = vector(x + .5 * dt * d[0], y + .5 * dt * d[1]);
                    if (!mid || mid[0] * d[0] + mid[1] * d[1] < .28) break;
                    x += dt * mid[0]; y += dt * mid[1];
                    if (y < .5 || y >= cH - .5 || occupied(x,y)) break;
                    points.push([x * f, y * f]);
                    if (k > 7 && Math.hypot(x - sx, y - sy) <= step) {
                        points.closed = true;
                        break;
                    }
                }
                return points;
            };
            const start = lines.length;
            for (let j = 0; j < 1300 && lines.length - start < [54,100,170][tier]; j++) {
                const x = rng() * cW, y = 1 + rng() * (cH - 2);
                if (occupied(x,y)) continue;
                const down = trace(x,y,step), up: [number, number][] & { closed?: boolean } = down.closed ? [] : trace(x,y,-step);
                const points = up.reverse().concat([[x*f, y*f]], up.closed ? [] : down);
                if (points.length < 4 || points.length * step < 1.65 * pitch) continue;
                const center = points[Math.floor(points.length / 2)];
                lines.push({ points, tier, wind: dom[cell(M, center[0], center[1])] });
                mark(points);
            }
        }
        return lines;
    }

    // 区域编号与综合图的地表着色一致，跨经线的区域按同一片地貌计算。
    function invalid(kind: string,x: number,y: number,reason: string) {
        const name=G.DataNaturals.BY_ID['magic-'+kind]?.name || '魔法地貌';
        throw Error(name+'（'+x+'，'+y+'）'+reason);
    }
    function checkLocation(world: {
        P: { W: number; elev: ArrayLike<number> };
        Hy: { lake: ArrayLike<number> };
        Cl: { snow: ArrayLike<number> };
    }, kind: string, x: number, y: number) {
        const {P,Hy,Cl}=world, j=Math.floor(y)*P.W+Math.floor(x), z=P.elev[j];
        if (Hy.lake[j]) invalid(kind,x,y,'落在湖面，请另选位置。');
        if (kind==='maelstrom' || kind==='storm') {
            if (z>=0 || Cl.snow[j]) invalid(kind,x,y,'需要无冰的海面。');
            if (kind==='maelstrom' && z>=-120) invalid(kind,x,y,'需要水深超过 120 米的开阔海域。');
        } else if (kind!=='hub' && z<=0) invalid(kind,x,y,'需要陆地，请移到岸上。');
        if (kind==='fall' && !G.NaturalWonders.riverSite(world,'magic-fall',x,y))
            invalid(kind,x,y,'附近没有可用的河段，请沿河道放置，避开源头和河口。');
    }
    function requestedPlaces(
        M: { W: number; H: number; settings: { terrain?: boolean; places?: { kind?: unknown; x: number; y: number; radius: number }[] } },
        world: { P: { W: number; elev: ArrayLike<number> }; Hy: { lake: ArrayLike<number> }; Cl: { snow: ArrayLike<number> } }
    ) {
        if (!M.settings.terrain || !Array.isArray(M.settings.places)) return null;
        const {ancientKeys,BY_ID}=G.DataNaturals, ancient=new Set(Object.values(ancientKeys));
        const result=[], cells=new Set();
        for (const p of M.settings.places) {
            const {kind,x,y,radius}=p || {};
            if (typeof kind !== 'string') throw Error('未识别的魔法地貌种类：'+kind);
            if (ancient.has(kind)) continue; // 远古地貌由先期地形塑造，直接读取 P.ancient。
            const proto = BY_ID['magic-' + kind];
            if (!proto || proto.cat !== 'magic' || proto.kit) throw Error('未识别的魔法地貌种类：'+kind);
            if (![x,y].every(Number.isFinite) || x<0 || x>=M.W || y<0 || y>=M.H)
                invalid(kind,x,y,'坐标超出地图。');
            if (!Number.isFinite(radius) || radius<1 || radius>M.W/8)
                invalid(kind,x,y,'半径应在 1 至 '+M.W/8+' 格之间。');
            const j=Math.floor(y)*M.W+Math.floor(x);
            if (cells.has(j)) invalid(kind,x,y,'与另一处地貌重合，请分开两个中心。');
            cells.add(j);
            checkLocation(world,kind,x,y);
            result.push(p);
        }
        return result;
    }
    // 过极点时从相反经线返回同一行。选址与重算共用同一连通关系。
    function around(j: number,W: number,H: number,visit: (index: number) => void) {
        const col=j%W, row=j-col;
        visit(col ? j-1 : j+W-1);
        visit(col===W-1 ? j-W+1 : j+1);
        visit(row ? j-W : wrap(col+W/2,W));
        visit(row<(H-1)*W ? j+W : row+wrap(col+W/2,W));
    }
    function sampleRegions(M: any,sites?: any) {
        const { W, cW, cH, f, surface, regions } = M;
        for (let row=0; row<cH; row++) {
            const offset=Math.floor((row+.5)*f)*W;
            for (let col=0; col<cW; col++)
                regions[row*cW+col]=surface.zone[offset+Math.floor((col+.5)*f)];
        }
        // 手绘地貌的中心不必恰在气候采样点上。小于气候格的区域也要参与人文模拟。
        if (sites) for (const s of sites)
            if (s.metrics.manual && s.metrics.region) regions[cell(M,s.x,s.y)]=s.metrics.region;
    }
    function pixelKm2(step: number,radius: number) {
        return (step*radius)**2 * Math.sin(step/2)/(step/2);
    }
    interface RegionCandidate {
        x: number;
        y: number;
        radius?: number;
    }
    type RegionSource = { score: number } & ({ manual: true; radius: number } | { manual?: false });
    function regionPainter(M: any, world: any) {
        const { P, Cl, Hy, cfg } = world, { cW, cH, W, H, f } = M;
        const zone = new Uint8Array(W*H), strength = new Uint8Array(W*H);
        M.surface = { zone, strength };
        const turn = 2*Math.PI, step = turn/W;
        const noise = G.Noise.simplex3(M.seed ^ 0x534fa341);
        const sinY = Float64Array.from({length:H}, (_,y)=>Math.sin((y+.5)*step));
        const cosY = Float64Array.from({length:H}, (_,y)=>Math.cos((y+.5)*step));
        const sinX = Float64Array.from({length:W}, (_,x)=>Math.sin(x*step));
        const cosX = Float64Array.from({length:W}, (_,x)=>Math.cos(x*step));
        const pixelArea = pixelKm2(step,cfg.radius);
        const queue: number[] = [];
        const smooth = (a: number) => a*a*(3-2*a);
        // 禁魔边界沿连续的魔力等值线延展。在气候采样中心保持原读数。
        function manaAt(x: number,y: number) {
            const u = (x-Math.floor(f/2))/f, v = Math.max(0, (y-Math.floor(f/2))/f);
            const ix = Math.floor(u), iy = Math.floor(v), t = u-ix, s = v-iy;
            const a = wrap(ix,cW), b = wrap(ix+1,cW), r = iy*cW, q = Math.min(iy+1,cH-1)*cW;
            return (M.mana[r+a]*(1-t)+M.mana[r+b]*t)*(1-s) + (M.mana[q+a]*(1-t)+M.mana[q+b]*t)*s;
        }
        // 局地起伏在同一物理尺度上采样。凸脊取正，沟谷取负。
        function relief(x: number,y: number,span: number) {
            const d = Math.min(W/4, Math.max(1,Math.round(span/sinY[y])));
            const j = y*W;
            return P.elev[j+x] - .25 * (P.elev[j+wrap(x-d,W)] + P.elev[j+wrap(x+d,W)] +
                P.elev[Math.max(0,y-span)*W+x] + P.elev[Math.min(H-1,y+span)*W+x]);
        }
        // 仅在候选海眼周围检查水域。球面各纬圈的弦长不同，不能取固定东西宽度。
        function clearSea(cx: number,cy: number,r: number) {
            const minDot = Math.cos((r+1)*step);
            for (let row=Math.max(0,Math.floor(cy-r-1)); row<=Math.min(H-1,cy+r+1); row++) {
                const cos = (minDot-cosY[row]*cosY[cy])/(sinY[row]*sinY[cy]);
                const span = Math.floor(Math.acos(Math.max(-1,Math.min(1,cos)))/step);
                for (let dx=-span; dx<=span; dx++) {
                    const j=row*W+wrap(cx+dx,W);
                    if (P.elev[j]>=0 || Hy.lake[j] || Cl.snow[j]>=3) return false;
                }
            }
            return true;
        }
        // 从中心推进，只接受连续、适生的像素。255 是当前候选已访问的标记，完毕即清除。
        let touching: number;
        function visit(j: number) {
            if (zone[j] === 0) { zone[j] = 255; queue.push(j); }
            else if (zone[j]===touching) touching=-1;
        }
        return function paint(
            id: number, x: number, y: number, metrics: RegionSource, compactRadius?: number
        ): boolean | RegionCandidate {
            const cx=Math.floor(x), cy=Math.floor(y), center=cy*W+cx;
            if (zone[center]) return false;
            const rng = G.Noise.mulberry32(M.seed ^ Math.imul(center,0x4ac5835d) ^ Math.imul(id,0x59d27ab1));
            const phase = rng()*turn, spin = rng()<.5 ? -1 : 1;
            const size = [0,0,.021,.023,.013,.014,.018,.010,.021,.016,.017,.015,.016][id];
            const nominal = metrics.manual ? metrics.radius :
                .85*W*(id===1 ? .012+.009*rng() : size*(.76+.28*metrics.score+.21*rng()));
            const radius = compactRadius ?? nominal;
            if (id===1 && !clearSea(cx,cy,radius*1.1)) return false;
            const span = Math.max(1,Math.round(radius*.10));
            const scale = 1/(radius*step), minDot = Math.cos((metrics.manual ? 1 : 1.72)/scale);
            const sin0 = sinY[cy], cos0 = cosY[cy];
            const a = Math.cos(phase), b = Math.sin(phase), seed = rng()*307;
            const stretch = (id===9 || id===11 ? 1.21 : .96)+.28*rng(), bend0=noise(0,0,seed+18);
            let area=0, count=0;
            queue.length=0;
            visit(center);
            for (let at=0; at<queue.length; at++) {
                const j=queue[at], z=P.elev[j];
                if (Hy.lake[j] || (id===1 ? z>=-120 || Cl.snow[j] : z<=0)) continue;
                const col=j%W, row=Math.floor(j/W), lon=wrap(col-cx,W);
                const radial=sinY[row]*cosX[lon];
                // 球面投向中心切平面，跨越日期变更线及北、南极时噪声坐标保持连续。
                if (sin0*radial+cos0*cosY[row]<minDot) continue;
                const dx=sinY[row]*sinX[lon]*scale, dy=(cos0*radial-sin0*cosY[row])*scale;
                const u=dx*a+dy*b, v=dy*a-dx*b;
                const warp=noise(u*1.52,v*1.52,seed);
                const fine=noise(u*5.1,v*5.1,seed+41);
                let distance, edge, habitat=1;
                if (metrics.manual) {
                    // 手绘半径是上限。沿真实海陆连通关系推进，不再用自动候选的气候门槛筛掉中心。
                    distance = id===6 ? Math.hypot(u,(v+.11*warp)*3.6) : Math.hypot(u,v);
                    edge = .96+.09*warp+.035*fine;
                } else if (id===1) {
                    const r=Math.hypot(u,v), angle=Math.atan2(v,u);
                    distance=r;
                    edge=1+.047*warp+.025*fine+.037*Math.cos(3*angle-spin*4*r);
                    habitat=unit((-z-120)/550);
                } else {
                    const ridge=Math.tanh(relief(col,row,span)/400);
                    const river=unit(Math.log1p(Hy.q[j]/Math.max(1,Hy.qth))*.35);
                    const t=Cl.Tann[j], rain=Cl.Pann[j];
                    let pull=0;
                    switch (id) {
                        case 2: // 火原循干燥山脊越过平地，遇河谷和积雪退缩。
                            habitat=Cl.snow[j]===2 ? 0 : unit((t+1)/9);
                            pull=.21*ridge+.13*unit(1-rain/950)-.23*river;
                            break;
                        case 3:
                            // 先验雪线与冻土是不穿越的边界，冰舌沿温带河谷扩张。
                            if (Cl.snow[j] || Cl.frost[j] || t<=3 || t>=27 || z>=1700) continue;
                            habitat=.45+.35*unit(rain/700)+.2*unit(1-z/1450);
                            pull=.19*river-.16*ridge+.09*unit(rain/950);
                            break;
                        case 4:
                            habitat=unit((650-rain)/240);
                            pull=.17*ridge-.13*river;
                            break;
                        case 5:
                            habitat=[2,4,5,10,11,13].includes(Cl.biome[j]) ? 1 : unit((Cl.veg[j]-100)/65);
                            pull=.20*river-.15*ridge+.09*unit(rain/1400);
                            break;
                        case 6:
                            pull=.13*Math.abs(ridge);
                            break;
                        case 7:
                            habitat=unit((750-z)/400)*unit((Cl.wetStress[j]-60)/85);
                            pull=.24*river-.22*ridge;
                            break;
                        case 8:
                            habitat=unit((12-manaAt(col,row))/4);
                            pull=-.12*Math.abs(ridge);
                            break;
                        case 9: // 雾岭随湿坡和山脊延伸。
                            habitat=unit((t+6)/10)*unit((rain-250)/600);
                            pull=.23*ridge+.13*unit(rain/1600);
                            break;
                        case 10: // 沙海遇到干流和湿润山地后收束。
                            habitat=unit((t-4)/9)*unit((1350-rain)/700);
                            pull=.12*unit(1-rain/800)-.26*river-.12*ridge;
                            break;
                        case 11: // 暖谷沿谷底展开，不爬上雪山。
                            habitat=unit((t+12)/10)*unit((22-t)/8)*unit((2400-z)/800);
                            pull=.19*river-.24*ridge;
                            break;
                        case 12:
                            habitat=unit((z-80)/320)*unit((rain-60)/350)*unit((t+8)/9);
                            pull=.13*Math.abs(ridge)-.10*river;
                            break;
                    }
                    if (!habitat || id>=9 && Cl.snow[j]===2) continue;
                    const bend=noise(u*1.18,v*.62,seed+18)-bend0;
                    distance=id===6 ? Math.hypot(u*.76,(v+.19*bend)*3.8) :
                        Math.hypot(u/stretch,(v+.17*bend)*stretch);
                    edge=.96+.26*warp+.13*fine+pull;
                    edge*=.78+.22*habitat;
                }
                const weight=smooth(unit((edge-distance)/(.83*edge)));
                const value=j===center ? 255 : Math.round(255*weight*(habitat+(1-habitat)*weight*weight));
                if (!value) continue;
                // 同类相邻的两片地貌之间至少留一格，否则重算时会混淆不同地标的面积。
                const end=queue.length;
                touching=id;
                around(j,W,H,visit);
                if (touching===-1) {
                    while (queue.length>end) zone[queue.pop()!]=0;
                    continue;
                }
                strength[j]=value;
                area+=sinY[row];
                count++;
            }
            const fraction=id<=3 ? .38 : id>=9 ? .24 : .045;
            const keep=metrics.manual ? count>=1 && (radius<=1.5 || area>=.025*Math.PI*radius*radius)
                : count>=2 && area>=fraction*Math.PI*radius*radius;
            for (const j of queue) {
                if (keep && strength[j]) zone[j]=id;
                else zone[j]=strength[j]=0;
            }
            if (!keep) {
                // 狭谷与群岛未必容得下整片火原或冰原。按实测连通面积估算半径，
                // 排在所有标准候选之后重绘一次，仍须满足同样的气候、连通和覆盖率。
                if (!metrics.manual && compactRadius === undefined && (id===2 || id===3) && count>=2) {
                    // 目标覆盖率 55%，为收窄后边界的再次损耗留余量。小于原半径一半的碎片不成原。
                    const fitted = Math.sqrt(area / (.55*Math.PI));
                    if (fitted >= nominal / 2) return { x, y, radius: fitted };
                }
                return false;
            }
            Object.assign(metrics,{ region:id, phase, spin, radius, areaKm2:Math.round(area*pixelArea) });
            return true;
        };
    }

    function landmarks(M: any, world: any, field: any, places?: any) {
        if (!M.settings.terrain) return [];
        const { P, Cl, Hy, K, cfg } = world, { W, H, f, cW, mana, settings, nodes } = M;
        const regionIds: Record<string, number> = Object.fromEntries(
            G.DataNaturals.regions.map((kind: string, index: number) => [kind, index])
        );
        const groups = new Map(), sites: any = [], paint = regionPainter(M,world);
        const type = ['','rift','miasma','grove','crystal','isle','storm'];
        const oceanSpan = 2 * Math.PI * cfg.radius;
        const gyre = G.Noise.simplex3(M.seed ^ 0x76ca5309);
        // 远古地貌先于气候形成。海岸、基岩与岛弧不由常规魔域的色带掩膜定义。
        function ancient(shape: any, key: string) {
            if (!shape) return;
            const {radius} = shape, x=shape.x+.5, y=shape.y+.5;
            const i=cell(M,x,y), elev=P.elev[shape.y*W+shape.x];
            const spanKm=Math.round(2*radius*oceanSpan/W);
            sites.push({proto:'magic-'+key,x,y,metrics:{ancient:true,elev,spanKm,radius,phase:shape.phase,age:shape.age,
                centerX:(shape.centerX??shape.x)+.5, centerY:(shape.centerY??shape.y)+.5,
                mana:Math.round(mana[i]),wind:M.dom[i],score:1}});
        }
        for(const [kind,shape] of Object.entries(P.ancient || {}))
            ancient(shape,G.DataNaturals.ancientKeys[kind]);
        if (places) {
            for (const {kind,x,y,radius} of places) {
                const i=cell(M,x,y), j=Math.floor(y)*W+Math.floor(x), region=regionIds[kind];
                const metrics: any={manual:true,radius,radiusKm:radius*oceanSpan/W,
                    elev:P.elev[j],score:mana[i]/100,mana:Math.round(mana[i]),wind:M.dom[i]};
                if (sites.some((s: any)=>Math.floor(s.x)===Math.floor(x) && Math.floor(s.y)===Math.floor(y)))
                    invalid(kind,x,y,'与已生成的远古地貌中心重合。');
                if (kind==='frost') {
                    metrics.priorTemperature=Math.round(Cl.Tann[j]*10)/10;
                    metrics.coldSource=Math.round(100*field.cold[i]);
                }
                if (region && !paint(region,x,y,metrics))
                    invalid(kind,x,y,kind==='maelstrom' ? '范围内需要足够开阔的深海，请远离海岸或调小半径。' :
                        '范围被水域或其他地貌覆盖，请移开中心或调整半径。');
                if (kind==='spring' || kind==='hub') metrics.node=nodes.findIndex((n: any)=>n.x===x && n.y===y);
                sites.push({proto:'magic-'+kind,x,y,metrics});
            }
            sampleRegions(M,sites);
            // 手绘禁魔区也应当压低风系读数，后续地脉寻路和人口承载使用同一份魔力。
            if (places.some((p: any)=>p.kind==='null')) {
                for (let i=0;i<M.regions.length;i++) if (M.regions[i]===regionIds['null']) {
                    mana[i]*=.05;
                    for (const wind of M.winds) wind[i]*=.05;
                }
                for (const point of [...nodes,...M.storms])
                    point.power=Math.round(mana[cell(M,point.x,point.y)]);
                for (const s of sites) s.metrics.mana=Math.round(mana[cell(M,s.x,s.y)]);
            }
            return sites;
        }
        const major = ['maelstrom','ember','frost'];
        for (const k of major) groups.set(k,new Map());
        // 低魔、中魔、高魔世界分别支持至多 1、3、4 种。未能找到足够连片的生境不占名额。
        let regionalBudget = Math.min(4,Math.round(2.5*settings.intensity));
        const draw = G.Noise.mulberry32(M.seed ^ 0x4b8dd2b1);
        const order = ['cloudridge','rainshadow','springvale','thunder']
            .map(kind => ({kind, rank: draw()})).sort((a,b) => a.rank-b.rank);
        for (const {kind} of order) groups.set(kind,new Map());
        function offer(kind: string, x: number, y: number, score: number) {
            if (!groups.has(kind)) groups.set(kind, new Map());
            const area = groups.get(kind), tile = Math.floor(y * 48 / W) * 48 + Math.floor(x * 48 / W);
            if (!area.has(tile) || score > area.get(tile).score)
                area.set(tile, { x, y, score });
        }
        for (const n of nodes) {
            if (n.degree >= 3) offer('hub', n.x, n.y, n.power + n.degree * 4);
            else if (n.power >= 57) {
                const j = Math.floor(n.y) * W + Math.floor(n.x);
                if (P.elev[j] > 0 && !Hy.lake[j]) offer('spring', n.x, n.y, n.power);
            }
        }
        for (let i = 0; i < mana.length; i++) {
            const x = (i % cW + .5) * f, y = (Math.floor(i / cW) + .5) * f;
            if (y < .018 * H || y >= .982 * H) continue;
            const j = Math.floor(y) * W + Math.floor(x);
            const land = P.elev[j] > 0 && !Hy.lake[j];
            // 法力会把火山带、燥热陆心、温地寒源和深海环流扩展为世界尺度的地貌。
            if (mana[i] >= 16 && y > H*.055 && y < H*.945) {
                const wind = M.wind8[i], t = Cl.Tann[j], inland = unit(K.distOcean[i] / (oceanSpan * .023));
                if (!land && !Hy.lake[j] && P.elev[j] < -400 && !Cl.snow[j] &&
                        K.distLand[i] > oceanSpan * .011 && y > H*.19 && y < H*.81) {
                    const current = Math.hypot(K.curU[i], K.curV[i]);
                    const pull = unit(K.distLand[i] / (oceanSpan * .045)) + unit(current * 2);
                    const lon=x/W*2*Math.PI;
                    const tide=gyre(9*Math.sin(lon),9*Math.cos(lon),y/H*12);
                    offer('maelstrom', x, y, mana[i] + 33*pull + (wind === 1 ? 22 : 0) + 26*tide);
                } else if (land && field.cold[i]>.43 && Cl.Pann[j]>230 && mana[i]>=32) {
                    const stream=unit(Math.log1p(Hy.q[j]/Math.max(1,Hy.qth))*.42);
                    const mild=unit(1-Math.abs(t-14)/12);
                    offer('frost',x,y,mana[i]+44*field.cold[i]+19*mild+20*stream+12*inland+
                        (wind===5 ? 22 : 0)+10*unit(1-P.elev[j]/1300));
                } else if (land && t > 7 && Cl.snow[j] !== 2) {
                    const dry = unit(1 - Cl.Pann[j] / 900), fire = field.volcano[i];
                    if (wind === 0 || dry > .36 || fire > .18 || field.convergence[i] > .43)
                        offer('ember', x, y, mana[i] + 40*inland + 28*dry + 42*fire +
                            24*unit((t-7)/20) + (wind === 0 ? 25 : 0));
                }
                // 以改造前的地势和气候选址，优先保留典型的火原、冰原，再寻找适合的次生区域。
                if (land && mana[i]>=28 && Cl.snow[j]!==2) {
                    const z=P.elev[j], rain=Cl.Pann[j];
                    const river=unit(Math.log1p(Hy.q[j]/Math.max(1,Hy.qth))*.42);
                    if (z>=300 && rain>620 && t>0)
                        offer('cloudridge',x,y,mana[i]+26*unit(z/1400)+24*unit(rain/1800)+13*(1-inland));
                    if (t>10 && rain>=100 && rain<900 && z<1800 && river<.6)
                        offer('rainshadow',x,y,mana[i]+28*inland+22*unit((t-10)/18)+16*(1-rain/900));
                    if (t>-7 && t<16 && z<1800 && rain>190)
                        offer('springvale',x,y,mana[i]+30*river+18*unit(1-Math.abs(t-6)/10)+12*unit(1-z/1200));
                    if (z>400 && rain>210 && t>-3)
                        offer('thunder',x,y,mana[i]+29*field.convergence[i]+22*unit(z/1750)+
                            14*unit(Math.hypot(M.U[i],M.V[i])/10));
                }
            }
            if (mana[i] < 12 && land) offer('null', x, y, 12 - mana[i]);
            if (M.source === 'sky' && land && mana[i] > 45)
                offer('crater', x, y, mana[i] * field.affinity[i]);
            const kind = type[field.site[i]];
            const dangerous = kind === 'rift' || kind === 'miasma';
            if (!kind || mana[i] < (dangerous ? 56 - settings.danger * 10 : 49)) continue;
            const coast = field.coast[i] && (kind === 'storm' || kind === 'isle');
            const score = mana[i] + (coast ? 18 : 0) + Math.min(12, Math.hypot(M.U[i], M.V[i]));
            offer(kind, x, y, score);
        }
        // 在真实河道上查陡降段。水雾逆行，河床和水文流向保持原状。
        const rivers = Hy.rivers;
        if (rivers?.pts) {
            const pts = rivers.pts;
            for (let r = 1; r < rivers.offs.length; r++) {
                const end = rivers.offs[r] * 7;
                for (let j = rivers.offs[r - 1] * 7 + 7; j < end; j += 7) {
                    const x = wrap(pts[j - 7], W), y = pts[j - 6];
                    const i = cell(M, x, y);
                    if (mana[i] < 42 || y < 0 || y >= H) continue;
                    const z = P.elev[Math.floor(y) * W + Math.floor(x)];
                    const below = P.elev[Math.floor(pts[j+1]) * W + Math.floor(wrap(pts[j], W))];
                    // 瀑布常比气候格窄，沿真实河段重取潮汐之风的水量项。
                    const tide = unit(Math.log1p(pts[j-5] / Math.max(1, Hy.qth)) / 3);
                    if (below > 0 && z - below > 140 && tide > .30 && !Hy.lake[Math.floor(y)*W+Math.floor(x)])
                        offer('fall', x, y, mana[i] + Math.min(20, (z - below) / 40) + 22*tide +
                            (M.wind8[i] === 1 ? 16 : 0));
                }
            }
        }
        for (const [kind, byArea] of groups) {
            const dangerous = kind === 'rift' || kind === 'miasma';
            const large = major.includes(kind), region = regionIds[kind];
            if (region>=9 && !regionalBudget) continue;
            const quota = region>=9 ? 1 : large ? Math.min(4, Math.max(1,Math.round(settings.intensity * 2.6))) :
                dangerous ? settings.danger * 2 : kind === 'null' ? 3 :
                Math.max(1, Math.min(7, Math.round(settings.intensity * 3.5)));
            let placed = 0;
            const candidates: RegionCandidate[] = [...byArea.values()].sort((a,b) => b.score - a.score);
            for (const {x,y,radius} of candidates) {
                const proto = 'magic-' + kind;
                const cos = Math.max(.18, Math.sin(Math.PI * y / H));
                if (sites.some((s: any) => Math.hypot(delta(x - s.x, W) * cos, y - s.y) <
                        (s.metrics.ancient ? 1.45*s.metrics.radius+(region ? W*.028 : 0) :
                        W * (s.proto === proto ? (large ? .11 : .037) :
                            s.metrics.radius ? .012 + s.metrics.radius/W : .011)))) continue;
                const i = cell(M,x,y), elev = P.elev[Math.floor(y) * W + Math.floor(x)];
                const metrics: any = { elev, score: mana[i] / 100, mana: Math.round(mana[i]), wind: M.dom[i] };
                if (kind==='frost') {
                    metrics.priorTemperature=Math.round(Cl.Tann[Math.floor(y)*W+Math.floor(x)]*10)/10;
                    metrics.coldSource=Math.round(100*field.cold[i]);
                }
                if (region) {
                    const result = paint(region, x, y, metrics, radius);
                    if (result !== true) {
                        if (result) candidates.push(result);
                        continue;
                    }
                }
                if (kind === 'spring' || kind === 'hub')
                    metrics.node = nodes.find((n: any) => n.x === x && n.y === y).id;
                sites.push({ proto, x, y, metrics });
                if (region>=9) regionalBudget--;
                if (++placed >= quota) break;
            }
        }
        // 小比例图和社会模拟仍取气候格中心，详细地图直接使用真实地表强度。
        sampleRegions(M);
        return sites;
    }

    // 塑形重算河湖之后，只保留原址可达的地表，不跨过新水域拼接零散的残片。
    function reconcile(M: any,world: any) {
        if (!M?.surface) return M;
        const { P, Hy, cfg } = world, { W, H, f, surface } = M;
        const { zone, strength } = surface;
        const step=2*Math.PI/W, areaUnit=pixelKm2(step,cfg.radius);
        const sinY=Float64Array.from({length:H},(_,row)=>Math.sin((row+.5)*step));
        const original: any=[], live: any=[];
        // 树与城共用一份最终选址。编辑副本若已淹没树谷，连同图上的树冠一起移除，不改历史原图。
        if (M.tree && !G.WorldTree.supportsTown(M.tree,P,Hy,cfg.radius)) {
            P.ancient = {...P.ancient};
            delete M.tree;
            delete P.ancient.tree;
        }
        M.sites=M.sites.filter((site: any)=>{
            if (site.proto==='magic-worldtree' && !M.tree) return false;
            const { x, y, metrics } = site, id=metrics.region;
            const cx=Math.floor(x), cy=Math.floor(y), start=cy*W+cx;
            if (metrics.manual) {
                const kind=site.proto.slice(6);
                checkLocation(world,kind,x,y);
                if (id && zone[start]!==id) invalid(kind,x,y,'中心被其他地貌覆盖，请重新调整范围。');
            }
            if (!id) {
                metrics.elev=P.elev[start];
                if (Hy.lake[start]) return false;
                return site.proto==='magic-hub' || (site.proto==='magic-storm' ? metrics.elev<0 : metrics.elev>0);
            }
            if (zone[start]!==id) return false;
            // 先走完原片区，再从仍可用的中心向外扩展。原片区临时用 255 标出可用地表。
            original.length=live.length=0;
            function take(j: number) {
                if (zone[j]===id) { zone[j]=0; original.push(j); }
            }
            function keep(j: number) {
                if (zone[j]===255) { zone[j]=id; live.push(j); }
            }
            take(start);
            let best=-1, shortest=Infinity, fallback=-1, fallbackDist=Infinity, area=0;
            for (let n=0; n<original.length; n++) {
                const j=original[n], z=P.elev[j];
                around(j,W,H,take);
                if (Hy.lake[j] || (id===1 ? z>=0 : z<=0)) continue;
                zone[j]=255;
                if (metrics.manual) {
                    if (j===start) best=j;
                    continue;
                }
                if (best===start) continue;
                const col=j%W, row=Math.floor(j/W);
                const d=Math.sin((row-cy)*step/2)**2 + sinY[row]*sinY[cy]*Math.sin((col-cx)*step/2)**2;
                if (d<fallbackDist) { fallback=j; fallbackDist=d; }
                if (col%f!==Math.floor(f/2) || row%f!==Math.floor(f/2)) continue;
                if (d<shortest) { best=j; shortest=d; }
            }
            if (best<0) best=fallback;
            if (best>=0) keep(best);
            for (let n=0; n<live.length; n++) {
                const j=live[n];
                area+=sinY[Math.floor(j/W)];
                around(j,W,H,keep);
            }
            const keepSite=live.length>=(metrics.manual ? 1 : 2) && area*areaUnit>=.025*metrics.areaKm2;
            for (const j of original)
                if (!keepSite || zone[j]!==id) zone[j]=strength[j]=0;
            if (!keepSite && metrics.manual) invalid(site.proto.slice(6),x,y,'重算水系后已无足够连通区域，请另选位置。');
            if (!keepSite) return false;
            if (best!==start) {
                site.x=(Math.floor((best%W)/f)+.5)*f;
                site.y=(Math.floor(best/W/f)+.5)*f;
                const i=cell(M,site.x,site.y);
                metrics.score=M.mana[i]/100;
                metrics.mana=Math.round(M.mana[i]);
                metrics.wind=M.dom[i];
            }
            metrics.elev=P.elev[best];
            metrics.areaKm2=Math.round(area*areaUnit);
            return true;
        });
        sampleRegions(M,M.sites);
        return M;
    }

    function build(world: any, settings: any, seed: any) {
        const { cW, cH } = world.K, { W, H } = world.P;
        const rng = G.Noise.mulberry32(seed), N = cW * cH;
        const source = settings.source === 'random'
            ? ['poles','north','south','ley','sky','scattered'][Math.floor(rng() * 6)] : settings.source;
        const M: any = {
            tree: world.P.ancient?.tree, seed, settings, source, W, H, cW, cH, f: W / cW, schools: settings.schools,
            mana: new Float32Array(N), winds: settings.schools.map(() => new Float32Array(N)),
            dom: new Uint8Array(N), wind8: new Uint8Array(N), U: new Float32Array(N), V: new Float32Array(N),
            regions: new Uint8Array(N), nodes: [], storms: []
        };
        const places=requestedPlaces(M,world);
        if (places && !world.cfg.creationTerrain && (world.cfg.terrainInput || world.cfg.earthReference || world.P.terrainImport || world.P.surveyedShore))
            M.fixedTerrain=true;
        const field = sources(M, world, rng, seed);
        plant(M, field.affinity, places);
        circulation(M, field, rng);
        if (places) M.sites = landmarks(M, world, field, places);
        M.ley = leyLines(M);
        M.lines = flowLines(M, rng);
        if (!places) M.sites = landmarks(M, world, field);
        return M;
    }

    G.MagicField = { build, cell, reconcile };
})(globalThis);
