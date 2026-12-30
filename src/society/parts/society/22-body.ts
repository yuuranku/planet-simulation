        function refineTransport(settlements: any, network: any, allSettlements: any, cityOut: any, state: any) {
            const { roads, allNodes, seaRoutes } = network;
            const roadOut: any = { trunk: [], regional: [], local: [], sea: [], rail: [], seaTrunk: [] };
            const routeList: any[] = [];
            // ---- 道路细化：在全分辨率地形上沿粗路线走廊重新寻路（贴合河谷、垭口与等高线） ----
            progressSoc(options.transportKinds?.length === 1 && options.transportKinds[0] === 'water' ? '人文 · 航道细化' : '人文 · 道路细化', 0.955);
            const FH = PSoc.H, FN = FW * FH, fcellKm = 2 * Math.PI * R / FW, fe = PSoc.elev;
            const stamp = new Int32Array(FN), dstamp = new Int32Array(FN), fdist = new Float64Array(FN), fpred = new Int32Array(FN);
            const fqth = qth;
            const eastWidth = Float64Array.from({ length: FH }, (_: any, y: any) =>
                Math.max(.12, Math.cos(Math.PI * ((y + .5) / FH - .5))));
            const segDry = (ax: number, ay: number, bx: number, by: number): boolean => routeSurface.segment(ax, ay, bx, by, 0);
            const ptWet = (x: number, y: number) => routeSurface.medium(x, y) !== 0;
            const fullCenter = (j: number): [number, number] => [j % FW + .5, Math.floor(j / FW) + .5];
            const mediumAtCenter = new Int8Array(FN).fill(-2);
            const centerMedium = (j: number) => mediumAtCenter[j] === -2 ? (mediumAtCenter[j] = routeSurface.medium(...fullCenter(j))) : mediumAtCenter[j];
            const cWet = (j: number) => centerMedium(j) !== 0;
            const edgeSeen = new Uint8Array(FN), edgeOpen = new Uint8Array(FN);
            function clearEdge(i: number, j: number, d: number, medium: number) {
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
            const roadFactor = (j: any) => siting.roads[(Math.floor(j / FW) >> 1) * WSoc + ((j % FW) >> 1)];
            const groundCost = new Float32Array(FN);
            function ffr(j: number) {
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
            function mainGround(j: any) {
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
            function corridor(pts: any, rad: any) {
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
            const cellAtF = (p: any) => Math.min(FH - 1, Math.max(0, Math.floor(p[1]))) * FW + ((Math.floor(p[0]) % FW) + FW) % FW;
            // Only replace a run of vertices when the direct connection to the actual
            // settlement stays on land. The last validated grid centre is kept otherwise.
            function attach(line: any, point: any, start: any) {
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
            const chaikin = (a0: any, clear: any) => {
                let a: any = Array.from(a0);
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
            const refineStats: any = { fine: 0, wide: 0, unreachable: 0, merged: 0, ms: 0 }, tRoad0 = Date.now();
            // Re-run at full resolution in progressively wider corridors without changing transport mode.
            // toNet：支路——碰到已修好的道路即止（真正接在路上，不靠事后找最近点）
            // 搜索串行执行。Heap 只读取 n 以内的元素，pop 会重写 top。
            const hp: { n: number; top: number; push(key: number, value: number): void; pop(): number } =
                Reflect.construct(Heap, [4096]);
            // 城址到格心的接入只取决于地表与水陆类型。仅在本轮细化内复用，同一城的海港和湖港分开。
            const terminalCells = new Map<string, number>();
            function refine(cells: any, pa: any, pb: any, imp: any, water: any, toNet?: any) {
                if (!cells.length)
                    return null;
                const main = !water && imp !== 'local';
                const local = !water && !main;
                // 乡道可借用低代价谷道，直线距离会高估。按累计地形代价选路和入网点。
                const estimate = (dx: any, dy: any) => local ? 0 : Math.hypot(dx, dy);
                const ground = main ? mainGround : ffr;
                const medium = water ? (water === 'lake' ? 2 : 1) : 0;
                const passable: any = water ? ((j: any) => centerMedium(j) === medium && Cl.snow[j] !== 4) : null;
                const clear: any = water ? (ax: any, ay: any, bx: any, by: any) => {
                    if (!routeSurface.segment(ax, ay, bx, by, medium)) return false;
                    const dx = bx - ax - Math.round((bx - ax) / FW) * FW, dy = by - ay;
                    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 2));
                    for (let k = 0; k <= steps; k++) {
                        const x = (Math.floor(ax + dx * k / steps) % FW + FW) % FW;
                        if (Cl.snow[Math.floor(ay + dy * k / steps) * FW + x] === 4) return false;
                    }
                    return true;
                } : segDry;
                const pts = cells.map((c: any) => toFull(c));
                if (pa)
                    pts.unshift(pa);
                if (pb)
                    pts.push(pb);
                function endpoint(point: [number, number], terminal: readonly number[] | null | undefined) {
                    const key = terminal ? medium + '/' + point[0] + '/' + point[1] : null;
                    if (key !== null) {
                        const known = terminalCells.get(key);
                        if (known !== undefined) return known;
                    }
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
                    if (key !== null) terminalCells.set(key, best);
                    return best;
                }
                const start = endpoint(pts[0], pa), goal = endpoint(pts[pts.length - 1], pb);
                if (start < 0 || goal < 0)
                    return null;
                const allClear = (shape: any) => {
                    for (let j = 2; j < shape.length; j += 2)
                        if (!clear(shape[j - 2], shape[j - 1], shape[j], shape[j + 1]))
                            return false;
                    return true;
                };
                // 远洋/湖面快速路径：半分辨率已避开陆地与海冰，只要逐段实测完全在水中即可直接平滑输出，
                // 避免在开阔大洋上按海底起伏跑数万格全分辨率寻路；遇狭窄海峡或小岛时自动退回全分辨率细化
                if (water && cells.length >= 3) {
                    const direct: any[] = [];
                    const pushPt = (cx: any, cy: any) => {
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
                        const bx = pb[0] + Math.round(((line.at(-2) as any) - pb[0]) / FW) * FW;
                        line = Float32Array.from([ax, pa[1], ...line, bx, pb[1]]);
                        refineStats.fine++;
                        return line.length >= 4 ? [line] : null;
                    }
                }
                const gy = (goal / FW) | 0, gx = goal - gy * FW, sy0 = (start / FW) | 0, sx0 = start - sy0 * FW;
                const search = (rad: any) => {
                    routeId++;
                    const nC = corridor(pts, rad);
                    stamp[start] = routeId;
                    stamp[goal] = routeId;
                    hp.n = 0;
                    const cap = Math.max(60000, nC * 10);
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
                const coords: any[] = [];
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
                const smooth = water ? chaikin(line, clear) : shapeRoad(PSoc, Hy, line, imp, clear);
                // shapeRoad 仅在整条细化线通过同一 clear 时返回新对象。
                if ((!water && smooth !== line) || allClear(smooth))
                    line = smooth;
                else if (smooth === line || !allClear(line))
                    return null;
                if (water) {
                    const ax = pa[0] + Math.round((line[0] - pa[0]) / FW) * FW;
                    const bx = pb[0] + Math.round(((line.at(-2) as any) - pb[0]) / FW) * FW;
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
            function followTerrain(line: any, imp: any) {
                const local=imp==='local', step=local ? .30 : .38;
                const pts=[line[0],line[1]];
                for(let i=2;i<line.length;i+=2) {
                    const ax=line[i-2],ay=line[i-1],dx=line[i]-ax,dy=line[i+1]-ay;
                    const n=Math.ceil(Math.hypot(dx,dy)/step);
                    for(let k=1;k<=n;k++)pts.push(ax+dx*k/n,ay+dy*k/n);
                }
                const height=(x: any, y: any) =>{
                    const z=G.Noise.surfaceRaw(fe,FW,FH,x,y);
                    return z+relief(x,y,2,Math.min(70,16+Math.max(0,z)*.04));
                };
                const river=(x: any, y: any) =>Hy.q[Math.floor(y)*FW+((Math.floor(x)%FW+FW)%FW)]>=fqth;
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
            function branchOnPlain(ax: any, ay: any, bx: any, by: any) {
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
            const dCoastF = (j: any) => { const y = (j / FW) | 0, x = j - y * FW; for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                const yy = y + oy;
                if (yy < 0 || yy >= FH)
                    continue;
                if (fe[yy * FW + ((x + ox) % FW + FW) % FW] > 0)
                    return 1;
            } return 9; };
            const landAnchors = new Map();
            const posOfNode = (nd: any) => {
                if (!nd)
                    return null;
                if (nd.s)
                    return nd.s.fx !== undefined ? [nd.s.fx, nd.s.fy] : toFull(nd.cell);
                if (nd.kind === 'junction')
                    return null; // 支路的终点由实际路网决定
                if (!landAnchors.has(nd.cell)) {
                    const point = landRoadAnchor(toFull(nd.cell), FW, FH, (x: any, y: any) => !ptWet(x, y) && ffr(cellAtF([x, y])) !== Infinity);
                    landAnchors.set(nd.cell, point);
                }
                return landAnchors.get(nd.cell);
            };
            // 修路顺序：干道 → 区域道路 → 地方道路 → 支路（新设县城接入路网）；后修的就近并入先修的
            {
                const rank = (r: any) => (allNodes[r.b] && allNodes[r.b].kind === 'junction') ? 3 : r.imp === 'trunk' ? 0 : r.imp === 'regional' ? 1 : 2;
                const order = roads.map((_r: unknown, k: any) => k).sort((p: any, q2: any) => rank(roads[p]) - rank(roads[q2]) || p - q2);
                function buildRoad(r: any, k: any) {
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
                    const repairs: any = (localRoadPlan as any)(allNodes, built, reserve, 0);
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
                if (reserve?.length) marketRoads(allNodes, built, reserve, density, meanDensity, cfg.transport, WSoc, (r: any) => {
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
            const weldStats: any = { welded: 0, open: 0, maxGap: 0 }, weldLinks: any[] = [];
            {
                const CELL = 4, grid = new Map(), gk = (x: any, y: any) => Math.floor(y / CELL) * 65536 + Math.floor((((x % FW) + FW) % FW) / CELL);
                const segs: any[] = []; // [route, lineIdx]
                fineByRoute.forEach((ls: any, k: any) => ls.forEach((l: any, li: any) => {
                    const id = segs.push([k, li]) - 1;
                    const seen = new Set();
                    const add = (x: any, y: any) => { const kk = gk(x, y); if (!seen.has(kk)) {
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
                const RKw: any = { trunk: 0, regional: 1, local: 2 };
                const nearestOn = (x: any, y: any, self: any, R: any) => {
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
                fineByRoute.forEach((ls: any, k: any) => {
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
            weldStats.verified = weldLinks.filter((x: any) => x.status === 'connected').length;
            weldStats.unresolved = weldLinks.filter((x: any) => x.status !== 'connected').length;
            roads.forEach((r: any, k: any) => { for (const l of fineByRoute.get(k))
                roadOut[r.imp].push(l); });
            // 集镇吸附到实际路线上（全分辨率）。
            {
                const lines = roadOut.trunk.concat(roadOut.regional, roadOut.local);
                allSettlements.forEach((st: any, ci: any) => {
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
                    if (bd < 7 && (sitePixel(bx,by)===sitePixel(c.x,c.y) || !occupiedSites.has(sitePixel(bx,by))) && settlementClimateAt(settlementTerrain, bx, by) && G.Noise.coastSurface(PSoc.elev, FW, PSoc.H, bx, by) > 0.2 && G.Noise.surface(Hy.lakeSoft, FW, PSoc.H, bx, by) < 0.35) {
                        occupiedSites.delete(sitePixel(c.x,c.y));
                        occupiedSites.add(sitePixel(bx,by));
                        c.x = bx;
                        c.y = by;
                    }
                });
            }
            // A shipping record owns one continuous, validated polyline between two actual settlements.
            const seaLanes: any[] = [], builtSea: any[] = [];
            const connectedPorts = new Set();
            function publishLane(r: any) {
                const A = settlements[r.a], B = settlements[r.b];
                const lines = refine(r.cells, [A.fx, A.fy], [B.fx, B.fy], r.imp, r.lake ? 'lake' : true);
                if (!lines?.length)
                    return;
                for (const l of lines) {
                    roadOut.sea.push(l);
                    if (r.imp === 'trunk')
                        roadOut.seaTrunk.push(l);
                }
                const sheltered = r.lake || (r.km <= 840 && r.cells.every((c: number) => dCoast[c] * cellKm <= 120));
                connectedPorts.add(r.a);
                connectedPorts.add(r.b);
                // 通航窗口与最有利风季分开。春分是 0，全年无偏好的湖线、动力线记 -1。
                let open = 4095;
                if (geoSoc && !r.lake) {
                    const { cW, cH } = geoSoc.identity;
                    for (const line of lines) for (let k = 0; k < line.length; k += 2) {
                        const x = (Math.floor(line[k]) % FW + FW) % FW;
                        const y = Math.max(0, Math.min(FH - 1, Math.floor(line[k + 1])));
                        if (!geoSoc.surface.marineClass[y * FW + x]) continue;
                        const ci = Math.floor(y * cH / FH) * cW + Math.floor(x * cW / FW);
                        open &= ~geoSoc.coarse.iceMonthMask[ci];
                    }
                }
                const seasonMask = (open & 14 ? 1 : 0) | (open & 112 ? 2 : 0) |
                    (open & 896 ? 4 : 0) | (open & 3073 ? 8 : 0);
                const neutral = r.lake || (cfg.endYear || 0) >= 4780;
                seaLanes.push({ sheltered, imp: r.imp, sa: r.a, sb: r.b, km: Math.round(r.km),
                    flow: r.flow || 'coastal', oneWay: !!r.oneWay,
                    ...(cfg.geoV >= 2 ? { season: neutral ? -1 : r.season ?? -1, seasonMask, allYear: open === 4095 }
                        : { season: r.season || 0 }), lines });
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
                const key = (x: any, y: any) => (Math.round(x * 4) % (FW * 4) + FW * 4) % (FW * 4) + ',' + Math.round(y * 4); // 经度接缝：河段端点可落在 0..W 之外，按经度取模比对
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
                const bucket = new Map(), bx = (x: any) => Math.floor((((x % FW) + FW) % FW) / 4);
                for (let r = 0; r < nRch; r++)
                    for (let k = ro[r]; k < ro[r + 1]; k++)
                        if (rp[k * 7 + 2] >= NAVQ) {
                            const b = bx(rp[k * 7]) + ':' + Math.floor(rp[k * 7 + 1] / 4);
                            let L = bucket.get(b);
                            if (!L)
                                bucket.set(b, L = []);
                            L.push(k, r);
                        }
                const head = new Int32Array(nRch).fill(-1), users: any = Array.from({ length: nRch }, () => []);
                allSettlements.forEach((st: any, si: any) => {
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
                const queue: any[] = [];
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
            function traceRoute(r: any, lines: any, a: any, b: any) {
                const cells: any[] = [];
                let km = 0, climb = 0;
                const record = (x: any, y: any) => {
                    const c = Math.min(HSoc - 1, Math.max(0, Math.floor(y / 2))) * WSoc + ((Math.floor(x / 2) % WSoc) + WSoc) % WSoc;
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
            const roadRecords = (() => { const idxOf = new Map(allSettlements.map((s: any, k: any) => [s, k])); return roads.map((r: any, k: any) => { const A = allNodes[r.a], B = allNodes[r.b]; return { imp: r.imp, a: A ? A.cell : -1, b: B ? B.cell : -1, sa: A && A.s && idxOf.has(A.s) ? idxOf.get(A.s) : -1, sb: B && B.s && idxOf.has(B.s) ? idxOf.get(B.s) : -1, cells: r.cells, lines: fineByRoute.get(k) }; }).filter((r: any) => r.lines.length); })();
            return { roadOut, routeList, seaLanes, builtSea, riverLanes, refineStats, weldStats, weldLinks, roadRecords };
        }
