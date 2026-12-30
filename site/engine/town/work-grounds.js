/* 星球推演 1.6.7 · 重大工程微观测绘实景渲染器（G.TownWorkGrounds）
 * 覆盖全部 22 项重大工程 × 5 大空间模式（dam-gorge / crossing-span / frontier-fort / agri-hydraulic / corridor-station）：
 *   - 严格遵循「先由城市地形算法生成真实自然地形，再依地形布局工程」铁律：
 *     真实城图下直接消费 sk.siteGeo（elev / land / slope / ridgePts / passPos / tunnel / qanat / dam / bridge / coast / corridorPts），
 *     全线状工程直贯画布边缘绝不半空截断，后端已有真实水体/道路时绝不重叠绘制假水域与断头路，
 *     全部附属建筑、农田与林木严格经 waterPredicate + slopePredicate 避水避陡坡随形落位；
 *   - 离线展厅无 sk.terrainImage / sk.siteGeo 时保持平滑 DEM 与完整预览兜底。 */
(function (G) {
    'use strict';
    const M = Math;
    const TAU = M.PI * 2;

    // ------------------------------------------------------------
    // 真实地形双线性采样工具（消费后端 town-worker.js 输出的 sk.siteGeo）
    // ------------------------------------------------------------
    function sampleSiteGeo(sg, x, y) {
        if (!sg || !sg.n || !sg.elev) return null;
        const n = sg.n;
        const half = sg.half || 900;
        const cell = sg.cell || (half * 2 / M.max(1, n - 1));
        const gx = M.max(0, M.min(n - 1.0001, (x + half) / cell));
        const gy = M.max(0, M.min(n - 1.0001, (y + half) / cell));
        const ix = gx | 0, iy = gy | 0;
        const fx = gx - ix, fy = gy - iy;
        const i00 = iy * n + ix, i10 = i00 + 1, i01 = i00 + n, i11 = i01 + 1;
        const lerp4 = (arr, def) => {
            if (!arr || arr.length <= i11) return def;
            const a = arr[i00] + (arr[i10] - arr[i00]) * fx;
            const b = arr[i01] + (arr[i11] - arr[i01]) * fx;
            return a + (b - a) * fy;
        };
        return {
            elev: lerp4(sg.elev, 0),
            land: lerp4(sg.land, 10),
            slope: lerp4(sg.slope, 0),
            creekDist: sg.creekDist ? lerp4(sg.creekDist, 999) : 999
        };
    }

    function localToWorld(ox, oy, ang, lx, ly) {
        const cs = M.cos(ang), sn = M.sin(ang);
        return [ox + lx * cs - ly * sn, oy + lx * sn + ly * cs];
    }

    // 检验矩形地块（局部坐标）在真实地形下是否全干地（5x5 密集网格严密避开原生溪流/河道）且坡度平缓
    function isFieldRectSuitable(sg, sk, ox, oy, ang, fx, fy, fw, fd, maxSlope = 0.36) {
        const creeks = (sk && sk.creeks) || [];
        const rivers = (sk && sk.rivers) || [];
        const ptHitsWaterLine = (wx, wy, lines, pad) => {
            for (const ln of lines) {
                for (let i = 3; i < ln.length; i += 3) {
                    const ax = ln[i - 3], ay = ln[i - 2], bx = ln[i], by = ln[i + 1];
                    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
                    const t = l2 > 1e-4 ? M.max(0, M.min(1, ((wx - ax) * dx + (wy - ay) * dy) / l2)) : 0;
                    if (M.hypot(wx - (ax + dx * t), wy - (ay + dy * t)) < pad) return true;
                }
            }
            return false;
        };
        for (let ix = 0; ix <= 4; ix++) {
            for (let iy = 0; iy <= 4; iy++) {
                const lx = fx + (ix / 4) * fw, ly = fy + (iy / 4) * fd;
                const [wx, wy] = localToWorld(ox, oy, ang, lx, ly);
                if (sg && sg.land) {
                    const g = sampleSiteGeo(sg, wx, wy);
                    if (g && (g.land <= 3.0 || g.creekDist <= 22 || g.slope > maxSlope)) return false;
                }
                if (creeks.length && ptHitsWaterLine(wx, wy, creeks, 24)) return false;
                if (rivers.length && ptHitsWaterLine(wx, wy, rivers, 22)) return false;
            }
        }
        return true;
    }

    function polyToArray(pts) {
        if (!pts || pts.length < 4) return null;
        const out = new Array(pts.length);
        for (let i = 0; i < pts.length; i++) out[i] = pts[i];
        return out;
    }

    // 沿世界坐标折线计算累计弧长，并支持按弧长查点与切线角
    function polylineLengthTable(pts) {
        const acc = [0];
        let total = 0;
        for (let i = 2; i < pts.length; i += 2) {
            total += M.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
            acc.push(total);
        }
        return { acc, total };
    }

    function samplePolylineAt(pts, table, dist) {
        const { acc, total } = table;
        const n = acc.length;
        if (n < 2 || total <= 1e-3) return { x: pts[0], y: pts[1], ang: 0 };
        const d = M.max(0, M.min(total, dist));
        let lo = 0, hi = n - 2;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (acc[mid + 1] < d) lo = mid + 1; else hi = mid;
        }
        const seg = M.max(1e-4, acc[lo + 1] - acc[lo]);
        const t = (d - acc[lo]) / seg;
        const ax = pts[lo * 2], ay = pts[lo * 2 + 1], bx = pts[(lo + 1) * 2], by = pts[(lo + 1) * 2 + 1];
        return {
            x: ax + (bx - ax) * t,
            y: ay + (by - ay) * t,
            ang: M.atan2(by - ay, bx - ax)
        };
    }

    function nearestPointOnPolyline(pts, qx, qy) {
        let bestD = Infinity, best = { x: pts[0], y: pts[1], ang: 0, distAlong: 0 };
        let run = 0;
        for (let i = 2; i < pts.length; i += 2) {
            const ax = pts[i - 2], ay = pts[i - 1], bx = pts[i], by = pts[i + 1];
            const dx = bx - ax, dy = by - ay, L = M.hypot(dx, dy);
            if (L > 1e-4) {
                const t = M.max(0, M.min(1, ((qx - ax) * dx + (qy - ay) * dy) / (L * L)));
                const px = ax + dx * t, py = ay + dy * t;
                const d = M.hypot(qx - px, qy - py);
                if (d < bestD) {
                    bestD = d;
                    best = { x: px, y: py, ang: M.atan2(dy, dx), distAlong: run + L * t };
                }
            }
            run += L;
        }
        return best;
    }

    function pointInPoly(pts, x, y) {
        let inside = false;
        for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
            const yi = pts[i + 1], yj = pts[j + 1];
            if ((yi > y) !== (yj > y) && x < pts[i] + (pts[j] - pts[i]) * (y - yi) / ((yj - yi) || 1e-9)) {
                inside = !inside;
            }
        }
        return inside;
    }

    function buildWaterPredicate(sk, ws) {
        const sg = sk && sk.siteGeo && sk.siteGeo.land ? sk.siteGeo : null;
        const rivers = (sk && sk.rivers) || [];
        const creeks = (sk && sk.creeks) || [];
        const waters = (sk && sk.water) || [];
        return (x, y) => {
            if (sg) {
                const g = sampleSiteGeo(sg, x, y);
                if (g && (g.land <= 2.5 || g.creekDist <= 14)) return true;
            } else if (ws && ws.siteMode === 'dam-gorge') {
                // 无 siteGeo 的离线预览模式：沿用局部旋转库区判水
                const ang = ws.heading || (M.PI * 0.5);
                const rot = ang - M.PI * 0.5;
                const cs = M.cos(-rot), sn = M.sin(-rot);
                const cx = sk.center ? sk.center[0] : 0, cy = sk.center ? sk.center[1] : 0;
                const lx = (x - cx) * cs - (y - cy) * sn;
                const ly = (x - cx) * sn + (y - cy) * cs;
                const isBreach = ws.now === 'breach' || ws.now === 'ruin' || ws.now === 'abandoned';
                const rw = M.max(34, M.min(72, ws.riverW || 48));
                const halfW = ly < -8
                    ? rw * 0.65 + M.min(1, (-8 - ly) / 180) * rw * (isBreach ? 0.55 : 2.15)
                    : rw * 0.52;
                if (M.abs(lx) < halfW + 14) return true;
            }
            for (const rv of rivers) {
                for (let i = 3; i < rv.length; i += 3) {
                    const ax = rv[i - 3], ay = rv[i - 2], bx = rv[i], by = rv[i + 1];
                    const w = M.max(rv[i - 1], rv[i + 2]) * 0.55 + 7;
                    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
                    const t = l2 > 1e-4 ? M.max(0, M.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
                    if (M.hypot(x - (ax + dx * t), y - (ay + dy * t)) < w) return true;
                }
            }
            for (const cr of creeks) {
                for (let i = 3; i < cr.length; i += 3) {
                    const ax = cr[i - 3], ay = cr[i - 2], bx = cr[i], by = cr[i + 1];
                    const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
                    const t = l2 > 1e-4 ? M.max(0, M.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
                    if (M.hypot(x - (ax + dx * t), y - (ay + dy * t)) < 13) return true;
                }
            }
            for (const wp of waters) {
                if (wp && wp.pts && wp.pts.length >= 6 && pointInPoly(wp.pts, x, y)) return true;
            }
            return false;
        };
    }

    function buildSlopePredicate(sk) {
        const sg = sk && sk.siteGeo && sk.siteGeo.slope ? sk.siteGeo : null;
        if (!sg) return null;
        return (x, y) => {
            const g = sampleSiteGeo(sg, x, y);
            return g ? g.slope : 0;
        };
    }

    function drawBoat(c, bx, by, ang) {
        c.save();
        c.translate(bx, by);
        if (ang) c.rotate(ang);
        c.fillStyle = '#6c492c'; c.strokeStyle = '#382414'; c.lineWidth = 0.8;
        c.beginPath(); c.ellipse(0, 0, 5.2, 14.5, 0, 0, TAU); c.fill(); c.stroke();
        c.fillStyle = '#dfd2b2'; c.fillRect(-2.6, -5.2, 5.2, 9.2);
        c.restore();
    }

    // ------------------------------------------------------------
    // 模式 1：dam-gorge（拦河大坝峡谷水库模式 · 绑定真实河谷卡口）
    // ------------------------------------------------------------
    // 主体沿用实测跨径、岸线、垭口与渠首，院舍单独选型，避免改树木就改变工程。
    const COURTS = {
        'hydraulic-works': ['hydraulic-works','pumpHall','levee-yard','springHall'],
        'tunnel-camp': ['tunnel-camp','twinShed','barracks','watchLodge'],
        'watch-enclosure': ['watch-enclosure','watchLodge','relayCourt','barracks'],
        'horse-yard': ['horse-yard','relayCourt','toll-inn','twin-bar'],
        'toll-inn': ['toll-inn','relayCourt','customs-port','scaleHouse'],
        'levee-yard': ['levee-yard','pumpHall','warehouse','pierStore'],
        'courtyard-L': ['courtyard-L','twin-bar','cloister-yard','scriptorium'],
        'village-cluster': ['village-cluster','twinShed','courtyard-u','twin-bar'],
        'warehouse': ['warehouse','pierStore','twinShed','coastal-depot'],
        'barracks': ['barracks','watchLodge','watch-enclosure','twin-bar'],
        'coastal-depot': ['coastal-depot','pierStore','customs-port','scaleHouse']
    };

    function workDesign(sk,ws) {
        const seed = G.TownPrefabKit.hash32([sk.params?.architectureSeed ?? sk.key,ws.proto,ws.id,ws.segIndex ?? 0].join(':'));
        const random = G.TownPrefabKit.mkRng(seed);
        return {seed,form:M.floor(random()*3),yard:M.floor(random()*4),pitch:M.floor(random()*4)};
    }

    // 俯视图与立体模型使用同一份实测跨度、方位和坝身参数。
    function damSite(sk, ws, cx, cy, design) {
        const sg = sk.siteGeo, hasNativeDem = !!sk.terrainImage?.w;
        if (hasNativeDem && !sg?.dam) return;
        const damX = sg?.dam?.x ?? cx, damY = sg?.dam?.y ?? cy;
        const heading = sg?.dam?.heading ?? ws.heading ?? M.PI*.5;
        const rot = heading - M.PI*.5;
        const riverW = sg?.dam?.riverW ?? M.max(36, M.min(110, ws.riverW || 56));
        const span = sg?.dam?.span ?? M.max(150, M.min(280, riverW * 3.1));
        const thick = M.max(24, M.min(34, span * 0.145));
        const isBreach = ws.now === 'breach' || ws.now === 'ruin' || ws.now === 'abandoned';
        const hw = span * 0.5;
        const sluices = (span > 210 ? 3 : 2) + design.form;
        const arch = M.min(28, span * [.06,.1,.14][design.pitch%3]);
        return {damX, damY, rot, riverW, span, thick, isBreach, hw, arch, sluices};
    }

    function tunnelSite(sk, ws, cx, cy, half) {
        const sg = sk.siteGeo, ang = ws.heading ?? 0;
        let tx = cx, ty = cy, tang = ang, halfTunnel = 128, portalW = 20;
        if (sg && sg.tunnel && sg.tunnel.p1 && sg.tunnel.p2) {
            const [x1, y1] = sg.tunnel.p1, [x2, y2] = sg.tunnel.p2;
            tx = (x1 + x2) * 0.5;
            ty = (y1 + y2) * 0.5;
            tang = M.atan2(y2 - y1, x2 - x1);
            halfTunnel = M.max(48, M.min(half * 0.55, M.hypot(x2 - x1, y2 - y1) * 0.5));
            portalW = M.max(16, M.min(26, sg.tunnel.width || 20));
        }
        return {tx, ty, tang, halfTunnel, portalW};
    }

    function bridgeSite(sk, ws, cx, cy) {
        const sg = sk.siteGeo, ang = ws.heading ?? 0;
        const bx = (sg && sg.bridge && Number.isFinite(sg.bridge.x)) ? sg.bridge.x : cx;
        const by = (sg && sg.bridge && Number.isFinite(sg.bridge.y)) ? sg.bridge.y : cy;
        const bang = (sg && sg.bridge && Number.isFinite(sg.bridge.heading)) ? sg.bridge.heading : ang;
        const rW = M.max(58, M.min(200, (sg && sg.bridge && sg.bridge.riverW) || ws.riverW || 118));
        const span = (sg && sg.bridge && sg.bridge.span)
            ? sg.bridge.span
            : M.max(150, M.min(320, rW * 1.45));
        const deck = M.max(24, M.min(40, 20 + span * 0.037));
        return {bx, by, bang, rW, span, deck};
    }

    function moduleAt(kit,id,x,y) {
        for (const [type,...args] of G.TownCivicPrefabs.recipe(id,x,y)) kit[type](...args);
    }

    function yard(kit,x,y,w,d,door,offsets,{archetype}) {
        const pool = COURTS[archetype];
        const kind = pool ? pool[(kit.design.yard + kit.yardIndex++) % pool.length] : archetype;
        const mod = G.TownCivicPrefabs.modules[kind];
        if (!mod) return kit.placeCourtyardSafe(x,y,w,d,door,offsets,{archetype:kind});
        // 工程小院内保留中轴通道。主体和配房使用模块原尺寸，不缩放。
        const angle = {south:0,north:M.PI,west:M.PI/2,east:-M.PI/2}[door];
        const [width,depth] = door==='west'||door==='east' ? [d,w] : [w,d];
        const [mw,md] = mod;
        if (mw+6>width || md+8>depth) return kit.placeCourtyardSafe(x,y,w,d,door,offsets,{archetype});
        for (const [dx,dy] of offsets) {
            const a=x+dx,b=y+dy;
            if (!kit.occ.tryAdd(kit.makeOBB(a,b,w,d),'building',3.5,false)) continue;
            kit.pushFrame(a+w/2,b+d/2,angle);
            kit.terrace(-width/2,-depth/2,width,depth,{steps:1,kind:'walk',h:1});
            moduleAt(kit,kind,0,(-depth+md)/2+3);
            const wing=kit.design.form===1?'shed':kit.design.form===2?'storey':'house';
            const [ww,wd]=G.TownCivicPrefabs.modules[wing];
            if(depth>md+wd+10 && width>ww*2+16) for(const side of [-1,1])
                moduleAt(kit,wing,side*((width-ww)/2-3),(depth-wd)/2-5);
            kit.popFrame();
            const nx=-M.sin(angle), ny=M.cos(angle);
            const gateX=a+w/2+nx*depth/2,gateY=b+d/2+ny*depth/2;
            return {x:a,y:b,w,d,gateX,gateY,outX:gateX+16*nx,outY:gateY+16*ny};
        }
        return null;
    }

    function drawDamGorge(c, kit, sk, ws, cx, cy, half, renderer) {
        const sg = sk.siteGeo || null;
        const hasNativeDem = !!(sk.terrainImage && sk.terrainImage.w > 0);
        const hasBackendWater = hasNativeDem && ((sk.rivers && sk.rivers.length > 0) || (sk.water && sk.water.length > 0) || !!(sg && sg.dam));

        const site = damSite(sk, ws, cx, cy, kit.design);
        if (!site) return;
        const {damX, damY, rot, riverW, span, thick, isBreach, hw, arch, sluices} = site;

        if (renderer) renderer._workAnchor = { id: ws.id, x: damX, y: damY, radius: M.max(160, span * 0.9), name: ws.name };

        kit.pushFrame(damX, damY, rot);

        // 仅在无原生河道/地形的离线展厅中补绘上游水库与下游河床
        if (!hasBackendWater && (!sk.rivers || !sk.rivers.length)) {
            const upW = isBreach ? riverW * 1.12 : M.min(span * 1.12, riverW * 2.45);
            const dnW = riverW * 0.96;
            const ext = half * 1.45;
            c.fillStyle = kit.env.bank;
            c.beginPath();
            c.moveTo(-upW * 0.56 - 14, -ext); c.lineTo(upW * 0.56 + 14, -ext);
            c.quadraticCurveTo(hw * 0.96 + 12, -thick * 1.8, hw * 0.92, 4);
            c.lineTo(-hw * 0.92, 4);
            c.quadraticCurveTo(-hw * 0.96 - 12, -thick * 1.8, -upW * 0.56 - 14, -ext);
            c.closePath(); c.fill();
            c.fillStyle = isBreach ? kit.env.water : kit.env.waterDeep;
            c.beginPath();
            c.moveTo(-upW * 0.5, -ext); c.lineTo(upW * 0.5, -ext);
            c.quadraticCurveTo(hw * 0.88, -thick * 1.6, hw * 0.84, 2);
            c.lineTo(-hw * 0.84, 2);
            c.quadraticCurveTo(-hw * 0.88, -thick * 1.6, -upW * 0.5, -ext);
            c.closePath(); c.fill();
            c.fillStyle = kit.env.bank;
            c.fillRect(-dnW * 0.5 - 10, 0, dnW + 20, ext);
            c.fillStyle = kit.env.water;
            c.fillRect(-dnW * 0.5, 0, dnW, ext);
        }

        // 上游库面微光水波纹（仅落在真实水面位置时绘制）
        if (!isBreach) {
            c.strokeStyle = kit.env.ripple;
            c.lineWidth = kit.inkW(0.85);
            for (let k = 1; k <= 4; k++) {
                const wy = -thick - 32 * k;
                const [wx, wyW] = localToWorld(damX, damY, rot, 0, wy);
                if (sg && sampleSiteGeo(sg, wx, wyW).land > 1.5) continue;
                const ww = riverW * (0.55 + k * 0.14);
                c.beginPath();
                c.moveTo(-ww * 0.55, wy); c.quadraticCurveTo(0, wy - 7, ww * 0.55, wy);
                c.stroke();
            }
        } else if (!hasNativeDem) {
            c.strokeStyle = 'rgba(138,120,86,.42)';
            c.lineWidth = kit.inkW(0.8);
            c.setLineDash([6, 5]);
            c.beginPath();
            c.moveTo(-hw * 0.85, -35); c.quadraticCurveTo(-hw * 1.15, -150, -hw * 1.3, -290);
            c.moveTo(hw * 0.85, -35); c.quadraticCurveTo(hw * 1.15, -150, hw * 1.3, -290);
            c.stroke();
            c.setLineDash([]);
        }

        // 核心主坝体（严格传入实测河宽，导墙紧贴河岸，溃口带自然卷浪碎石扇）
        if (kit.city3d) kit.occ.forceAdd(kit.makeOBB(-hw-20, -thick-arch, span+40, thick*2+arch+48), 'wall');
        else kit.damBody(0, 0, span, thick, { sluices, arch, riverW });

        // 坝肩守坝水工署与防汛石料场（扩充左右两岸与上下坡多点候补，严格避水避陡坡）
        const camp = yard(kit,hw + 32, 34, 84, 62, 'south', [
            [0, 0], [18, 12], [32, 22], [14, 42], [48, 14], [-10, 56],
            [-hw * 2 - 148, 34], [-hw * 2 - 166, 52], [26, -78]
        ], { archetype: 'hydraulic-works' });
        if (camp) {
            kit.streetMouth(camp.x + camp.w * 0.36, camp.y + camp.d - 2, camp.w * 0.28, 10, false);
            const anchorX = camp.x > 0 ? hw + 8 : -hw - 8;
            kit.road([camp.x + (camp.x > 0 ? 8 : camp.w - 8), camp.y + 16, anchorX, -2], 6.0, 'paved', true, false);
        }

        // 另一侧坝肩水文碑亭（严格避水避陡坡）
        const pavX = (camp && camp.x < 0) ? (hw + 26) : (-hw - 56), pavY = 26;
        if (!kit.occ || kit.occ.tryAdd(kit.makeOBB(pavX, pavY, 30, 30), 'building', 4, false)) {
            kit.terrace(pavX, pavY, 30, 30, { steps: 2, h: 6 });
            moduleAt(kit,['pumpHall','bellCourt','scaleHouse'][kit.design.form],pavX+15,pavY+15);
        }

        kit.popFrame();

        // 零穿模岸坡林木点缀（仅在无原生森林或点缀坝旁时补充）
        const r = kit.rng;
        const nTree = hasNativeDem ? 18 : 48;
        for (let k = 0; k < nTree; k++) {
            const a = r() * TAU, dd = hw * 1.15 + r() * (half * 0.45);
            kit.tryTree(damX + M.cos(a) * dd, damY + M.sin(a) * dd, 4.2 + r() * 4.5, 3);
        }
    }

    // ------------------------------------------------------------
    // 模式 2：crossing-span（大运河船闸 / 跨川大桥 / 穿山隧道 / 渡槽 / 长堤）
    // ------------------------------------------------------------
    function drawCrossingSpan(c, kit, sk, ws, cx, cy, half, renderer) {
        const sg = sk.siteGeo || null;
        const hasNativeDem = !!(sk.terrainImage && sk.terrainImage.w > 0);
        const hasBackendRoads = !!(sk.roads && sk.roads.length > 0);
        const ang = ws.heading ?? 0;
        const proto = ws.proto;
        const edgeSpan = half * 1.48;

        if (proto === 'work-tunnel') {
            // 穿山隧道：优先绑定 sk.siteGeo.tunnel 真实山脚双洞口，绝不与后端贯通公路冲突形成 T 字断头！
            const {tx, ty, tang, halfTunnel, portalW} = tunnelSite(sk, ws, cx, cy, half);
            if (renderer) renderer._workAnchor = { id: ws.id, x: tx, y: ty, radius: halfTunnel + 130, name: ws.name };

            kit.pushFrame(tx, ty, tang);

            if (!hasBackendRoads) {
                // 离线展厅无后端道路：贯通画布全宽
                kit.road([-edgeSpan, 0, -halfTunnel - 16, 0], 12, 'paved', true);
                kit.road([halfTunnel + 16, 0, edgeSpan, 0], 12, 'paved', true);
            } else {
                // 真机模式后端已生成顺地形连续公路：仅补 20m 洞口石砌引道衔接，绝无重绘冲突与断头！
                kit.road([-halfTunnel - 24, 0, -halfTunnel - 4, 0], 12, 'paved', false);
                kit.road([halfTunnel + 4, 0, halfTunnel + 24, 0], 12, 'paved', false);
            }

            // 离线无原生 DEM 时用原版同源算法补绘山岭
            if (!hasNativeDem) {
                kit.terrainHill(0, 0, 146, 128, { hMax: 210, seed: 42, zone: 'mountain' });
            }

            // 东西双洞口八字挡土翼墙与拱券石额（深嵌真实山脚）
            if (!kit.city3d) {
                kit.tunnelPortal(-halfTunnel, 0, -1, portalW);
                kit.tunnelPortal(halfTunnel, 0, 1, portalW);
            }

            if (!kit.city3d) {
            // 山体内地下隧洞测绘虚线轴线（淡金墨双线）
            c.save();
            c.strokeStyle = 'rgba(246,238,218,.74)'; c.lineWidth = 4.2; c.setLineDash([9, 6]);
            c.beginPath(); c.moveTo(-halfTunnel + 6, 0); c.lineTo(halfTunnel - 6, 0); c.stroke();
            c.strokeStyle = 'rgba(66,48,30,.80)'; c.lineWidth = 2.0;
            c.beginPath(); c.moveTo(-halfTunnel + 6, 0); c.lineTo(halfTunnel - 6, 0); c.stroke();
            c.setLineDash([]); c.restore();
            }

            // 洞口开山工匠石棚、弃渣碎石坪与巡道房（沿两侧真实平缓干地择址）
            const h1 = yard(kit,-halfTunnel - 118, 30, 78, 56, 'north', [
                [0, 0], [-18, 12], [-34, 18], [0, -112], [-24, -118],
                [halfTunnel * 2 + 158, 30], [halfTunnel * 2 + 158, -112]
            ], { archetype: 'tunnel-camp' });
            if (h1) {
                const isSouth = h1.y > 0;
                kit.streetMouth(h1.x + h1.w * 0.35, isSouth ? h1.y - 22 : h1.y + h1.d - 2, h1.w * 0.30, 24, false);
            }
            if (!hasNativeDem) {
                for (let k = 0; k < 22; k++) {
                    const a = (k / 22) * TAU + 0.2, rr = halfTunnel + 24 + (k % 3) * 28;
                    kit.tryTree(M.cos(a) * rr, M.sin(a) * rr, 4.2 + (k % 4), 2.5);
                }
            }
            kit.popFrame();
            return;
        }

        if (proto === 'work-grand-canal' || proto === 'work-isthmus-canal') {
            if(!sg?.lock)return;
            const lock=sg.lock, {x,y,angle,width,lockHalf}=lock;
            if(renderer)renderer._workAnchor={id:ws.id,x:cx,y:cy,radius:sk.sitePlan.radius,name:ws.name};
            for(const path of lock.tows)kit.road(path,5.8,'paved',false);
            kit.pushFrame(x,y,angle-M.PI/2);
            const dual=proto==='work-isthmus-canal';
            const chambers=kit.design.form+1, length=2*lockHalf/chambers;
            if(dual)for(const side of [-1,1])kit.lockChamber(side*(width/4+3),0,width/2-7,length,chambers);
            else kit.lockChamber(0,0,width,length,chambers);
            const station=lockHalf+36;
            if (!kit.city3d) kit.bridgeSpan(0,station,width+10,13,{towers:false});
            for(const side of [-1,1]){
              const bank=side*(width/2+8);
              kit.road([bank,station,side*(width/2+39),station],7,'paved',false);
              yard(kit,side>0?width/2+26:-width/2-91,-54,65,48,side>0?'west':'east',[[0,0],[0,22],[0,-28]],{archetype:side>0?'warehouse':'toll-inn'});
            }
            kit.popFrame();
            for(const boat of lock.boats)drawBoat(c,...boat);
            return;
        }
        if (proto === 'work-aqueduct') {
            let aqX = cx, aqY = cy, aqAng = ang;
            const corr = sg && polyToArray(sg.corridorPts);
            if (corr) {
                const near = nearestPointOnPolyline(corr, cx, cy);
                aqX = near.x; aqY = near.y; aqAng = near.ang;
            }
            if (renderer) renderer._workAnchor = { id: ws.id, x: aqX, y: aqY, radius: 240, name: ws.name };

            kit.pushFrame(aqX, aqY, aqAng);
            const spanW = hasNativeDem ? M.min(edgeSpan * 1.1, half * 1.6) : M.min(half * 0.88, 620);
            const hw = spanW * 0.5;
            if (!hasNativeDem && (!sk.rivers || !sk.rivers.length)) {
                c.strokeStyle = kit.env.bank; c.lineWidth = 76; c.lineCap = 'round';
                c.beginPath(); c.moveTo(-36, -340); c.quadraticCurveTo(22, 0, -28, 340); c.stroke();
                c.strokeStyle = kit.env.water; c.lineWidth = 54; c.stroke();
                kit.terrainHill(-hw + 30, -10, 105, 135, { hMax: 135, seed: 21, zone: 'desert' });
                kit.terrainHill(hw - 30, 10, 105, 135, { hMax: 135, seed: 64, zone: 'desert' });
            }
            const sh = G.TownPrefabKit.worldShadowInLocal(aqAng, 18);
            c.fillStyle = kit.env.shadow; c.fillRect(-hw + sh[0] * 0.6, -6 + sh[1], spanW, 13);
            kit.terrace(-hw, -7.5, spanW, 15, { steps: 1, kind: 'hi', h: 0 });
            c.strokeStyle = ws.now === 'ruin' ? '#a49a80' : kit.env.water;
            c.lineWidth = 5.4;
            c.beginPath(); c.moveTo(-hw, 0); c.lineTo(hw, 0); c.stroke();
            const bays = M.max(3, M.round(spanW / [24,29,36,42][kit.design.pitch])), bay = spanW / bays;
            for (let i = 0; i <= bays; i++) {
                const x = -hw + bay * i;
                c.fillStyle = kit.pal.wallDark;
                c.fillRect(x - 2.4, 6.1, 4.8, 9);
                c.fillStyle = kit.pal.stoneHi;
                c.fillRect(x - 3.5, -9.5, 7, 3);
                if (i === bays) break;
                c.fillStyle = kit.pal.wall;
                c.beginPath(); c.moveTo(x, 7); c.lineTo(x + bay, 7); c.lineTo(x + bay, 14);
                c.quadraticCurveTo(x + bay / 2, 4, x, 14); c.closePath(); c.fill();
            }
            // 两端配水石池塔（落于两端干地上）
            const towerDist = hasNativeDem ? M.min(hw - 40, half * 0.55) : hw;
            kit.terrace(-towerDist - 26, -24, 38, 48, { steps: 2, h: 10 });
            c.fillStyle = ws.now === 'ruin' ? '#9e947e' : kit.env.pool; c.fillRect(-towerDist - 16, -14, 18, 28);
            moduleAt(kit,['scaleHouse','pumpHall','twinShed'][kit.design.form],-towerDist-7,-16);
            kit.terrace(towerDist - 12, -24, 38, 48, { steps: 2, h: 10 });
            c.fillStyle = ws.now === 'ruin' ? '#9e947e' : kit.env.pool; c.fillRect(towerDist - 2, -14, 18, 28);
            kit.popFrame();
            return;
        }

        if (proto === 'work-causeway') {
            const { heading, ends: [a,b] } = sg.causeway;
            const mid = (a+b)/2, span = b-a;
            const center = localToWorld(0,0,heading,mid,0);
            if (renderer) renderer._workAnchor = { id: ws.id, x: center[0], y: center[1], radius: span*.67, name:ws.name };
            kit.pushFrame(0,0,heading);
            const gap = M.min(50,span*.13);
            for (const [start,stop] of [[a,mid-gap],[mid+gap,b]]) {
                kit.terrace(start,-15,stop-start,30,{steps:1,kind:'stone',h:4});
                kit.road([start,0,stop,0],13,'paved',true);
            }
            if (!kit.city3d) kit.bridgeSpan(mid,0,2*gap+6,22,{covered:kit.design.form===1,towers:kit.design.form===2});
            // 堤头设在陆地，中央留出通航的水孔。
            for (const [u,side] of [[a,-1],[b,1]]) {
                kit.terrace(u-12,side*21-10,24,20,{steps:1,kind:'stone',h:3});
                kit.hall(u-9,side*21-7,18,14,{h:7,doubleEave:true});
            }
            kit.popFrame();
            return;
        }

        // 跨川大桥（work-bridge 及默认 crossing-span）：绑定 sk.siteGeo.bridge 真实河道交点与精测河宽
        const {bx, by, bang, rW, span, deck} = bridgeSite(sk, ws, cx, cy);
        if (renderer) renderer._workAnchor = { id: ws.id, x: bx, y: by, radius: M.max(160, span * 0.9), name: ws.name };

        kit.pushFrame(bx, by, bang);
        if (!hasNativeDem && (!sk.rivers || !sk.rivers.length)) {
            c.fillStyle = kit.env.bank; c.fillRect(-rW * 0.5 - 14, -edgeSpan, rW + 28, edgeSpan * 2);
            c.fillStyle = kit.env.water; c.fillRect(-rW * 0.5, -edgeSpan, rW, edgeSpan * 2);
            c.strokeStyle = kit.env.ripple; c.lineWidth = kit.inkW(0.8);
            for (let wy = -320; wy <= 320; wy += 62) {
                if (M.abs(wy) < 42) continue;
                c.beginPath(); c.moveTo(-rW * 0.25, wy); c.lineTo(rW * 0.25, wy); c.stroke();
            }
            drawBoat(c, -rW * 0.16, -155, 0);
            drawBoat(c, rW * 0.18, 170, 0);
        }
        if (!hasBackendRoads) {
            kit.road([-edgeSpan, 0, -span * 0.5 - 10, 0], 12, 'paved', true);
            kit.road([span * 0.5 + 10, 0, edgeSpan, 0], 12, 'paved', true);
        } else {
            // 仅补齐桥台接坡短段，无缝对接后端真实过桥路
            kit.road([-span * 0.5 - 26, 0, -span * 0.5 - 4, 0], 12, 'paved', false);
            kit.road([span * 0.5 + 4, 0, span * 0.5 + 26, 0], 12, 'paved', false);
        }
        if (!kit.city3d) kit.bridgeSpan(0, 0, span, deck, { towers: kit.design.form===0, covered:kit.design.form===1,
            bay: [25,32,38,44][kit.design.pitch] });
        const inn = yard(kit,span * 0.5 + 48, 30, 82, 60, 'north', [
            [0, 0], [18, 12], [-12, 24], [28, -96], [-span - 178, 30], [-span - 178, -96]
        ], { archetype: 'toll-inn' });
        if (inn) {
            const isSouth = inn.y > 0;
            kit.streetMouth(inn.x + inn.w * 0.35, isSouth ? inn.y - 22 : inn.y + inn.d - 2, inn.w * 0.30, 24, false);
        }
        if (!hasNativeDem) {
            for (let k = 0; k < 20; k++) {
                const sgn = k % 2 ? 1 : -1;
                kit.tryTree(sgn * (rW * 0.68 + 25 + kit.rng() * 140), (kit.rng() - 0.5) * 320, 4.2 + kit.rng() * 3.8, 3);
            }
        }
        kit.popFrame();
    }

    // ------------------------------------------------------------
    // 模式 3：frontier-fort（长城雄关 / 烽燧线 / 海防炮台 / 防波堤）
    // ------------------------------------------------------------
    // 局部 +Y 为临街面。建筑用本地原尺寸，院子深浅只改变空地与侧屋的位置。
    function frontierCourt(kit, sk, type, width, depth, lane, index) {
        const { modules } = G.TownCivicPrefabs, t = kit.tradition;
        const x = width / 2, y = depth / 2, form = (index + kit.design.form) % 3;
        const lot = kit.makeOBB(-x, -y, width, depth);
        const path = kit.makeOBB(-2.6, y, 5.2, lane);
        if (kit.occ.conflicts(path, 'road', .5) || kit.occ.conflicts(lot, 'building', 2)) return false;
        if (!isFieldRectSuitable(sk.siteGeo, sk, lot.cx, lot.cy, M.atan2(lot.sin,lot.cos),
                                 -x,-y,width,depth)) return false;
        kit.occ.forceAdd(lot,'building');
        kit.occ.forceAdd(path,'road');

        // 街市留出对开摊档之间的通道。民居按地块形状配偏屋，驿院由当地门楼进入。
        const market = type === 'market';
        const inn = type === 'toll-inn';
        const ware = type === 'warehouse' || type === 'coastal-depot';
        let main;
        if (market) main = ['scaleHouse','weighHouse','twinShed'][form];
        else if (inn) main = t[6];
        else if (ware) main = ['pierStore','twinShed','cargoBay'][form];
        else if (type==='courtyard-u') {
            main = {camp:'greatTent',hearth:'longhouse',court:'smallVault',garden:'smallVault',
                    water:'pileHall',terraces:'ridgeHall'}[t[2]] || (t[0]==='east'?'riverHall':'greatHall');
        } else main = ['relayCourt','timberHut','twinShed'][form];
        const back = -y + 2.5 + modules[main][1]/2;
        const paved = inn || market || ware;
        if (inn || type==='courtyard-u') {
            kit.courtyardEnclosure(1-x,1-y,width-2,depth-2,{wallW:1.45,doorRatio:7/(width-2),fillCourt:inn,h:.7});
        } else if (paved) {
            kit.terrace(-x,-y,width,depth,{steps:1,kind:'walk',h:.6,outline:false});
        }
        const start = back+modules[main][1]/2-1;
        kit.streetMouth(-2.6,start,5.2,y+lane-start);
        moduleAt(kit,main,0,back);
        if (inn) moduleAt(kit,t[4],0,y-5);
        for (const side of [-1,1]) {
            const wing = market ? 'marketAwning' : ware ? (side<0 ? 'countingRoom' : 'cargoBay') :
                         inn ? (side<0 ? t[5] : 'shed') :
                         type === 'village-cluster' ? 'house' : ['storey','shed','house'][form];
            const [w,d] = modules[wing];
            const u = side*(x-w/2-2.5), v = y-d/2-(inn ? 6 : 3);
            const garden = !paved && type!=='courtyard-u' && side === (index%2 ? 1 : -1);
            if (garden || v-d/2 < start+3 || M.abs(u)-w/2 < (inn ? 8.5 : 4)) {
                kit.treeRaw(side*(x-6),y-8,3.5);
                if (!inn) moduleAt(kit,'kiosk',side*7,y-6);
            } else {
                kit.pushFrame(u,v,M.PI);
                moduleAt(kit,wing,0,0);
                kit.popFrame();
                kit.streetMouth(side<0 ? u : 2.5,v-d/2-2.6,M.abs(u)-2.5,2.2,true);
            }
            if (x-modules[main][0]/2>8) kit.treeRaw(side*(x-4.5),back,3);
        }
        return true;
    }

    function passDistrict(kit, sk, street, arc) {
        const tbl = polylineLengthTable(street);
        const gate = nearestPointOnPolyline(street,0,0);
        const dir = M.sin(gate.ang)>0 ? 1 : -1;
        // 弧墙只在与关道实际相交处开门。按街道走向嵌入门楼，弯道两头都露出路面。
        for (let i=2;i<arc.length;i+=2) {
            const ax=arc[i-2], ay=arc[i-1], dx=arc[i]-ax, dy=arc[i+1]-ay;
            let hit=false;
            for (let j=2;j<street.length;j+=2) {
                const bx=street[j-2], by=street[j-1], ux=street[j]-bx, uy=street[j+1]-by;
                const det=dx*uy-dy*ux;
                if (M.abs(det)<1e-6) continue;
                const s=((bx-ax)*uy-(by-ay)*ux)/det, t=((bx-ax)*dy-(by-ay)*dx)/det;
                if (s<0 || s>1 || t<0 || t>1) continue;
                kit.pushFrame(ax+s*dx,ay+s*dy,M.atan2(-ux,uy));
                kit.archGate(0,0,24,10,{style:'auto'});
                kit.popFrame();
                hit=true;
                break;
            }
            if (hit) break;
        }
        kit.terrace(-25,-11,50,22,{steps:2,h:3});
        kit.streetMouth(-6,-11,12,22);
        kit.archGate(0,2,26,11,{style:'auto'});
        moduleAt(kit,kit.tradition[6],0,-2.5);
        for (const side of [-1,1]) {
            const x=side*19.5;
            kit.terrace(x-5,-6,10,12,{steps:1,h:2});
            if (kit.design.form===2) moduleAt(kit,'storey',x,0);
            else kit.pavilion(x,0,4.3,{h:10});
        }

        // 依道路里程安排驿舍、秤市和住户，入口沿法线接到真实道路，陡坡与水边留空。
        const roles = [
            ['toll-inn',56,46,68], ['market',48,40,84],
            ['village-cluster',38,34,139], ['courtyard-u',44,38,165]
        ];
        if (kit.design.form===2) roles.push(['warehouse',44,38,206]);
        const flip = kit.design.yard%2 ? -1 : 1;
        for (const [i,[type,width,depth,dist]] of roles.entries()) {
            const side = (i%2 ? -1 : 1)*flip;
            for (const delta of [0,16,-12,30]) {
                const d = gate.distAlong+dir*(dist+kit.design.pitch*3+delta);
                if (d<width/2 || d>tbl.total-width/2) continue;
                const p = samplePolylineAt(street,tbl,d);
                const lane = 13+(kit.design.yard+i)%3*3;
                kit.pushFrame(p.x,p.y,p.ang+(side===dir ? 0 : M.PI));
                kit.pushFrame(0,-lane-depth/2);
                const placed = frontierCourt(kit,sk,type,width,depth,lane-4,i);
                kit.popFrame();
                kit.popFrame();
                if (placed) break;
            }
        }
    }

    function breakwaterSite(sk,cx,cy,angle,design) {
        const sg = sk.siteGeo;
        const {form,pitch} = design;
        const coast = sg?.coast && sg.n && sg.elev && sg.land;
        const land = (x,y) => sampleSiteGeo(sg,...localToWorld(cx,cy,angle,x,y)).land;
        // 在两侧分别找岸线，堤根入岸；仓房按实测岸形逐间退让。
        function shoreAt(x) {
            if (!coast) return -24;
            for (let depth=0; depth<=120; depth+=4) {
                for (const y of [depth,-depth])
                    if (land(x,y)>=0 && land(x,y+4)<0) return y;
            }
            return null;
        }
        const gap = 32+pitch*4;
        const reach = 135+pitch*6;
        const arms = [];
        for (const side of [-1,1]) {
            const width = [156,134,112,90,68,50].find(w=>shoreAt(side*w)!==null);
            if (!width) continue;
            const x = side*width, y = shoreAt(x)-7;
            // 圆弧双堤、错口折堤、对向直角堤。灯塔落在对应的堤头。
            const tipX = side*gap, tipY = reach - (form===1 && side<0 ? 49 : 0);
            arms.push({side,x,y,tipX,tipY});
        }
        return {arms,shoreAt,coast,land};
    }

    function drawBreakwater(c,kit,sk,cx,cy,angle) {
        const sg=sk.siteGeo, {form}=kit.design;
        const {arms,shoreAt,coast,land} = breakwaterSite(sk,cx,cy,angle,kit.design);
        // 栈桥只在连续水面伸出。岸上短街顺着仓前退线串起货场和两翼库房。
        const bank = shoreAt(0);
        function clearLane(x0,y0,x1,y1) {
            const n=M.ceil(M.hypot(x1-x0,y1-y0)/4);
            for (let j=0;j<=n;j++) {
                const t=j/n;
                if (kit.occ.conflicts(kit.makeCircle(x0+(x1-x0)*t,y0+(y1-y0)*t,2.6),'road',0)) return false;
            }
            return true;
        }
        if (bank!==null && clearLane(0,bank-45,0,bank-8)) {
            kit.pushFrame(0,bank-73);
            const depot=frontierCourt(kit,sk,'coastal-depot',46,38,9,form);
            kit.popFrame();
            if (depot) kit.road([0,bank-45,0,bank-6],5,'paved',true);
            const wet = !coast || [-4,0,4].every(x=>[8,14,20,26,32].every(y=>land(x,bank+y)<0));
            if (wet) {
                c.fillStyle='#75583c';
                c.fillRect(-4,bank-8,8,40);
                c.fillStyle='#caac7e';
                for (let y=-7;y<32;y+=2) c.fillRect(-3.4,bank+y,6.8,1.6);
                c.fillStyle='#513623';
                for (let y=0;y<=30;y+=6) for(const side of [-1,1]) c.fillRect(side*3.6-1,bank+y,2,2);
            }
        }
        for (const side of [-1,1]) {
            let prev = bank===null ? null : [0,bank-8];
            for (let i=0;i<2+form;i++) {
                const x=side*(22+i*31), y=shoreAt(x);
                if (y===null) continue;
                for (const back of [24,36,48]) {
                    const top=y-back-11;
                    if (prev && !clearLane(...prev,x,y-8)) break;
                    if (!isFieldRectSuitable(sg,sk,cx,cy,angle,x-13,top,26,22) ||
                        !kit.occ.tryAdd(kit.makeOBB(x-13,top,26,22),'building',1,false)) continue;
                    if (prev) kit.road([...prev,x,y-8],4.5,'paved',true);
                    prev=[x,y-8];
                    kit.terrace(x-13,top,26,22,{steps:1,kind:'stone',h:2});
                    kit.streetMouth(x-2,top+14,4,y-9-top-14);
                    moduleAt(kit,['pierStore','twinShed','scaleHouse','cargoBay'][(i+(side>0?form:0))%4],x,top+11);
                    break;
                }
            }
            if (kit.city3d) continue;
            const arm = arms.find(a=>a.side===side);
            if (!arm) continue;
            const {x,y,tipX,tipY} = arm;
            for (const [color,thick] of [[kit.pal.wallDark,16],[kit.pal.wall,11]]) {
                c.strokeStyle=color; c.lineWidth=thick; c.lineJoin=c.lineCap='round';
                c.beginPath(); c.moveTo(x,y);
                if (form===0) c.quadraticCurveTo(x,tipY,tipX,tipY);
                else {
                    c.lineTo(x,form===1 ? y+(tipY-y)*.52 : tipY);
                    c.lineTo(tipX,tipY);
                }
                c.stroke();
            }
            kit.tower(tipX,tipY,10,{tiers:3,beacon:true,h:34});
        }
        for (const boat of [[-33,44,.4],[38,50,-.35],[5,96,.1]]) {
            if (!coast || land(boat[0],boat[1]) < -16) drawBoat(c,...boat);
        }
    }

    function inLocalFrame(points, x, y, angle) {
        const out = [];
        for (let i=0;i<points.length;i+=2)
            out.push(...localToWorld(0,0,-angle,points[i]-x,points[i+1]-y));
        return out;
    }

    function ridgeLodge(kit,sk) {
        for (const side of [1,-1]) {
            kit.pushFrame(0,side*46,side>0 ? M.PI : 0);
            const ok=frontierCourt(kit,sk,'toll-inn',48,42,10,0);
            kit.popFrame();
            if (ok) break;
        }
    }

    function drawFrontierFort(c, kit, sk, ws, cx, cy, half, renderer) {
        const sg = sk.siteGeo || null;
        const hasNativeDem = !!(sk.terrainImage && sk.terrainImage.w > 0);
        const hasBackendRoads = !!(sk.roads && sk.roads.length > 0);
        const ang = ws.heading ?? 0;
        const proto = ws.proto;
        const edgeSpan = half * 1.48;
        const passRoad = [-24,-edgeSpan,-6,-80,0,0,10,95,36,edgeSpan];
        const { traditions } = G.TownCivicPrefabs;
        kit.tradition = traditions[sk.params?.tradition] || traditions[sk.axes?.culture] || traditions.west;

        if (proto === 'work-beacon-line') {
            const ridgePts = sg && polyToArray(sg.ridgePts);
            if (ridgePts) {
                // 沿真实山脊线从画布一端贯通到另一端排布等距烽燧与巡逻山径
                const tbl = polylineLengthTable(ridgePts);
                kit.road(ridgePts, 4.2, 'trail', true, false);
                const count = M.max(5, M.min(9, M.round(tbl.total / [205,240,275,310][kit.design.pitch])));
                const midIdx = (count / 2) | 0;
                let anchorPt = null;
                for (let k = 0; k < count; k++) {
                    const frac = (k + 0.5) / count;
                    const sp = samplePolylineAt(ridgePts, tbl, tbl.total * frac);
                    const isMain = k === midIdx;
                    const r = isMain ? 16 : 11;
                    if (isMain) {
                        anchorPt = sp;
                        kit.pushFrame(sp.x, sp.y, sp.ang);
                        ridgeLodge(kit,sk);
                        kit.popFrame();
                    }
                    kit.terrace(sp.x - r, sp.y - r, r * 2, r * 2, { steps: 2, h: 12 });
                    if(kit.design.form===0 || isMain) kit.monolith(sp.x, sp.y, r * 0.55, 18, 'beacon');
                    else kit.tower(sp.x,sp.y,r*.58,{tiers:kit.design.form+1,oct:kit.design.form===2,beacon:true});
                    if (ws.now === 'active' && isMain && !kit.city3d) {
                        const grad = c.createRadialGradient(sp.x + 14, sp.y - 14, 2, sp.x + 26, sp.y - 26, 28);
                        grad.addColorStop(0, 'rgba(235,230,218,.62)');
                        grad.addColorStop(1, 'rgba(235,230,218,0)');
                        c.fillStyle = grad; c.beginPath(); c.arc(sp.x + 20, sp.y - 20, 28, 0, TAU); c.fill();
                    }
                }
                if (renderer && anchorPt) renderer._workAnchor = { id: ws.id, x: anchorPt.x, y: anchorPt.y, radius: 240, name: ws.name };
                return;
            }

            // 离线无 ridgePts 兜底：贯通画布全宽
            kit.pushFrame(cx, cy, ang);
            const pts = [];
            const nB = 5, stepX = M.max(185, (edgeSpan * 1.6) / nB);
            for (let k = -2; k <= 2; k++) {
                pts.push(k * stepX, M.sin(k * 1.1 + (kit.rng() * 0.2)) * 42);
            }
            kit.road([-edgeSpan, pts[1], ...pts, edgeSpan, pts[pts.length - 1]], 4.2, 'trail', true, false);
            for (let i = 0; i < pts.length; i += 2) {
                const bx = pts[i], by = pts[i + 1], isMain = i === 4;
                const r = isMain ? 16 : 11;
                if (isMain) {
                    kit.pushFrame(bx,by);
                    ridgeLodge(kit,sk);
                    kit.popFrame();
                }
                kit.terrace(bx - r, by - r, r * 2, r * 2, { steps: 2, h: 12 });
                kit.monolith(bx, by, r * 0.55, 18, 'beacon');
                if (ws.now === 'active' && isMain) {
                    const grad = c.createRadialGradient(bx + 14, by - 14, 2, bx + 26, by - 26, 26);
                    grad.addColorStop(0, 'rgba(235,230,218,.62)');
                    grad.addColorStop(1, 'rgba(235,230,218,0)');
                    c.fillStyle = grad; c.beginPath(); c.arc(bx + 20, by - 20, 26, 0, TAU); c.fill();
                }
            }
            kit.popFrame();
            return;
        }

        if (proto === 'work-coast-defense' || proto === 'work-breakwater') {
            let coX = cx, coY = cy, coAng = ang;
            if (sg && sg.coast && Number.isFinite(sg.coast.x)) {
                coX = sg.coast.x;
                coY = sg.coast.y;
                coAng = Number.isFinite(sg.coast.heading) ? sg.coast.heading : ang;
                // 若外海法向在负 Y 侧（seaSide < 0），将画布翻转 180° 使外海固定在正 Y 侧对齐防波堤/海防体系
                if (sg.coast.seaSide && sg.coast.seaSide < 0) coAng += M.PI;
            }
            if (proto === 'work-coast-defense' && sg?.landward) {
                coX = sg.landward.x; coY = sg.landward.y; coAng = sg.landward.heading;
            }
            if (renderer) renderer._workAnchor = { id: ws.id, x: coX, y: coY, radius: proto === 'work-coast-defense' ? 276 : 220, name: ws.name };

            kit.pushFrame(coX, coY, coAng);

            // 仅在无原生 DEM 海洋的离线展厅才补绘简化蓝海；真机完全保留 shapeLand 的真实蜿蜒海岸线与碎浪！
            if (!hasNativeDem) {
                const seaY = proto === 'work-breakwater' ? -10 : 104;
                c.fillStyle = kit.env.water;
                c.beginPath();
                c.moveTo(-edgeSpan, seaY); c.quadraticCurveTo(0, seaY - 38, edgeSpan, seaY + 12);
                c.lineTo(edgeSpan, edgeSpan); c.lineTo(-edgeSpan, edgeSpan); c.closePath(); c.fill();
                c.strokeStyle = kit.env.bank; c.lineWidth = 14;
                c.beginPath(); c.moveTo(-edgeSpan, seaY); c.quadraticCurveTo(0, seaY - 38, edgeSpan, seaY + 12); c.stroke();
                c.strokeStyle = 'rgba(240,250,252,.62)'; c.lineWidth = 1.4; c.setLineDash([10, 8]);
                c.beginPath(); c.moveTo(-edgeSpan, seaY + 26); c.quadraticCurveTo(0, seaY - 10, edgeSpan, seaY + 38); c.stroke();
                c.setLineDash([]);
            }

            if (proto === 'work-breakwater') {
                drawBreakwater(c,kit,sk,coX,coY,coAng);
            } else {
                const r = 72, pts = [5,6,8][kit.design.form];
                const drawStar = (radOut, radIn, ox, oy) => {
                    c.beginPath();
                    for (let k = 0; k < pts * 2; k++) {
                        const a = k / (pts * 2) * TAU - M.PI * 0.5, rr = k % 2 ? radIn : radOut;
                        k ? c.lineTo(ox + M.cos(a) * rr, oy + M.sin(a) * rr) : c.moveTo(ox + M.cos(a) * rr, oy + M.sin(a) * rr);
                    }
                    c.closePath();
                };
                const sh = G.TownPrefabKit.worldShadowInLocal(coAng, 12);
                c.fillStyle = kit.env.shadow; drawStar(r, r * 0.62, sh[0], sh[1]); c.fill();
                drawStar(r, r * 0.62, 0, 0); c.fillStyle = kit.pal.wall; c.fill();
                c.strokeStyle = kit.pal.ink; c.lineWidth = kit.inkW(1.2); c.stroke();
                drawStar(r * 0.72, r * 0.45, 0, 0); c.fillStyle = kit.pal.stone; c.fill(); c.stroke();
                kit.terrace(-26,-24,52,48,{steps:2,h:2});
                for (const path of sg?.landward?.paths || []) kit.wallPolyline(path, 8.5, { crenels:true, crenelSide:1 });
                kit.road([0,-22,0,-73],9,'paved',false);
                kit.streetMouth(-3,-24,6,34);
                kit.archGate(0,-49,20,9,{style:'auto'});
                kit.pushFrame(0,0,M.PI);
                moduleAt(kit,kit.tradition[4],0,20);
                moduleAt(kit,kit.tradition[6],0,-15);
                for (const side of [-1,1]) {
                    const wing = side<0 ? ['countingRoom','storey','timberHut'] : ['lodge',kit.tradition[5],'library'];
                    moduleAt(kit,wing[kit.design.form],side*19,4);
                    kit.treeRaw(side*10,1,3.4);
                    kit.treeRaw(side*19,-14,3.1);
                }
                kit.popFrame();
                const shore = sg?.landward;
                for (const [i,{a,b,w,d,type}] of (shore?.lots || []).entries()) {
                    // 工程街坊和街道共用岸线坐标，沿院落中轴寻找面前街段的实际边界。
                    const [gx,gy] = kit.toWorld(a,b-d/2);
                    let lane = Infinity;
                    for (const r of sk.roads) {
                        const p = nearestPointOnPolyline(r.pts,gx,gy);
                        const [u,v] = localToWorld(0,0,-coAng,p.x-gx,p.y-gy);
                        if (M.abs(u)<1 && v<0) lane = M.min(lane,-v-r.w*.36);
                    }
                    if (lane<1 || lane>22) continue;
                    kit.pushFrame(a,b,M.PI);
                    frontierCourt(kit,sk,type,w,d,lane,i);
                    kit.popFrame();
                }
                if (shore?.pier) {
                    const {a,b} = shore.pier;
                    kit.queue(2, () => {
                        c.save();
                        c.translate(a,b);
                        c.fillStyle='rgba(35,47,40,.4)';
                        c.fillRect(-4,1,13,68);
                        c.fillRect(-19,59,43,11);
                        c.fillStyle='#775538';
                        c.fillRect(-6,-3,12,64);
                        c.fillRect(-22,56,44,12);
                        c.fillStyle='#c59d6c';
                        for (let i=-2;i<56;i+=2) c.fillRect(-5,i,10,1.7);
                        for (let i=-21;i<21;i+=2) c.fillRect(i,57,1.7,10);
                        for (const side of [-1,1]) {
                            c.fillStyle='#543821';
                            for (let i=0;i<=56;i+=8) c.fillRect(side*5.5-1,i-1,2,2);
                        }
                        for (const boat of shore.pier.boats) drawBoat(c,...boat);
                        c.restore();
                    });
                }
            }
            kit.popFrame();
            return;
        }

        // --------------------------------------------------------
        // 万里长城（work-great-wall）：100% 沿真实山脊线 sk.siteGeo.ridgePts 修筑并贯通画布边界！
        // --------------------------------------------------------
        const ridgePts = sg && polyToArray(sg.ridgePts);
        if (ridgePts) {
            const tbl = polylineLengthTable(ridgePts);
            // 确定真实垭口雄关坐标与切线角
            let px, py, pang, passDist;
            if (sg.passPos && Number.isFinite(sg.passPos[0]) && Number.isFinite(sg.passPos[1])) {
                px = sg.passPos[0]; py = sg.passPos[1];
                const near = nearestPointOnPolyline(ridgePts, px, py);
                pang = Number.isFinite(sg.passPos[2]) ? sg.passPos[2] : near.ang;
                passDist = near.distAlong;
            } else {
                const near = nearestPointOnPolyline(ridgePts, cx, cy);
                px = near.x; py = near.y; pang = near.ang; passDist = near.distAlong;
            }

            if (renderer) renderer._workAnchor = { id: ws.id, x: px, y: py, radius: 220, name: ws.name };

            // 自动判断哪一侧是关内缓坡（取高程更低、更开阔平坦的一侧置大营，另一侧朝关外建瓮城）
            const [pPlusX, pPlusY] = localToWorld(px, py, pang, 0, 110);
            const [pMinusX, pMinusY] = localToWorld(px, py, pang, 0, -110);
            const gPlus = sampleSiteGeo(sg, pPlusX, pPlusY);
            const gMinus = sampleSiteGeo(sg, pMinusX, pMinusY);
            const scorePlus = gPlus ? (gPlus.land <= 2 ? 999 : gPlus.slope * 120 + gPlus.elev * 0.25) : 0;
            const scoreMinus = gMinus ? (gMinus.land <= 2 ? 999 : gMinus.slope * 120 + gMinus.elev * 0.25) : 0;
            // 若负 Y 侧更平缓，旋转 180° 令关内固定在正 Y 侧、关外（瓮城/垛口）固定在负 Y 侧
            const gateAng = scoreMinus < scorePlus ? pang + M.PI : pang;
            const crenelSide = scoreMinus < scorePlus ? 1 : -1;

            // 若后端未生成真实穿关大道（极少兜底），才沿关口法向铺贯通边界关道；真机已有 sk.roads 时绝不重复画第二条！
            if (!hasBackendRoads) {
                kit.pushFrame(px, py, gateAng);
                kit.road(passRoad,10.5,'paved',true);
                kit.popFrame();
            }

            // 1. 沿着真实山脊折线贯通画布全幅修筑万里长城！
            kit.wallPolyline(ridgePts, 12, { crenels: true, crenelSide, register: true });

            // 1b. 长城跨原生溪流处自动增设券洞水门（让溪水从拱门合理穿城，不再实墙硬压溪流！）
            const wallCreeks = (sk && sk.creeks) || [];
            if (wallCreeks.length) {
                for (let i = 2; i < ridgePts.length; i += 2) {
                    const ax = ridgePts[i - 2], ay = ridgePts[i - 1], bx = ridgePts[i], by = ridgePts[i + 1];
                    const dx = bx - ax, dy = by - ay;
                    for (const cr of wallCreeks) {
                        for (let j = 3; j < cr.length; j += 3) {
                            const cx0 = cr[j - 3], cy0 = cr[j - 2], cx1 = cr[j], cy1 = cr[j + 1];
                            const denom = dx * (cy1 - cy0) - dy * (cx1 - cx0);
                            if (M.abs(denom) < 1e-6) continue;
                            const t = ((cx0 - ax) * (cy1 - cy0) - (cy0 - ay) * (cx1 - cx0)) / denom;
                            const u = ((cx0 - ax) * dy - (cy0 - ay) * dx) / denom;
                            if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
                                const ix = ax + dx * t, iy = ay + dy * t;
                                if (M.hypot(ix - px, iy - py) < 30) continue;
                                const wang = M.atan2(dy, dx);
                                kit.pushFrame(ix, iy, wang);
                                c.fillStyle = kit.env.waterDeep;
                                c.fillRect(-7, -7, 14, 14);
                                c.fillStyle = kit.pal.wallDark;
                                c.fillRect(-9, -7.5, 3.2, 15);
                                c.fillRect(5.8, -7.5, 3.2, 15);
                                c.strokeStyle = kit.pal.stoneHi; c.lineWidth = kit.inkW(1.2);
                                c.strokeRect(-7, -6.5, 14, 13);
                                kit.popFrame();
                            }
                        }
                    }
                }
            }

            // 2. 沿真实山脊弧长按本段间距布置紧贴城墙的敌台（避开雄关 82m 范围与画布极边缘）
            const towerStep = [145,165,185,205][kit.design.pitch];
            for (let d = 90; d < tbl.total - 90; d += towerStep) {
                if (M.abs(d - passDist) < 82) continue;
                const sp = samplePolylineAt(ridgePts, tbl, d);
                kit.pushFrame(sp.x, sp.y, sp.ang);
                kit.bastion(0, crenelSide * 2, 22, 18, { gatePass: false });
                kit.popFrame();
            }

            // 3. 瓮城弧墙精确锚定到真实山脊城墙 ridgePts 上位于雄关左右 ±40m 的两点 pL/pR（零错位、零悬空豁口！）
            const pL = samplePolylineAt(ridgePts, tbl, M.max(12, passDist - 40));
            const pR = samplePolylineAt(ridgePts, tbl, M.min(tbl.total - 12, passDist + 40));
            const chordDx = pR.x - pL.x, chordDy = pR.y - pL.y;
            const chordL = M.max(40, M.hypot(chordDx, chordDy));
            const midX = (pL.x + pR.x) * 0.5, midY = (pL.y + pR.y) * 0.5;
            const ux = chordDx / chordL, uy = chordDy / chordL;
            // 关外法向量（由 gateAng 的局部 -Y 指向关外确定符号）
            const outNx0 = M.sin(gateAng), outNy0 = -M.cos(gateAng);
            let bNx = -uy, bNy = ux;
            if (bNx * outNx0 + bNy * outNy0 < 0) { bNx = -bNx; bNy = -bNy; }
            const barbWorld = [];
            for (let k = 0; k <= 14; k++) {
                const a = (k / 14) * M.PI;
                const along = -M.cos(a) * (chordL * 0.5);
                const outD = M.sin(a) * 34;
                barbWorld.push(midX + ux * along + bNx * outD, midY + uy * along + bNy * outD);
            }
            kit.wallPolyline(barbWorld, 8.5, { crenels: true, crenelSide: -1, register: true });

            const street = sg.corridorPts ? inLocalFrame(sg.corridorPts,px,py,gateAng) : passRoad;
            kit.pushFrame(px,py,gateAng);
            passDistrict(kit,sk,street,inLocalFrame(barbWorld,px,py,gateAng));
            kit.popFrame();
            return;
        }

        // 离线展厅无 ridgePts 兜底：彻底取消 720m 上限，沿 edgeSpan 贯通画布全宽！
        kit.pushFrame(cx, cy, ang);
        const ridgeY = (x) => M.sin(x * 0.0045) * 48;
        const pts = [];
        for (let x = -edgeSpan; x <= edgeSpan; x += 28) pts.push(x, ridgeY(x));
        if (!hasBackendRoads) {
            kit.road(passRoad,10.5,'paved',true);
        }
        kit.wallPolyline(pts, 12, { crenels: true, crenelSide: -1, register: true });
        for (let x = -M.floor((edgeSpan - 80) / 145) * 145; x <= edgeSpan - 80; x += 145) {
            if (M.abs(x) < 75) continue;
            const y = ridgeY(x), a = M.atan2(ridgeY(x + 10) - ridgeY(x - 10), 20);
            kit.pushFrame(x, y, a);
            kit.bastion(0, -2, 22, 18, { gatePass: false });
            kit.popFrame();
        }
        const a0 = M.atan2(ridgeY(10) - ridgeY(-10), 20);
        kit.pushFrame(0, 0, a0);
        const barb = [];
        for (let k = 0; k <= 12; k++) { const a = M.PI + k / 12 * M.PI; barb.push(M.cos(a) * 42, M.sin(a) * 34 - 6); }
        kit.wallPolyline(barb, 8, { crenels: true, crenelSide: -1, register: true });
        passDistrict(kit,sk,inLocalFrame(passRoad,0,0,a0),barb);
        kit.popFrame();
        kit.popFrame();
    }

    // ------------------------------------------------------------
    // 模式 4：agri-hydraulic（坎儿井 / 梯田 / 灌区 / 圩田 / 堤防 / 海塘 / 排沼 / 屯田）
    // ------------------------------------------------------------
    // 农舍留出贯穿南门的晒场。屋舍与仓棚沿地块边缘组合，采用当地屋面与残损状态。
    function farmsteadHouses(form, cottage) {
        if(form===0) {
            cottage(-.18,-.29,.50,.25,.035);
            cottage(.30,-.16,.21,.49,-.065);
            cottage(-.31,.12,.22,.44,-.055);
            cottage(.28,.3,.27,.19,.04);
        } else {
            cottage(-.23,-.32,.40,.23,-.055);
            cottage(.23,-.28,.35,.27,.07);
            cottage(.32,.14,.21,.38,-.025);
            cottage(-.31,.15,.22,.47,.075);
            if(form===1)cottage(.27,.39,.24,.14,.035);
        }
    }
    function fieldHall(ws,district,design) {
        const fieldHalls = ws.proto==='work-tuntian' ? ['watchLodge','relayCourt','twinShed']
            : district.terrace ? ['scaleHouse','twinShed','relayCourt'] : ['pumpHall','pierStore','scaleHouse'];
        return fieldHalls[design.form];
    }

    function drawFarmstead(c,kit,w,d,old) {
        const form=M.floor(w+d)%3;
        const cottage=(x,y,a,b,angle)=>{
            kit.pushFrame(x*w,y*d,angle);
            if(kit.px>2.5&&!old) {
                c.strokeStyle='rgba(61,40,26,.65)';c.lineWidth=M.min(5,kit.px*.48);
                c.strokeRect(-a*w/2,-b*d/2,a*w,b*d);
            }
            kit.hall(-a*w/2,-b*d/2,a*w,b*d,{h:8,isHall:false});
            kit.popFrame();
        };
        c.fillStyle=old?'rgba(168,146,101,.6)':'#cdb282';
        c.beginPath();
        c.moveTo(-w*.43,-d*.46);c.lineTo(w*.4,-d*.42);c.lineTo(w*.46,0);
        c.lineTo(w*.35,d*.4);c.lineTo(w*.09,d*.38);c.lineTo(2,d*.52);
        c.lineTo(-2,d*.52);c.lineTo(-w*.12,d*.39);c.lineTo(-w*.42,d*.34);
        c.closePath();c.fill();
        c.fillStyle=old?'#aa9973':'#dfca9b';
        c.fillRect(-w*.15,-d*.11,w*.30,d*.36);
        if (!kit.city3d) farmsteadHouses(form, cottage);
        if(kit.city3d && !old) {
            kit.detail('well',-.07*w,.045*d,3.1);
            for(const x of [-.31,-.22])kit.detail('hay',x*w,.444*d,M.min(w,d)*.049);
        }
        if(!kit.city3d&&!old&&kit.px<2.5) {
            moduleAt(kit,'well',-.07*w,.045*d);
            // 场院边的晾谷席和炊棚旁的草垛。
            c.fillStyle='#bf8d48';
            for(let j=0;j<3;j++)c.fillRect(w*.027,d*(j*.082-.071),w*.105,d*.065);
            for(const x of [-.31,-.22]) {
                const r=M.min(w,d)*.049;
                c.fillStyle='#a6753e';c.beginPath();c.arc(x*w,.444*d,r,0,TAU);c.fill();
                c.fillStyle='#edd187';c.beginPath();c.arc(x*w-.1*r,.444*d-.17*r,r*.8,0,TAU);c.fill();
            }
        }
        const crown=M.min(w,d)*.067;
        kit.treeRaw(-.404*w,-.08*d,crown);
        kit.treeRaw(-.355*w,-.093*d,crown*.76);
        kit.treeRaw(.421*w,form===0?.162*d:-.075*d,crown*.8);
    }
    function drawFieldDistrict(c,kit,ws,district,renderer) {
        const {shafts,origin,angle,focus,radius} = district;
        let channels=district.channels, yards=district.yards;
        if(district.tracks && kit.px<8) {
            const frame=c.getTransform(), x=-frame.e/frame.a, y=-frame.f/frame.d;
            const r=x+c.canvas.width/frame.a, b=y+c.canvas.height/frame.d;
            channels=channels.filter(({pts:[ax,ay,bx,by]})=>M.max(ax,bx)>x-10&&M.min(ax,bx)<r+10&&M.max(ay,by)>y-10&&M.min(ay,by)<b+10);
            if(ws.now==='active')yards=yards.filter(p=>p.cx>x-90 && p.cx<r+90 && p.cy>y-90 && p.cy<b+90);
        }
        const old = ['abandoned','ruin','breach'].includes(ws.now);
        c.save(); c.lineJoin='round'; c.lineCap='round';
        const trace=(ch,w)=>{
            const [ax,ay,bx,by]=ch.pts;c.lineWidth=w;c.beginPath();c.moveTo(ax,ay);c.lineTo(bx,by);c.stroke();
        };
        if (!kit.city3d) {
        c.strokeStyle=district.polder?'#a99a69':'#b9ac83';
        for(const ch of channels)if(!ch.openEnd)trace(ch,ch.width+(district.polder?9:3.8));
        c.strokeStyle=old?'#989782':'#5c92a0';
        for(const ch of channels)trace(ch,ch.width);
        c.strokeStyle='#acced0';
        if(!old)for(const ch of channels)if(ch.width>5)trace(ch,1);
        if(shafts.length){
            c.strokeStyle='#8a8068';c.lineWidth=1.5;c.setLineDash([5,6]);c.beginPath();
            shafts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke();c.setLineDash([]);
            shafts.forEach(([x,y],i)=>{
                const r=i===0?11:6.3;c.fillStyle='#c3af87';c.strokeStyle='#827157';c.lineWidth=1.2;
                c.beginPath();c.ellipse(x,y,r,r*.89,angle,0,TAU);c.fill();c.stroke();
                c.fillStyle=old&&i%3?'#9c8e70':'#554d40';c.beginPath();c.arc(x,y,r*.46,0,TAU);c.fill();
            });
        }
        }
        if (district.terrace) {
            c.strokeStyle=old?'#a29469':'#dbcb9c'; c.lineWidth=3.2;
            for (const [ax,ay,bx,by,cx,cy] of district.lanes) {
                c.beginPath(); c.moveTo(ax,ay); c.quadraticCurveTo(bx,by,cx,cy); c.stroke();
            }
        }
        if(district.tracks) {
            // 干渠岸边的土路、宅前短巷与跨支渠的小板桥分层绘制。
            const lines=(segments,edge,inner,w,border)=>{
                c.beginPath();
                for(const [x,y,u,v] of segments){c.moveTo(x,y);c.lineTo(u,v);}
                c.strokeStyle=edge;c.lineWidth=w+border*2;c.stroke();
                c.strokeStyle=inner;c.lineWidth=w;c.stroke();
            };
            const lane=M.max(3.5,M.min(8.5,kit.px*.58));
            lines(district.tracks,'rgba(105,81,47,.57)',old?'#aba37b':'#e1c994',lane,1.25);
            if(!kit.city3d && kit.px<4) {
                c.lineCap='butt';
                lines(district.spans,'#73553b',old?'#978567':'#d8b882',4.7,1.1);
                c.lineCap='round';
            }
        }
        for (const {cx,cy,w,d,angle:bearing,service,door} of yards) {
            kit.pushFrame(cx,cy,bearing);
            if(district.tracks) {
                if(service==='village-cluster')drawFarmstead(c,kit,w,d,old);
                else kit.placeCourtyardSafe(-w/2,-d/2,w,d,door,[[0,0]],{archetype:service});
            } else yard(kit,-w/2,-d/2,w,d,door,[[0,0]],{archetype:service});
            kit.popFrame();
        }
        kit.pushFrame(...origin,angle);
        if (!kit.city3d) {
            kit.terrace(-22,-16,44,32,{steps:2,kind:'hi',h:2});
            c.fillStyle=old?'#a19a7c':'#699dab';c.fillRect(-17,-11,34,22);
            c.strokeStyle='#766b55';c.lineWidth=2;c.strokeRect(-17,-11,34,22);
            moduleAt(kit,fieldHall(ws,district,kit.design),0,-12);
        }
        kit.popFrame();c.restore();
        if(renderer)renderer._workAnchor={id:ws.id,x:focus[0],y:focus[1],radius};
    }
    // 取实测岸线上距工址最近的一条，转换为堤身的局部坐标。
    function bankPath(sk, x, y, heading) {
        let nearest = Infinity, shore;
        for (const line of sk.shoreLines) {
            if (line.d !== 0 || line.pts.length < 6) continue;
            for (let i = 0; i < line.pts.length; i += 2) {
                const d = M.hypot(line.pts[i]-x, line.pts[i+1]-y);
                if (d < nearest) { nearest = d; shore = line; }
            }
        }
        if (!shore) return null;
        const cs = M.cos(heading), sn = M.sin(heading), path = [];
        for (let i = 0; i < shore.pts.length; i += 2) {
            const u = shore.pts[i]-x, v = shore.pts[i+1]-y;
            path.push(u*cs+v*sn, v*cs-u*sn);
        }
        if (shore.closed) path.push(path[0], path[1]);
        return path;
    }

    function drawAgriHydraulic(c, kit, sk, ws, cx, cy, half, renderer) {
        const sg = sk.siteGeo || null;
        const hasNativeDem = !!(sk.terrainImage && sk.terrainImage.w > 0);
        const hasBackendRoads = !!(sk.roads && sk.roads.length > 0);
        const ang = ws.heading ?? 0;
        const proto = ws.proto;
        const ruined = ws.now === 'ruin' || ws.now === 'abandoned';
        const breached = ws.now === 'breach';
        const edgeSpan = half * 1.48;

        if (sg?.fieldDistrict) return drawFieldDistrict(c,kit,ws,sg.fieldDistrict,renderer);

        if (proto === 'work-qanat') {
            // 坎儿井：严格顺真实下坡轴（sk.siteGeo.qanat: 高坡 x0,y0 -> 山脚绿洲涝坝 oasisX,oasisY），
            // 绿洲田块逐块经真实地形坡度+干地检验，绝不硬贴压过水沟与陡崖！
            let ox = cx, oy = cy, qAng = ang, shaftLen = 380;
            if (sg && sg.qanat && Number.isFinite(sg.qanat.x0) && Number.isFinite(sg.qanat.x1)) {
                const q = sg.qanat;
                ox = Number.isFinite(q.oasisX) ? q.oasisX : q.x1;
                oy = Number.isFinite(q.oasisY) ? q.oasisY : q.y1;
                qAng = Number.isFinite(q.heading) ? q.heading : M.atan2(q.y1 - q.y0, q.x1 - q.x0);
                shaftLen = M.max(240, M.min(half * 0.82, M.hypot(q.x1 - q.x0, q.y1 - q.y0)));
            }
            if (renderer) renderer._workAnchor = { id: ws.id, x: ox, y: oy, radius: 240, name: ws.name };

            kit.pushFrame(ox, oy, qAng);

            // 绿洲农田：围绕正 X（下坡绿洲平缓区）辐射铺排，每块田先查真实地形干地（含避让原生小溪）与坡度再绘制
            const fieldCandidates = [
                [46, -98, 114, 72], [174, -92, 122, 76], [308, -78, 108, 72],
                [52, 22, 118, 76],  [182, 28, 128, 82],  [322, 36, 112, 82],
                [74, 112, 132, 86], [218, 124, 136, 88], [94, -184, 124, 72]
            ];
            const drawnFields = [];
            for (const [fx, fy, fw, fd] of fieldCandidates) {
                if (!isFieldRectSuitable(sg, sk, ox, oy, qAng, fx, fy, fw, fd, 0.38)) continue;
                if (kit.occ && kit.occ.conflicts(kit.makeOBB(fx, fy, fw, fd), 'building', 2, false)) continue;
                drawnFields.push([fx, fy, fw, fd]);
                c.fillStyle = ruined ? 'rgba(176,162,114,.52)' : 'rgba(138,162,92,.68)';
                c.fillRect(fx, fy, fw, fd);
                c.strokeStyle = 'rgba(92,108,58,.55)'; c.lineWidth = kit.inkW(0.95); c.strokeRect(fx, fy, fw, fd);
                c.strokeStyle = 'rgba(84,104,52,.25)'; c.lineWidth = kit.inkW(0.55); c.beginPath();
                for (let y = fy + 10; y < fy + fd - 4; y += 10) { c.moveTo(fx + 3, y); c.lineTo(fx + fw - 3, y); }
                c.stroke();
            }

            // 两条从高坡汇聚至山脚涝坝的暗渠竖井链（严格沿真实山坡方向延伸）
            const chains = [
                [-shaftLen, -shaftLen * 0.24, -14, -4, M.max(8, M.round(shaftLen / 38))],
                [-shaftLen * 0.78, shaftLen * 0.22, -12, 14, M.max(7, M.round(shaftLen / 44))]
            ];
            for (const [x0, y0, x1, y1, n] of chains) {
                if (kit.occ) kit.occ.forceAdd(kit.makeCapsule([x0, y0, x1, y1], 12), 'wall');
                shaftChain(c,x0,y0,x1,y1,n,ruined,kit.inkW(0.8));
            }

            // 中心出水石砌蓄水涝坝
            kit.terrace(-24, -22, 56, 46, { steps: 1, kind: 'stone', h: 4, register: true, layer: 'building' });
            c.fillStyle = ruined ? '#a49a80' : kit.env.water; c.fillRect(-17, -15, 42, 32);
            c.strokeStyle = kit.env.waterInk; c.lineWidth = kit.inkW(0.95); c.strokeRect(-17, -15, 42, 32);

            // 自适应分水明渠：步进检测自然小溪安全距（20m），触溪前立即收口止步，绝不横跨天然小溪！
            const drawCanalSafe = (pts, w) => {
                const clipped = [pts[0], pts[1]];
                for (let i = 2; i < pts.length; i += 2) {
                    const ax = pts[i - 2], ay = pts[i - 1], bx = pts[i], by = pts[i + 1];
                    const L = M.hypot(bx - ax, by - ay), steps = M.max(1, M.ceil(L / 10));
                    let stopped = false;
                    for (let s = 1; s <= steps; s++) {
                        const lx = ax + (bx - ax) * (s / steps), ly = ay + (by - ay) * (s / steps);
                        const [wx, wy] = localToWorld(ox, oy, qAng, lx, ly);
                        const hitWater = (kit.occ && kit.occ.waterPredicate && kit.occ.waterPredicate(wx, wy))
                            || (sg && sampleSiteGeo(sg, wx, wy).creekDist <= 20);
                        if (hitWater) { stopped = true; break; }
                        if (s === steps) clipped.push(bx, by);
                    }
                    if (stopped) {
                        const lx = ax + (bx - ax) * M.max(0, (steps - 2) / steps);
                        const ly = ay + (by - ay) * M.max(0, (steps - 2) / steps);
                        if (M.hypot(lx - clipped[clipped.length - 2], ly - clipped[clipped.length - 1]) > 8) clipped.push(lx, ly);
                        break;
                    }
                }
                if (clipped.length < 4) return;
                if (kit.occ) kit.occ.forceAdd(kit.makeCapsule(clipped, w + 4), 'road');
                c.strokeStyle = kit.env.bank; c.lineWidth = w + 3.2; c.beginPath(); c.moveTo(clipped[0], clipped[1]);
                for (let i = 2; i < clipped.length; i += 2) c.lineTo(clipped[i], clipped[i + 1]); c.stroke();
                c.strokeStyle = ruined ? '#a49b82' : kit.env.water; c.lineWidth = w; c.stroke();
            };
            const maxX = drawnFields.length ? M.max(...drawnFields.map(f => f[0] + f[2])) : 140;
            if (maxX > 40) drawCanalSafe([28, 1, M.min(maxX, 168), 6, M.min(440, maxX), 10], 4.4);
            const southF = drawnFields.filter(f => f[1] > 40);
            if (southF.length) {
                const sf = southF[0];
                drawCanalSafe([34, 14, sf[0] + 10, sf[1] + 6, sf[0] + sf[2] * 0.7, sf[1] + 8], 3.6);
            }
            const northF = drawnFields.filter(f => f[1] < -40);
            if (northF.length) {
                const nf = northF[0];
                drawCanalSafe([34, -12, nf[0] + 10, nf[1] + nf[3] - 6, nf[0] + nf[2] * 0.7, nf[1] + nf[3] - 8], 3.4);
            }

            // 绿洲水村与畜棚（经真实地形避水避陡坡就近选址）
            yard(kit,-96, 48, 88, 64, 'east', [
                [0, 0], [-18, 16], [14, 34], [-18, -140], [36, -148]
            ], { archetype: 'village-cluster' });
            yard(kit,-78, -126, 76, 56, 'east', [
                [0, 0], [-20, -14], [24, -22], [18, 182]
            ], { archetype: 'horse-yard' });
            for (let k = 0; k < 44; k++) {
                kit.tryTree(32 + kit.rng() * 340, (kit.rng() - 0.5) * 280, 3.4 + kit.rng() * 3.4, 2);
            }
            kit.popFrame();
            return;
        }

        if (proto === 'work-levee' || proto === 'work-seawall') {
            let lvX = cx, lvY = cy, lvAng = ang;
            if (sg && sg.coast && Number.isFinite(sg.coast.x)) {
                lvX = sg.coast.x; lvY = sg.coast.y;
                lvAng = Number.isFinite(sg.coast.heading) ? sg.coast.heading : ang;
                // 大堤迎水侧默认在负 Y 侧（若 seaSide > 0 则转 180° 使水体在负 Y）
                if (sg.coast.seaSide && sg.coast.seaSide > 0) lvAng += M.PI;
            }
            if (renderer) renderer._workAnchor = { id: ws.id, x: lvX, y: lvY, radius: 240, name: ws.name };

            kit.pushFrame(lvX, lvY, lvAng);
            const spanW = edgeSpan;
            const pts = hasNativeDem && sk.shoreLines?.length
                ? bankPath(sk, lvX, lvY, lvAng) : [-spanW, 0, spanW, 0];
            if (!pts) { kit.popFrame(); return; }
            if (!hasNativeDem) {
                c.fillStyle = proto === 'work-seawall' ? kit.env.waterDeep : kit.env.water;
                c.beginPath(); c.moveTo(-spanW, -edgeSpan); c.lineTo(spanW, -edgeSpan);
                for (let i = pts.length - 2; i >= 0; i -= 2) c.lineTo(pts[i], pts[i + 1]);
                c.closePath(); c.fill();
                c.strokeStyle = 'rgba(238,248,250,.52)'; c.lineWidth = 1.4; c.setLineDash([12, 10]);
                c.beginPath(); c.moveTo(-spanW, -65); c.lineTo(spanW, -52); c.stroke(); c.setLineDash([]);
            }
            if (breached) {
                const fg = c.createRadialGradient(0, 18, 6, 0, 115, 190);
                fg.addColorStop(0, 'rgba(72,118,142,.82)');
                fg.addColorStop(0.65, 'rgba(103,149,171,.46)');
                fg.addColorStop(1, 'rgba(103,149,171,0)');
                c.fillStyle = fg;
                c.beginPath(); c.moveTo(-24, 0); c.lineTo(24, 0); c.lineTo(155, 210); c.lineTo(-145, 210); c.closePath(); c.fill();
            }
            kit.wallPolyline(pts, 15, { crenels: false, register: true });
            // 沿岸等距布设短堤，逐段检查水面所在一侧。
            let next = 40;
            for (let i = 2; i < pts.length; i += 2) {
                const dx = pts[i]-pts[i-2], dy = pts[i+1]-pts[i-1], len = M.hypot(dx,dy);
                if (!len) continue;
                for (; next < len; next += [63,76,88,102][kit.design.pitch]) {
                    const x = pts[i-2] + dx * next/len, y = pts[i-1] + dy * next/len;
                    if (breached && M.hypot(x,y) < 48) continue;
                    for (const side of [-1, 1]) {
                        const xx = x - side * dy/len * 38, yy = y + side * dx/len * 38;
                        const end = localToWorld(lvX, lvY, lvAng, xx, yy);
                        if (sg && sampleSiteGeo(sg,...end).land >= 0) continue;
                        kit.wallSegSolid([x, y, xx, yy], 6.5, false, 1);
                        break;
                    }
                }
                next -= len;
            }
            yard(kit,112, 42, 88, 62, 'north', [
                [0, 0], [28, 16], [52, 28], [-20, 42]
            ], { archetype: 'levee-yard' });
            yard(kit,-198, 46, 86, 62, 'north', [
                [0, 0], [-24, 16], [-48, 28], [20, 42]
            ], { archetype: 'village-cluster' });
            kit.popFrame();
            return;
        }

        if (proto === 'work-polder') {
            kit.pushFrame(cx, cy, ang);
            if (!hasNativeDem) {
                c.fillStyle = kit.env.water; c.fillRect(-460, -340, 920, 680);
            }
            const rx = 250, ry = 185;
            kit.terrace(-rx, -ry, rx * 2, ry * 2, { steps: 1, kind: 'stone', h: 6 });
            kit.wallPolyline([-rx, -ry, rx, -ry, rx, ry, -rx, ry, -rx, -ry], 11, { crenels: false, register: true });
            for (let gx = -rx + 18; gx < rx - 20; gx += 76) {
                for (let gy = -ry + 18; gy < ry - 20; gy += 60) {
                    c.fillStyle = ruined ? 'rgba(176,164,122,.56)' : ((gx + gy) % 2 === 0 ? 'rgba(136,166,94,.72)' : 'rgba(118,152,86,.66)');
                    c.fillRect(gx + 4, gy + 4, 66, 50);
                    c.strokeStyle = 'rgba(84,104,52,.45)'; c.lineWidth = kit.inkW(0.75); c.strokeRect(gx + 4, gy + 4, 66, 50);
                }
            }
            c.fillStyle = kit.env.water;
            c.fillRect(-rx + 12, -4, (rx - 12) * 2, 8);
            c.fillRect(-4, -ry + 12, 8, (ry - 12) * 2);
            for (const [mx, my] of [[-rx + 16, -ry + 16], [rx - 16, -ry + 16], [-rx + 16, ry - 16], [rx - 16, ry - 16]]) {
                kit.dome(mx, my, 9.5, { h: 14, ribs: 4 });
                c.strokeStyle = '#4e3c28'; c.lineWidth = 2.0;
                c.beginPath(); c.moveTo(mx - 14, my - 14); c.lineTo(mx + 14, my + 14); c.moveTo(mx + 14, my - 14); c.lineTo(mx - 14, my + 14); c.stroke();
            }
            yard(kit,-48, -36, 96, 68, 'south', [[0, 0]], { archetype: 'warehouse' });
            kit.popFrame();
            return;
        }

        if (proto === 'work-marsh-drain') {
            kit.pushFrame(cx, cy, ang);
            const seed = kit.design.seed;
            if (!hasNativeDem && G.TownPrefabKit && G.TownPrefabKit.renderTerrainPatch) {
                G.TownPrefabKit.renderTerrainPatch(c, [-340, -240, 680, 480], (wx, wy, nz, fbm) => {
                    const boxD = M.max(M.abs(wx) / 188, M.abs(wy) / 145);
                    const dryZone = 1 - M.max(0, M.min(1, (boxD - 0.85) / 0.35));
                    const wetNoise = fbm(nz, wx / 88, wy / 88, 4) * 16 + fbm(nz, wx / 38, wy / 38, 2) * 5;
                    const elev = dryZone * 16 + (1 - dryZone) * (wetNoise - 1.5);
                    if (elev < 0) return { elev, depth: -elev * 1.4, kind: 2 };
                    return { elev, depth: 0, kind: 0 };
                }, {
                    cacheKey: `wk:marsh:${seed}`,
                    seed, zone: 'marsh', resW: 260, maxContours: 6, shoreRipples: false, reliefK: 1.5
                });
            }
            for (let gx = -168; gx < 168; gx += 84) {
                for (let gy = -128; gy < 128; gy += 64) {
                    if (M.abs(gx + 42) < 52 && M.abs(gy + 32) < 46) continue;
                    if (!isFieldRectSuitable(sg, sk, cx, cy, ang, gx + 5, gy + 5, 74, 54, 0.38)) continue;
                    c.fillStyle = ruined ? 'rgba(176,164,122,.56)' : 'rgba(148,172,102,.76)';
                    c.fillRect(gx + 5, gy + 5, 74, 54);
                    c.strokeStyle = 'rgba(84,104,56,.58)'; c.lineWidth = kit.inkW(0.8);
                    c.strokeRect(gx + 5, gy + 5, 74, 54);
                }
            }
            const drawDrain = (x0, y0, x1, y1, w) => {
                c.strokeStyle = kit.env.bank; c.lineWidth = w + 2.8;
                c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
                c.strokeStyle = ruined ? '#a49b82' : kit.env.water; c.lineWidth = w; c.stroke();
            };
            drawDrain(-270, 0, 270, 0, 6.2);
            drawDrain(0, -210, 0, 210, 6.2);
            drawDrain(-180, -135, 180, 135, 3.8);
            drawDrain(-180, 135, 180, -135, 3.8);
            kit.terrace(-36, -30, 72, 60, { steps: 2, kind: 'stone', h: 6 });
            moduleAt(kit,['pumpHall','pierStore','twinShed'][kit.design.form],0,-12);
            if (!hasNativeDem) {
                for (let k = 0; k < 28; k++) {
                    const a = (k / 28) * TAU + kit.rng() * 0.2, rr = 195 + kit.rng() * 88;
                    kit.tryTree(M.cos(a) * rr, M.sin(a) * rr * 0.74, 3.2 + kit.rng() * 2.4, 2.0);
                }
            }
            kit.popFrame();
            return;
        }

        // 灌溉渠系 / 边疆屯田区：方田经真实地形干地平坡筛选，绝不压入河道或陡崖！
        kit.pushFrame(cx, cy, ang);
        const gridSpan = 340, step = 85;
        for (let gx = -gridSpan; gx < gridSpan; gx += step) {
            for (let gy = -gridSpan; gy < gridSpan; gy += step) {
                if (M.abs(gx + step * 0.5) < 62 && M.abs(gy + step * 0.5) < 62) continue;
                if (!isFieldRectSuitable(sg, sk, cx, cy, ang, gx + 6, gy + 6, step - 12, step - 12, 0.36)) continue;
                c.fillStyle = ruined ? 'rgba(176,164,122,.46)' : ((gx + gy) / step % 2 === 0 ? 'rgba(146,168,96,.62)' : 'rgba(128,154,88,.58)');
                c.fillRect(gx + 6, gy + 6, step - 12, step - 12);
                c.strokeStyle = 'rgba(92,108,58,.52)'; c.lineWidth = kit.inkW(0.8);
                c.strokeRect(gx + 6, gy + 6, step - 12, step - 12);
            }
        }
        const drawChannel = (x0, y0, x1, y1, w) => {
            if (kit.occ) kit.occ.forceAdd(kit.makeCapsule([x0, y0, x1, y1], w + 3), 'road');
            c.strokeStyle = kit.env.bank; c.lineWidth = w + 3; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
            c.strokeStyle = ruined ? '#a49b82' : kit.env.water; c.lineWidth = w; c.stroke();
        };
        for (let g = -gridSpan; g <= gridSpan; g += step) {
            drawChannel(-gridSpan, g, gridSpan, g, g === 0 ? 7.5 : 3.2);
            drawChannel(g, -gridSpan, g, gridSpan, g === 0 ? 7.5 : 3.2);
        }
        if (proto === 'work-tuntian') {
            kit.terrace(-54, -54, 108, 108, { steps: 1, kind: 'stone', h: 5, register: true, layer: 'building' });
            kit.wallPolyline([-54, -54, 54, -54, 54, 54, -54, 54, -54, -54], 6.5, { crenels: true, crenelSide: -1, register: false });
            kit.bastion(0, 54, 20, 14, { gatePass: true, register: false });
            kit.hall(-32, -32, 64, 24, { h: 12, isHall: true });
            kit.hall(-36, 4, 28, 22, { h: 8, isHall: false });
            kit.hall(8, 4, 28, 22, { h: 8, isHall: false });
        } else {
            yard(kit,-48, -44, 96, 84, 'south', [[0, 0], [36, 24], [-36, 24]], { archetype: 'hydraulic-works' });
        }
        kit.popFrame();
    }

    // ------------------------------------------------------------
    // 模式 5：corridor-station（驰道官驿 / 绝壁栈道 / 蒸汽铁路站）
    // ------------------------------------------------------------
    function drawCorridorStation(c, kit, sk, ws, cx, cy, half, renderer) {
        const sg = sk.siteGeo || null;
        const hasNativeDem = !!(sk.terrainImage && sk.terrainImage.w > 0);
        const hasBackendRoads = !!(sk.roads && sk.roads.length > 0);
        const ang = ws.heading ?? 0;
        const proto = ws.proto;
        const edgeSpan = half * 1.48;
        const corr = sg && polyToArray(sg.corridorPts);

        // 线路剖面只画轨道。站场由沿线城市的街坊生成。
        if (proto === 'work-railway') {
            if (!corr) return;
            c.save();c.lineCap='butt';c.lineJoin='round';
            c.beginPath();c.moveTo(corr[0],corr[1]);
            for(let i=2;i<corr.length;i+=2)c.lineTo(corr[i],corr[i+1]);
            c.strokeStyle='#938675';c.lineWidth=9;c.stroke();
            c.strokeStyle='#343b3e';c.lineWidth=5;c.stroke();
            c.strokeStyle='#dfdac5';c.lineWidth=3;c.setLineDash([2,3]);c.stroke();c.restore();
            // 线路旁的小型养路工房只在干燥、平缓的余地出现，车站仍由城市生成。
            const table=polylineLengthTable(corr);
            kit.occ.forceAdd(kit.makeCapsule(corr,9),'road');
            const spacing=[260,320,380,440][kit.design.pitch];
            for (let at=table.total/2 - M.floor((table.total/2-20)/spacing)*spacing; at<table.total; at+=spacing) {
                const sp=samplePolylineAt(corr,table,at);
                kit.pushFrame(sp.x,sp.y,sp.ang);
                const id=['twinShed','watchLodge','scaleHouse'][kit.design.form];
                for(const side of [-1,1]) if(kit.occ.tryAdd(kit.makeOBB(-13,side*23-9,26,18),'building',3,false)){
                    moduleAt(kit,id,0,side*23);
                    break;
                }
                kit.popFrame();
            }
            return;
        }

        if (proto === 'work-plank-road') {
            if (corr) {
                // 绝壁古栈道（北壁南渊）：平滑贴崖木栈道 + 悬挑木撑与深渊长影 + 内嵌崖腰歇脚亭 + 谷口直连栈驿（彻底废除平地黑洞与孤立悬空小院！）
                const tbl = polylineLengthTable(corr);
                const mid = nearestPointOnPolyline(corr, cx, cy);
                if (renderer) renderer._workAnchor = { id: ws.id, x: mid.x, y: mid.y, radius: 220, name: ws.name };
                if (kit.occ) kit.occ.forceAdd(kit.makeCapsule(corr, 18), 'road');

                // 判断哪侧为崖壁内侧（高程更高的一侧为内侧崖壁，较低/水域侧为深渊峡谷）
                const [inX, inY] = localToWorld(mid.x, mid.y, mid.ang, 0, -28);
                const [outX0, outY0] = localToWorld(mid.x, mid.y, mid.ang, 0, 28);
                const eIn = sg ? sampleSiteGeo(sg, inX, inY).elev : 100;
                const eOut = sg ? sampleSiteGeo(sg, outX0, outY0).elev : 0;
                const cliffSign = eIn >= eOut ? -1 : 1; // 局部 Y 中崖壁一侧的符号

                // 1. 栈驿小院选在离中段稍偏、坡度相对平缓的一侧，并从精准院门直铺石板连路接入栈道！
                const stationSpot = samplePolylineAt(corr, tbl, M.min(tbl.total - 90, mid.distAlong + 135));
                kit.pushFrame(stationSpot.x, stationSpot.y, stationSpot.ang);
                const doorTowardPlank = cliffSign < 0 ? 'south' : 'north';
                const initY = cliffSign < 0 ? -82 : 24;
                const post = yard(kit,-36, initY, 72, 54, doorTowardPlank, [
                    [0, 0], [36, 0], [-36, 0], [72, cliffSign * 8], [-72, cliffSign * 8], [18, cliffSign * 18]
                ], { archetype: 'watch-enclosure' });
                if (post) {
                    kit.streetMouth(post.gateX - 7, post.gateY - (doorTowardPlank === 'south' ? 2 : 8), 14, 10, false);
                    kit.road([post.gateX, post.gateY, post.outX, post.outY, post.gateX, 0], 5.6, 'paved', false);
                }
                kit.popFrame();

                if (!kit.city3d) {
                // 2. 绘制丝滑蜿蜒的悬空木栈道（深渊投射长影 + 悬挑撑木 + 密集横木板纹 + 外侧木护栏）
                c.save(); c.lineCap = 'butt'; c.lineJoin = 'round';
                const sh = G.TownPrefabKit.worldShadowInLocal(0, 14);
                c.beginPath(); c.moveTo(corr[0] + sh[0], corr[1] + sh[1]);
                for (let i = 2; i < corr.length; i += 2) c.lineTo(corr[i] + sh[0], corr[i + 1] + sh[1]);
                c.strokeStyle = 'rgba(36,24,14,.36)'; c.lineWidth = 11.5; c.stroke();
                // 栈道外底梁与木面
                c.beginPath(); c.moveTo(corr[0], corr[1]);
                for (let i = 2; i < corr.length; i += 2) c.lineTo(corr[i], corr[i + 1]);
                c.strokeStyle = '#5a3a20'; c.lineWidth = 11.0; c.stroke();
                c.strokeStyle = '#c29663'; c.lineWidth = 8.2; c.stroke();
                // 横木铺板纹与每隔 22m 向深渊侧伸出的斜撑木桩
                c.strokeStyle = '#4c3018'; c.lineWidth = 1.05;
                for (let d = 6; d < tbl.total - 6; d += 7.5) {
                    const sp = samplePolylineAt(corr, tbl, d);
                    const nx = -M.sin(sp.ang), ny = M.cos(sp.ang);
                    const strut = (M.round(d / 7.5) % 3 === 0) ? 7.8 : 4.4;
                    c.beginPath();
                    c.moveTo(sp.x - nx * 4.4, sp.y - ny * 4.4);
                    c.lineTo(sp.x + nx * (cliffSign < 0 ? strut : 4.4), sp.y + ny * (cliffSign < 0 ? strut : 4.4));
                    c.stroke();
                }
                c.restore();

                }
                // 3. 崖腰歇脚悬亭（精准内嵌在栈道内侧宽台处，与栈道一体相连绝不歪斜！）
                kit.pushFrame(mid.x, mid.y, mid.ang);
                const pavY = cliffSign < 0 ? -24 : 5;
                kit.terrace(-20, pavY, 40, 19, { steps: 1, kind: 'stone', h: 6 });
                moduleAt(kit,['relayCourt','watchLodge','twinShed'][kit.design.form],0,pavY+9.5);
                kit.popFrame();
                return;
            }

            kit.pushFrame(cx, cy, ang);
            const curveY = (x) => M.sin(x * 0.005) * 32;
            const pts = [];
            for (let x = -edgeSpan; x <= edgeSpan; x += 28) pts.push(x, curveY(x));
            if (!hasNativeDem && G.TownPrefabKit && G.TownPrefabKit.renderTerrainPatch) {
                G.TownPrefabKit.renderTerrainPatch(c, [-360, -240, 720, 480], (wx, wy, nz, fbm) => {
                    const cy0 = curveY(wx), rel = wy - cy0;
                    const cliff = (1 - M.max(0, M.min(1, (rel + 8) / 36))) * 155;
                    const riverDist = M.abs(rel - 74);
                    const hill = fbm(nz, wx / 140, wy / 140, 3) * 26;
                    if (riverDist < 24) return { elev: -12, depth: (24 - riverDist) * 0.45, kind: 3 };
                    return { elev: 18 + cliff + hill + M.max(0, rel - 102) * 0.45, depth: 0, kind: 0 };
                }, { cacheKey: `plank:${ws.id}`, seed: 913, zone: 'mountain', resW: 240, maxContours: 14, reliefK: 2.5 });
            }
            if (kit.occ) {
                kit.occ.forceAdd(kit.makeCapsule(pts, 18), 'road');
                kit.occ.forceAdd(kit.makeOBB(-edgeSpan, 38, edgeSpan * 2, 78), 'wall');
            }
            c.save(); c.lineCap = 'butt'; c.lineJoin = 'round';
            const sh = G.TownPrefabKit.worldShadowInLocal(ang, 14);
            c.beginPath(); c.moveTo(pts[0] + sh[0], pts[1] + sh[1]);
            for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i] + sh[0], pts[i + 1] + sh[1]);
            c.strokeStyle = 'rgba(40,28,18,.34)'; c.lineWidth = 12; c.stroke();
            c.beginPath(); c.moveTo(pts[0], pts[1]);
            for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]);
            c.strokeStyle = '#5c3c22'; c.lineWidth = 11.5; c.stroke();
            c.strokeStyle = '#bc8f5e'; c.lineWidth = 8.6; c.stroke();
            c.strokeStyle = '#4e331c'; c.lineWidth = 1.1;
            for (let i = 2; i < pts.length; i += 2) {
                const ax = pts[i - 2], ay = pts[i - 1], bx = pts[i], by = pts[i + 1], L = M.hypot(bx - ax, by - ay) || 1;
                const nx = -(by - ay) / L, ny = (bx - ax) / L;
                for (let t = 0.2; t < 1; t += 0.32) {
                    const px0 = ax + (bx - ax) * t, py0 = ay + (by - ay) * t;
                    c.beginPath(); c.moveTo(px0 - nx * 5.2, py0 - ny * 5.2); c.lineTo(px0 + nx * 8.0, py0 + ny * 8.0); c.stroke();
                }
            }
            c.restore();
            kit.terrace(-26, -34, 52, 26, { steps: 1, h: 8 });
            kit.hall(-18, -28, 36, 15, { h: 10, doubleEave: true, isHall: true });
            kit.tunnelPortal(-155, curveY(-155), 1, 15);
            yard(kit,110, curveY(110) - 74, 72, 50, 'south', [[0, 0], [18, -10]], { archetype: 'watch-enclosure' });
            for (let k = 0; k < 22; k++) {
                const tx = (kit.rng() - 0.5) * half * 1.4;
                const ty = curveY(tx) + (k % 2 ? (122 + kit.rng() * 55) : (-128 - kit.rng() * 52));
                kit.tryTree(tx, ty, 4.0 + kit.rng() * 3.8, 2.8);
            }
            kit.popFrame();
            return;
        }

        // 驰道御道（work-imperial-road）：消费真实走廊折线与双侧平缓驿站
        if (corr) {
            const tbl = polylineLengthTable(corr);
            const mid = nearestPointOnPolyline(corr, cx, cy);
            if (renderer) renderer._workAnchor = { id: ws.id, x: mid.x, y: mid.y, radius: 220, name: ws.name };
            if (!hasBackendRoads) {
                kit.road(corr, 18, 'paved', true);
            }
            c.save(); c.strokeStyle = 'rgba(130,104,64,.48)'; c.lineWidth = kit.inkW(0.95); c.setLineDash([8, 6]);
            c.beginPath(); c.moveTo(corr[0], corr[1]);
            for (let i = 2; i < corr.length; i += 2) c.lineTo(corr[i], corr[i + 1]);
            c.stroke(); c.setLineDash([]); c.restore();

            kit.pushFrame(mid.x, mid.y, mid.ang);
            const post = yard(kit,-66, 26, 132, 86, 'north', [
                [0, 0], [0, 18], [32, 16], [-32, 16]
            ], { archetype: 'horse-yard' });
            if (post) kit.streetMouth(post.x + post.w * 0.38, post.y - 18, post.w * 0.24, 20, false);
            yard(kit,-48, -96, 96, 64, 'south', [
                [0, 0], [0, -18], [32, -16], [-32, -16]
            ], { archetype: 'courtyard-L' });
            kit.popFrame();

            if (!kit.city3d) for (let d = 60; d < tbl.total - 60; d += 48) {
                const sp = samplePolylineAt(corr, tbl, d);
                const nx = -M.sin(sp.ang), ny = M.cos(sp.ang);
                kit.tryTree(sp.x + nx * 19, sp.y + ny * 19, 4.6, 2.5);
                kit.tryTree(sp.x - nx * 19, sp.y - ny * 19, 4.6, 2.5);
            }
            return;
        }

        kit.pushFrame(cx, cy, ang);
        if (!hasBackendRoads) {
            kit.road([-edgeSpan, 0, edgeSpan, 0], 18, 'paved', true);
        }
        c.strokeStyle = 'rgba(130,104,64,.45)'; c.lineWidth = kit.inkW(0.9); c.setLineDash([8, 6]);
        c.beginPath(); c.moveTo(-edgeSpan, 0); c.lineTo(edgeSpan, 0); c.stroke(); c.setLineDash([]);
        const post = yard(kit,-66, 24, 132, 86, 'north', [[0, 0], [0, 14]], { archetype: 'horse-yard' });
        if (post) kit.streetMouth(post.x + post.w * 0.38, post.y - 18, post.w * 0.24, 20, false);
        yard(kit,-48, -94, 96, 64, 'south', [[0, 0], [0, -14]], { archetype: 'courtyard-L' });
        for (let x = -edgeSpan + 30; x <= edgeSpan - 30; x += 44) {
            kit.tryTree(x, -19, 4.8, 2.5);
            kit.tryTree(x, 19, 4.8, 2.5);
        }
        kit.popFrame();
    }

    // ------------------------------------------------------------
    // 对外主渲染入口
    // ------------------------------------------------------------
    // Record the actual selected prefabs after fitting and rotating each yard.
    // The one-pixel surface consumes only the separate ground-paint commands.
    function workStructures(sk, ws) {
        const ops=[];
        if(ws.siteMode)drawWorldLayer(new OffscreenCanvas(1,1).getContext('2d'),sk,{workSite:ws},1,9,null,true,ops);
        return ops;
    }
    function drawWorldLayer(c, sk, cityInput, s, px, renderer, city3d = false, ops = null) {
        if (!sk || !cityInput || !cityInput.workSite || !G.TownPrefabKit) return;
        const ws = cityInput.workSite;
        const cx = (sk.sitePlan && Number.isFinite(sk.sitePlan.cx)) ? sk.sitePlan.cx : (sk.center ? sk.center[0] : 0);
        const cy = (sk.sitePlan && Number.isFinite(sk.sitePlan.cy)) ? sk.sitePlan.cy : (sk.center ? sk.center[1] : 0);
        const half = sk.half || 900;
        const cul = sk.params?.civicCulture || renderer?.culture || sk.axes?.culture || 'west';
        const design=workDesign(sk,ws);
        const occ = new G.TownPrefabKit.OccupancyRegistry({
            waterPredicate: buildWaterPredicate(sk, ws),
            slopePredicate: buildSlopePredicate(sk),
            maxSlope: 0.42
        });
        occ.seedFromSkeleton(sk, [cx, cy], 180);
        const kit = G.TownPrefabKit.createKit(c, {
            culture: cul, mat: sk.params?.civicMaterial || 'auto', state: ws.now || 'active',
            seed: design.seed,
            px, s
        }, occ);
        kit.design=design;
        kit.city3d=city3d;
        kit.yardIndex=0;
        if (city3d) {
            const record = (type,...args) => {
                if(!ops)return;
                const [x,y]=kit.toWorld(0,0),[u,v]=kit.toWorld(1,0);
                ops.push({type,args,id:ops.length,zone:'civic',turn:{x,y,angle:M.atan2(v-y,u-x)}});
            };
            kit.detail=record;
            for(const type of ['hall','pavilion','dome','archGate','colonnade','gardenPool','courtyardEnclosure','treeRaw','wallPolyline','monolith']) {
                kit[type]=(...args)=>record(type,...args);
            }
            if (ws.siteMode==='agri-hydraulic' || ws.siteMode==='corridor-station' || ws.siteMode==='frontier-fort') kit.tower=(...args)=>record('tower',...args);
        }

        if (renderer) renderer._workAnchor = { id: ws.id, x: cx, y: cy, radius: half * 0.32, name: ws.name };

        switch (ws.siteMode) {
            case 'dam-gorge':        drawDamGorge(c, kit, sk, ws, cx, cy, half, renderer); break;
            case 'crossing-span':    drawCrossingSpan(c, kit, sk, ws, cx, cy, half, renderer); break;
            case 'frontier-fort':    drawFrontierFort(c, kit, sk, ws, cx, cy, half, renderer); break;
            case 'agri-hydraulic':   drawAgriHydraulic(c, kit, sk, ws, cx, cy, half, renderer); break;
            case 'corridor-station': drawCorridorStation(c, kit, sk, ws, cx, cy, half, renderer); break;
            default:                 drawCrossingSpan(c, kit, sk, ws, cx, cy, half, renderer); break;
        }
        kit.flush();
    }

    function drawScreenLayer(c, sk, cityInput, cam2, renderer, boxes) {
        if (!sk || !cityInput || !cityInput.workSite) return;
        const ws = cityInput.workSite;
        const anc = renderer._workAnchor || { x: sk.center ? sk.center[0] : 0, y: sk.center ? sk.center[1] : 0, radius: 140 };
        const sx = cam2.w * 0.5 + (anc.x - cam2.cx) * cam2.s;
        const sy = cam2.h * 0.5 + (anc.y - cam2.cy) * cam2.s;
        if (sx < -120 || sy < -60 || sx > cam2.w + 120 || sy > cam2.h + 60) return;

        let ly = M.max(24, sy - M.min(110, anc.radius * cam2.s * 0.42) - 14);
        const shore = sk.siteGeo?.landward;
        if (shore?.pier) {
            const {a,b} = shore.pier;
            const tip = sy + (a*M.sin(shore.heading)+(b+80)*M.cos(shore.heading))*cam2.s;
            if (tip<sy && ly>tip-18) ly = tip>36 ? tip-18 : sy+94*cam2.s;
        }
        const label = ws.name || '重大工程';
        c.save();
        c.font = '700 13px "Songti SC","Noto Serif SC","SimSun",serif';
        const tw = c.measureText(label).width;
        c.textAlign = 'center'; c.textBaseline = 'middle';
        const ix = sx - tw * 0.5 - 10;
        c.fillStyle = ws.now === 'ruin' || ws.now === 'abandoned' ? '#6f6659' : '#255d87';
        c.strokeStyle = '#33291e'; c.lineWidth = 0.9;
        c.fillRect(ix - 4, ly - 4, 8, 8); c.strokeRect(ix - 4, ly - 4, 8, 8);
        c.lineWidth = 3.8; c.strokeStyle = 'rgba(250,244,226,.94)';
        c.strokeText(label, sx + 3, ly);
        c.fillStyle = '#2d3b46';
        c.fillText(label, sx + 3, ly);
        c.restore();
        if (boxes) boxes.push([sx - tw * 0.5 - 16, ly - 10, sx + tw * 0.5 + 10, ly + 10]);
    }

    function anchorOf(renderer, workId) {
        if (!renderer || !renderer._workAnchor) return null;
        const clean = String(workId || '').replace(/^work:/, '');
        return !clean || renderer._workAnchor.id === clean ? renderer._workAnchor : null;
    }

    function shaftChain(c,x0,y0,x1,y1,n,ruined,width) {
        c.save();
        c.strokeStyle = 'rgba(66,112,134,.52)'; c.lineWidth = 2.2; c.setLineDash([6, 6]);
        c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
        c.setLineDash([]);
        for (let i = 0; i < n; i++) {
            const t = i / (n - 1), sx = x0 + (x1 - x0) * t, sy = y0 + (y1 - y0) * t;
            c.fillStyle = 'rgba(168,140,98,.68)'; c.beginPath(); c.arc(sx, sy, 8.8, 0, TAU); c.fill();
            c.strokeStyle = 'rgba(104,82,54,.55)'; c.lineWidth = width; c.stroke();
            c.fillStyle = ruined && i % 2 ? '#8f7d5e' : '#362d24';
            c.beginPath(); c.arc(sx, sy, 3.5, 0, TAU); c.fill();
        }
        c.restore();
    }
    function drawCityWorks(c, sites, scale, city3d = false) {
        c.save();
        for (const {kind,x,y,r,angle} of sites.plots) {
            if (kind !== 'salt') continue;
            c.save(); c.translate(x,y); c.rotate(angle);
            c.fillStyle='#b19875'; c.fillRect(-.79*r,-.59*r,1.58*r,1.18*r);
            const brine=['#83a6a4','#acc1ad','#dec7b4','#e4ddd0','#fff6e4'];
            const w=.30*r, d=.26*r;
            for (let i=0;i<5;i++) for (let j=0;j<4;j++) {
                c.fillStyle=brine[i];
                const a=(i-2.5)*w, b=(j-2)*d+(j>1?2:-2);
                c.fillRect(a+1,b+1,w-2,d-2);
                c.fillStyle='rgba(255,255,255,.6)'; c.fillRect(a+1,b+1,w-2,1);
                if (scale>.3 && i>2) for (let k=1;k<4;k++) c.fillRect(a+2,b+k*d/4,w-5,.6);
            }
            c.fillStyle='#7699a1'; c.fillRect(-r*.8,-1.2,r*1.6,2.4);
            c.restore();
        }
        const q = sites.shafts;
        if (q.length) shaftChain(c,q[0],q[1],q[q.length-2],q[q.length-1],q.length/2,false,1.15);
        c.lineJoin='round'; c.lineCap='butt';
        for (const line of sites.levees) {
            c.beginPath(); c.moveTo(line[0],line[1]);
            for(let i=2;i<line.length;i+=2) c.lineTo(line[i],line[i+1]);
            for(const [w,color] of city3d ? [[12,'#b7a680'],[7,'#d4c398']] : [[15,'#695a45'],[12,'#ad9676'],[6,'#d6c5a0']]) {
                c.strokeStyle=color; c.lineWidth=w; c.stroke();
            }
            if(!city3d && scale>.2) {
                c.setLineDash([1,6]); c.strokeStyle='rgba(83,64,48,.55)'; c.lineWidth=12; c.stroke(); c.setLineDash([]);
            }
        }
        c.restore();
    }
    // 只在真实码头上布网。冻期和 C5 使用同一月份位，不分南北半球硬编码冬季。
    function drawFishingDecks(c,docks,geo,month,openWater,scale) {
        if (!docks.length) return;
        c.save();
        const frozen = !!(geo.iceMonthMask & (1 << (month-1)));
        if (openWater && frozen) {
            c.save(); c.clip(openWater,'nonzero');
            const poly=docks[0].poly;
            for(let j=0;j<38;j++) {
                const a=j*2.4, d=M.sqrt(j+1)*45, r=3+(j*13%11);
                const x=poly[0]+M.cos(a)*d, y=poly[1]+M.sin(a)*d;
                c.beginPath(); c.moveTo(x-r,y);
                c.lineTo(x-r*.4,y-r*.53); c.lineTo(x+r*.73,y-r*.42);
                c.lineTo(x+r,y+r*.16); c.lineTo(x,y+r*.5); c.closePath();
                c.fillStyle='rgba(226,241,240,.86)'; c.fill();
                c.strokeStyle='#b6d7de'; c.lineWidth=1; c.stroke();
            }
            c.restore();
        }
        let nets = frozen ? 0 : M.ceil(geo.fishery/4);
        for (const dock of docks) {
            if (dock.kind !== 'mole' && (!nets || dock.kind !== 'pier')) continue;
            const p=dock.poly, x=(p[0]+p[6])/2, y=(p[1]+p[7])/2;
            const dx=(p[2]+p[4])/2-x, dy=(p[3]+p[5])/2-y;
            const len=M.hypot(dx,dy), w=M.hypot(p[6]-p[0],p[7]-p[1]);
            c.save(); c.translate(x,y); c.rotate(M.atan2(dy,dx));
            if (dock.kind === 'mole') {
                c.fillStyle=geo.port==='deep'?'#d5cbbb':'#beb69e';
                for(let j=1;j<len-1;j+=3.2) c.fillRect(j,-w*.23,2.8,w*.46);
            } else {
                nets--;
                c.fillStyle='#765233'; c.fillRect(len*.46,-w*.48,len*.45,w*.64);
                c.fillStyle='#cfb67e'; c.fillRect(len*.47,-w*.45,len*.43,w*.58);
                if(scale>.5) {
                    c.strokeStyle='#8c6947'; c.lineWidth=.19; c.beginPath();
                    for(let j=.48*len;j<.87*len;j+=1.2) {
                        c.moveTo(j,-w*.44); c.lineTo(j+1,w*.11);
                        c.moveTo(j,w*.11); c.lineTo(j+1,-w*.44);
                    }
                    c.stroke();
                }
            }
            c.restore();
        }
        c.restore();
    }
    G.TownWorkGrounds = { drawCityWorks, drawFishingDecks, drawWorldLayer, drawScreenLayer, anchorOf, sampleSiteGeo, workDesign, workStructures,
        damSite, bridgeSite, tunnelSite, breakwaterSite, fieldHall, farmsteadHouses, polylineLengthTable, samplePolylineAt, nearestPointOnPolyline, bankPath };
})(typeof window !== 'undefined' ? window : globalThis);
