/* 望海母树。坐标为原生高程格索引，局部坐标以树冠半径为单位。
 * 只有根脊和河口写入地表。冠层、枝干和向海投影均由同一份矢量骨架采样。 */
(function (G: any) {
    'use strict';
    const TAU = Math.PI * 2;
    const unit = (x: any) => x < 0 ? 0 : x > 1 ? 1 : x;
    const smooth = (x: any) => { x = unit(x); return x * x * (3 - 2 * x); };
    const wrap = (x: any, W: any) => ((x % W) + W) % W;
    const delta = (x: any, W: any) => x - Math.round(x / W) * W;

    // 沿中低纬海岸找背靠大块陆地、前方有连续海面的缓坡。
    function shores(P: any, radius: any, ring: any, random: any, free: any, placement: any) {
        const { W, H, elev } = P, step = Math.max(1, Math.floor(radius / 8));
        const dirs = Array.from({ length: 16 }, (_: any, i: any) => [Math.cos(i * TAU / 16), Math.sin(i * TAU / 16)]);
        const sites: any = [];
        const inland = placement && G.TerrainImport.inlandLakes(elev,W,H);
        for (let y = placement?.y ?? Math.floor(.19 * H); y < (placement ? placement.y+1 : .81*H); y += step) {
            const cos = Math.sin(Math.PI * (y + .5) / H);
            const sx = Math.max(1, Math.round(.6 * radius / cos)), sy = Math.max(1, Math.round(.6 * radius));
            for (let x = placement?.x ?? 0; x < (placement ? placement.x+1 : W); x += step) {
                const i = y * W + x, z = elev[i];
                if (!(z > 0 && z < 2200)) continue;
                if (elev[i - sy * W] > 0 && elev[i + sy * W] > 0 &&
                    elev[y * W + wrap(x - sx, W)] > 0 && elev[y * W + wrap(x + sx, W)] > 0) continue;
                if (ring && Math.hypot(delta(x - ring.x, W) * cos, y - ring.y) < 2.65 * radius + 1.55 * ring.radius) continue;
                if (free && !free(x,y,radius)) continue;
                const cell = (u: any, v: any) => Math.round(y + v * radius) * W + wrap(Math.round(x + u * radius / cos), W);
                const at = (u: any, v: any) => elev[cell(u,v)];
                let dx = 0, dy = 0, water = 0, near = 0;
                for (const [u,v] of dirs) {
                    if (at(u * .48, v * .48) <= 0) near++;
                    if (at(u, v) <= 0) { dx += u; dy += v; water++; }
                }
                const m = Math.hypot(dx, dy);
                if (m < 2 || water < 3 || water > 12 || near > 9) continue;
                dx /= m; dy /= m;
                if (at(dx * 1.1, dy * 1.1) > 0 || at(-dx, -dy) <= 0 || inland?.[cell(dx*1.1,dy*1.1)]) continue;
                const value = m - .24 * Math.abs(near - 4) - Math.abs(z - 155) * .002
                    + (at(dx * 1.8, dy * 1.8) <= 0 ? .8 : 0) + 1.6 * cos + random() * 1.7;
                // 树干不能悬在一格孤礁，也不能落进四周皆高的积水洼地。
                const banks = [elev[i-W],elev[i+W],elev[y*W+wrap(x-1,W)],elev[y*W+wrap(x+1,W)]];
                if (banks.filter((h: any)=>h>0).length < 3 || Math.min(...banks)>z+180) continue;
                sites.push({x,y,dx,dy,cos,value});
            }
        }
        return sites.sort((a: any, b: any)=>b.value-a.value);
    }

    // 空间索引只保存候选枝段和叶团的编号，放大时仍直接求曲面。
    const grid = (t: any) => Math.max(0, Math.min(15, Math.floor(t * 4 + 8)));
    const bin = (x: any, y: any) => grid(y) * 16 + grid(x);
    function index(bins: any, id: any, x: any, y: any, u: any, v: any, r: any) {
        for (let j = grid(Math.min(y,v)-r); j <= grid(Math.max(y,v)+r); j++)
            for (let i = grid(Math.min(x,u)-r); i <= grid(Math.max(x,u)+r); i++)
                bins[j * 16 + i].push(id);
    }
    function skeleton(t: any, random: any) {
        const theta = Math.atan2(t.dy, t.dx), jitter = (width: any) => (random() - .5) * width;
        function limb(roots: any, x: any, y: any, u: any, v: any, width: any, tip: any) {
            const a = u - x, b = v - y, list = roots ? t.roots : t.branches;
            index(roots ? t.rootBins : t.branchBins, list.length, x, y, u, v, width);
            list.push([x,y,a,b,1/(a*a+b*b),width,tip-width]);
        }
        // 两组板根伸进浅海，其间留下三条低谷。背海的根更长，并在山麓分叉。
        for (const angle of [-1.13,-.4,.4,1.13,1.79,2.36,3.05,3.77,4.42]) {
            const a = theta + angle + jitter(.15), len = (Math.cos(angle) > .3 ? 1.29 : 1.7) + jitter(.34);
            let x = 0, y = 0, width = .146;
            const bend = jitter(.52);
            for (let k = 1; k <= 6; k++) {
                const f = k / 6, heading = a + f * bend + jitter(.105);
                const u = Math.cos(heading) * f * len, v = Math.sin(heading) * f * len;
                const w = .009 + .137 * (1-f) ** 1.45;
                limb(true, x, y, u, v, width, w);
                if (k === 2 || k === 4) {
                    const side = heading + (random() < .5 ? -1 : 1) * (.41 + random() * .34);
                    const ex = u + .22 * Math.cos(side), ey = v + .22 * Math.sin(side);
                    limb(true,u,v,ex,ey,w * .68,.023);
                    limb(true,ex,ey,ex+.26*Math.cos(side+.24),ey+.26*Math.sin(side+.24),.023,.005);
                }
                x = u; y = v; width = w;
            }
        }
        function tuft(x: any, y: any, r: any, height: any) {
            const stretch = .84 + random() * .34;
            index(t.leafBins, t.clusters.length, x, y, x, y, r * 1.54 * Math.max(1,stretch));
            t.clusters.push([x,y,1/r,1/(r*stretch),height,random() < .15 ? 1 : 0]);
        }
        // 树干顶部的矮叶团低于各枝头，保留放射状枝桠间的采光缝。
        index(t.leafBins, t.clusters.length, 0,0,0,0,.16);
        t.clusters.push([0,0,6.25,6.25,.64,0]);
        // 主枝长短不齐，每条主枝先生一段弯肘，再分出长梢、侧冠和较低的内膛枝。
        const start = theta - .42 + jitter(.19), hand = random() < .5 ? -1 : 1;
        const gaps = [.91, .72, 1.24, .52, .84, 1.13, .79].map((v: any) => v + jitter(.26));
        const turn = TAU / gaps.reduce((a: any, b: any) => a+b);
        let a = start;
        for (let j = 0; j < gaps.length; j++) {
            if (j) a += gaps[j-1] * turn;
            const sea = j < 2, long = j === 0 || j === 3 || j === 5;
            const b = a + (j === 0 ? .12 : j === 1 ? -.18 : jitter(.46));
            const bend = (j % 2 ? -hand : hand) * (.18 + .19 * random());
            const len = (long ? .94 : j === 4 ? .59 : .78) + jitter(.135);
            const l = .135 + random()*.092;
            const x = l * Math.cos(a+bend), y = l * Math.sin(a+bend);
            const m = .35 + .12*random(), u = m*Math.cos(b), v = m*Math.sin(b);
            const h = .73*len, c = b - bend*.49;
            const bx = h*Math.cos(c), by = h*Math.sin(c);
            limb(false,0,0,x,y,.073,.048);
            limb(false,x,y,u,v,.054,.037);
            limb(false,u,v,bx,by,.039,.023);
            const offset = (sea ? j === 0 ? -1 : 1 : random()<.5 ? -1 : 1);
            tuft(x - offset*.11*Math.sin(a),y+offset*.11*Math.cos(a),.17+random()*.04,.67+random()*.24);
            tuft(u - offset*.12*Math.sin(b),v+offset*.12*Math.cos(b),.21+random()*.068,.78+random()*.19);
            tuft(bx,by,.18+random()*.09,.71+random()*.22);
            const twigs = long ? 3 : 2;
            for (let k = 0; k < twigs; k++) {
                const side = k === 0 ? 0 : k === 1 ? offset : -offset;
                const angular = k === 0 ? c + jitter(.19) : a + side * (.24 + random()*.2);
                const reach = k === 0 ? len : len*(.68+random()*.26);
                const ex = reach*Math.cos(angular), ey = reach*Math.sin(angular);
                const px = k===1 ? u : bx, py = k===1 ? v : by;
                const dx = (px+ex)*.5 + jitter(.115), dy = (py+ey)*.5 + jitter(.115);
                limb(false,px,py,dx,dy,.024,.015);
                limb(false,dx,dy,ex,ey,.016,.006);
                const size = .174 + random()*.1, height = .54+random()*.33;
                tuft(ex,ey,size,height);
                // 偏向梢部的一串叶丘，细枝团在母簇边缘形成不规则外轮廓。
                const count = 4 + Math.floor(random()*4);
                for (let i = 0; i < count; i++) {
                    const angle = angular + i * TAU/count + jitter(.6), d = size * (.59+random()*.51);
                    tuft(ex+d*Math.cos(angle),ey+d*Math.sin(angle),
                        size*(.3 + random()*.46),height*(.57 + random()*.39));
                }
            }
        }
        // 海风沿枝隙吹开冠层，下方的低枝、根谷和湾水从弯曲缝隙中透出。
        t.clefts = [theta, theta-1.02+jitter(.35), theta+1.12+jitter(.32), theta+2.48+jitter(.45)]
            .map((angle: any, i: any) => [Math.cos(angle),Math.sin(angle),.3+jitter(.12),i === 0 ? .15 : .058 + random()*.066,random()*TAU]);
    }
    function wood(list: any, ids: any, x: any, y: any) {
        let height = 0;
        for (let k = 0; k < ids.length; k++) {
            const p = list[ids[k]], dx = x - p[0], dy = y - p[1];
            const f = unit((dx*p[2] + dy*p[3]) * p[4]), w = p[5] + f*p[6];
            const a = dx - p[2]*f, b = dy - p[3]*f;
            height = Math.max(height, 1 - (a*a+b*b)/(w*w));
        }
        return height;
    }
    function sample(t: any, x: any, y: any) {
        if (!t) return null;
        const v = (y - t.y) / t.radius;
        if (Math.abs(v) > 2.4) return null;
        const u = delta(x - t.x, t.W) * t.cos / t.radius;
        if (Math.abs(u) > 2.4) return null;
        const r2 = u*u + v*v, i = bin(u,v);
        const root = r2 < 4 ? wood(t.roots,t.rootBins[i],u,v) : 0;
        const branch = r2 < 1 ? wood(t.branches,t.branchBins[i],u,v) : 0;
        const sx = u - .45*t.dx, sy = v - .45*t.dy;
        let shade = 0;
        if (sx*sx + sy*sy < 2.6) {
            const ids = t.leafBins[bin(sx,sy)];
            for (let k = 0; k < ids.length; k++) {
                const c = t.clusters[ids[k]], a = (sx-c[0])*c[2], b = (sy-c[1])*c[3];
                shade = Math.max(shade, (1-.49*(a*a+b*b))*c[4]);
            }
            shade = smooth(shade * 1.36) * .75;
        }
        let crown = 0, gold = 0;
        if (r2 < 2.15) {
            const phase = t.phase, X = u + .018*Math.sin(v*41+u*13+phase) + .007*Math.sin(103*v-55*u);
            const Y = v + .017*Math.sin(u*35-v*21-phase) + .007*Math.sin(132*u+63*v);
            const ids = t.leafBins[bin(X,Y)];
            for (let k = 0; k < ids.length; k++) {
                const c = t.clusters[ids[k]], a = (X-c[0])*c[2], b = (Y-c[1])*c[3];
                const h = (1-a*a-b*b)*c[4]*c[4];
                if (h > crown) { crown = h; gold = c[5]; }
            }
            if (crown > 0) {
                const tufts = .5 + .26*Math.sin(67*X+19*Y)*Math.sin(73*Y-13*X)
                    + .15*Math.cos(137*X+79*Y) + .09*Math.sin(249*X-183*Y);
                crown = unit(Math.sqrt(crown)*(.87+.17*tufts) * (1 - .66 * branch) + .085*tufts);
                for (const cleft of t.clefts) {
                    const d = X*cleft[0] + Y*cleft[1] - cleft[2];
                    if (d <= 0) continue;
                    const across = Y*cleft[0] - X*cleft[1] + .055*Math.sin(d*9+cleft[4]);
                    const gap = Math.abs(across) - d*cleft[3];
                    if (gap < .075) crown *= .06 + .94*smooth((gap+.025)/.1);
                }
                gold *= smooth((tufts-.42)*3) * smooth(crown*3);
            }
        }
        return crown || root || branch || shade ? { crown, root, branch, shade, gold } : null;
    }

    function sculpt(P: any, t: any) {
        const { W,H,elev } = P, R = t.radius;
        const rx = Math.ceil(2*R/t.cos), ry = Math.ceil(2*R);
        let portScore = Infinity, high = P.maxE, low = P.minE;
        const edited: any = [];
        // 根脊随距树心衰减，近海板根形成岬角。三道错开的潮沟口切至海面以下。
        for (let y = t.y-ry; y <= t.y+ry; y++) {
            const v = (y-t.y)/R;
            for (let col = -rx; col <= rx; col++) {
                const u = col*t.cos/R, r = Math.hypot(u,v);
                if (r > 2) continue;
                const i = y*W + wrap(t.x+col,W), old = elev[i];
                const root = wood(t.roots,t.rootBins[bin(u,v)],u,v);
                const q = u*t.dx + v*t.dy, side = v*t.dx - u*t.dy;
                const lift = root * (660 * (1 - r * .5) ** 2 + 75) + 390 * smooth(1 - r/.27);
                let z = old + lift;
                if (q > .07 && q < 1.55 && Math.abs(side) < 1.48) {
                    const bend = .045 * Math.sin(8*q + t.phase);
                    const width = .39 + q*.43;
                    const channel = Math.min(Math.abs(side-bend), Math.abs(Math.abs(side+bend)-width));
                    const reach = smooth((q-.07)/.22) * smooth((1.55-q)/.43);
                    const floor = ( .48 + .14 * Math.cos(7*side+t.phase) - q) * 228;
                    const cut = smooth((.25-channel)/.205) * reach;
                    z -= cut * Math.max(0, z-floor);
                }
                if (z !== old) {
                    edited.push(i, old);
                    elev[i] = z;
                    if (elev[i] > high) high = elev[i];
                    if (elev[i] < low) low = elev[i];
                }
            }
        }
        // 采用与地形导入相同的四连通海域定义，根谷里孤立的水洼不能当作港池。
        const lakes = G.TerrainImport.inlandLakes(elev,W,H);
        const ocean = (i: any) => elev[i] <= 0 && !lakes[i];
        // 根港必须临水且有向内陆展开的街区，优先选择两根之间的近岸台地。
        for (let y = t.y-ry; y <= t.y+ry; y++)
            for (let col = -rx; col <= rx; col++) {
                const x = wrap(t.x+col,W), i = y*W+x, z = elev[i];
                if (!(z > 0)) continue;
                const u = col*t.cos/R, v = (y-t.y)/R, q = u*t.dx+v*t.dy, r = Math.hypot(u,v);
                if (q < .08 || r > 1.6 || r < .36) continue;
                const left = y*W+wrap(x-1,W), right = y*W+wrap(x+1,W);
                if (!ocean(i-W) && !ocean(i+W) && !ocean(left) && !ocean(right)) continue;
                const north = elev[i-W], south = elev[i+W], east = elev[right], west = elev[left];
                const land: any = ((north > 0) as any) + (south > 0) + (east > 0) + (west > 0);
                if (land < 2) continue;
                const score = Math.abs(z-18) + 95*Math.abs(r-.9) + Math.max(0,Math.max(north,south,east,west)-z)*.32
                    + 360*wood(t.roots,t.rootBins[bin(u,v)],u,v);
                if (score < portScore) { portScore = score; t.portX = x; t.portY = y; }
            }
        if (!Number.isFinite(portScore)) {
            // 孤岛、极小网格没有合适的根港时，整处地貌均不落地。
            for (let k = 0; k < edited.length; k += 2) elev[edited[k]] = edited[k+1];
            return false;
        }
        if (high !== undefined) P.maxE = high;
        if (low !== undefined) P.minE = low;
        // 轻整港边台地，保留水道，不把临海单独一格削成深坑。
        const reach = Math.max(2, Math.ceil(.17*R));
        for (let dy = -reach; dy <= reach; dy++)
            for (let dx = -reach; dx <= reach; dx++) {
                const k = (t.portY+dy)*W + wrap(t.portX+dx,W), z = elev[k];
                if (z <= 0) continue;
                const d = Math.hypot(dx*t.cos,dy) / reach;
                const level = Math.max(8, Math.min(z,55 + d * 80));
                elev[k] = z + (level - z) * smooth(1-d);
            }
        return true;
    }
    function build(P: any, cfg: any, seed: any, ring: any, free: any, placement: any) {
        const { W,H } = P;
        if (W < 64 || H < 32) return null;
        const random = G.Noise.mulberry32((seed|0) ^ 0x1eaf693b);
        const focus = cfg.magic?.ancient;
        const radius = placement?.radius ?? W / TAU * (focus === 'tree' || focus === 'both' ? .13 : .06 + .02 * random());
        const bins = () => Array.from({ length: 256 }, () => []);
        for (const {x,y,dx,dy,cos} of shores(P,radius,ring,random,free,placement).slice(0,6)) {
            const t = { x,y,dx,dy,cos,W,H,radius, seed: seed|0, phase: random()*TAU, roots:[], branches:[], clusters:[],
                rootBins:bins(), branchBins:bins(), leafBins:bins() };
            skeleton(t,random);
            if (sculpt(P,t)) return t;
        }
        return null;
    }
    // 树城建在中空树干里，干心和整个中心街区必须同时满足实景与交通的陆地判定。
    function supportsTown(t: any, P: any, Hy: any, radius: any) {
        const {W,H,elev} = P, f=t.y*W+t.x, cx=t.x+.5, cy=t.y+.5;
        if (!(elev[f]>0) || Hy.lake[f]) return false;
        const mx=TAU*radius*1000/W*t.cos, my=Math.PI*radius*1000/H;
        const surface=G.NavigationOverland.surface(P,Hy), lake=Hy.lakeView || Hy.lakeSoft;
        for (let i=0;i<8;i++) {
            const x=wrap(cx+360*Math.cos(i*TAU/8)/mx,W), y=cy+360*Math.sin(i*TAU/8)/my;
            if (!surface.segment(cx,cy,x,y,0) || G.Noise.coastSurface(elev,W,H,x,y,true)<=0 ||
                G.Noise.surface(lake,W,H,x,y)>=.45) return false;
        }
        return G.Noise.coastSurface(elev,W,H,cx,cy,true)>0 && G.Noise.surface(lake,W,H,cx,cy)<.45;
    }
    G.WorldTree = { build, sample, supportsTown };
})(typeof self !== 'undefined' ? self : globalThis);
