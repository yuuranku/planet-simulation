/* 自然胜景提取器（1.6.7 · 物理地理层）
 * 只读 P / Hy / Cl / Cv / M，提取自然胜景并生成稳定语义 ID（n_xxxxxx）。
 * 若自然胜景与圣山遗迹接近，自动合并为“圣山胜景”并标记遗迹吸收。 */
(function (G) {
    'use strict';

    function hashHex(str) {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 16777619) >>> 0;
        }
        return h.toString(16).padStart(8, '0').slice(0, 6);
    }

    // Hy 的每条河是上游→下游的有向折线。选离查询点最近的线段投影，不选最近顶点或中点。
    function nearestRiverSegment(world, x, y, maxKm = 500) {
        const rv = world.Hy.riversView || world.Hy.rivers;
        if (!rv?.offs || !rv.pts) return null;
        const { W, H } = world.P, radius = world.cfg?.radius || 6371;
        const kmY = Math.PI * radius / H;
        const kmX = 2 * Math.PI * radius / W * Math.max(0.05, Math.cos((0.5 - y / H) * Math.PI));
        const wrapD = d => d - Math.round(d / W) * W;
        let best = null, bestD = maxKm * maxKm;
        const pts = rv.pts;
        for (let k = 0; k < rv.offs.length - 1; k++) {
            const end = rv.offs[k + 1] * 7;
            for (let i = rv.offs[k] * 7 + 7; i < end; i += 7) {
                const dx = wrapD(pts[i] - pts[i - 7]), dy = pts[i + 1] - pts[i - 6];
                const vx = dx * kmX, vy = dy * kmY, den = vx * vx + vy * vy;
                if (!den) continue;
                const ax = (wrapD(pts[i - 7] - x + dx / 2) - dx / 2) * kmX;
                const ay = (pts[i - 6] - y) * kmY;
                const t = Math.max(0, Math.min(1, -(ax * vx + ay * vy) / den));
                const d2 = (ax + vx * t) ** 2 + (ay + vy * t) ** 2;
                if (d2 > bestD) continue;
                const q = Math.max(0, pts[i - 5] + (pts[i + 2] - pts[i - 5]) * t);
                if (d2 === bestD && best && q <= best.q) continue;
                bestD = d2;
                best = { heading: Math.atan2(dy, dx), localHeading: Math.atan2(vy, vx), q,
                    riverStart: rv.offs[k] * 7, riverEnd:end-7, segmentEnd: i, t };
            }
        }
        return best;
    }

    // 用河上的累计距离留出两侧河段。水源或河口附近即使有许多短折线，仍沿同一条河移动。
    function riverSite(world,proto,x,y) {
        const {W,H}=world.P, km=2*Math.PI*world.cfg.radius/W;
        const river=nearestRiverSegment(world,x,y,Math.max(25,km*2.5));
        if(!river)return null;
        const pts=(world.Hy.riversView || world.Hy.rivers).pts;
        const {segmentEnd,riverStart,riverEnd}=river;
        const kx=km*Math.max(.05,Math.sin(Math.PI*y/H));
        const dx=i=>{const u=pts[i]-pts[i-7];return u-Math.round(u/W)*W;};
        const len=i=>Math.hypot(dx(i)*kx,(pts[i+1]-pts[i-6])*km);
        let arc=0, at=0;
        for(let i=riverStart+7;i<=riverEnd;i+=7) {
            const l=len(i);
            if(i===segmentEnd)at=arc+l*river.t;
            arc+=l;
        }
        const margin=G.DataNaturals.BY_ID[proto].siteHalf*.0018;
        if(arc<2*margin && (proto==='nat-waterfall'||proto==='magic-fall'))return null;
        let d=Math.max(Math.min(arc/2,margin),Math.min(arc-margin,at));
        for(let i=riverStart+7;i<=riverEnd;i+=7) {
            const l=len(i);
            if(!l)continue;
            if(d>l && i<riverEnd){d-=l;continue;}
            const u=dx(i),v=pts[i+1]-pts[i-6],f=Math.min(1,d/l);
            return {x:(pts[i-7]+u*f+W)%W, y:pts[i-6]+v*f, heading:Math.atan2(v*km,u*kx)};
        }
        return null;
    }

    // 原始水文与制图河线的弯曲程度不同，标记、实景和区域水系使用同一版河线。
    function project(world) {
        const {W,H,elev}=world.P, km=2*Math.PI*world.cfg.radius/W;
        const lake=world.Hy.lakeView || world.Hy.lakeSoft;
        const wrap=x=>(x%W+W)%W;
        return (world.Cv.naturals || []).map(n=>{
            const {x,y,proto}=n, kx=km*Math.max(.05,Math.sin(Math.PI*y/H));
            // 大湖从最近岸线看起。滚轮仍以用户指向的位置为准。
            if(proto==='nat-greatlake') {
                const water=(u,v)=>lake && G.Noise.surface(lake,W,H,u,v)>.45;
                const wet=water(x,y), range=G.DataNaturals.radiusKm(n.metrics,km)*1.4;
                for(let r=3;r<=range;r+=3)for(let i=0;i<40;i++) {
                    const a=Math.PI*i/20, u=wrap(x+Math.cos(a)*r/kx),v=y+Math.sin(a)*r/km;
                    if(v<0 || v>=H || !!water(u,v)===!!wet)continue;
                    return {...n,lookout:{x:u,y:v}};
                }
                return n;
            }
            if(!['nat-canyon','nat-waterfall','magic-fall','nat-delta'].includes(proto))return n;
            const hit=riverSite(world,proto,x,y);
            if(!hit)return proto==='nat-waterfall'||proto==='magic-fall' ? null : n;
            return {...n,x:hit.x,y:hit.y,geoMeta:{...n.geoMeta,heading:hit.heading}};
        }).filter(Boolean);
    }

    function geography(P, cfg) {
        const { W, H } = P;
        const Rkm = (cfg && cfg.radius) || 6371;
        const wrapX = x => ((x % W) + W) % W;
        const wrapD = d => d > W / 2 ? d - W : d < -W / 2 ? d + W : d;
        const km = (ax, ay, bx, by) => {
            const la = (0.5 - ay / H) * Math.PI, lb = (0.5 - by / H) * Math.PI;
            const dl = wrapD(bx - ax) * 2 * Math.PI / W;
            const s = Math.sin((lb - la) / 2) ** 2 + Math.cos(la) * Math.cos(lb) * Math.sin(dl / 2) ** 2;
            return 2 * Rkm * Math.asin(Math.sqrt(Math.max(0, Math.min(1, s))));
        };
        const scale = Math.max(0.55, Math.min(1.6, Rkm / 6371));
        const qScale = v => Math.max(1, Math.round(v * scale));
        const out = [];
        const canPlace = (x, y, proto) => {
            for (const o of out) {
                const lim = (o.proto === proto.id ? proto.minSpacingKm : 320) * scale;
                if (km(x, y, o.x, o.y) < lim) return false;
            }
            return true;
        };
        return { W, H, Rkm, wrapX, wrapD, km, qScale, out, canPlace };
    }

    // 地貌在城市选址之前测量，历史和地图沿用这些场址。
    function survey(P, Cl, Hy, cfg, labels) {
        const D = G.DataNaturals;
        const { W, H, Rkm, wrapX, wrapD, qScale, out, canPlace } = geography(P, cfg);
        const N = W * H, elev = P.elev, lake = Hy.lake, q = Hy.q;
        const halfIdx = (x, y) => (y >> 1) * (W >> 1) + (x >> 1);
        function addNat(proto, x, y, metrics, heading) {
            const site = { proto: proto.id, x: wrapX(x), y, metrics, heading };
            out.push(site);
            return site;
        }
        // 1. 世界极峰（峰名/雪峰中海拔最高且分散分布）
        {
            const p = D.BY_ID['nat-summit'];
            const peaks = labels.filter(l => (l.type === 'peak' || l.type === 'snow') && l.h > 2600).sort((a, b) => b.h - a.h);
            let cnt = 0, lim = qScale(p.quota[1]);
            for (const l of peaks) {
                if (cnt >= lim) break;
                if (!canPlace(l.x, l.y, p)) continue;
                addNat(p, l.x, l.y, { elev: l.h, score: Math.min(1, l.h / 8000) });
                cnt++;
            }
        }

        // 2. 巨型活火山（来自板块汇聚标记 bMarks 或高起伏海岸/岛弧火山峰）
        {
            const p = D.BY_ID['nat-volcano'];
            const cands = [];
            if (P.bMarks && P.bMarks.length >= 6) {
                for (let k = 0; k < P.bMarks.length; k += 6) {
                    const bx = P.bMarks[k], by = P.bMarks[k + 1], tp = P.bMarks[k + 4];
                    if (tp !== 1 && tp !== 2) continue; // 汇聚/俯冲带
                    const ix = Math.floor(wrapX(bx)), iy = Math.max(0, Math.min(H - 1, Math.floor(by)));
                    const z = elev[iy * W + ix];
                    if (z > 1400 && !lake[iy * W + ix]) cands.push({ x: bx, y: by, elev: z });
                }
            }
            if (cands.length < 2) {
                for (const l of labels) {
                    if (l.type === 'volcano' || ((l.type === 'peak' || l.type === 'snow') && l.h > 2200)) {
                        cands.push({ x: l.x, y: l.y, elev: l.h || 2800 });
                    }
                }
            }
            cands.sort((a, b) => b.elev - a.elev);
            let cnt = 0, lim = qScale(p.quota[1]);
            for (const c of cands) {
                if (cnt >= lim) break;
                if (!canPlace(c.x, c.y, p)) continue;
                addNat(p, c.x, c.y, { elev: c.elev, score: Math.min(1, c.elev / 6000) });
                cnt++;
            }
        }

        // 3. 大瀑布（高流量河流跨越剧烈高程落差） & 7. 大峡谷（高海拔大河深切）
        {
            const pFall = D.BY_ID['nat-waterfall'], pCan = D.BY_ID['nat-canyon'], pMesa = D.BY_ID['nat-mesa'];
            const falls = [], canyons = [], mesas = [];
            const qth = Hy.qth || 80;
            const step = Math.max(1, Math.floor(W / 544));
            for (let y = 2; y < H - 2; y += step) {
                const row = y * W;
                for (let x = 0; x < W; x += step) {
                    const i = row + x, z = elev[i];
                    if (z <= 120 || lake[i]) continue;
                    const qi = q[i];
                    let minN = z, maxN = z, sumN = 0;
                    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]) {
                        const j = (y + dy) * W + wrapX(x + dx), zj = elev[j];
                        if (zj < minN) minN = zj;
                        if (zj > maxN) maxN = zj;
                        sumN += zj;
                    }
                    const drop = z - minN;
                    if (qi > qth * 1.4 && drop > 260 && z < 3600) {
                        falls.push({ x: x + 0.5, y: y + 0.5, drop, q: qi, elev: z, sc: drop * Math.log1p(qi) });
                    }
                    if (qi > qth * 1.8 && z > 650 && (maxN - z) > 420) {
                        canyons.push({ x: x + 0.5, y: y + 0.5, elev: z, relief: maxN - z, q: qi, sc: (maxN - z) * Math.log1p(qi) });
                    }
                    const avgN = sumN / 8;
                    if (z > 900 && z < 3500 && (z - avgN) > 550 && (z - minN) > 800 && qi < qth * 0.5) {
                        mesas.push({ x: x + 0.5, y: y + 0.5, elev: z, prom: z - avgN });
                    }
                }
            }
            falls.sort((a, b) => b.sc - a.sc);
            let c1 = 0, l1 = qScale(pFall.quota[1]);
            for (const f of falls) {
                if (c1 >= l1) break;
                if (!canPlace(f.x,f.y,pFall))continue;
                // 调查格只参与历史选区。没有一条容得下上下游的实际河道就不设瀑布。
                if (!riverSite({P,Hy,cfg},pFall.id,f.x,f.y))continue;
                addNat(pFall, f.x, f.y, { elev: f.elev, drop: Math.round(Math.min(980, f.drop * 0.45)), q: f.q, score: Math.min(1, f.drop / 900) });
                c1++;
            }
            canyons.sort((a, b) => b.sc - a.sc);
            let c2 = 0, l2 = qScale(pCan.quota[1]);
            for (const f of canyons) {
                if (c2 >= l2) break;
                if (!canPlace(f.x, f.y, pCan)) continue;
                addNat(pCan, f.x, f.y, { elev: f.elev, drop: Math.round(f.relief), q: f.q, score: Math.min(1, f.relief / 1400) });
                c2++;
            }
            mesas.sort((a, b) => b.prom - a.prom);
            let c3 = 0, l3 = qScale(pMesa.quota[1]);
            for (const m of mesas) {
                if (c3 >= l3) break;
                if (!canPlace(m.x, m.y, pMesa)) continue;
                addNat(pMesa, m.x, m.y, { elev: m.elev, score: Math.min(1, m.prom / 1200) });
                c3++;
            }
        }

        // 4. 巨型大湖（直接从 labels 的湖泊或 Hy.lake 连通面积找）
        {
            const p = D.BY_ID['nat-greatlake'];
            const seen = new Uint8Array(N), lakes = [];
            const cellKm2 = (2 * Math.PI * Rkm / W) * (Math.PI * Rkm / H);
            for (let y = 1; y < H - 1; y++) {
                const latW = Math.sin(Math.PI * (y + 0.5) / H);
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (!lake[i] || seen[i]) continue;
                    const shore = new Set();
                    const st = [i]; seen[i] = 1;
                    let cnt = 0, sx = 0, sy = 0, area = 0;
                    const x0 = x;
                    while (st.length) {
                        const u = st.pop(), ux = u % W, uy = (u / W) | 0;
                        cnt++;
                        sx += x0 + wrapD(ux - x0);
                        sy += uy;
                        area += cellKm2 * Math.sin(Math.PI * (uy + 0.5) / H);
                        for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
                            const vy = uy + dy;
                            if (vy < 0 || vy >= H) continue;
                            const v = vy * W + wrapX(ux + dx);
                            if (lake[v] && !seen[v]) { seen[v] = 1; st.push(v); }
                            if (!lake[v] && elev[v] > 0) shore.add(halfIdx(v % W, vy));
                        }
                    }
                    if (cnt >= 14) lakes.push({ x: wrapX(sx / cnt), y: sy / cnt, areaKm2: area, cnt, shore });
                }
            }
            lakes.sort((a, b) => b.areaKm2 - a.areaKm2);
            let c = 0, lim = qScale(p.quota[1]);
            for (const lk of lakes) {
                if (c >= lim) break;
                if (!canPlace(lk.x, lk.y, p)) continue;
                const basin = addNat(p, lk.x, lk.y, { areaKm2: Math.round(lk.areaKm2), score: Math.min(1, lk.areaKm2 / 120000) });
                basin.shore = Array.from(lk.shore);
                c++;
            }
        }

        // 5. 巨型三角洲（Hy.deltas）
        {
            const p = D.BY_ID['nat-delta'];
            const dls = (Hy.deltas || []).slice().sort((a, b) => (b.q || b.size || 0) - (a.q || a.size || 0));
            let c = 0, lim = qScale(p.quota[1]);
            for (const dl of dls) {
                if (c >= lim) break;
                if (!canPlace(dl.x, dl.y, p)) continue;
                addNat(p, dl.x, dl.y, { q: dl.q || 0, areaKm2: Math.round((dl.size || 20) * 420), score: 0.75 });
                c++;
            }
        }

        // 6. 大陆裂谷（P.bSegs 中的离散带内陆低谷）
        {
            const p = D.BY_ID['nat-rift'];
            const rifts = [];
            const div = P.bSegs?.[1]; // [汇聚, 离散, 转换]，每四项是一条独立的格边
            if (div) {
                for (let k = 0; k + 3 < div.length; k += 4) {
                    const dx = wrapD(div[k + 2] - div[k]), dy = div[k + 3] - div[k + 1];
                    const bx = wrapX(div[k] + dx / 2), by = div[k + 1] + dy / 2;
                    const ix = Math.floor(wrapX(bx)), iy = Math.max(1, Math.min(H - 2, Math.floor(by)));
                    const z = elev[iy * W + ix];
                    if (z > 200 && z < 2600 && !lake[iy * W + ix] && (dx || dy))
                        rifts.push({ x: bx, y: by, elev: z, heading: Math.atan2(dy, dx) });
                }
            }
            let c = 0, lim = qScale(p.quota[1]);
            for (const rf of rifts) {
                if (c >= lim) break;
                if (!canPlace(rf.x, rf.y, p)) continue;
                addNat(p, rf.x, rf.y, { elev: rf.elev, score: 0.65 }, rf.heading);
                c++;
            }
        }

        // 7. 大堡礁海（温暖浅海连片）
        {
            const p = D.BY_ID['nat-reef'];
            const reefs = [];
            const Tann = Cl.Tann;
            const step = Math.max(2, Math.floor(W / 320));
            for (let y = Math.floor(H * 0.28); y < Math.floor(H * 0.72); y += step) {
                for (let x = 0; x < W; x += step) {
                    const i = y * W + x, z = elev[i];
                    if (z >= 0 || z < -220 || lake[i] || (Tann && Tann[i] < 20)) continue;
                    let shallow = 0, nearLand = 0;
                    for (let dy = -2; dy <= 2; dy++) {
                        for (let dx = -2; dx <= 2; dx++) {
                            const j = Math.max(0, Math.min(H - 1, y + dy)) * W + wrapX(x + dx);
                            if (elev[j] < 0 && elev[j] > -240) shallow++;
                            if (elev[j] > 0) nearLand++;
                        }
                    }
                    if (shallow >= 10 && nearLand >= 2 && nearLand <= 12) {
                        reefs.push({ x: x + 0.5, y: y + 0.5, sc: shallow + (Tann ? (Tann[i] - 20) * 0.5 : 0) });
                    }
                }
            }
            reefs.sort((a, b) => b.sc - a.sc);
            let c = 0, lim = qScale(p.quota[1]);
            for (const rf of reefs) {
                if (c >= lim) break;
                if (!canPlace(rf.x, rf.y, p)) continue;
                addNat(p, rf.x, rf.y, { areaKm2: Math.round(rf.sc * 1800), score: 0.72 });
                c++;
            }
        }

        {
            const pFor = D.BY_ID['nat-forest'];
            const forests = [];
            const biome = Cl.biome, Pann = Cl.Pann;
            const step = Math.max(2, Math.floor(W / 320));
            for (let y = 4; y < H - 4; y += step) {
                for (let x = 0; x < W; x += step) {
                    const i = y * W + x;
                    if (elev[i] <= 0 || lake[i]) continue;
                    const bm = biome ? biome[i] : -1;
                    // 巨型热带雨林(11) 或温带雨林(5) 或高地冰原(0)
                    if (bm === 11 || bm === 5 || (bm === 0 && elev[i] > 1800)) {
                        let same = 0;
                        for (let dy = -2; dy <= 2; dy++)
                            for (let dx = -2; dx <= 2; dx++) {
                                const j = Math.max(0, Math.min(H - 1, y + dy)) * W + wrapX(x + dx);
                                if (biome[j] === bm) same++;
                            }
                        if (same >= 20) forests.push({ x: x + 0.5, y: y + 0.5, bm, elev: elev[i], sc: same + (Pann ? Pann[i] / 1200 : 0) });
                    }
                }
            }
            forests.sort((a, b) => b.sc - a.sc);
            let cf = 0, lf = qScale(pFor.quota[1]);
            for (const f of forests) {
                if (cf >= lf) break;
                if (!canPlace(f.x, f.y, pFor)) continue;
                const isIce = f.bm === 0;
                addNat(pFor, f.x, f.y, { elev: f.elev, isIce, radius: 2, score: 0.68 });
                cf++;
            }
        }
        return out;
    }

    const inhabited = c => c && !c.ruined && c.pop > 0 && c.tier !== 'site';
    // 现世地形修改后，按当前城市表重连树中城与港口，不能沿用历史城址的下标。
    function linkAncientCities(nat, cities) {
        const tree = nat.proto === 'magic-worldtree';
        if (!tree && nat.proto !== 'magic-ringsea') return;
        const role = tree ? 'root' : 'strait';
        const port = cities.findIndex(c => inhabited(c) && c.ancientPort === role);
        const town = tree ? cities.findIndex(c => inhabited(c) && c.treeCity) : -1;
        if (town >= 0) nat.treeCity = town;
        const linked = [town, port, ...(nat.cities || [])].filter(i => i >= 0);
        nat.cities = [...new Set(linked)].slice(0, 3);
    }

    function build(world, Hc) {
        const D = G.DataNaturals;
        if (!D || !world || !world.P || !world.Hy || !world.Cl || !world.Cv) return [];
        const { P, Hy, Cl, Cv, cfg } = world;
        const { W, H, wrapX, wrapD, km, qScale, out, canPlace } = geography(P, cfg);
        const elev = P.elev;
        const regF = Hc && Hc.regionF;
        const regAt = (x, y) => {
            if (!regF) return 0;
            const yy = Math.max(0, Math.min(H - 1, Math.floor(y)));
            const xx = Math.floor(wrapX(x));
            return regF[yy * W + xx] || 0;
        };

        // 计算一个简易斜率与文化归属查询
        const halfW = Cv.W || (W >> 1), halfH = Cv.H || (H >> 1);
        const halfIdx = (x, y) => {
            const hx = Math.max(0, Math.min(halfW - 1, Math.floor(wrapX(x) * halfW / W)));
            const hy = Math.max(0, Math.min(halfH - 1, Math.floor(Math.max(0, Math.min(H - 1, y)) * halfH / H)));
            return hy * halfW + hx;
        };
        const labels = Cv.labels || [];
        const riverNames = Cv.riverNames || [];

        const nearestLabel = (x, y, types, maxKm) => {
            let best = null, bd = maxKm;
            for (const l of labels) {
                if (types && !types.includes(l.type)) continue;
                const d = km(x, y, l.x, l.y);
                if (d < bd) { bd = d; best = l; }
            }
            return best;
        };
        const nearestRiver = (x, y, maxKm) => {
            let best = null, bd = maxKm;
            for (const rv of riverNames) {
                if (!rv || !rv.name) continue;
                const d = km(x, y, rv.x, rv.y);
                if (d < bd) { bd = d; best = rv; }
            }
            return best;
        };
        const nearestCity = (x, y, maxKm) => {
            let best = null, bd = maxKm;
            for (const c of (Cv.cities || [])) {
                if (!c || !c.name) continue;
                const d = km(x, y, c.x, c.y);
                if (d < bd) { bd = d; best = c; }
            }
            return best;
        };
        const usedNames = new Set();
        const pickName = (proto, x, y, rawName, metrics) => {
            const suffix = proto.id === 'nat-forest' && metrics.isIce ? '冰川' : proto.suffix || proto.name;
            let cand = rawName;
            if (!cand || usedNames.has(cand)) {
                const hi = halfIdx(x, y);
                const culture = Cv.cultures?.[Cv.culture?.[hi]];
                const city = nearestCity(x, y, 700);
                const area = nearestLabel(x, y, ['region', 'bay', 'sea', 'mountain', 'island'], 1200);
                const roots = [
                    city?.name?.replace(/(城|镇|市|港|堡)$/, ''),
                    area?.name,
                    culture?.name?.replace(/(文化|文明|人|族)$/, ''),
                    y < H / 2 ? '北部' : '南部'
                ];
                const names = roots.filter(Boolean).map(root => root.endsWith(suffix) ? root : root + suffix);
                cand = names.find(name => !usedNames.has(name)) || names[0];
                for (let n = 2; usedNames.has(cand); n++) cand = names[0] + '（' + n + '）';
            }
            usedNames.add(cand);
            return cand;
        };

        if (Hc?.naturalSites) return publish(Hc.naturalSites);

        const geoMetaAt = (proto, x, y, metrics, axis) => {
            const ix = Math.floor(wrapX(x)), iy = Math.max(1, Math.min(H - 2, Math.floor(y)));
            const at = (xx, yy) => elev[Math.max(0, Math.min(H - 1, yy)) * W + Math.floor(wrapX(xx))];
            const dx = at(ix - 1, iy) - at(ix + 1, iy), dy = at(ix, iy - 1) - at(ix, iy + 1);
            const river = ['nat-waterfall', 'nat-canyon', 'nat-delta'].includes(proto.id)
                ? nearestRiverSegment(world, x, y) : null;
            const fallback = (dx || dy) ? Math.atan2(dy, dx) : parseInt(hashHex(`${proto.id}:${ix}:${iy}`), 16) / 0xffffff * Math.PI * 2;
            const heading = axis?.heading ?? river?.heading ?? fallback;
            const widthM = axis?.widthM ?? (river ? 2.1 * Math.sqrt(river.q) : Math.sqrt(metrics.areaKm2 || 1) * 8 + Math.sqrt(metrics.q || 0) * 4);
            return { heading, widthM: Math.max(30, Math.min(1000, widthM)),
                reliefM: Math.max(0, metrics.drop || metrics.relief || metrics.elev || 0), isIce: !!metrics.isIce, hasHolyShrine: false };
        };
        const addNat = (proto, x, y, metrics, rawName, axis) => {
            const qx = Math.round(wrapX(x) * 2), qy = Math.round(y * 2);
            const id = 'n_' + hashHex(`${proto.id}:${qx}:${qy}`);
            const name = pickName(proto, x, y, rawName, metrics);
            const text = proto.desc
                .replace('{name}', name)
                .replace('{elev}', Math.round(metrics.elev || 0).toLocaleString('zh-CN'))
                .replace('{drop}', Math.round(metrics.drop || 0).toLocaleString('zh-CN'))
                .replace('{area}', Math.round(metrics.areaKm2 || 0).toLocaleString('zh-CN'));
            const item = {
                id, proto: proto.id, cat: proto.cat, glyph: proto.glyph, col: proto.col,
                name, alias: [], x: wrapX(x), y, r: regAt(x, y),
                metrics, geoMeta: geoMetaAt(proto, x, y, metrics, axis), holyRel: -1, notes: [],
                text, legend: proto.legend || '',
                prestige: Math.min(100, proto.prestige + Math.min(10, Math.round((metrics.score || 0) * 10)))
            };
            out.push(item);
            return item;
        };

        const sites = Cv.hist?.terrainSites || survey(P, Cl, Hy, cfg, labels);
        const riverNamesByType = {
            'nat-delta': [400, '三角洲'], 'nat-waterfall': [450, '瀑布'], 'nat-canyon': [500, '峡谷']
        };
        for (const site of sites) {
            const { proto, x, y, metrics, heading } = site;
            let name;
            if (proto === 'nat-summit' || proto === 'nat-volcano')
                name = nearestLabel(x, y, ['volcano', 'peak', 'snow'], proto === 'nat-summit' ? 1 : 260)?.name;
            if (proto === 'nat-greatlake') name = nearestLabel(x, y, ['lake', 'sea'], 360)?.name;
            if (riverNamesByType[proto]) {
                const [limit, suffix] = riverNamesByType[proto], river = nearestRiver(x, y, limit);
                if (river) name = river.name.replace(/(河|江|川|水)$/, '') + suffix;
            }
            const item = addNat(D.BY_ID[proto], x, y, metrics, name, { heading });
            if (site.shore) item.shore = site.shore;
            if (metrics.isIce) {
                item.col = '#4a7d94';
                item.text = `${item.name}绵延于高峻极境，万载蓝冰倾泻山谷，海拔约 ${Math.round(metrics.elev).toLocaleString('zh-CN')} 米，是罕有人迹的冰原奇观。`;
            }
        }

        // 8. 海峡与两座港城共用选址。以最终城市索引建立联系，避免另画同名聚落。
        {
            const p = D.BY_ID['nat-strait'], sites = Cv.hist?.straitSites || [];
            let count = 0;
            for (const site of sites) {
                if (count >= qScale(p.quota[1])) break;
                const { x, y, heading, width } = site;
                const banks = site.cells.map(cell => Cv.hist.settlements.findIndex(s => s.cell === cell));
                const ports = banks.map(i => Cv.cities[i]);
                if (ports.some(c => !c?.coastal || c.ruined || !(c.pop > 0) || Math.hypot(wrapD(c.x-x),c.y-y)>6)) continue;
                const offset = c => heading ? wrapD(c.x-x) : c.y-y;
                if (offset(ports[0])*offset(ports[1]) >= 0 || !canPlace(x, y, p)) continue;
                const nl = nearestLabel(x, y, ['strait'], 220);
                const widthM = km(x,y,x + Math.sin(heading)*width,y + Math.cos(heading)*width)*1000;
                const passage = addNat(p, x, y, { score: .7 }, nl?.name, { heading, widthM });
                passage.geoMeta.banks = banks;
                passage.text = passage.name + '两岸各有港城。往来商船在岬角间收帆转向，沿岸船只在两港间接驳客货。';
                count++;
            }
        }
        // 绿洲和两岸港口在定居阶段共用真实城址。
        {
            const pOas = D.BY_ID['nat-oasis'];
            for (const o of Cv.hist?.oasisSites || []) {
                const city = Cv.hist.settlements.findIndex(s => s.cell === o.cell);
                const town = Cv.cities[city];
                if (!town || town.type !== 'oasis' || !canPlace(o.x, o.y, pOas)) continue;
                if (Math.hypot(wrapD(town.x - o.x), town.y - o.y) > 2) continue;
                const spring = addNat(pOas, o.x, o.y, { elev: o.elev, q: o.q, score: .7 }, null);
                spring.city = city;
            }
        }

        for (const { proto, x, y, metrics } of world.M?.sites || []) {
            if(proto==='magic-fall' && !riverSite(world,proto,x,y))continue;
            const node = world.M.nodes[metrics.node];
            const type = D.BY_ID[proto];
            const root = node?.name.replace(/(灵泉|泉眼|泉|地脉|节点)$/, '');
            const name = metrics.ancient ? type.name : root ? root + type.suffix : undefined;
            addNat(type, x, y, metrics, name);
        }
        return Hc ? publish(out) : out;

        function publish(sites) {
            const out = [];
            for (const site of sites) {
                const nat = { ...site, r: regAt(site.x, site.y), notes: [], geoMeta: { ...site.geoMeta } };
                const fixed = nat.geoMeta.banks || (nat.proto === 'nat-oasis' ? [nat.city] : null);
                if (fixed && !fixed.every(i => inhabited(Cv.cities[i]))) continue;
                if (nat.proto === 'nat-oasis' && Cv.cities[nat.city].pop < G.HistoryAdministration.minTownPopulation) continue;
                const areas = new Set(nat.regions);
                const links = [];
                Cv.hist?.settlements.forEach((s, i) => {
                    const c = Cv.cities[i];
                    if (!inhabited(c) || !areas.has(Hc.R.regionOf[s.cell])) return;
                    const distance = Math.round(km(nat.x, nat.y, c.x, c.y));
                    if (distance <= (nat.proto === 'nat-greatlake' ? 500 : 180)) links.push({ i, distance });
                });
                links.sort((a,b) => a.distance - b.distance);
                nat.cities = fixed || links.slice(0, 3).map(l => l.i);
                if (nat.metrics.ancient) linkAncientCities(nat, Cv.cities);
                out.push(nat);
            }
            if (Array.isArray(Cv.heritage)) {
                for (const hItem of Cv.heritage) {
                    if (!hItem || hItem.kind !== 'mountain') continue;
                    let best = null, bd = 120;
                    for (const nat of out) {
                        if (nat.cat !== 'peak') continue;
                        const d = km(nat.x, nat.y, hItem.x, hItem.y);
                        if (d < bd) { bd = d; best = nat; }
                    }
                    if (best) {
                        best.holyRel = hItem.rel;
                        best.geoMeta.hasHolyShrine = true;
                        best.notes.push(hItem.text);
                        best.prestige = Math.min(100, best.prestige + 8);
                        hItem.absorbedBy = best.id;
                    }
                }
            }
            return out;
        }
    }

    // 地貌只提取一次。历史使用同一组位置，终局再关联实际存续的城镇与圣山。
    function prepare(world, R) {
        const sites = build(world), h = world.Cv.hist;
        const { W, H, cellKm } = h;
        const factors = () => new Float32Array(R.nR + 1).fill(1);
        R.nature = { carry: factors(), drought: factors(), flood: factors(), oasisTowns: [] };
        for (const site of sites) {
            const effect = influence(site);
            const areas = new Set();
            const add = cell => {
                const r = R.regionOf[cell];
                if (r > 0 && R.weight[r] > 0) areas.add(r);
            };
            if (site.shore) {
                site.shore.forEach(add);
                delete site.shore;
            } else if (site.geoMeta.banks) {
                for (const i of site.geoMeta.banks) add(h.settlements[i].cell);
            } else if (site.proto === 'nat-oasis') {
                add(h.settlements[site.city].cell);
                R.nature.oasisTowns.push(site.city);
            } else {
                const x = site.x / 2, y = site.y / 2;
                const radius = Math.max(1, effect.radius / cellKm);
                const cos = Math.max(.15, Math.sin(y * Math.PI / H));
                for (let j = Math.max(0, Math.floor(y-radius)); j < H && j <= y+radius; j++) {
                    for (let i = Math.floor(x-radius/cos); i <= x+radius/cos; i++) {
                        if (Math.hypot((i+.5-x)*cos, j+.5-y) > radius) continue;
                        const cell = j*W + ((i%W)+W)%W;
                        if (site.proto === 'nat-reef' && !h.oceanCoast[cell]) continue;
                        if (h.land[cell]) add(cell);
                    }
                }
            }
            site.regions = Array.from(areas);
            for (const r of areas) {
                for (const key of ['carry', 'drought', 'flood']) {
                    R.nature[key][r] *= 1 + (effect[key] || 0) / 100;
                }
            }
            if (areas.size) {
                const changes = [];
                for (const [key, label] of [['carry','人口承载'], ['drought','旱灾损失'], ['flood','洪灾损失']]) {
                    const v = effect[key];
                    if (v) changes.push(label + (v > 0 ? '增加' : '减少') + Math.abs(v) + '%');
                }
                site.impact = effect.reason + '，' + changes.join('，') + '。';
            } else {
                site.impact = '附近没有可供定居的区域。';
            }
        }
        return sites;
    }

    // 选址与寻路使用同一片陆地。河谷、崖脚和湖岸依实际地形取样。
    function siting(sites, grid) {
        const { W, H, cellKm, cosL, land, oceanCoast, lakeCoast, slopeN, e, order, wetStress, pot } = grid;
        const towns = new Float32Array(W * H);
        const roads = new Float32Array(W * H).fill(1);
        for (const site of sites) {
            const effect = influence(site);
            const radius = Math.max(effect.radius || 0, 1.65 * cellKm);
            const cx = site.x / 2, cy = site.y / 2;
            function weigh(i, dist) {
                if (!land[i]) return;
                const near = 1 - dist / radius;
                const steep = Math.min(1, slopeN[i] / .055);
                const flat = 1 - steep, core = dist < radius * .46;
                const water = order[i] || lakeCoast[i];
                let town = 0, road = 1, farmland = 1;
                switch (site.proto) {
                    case 'nat-greatlake':
                        town = .21 * flat;
                        road = 1.12 - .44 * flat;
                        farmland = 1 + .12 * flat;
                        break;
                    case 'nat-reef':
                        if (!oceanCoast[i]) return;
                        town = .23 * flat;
                        road = .72;
                        break;
                    case 'nat-delta': {
                        const marsh = wetStress[i] > 145 || e[i] < 4;
                        town = marsh ? -.13 : .24 * flat;
                        road = marsh ? 1.85 : .7;
                        farmland = marsh ? .86 : 1.24;
                        break;
                    }
                    case 'nat-rift':
                    case 'nat-waterfall':
                        town = (water ? .24 : .09) * flat - .13 * steep;
                        road = .64 + 1.65 * steep;
                        farmland = 1 + (water ? .17 : .07) * flat;
                        break;
                    case 'nat-volcano':
                        town = core ? -.46 : .18 * flat;
                        road = core ? 3.4 : .8 + steep;
                        farmland = core ? .52 : 1 + .28 * flat;
                        break;
                    case 'nat-canyon':
                    case 'nat-mesa':
                        town = core || steep > .6 ? -.23 : .12 * flat;
                        road = core ? 2.8 : .8 + 1.65 * steep;
                        farmland = 1 - .38 * steep;
                        break;
                    case 'nat-forest':
                        town = site.metrics.isIce || core ? -.26 : .09 * flat;
                        road = site.metrics.isIce ? 4 : core ? 2.3 : .86;
                        farmland = site.metrics.isIce ? .1 : .62;
                        break;
                    case 'nat-summit':
                        town = -.36 * steep;
                        road = 1.15 + 2.6 * steep;
                        farmland = 1 - .65 * steep;
                        break;
                }
                towns[i] += near * town;
                roads[i] *= 1 + near * (road - 1);
                pot[i] = Math.min(1, pot[i] * (1 + near * (farmland - 1)));
            }
            if (site.shore) {
                for (const i of site.shore) weigh(i, 0);
                continue;
            }
            const span = radius / cellKm;
            for (let y = Math.max(0, Math.floor(cy-span)); y < H && y <= cy+span; y++) {
                const reach = Math.min(W / 2, span / cosL[y]);
                for (let x = Math.ceil(cx-reach-.5); x+.5 < cx+reach; x++) {
                    const dist = cellKm * Math.hypot((x+.5-cx)*cosL[y], y+.5-cy);
                    if (dist < radius) weigh(y * W + (x+W)%W, dist);
                }
            }
        }
        return { towns, roads };
    }

    function influence(site) {
        if (site.cat === 'magic') {
            const effect=G.DataNaturals.BY_ID[site.proto].effect;
            if (site.metrics.manual) return {...effect,radius:site.metrics.radiusKm};
            return site.metrics.ancient ? {...effect,radius:site.metrics.spanKm*.56} : effect;
        }
        if (site.metrics.isIce) return { radius: 95, carry: -8, drought: -12, reason: '冰川挤占谷地，融水补给下游' };
        return EFFECTS[site.proto];
    }
    const EFFECTS = {
        'nat-oasis': { carry: 24, drought: -32, reason: '泉水供养绿洲城和沿途商队' },
        'nat-strait': { carry: 12, reason: '两岸港城靠商船转运维生' },
        'nat-greatlake': { carry: 12, drought: -18, reason: '湖滨渔场和灌溉水源支撑沿岸聚落' },
        'nat-delta': { radius: 100, carry: 18, flood: 16, reason: '冲积沃土适宜耕作，低地容易受淹' },
        'nat-reef': { radius: 130, carry: 8, flood: -10, reason: '近岸礁群提供渔场，削弱风浪' },
        'nat-waterfall': { radius: 75, carry: 6, drought: -10, reason: '常流河水为沿岸村镇提供水力和灌溉' },
        'nat-summit': { radius: 125, carry: -12, reason: '高寒山岭压缩可耕地' },
        'nat-volcano': { radius: 90, carry: 9, reason: '火山灰形成肥沃的山麓农田' },
        'nat-mesa': { radius: 75, carry: -7, reason: '陡崖分隔台地，可耕地零散' },
        'nat-canyon': { radius: 85, carry: -9, flood: 12, reason: '狭窄谷底限制耕地，山洪集中' },
        'nat-rift': { radius: 100, carry: 8, drought: -8, reason: '谷底聚水，冲积地适合垦殖' },
        'nat-forest': { radius: 95, carry: -6, flood: -18, reason: '密林限制开垦，林地蓄水减缓洪峰' }
    };

    G.NaturalWonders = { project, survey, siting, build, linkAncientCities, prepare, influence, hashHex, nearestRiverSegment, riverSite };
})(typeof self !== 'undefined' ? self : globalThis);
