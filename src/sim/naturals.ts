/* 自然胜景提取器（1.6.7 · 物理地理层）
 * 只读 P / Hy / Cl / Cv / M，提取自然胜景并生成稳定语义 ID（n_xxxxxx）。
 * 若自然胜景与圣山遗迹接近，自动合并为“圣山胜景”并标记遗迹吸收。 */
(function (G: any) {
    'use strict';

    function hashHex(str: any) {
        let h = 2166136261 >>> 0;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 16777619) >>> 0;
        }
        return h.toString(16).padStart(8, '0').slice(0, 6);
    }

    // Hy 的每条河是上游→下游的有向折线。选离查询点最近的线段投影，不选最近顶点或中点。
    function nearestRiverSegment(world: any, x: any, y: any, maxKm = 500) {
        const rv = world.Hy.riversView || world.Hy.rivers;
        if (!rv?.offs || !rv.pts) return null;
        const { W, H } = world.P, radius = world.cfg?.radius || 6371;
        const kmY = Math.PI * radius / H;
        const kmX = 2 * Math.PI * radius / W * Math.max(0.05, Math.cos((0.5 - y / H) * Math.PI));
        const wrapD = (d: number) => d - Math.round(d / W) * W;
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
    function riverSite(world: any,proto: any,x: any,y: any) {
        const {W,H}=world.P, km=2*Math.PI*world.cfg.radius/W;
        const river=nearestRiverSegment(world,x,y,Math.max(25,km*2.5));
        if(!river)return null;
        const pts=(world.Hy.riversView || world.Hy.rivers).pts;
        const {segmentEnd,riverStart,riverEnd}=river;
        const kx=km*Math.max(.05,Math.sin(Math.PI*y/H));
        const dx=(i: any): any=>{const u=pts[i]-pts[i-7];return u-Math.round(u/W)*W;};
        const len=(i: any): any=>Math.hypot(dx(i)*kx,(pts[i+1]-pts[i-6])*km);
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
    function project(world: any) {
        const {W,H}=world.P, km=2*Math.PI*world.cfg.radius/W;
        const lake=world.Hy.lakeView || world.Hy.lakeSoft;
        const wrap=(x: any): any=>(x%W+W)%W;
        return (world.Cv.naturals || []).map((n: any): any=>{
            const {x,y,proto}=n, kx=km*Math.max(.05,Math.sin(Math.PI*y/H));
            // 大湖从最近岸线看起。滚轮仍以用户指向的位置为准。
            if(proto==='nat-greatlake') {
                const water=(u: any,v: any)=>lake && G.Noise.surface(lake,W,H,u,v)>.45;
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

    function geography(P: any, cfg: any) {
        const { W, H } = P;
        const Rkm = (cfg && cfg.radius) || 6371;
        const wrapX = (x: number) => ((x % W) + W) % W;
        const wrapD = (d: number) => d > W / 2 ? d - W : d < -W / 2 ? d + W : d;
        const km = (ax: number, ay: number, bx: number, by: number) => {
            const la = (0.5 - ay / H) * Math.PI, lb = (0.5 - by / H) * Math.PI;
            const dl = wrapD(bx - ax) * 2 * Math.PI / W;
            const s = Math.sin((lb - la) / 2) ** 2 + Math.cos(la) * Math.cos(lb) * Math.sin(dl / 2) ** 2;
            return 2 * Rkm * Math.asin(Math.sqrt(Math.max(0, Math.min(1, s))));
        };
        const scale = Math.max(0.55, Math.min(1.6, Rkm / 6371));
        const qScale = (v: number) => Math.max(1, Math.round(v * scale));
        const out: any[] = [];
        const canPlace = (x: any, y: any, proto: any) => {
            for (const o of out) {
                const lim = (o.proto === proto.id ? proto.minSpacingKm : 320) * scale;
                if (km(x, y, o.x, o.y) < lim) return false;
            }
            return true;
        };
        return { W, H, Rkm, wrapX, wrapD, km, qScale, out, canPlace };
    }

    interface MagicHabitat {
      f: number;
      cW: number;
      mana: ArrayLike<number>;
      U: ArrayLike<number>;
      V: ArrayLike<number>;
      surface: { zone: ArrayLike<number> };
      seed:number;
      settings: { terrain:boolean; places?:unknown[]; intensity:number; ancient:string; ancientKinds?:string[]; ancientCount?:number };
      sites: { x: number; y: number; metrics: { radius?: number } }[];
    }

    // 同一小片地只保留一个候选点。普通地貌和魔法带共查一次岩层、地形和水文。
    function landscapeSites(
      P: { W: number; H: number; elev: ArrayLike<number>; ancient?:object },
      Cl: {
        Tann: ArrayLike<number>;
        Pann: ArrayLike<number>;
        frost: ArrayLike<number>;
        snow: ArrayLike<number>;
      },
      Hy: { lake: ArrayLike<number>; q: ArrayLike<number>; qth: number },
      geo: GeoWorldData,
      magic: MagicHabitat | undefined,
      space: ReturnType<typeof geography>,
    ) {
      const { W, H, elev } = P,
        { out, canPlace, wrapX, wrapD, qScale, km, Rkm } = space;
      const { rockDisplay: rock, regolithAndConfidence: cover } = geo.surface;
      const { hazard, res, gwRecharge } = geo.coarse;
      const { cW, cH } = geo.identity;
      const M =
        magic?.settings.terrain && !magic.settings.places ? magic : undefined;
      const pitch = Math.max(5, Math.round(W / 52)),
        columns = Math.ceil(W / pitch);
      const candidates = new Map<
        string,
        Map<number, { cell: number; score: number }>
      >();
      const propose = (key: string, i: number, score: number) => {
        let areas = candidates.get(key);
        if (!areas) candidates.set(key, (areas = new Map()));
        const tile =
          Math.floor(i / (W * pitch)) * columns + Math.floor((i % W) / pitch);
        if ((areas.get(tile)?.score ?? -1) < score)
          areas.set(tile, { cell: i, score });
      };
      const springs = new Map<number, number>();
      for (let n = 0; n < geo.springs.count; n++) {
        if (geo.springs.kind[n] === 4 && geo.springs.flow[n] > 0)
          springs.set(geo.springs.cell[n], geo.springs.flow[n]);
      }
      const habitats = M && new Uint8Array(W * H);
      const belts = [
        "",
        "magic-skysteps",
        "magic-risesnow",
        "magic-candles",
        "magic-saltglass",
        "magic-tidemeadow",
        "magic-mistflowers",
      ];
      for (let y = 2; y < H - 2; y++) {
        const row = Math.floor((y * cH) / H) * cW;
        const mrow = M && Math.floor(y / M.f) * M.cW;
        for (let x = 0; x < W; x++) {
          const i = y * W + x,
            z = elev[i];
          if (Hy.lake[i]) continue;
          const j = row + Math.floor((x * cW) / W),
            lava = hazard.volcano[j];
          const west = x ? i - 1 : i + W - 1,
            east = x === W - 1 ? i - W + 1 : i + 1;
          const a = elev[west],
            b = elev[east],
            c = elev[i - W],
            d = elev[i + W];
          const high = Math.max(a, b, c, d),
            low = Math.min(a, b, c, d);
          const m = M && mrow !== undefined ? mrow + Math.floor(x / M.f) : 0;
          const mana = M && !M.surface.zone[i] ? M.mana[m] : 0;
          if (z <= 0) {
            if (z < -1000 && lava > 34 && hazard.quake[j] > 22)
              propose(
                "nat-smokers",
                i,
                lava + hazard.quake[j] + Math.min(120, -z / 30),
              );
            if (mana > 48 && high < 0 && z > -180 && low > -350 && Cl.Tann[i] > 4)
              propose("magic-tortoise", i, mana * 2 - Math.abs(z + 85) / 4);
            if (mana > 55 && high < -600 && low < -1900 && M)
              propose(
                "magic-tidewall",
                i,
                mana + Math.hypot(M.U[m], M.V[m]) * 2 - z / 700,
              );
            continue;
          }
          const rockId = rock[i] & 15,
            salt = rockId === 7 || !!(cover[i] & 8);
          const rain = Cl.Pann[i],
            t = Cl.Tann[i],
            q = Hy.q[i] / Math.max(1, Hy.qth);
          const rise = high - Math.max(0, low),
            coast = low <= 0;
          if (rockId === 6 && rain > 430) {
            const adjoining =
              Number((rock[west] & 15) === 6) +
              Number((rock[east] & 15) === 6) +
              Number((rock[i - W] & 15) === 6) +
              Number((rock[i + W] & 15) === 6);
            if (adjoining >= 3 && rise > 85 && low > 0)
              propose(
                "nat-pinnacles",
                i,
                adjoining * 100 + Math.min(600, rise) + Math.min(240, rain / 6),
              );
            const spring = springs.get(i);
            if (spring && rise > 20 && (lava > 9 || t > 15))
              propose("nat-travertine", i, spring + lava + rise / 25);
            if (spring && adjoining >= 2 && (q > 0.05 || gwRecharge[j] > 55))
              propose("nat-sinkholes", i, spring + adjoining * 20 + gwRecharge[j]);
          }
          if (coast) {
            const sea =
              Number(a <= 0 && !Hy.lake[west]) +
              Number(b <= 0 && !Hy.lake[east]) +
              Number(c <= 0 && !Hy.lake[i - W]) +
              Number(d <= 0 && !Hy.lake[i + W]);
            if (
              sea >= 2 &&
              z > 35 &&
              low > -450 &&
              rockId >= 2 &&
              rockId <= 6 &&
              rockId !== 5
            )
              propose("nat-arches", i, sea * 120 + Math.min(z, 240) + low / 6);
            if (
              sea &&
              sea <= 2 &&
              z < 50 &&
              rise < 120 &&
              t > 18 &&
              !Cl.frost[i] &&
              q > 0.12
            )
              propose("nat-mangrove", i, Math.log1p(q) * 100 + rain / 20 - z);
            if (
              sea &&
              low < -110 &&
              (Cl.snow[i] || t < -4) &&
              high > 180 &&
              t > -24
            )
              propose("nat-icefjord", i, rise - low - z / 2);
          }
          if (
            !salt &&
            rockId === 5 &&
            !coast &&
            rain < 235 &&
            t > 9 &&
            rise < 105 &&
            !(cover[i] & 5)
          )
            propose("nat-dunes", i, 310 - rain - 1.5 * rise + t);
          if (!M || !habitats || mana < 32) continue;
          const wind = Math.hypot(M.U[m], M.V[m]);
          const edge =
            Math.max(Cl.Pann[west], Cl.Pann[east], Cl.Pann[i - W], Cl.Pann[i + W]) -
            rain;
          if (mana > 47) {
            if (rise > 200 && rain > 900 && wind > 1.2 && high > 450)
              propose("magic-skywater", i, wind * 5 + mana + rain / 60);
            if (rain > 1150 && t > 6 && !Cl.frost[i] && gwRecharge[j] > 30)
              propose("magic-amber", i, mana + rain / 34);
            if (Math.abs(y / H - 0.5) > 0.32 && wind > 1)
              propose("magic-veil", i, wind * 7 + mana);
            const saddle = Math.max(Math.min(a, b), Math.min(c, d)) - z;
            if (saddle > 145 && low > 0)
              propose("magic-belfry", i, mana + saddle / 6);
          }
          // 同一山腰可以适宜多种地貌。边缘可沿坡面、盐层、河滩接续，入口仍须满足核心条件。
          const volcanic = rockId === 4 || !!(cover[i] & 4);
          if (rise > 65 && wind > 0.6) habitats[i] |= 1 << 1;
          if (z > 360 && t >= -9 && t <= 7 && rain > 180) habitats[i] |= 1 << 2;
          if (lava > 12 && volcanic) habitats[i] |= 1 << 3;
          if (rain < 550 && (salt || res.salt[j] > 52)) habitats[i] |= 1 << 4;
          if (z < 140 && t > 3 && (coast || q > 0.09 || (rain > 450 && z < 55 && low < 25))) habitats[i] |= 1 << 5;
          if (rise > 55 && rain > 160 && edge > 24) habitats[i] |= 1 << 6;
          const zone =
            lava > 18 && volcanic
              ? 3
              : rain < 500 && (salt || res.salt[j] > 68)
                ? 4
                : z < 130 && (coast || q > 0.25) && t > 3
                  ? 5
                  : z > 450 && t >= -7 && t <= 5 && rain > 220
                    ? 2
                    : rise > 85 && rain > 180 && edge > 65
                      ? 6
                      : rise > 105 && wind > 0.8
                        ? 1
                        : 0;
          if (!zone) continue;
          const score =
            zone === 1
              ? rise / 5 + wind * 6
              : zone === 2
                ? 80 - Math.abs(t) * 10
                : zone === 3
                  ? lava
                  : zone === 4
                    ? res.salt[j]
                    : zone === 5
                      ? coast && q > 0.05
                        ? 160
                        : 0
                      : edge / 4;
          if ((zone !== 5 || score > 0) && mana >= 41)
            propose(belts[zone], i, mana + score);
        }
      }
      const cellKm = (2 * Math.PI * Rkm) / W;
      const warp = M && G.Noise.simplex3(M.seed ^ 0x5c882189);
      // 四邻接续。尺度受原型的公里半径约束，边缘沿当地适生带起伏，不能借缓冲格穿越海陆或已占地貌。
      function footprint(start: number, mask: number, reach: number, limit: number) {
        if (!habitats || !(habitats[start] & mask)) return [];
        const x0 = start % W, y0 = Math.floor(start / W);
        const scaleX = Math.max(0.45, Math.sin((Math.PI * (y0 + 0.5)) / H));
        const seen = new Set([start]), front = [start];
        for (const i of front) {
          const x = i % W;
          for (const j of [i - W, i + W, x ? i - 1 : i + W - 1, x === W - 1 ? i - W + 1 : i + 1]) {
            if (!(habitats[j] & mask) || seen.has(j)) continue;
            seen.add(j);
            const u = (wrapD((j % W) - x0) * scaleX) / reach, v = (Math.floor(j / W) - y0) / reach;
            const edge = 1 + 0.28 * warp(u * 1.7, v * 1.7, start / W);
            if (u * u + v * v > edge * edge) continue;
            front.push(j);
            if (front.length >= limit) return front;
          }
        }
        return front;
      }

      // 按纬度折算面积，以相隔最远的两端估算跨度，跨经度接缝时同样成立。
      function measure(cells: readonly number[]) {
        let area = 0, tip = cells[0], span = 0;
        for (let pass = 0; pass < 2; pass++) {
          const x = (tip % W) + 0.5, y = Math.floor(tip / W) + 0.5;
          for (const i of cells) {
            const row = Math.floor(i / W) + 0.5;
            if (pass === 0) area += Math.sin((Math.PI * row) / H);
            const distance = km(x, y, (i % W) + 0.5, row);
            if (distance > span) {
              span = distance;
              tip = i;
            }
          }
        }
        return { areaKm2: Math.round(area * cellKm * Math.PI * Rkm / H), spanKm: Math.round(span + cellKm) };
      }
      // 只有原始地形生成器改写海陆。后置的六种巨景从可行点抽取，尊重明确的指定组合。
      const giants = new Set<string>();
      if (M) {
        const settings = M.settings;
        const eligible = [...candidates.keys()].filter(id=>G.DataNaturals.BY_ID[id].kit === 'giant');
        if(settings.ancient==='custom'){
          for(const kind of settings.ancientKinds!)giants.add('magic-'+kind);
        }else if(eligible.length && !settings.ancientCount){
          const rng = G.Noise.mulberry32(M.seed ^ 0x691ccb72);
          const rare = settings.ancient==='rare' && !P.ancient && rng()<.17*settings.intensity;
          if(rare || settings.ancient==='mixed')giants.add(eligible[Math.floor(rng()*eligible.length)]);
        }
      }
      for (const [id, areas] of candidates) {
        const proto = G.DataNaturals.BY_ID[id],
          giant = proto.kit === "giant",
          terrain = proto.kit === "terrain";
        if (giant && !giants.has(id)) continue;
        const mask = terrain ? 1 << belts.indexOf(id) : 0;
        const reach = terrain ? Math.max(3, Math.min(11, proto.effect.radius / cellKm)) : 0;
        // 先比较入口周围能否形成连片地貌。达到规模后仍按地貌特征和魔力强弱选址。
        const target = Math.round(3.5 * reach);
        const ranked = [...areas.values()].map(({ cell, score }) => ({
          cell, score, size: terrain ? footprint(cell, mask, reach, target).length : 0,
        }));
        ranked.sort((a, b) => b.size - a.size || b.score - a.score);
        let count = 0;
        for (const { cell: i } of ranked) {
          const x = (i % W) + 0.5,
            y = Math.floor(i / W) + 0.5;
          const radius = giant
            ? Math.max(6, Math.min(W * 0.024, 580 / cellKm))
            : 2.5;
          if (
            !canPlace(x, y, proto) ||
            M?.sites.some(
              (s) =>
                km(s.x, s.y, x, y) < cellKm * ((s.metrics.radius || 3) + radius),
            )
          )
            continue;
          const cells = terrain ? footprint(i, mask, reach, 420) : undefined;
          if (cells && cells.length < 5) continue;
          if (out.some((other:{x:number; y:number; metrics:{radius?:number;giant?:boolean}})=>
                (giant || other.metrics.giant) && km(other.x,other.y,x,y)<cellKm*((other.metrics.radius||3)+radius))) continue;
          const heading =
            Math.atan2(
              elev[i + W] - elev[i - W],
              elev[i - (i % W) + wrapX((i % W) + 1)] -
                elev[i - (i % W) + wrapX((i % W) - 1)],
            ) +
            Math.PI / 2;
          const dimensions = cells ? measure(cells) : undefined;
          const metrics = {
            elev: elev[i],
            radius: dimensions ? dimensions.spanKm / (2 * cellKm) : radius,
            score: 0.78,
            ...(dimensions || { spanKm: Math.round(radius * cellKm * 2) }),
            giant,
            cells,
          };
          if (habitats && cells) for (const n of cells) habitats[n] = 0;
          out.push({ proto: id, x, y, metrics, heading });
          if (++count >= (giant ? 1 : qScale(proto.quota[1]))) break;
        }
      }
    }

    // 地貌在城市选址之前测量，历史和地图沿用这些场址。
    function survey(P: any, Cl: any, Hy: any, cfg: any, labels: readonly { type: string; x: number; y: number; h: number }[], geo?: GeoWorldData, M?: MagicHabitat) {
        const D = G.DataNaturals;
        const space = geography(P, cfg);
        const { W, H, Rkm, wrapX, wrapD, qScale, out, canPlace } = space;
        const N = W * H, elev = P.elev, lake = Hy.lake, q = Hy.q;
        const halfIdx = (x: number, y: number) => (y >> 1) * (W >> 1) + (x >> 1);
        function addNat(proto: any, x: any, y: any, metrics: any, heading?: any): any {
            const site = { proto: proto.id, x: wrapX(x), y, metrics, heading };
            out.push(site);
            return site;
        }
        // 1. 世界极峰（峰名/雪峰中海拔最高且分散分布）
        {
            const p = D.BY_ID['nat-summit'];
            const peaks = labels.filter((l: any): any => (l.type === 'peak' || l.type === 'snow') && l.h > 2600).sort((a: any, b: any) => b.h - a.h);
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
                    if (tp !== 0) continue; // 汇聚/俯冲带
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
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    if (!lake[i] || seen[i]) continue;
                    const shore = new Set();
                    const st = [i]; seen[i] = 1;
                    let cnt = 0, sx = 0, sy = 0, area = 0;
                    const x0 = x;
                    while (st.length) {
                        const u: any = st.pop(), ux = u % W, uy = (u / W) | 0;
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
            const dls = (Hy.deltas || []).slice().sort((a: any, b: any) => (b.q || b.size || 0) - (a.q || a.size || 0));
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
        if (geo && geo.geoV>=2) landscapeSites(P, Cl, Hy, geo, M, space);
        return out;
    }

    const inhabited = (c: any): any => c && !c.ruined && c.pop > 0 && c.tier !== 'site';
    // 现世地形修改后，按当前城市表重连树中城与港口，不能沿用历史城址的下标。
    function linkAncientCities(nat: any, cities: any) {
        const tree = nat.proto === 'magic-worldtree';
        if (!tree && nat.proto !== 'magic-ringsea') return;
        const role = tree ? 'root' : 'strait';
        const port = cities.findIndex((c: any): any => inhabited(c) && c.ancientPort === role);
        const town = tree ? cities.findIndex((c: any): any => inhabited(c) && c.treeCity) : -1;
        if (town >= 0) nat.treeCity = town;
        const linked = [town, port, ...(nat.cities || [])].filter(i => i >= 0);
        nat.cities = [...new Set(linked)].slice(0, 3);
    }

    function build(world: any, Hc?: any): any {
        const D = G.DataNaturals;
        if (!D || !world || !world.P || !world.Hy || !world.Cl || !world.Cv) return [];
        const { P, Hy, Cl, Cv, cfg } = world;
        const { W, H, wrapX, wrapD, km, qScale, out, canPlace } = geography(P, cfg);
        const elev = P.elev;
        const regF = Hc && Hc.regionF;
        const regAt = (x: any, y: any) => {
            if (!regF) return 0;
            const yy = Math.max(0, Math.min(H - 1, Math.floor(y)));
            const xx = Math.floor(wrapX(x));
            return regF[yy * W + xx] || 0;
        };

        // 计算一个简易斜率与文化归属查询
        const halfW = Cv.W || (W >> 1), halfH = Cv.H || (H >> 1);
        const halfIdx = (x: any, y: any) => {
            const hx = Math.max(0, Math.min(halfW - 1, Math.floor(wrapX(x) * halfW / W)));
            const hy = Math.max(0, Math.min(halfH - 1, Math.floor(Math.max(0, Math.min(H - 1, y)) * halfH / H)));
            return hy * halfW + hx;
        };
        const labels = Cv.labels || [];
        const riverNames = Cv.riverNames || [];

        const nearestLabel = (x: any, y: any, types: any, maxKm: any) => {
            let best = null, bd = maxKm;
            for (const l of labels) {
                if (types && !types.includes(l.type)) continue;
                const d = km(x, y, l.x, l.y);
                if (d < bd) { bd = d; best = l; }
            }
            return best;
        };
        const nearestRiver = (x: any, y: any, maxKm: any) => {
            let best = null, bd = maxKm;
            for (const rv of riverNames) {
                if (!rv || !rv.name) continue;
                const d = km(x, y, rv.x, rv.y);
                if (d < bd) { bd = d; best = rv; }
            }
            return best;
        };
        const nearestCity = (x: any, y: any, maxKm: any) => {
            let best = null, bd = maxKm;
            for (const c of (Cv.cities || [])) {
                if (!c || !c.name) continue;
                const d = km(x, y, c.x, c.y);
                if (d < bd) { bd = d; best = c; }
            }
            return best;
        };
        const usedNames = new Set();
        const pickName = (proto: any, x: any, y: any, rawName: any, metrics: any) => {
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

        const geoMetaAt = (proto: any, x: any, y: any, metrics: any, axis: any): any => {
            const ix = Math.floor(wrapX(x)), iy = Math.max(1, Math.min(H - 2, Math.floor(y)));
            const at = (xx: any, yy: any) => elev[Math.max(0, Math.min(H - 1, yy)) * W + Math.floor(wrapX(xx))];
            const dx = at(ix - 1, iy) - at(ix + 1, iy), dy = at(ix, iy - 1) - at(ix, iy + 1);
            const river = ['nat-waterfall', 'nat-canyon', 'nat-delta'].includes(proto.id)
                ? nearestRiverSegment(world, x, y) : null;
            const fallback = (dx || dy) ? Math.atan2(dy, dx) : parseInt(hashHex(`${proto.id}:${ix}:${iy}`), 16) / 0xffffff * Math.PI * 2;
            const heading = axis?.heading ?? river?.heading ?? fallback;
            const widthM = axis?.widthM ?? (river ? 2.1 * Math.sqrt(river.q) : Math.sqrt(metrics.areaKm2 || 1) * 8 + Math.sqrt(metrics.q || 0) * 4);
            return { heading, widthM: Math.max(30, Math.min(1000, widthM)),
                reliefM: Math.max(0, metrics.drop || metrics.relief || metrics.elev || 0), isIce: !!metrics.isIce, hasHolyShrine: false };
        };
        const addNat = (proto: any, x: any, y: any, metrics: any, rawName: any, axis?: any): any => {
            const qx = Math.round(wrapX(x) * 2), qy = Math.round(y * 2);
            const id = 'n_' + hashHex(`${proto.id}:${qx}:${qy}`);
            const name = pickName(proto, x, y, rawName, metrics);
            const text = proto.desc
                .replace('{name}', name)
                .replace('{elev}', Math.round(metrics.elev || 0).toLocaleString('zh-CN'))
                .replace('{drop}', Math.round(metrics.drop || 0).toLocaleString('zh-CN'))
                .replace('{area}', Math.round(metrics.areaKm2 || 0).toLocaleString('zh-CN'));
            const item: any = {
                id, proto: proto.id, cat: proto.cat, glyph: proto.glyph, col: proto.col,
                name, alias: [], x: wrapX(x), y, r: regAt(x, y),
                metrics, geoMeta: geoMetaAt(proto, x, y, metrics, axis), holyRel: -1, notes: [],
                text, legend: proto.legend || '',
                prestige: Math.min(100, proto.prestige + Math.min(10, Math.round((metrics.score || 0) * 10)))
            };
            out.push(item);
            return item;
        };

        const sites = Cv.hist?.terrainSites || survey(P, Cl, Hy, cfg, labels, world.Geo, world.M);
        const riverNamesByType: any = {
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
                item.text = `${item.name}盘踞于高寒极境，万年蓝冰顺山谷缓缓推移，海拔约 ${Math.round(metrics.elev).toLocaleString('zh-CN')} 米，罕有人迹。`;
            }
        }

        // 8. 海峡与两座港城共用选址。以最终城市索引建立联系，避免另画同名聚落。
        {
            const p = D.BY_ID['nat-strait'], sites = Cv.hist?.straitSites || [];
            let count = 0;
            for (const site of sites) {
                if (count >= qScale(p.quota[1])) break;
                const { x, y, heading, width } = site;
                const banks = site.cells.map((cell: any): any => Cv.hist.settlements.findIndex((s: any): any => s.cell === cell));
                const ports = banks.map((i: any): any => Cv.cities[i]);
                if (ports.some((c: any): any => !c?.coastal || c.ruined || !(c.pop > 0) || Math.hypot(wrapD(c.x-x),c.y-y)>6)) continue;
                const offset = (c: any): any => heading ? wrapD(c.x-x) : c.y-y;
                if (offset(ports[0])*offset(ports[1]) >= 0 || !canPlace(x, y, p)) continue;
                const nl = nearestLabel(x, y, ['strait'], 220);
                const widthM = km(x,y,x + Math.sin(heading)*width,y + Math.cos(heading)*width)*1000;
                const passage = addNat(p, x, y, { score: .7 }, nl?.name, { heading, widthM });
                passage.geoMeta.banks = banks;
                passage.text = passage.name + '两岸各据一座港城。过往商船在岬角之间收帆转向，两港之间另有短程船只往返接驳客货。';
                count++;
            }
        }
        // 绿洲和两岸港口在定居阶段共用真实城址。
        {
            const pOas = D.BY_ID['nat-oasis'];
            for (const o of Cv.hist?.oasisSites || []) {
                const city = Cv.hist.settlements.findIndex((s: any): any => s.cell === o.cell);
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

        function publish(sites: any): any {
            const out: any[] = [];
            for (const site of sites) {
                const nat: any = { ...site, r: regAt(site.x, site.y), notes: [], geoMeta: { ...site.geoMeta } };
                const fixed = nat.geoMeta.banks || (nat.proto === 'nat-oasis' ? [nat.city] : null);
                if (fixed && !fixed.every((i: any): any => inhabited(Cv.cities[i]))) continue;
                if (nat.proto === 'nat-oasis' && Cv.cities[nat.city].pop < G.HistoryAdministration.minTownPopulation) continue;
                const areas = new Set(nat.regions);
                const links: any[] = [];
                Cv.hist?.settlements.forEach((s: any, i: any) => {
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

    // 地表原格到聚落格的投影与选址、通路和历史共用。相邻的四格只结算一次。
    function terrainFootprint(cells: readonly number[], width: number): Set<number> {
        const local = new Set<number>();
        const full = 2 * width;
        for (const cell of cells) {
            local.add(Math.floor(cell / (2 * full)) * width + Math.floor((cell % full) / 2));
        }
        return local;
    }

    // 地貌只提取一次。历史使用同一组位置，终局再关联实际存续的城镇与圣山。
    function prepare(world: any, R: any) {
        const sites = build(world), h = world.Cv.hist;
        const { W, H, cellKm } = h;
        const factors = () => new Float32Array(R.nR + 1).fill(1);
        R.nature = { carry: factors(), drought: factors(), flood: factors(), oasisTowns: [] };
        for (const site of sites) {
            const effect = influence(site);
            const areas = new Set<number>();
            const add = (cell: number) => {
                const r = R.regionOf[cell];
                if (r > 0 && R.weight[r] > 0) areas.add(r);
            };
            if (site.metrics.cells) {
                for (const cell of terrainFootprint(site.metrics.cells, W)) if (h.land[cell]) add(cell);
            } else if (site.shore) {
                site.shore.forEach(add);
                delete site.shore;
            } else if (site.geoMeta.banks) {
                for (const i of site.geoMeta.banks) add(h.settlements[i].cell);
            } else if (site.proto === 'nat-oasis') {
                add(h.settlements[site.city].cell);
                R.nature.oasisTowns.push(site.city);
            } else {
                const x = site.x / 2, y = site.y / 2;
                const radius = G.DataNaturals.BY_ID[site.proto]?.kit ? effect.radius / cellKm : Math.max(1, effect.radius / cellKm);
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
                const changes: string[] = [];
                for (const [key, label] of [['carry','人口承载'], ['drought','旱灾损失'], ['flood','洪灾损失']]) {
                    const v = effect[key];
                    if (v) changes.push(label + (v > 0 ? '增加' : '减少') + Math.abs(v) + '%');
                }
                site.impact = [effect.reason, ...changes].join('，') + '。';
            } else {
                site.impact = '周边没有可供定居的地方。';
            }
        }
        return sites;
    }

    // 选址与寻路使用同一片陆地。河谷、崖脚和湖岸依实际地形取样。
    function siting(sites: any, grid: any) {
        const { W, H, cellKm, cosL, land, oceanCoast, lakeCoast, slopeN, e, order, wetStress, pot } = grid;
        const towns = new Float32Array(W * H);
        const roads = new Float32Array(W * H).fill(1);
        for (const site of sites) {
            const effect = influence(site);
            // 新增的局部胜景按千米范围计算，粗略世界中的一个格子可能比整个海湾还大。
            const radius = G.DataNaturals.BY_ID[site.proto]?.kit ? effect.radius : Math.max(effect.radius || 0, 1.65 * cellKm);
            const cx = site.x / 2, cy = site.y / 2;
            function weigh(i: number, dist: number) {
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
                    case 'nat-pinnacles':
                    case 'nat-sinkholes':
                    case 'nat-dunes':
                    case 'magic-skysteps':
                    case 'magic-amber':
                    case 'magic-saltglass':
                        road = core ? 1.8 : 1.15;
                        farmland = core ? .68 : .86;
                        town = core ? -.21 : -.03;
                        break;
                    case 'nat-mangrove':
                    case 'magic-tidemeadow':
                        road = 1.23;
                        town = core ? -.15 : .11;
                        farmland = core ? .75 : 1;
                        break;
                    case 'nat-travertine':
                    case 'magic-mistflowers':
                    case 'magic-skywater':
                        town = .12 * flat;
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
            if (site.metrics.cells) {
                for (const i of terrainFootprint(site.metrics.cells, W)) weigh(i, 0);
                continue;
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

    function influence(site: any) {
        const proto = G.DataNaturals.BY_ID[site.proto];
        if (proto?.kit) return proto.effect;
        if (site.cat === 'magic') {
            const effect=G.DataNaturals.BY_ID[site.proto].effect;
            if (site.metrics.manual) return {...effect,radius:site.metrics.radiusKm};
            return site.metrics.ancient ? {...effect,radius:site.metrics.spanKm*.56} : effect;
        }
        if (site.metrics.isIce) return { radius: 95, carry: -8, drought: -12, reason: '冰川挤占谷地，融水补给下游' };
        return EFFECTS[site.proto];
    }
    const EFFECTS: any = {
        'nat-oasis': { carry: 24, drought: -32, reason: '泉水供养绿洲城与往来商队' },
        'nat-strait': { carry: 12, reason: '两岸港城以商船转运为生' },
        'nat-greatlake': { carry: 12, drought: -18, reason: '湖滨渔场与灌溉水源养活沿岸聚落' },
        'nat-delta': { radius: 100, carry: 18, flood: 16, reason: '冲积沃土宜耕，低地易受水淹' },
        'nat-reef': { radius: 130, carry: 8, flood: -10, reason: '近岸礁群供给渔场，并消减风浪' },
        'nat-waterfall': { radius: 75, carry: 6, drought: -10, reason: '长流河水为沿岸村镇提供水力与灌溉' },
        'nat-summit': { radius: 125, carry: -12, reason: '高寒山岭压缩了可耕地' },
        'nat-volcano': { radius: 90, carry: 9, reason: '火山灰风化成肥沃的山麓农田' },
        'nat-mesa': { radius: 75, carry: -7, reason: '陡崖分隔台地，耕地零散' },
        'nat-canyon': { radius: 85, carry: -9, flood: 12, reason: '谷底狭窄，耕地有限，山洪易聚' },
        'nat-rift': { radius: 100, carry: 8, drought: -8, reason: '谷底聚水，冲积地宜于垦殖' },
        'nat-forest': { radius: 95, carry: -6, flood: -18, reason: '密林难以开垦，林地蓄水可减缓洪峰' }
    };

    G.NaturalWonders = { project, survey, siting, build, linkAncientCities, prepare, influence, hashHex, nearestRiverSegment, riverSite };
})(typeof self !== 'undefined' ? self : globalThis);
