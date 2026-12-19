    function weatherVectors(K: any, P: any, Hy: any) {
      const { cW, cH } = K, f = P.W / cW;
      const winds = K.U.map((U: any, s: number) => { const a: number[] = []; for (let y = 3; y < cH; y += 7)
          for (let x = 3; x < cW; x += 7) {
              const i = y * cW + x;
              a.push((x + 0.5) * f, (y + 0.5) * f, U[i], K.V[s][i]);
          } return Float32Array.from(a); });
      return { weatherGridWidth: cW, winds, currents: oceanCurrentLines(K, P, Hy) };
    }
    function pressureOverlays(K: any, W: number, D: any, push: any) {
        const { cW, cH } = K, f = W / cW;
        D.isobars = [];
        K.Pr.forEach((Pp: any, si: number) => {
            push(() => {
                const sm = GWor.Climate.blur(Pp, cW, cH, 3, 2);
                const lv: number[] = [];
                for (let p = 984; p <= 1036; p += 4)
                    lv.push(p);
                const lines = contours(sm, cW, cH, lv, f).map((c: any) => ({ level: c.level, pts: c.pts }));
                const ext: number[] = [];
                for (let y = 10; y < cH - 10; y += 3)
                    for (let x = 0; x < cW; x += 3) {
                        const v = sm[y * cW + x];
                        let mx = true, mn = true;
                        for (let dy = -12; dy <= 12 && (mx || mn); dy += 3)
                            for (let dx = -12; dx <= 12; dx += 3) {
                                if (!dx && !dy)
                                    continue;
                                const yy = y + dy;
                                if (yy < 0 || yy >= cH)
                                    continue;
                                const w = sm[yy * cW + (x + dx + cW) % cW];
                                if (w >= v)
                                    mx = false;
                                if (w <= v)
                                    mn = false;
                            }
                        if (mx && v > 1016)
                            ext.push((x + 0.5) * f, (y + 0.5) * f, 1, v);
                        if (mn && v < 1006)
                            ext.push((x + 0.5) * f, (y + 0.5) * f, -1, v);
                    }
                D.isobars[si] = { lines, ext: Float32Array.from(ext) };
            });
        });
    }
    function topicZones(P: any, Cl: any, Hy: any, Cv: any, riverNames: any, Z: any, push: any, geographyOnly: boolean = false, cfg: any = null, soloSoil: any) {
        const cw = Cv.W, ch = Cv.H, N = cw * ch, FW = P.W, land = Cv.land, ice = Cv.ice;
        const full = (A: any, none: any) => { const o = new Int16Array(N); for (let y = 0; y < ch; y++)
            for (let x = 0; x < cw; x++) {
                const v = A[(2 * y) * FW + 2 * x];
                o[y * cw + x] = v === none || !land[y * cw + x] ? -1 : v;
            } return o; };
        const blur = (F: any) => blurPopulationGrid(F, cw, ch);
        const binned = (F: any, th: number[], mask: (i: number) => boolean) => { const B = blur(F), o = new Int16Array(N); for (let i = 0; i < N; i++) {
            if (!mask(i)) {
                o[i] = -1;
                continue;
            }
            let c = 0;
            while (c < th.length && B[i] >= th[c])
                c++;
            o[i] = c;
        } return o; };
        const cat = (A: any) => { const o = new Int16Array(N); for (let i = 0; i < N; i++)
            o[i] = land[i] && A[i] >= 0 ? A[i] : -1; return o; };
        const MIN = Math.max(6, Math.round(N / 90000));
        const dry = (i: number) => land[i] && !ice[i]; // 干燥掩码：pop/agri/habit/veg 注记只落在无冰陆地上
        // 每类注记一个任务：与其它覆盖层一起分块推进，避免一次性算完阻塞瓦片渲染
        if (!geographyOnly) {
            push(() => { Z.species = zoneLabels(cat(Cv.species), cw, ch, MIN, 160); });
            push(() => { Z.culture = zoneLabels(cat(Cv.culture), cw, ch, MIN, 160); });
            if (Cv.dejure)
                push(() => { Z.dejure = zoneLabels(cat(Cv.dejure), cw, ch, MIN, 200); });
            if (Cv.dejureRoot)
                push(() => { Z.dejureRoot = zoneLabels(cat(Cv.dejureRoot), cw, ch, MIN, 200); });
            push(() => { Z.language = zoneLabels(cat(Cv.language), cw, ch, MIN, 200); });
            push(() => { Z.religion = zoneLabels(cat(Cv.religion), cw, ch, MIN, 160); });
            push(() => {
                if (GWor.AdminSys) {
                    const ord = GWor.AdminSys.ORDER, sysOf = Cv.countries.map((k: any) => ord.indexOf(GWor.AdminSys.mapClass(k))), o = new Int16Array(N);
                    for (let i = 0; i < N; i++) {
                        const k = Cv.country[i];
                        o[i] = k >= 0 ? sysOf[k] : -1;
                    }
                    Z.system = zoneLabels(o, cw, ch, MIN, 200);
                }
            });
            push(() => { const o = new Int16Array(N); for (let i = 0; i < N; i++) {
                const k = Cv.country[i];
                o[i] = k < 0 ? -1 : Cv.gov[i] >= 171 ? 0 : Cv.gov[i] >= 87 ? 1 : 2;
            } Z.govern = zoneLabels(o, cw, ch, MIN * 2, 160); });
            push(() => {
                const F = Cv.populationDensitySmoothed, thresholds = Cv.stats.populationDensityBreaks;
                const cls = new Int16Array(N);
                for (let i = 0; i < N; i++) {
                    if (!dry(i) || !(Cv.popDensity[i] > 0)) {
                        cls[i] = -1;
                        continue;
                    }
                    if (Cv.stats.populationDensityUniform) {
                        cls[i] = 2;
                        continue;
                    }
                    let c = 0;
                    while (c < thresholds.length && (c === 0 ? F[i] > thresholds[c] : F[i] >= thresholds[c]))
                        c++;
                    cls[i] = c;
                }
                Z.pop = zoneLabels(cls, cw, ch, MIN * 2, 160);
            });
        }
        push(() => { Z.agri = zoneLabels(binned(Cv.agri, [0.2, 0.45, 0.7], dry), cw, ch, MIN * 2, 160); });
        push(() => { Z.habit = zoneLabels(binned(Cv.hab, [0.2, 0.45, 0.7], dry), cw, ch, MIN * 2, 160); });
        push(() => { const v = new Float32Array(N); for (let y = 0; y < ch; y++)
            for (let x = 0; x < cw; x++)
                v[y * cw + x] = Cl.veg[(2 * y) * FW + 2 * x] / 255; Z.veg = zoneLabels(binned(v, [0.25, 0.5, 0.75], dry), cw, ch, MIN * 2, 160); });
        push(() => { Z.koppen = zoneLabels(full(Cl.koppen, 255), cw, ch, MIN, 200); });
        push(() => { Z.soil = zoneLabels(full(GWor.Soil.of({ P, Cl, Hy, cfg, soloSoil }).type, 255), cw, ch, MIN, 200); });
        push(() => { Z.biome = zoneLabels(full(Cl.biome, 255), cw, ch, MIN, 200); });
        push(() => {
            const bas = full(Hy.basinId, 0), named: Map<any, any> = new Map(), RV = Hy.rivers;
            (riverNames || []).forEach((rn: any, ri: number) => {
                const st = RV.stems && rn.stem !== undefined ? RV.stems[rn.stem] : null;
                if (!st)
                    return;
                const r = st.r[0], k = Math.max(RV.offs[r], RV.offs[r + 1] - 3);
                const x = RV.pts[k * 7], y = RV.pts[k * 7 + 1], id = Hy.basinId[Math.min(P.H - 1, y | 0) * FW + ((x | 0) % FW + FW) % FW];
                if (id && !named.has(id))
                    named.set(id, ri);
            });
            for (let i = 0; i < N; i++)
                if (bas[i] >= 0 && !named.has(bas[i]))
                    bas[i] = -1;
            Z.basin = zoneLabels(bas, cw, ch, MIN, 160).map((z: any) => Object.assign(z, { ri: named.get(z.c) }));
        });
    }
    // Hydrology keeps one overlapping flow cell on both sides of a longitude split.
    // Its two independently meandered copies must become one centerline on the map.
    function joinRiverWraps(rivers: any, wraps: any, W: number) {
        if (!wraps.length)
            return rivers;
        const { pts, offs } = rivers, cuts: Map<any, any> = new Map();
        const cut = (r: number) => {
            if (!cuts.has(r))
                cuts.set(r, { first: offs[r], stop: offs[r + 1] });
            return cuts.get(r);
        };
        for (const r of wraps) {
            let a = offs[r + 1] - 1, b = offs[r + 1];
            if (a < offs[r] || b >= offs[r + 2])
                continue;
            const edge = pts[a * 7] > W / 2 ? W : 0, other = W - edge, dir = edge ? 1 : -1;
            // A real lake/sea mouth may have been clipped back before the meridian.
            if (dir * (pts[a * 7] - edge) < 0 || dir * (pts[b * 7] - other) > 0)
                continue;
            while (a >= offs[r] && dir * (pts[a * 7] - edge) >= 0)
                a--;
            while (b < offs[r + 2] && dir * (pts[b * 7] - other) <= 0)
                b++;
            if (a < offs[r] || b >= offs[r + 2])
                continue;
            const left = pts[a * 7] - edge, right = pts[b * 7] - other, t = -left / (right - left);
            const end = new Float32Array(7);
            end[0] = edge;
            for (let c = 1; c < 7; c++)
                end[c] = pts[a * 7 + c] + (pts[b * 7 + c] - pts[a * 7 + c]) * t;
            const start = end.slice();
            start[0] = other;
            const joinCell = rivers.cells[t < 0.5 ? a : b];
            Object.assign(cut(r), { stop: a + 1, end, endCell: joinCell });
            Object.assign(cut(r + 1), { first: b, start, startCell: joinCell });
        }
        if (!cuts.size)
            return rivers;
        const offsets = new Int32Array(offs.length);
        for (let r = 0; r + 1 < offs.length; r++) {
            const s = cuts.get(r);
            offsets[r + 1] = offsets[r] + (s ? s.stop - s.first + Number(!!s.start) + Number(!!s.end) : offs[r + 1] - offs[r]);
        }
        const cells = new Int32Array(offsets[offsets.length - 1]);
        const out = new Float32Array(cells.length * 7);
        for (let r = 0; r + 1 < offs.length; r++) {
            const s = cuts.get(r);
            let i = offsets[r] * 7;
            if (s?.start) {
                out.set(s.start, i);
                cells[i / 7] = s.startCell;
                i += 7;
            }
            out.set(pts.subarray((s?.first ?? offs[r]) * 7, (s?.stop ?? offs[r + 1]) * 7), i);
            cells.set(rivers.cells.subarray(s?.first ?? offs[r], s?.stop ?? offs[r + 1]), i / 7);
            if (s?.end) {
                out.set(s.end, offsets[r + 1] * 7 - 7);
                cells[offsets[r + 1] - 1] = s.endCell;
            }
        }
        return { ...rivers, pts: out, cells, offs: offsets };
    }
    // Every navigable section is a suffix of a physical reach. Only project an
    // exact match, so a new terrain draft cannot reassign an old shipping lane.
    function riverLaneViews(Hy: any, lines: any) {
        const result: Map<any, any> = new Map(), raw = Hy.rivers, view = Hy.riversView;
        if (!view || !Hy.riverWraps.length || !lines.length)
            return result;
        const candidates: Map<any, any> = new Map(), affected: Set<any> = new Set();
        for (const r of Hy.riverWraps) {
            affected.add(r);
            affected.add(r + 1);
        }
        for (const r of affected) {
            const end = (raw.offs[r + 1] - 1) * 7;
            if (end < raw.offs[r] * 7 || view.offs[r + 1] <= view.offs[r])
                continue;
            const key = raw.pts[end] + ',' + raw.pts[end + 1];
            if (!candidates.has(key))
                candidates.set(key, []);
            candidates.get(key).push(r);
        }
        for (const line of lines) {
            const reaches = candidates.get(line.at(-2) + ',' + line.at(-1));
            if (!reaches)
                continue;
            for (const r of reaches) {
                const head = raw.offs[r + 1] - line.length / 2;
                if (head < raw.offs[r] || !line.every((v: any, i: number) => raw.pts[(head + (i >> 1)) * 7 + (i % 2)] === v))
                    continue;
                const first = view.offs[r], stop = view.offs[r + 1], pts = view.pts;
                let next = first, projected: number[] = [];
                if (head !== raw.offs[r]) {
                    // A port can start midway along a reach. Keep that precise position
                    // when the duplicate cell at the upstream end has been cut away.
                    let best = Infinity;
                    for (let k = first + 1; k < stop; k++) {
                        const a = (k - 1) * 7, b = k * 7, x = pts[a], y = pts[a + 1], dx = pts[b] - x, dy = pts[b + 1] - y;
                        const t = Math.max(0, Math.min(1, ((line[0] - x) * dx + (line[1] - y) * dy) / (dx * dx + dy * dy || 1)));
                        const px = x + t * dx, py = y + t * dy, d = (line[0] - px) ** 2 + (line[1] - py) ** 2;
                        if (d < best) {
                            best = d;
                            projected = [px, py];
                            next = t === 1 ? k + 1 : k;
                        }
                        if (d === 0)
                            break;
                    }
                }
                for (let k = next; k < stop; k++)
                    projected.push(pts[k * 7], pts[k * 7 + 1]);
                result.set(line, Float32Array.from(projected));
                break;
            }
        }
        return result;
    }
    // Match genuine mouths to the visible sea/lake shore. Physical hydrology
    // and every social calculation retain the original reaches.
    function riversForView(P: any, Hy: any) {
        const view = prepareRiverView(P, Hy);
        const edits = Hy.riverWidthsByCell, ownerByCell = Hy.riverEditsByCell, nativeByStart = Hy.nativeRiverWidths;
        if (!ownerByCell.size && !nativeByStart.size) return view;
        const owners = new Uint16Array(view.cells.length);
        const editIds = Array.from(new Set([...ownerByCell.values(), ...Array.from(nativeByStart.values(), (reach: any) => reach.id)]));
        const ownerId: Map<any, any> = new Map(editIds.map((id: any, i: number) => [id, i + 1]));
        const widths: any = edits.size || nativeByStart.size ? new Float32Array(view.cells.length) : null;
        const tiers = view.tiers.slice();
        const vertexKey = (i: number) => GWor.Hydro.riverVertexKey(view.pts[i * 7], view.pts[i * 7 + 1], P.W);
        for (let r = 0; r < tiers.length; r++) {
            const a = view.offs[r], b = view.offs[r + 1];
            if (b - a < 2) continue;
            const candidate = nativeByStart.get(view.cells[a]);
            const native = candidate && candidate.first === vertexKey(a) ? candidate : null;
            for (let i = a; i < b; i++) {
                const cell = view.cells[i], id = native?.id ?? ownerByCell.get(cell);
                if (id === undefined) continue;
                owners[i] = ownerId.get(id);
                const metres = native ? native.vertices.get(vertexKey(i)) ?? native.byCell.get(cell) :
                    Hy.riverVertexWidths.get(id)?.get(vertexKey(i)) ?? edits.get(cell);
                if (metres === undefined) continue;
                widths[i] = metres;
                // Keep the whole drawn reach visible, including automatic-width stretches.
                if (i + 1 < b) tiers[r] = 0;
            }
        }
        return { ...view, widths, tiers, owners, editIds };
    }
    function prepareRiverView(P: any, Hy: any) {
        const R = Hy.rivers, W = P.W, H = P.H;
        if (!Hy.lakeRel)
            return joinRiverWraps(R, Hy.riverWraps, W);
        const seaV = (x: number, y: number) => GWor.Noise.coastSurface(P.elev, W, H, x, y, true), lakeV = (x: number, y: number) => GWor.Noise.coastSurface(Hy.lakeRel, W, H, x, y, true);
        const seaS = (x: number, y: number) => GWor.Noise.coastSurface(P.elev, W, H, x, y), lakeS = (x: number, y: number) => GWor.Noise.surface(Hy.lakeSoft, W, H, x, y);
        const pts = R.pts, offs = R.offs, out: number[] = [], cells: any[] = [], no = [0];
        // 显示湖面：湖岸零线以内；只在湖附近查（lakeRel 在离湖 6 格外恒为 300）
        const wetL = (x: number, y: number) => { const i = Math.min(H - 1, Math.max(0, y | 0)) * W + (((x | 0) % W) + W) % W; return Hy.lakeRel[i] < 300 && lakeV(x, y) <= 0; };
        const nearL = (x: number, y: number) => { if (wetL(x, y))
            return true; for (let a = 0; a < 8; a++)
            if (wetL(x + Math.cos(a * Math.PI / 4) * 0.3, y + Math.sin(a * Math.PI / 4) * 0.3))
                return true; return false; };
        // 两点是否在同一片显示湖面里：从起点在半格网格上泛洪（限窗口），碰到终点附近即为同一片
        const sameLake = (ax: number, ay: number, bx: number, by: number) => {
            const S = 2, Rw = 40, ox = Math.floor(ax * S) - Rw, oy = Math.floor(ay * S) - Rw, n = 2 * Rw + 1, seen = new Uint8Array(n * n), q: number[] = [];
            let tx = bx * S - ox;
            tx -= Math.round((tx - Rw) / (W * S)) * W * S;
            const ty = by * S - oy;
            const wetC = (cx: number, cy: number) => wetL((ox + cx + 0.5) / S, (oy + cy + 0.5) / S);
            for (let dy = -1; dy <= 1; dy++)
                for (let dx = -1; dx <= 1; dx++) {
                    const cx = Rw + dx, cy = Rw + dy;
                    if (!seen[cy * n + cx] && wetC(cx, cy)) {
                        seen[cy * n + cx] = 1;
                        q.push(cx, cy);
                    }
                }
            for (let h = 0; h < q.length && h < 2 * 6000; h += 2) {
                const cx = q[h], cy = q[h + 1];
                if (Math.abs(cx + 0.5 - tx) <= 1.6 && Math.abs(cy + 0.5 - ty) <= 1.6)
                    return true;
                for (let k = 0; k < 8; k++) {
                    const nx = cx + [1, 1, 0, -1, -1, -1, 0, 1][k], ny = cy + [0, 1, 1, 1, 0, -1, -1, -1][k];
                    if (nx < 0 || ny < 0 || nx >= n || ny >= n || seen[ny * n + nx])
                        continue;
                    seen[ny * n + nx] = 1;
                    if (wetC(nx, ny))
                        q.push(nx, ny);
                }
            }
            return false;
        };
        // 不该画的河段：岸上部分不到 0.4 格（湖里冒出的一截），或两端都贴着同一片湖、岸上不足 8 格（出湖又绕回同一片湖的短河）
        const strayInWater = (V: any) => {
            let dry = 0, len = 0;
            for (let k = 1; k < V.length; k++) {
                const ax = V[k - 1][0], ay = V[k - 1][1], dx = V[k][0] - ax, dy = V[k][1] - ay, L = Math.hypot(dx, dy), m = Math.max(1, Math.ceil(L / 0.2));
                len += L;
                for (let t = 0; t < m; t++) {
                    const u = (t + 0.5) / m, x = ax + dx * u, y = ay + dy * u;
                    if (!wetL(x, y) && seaV(x, y) > 0)
                        dry += L / m;
                }
            }
            const a = V[0], b = V[V.length - 1], la = nearL(a[0], a[1]), lb = nearL(b[0], b[1]);
            if (dry < 0.4 && dry < 0.5 * len && (la || lb))
                return true;
            return la && lb && dry < 8 && sameLake(a[0], a[1], b[0], b[1]);
        };
        const root = (f: (x: number, y: number) => number, ax: number, ay: number, bx: number, by: number) => { let a = 0, b = 1; for (let it = 0; it < 24; it++) {
            const m = (a + b) / 2;
            if (f(ax + (bx - ax) * m, ay + (by - ay) * m) > 0)
                a = m;
            else
                b = m;
        } const t = (a + b) / 2; return [ax + (bx - ax) * t, ay + (by - ay) * t]; };
        // 入海河段的最后几格若贴着海岸平行走、或笔直横穿一道尖岖（推演河口沿流向延伸去够格下岸线留下的），
        // 改从第一个“离海更近”的顶点直接顺坡入海：新的最后一段朝最近的海面，且不往回流。
        const nearestSea = (x: number, y: number, hx: number, hy: number, maxD: number) => {
            let best = Infinity, hit: any = null;
            const hl = Math.hypot(hx, hy) || 1;
            for (let a = 0; a < 24; a++) {
                const ca = Math.cos(a * Math.PI / 12), sa = Math.sin(a * Math.PI / 12);
                if ((ca * hx + sa * hy) / hl < -0.2)
                    continue;
                for (let t = 0.05; t <= Math.min(maxD, best); t += 0.05)
                    if (seaV(x + ca * t, y + sa * t) <= 0) {
                        if (t < best) {
                            best = t;
                            hit = root(seaV, x + ca * (t - 0.05), y + sa * (t - 0.05), x + ca * t, y + sa * t);
                        }
                        break;
                    }
            }
            return hit && { d: best, p: hit };
        };
        const mouthShortcut = (V: any) => {
            const n = V.length, e = V[n - 1];
            if (Math.abs(seaV(e[0], e[1])) > 3)
                return V; // 不是入海口
            const rest = new Float64Array(n);
            for (let k = n - 2; k >= 0; k--)
                rest[k] = rest[k + 1] + Math.hypot(V[k + 1][0] - V[k][0], V[k + 1][1] - V[k][1]);
            for (let k = 1; k < n - 1; k++) {
                if (rest[k] > 4.5 || rest[k] < 0.7)
                    continue;
                const x = V[k][0], y = V[k][1];
                if (seaV(x, y) > 70)
                    continue; // 离岸尚远
                const s = nearestSea(x, y, V[k + 1][0] - V[k - 1][0], V[k + 1][1] - V[k - 1][1], Math.min(1.4, rest[k] * 0.5));
                if (!s || s.d + 0.2 > rest[k] * 0.55)
                    continue;
                const last = e.slice();
                last[0] = s.p[0];
                last[1] = s.p[1];
                const out = V.slice(0, k + 1);
                const L = Math.hypot(last[0] - x, last[1] - y), m = Math.max(2, Math.floor(L / 0.2));
                // 新河段：二次贝塞尔，控制点沿原流向前伸——河道从原方向圆滑转向入海口；若弯进水里则退回直线
                const tx = V[k][0] - V[k - 1][0], ty = V[k][1] - V[k - 1][1], tl = Math.hypot(tx, ty) || 1;
                let cx = x + tx / tl * L * 0.4, cy = y + ty / tl * L * 0.4;
                const curve: any[] = [];
                for (let pass = 0; pass < 2; pass++) {
                    curve.length = 0;
                    let wet = false;
                    for (let j = 1; j <= m; j++) {
                        const u = j / (m + 1), a0 = (1 - u) * (1 - u), a1 = 2 * u * (1 - u), a2 = u * u, v = last.slice();
                        v[0] = a0 * x + a1 * cx + a2 * last[0];
                        v[1] = a0 * y + a1 * cy + a2 * last[1];
                        if (seaV(v[0], v[1]) <= 0)
                            wet = true;
                        curve.push(v);
                    }
                    if (!wet)
                        break;
                    cx = (x + last[0]) / 2;
                    cy = (y + last[1]) / 2;
                }
                for (const v of curve)
                    out.push(v);
                out.push(last);
                return out;
            }
            return V;
        };
        for (let r = 0; r + 1 < offs.length; r++) {
            let V: any[] = [];
            for (let v = offs[r]; v < offs[r + 1]; v++)
                V.push([...pts.subarray(v * 7, v * 7 + 7), R.cells[v]]);
            for (let pass = 0; pass < 2 && V.length >= 2; pass++) {
                if (pass)
                    V.reverse(); // 第二遍处理起点（出湖河段从湖岸起笔）
                const e = V[V.length - 1], x = e[0], y = e[1];
                // 端点已落在显示水面里（海或湖，按显示岸线判断）时一律截回岸上；否则只有推演岸线上的端点才往岸边补齐
                const f = seaV(x, y) <= 0 ? seaV : lakeV(x, y) <= 0 ? lakeV : Math.abs(seaS(x, y)) < 1 ? seaV : Math.abs(lakeS(x, y) - 0.5) < 0.02 ? lakeV : null;
                if (!f)
                    continue;
                if (f(x, y) <= 0) { // 伸进水里：沿河道往回找到最后一个岸上顶点，截在岸线上
                    let j = V.length - 2;
                    while (j >= 0 && f(V[j][0], V[j][1]) <= 0)
                        j--;
                    if (j < 0) {
                        V = [];
                        break;
                    } // 整段都在水面里（湖中冒出的一截河）：不画
                    if (V.length - j > 12)
                        continue;
                    const nx = V[j + 1][0], q = root(f, V[j][0], V[j][1], nx, V[j + 1][1]), last = V[j + 1].slice();
                    last[0] = q[0];
                    last[1] = q[1];
                    V = V.slice(0, j + 1);
                    V.push(last);
                }
                else { // 差一点到岸：沿末段流向延伸（最多 1.2 格），找不到再就近找岸线
                    const pv = V[V.length - 2], dx = x - pv[0], dy = y - pv[1], l = Math.hypot(dx, dy) || 1;
                    let hit = null;
                    for (let t = 0.03; t <= 1.2; t += 0.03) {
                        const qx = x + dx / l * t, qy = y + dy / l * t;
                        if (f(qx, qy) <= 0) {
                            hit = root(f, x + dx / l * (t - 0.03), y + dy / l * (t - 0.03), qx, qy);
                            break;
                        }
                    }
                    if (!hit) {
                        let bd = Infinity;
                        for (let a = 0; a < 16; a++) {
                            const ca = Math.cos(a * Math.PI / 8), sa = Math.sin(a * Math.PI / 8);
                            if (ca * dx + sa * dy < -0.2 * l)
                                continue;
                            for (let t = 0.03; t <= 0.8; t += 0.03)
                                if (f(x + ca * t, y + sa * t) <= 0) {
                                    if (t < bd) {
                                        bd = t;
                                        hit = root(f, x + ca * (t - 0.03), y + sa * (t - 0.03), x + ca * t, y + sa * t);
                                    }
                                    break;
                                }
                        }
                    }
                    if (hit) {
                        const nv = e.slice();
                        nv[0] = hit[0];
                        nv[1] = hit[1];
                        V.push(nv);
                    }
                }
            }
            if (V.length >= 2)
                V.reverse(); // 第二遍把河段反转过一次，恢复为上游 → 下游
            if (V.length >= 3 && !R.fixedMouths?.[r])
                V = mouthShortcut(V);
            if (V.length >= 2 && strayInWater(V))
                V = []; // 河段序号不变（分级、河名按序号取），只是不画
            for (const v of V) {
                for (let c = 0; c < 7; c++) out.push(v[c]);
                cells.push(v[7]);
            }
            no.push(out.length / 7);
        }
        return joinRiverWraps({ ...R, pts: Float32Array.from(out), cells: Int32Array.from(cells), offs: Int32Array.from(no) }, Hy.riverWraps, W);
    }
    const SALT: Record<string, number> = { t: 0x51ed27, c: 0x2c9277, w: 0x6a09e6, s: 0x3c6ef3, d: 0x1f83d9, h: 0x5be0cd };
    function stageConfig(cfg: any, k: string) {
        const roll = cfg.rolls?.[k];
        if (!(roll > 0))
            return cfg;
        const o = { ...cfg, seed: ((cfg.seed | 0) + Math.imul(roll | 0, 0x9e3779b1) + SALT[k]) | 0 };
        if (k === 'c') {
            const r = GWor.Noise.mulberry32(o.seed ^ 0x7f4a7c15);
            o.tempBias = cfg.tempBias + (r() * 2 - 1) * 1.6;
            o.moisture = cfg.moisture * (0.86 + 0.28 * r());
        }
        return o;
    }
    // The world builder and the editor use the same present-day human geography.
    function simulateHumanHistory(P: any, Cl: any, Hy: any, cfg: any, progress: (text: string, value: number) => void, creation: any, M: any, setSeasonal?: (value: unknown) => void) {
        const scale = creation ? (P.W / 2) / creation.W : 1;
        const sites = (rows: any) => rows?.map((c: any) => ({ ...c, x: c.x * scale, y: c.y * scale,
            existing: Number.isInteger(c.sourceIndex) || Number.isInteger(c.sourceCreation) }));
        const fixedCities = sites(creation?.cities), preserveCities = sites(creation?.cityAnchors);
        const countryDraft = creation?.layers.country && !creation.layers.province && creation.countries?.length
            ? { countries: creation.countries.map((c: any) => ({ creation: c.id, name: c.name })),
                land: creation.human.land, country: creation.human.layers.country, cities: fixedCities || [] } : null;
        const district = (k: any) => {
            if (!creation?.layers[k])
                return null;
            const W = P.W / 2, H = P.H / 2, src = creation.layers[k];
            const layer = creation.W === W && creation.H === H ? src : Int16Array.from({ length: W * H }, (_, i) => src[Math.floor((Math.floor(i / W) + 0.5) * creation.H / H) * creation.W + Math.floor((i % W + 0.5) * creation.W / W)]);
            const rows = creation[GWor.Creation.TABLE[k]].map((r: any) => r.origin ? { ...r, origin: [r.origin[0] * scale, r.origin[1] * scale] } : r);
            return { rows, layer };
        };
        const culture = district('culture'), language = district('language');
        const { generatedProvinces, ...Cv } = GWor.Society.run(P, Cl, Hy, stageConfig(cfg, 's'), progress, { M, transportCities: fixedCities, preserveCities, countryDraft,
            draftCultures: culture && { cultures: culture.rows, layer: culture.layer }, siteRegions: { language } });
        if (generatedProvinces) {
            const plan = generatedProvinces;
            const provinces = plan.provinces.map((p: any, id: number) => ({ id, name: p.name, country: plan.countries[p.country].creation }));
            creation = { ...creation, provinces, layers: { ...creation.layers, province: plan.province } };
        }
        // 世界创作底稿：玩家确认的人文设定替换人文推演的同名结果，作为历史推演的初始依据（未设置的图层照常自动生成）
        let cfgH = cfg;
        if (creation && GWor.CreationBridge) {
            progress('人文 · 载入创作设定', 0.958);
            const rep = GWor.CreationBridge.society({ P, Cl, Hy, Cv, cfg }, creation);
            if (rep.layers.includes('country'))
                cfgH = Object.assign({}, cfg, { countries: Math.max(1, Cv.countries.length) });
        }
        if (Cv.hist && cfg.rolls?.h > 0) {
            const h0 = Cv.hist.seed;
            Cv.hist.seedDawn = (h0 + Math.imul(cfg.rolls?.h | 0, 0x9e3779b1) + SALT['d']) | 0;
            Cv.hist.seed = (h0 + Math.imul(cfg.rolls?.h | 0, 0x9e3779b1) + SALT['h']) | 0;
        } // 历史重摇：文明兴起的先后与列国兴亡一起换
        // 历史与现在互为因果：从文明之初自由推演到现在，终局写回现在的地图（国家、省份、文化、宗教、国界省界）
        // The history solver keeps references to these rasters. Rebuild only on request,
        // and publish into the same objects without re-running the polity or its random stream.
        const mods = GWor.PlanetMods;
        const detach = mods?.on('history.stage', (event: { year: number; regions: Record<string, ArrayLike<number> & {fill(value:number):void; [index:number]:number}> }) => {
            let active = true;
            const rebuild = (edit: (elev: Float32Array) => unknown) => {
                if (!active) throw Error('地形重算只能在当前历史阶段内执行');
                if (!setSeasonal) throw Error('历史地形重算需要普通程序生成世界，不支持实测底图、编辑稿或魔法地貌');
                const elev = Float32Array.from(P.elev);
                const result = edit(elev);
                if (result && typeof result === 'object' && 'then' in result) throw Error('地形编辑必须同步完成');
                let minE = Infinity, maxE = -Infinity, changed = 0;
                for (let i = 0; i < elev.length; i++) {
                    if (!Number.isFinite(elev[i])) throw Error('工程高程无效');
                    minE = Math.min(minE, elev[i]);
                    maxE = Math.max(maxE, elev[i]);
                    if (elev[i] !== P.elev[i]) changed++;
                }
                if (!changed) return 0;
                const temp = { ...P, elev, minE, maxE };
                const scratch = { ...cfgH, systemState: structuredClone(cfgH.systemState) };
                const notify = (step: string) => progress('工程 · ' + step, .968);
                const { fields } = naturalWorld(temp, scratch, notify, null, false);
                fields.Hy.riversView = riversForView(temp, fields.Hy);
                const h = Cv.hist, r = event.regions;
                let totalArea = 0, sumDensity = 0;
                for (let i = 0; i < h.land.length; i++) {
                    if (!h.domain[i]) continue;
                    const area = h.area[Math.floor(i/h.W)];
                    totalArea += area;
                    sumDensity += area*h.density[i];
                }
                const grid = GWor.Society.run(temp, fields.Cl, fields.Hy, stageConfig(scratch,'s'), notify,
                    { geographyOnly:true, historyTerrain:{ density:h.density, meanDensity:sumDensity/Math.max(1,totalArea) } });
                // Region IDs, settlements and census rows index the original land cells.
                for (let i=0;i<grid.land.length;i++) {
                    if (h.land[i] && !grid.land[i] && r['regionOf'][i])
                        throw Error('工程将淹没既有历史区块，请先在地形生成阶段调整海陆分布');
                }
                Object.assign(P,temp);
                Object.assign(Cl,fields.Cl);
                Object.assign(Hy,fields.Hy);
                GWor.Soil.invalidate(Hy);
                h.fineElevation=P.elev;
                h.fineSnow=Cl.snow;
                h.snowLine=Cl.snowLine;
                setSeasonal(fields.K);
                for (const field of ['e','T','Pr','kop','biome','dCoast','hab','land','ice','domain','oceanCoast','order','weight','eN','slopeN','basin','aridity','excessWater','woodland','grazing'])
                    if (h[field] && grid[field]) h[field].set(grid[field]);
                h.pot.set(grid.agri);
                for (const field of ['pot','hab','eN','slope','T','Pr','arid','semiArid','river','riverCells','coast','weight','pasture','woodland'])
                    r[field].fill(0);
                for(let i=0;i<h.land.length;i++) {
                    const id = r['regionOf'][i];
                    if (!id) continue;
                    const n = r['cells'][id] || 1;
                    for (const field of ['pot','hab','eN','T','Pr']) r[field][id] += h[field][i]/n;
                    r['slope'][id] += h.slopeN[i]/n;
                    r['weight'][id] += h.weight[i];
                    const share = h.area[Math.floor(i/h.W)] / (r['area'][id] || 1) / 255;
                    r['pasture'][id] += share*h.grazing[i];
                    r['woodland'][id] += share*h.woodland[i];
                    if (h.kop[i]===3 || h.kop[i]===4) r['arid'][id]+=1/n;
                    if (h.kop[i]===5 || h.kop[i]===6) r['semiArid'][id]+=1/n;
                    if (h.oceanCoast[i]) r['coast'][id]=1;
                    if (h.order[i]>=3) r['riverCells'][id]+=1/n;
                    r['river'][id]=Math.max(r['river'][id],h.order[i]);
                }
                return changed;
            };
            try { mods.run('history.terrain', { ...event, rebuild }); }
            finally { active = false; }
        });
        let Hc;
        try {
            Hc = GWor.History.core({ P, Hy, Cl, Cv, M, cfg: cfgH }, progress);
        } finally {
            detach?.();
        }
        if (creation && GWor.CreationBridge) {
            progress('历史 · 对账到玩家确认的现在', 0.975);
            GWor.CreationBridge.reconcile({ P, Hy, Cl, Cv, M, cfg: cfgH }, Hc, creation);
        }
        progress('历史 · 写入当代疆域与聚落', 0.976);
        // 单图重摇统一在 finish 中执行，先留出可恢复的初始奇观。
        GWor.HistoryApply.apply({ P, Hy, Cl, Cv, M, cfg: { ...cfgH, soloRolls: {} } }, Hc);
        if (creation && GWor.CreationBridge)
            GWor.CreationBridge.afterApply({ P, Hy, Cl, Cv, M, cfg: cfgH }, creation);
        if (GWor.HistoryDejure && Hc.dejure)
            GWor.HistoryDejure.present({ Cv }, Hc); // 法理疆域：历史终年的最高法理头衔
        return { Cv, Hc, generatedProvinces };
    }
    function applyEarthPlates(P: any, survey: any) {
        if (survey.W !== P.cW || survey.H !== P.cH) throw Error('地球板块与地形网格不一致');
        const plate = survey.mask;
        const xOf = (lon: number) => (lon + 180) / 360 * P.W, yOf = (lat: number) => (90 - lat) / 180 * P.H;
        P.plate = plate;
        P.plates = survey.plates;
        P.bSegs = survey.segments.map((values: any) => Float32Array.from(values, (value: number, i: number) => i % 2 ? yOf(value) : xOf(value)));
        P.bMarks = Float32Array.from(survey.marks, (value: number, i: number) => i % 6 === 0 ? xOf(value) : i % 6 === 1 ? yOf(value) : value);
        P.terrainImport.geology = 'surveyed';
        return survey.plates.map((plate: any) => ({ ...plate, x: xOf(plate.lon), y: yOf(plate.lat) }));
    }
    function applyEarthRivers(P: any, Hy: any, geo: any, radius: number) {
        const { W, H } = P;
        const xOf = (lon: number) => (lon + 180) / 360 * W, yOf = (lat: number) => (90 - lat) / 180 * H;
        const wrap = (x: number) => (x % W + W) % W;
        const cellAt = (x: number, y: number) => Math.min(H - 1, Math.max(0, Math.floor(y))) * W + Math.floor(wrap(x));
        const water = (c: number) => Hy.lake[c] ? 2 : P.elev[c] <= 0 ? 1 : 0;
        const nearby = (cell: number, visit: (c: number) => void) => {
            const x = cell % W, y = Math.floor(cell / W);
            for (let row = Math.max(0, y - 1); row <= Math.min(H - 1, y + 1); row++)
                for (let dx = -1; dx <= 1; dx++)
                    visit(row * W + wrap(x + dx));
        };
        const outletAt = (cell: number) => {
            let best = water(cell);
            if (!best)
                nearby(cell, c => { const v = water(c); if (v && (!best || v < best)) best = v; });
            return best;
        };
        const flowAt = (cell: number, outlet: number) => {
            let best = cell;
            nearby(cell, c => {
                if ((water(c) === 0 || water(c) === outlet) && Hy.q[c] > Hy.q[best]) best = c;
            });
            return best;
        };
        const pts: number[] = [], cells: number[] = [], offs = [0], tiers: any[] = [], stems: any[] = [], outlets: number[] = [], ends: number[] = [], mouths: number[] = [], names: any[] = [];
        const seasonal = Hy.referenceDischarge;
        const cellKm = 2 * Math.PI * radius / W;
        for (const { name, tier, line } of geo.rivers) {
            const end = line.length - 2;
            const first = cellAt(xOf(line[0]), yOf(line[1])), last = cellAt(xOf(line[end]), yOf(line[end + 1]));
            const firstOutlet = outletAt(first), lastOutlet = outletAt(last);
            const qStart = Hy.q[flowAt(first, firstOutlet)], qEnd = Hy.q[flowAt(last, lastOutlet)];
            const gradient = Hy.filled[last] - Hy.filled[first];
            const reverse = firstOutlet !== lastOutlet && (firstOutlet === 1 || lastOutlet === 1)
                ? firstOutlet === 1 : qStart > qEnd * 1.6 || (qEnd <= qStart * 1.6 && gradient > 10);
            const start = reverse ? end : 0, stop = reverse ? 0 : end, step = reverse ? -2 : 2;
            const outlet = reverse ? firstOutlet : lastOutlet;
            let x = xOf(line[start]), y = yOf(line[start + 1]), km = 0, discharge = 0;
            for (let i = start; ; i += step) {
                const xx = xOf(line[i]), yy = yOf(line[i + 1]), dx = (xx - x + 1.5 * W) % W - W / 2;
                km += Math.hypot(dx * Math.cos(line[i + 1] * Math.PI / 180), yy - y) * cellKm;
                x += dx;
                y = Math.max(0, Math.min(H - 0.001, yy));
                const cell = cellAt(x, y), flowCell = flowAt(cell, i === stop ? outlet : 0);
                discharge = Hy.q[flowCell];
                pts.push(x, y, discharge);
                for (let season = 0; season < 4; season++)
                    pts.push(seasonal[season][flowCell]);
                cells.push(cell);
                if (i === stop) break;
            }
            const stem = tiers.length;
            stems.push({ r: [stem], q: discharge, tier, km, mouth: outlet === 1 ? 'ocean' : outlet === 2 ? 'lake' : 'conf' });
            offs.push(cells.length);
            tiers.push(tier);
            ends.push(outlet);
            outlets.push(reverse ? first : last);
            if (outlet === 1) mouths.push(wrap(x), y, discharge);
            if (name) {
                const mid = (Math.floor(end / 4)) * 2;
                names.push({ name, tier, stem, km, x: xOf(line[mid]), y: yOf(line[mid + 1]) });
            }
        }
        Hy.rivers = { pts: Float32Array.from(pts), cells: Int32Array.from(cells), offs: Int32Array.from(offs),
            tiers: Uint8Array.from(tiers), stems, outlets: Int32Array.from(outlets), ends: Uint8Array.from(ends), fixedMouths: null };
        Hy.mouths = mouths;
        Hy.riverWraps = [];
        Hy.referenceDischarge = null;
        return names;
    }
    function labelEarthTerrain(P: any, geo: any) {
        return geo.labels.map((l: any) => ({ name: P.newWorld && l.type === 'continent' && (l.name === '北美洲' || l.name === '南美洲') ? l.name + '（新大陆）' : l.name, type: l.type,
            x: (l.lon + 180) * P.W / 360, y: (90 - l.lat) * P.H / 180,
            size: l.level === 0 ? 140 : l.level === 1 ? 60 : 10, referenceLevel: l.level }));
    }
    const magicSeed = (cfg: any) => (cfg.seed ^ 0x6d1ae35b ^ Math.imul(cfg.magic.seed, 0x9e3779b1) ^ Math.imul(cfg.rolls?.m || 0, 0x85ebca6b)) | 0;
    // 编辑稿总以未施加魔法的高程为底。再次打开、移动和删除时不重复叠加地貌。
    function prepareMagicTerrain(P: any,cfg: any) {
        if (!cfg.magic?.enabled || !cfg.magic.terrain) return;
        const lakes=P.terrainImport?.lakes;
        P.magicBase={elev:P.elev.slice(), lakes:lakes?.slice()};
        if(lakes) P.lakeSeed=lakes.slice();
        if(cfg.magic.places) {
            const keys=GWor.DataNaturals.ancientKeys;
            const ancient=cfg.magic.places.flatMap((p: any)=>{
                const kind=GWor.DataNaturals.ancientKinds.find((k: any)=>keys[k]===p.kind);
                return kind ? [{...p,kind}] : [];
            });
            GWor.AncientPlacement.sculpt(P,cfg,magicSeed(cfg),ancient);
        } else shapeAncientLandforms(P,cfg);
        if(P.ancient && lakes) {
            // 海峡、环海和封闭盆地会改变水域连通性。保留未改动的高山湖。
            const next=GWor.TerrainImport.editedLakes(P.elev,P.W,P.H,P.magicBase.elev,lakes);
            for(let i=0;i<lakes.length;i++)
                lakes[i]=P.elev[i]>0 ? +(lakes[i] && P.elev[i]===P.magicBase.elev[i]) : +(next[i] || P.lakeSeed[i]);
        }
    }
    function shapeAncientLandforms(P: any, cfg: any) {
        const seed = magicSeed(cfg);
        let mode=cfg.magic.ancient;
        if (mode==='rare') {
            const rng=GWor.Noise.mulberry32(seed ^ 0x3f231ef2);
            if (rng() > .28*cfg.magic.intensity) return;
            mode=rng()<.5 ? 'tree' : 'ring';
        }
        if(mode==='none')return;
        const mixed=mode==='mixed', multi=mixed || mode==='custom';
        const kinds: any=mixed ? GWor.DataNaturals.ancientKinds.slice() :
            mode==='custom' ? GWor.DataNaturals.ancientKinds.filter((k: any)=>cfg.magic.ancientKinds.includes(k)) :
            mode==='both' ? ['ring','tree'] : [mode];
        const features: any={}, footprints: any[]=[];
        let target=kinds.length;
        const step=2*Math.PI/P.W;
        if (mixed) {
            const rng=GWor.Noise.mulberry32(seed ^ 0x2eb8022d);
            // 按纬圈真实面积计陆地。一处山环连同外围缓冲区约需两倍环内面积。
            let dry=0;
            for (let y=0;y<P.H;y++) {
                let n=0;
                for(let x=0;x<P.W;x++) if(P.elev[y*P.W+x]>0) n++;
                dry+=n*(Math.cos(y*step)-Math.cos((y+1)*step))*step;
            }
            const arc=Math.min(.047*2*Math.PI,1300/cfg.radius);
            const room=Math.floor(dry/(4*Math.PI*(1-Math.cos(arc))));
            target=cfg.magic.ancientCount || Math.min(2+Math.floor(rng()*3),Math.max(2,room));
            for(let i=kinds.length-1;i>0;i--) {
                const j=Math.floor(rng()*(i+1));
                [kinds[i],kinds[j]]=[kinds[j],kinds[i]];
            }
        }
        const selected: any[]=[];
        for (const kind of kinds) {
            selected.push(kind);
            const sea=kind==='ring' || kind==='basin';
            // 按整个塑形范围避让，留出海峡和板根的余量。球面距离自动跨越经线。
            const reach=(r: number)=>((kind==='tree'?2.45:sea?1.9:1.65)*r+2)*step;
            const free=multi && footprints.length ? (x: number,y: number,r: number)=>{
                const lat=Math.PI/2-(y+.5)*step, cos=Math.cos(lat);
                for(const other of footprints) {
                    const gap=reach(r)+other.arc;
                    const h=Math.sin((lat-other.lat)/2)**2+cos*other.cos*Math.sin((x-other.x)*step/2)**2;
                    if(h<Math.sin(gap/2)**2) return false;
                }
                return true;
            } : null;
            const input=multi ? {...cfg,magic:{...cfg.magic,ancient:kind}} : cfg;
            let shape: any;
            if (kind==='tree') shape=GWor.WorldTree.build(P,input,seed^0x4b916b6f,features.ring,free);
            else if (sea) shape=GWor.AncientSea.build(P,input,seed^(multi && kind==='basin'?0x37ebf721:0x3e4862ab),free);
            else if (kind==='rift' || kind==='shatter') shape=GWor.AncientFault.build(P,input,seed^(multi && kind==='shatter'?0x1ba97285:0x21c52613),free);
            else shape=GWor.AncientUplands.build(P,input,seed^Math.imul(0x9e3779b1,GWor.DataNaturals.ancientKinds.indexOf(kind)+1),free,target);
            if (!shape) continue;
            features[kind]=shape;
            const lat=Math.PI/2-((shape.centerY??shape.y)+.5)*step;
            footprints.push({x:shape.centerX??shape.x,lat,cos:Math.cos(lat),arc:reach(shape.radius)});
            if(footprints.length===target) break;
        }
        if(footprints.length) P.ancient=features;
        P.ancientSelection=mixed && footprints.length===target ? Object.keys(features) : selected;
        P.ancientTarget=target;
    }
    const deepLayers: Map<any, any> = new Map();
