  // 星球推演 · 城市生成器源码/src/wharf-roads.ts
  // 清理岔路、合并路口后，图中仍可能保留已无道路的原市心节点。
  function liveMarketNode(g: any,node: number,x: number,y: number): number {
    if (g.degree(node)) return node;
    let best=node, distance=Infinity;
    for (let n=0;n<g.nodeCount;n++) if (g.degree(n)) {
      const d=Math.hypot(g.x[n]-x,g.y[n]-y);
      if (d<distance) { best=n; distance=d; }
    }
    return best;
  }
  function connectedNodes(g: any, start: number): Set<number> {
    const nodes: Set<number> = /* @__PURE__ */ new Set([start]), stack: number[] = [start];
    while (stack.length) {
      const node2 = stack.pop()!;
      for (const e of g.adj[node2]) {
        if (!g.alive[e]) continue;
        const next = g.other(e, node2);
        if (!nodes.has(next)) {
          nodes.add(next);
          stack.push(next);
        }
      }
    }
    return nodes;
  }
  interface RoadConnection {
    x: number;
    y: number;
    d: number;
    gate: true | LandingGate;
  }
  function roadConnection(c: any, connected: Set<number>, x: number, y: number, radius: number, width: number): RoadConnection | null {
    const g = c.g;
    let best: RoadConnection | null = null;
    for (const e of g.edgesNear(x - radius, y - radius, x + radius, y + radius)) {
      const a = g.ea[e], b = g.eb[e];
      if (g.ebridge[e] || !connected.has(a) && !connected.has(b)) continue;
      const t = projSeg(x, y, g.x[a], g.y[a], g.x[b], g.y[b]);
      const rx = g.x[a] + (g.x[b] - g.x[a]) * t, ry = g.y[a] + (g.y[b] - g.y[a]) * t;
      const d = Math.hypot(x - rx, y - ry);
      if (d > radius || best && d >= best.d || !c.site.segDry(rx, ry, x, y, width / 2, 2) || !c.clearOfMoat(rx, ry, x, y, width / 2)) continue;
      const access = landingAccess(c.fort, rx, ry, x, y);
      if (access) best = { x: rx, y: ry, d, gate: access };
    }
    return best;
  }
  function attach(c: any, source: RoadConnection, x: number, y: number, w: number): number {
    const g = c.g;
    let node2 = g.locate(source.x, source.y, 0.03);
    if (typeof source.gate === "object") {
      node2 = g.addSegment(node2, source.gate.x, source.gate.y, w, 2, false, 0.03);
      installSideGate(c.fort, source.gate);
    }
    if (Math.hypot(g.x[node2] - x, g.y[node2] - y) > 0.03) node2 = g.addSegment(node2, x, y, w, 2, false, 0.03);
    g.nodeKeep[node2] = 3;
    return node2;
  }
  function connectWharves(c: any, shore: number[], normals: number[], built: any, square: boolean, quayWidth: number, cargo: number[]): any[] {
    const g = c.g, width = square ? c.p.wStreet : clamp(c.p.wStreet*.74,4,5.5);
    // 港镇腹地可能在根脊或岩坡另一侧。延长可勘察的接驳路，沿用相同的陆路净空和城门检查。
    const feeder = c.input.city.ancientPort ? 420 : 105;
    const offset = square ? quayWidth * 0.5 + 9 : width/2 + 3.8;
    let connected = connectedNodes(g, c.marketNode);
    const land = (i: number, d: number): [number, number] => [shore[2 * i] - normals[2 * i] * d, shore[2 * i + 1] - normals[2 * i + 1] * d];
    const quays: any[] = [];
    for (let first = 0; first < built.length; ) {
      if (!built[first]) {
        first++;
        continue;
      }
      let end = first + 1;
      while (end < built.length && built[end]) end++;
      // 城墙与海岸间有多个货位时共用一条短驳街，避免每座栈桥各穿一道城墙。
      const anchors = cargo.filter((i: number) => i > first && i < end);
      if (square || anchors.length > 1) {
        let i = first, parallel = false;
        while (i < end) {
          const clippedStart = parallel;
          parallel = false;
          const strip3 = [land(i, offset)];
          for (; i < end; i++) {
            const a = strip3[strip3.length - 1], b = land(i + 1, offset);
            if (!c.site.segDry(...a,...b,width/2,3) || !c.clearOfMoat(...a,...b,width/2) || landingAccess(c.fort,...a,...b) !== true) break;
            if (!square) {
              const pad = width/2 + c.wallW/2 + .6;
              if (c.fort && c.fort.wall !== "open" && (c.fort.dWall(...a, pad+2) < pad || c.fort.dWall(...b, pad+2) < pad)) break;
            }
            // 方城也共用既有滨水街，避免在岸路旁挤入平行的第二条驳街。
            const dx=b[0]-a[0], dy=b[1]-a[1];
            parallel = g.edgesNear(a[0]-16, a[1]-16, a[0]+16, a[1]+16).some((e: number) => {
              const u=g.ea[e], v=g.eb[e], x=g.x[u], y=g.y[u], xx=g.x[v], yy=g.y[v];
              return Math.abs(dx*(xx-x)+dy*(yy-y)) > .86*Math.hypot(dx,dy)*Math.hypot(xx-x,yy-y)
                && distSegSeg(...a,...b,x,y,xx,yy) < (g.ew[e]+width)/2+6;
            });
            if (parallel) break;
            strip3.push(b);
          }
          i++;
          if (strip3.length < (square ? 2 : 8)) continue;
          let tie: RoadConnection | null = null, centre = 0;
          for (let k = 0; k < strip3.length; k++) {
            const at2 = strip3[k], link: RoadConnection | null = roadConnection(c, connected, at2[0], at2[1], tie?.d ?? (square ? 360 : feeder), width);
            if (link && (!tie || link.d < tie.d)) {
              tie = link;
              centre = k;
            }
          }
          if (!tie) continue;
          // 驳街在弯岸让开平行街后，另一端仍可向前接回街网。铺路前查找，避免吸附到自身。
          const join = (k: number, next: number, clipped: boolean): RoadConnection | null => {
            if (!square || !clipped || k === centre) return null;
            const [x, y] = strip3[k], [u, v] = strip3[next];
            const link = roadConnection(c, connected, x, y, 3 * width, width);
            if (!link || link.gate !== true || Math.hypot(link.x - tie.x, link.y - tie.y) < 3 * width) return null;
            return (x-u)*(link.x-x) + (y-v)*(link.y-y) > .65 * Math.hypot(x-u,y-v) * link.d ? link : null;
          };
          const last = strip3.length - 1;
          const startLink = join(0, 1, clippedStart), endLink = join(last, last-1, parallel);
          const root = attach(c, tie, strip3[centre][0], strip3[centre][1], width);
          for (const step of [-1, 1]) {
            let node2 = root;
            for (let k = centre + step; k >= 0 && k < strip3.length; k += step) {
              node2 = g.addSegment(node2, strip3[k][0], strip3[k][1], width, 1, false, 0.15);
              g.nodeKeep[node2] = 3;
            }
            const link = step < 0 ? startLink : endLink;
            if (link && g.degree(node2) === 1) g.addSegment(node2, link.x, link.y, width, 1, false, 0.03);
          }
          quays.push({ pts: strip3.flat(), w: width });
          connected = connectedNodes(g, c.marketNode);
        }
      }
      // 先看实际可装卸的泊位，再按岸线分段接街。货运优先对正栈桥，普通渡头就近接入。
      const count = Math.max(1, Math.ceil((end - first) / 15), anchors.length);
      let reached = false;
      for (let zone = 0; zone < count; zone++) {
        const cut = (k: number): number => anchors.length === count ? Math.floor((anchors[k-1] + anchors[k]) / 2) : first + Math.floor((end-first)*k/count);
        const a = zone ? cut(zone) : first, b = zone+1 < count ? cut(zone+1) : end;
        const berth = anchors.find((i: number) => i >= a && i < b);
        const roadWidth = berth === undefined ? 4.5 : clamp(width, 4.5, 6.5);
        let best: any = null;
        for (let i = a; i < b; i++) {
          for (const inset of [roadWidth / 2 + 1.15, roadWidth / 2]) {
            const left = land(i, inset), right = land(i + 1, inset);
            const [x, y] = i === berth ? left : [(left[0]+right[0])/2, (left[1]+right[1])/2];
            const link = roadConnection(c, connected, x, y, square ? 55 : feeder, roadWidth);
            if (!link) continue;
            const transfer = berth === undefined ? Math.abs(i - (a+b-1)/2) * 0.8 : Math.hypot(x-shore[2*berth], y-shore[2*berth+1]);
            const score = link.d + transfer;
            if (!best || score < best.score) best = { link, x, y, score };
            break;
          }
        }
        if (!best) continue;
        attach(c, best.link, best.x, best.y, roadWidth);
        // 无墙渡镇沿现成接驳路布置靠岸街坊，桥根十米留给上下船和装卸。
        if (c.p.smallScale && (!c.fort || c.fort.wall === "open") && best.link.d >= 32) {
          const {x,y,link} = best;
          const at = (d: number): number[] => [x+(link.x-x)*d/link.d, y+(link.y-y)*d/link.d];
          quays.push({pts:[...at(10),...at(Math.min(72,link.d-3))],w:roadWidth});
        }
        reached = true;
      }
      if (!reached) built.fill(0, first, end);
      first = end;
    }
    return quays;
  }

