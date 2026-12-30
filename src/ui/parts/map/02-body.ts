    MP.drawSeaArrows = function (this: any, ks: any, lv: any, compo: any) {
        const arr = this.d.seaFlow?.arrows;
        if (!arr || !arr.length)
            return;
        const c = this.ctx, v = this.view, s = v.s;
        c.save();
        c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        c.lineCap = 'round';
        c.lineJoin = 'round';
        const minGap = lv === 0 ? 48 : lv === 1 ? 36 : 26;
        const placed: [number, number][] = [];
        for (let i = 0; i < arr.length; i += 5) {
            const gx = arr[i], gy = arr[i + 1], ang = arr[i + 2], kind = arr[i + 3], imp = arr[i + 4];
            if (imp > 0 && lv < 1)
                continue;
            for (const k of ks) {
                const sx = v.x + (gx + k * this.W) * s, sy = v.y + gy * s;
                if (sx < -12 || sy < -12 || sx > this.vw + 12 || sy > this.vh + 12)
                    continue;
                if (placed.some(p => Math.abs(p[0] - sx) < minGap && Math.abs(p[1] - sy) < minGap))
                    continue;
                placed.push([sx, sy]);
                const sz = (imp === 0 ? 4.4 : 3.6) * (lv >= 2 ? 1.15 : 1);
                c.save();
                c.translate(sx, sy);
                c.rotate(ang);
                if (kind === 1) {
                    // 单向洋流/信风航标 ›
                    c.beginPath();
                    c.moveTo(-sz * 0.65, -sz * 0.65);
                    c.lineTo(sz * 0.55, 0);
                    c.lineTo(-sz * 0.65, sz * 0.65);
                    c.strokeStyle = compo ? 'rgba(240,233,214,.85)' : 'rgba(255,255,255,.85)';
                    c.lineWidth = 2.6;
                    c.stroke();
                    c.strokeStyle = compo ? 'rgba(42,74,98,.92)' : 'rgba(28,78,132,.9)';
                    c.lineWidth = 1.35;
                    c.stroke();
                }
                else {
                    // 季风冬夏往返航标 ‹ ›
                    c.beginPath();
                    c.moveTo(-sz * 0.2, -sz * 0.55);
                    c.lineTo(sz * 0.75, 0);
                    c.lineTo(-sz * 0.2, sz * 0.55);
                    c.moveTo(sz * 0.2, -sz * 0.55);
                    c.lineTo(-sz * 0.75, 0);
                    c.lineTo(sz * 0.2, sz * 0.55);
                    c.strokeStyle = compo ? 'rgba(240,233,214,.85)' : 'rgba(255,255,255,.82)';
                    c.lineWidth = 2.4;
                    c.stroke();
                    c.strokeStyle = compo ? 'rgba(30,96,108,.9)' : 'rgba(22,108,124,.88)';
                    c.lineWidth = 1.2;
                    c.stroke();
                }
                c.restore();
            }
        }
        c.restore();
    };
    // 桥梁：在道路与河流的实际交点，沿道路方向画两道护栏；只在该级道路与该级河流都显示时出现
    MP.drawBridges = function (this: any, ks: any, lv: any) {
        const c = this.ctx, v = this.view, s = v.s;
        if (this.app.topic() === 'compo') { // 综合地图：手绘拱桥——纸色桥面盖住河水，两道微微拱起的栏杆，四角外撇的桥头，驿道桥再加桥墩短竖
            c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
            c.lineCap = 'round';
            c.lineJoin = 'round';
            const zk = Math.min(1.5, 0.9 + 0.2 * Math.log2(Math.max(1, this.zoomRel())));
            for (const [x, y, ang, imp, wcls, tier] of this.roadView().bridges) {
                if (!bridgeVisible(imp, lv) || (tier !== undefined && tier > lv))
                    continue;
                for (const k of ks) {
                    const sx = v.x + (x + k * this.W) * s, sy = v.y + y * s;
                    if (sx < -20 || sy < -20 || sx > this.vw + 20 || sy > this.vh + 20)
                        continue;
                    G.CompoMap && G.CompoMap.drawBridge(c, sx, sy, ang, imp, wcls, zk, this.dpr);
                }
            }
            return;
        }
        c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        c.lineCap = 'butt';
        for (const [x, y, ang, imp, wcls, tier] of this.roadView().bridges) {
            if (!bridgeVisible(imp, lv) || (tier !== undefined && tier > lv))
                continue;
            const len = 2.6 + (wcls || 0) * 0.86, wid = [1.42, 1.16, .96][imp], ca = Math.cos(ang), sa = Math.sin(ang);
            for (const k of ks) {
                const sx = v.x + (x + k * this.W) * s, sy = v.y + y * s;
                if (sx < -8 || sy < -8 || sx > this.vw + 8 || sy > this.vh + 8)
                    continue;
                c.beginPath();
                c.moveTo(sx - ca * len, sy - sa * len);
                c.lineTo(sx + ca * len, sy + sa * len);
                c.lineWidth = wid * 2 + .6;
                c.strokeStyle = '#fff5d9';
                c.stroke();
                c.lineWidth = .72;
                c.strokeStyle = '#985638';
                for (const sd of [-1, 1]) {
                    const ox = -sa * wid * sd, oy = ca * wid * sd;
                    c.beginPath();
                    c.moveTo(sx - ca * len + ox, sy - sa * len + oy);
                    c.lineTo(sx + ca * len + ox, sy + sa * len + oy);
                    c.stroke();
                }
            }
        }
    };
    const currentPaths = new WeakMap();
    function currentCurves(data: any) {
        if (currentPaths.has(data)) return currentPaths.get(data);
        const { xy, anomaly, offsets, tier, lane, smooth, speed } = data;
        const threshold = G.Render.CURRENT_INK.threshold;
        const kindOf = (value: number) => value > threshold ? 1 : value < -threshold ? 2 : 0;
        const lengths = new Float64Array(anomaly.length), lines: any = [];
        for (let i: any = 0; i < tier.length; i++) {
            const start = offsets[i], end = offsets[i + 1];
            if (end - start < 2) continue;
            let x: any = xy[start * 2], y: any = xy[start * 2 + 1], x0: any = x, x1: any = x, y0: any = y, y1: any = y;
            const paths: any = [null, null, null], runs: any = [];
            let run: any, points: any = [];
            function finishStroke() {
                if (points.length < 2) return;
                const p = paths[run.kind] || (paths[run.kind] = new Path2D());
                p.moveTo(points[0][0], points[0][1]);
                for (let h: any = 1; h < points.length - 1; h++) {
                    const node = points[h], next = points[h + 1];
                    if (points[h - 1][2] && node[2] && next[2])
                        p.quadraticCurveTo(node[0], node[1], (node[0] + next[0]) / 2, (node[1] + next[1]) / 2);
                    else p.lineTo(node[0], node[1]);
                }
                const last = points[points.length - 1];
                p.lineTo(last[0], last[1]);
            }
            for (let j: any = start + 1; j < end; j++) {
                const nx = xy[j * 2], ny = xy[j * 2 + 1], dx = nx - x, dy = ny - y;
                const segment = Math.hypot(dx, dy);
                lengths[j] = lengths[j - 1] + segment;
                x0 = Math.min(x0, nx); x1 = Math.max(x1, nx);
                y0 = Math.min(y0, ny); y1 = Math.max(y1, ny);
                const a = anomaly[j - 1], b = anomaly[j];
                let prev: any = 0;
                const append = (t: any) => {
                    const kind = kindOf(a + (b - a) * (prev + t) * 0.5);
                    if (kind !== run?.kind) {
                        finishStroke();
                        points = [[x + dx * prev, y + dy * prev, smooth[j - 1]]];
                        run = { kind, from: j, d0: lengths[j - 1] + segment * prev };
                        runs.push(run);
                    }
                    points.push([x + dx * t, y + dy * t, smooth[j - 1] && smooth[j]]);
                    run.to = j;
                    run.d1 = lengths[j - 1] + segment * t;
                    prev = t;
                };
                if (kindOf(a) !== kindOf(b)) {
                    for (const limit of (b > a ? [-threshold, threshold] : [threshold, -threshold])) {
                        const t = (limit - a) / (b - a);
                        if (t > 0 && t < 1) append(t);
                    }
                }
                append(1);
                x = nx; y = ny;
            }
            finishStroke();
            lines.push({ tier: tier[i], strand: lane[i], speed: speed[i], runs, paths, x0, x1, y0, y1 });
        }
        lines.sort((a: any, b: any) => b.tier - a.tier || b.strand - a.strand);
        const cached: any = { lines, lengths };
        currentPaths.set(data, cached);
        return cached;
    }
    MapView.drawCurrentPaths = function (ctx: any, map: any, data: any) {
        if (!data?.tier?.length) return;
        const { W, vw, vh, dpr, view } = map, s = view.s, worldPixels = W * s;
        if (!(worldPixels > 0)) return;
        const inks = G.Render.CURRENT_INK, colors: any = [inks.neutral, inks.warm, inks.cold];
        const { lines, lengths } = currentCurves(data), { xy } = data;
        const level = worldPixels >= 2700 ? 2 : worldPixels >= 1250 ? 1 : 0;
        const scale = Math.max(.87, Math.min(1.45, (worldPixels / 1150) ** .16));
        const widths: any = [2.35 * scale, 1.55 * scale, 1.0 * scale];
        const left = (-9 - view.x) / s, right = (vw + 9 - view.x) / s;
        const top = (-9 - view.y) / s, bottom = (vh + 9 - view.y) / s;
        const heads = Array(9), alpha = ctx.globalAlpha;
        ctx.save();
        ctx.setLineDash([]);
        ctx.lineJoin = ctx.lineCap = 'round';
        for (const line of lines) {
            const { tier, strand, paths } = line;
            if (tier > level || (strand && worldPixels < 505) || line.y1 < top || line.y0 > bottom) continue;
            const coloredMin = tier ? 28 : 20, coloredGap = tier ? 110 : 95, coloredHead = tier ? 7.8 : 10.1;
            const first = Math.ceil((left - line.x1) / W), last = Math.floor((right - line.x0) / W);
            for (let k: any = first; k <= last; k++) {
                const tx = view.x + k * worldPixels;
                ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * tx, dpr * view.y);
                for (let kind: any = 0; kind < 3; kind++) {
                    const path = paths[kind];
                    if (!path) continue;
                    if (strand && !kind) continue;
                    const speedWeight = Math.max(.80, Math.min(1.24, .79 + .55 * line.speed));
                    const width = widths[tier] * (strand ? .44 : kind ? speedWeight : .52);
                    ctx.globalAlpha = alpha * (strand ? .79 : kind ? 1 : .45);
                    if (!strand && kind) {
                        ctx.strokeStyle = 'rgba(255,252,243,.83)';
                        ctx.lineWidth = (width + 1.10 * scale) / s;
                        ctx.stroke(path);
                    }
                    ctx.strokeStyle = colors[kind];
                    ctx.lineWidth = width / s;
                    ctx.stroke(path);
                }
                if (strand) continue;
                // One set of arrowheads describes the entire bundle. Anchor them to
                // warm/cold stretches so a short boundary current still shows its direction.
                for (const run of line.runs) {
                    const kind = run.kind, distance = run.d1 - run.d0, pixels = distance * s;
                    if (pixels < (kind ? coloredMin : 64) * scale) continue;
                    const gap = (kind ? coloredGap : 136) * scale;
                    const count = Math.max(1, Math.floor(pixels / gap));
                    const step = distance / count, phase = run.d0 + step * .55;
                    for (let j: any = run.from; j <= run.to; j++) {
                        const x = xy[2 * j - 2], y = xy[2 * j - 1], nx = xy[2 * j], ny = xy[2 * j + 1];
                        if (Math.max(x, nx) + k * W < left || Math.min(x, nx) + k * W > right ||
                            Math.max(y, ny) < top || Math.min(y, ny) > bottom) continue;
                        const d0 = lengths[j - 1], d1 = lengths[j], seg = d1 - d0;
                        if (seg <= 0) continue;
                        const dx = (nx - x) / seg, dy = (ny - y) / seg;
                        const firstHead = Math.max(0, Math.ceil((d0 - phase) / step));
                        for (let h: any = firstHead; h < count && phase + h * step < d1; h++) {
                            const along = phase + h * step - d0;
                            const sx = tx + (x + along * dx) * s, sy = view.y + (y + along * dy) * s;
                            if (sx < -9 || sx > vw + 9 || sy < -9 || sy > vh + 9) continue;
                            const id = tier * 3 + kind, p = heads[id] || (heads[id] = new Path2D());
                            const length = (kind ? coloredHead : 5.8) * scale, half = length * .36;
                            const ex = sx + dx * length * .45, ey = sy + dy * length * .45;
                            const bx = ex - dx * length, by = ey - dy * length;
                            p.moveTo(ex, ey);
                            p.lineTo(bx - dy * half, by + dx * half);
                            p.lineTo(bx + dx * length * .20, by + dy * length * .20);
                            p.lineTo(bx + dy * half, by - dx * half);
                            p.closePath();
                        }
                    }
                }
            }
        }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        for (let id: any = heads.length - 1; id >= 0; id--) {
            if (!heads[id]) continue;
            const kind = id % 3;
            ctx.globalAlpha = alpha * (kind ? 1 : .57);
            ctx.lineWidth = .85 * scale;
            ctx.strokeStyle = 'rgba(255,255,249,.78)';
            ctx.stroke(heads[id]);
            ctx.fillStyle = colors[kind];
            ctx.fill(heads[id]);
        }
        ctx.restore();
    };
    MapView.drawWindArrows = function (ctx: any, map: any, copies: any, arr: any, gridWidth: any) {
      if (!arr?.length) return;
      const { W, H, vw, vh, dpr, view } = map;
      const spacing = 7 * W / gridWidth;
      const every = Math.max(1, Math.ceil(42 / (view.s * spacing)));
      const path = new Path2D();
      for (let i: any = 0; i < arr.length; i += 4) {
        const gx = arr[i], gy = arr[i + 1];
        if (Math.floor(gx / spacing) % every || Math.floor(gy / spacing) % every) continue;
        const sy = view.y + gy * view.s;
        if (sy < -24 || sy > vh + 24) continue;
        const u = arr[i + 2], v = arr[i + 3], speed = Math.hypot(u, v);
        if (speed < 0.3) continue;
        // Equirectangular projection stretches an eastward kilometre at high latitude.
        const east = u / Math.max(.12, Math.sin(Math.PI * gy / H));
        const projected = Math.hypot(east, v), dx = east / projected, dy = -v / projected;
        const length = Math.min(23, 7 + speed * 1.35);
        for (const copy of copies) {
          const sx = view.x + (gx + copy * W) * view.s;
          if (sx < -24 || sx > vw + 24) continue;
          const ex = sx + dx * length / 2, ey = sy + dy * length / 2;
          path.moveTo(sx - dx * length / 2, sy - dy * length / 2);
          path.lineTo(ex, ey);
          path.moveTo(ex - dx * 4 - dy * 2.5, ey - dy * 4 + dx * 2.5);
          path.lineTo(ex, ey);
          path.lineTo(ex - dx * 4 + dy * 2.5, ey - dy * 4 - dx * 2.5);
        }
      }
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.lineWidth = 3.1;
      ctx.strokeStyle = 'rgba(255,255,250,.65)';
      ctx.stroke(path);
      ctx.lineWidth = 1.35;
      ctx.strokeStyle = '#37465a';
      ctx.stroke(path);
      ctx.restore();
    };
    MapView.drawPressureMarks = function (c: any, map: any, ext: any, ks: any) {
        if (!ext?.length)
            return;
        const v = map.view, s = v.s;
        c.setTransform(map.dpr, 0, 0, map.dpr, 0, 0);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        for (let i: any = 0; i < ext.length; i += 4)
            for (const k of ks) {
                const sx = v.x + (ext[i] + k * map.W) * s, sy = v.y + ext[i + 1] * s;
                if (sx < -20 || sy < -24 || sx > map.vw + 20 || sy > map.vh + 24)
                    continue;
                const mark = ext[i + 2] > 0 ? 'H' : 'L';
                c.font = `700 16px ${FONT}`;
                c.lineWidth = 3;
                c.strokeStyle = 'rgba(255,255,255,.85)';
                c.strokeText(mark, sx, sy);
                c.fillStyle = mark === 'H' ? '#2f6fb3' : '#c4473f';
                c.fillText(mark, sx, sy);
                c.font = `500 10px ${FONT}`;
                c.fillStyle = '#4a5560';
                c.fillText(Math.round(ext[i + 3]), sx, sy + 13);
            }
    };
    MP.drawPlateMarks = function (this: any, ks: any) {
        const c = this.ctx, v = this.view, s = v.s, m = this.d.plateMarks;
        c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        const every = Math.max(1, Math.round(3 / Math.max(0.5, this.zoomRel())));
        let n: any = 0;
        for (let i: any = 0; i < m.length; i += 6) {
            if ((n++ % every))
                continue;
            const t = m[i + 4];
            if (t === 2)
                continue;
            for (const k of ks) {
                const sx = v.x + (m[i] + k * this.W) * s, sy = v.y + m[i + 1] * s;
                if (sx < -10 || sy < -10 || sx > this.vw + 10 || sy > this.vh + 10)
                    continue;
                const dx = m[i + 2], dy = m[i + 3];
                if (t === 0) {
                    c.fillStyle = '#2f5b4f';
                    c.beginPath();
                    c.moveTo(sx - dy * 4, sy + dx * 4);
                    c.lineTo(sx + dx * 6, sy + dy * 6);
                    c.lineTo(sx + dy * 4, sy - dx * 4);
                    c.fill();
                }
                else {
                    c.strokeStyle = '#d14b42';
                    c.lineWidth = 1.4;
                    c.beginPath();
                    for (const sg of [1, -1]) {
                        const ex = sx + dx * 9 * sg, ey = sy + dy * 9 * sg;
                        c.moveTo(sx + dx * 3 * sg, sy + dy * 3 * sg);
                        c.lineTo(ex, ey);
                        c.moveTo(ex, ey);
                        c.lineTo(ex - dx * 3 * sg - dy * 2.5, ey - dy * 3 * sg + dx * 2.5);
                        c.moveTo(ex, ey);
                        c.lineTo(ex - dx * 3 * sg + dy * 2.5, ey - dy * 3 * sg - dx * 2.5);
                    }
                    c.stroke();
                }
            }
        }
    };
    MP.drawGraticule = function (this: any, zr: any, pol: any) {
        const c = this.ctx, v = this.view, s = v.s, W = this.W, H = this.H, step = zr > 6 ? 5 : zr > 2.5 ? 10 : 30;
        if (!(s > 0 && W > 0 && H > 0 && this.vw > 0 && this.vh > 0 && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(s)))
            return;
        c.strokeStyle = pol ? 'rgba(70,140,200,.32)' : 'rgba(70,105,135,.22)';
        c.lineWidth = pol ? 0.7 : 0.8;
        c.font = `10px ${FONT}`;
        c.fillStyle = pol ? 'rgba(60,110,160,.7)' : 'rgba(60,80,100,.65)';
        c.beginPath();
        for (let la: any = -90 + step; la < 90; la += step) {
            const y = v.y + (90 - la) / 180 * H * s;
            c.moveTo(0, y);
            c.lineTo(this.vw, y);
        }
        const x0 = Math.floor((-v.x / s) / W * 360 / step) * step;
        if (Number.isFinite(x0)) {
            for (let lo: any = x0, guard = 0; guard < 4096; lo += step, guard++) {
                const x = v.x + lo / 360 * W * s;
                if (x > this.vw)
                    break;
                if (x >= 0) {
                    c.moveTo(x, Math.max(0, v.y));
                    c.lineTo(x, Math.min(this.vh, v.y + H * s));
                }
            }
        }
        c.stroke();
        c.textAlign = 'left';
        c.textBaseline = 'bottom';
        for (let la: any = -90 + step; la < 90; la += step) {
            const y = v.y + (90 - la) / 180 * H * s;
            c.fillText(`${Math.abs(la)}°${la > 0 ? 'N' : la < 0 ? 'S' : ''}`, 6, y - 2);
        }
    };
    MP.drawPolar = function (this: any) {
        const c = this.ctx, v = this.view, s = v.s, H = this.H, tilt = this.d.cfg.tilt;
        const lines: any = [[0, '赤道', '0°'], [tilt, '北回归线', `${tilt}°N`], [-tilt, '南回归线', `${tilt}°S`], [90 - tilt, '北极圈', `${90 - tilt}°N`], [-(90 - tilt), '南极圈', `${90 - tilt}°S`]];
        c.setLineDash([6, 5]);
        c.lineWidth = 1;
        c.font = `10px ${FONT}`;
        c.textAlign = 'left';
        c.textBaseline = 'bottom';
        for (const [la, name, deg] of lines) {
            const y = v.y + (90 - la) / 180 * H * s;
            if (y < 0 || y > this.vh)
                continue;
            c.strokeStyle = 'rgba(80,110,140,.42)';
            c.beginPath();
            c.moveTo(0, y);
            c.lineTo(this.vw, y);
            c.stroke();
            c.fillStyle = this.app.topic() === 'magic' ? '#d5e4fcaa' : 'rgba(60,80,100,.75)';
            c.fillText(`${deg} ${name}`, 8, y - 2);
        }
        c.setLineDash([]);
        c.textAlign = 'center';
        c.fillStyle = this.app.topic() === 'magic' ? '#d5e4fcaa' : 'rgba(60,80,100,.75)';
        const ty = v.y + 3, by = v.y + H * s - 3;
        if (ty > -10) {
            c.textBaseline = 'top';
            c.fillText('90°N 北极点（地图上边缘即极点）', this.vw / 2, ty);
        }
        if (by < this.vh + 10) {
            c.textBaseline = 'bottom';
            c.fillText('90°S 南极点（地图下边缘即极点）', this.vw / 2, by);
        }
    };
    MP.drawSymbols = function (this: any, ks: any, zr: any) {
        if (zr < 1.2)
            return;
        const c = this.ctx, v = this.view, s = v.s;
        for (const [t, gx, gy] of this.d.symbols)
            for (const k of ks) {
                const sx = v.x + (gx + k * this.W) * s, sy = v.y + gy * s;
                if (sx < -8 || sy < -8 || sx > this.vw + 8 || sy > this.vh + 8)
                    continue;
                if (t === 'volcano' && this.app.topic() === 'compo' && G.CompoMap && G.CompoMap.ready()) {
                    G.CompoMap.drawPlace(c, 'volcano', sx, sy + 3, zr, 0);
                    continue;
                }
                if (t === 'volcano') {
                    c.fillStyle = '#c4473f';
                    c.beginPath();
                    c.moveTo(sx, sy - 5);
                    c.lineTo(sx + 4.5, sy + 3);
                    c.lineTo(sx - 4.5, sy + 3);
                    c.fill();
                }
            }
    };
    // 矿种共用 24×24 图稿。外轮廓表示矿种，浅色内线分出晶面和器物纹样。
    const mineralArtMap: Record<ResourceKey, [string, string]> = {
        salt: ['M0-10 9-5V5L0 10-9 5V-5Z', 'M-9-5 0 0 9-5M0 0V10'],
        copper: ['M-10-2C-10-11 10-11 10-2V3C10 12-10 12-10 3Z', 'M-10-2C-10 6 10 6 10-2M-3-2 0-4 3-2 0 0Z'],
        tin: ['M-10 8-8 0H-5L-3-7H3L5 0H8L10 8Z', 'M-8 0H8M0 0V8'],
        iron: ['M-10-6H-4V-8H10V-3Q4-3 4 1Q4 4 8 5V8H-6V5Q-2 4-2 0Q-9-1-10-6Z', 'M-3-4H7M-3 5H5'],
        coal: ['M-10 2-7-6 0-9 6-6 10 3 6 8H-5Z', 'M-9 1-3-3 3 0 6-6M3 0 5 5M-3-3-1-7'],
        oil: ['M0-11C-2-6-8-2-8 3A8 8 0 0 0 8 3C8-2 2-6 0-11Z', 'M-4 2Q-5 6-1 7'],
        sulfur: ['M-2-11Q6-6 4-1Q7-2 7-6C14 5 5 10 0 10C-7 10-12 3-6-5Q-6-1-4 0Q0-4-2-11Z', 'M-2 6Q-4 3 0 0Q4 4 1 7'],
        nitrate: ['M-8 8-11-2-8-5-4-3-4-7 0-11 4-7 4-2 8-4 11-1 8 8Z', 'M-4-4-2 8M4-3 2 8'],
        precious: ['M-10-3-5-8H5L10-3 0 9Z', 'M-10-3H10M0-8-4-3 0 9 4-3Z'],
        stone: ['M-10-3 3-8 10-4V4L-3 9-10 5Z', 'M-10-3-3 1 10-4M-3 1V9'],
        clay: ['M-5-10H5V-8C1-5 9-4 9 1Q9 5 5 8V10H-5V8Q-9 5-9 1C-9-4-1-5-5-8Z', 'M-5-6H5M-9 0Q0 3 9 0M-7 5Q0 7 7 5'],
        mana: ['M-2-11 1-2 9 1 1 4-2 11-5 4-11 1-5-2ZM7-11 8-8 11-7 8-6 7-3 6-6 3-7 6-8Z', 'M-2-2V4M-5 1H1']
    };
    const mineralPaperMap = '#fffaeb';
    const mineralPathsMap = new Map<string, [Path2D, Path2D]>();
    declare namespace MapView { let mineralSvg: (key: ResourceKey) => string; }
    MapView.mineralSvg = (key: ResourceKey): string => {
        const [shape, lines] = mineralArtMap[key];
        return `<svg xmlns="http://www.w3.org/2000/svg" width="19" height="19" viewBox="-12 -12 24 24" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round">
            <path d="${shape}" stroke="${mineralPaperMap}" fill="${G.GeoAtlas.ink[key]}" stroke-width="2.5" paint-order="stroke"/>
            <path d="${lines}" stroke="${mineralPaperMap}" fill="none" stroke-width="1.65"/></svg>`;
    };
    function drawMineralMap(c: CanvasRenderingContext2D, key: string, ink: string, detail: number, grade: number, method = ''): void {
        const icon = method + ':' + key;
        let paths = mineralPathsMap.get(icon);
        if (!paths) {
            const [shape, lines] = Object.hasOwn(mineralArtMap, key) ? mineralArtMap[key as ResourceKey] : ResourceSymbols.art(key,method);
            paths = [new Path2D(shape), new Path2D(lines)];
            mineralPathsMap.set(icon, paths);
        }
        const size = [13, 18, 21, 23][detail] / 24;
        c.save();
        c.scale(size, size);
        c.lineJoin = c.lineCap = 'round';
        c.strokeStyle = mineralPaperMap;
        c.lineWidth = 3 / size;
        c.stroke(paths[0]);
        c.fillStyle = ink;
        c.fill(paths[0]);
        c.lineWidth = 1.65;
        c.stroke(paths[1]);
        c.restore();
        if (detail === 3) {
            c.textAlign = 'center'; c.textBaseline = 'middle';
            c.font = 'bold 10px ' + SANS;
            const txt = Math.round(grade / 2.55) + '%';
            c.lineWidth = 3; c.strokeStyle = mineralPaperMap; c.fillStyle = ink;
            c.strokeText(txt, 0, 18); c.fillText(txt, 0, 18);
        }
    }
    type GeoSymbolMap = ResourceKey | 'anchor' | 'spring' | 'karst';
    // 地理图印以全分辨率格心为锚。沿用地图的环绕副本、屏幕避让及文字命中框。
    function geoStampMap(c: CanvasRenderingContext2D, x: number, y: number, symbol: GeoSymbolMap, ink: string, detail: number, grade: number): void {
        c.save();
        c.translate(x, y);
        c.lineWidth = 1.3;
        c.strokeStyle = ink;
        c.fillStyle = '#fff5dd';
        if (symbol === 'anchor') {
            c.beginPath(); c.arc(0, -4.8, 1.8, 0, Math.PI * 2);
            c.moveTo(0, -3); c.lineTo(0, 6);
            c.moveTo(-3, -1); c.lineTo(3, -1);
            c.moveTo(-6, 1); c.quadraticCurveTo(0, 11, 6, 1);
            c.moveTo(-6, 1); c.lineTo(-3, 2); c.moveTo(6, 1); c.lineTo(3, 2);
            c.lineWidth = 3.5; c.strokeStyle = '#fbf4dc'; c.stroke();
            c.lineWidth = 1.55; c.strokeStyle = ink; c.stroke();
        } else if (symbol === 'spring' || symbol === 'karst') {
            c.beginPath();
            c.arc(0, 0, 4, Math.PI, symbol === 'karst' ? 2 * Math.PI : 2.8 * Math.PI);
            if (symbol === 'spring') c.quadraticCurveTo(-3, -3, 1, 0);
            else { c.moveTo(-4, 2); c.lineTo(4, 2); }
            c.lineWidth = 3.4; c.strokeStyle = '#fbf4dc'; c.stroke();
            c.lineWidth = 1.45; c.strokeStyle = ink; c.stroke();
        } else {
            drawMineralMap(c, symbol, ink, detail, grade);
        }
        c.restore();
    }

    // 矿床表按矿种写入。只对索引排序，避免相邻矿点相互避让时永远优先画食盐。
    const mineralOrderMap = new WeakMap<GeoDisplay['deposits'], Uint32Array>();
    type DrawGeoMarkMap = (gx: number, gy: number, symbol: GeoSymbolMap, ink: string, detail: number,
        grade: number, belt?: MineralBelt) => void;
    function geoMarksMap(geo: GeoDisplay, W: number, topic: string, view: GeoRenderRequest, rivers: boolean,
        lv: number, draw: DrawGeoMarkMap): void {
        const atlas = G.GeoAtlas;
        if (topic === 'resources' && !view.balanceLayer) {
            const table = geo.deposits, keys = Object.keys(atlas.resources) as ResourceKey[];
            const mineral = (k: number, belt?: MineralBelt) => {
                if (!DistributionAtlas.hasDeposit(table, k, view)) return;
                const cell = table.headCell[k], key = keys[table.resource[k]];
                draw(cell % W + .5, Math.floor(cell / W) + .5, key, atlas.ink[key], lv, table.grade[k], belt);
            };
            for (const belt of geo.belts) mineral(belt.deposit, belt);
            const minGrade = view.distributionIds?.length ? 0 : [210, 162, 105, 0][lv];
            let order = mineralOrderMap.get(table);
            if (!order) {
                order = Uint32Array.from({ length: table.count }, (_, k) => k);
                order.sort((a, b) => table.grade[b] - table.grade[a]);
                mineralOrderMap.set(table, order);
            }
            for (const k of order) {
                if (table.grade[k] < minGrade) break;
                mineral(k);
            }
        } else if (topic === 'ocean') {
            const ports = geo.ports;
            for (let k = 0; k < ports.count; k++) {
                if (ports.iceMonthMask[k] || ports.score[k] < 180) continue;
                const cell = ports.waterCell[k];
                draw(cell % W + .5, Math.floor(cell / W) + .5, 'anchor', '#254955', 0, 0);
            }
        } else if (topic === 'basin' && view.basinMode === 'regime' && rivers && lv >= 1) {
            const springs = geo.springs;
            for (let k = 0; k < springs.count; k++) {
                const cell = springs.cell[k];
                draw(cell % W + .5, Math.floor(cell / W) + .5, springs.kind[k] === 4 ? 'karst' : 'spring',
                    '#176779', 0, springs.flow[k]);
            }
        }
    }
    // 球面和分带导出共用印记。以全图坐标避让，重叠行在两条带中选择同一枚印。
    MP.paintGeoMarks = function (this: { d: { W: number; geo: GeoDisplay } }, c: CanvasRenderingContext2D,
        topic: string, view: GeoRenderRequest, width: number, shift: number, y0: number, height: number): void {
        if (!['basin', 'ocean', 'resources'].includes(topic)) return;
        const scale = width / this.d.W, ore = topic === 'resources';
        const lv = ore && width >= 16384 ? 3 : width >= 8192 ? 2 : width >= 4096 ? 1 : 0;
        const pitch = ore ? [17, 22, 25, 38][lv] : 14 + lv * 8;
        const used = new Set<number>(), cols = Math.max(1, Math.floor(width / pitch));
        geoMarksMap(this.d.geo, this.d.W, topic, view, topic === 'basin', lv, (gx, gy, symbol, ink, detail, grade) => {
            const x = ((gx - shift) * scale + width) % width, y = gy * scale;
            const col = Math.floor(x * cols / width), row = Math.floor(y / pitch);
            if (used.has(row * cols + col)) return;
            if (ore) {
                // 连同相邻格一起预留，避免相邻栏及经线两边的矿种图形或品位数字重叠。
                for (let j = row - 1; j <= row + 1; j++)
                    for (let i = col - 1; i <= col + 1; i++)
                        used.add(j * cols + (i + cols) % cols);
            } else used.add(row * cols + col);
            if (y < y0 - 26 || y > y0 + height + 26) return;
            geoStampMap(c, x, y - y0, symbol, ink, detail, grade);
            if (x < 18 || x > width - 18) geoStampMap(c, x + (x < 18 ? width : -width), y - y0, symbol, ink, detail, grade);
        });
    };
    function drawLabelMap(terrain: {active:boolean; text(c:CanvasRenderingContext2D, value:string, x:number, y:number):boolean} | undefined,
        c:CanvasRenderingContext2D, value:string, x:number, y:number) {
        if (terrain?.active && terrain.text(c, value, x, y)) return;
        c.strokeText(value, x, y);
        c.fillText(value, x, y);
    }
    // ---------- 注记：原版优先级 + 屏幕避让 ----------
    interface CountryLabelMap {
        name: string; short?: string; lx?: number; ly: number; lsize?: number; n?: number; liege?: number;
        confederation?: boolean; personalUnion?: boolean; vassalKind?: string | null; protectorate?: { label?: string };
    }
    MP.drawLabels = function (this: any, ks: readonly number[], zr: number, lv: number) {
        const c = this.ctx, v = this.view, s = v.s, d = this.d, app = this.app, aux = app.aux, tab = app.tab, topic = app.topic();
        if (!(this.vw > 0 && this.vh > 0 && Number.isFinite(this.vw) && Number.isFinite(this.vh) && s > 0 && Number.isFinite(s)))
            return;
        c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        // Screen rows narrow the collision search. Reserve the original rectangles in priority order.
        const rows = new Array(Math.max(1, Math.min(2048, Math.ceil(this.vh / 32))));
        const rowAt = (y: number) => Number.isFinite(y) ? Math.max(0, Math.min(rows.length - 1, Math.floor(y / 32))) : 0;
        const reserve = (box: number[]) => {
            for (let row = rowAt(box[1]), end = rowAt(box[3]); row <= end; row++)
                (rows[row] ||= []).push(box);
        };
        const overlaps = (x0: number, y0: number, x1: number, y1: number) => {
            for (let row = rowAt(y0), end = rowAt(y1); row <= end; row++) {
                const boxes = rows[row];
                if (boxes)
                    for (const b of boxes)
                        if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1])
                            return true;
            }
            return false;
        };
        for (const box of app.toolBoxes?.() || [])
            reserve(box);
        const free = (x0: number, y0: number, x1: number, y1: number) => {
            if (overlaps(x0, y0, x1, y1))
                return false;
            reserve([x0, y0, x1, y1]);
            return true;
        };
        const onScreen = (sx: number, sy: number, m = 40) => sx > -m && sy > -m && sx < this.vw + m && sy < this.vh + m;
        // 仅投影地理锚点。注记排版、图标、避让和点选共用屏幕像素坐标。
        const terrain = this.terrain3d?.active ? this.terrain3d : null;
        const bounds = terrain?.bounds;
        const project = (gx: number, gy: number): [number, number] =>
            terrain ? terrain.project(gx, gy) : [v.x + gx * s, v.y + gy * s];
        const visiblePoint = (gx: number, gy: number, margin: number): [number, number] | null => {
            if (!terrain) {
                const x = v.x + gx * s, y = v.y + gy * s;
                return onScreen(x, y, margin) ? [x, y] : null;
            }
            if (gx < bounds.left || gx > bounds.right || gy < bounds.top || gy > bounds.bottom) return null;
            const point = project(gx, gy);
            return onScreen(point[0], point[1], margin) ? point : null;
        };
        const each = (gx: number, gy: number, fn: (x: number, y: number, worldX: number) => void, margin = 40) => {
            for (const k of ks) {
                const x = gx + k * this.W;
                const point = visiblePoint(x, gy, margin);
                if (point) fn(point[0], point[1], x);
            }
        };
        const firstVisible = (gx: number, gy: number, margin = 40): [number, number] | null => {
            for (const k of ks) {
                const point = visiblePoint(gx + k * this.W, gy, margin);
                if (point) return point;
            }
            return null;
        };
        const pointInView = (gx: number, gy: number) => firstVisible(gx, gy) !== null;
        if (terrain?.raisedLabels.length) {
            c.save();
            c.font='600 12px "Microsoft YaHei", sans-serif';
            c.textAlign='center';
            c.textBaseline='alphabetic';
            c.lineJoin='round';
            c.lineWidth=3.6;
            c.strokeStyle='#151932df';
            c.fillStyle='#fff4c9';
            for (const {gx,gy,text,offset} of terrain.raisedLabels) {
                const point = visiblePoint(gx,gy,80);
                if (!point) continue;
                const x = point[0], y = point[1]-offset, half = c.measureText(text).width/2+7;
                if (free(x-half,y-16,x+half,y+7)) drawLabelMap(terrain,c,text,x,y);
            }
            c.restore();
        }
        // 旋转后，视口在格网中的范围与二维画布的范围不同，跨经线的路径仍需连续展开。
        const left = bounds?.left ?? (-v.x - 20) / s, right = bounds?.right ?? (this.vw - v.x + 20) / s;
        const overlapsLatitude = (box: readonly number[], margin: number) => bounds
            ? box[3] >= bounds.top && box[1] <= bounds.bottom
            : v.y + box[3] * s >= -margin && v.y + box[1] * s <= this.vh + margin;
        const boundsCache = this.bbCache ||= new WeakMap();
        const pathBounds = (pts: any) => {
            let box: any = boundsCache.get(pts);
            if (!box) {
                box = [Infinity, Infinity, -Infinity, -Infinity];
                for (let i: any = 0; i < pts.length; i += 2) {
                    box[0] = Math.min(box[0], pts[i]);
                    box[1] = Math.min(box[1], pts[i + 1]);
                    box[2] = Math.max(box[2], pts[i]);
                    box[3] = Math.max(box[3], pts[i + 1]);
                }
                boundsCache.set(pts, box);
            }
            return box;
        };
        const pathInView = (pts: any) => {
            const box = pathBounds(pts);
            return overlapsLatitude(box, 20) &&
                Math.ceil((left - box[2]) / this.W) <= Math.floor((right - box[0]) / this.W);
        };
        const items: any = []; // [priority, kind, payload, id]
        this.hits = [];
        this.cityDots = [];
        this.fortDots = [];
        this.heritageDots = [];
        this.holySites = new Map();
        this.wonderDots = [];
        this.naturalDots = [];
        this._drawnCityLabels = new Map<number, string>();
        // 构建城内奇观快速索引（按 d 引用缓存，零开销）
        if (!this._cwCache || this._cwCache.wonders !== d.wonders) {
            const byCity = new Map();
            for (const w of (d.wonders || [])) {
                if (w.city >= 0) {
                    let rec: any = byCity.get(w.city);
                    if (!rec) { rec = { cityWonder: null, list: [] }; byCity.set(w.city, rec); }
                    if (w.base === 'city') rec.cityWonder = w;
                    rec.list.push(w);
                }
            }
            this._cwCache = { wonders: d.wonders, byCity };
        }
        const N_ = (id: string, def: string) => app.nameOf ? app.nameOf(id, def) : def;
        const ovT: string | null = topic === 'compo' && aux.humA > 0.04 ? aux.hum : null, zt = ovT || topic; // 综合地图叠人文图时，注记按所叠的人文图写
        const terrainDraft = G.Studio?.terrainDraft, human = tab === 'human' || !!ovT, polTopic = human && POLITICAL_TOPIC[zt];
        // 优先给大范围魔法地貌的核心留位，普通兴趣点不再重复盖章。
        const showRealms = !G.Timeline?.on && d.magic && !terrainDraft && !aux.gray && aux.naturals && (topic === 'terrain' || topic === 'compo');
        const isRealm = (n: { cat: string; metrics: { ancient?: boolean; giant?: boolean; cells?: number[]; region: number } }) => n.cat === 'magic' && (n.metrics.ancient || n.metrics.giant || n.metrics.cells || n.metrics.region > 0 && (topic === 'compo' || G.DataNaturals.wideRegion(n.metrics.region)));
        if (showRealms) {
            c.save();
            c.textAlign='center';
            c.textBaseline='middle';
            c.font='600 ' + (zr > 3 ? 12 : 11) + 'px ' + FONT;
            for (const n of d.naturals) {
                if (!isRealm(n)) continue;
                const terrainLandmark = topic === 'terrain' && (n.metrics.ancient || n.metrics.giant);
                const tree = n.proto === 'magic-worldtree';
                const ocean = n.metrics.region === 1;
                const footprint = Math.min(ocean ? 40 : 25, Math.max(9, (n.metrics.radius || 1)*s*.68));
                each(n.x,n.y,(x: number,y: number) => {
                    const model: TerrainPlacement|null = terrain?.landform(n);
                    if (model?.hidden) return;
                    // 地形专题不叠绘插画。远景将小标记提到锚点上方，留出下方的岛岸。
                    if (terrainLandmark && !model) {
                        const r = naturalRadius(n, lv);
                        const cy = terrain ? y - r - 5 : y;
                        if (!free(x - r, cy - r, x + r, cy + r)) return;
                        this.symbols.natural(c, x, cy, n, r);
                        this.naturalDots.push({ natural: n, x, y: cy, r });
                        return;
                    }
                    const width = !terrain && n.metrics.giant ? LandmarkKits.width(n.proto, n.metrics.radius*s) : 0;
                    const marker = terrain && !model && (tree || n.metrics.giant) ? naturalRadius(n, lv) : 0;
                    const radius = model ? Math.max(model.radius,(model.top+model.bottom)/2) : marker || (width ? width*.48 : footprint);
                    if (!terrain && width) {
                        if (!free(x-radius,y-radius,x+radius,y+radius)) return;
                        LandmarkKits.draw(c,n.proto,x,y,width,'atlas','whole',LandmarkKits.seed(d.cfg.seed,n.id));
                        reserve([x-radius,y-width*.72,x+radius,y+width*.32]);
                    }
                    if (model) {
                        x = model.x;
                        y = model.y + (model.bottom-model.top)/2;
                        // 实体与地表共用位置。制图注记只能避让，不能让实体随缩放消失。
                        terrain.submitCity(model);
                        reserve([x-model.radius,model.y-model.top,x+model.radius,model.y+model.bottom]);
                    }
                    const glyph = !terrain && tree &&
                        AncientArt.draw(c, x, y, n.proto, n.metrics.radius * s, aux.humA, LandmarkKits.seed(d.cfg.seed,n.id));
                    if (marker) this.symbols.natural(c, x, y, n, marker);
                    if(glyph)reserve(glyph.box);
                    this.naturalDots.push({natural:n, x,y, r:radius, glyph});
                    if (ocean) reserve([x-radius,y-radius*.64,x+radius,y+radius*.64]);
                    if (terrainLandmark || !aux.names) return;
                    const id='natural:'+n.id, name=N_(id,n.name), w=c.measureText(name).width/2+3;
                    const lowerEdge = terrain ? this.vh : v.y + this.H * s;
                    const cy = glyph ? glyph.box[3] + 10 : y + (y + radius + 17 > lowerEdge ? -1 : 1) * (model ? radius + 10 : radius * .88 + 9);
                    const box: [number,number,number,number] = [x-w,cy-8,x+w,cy+8];
                    if (!free(...box)) return;
                    c.lineWidth=3.3;
                    c.strokeStyle='rgba(254,250,232,.94)'; c.strokeText(name,x,cy);
                    c.fillStyle=n.metrics.ancient || n.metrics.giant || n.metrics.region>=9 ? n.col : ocean?'#23536b':n.metrics.region===2?'#8e3f23':'#365e83';
                    c.fillText(name,x,cy);
                    this.hits.push({id,box,name,x,y:cy});
                }, terrain ? 48 : tree ? 240 : n.metrics.ancient || n.metrics.giant ? 108 : 48);
            }
            c.restore();
        }
        const hist = !!G.Timeline?.on;
        if (hist) app.drawHistoryTop(c, this, ks, free, reserve, overlaps);
        const showStates = !hist && !terrainDraft && (topic === 'trade' || topic === 'resources' || aux.borders || polTopic || (!!(VSTYLE[aux.style] || {}).political && topic === 'terrain')); // 政区风格只在地形底图上自带国名；资源/贸易图提供轻柔国名定位
        if (topic === 'plates')
            d.plates.forEach((p: any, i: number) => items.push([5, 'plate', p, 'plate:' + i]));
        // 专题注记：本专题的类别直接写在对应区域里，优先级最高
        const draft = this.draftGeography(), geography = draft?.source || d;
        const stemCache = draft?.stems || (this.stemCache ||= new Map());
        const stemPath = (st: any) => {
            if (stemCache.has(st))
                return stemCache.get(st);
            const rv = geography.rivers, stem = rv.stems?.[st];
            if (!stem)
                return null;
            const out: any = [];
            let prev: any = null;
            for (let j: any = stem.r.length - 1; j >= 0; j--) {
                const r = stem.r[j];
                for (let k: any = rv.offs[r]; k < rv.offs[r + 1]; k++) {
                    let x: any = rv.pts[k * 7];
                    if (prev !== null) {
                        while (x - prev > this.W / 2)
                            x -= this.W;
                        while (prev - x > this.W / 2)
                            x += this.W;
                    }
                    prev = x;
                    out.push(x, rv.pts[k * 7 + 1]);
                }
            }
            stemCache.set(st, out);
            return out;
        };
        const zoneKey = zt === 'dejure' && app.djRoot && d.zones?.dejureRoot ? 'dejureRoot' : zt;
        const zones = !(topic === 'basin' && app.basinMode === 'regime') && (tab === 'geo' || tab === 'human') && (draft?.source.zones[zoneKey] ?? d.zones?.[zoneKey]);
        const calm = topic === 'compo'; // 综合地图叠人文图：只写够大的国名，部众、羁縻与政区专题注记让给地图本身
        if (zones && app.zoneText && !(G.Studio && G.Studio.politicalDraft) && !(calm && POLITICAL_TOPIC[zt]))
            zones.forEach((z: any, i: number) => { if (pointInView(z.x, z.y))
                items.push([(zt === 'govern' ? 16 : 8 + Math.min(1, 40 / (z.n + 40))) + (z.sub ? 2.5 : 0), 'zone', z, 'zone:' + zt + ':' + i]); });
        const countries: readonly CountryLabelMap[] = d.countries;
        if (showStates && tab !== 'plates' && !(G.Studio && G.Studio.politicalDraft)) {
            const topOf = (ci: number) => {
                let x = ci;
                for (let g = 0; g < 8; g++) {
                    const l = countries[x]?.liege;
                    if (l === undefined || l < 0 || l === x || !countries[l]) break;
                    x = l;
                }
                return x;
            };
            const confedGroups = new Map<number, { cs: number; sn: number; sy: number; w: number; nMembers: number; lsize: number }>();
            countries.forEach((k, i) => {
                if (k.lx !== undefined && pointInView(k.lx, k.ly))
                    items.push([10 - Math.min(1.8, (k.lsize || 1) / 35), 'state', k, 'country:' + i]);
                const root = topOf(i);
                const rootRec = countries[root];
                // 成员数与边界的口径一致。太小而没有注记锚点的成员不参与中心和字号计算。
                if (rootRec?.confederation && G.AdminSys.canJoinConfederation(k)) {
                    let g = confedGroups.get(root);
                    if (!g) confedGroups.set(root, g = { cs: 0, sn: 0, sy: 0, w: 0, nMembers: 0, lsize: 0 });
                    g.nMembers++;
                    if (k.lx === undefined) return;
                    const w = Math.max(1, k.n || (k.lsize || 1) * (k.lsize || 1));
                    const ang = (k.lx / this.W) * Math.PI * 2;
                    g.cs += Math.cos(ang) * w;
                    g.sn += Math.sin(ang) * w;
                    g.sy += k.ly * w;
                    g.w += w;
                    g.lsize += (k.lsize || 1) * (k.lsize || 1);
                }
            });
            if (zt === 'country' || zt === 'govern' || zt === 'system') {
                for (const [root, g] of confedGroups) {
                    if (g.nMembers < 5 || g.w <= 0) continue;
                    const cx = ((Math.atan2(g.sn, g.cs) / (Math.PI * 2)) % 1 + 1) % 1 * this.W;
                    const cy = g.sy / g.w;
                    if (!pointInView(cx, cy)) continue;
                    const rootRec = countries[root];
                    if (!rootRec) continue;
                    const baseName = String(app.names?.['country:' + root] || rootRec.short || rootRec.name || '').replace(/\s*·\s*共主邦联$/, '');
                    items.push([8, 'confed', {
                        x: cx,
                        y: cy,
                        name: baseName + ' · 共主邦联',
                        baseName,
                        nMembers: g.nMembers,
                        size: Math.sqrt(g.lsize)
                    }, 'confed:' + root]);
                }
            }
            if (polTopic && (zt === 'province' || lv >= 2))
                d.provinces.forEach((p: any, i: any) => {
                    const seat: any = p.lx === undefined ? d.cities[p.seat] : null;
                    if (seat ? pointInView(seat.x, terrain ? seat.y : seat.y + 12 / s) : pointInView(p.lx, p.ly))
                        items.push([zt === 'province' ? 11 : 12, 'province', p, 'province:' + i]);
                });
        }
        if (!(G.Studio && G.Studio.politicalDraft) && human && (!calm || lv >= 2) && (zt === 'country' || zt === 'govern' || zt === 'system' || zt === 'province'))
            d.tribes.forEach((t: any, i: any) => { if ((zt !== 'province' || t.unit) && pointInView(t.x, t.y))
                items.push([18, 'tribe', t, 'tribe:' + i]); }); // 松散政体的各部在省份图上代替省名
        if (!(G.Studio && G.Studio.politicalDraft) && human && (!calm || lv >= 2) && (zt === 'country' || zt === 'govern' || zt === 'system' || zt === 'province') && lv >= 1)
            (d.jimis || []).forEach((t: any, i: any) => { if (pointInView(t.x, t.y))
                items.push([19, 'jimi', t, 'jimi:' + i]); });
        if (aux.names && tab !== 'plates') {
            // 地理名称分级：全图只有大洋、大陆、主要山脉与大片高原平原盆地；放大后出现海、湾、半岛、湖、雪山；再放大山脉让位给具体山峰与海拔
            for (let li: any = 0; li < d.labels.length; li++) {
                const l = d.labels[li], t = l.type;
                if (!pointInView(l.x, l.y) && !(l.ridge && pathInView(l.ridge)))
                    continue;
                const major = t === 'ocean' || t === 'continent' || (t === 'range' && l.size > 120) || (AREA_MAJOR[t] && l.size >= AREA_MAJOR[t]);
                let minLv: any = major ? 0 : 1, maxLv: any = 9;
                if (t === 'continent')
                    maxLv = 1;
                if (t === 'range') {
                    minLv = l.size > 120 ? 0 : 1;
                    maxLv = l.ridge ? 9 : 2;
                }
                if (t === 'ridge')
                    minLv = 2;
                if (t === 'hills')
                    minLv = l.size > 60 ? 1 : 2;
                if (t === 'bay')
                    minLv = l.size >= 100 ? 1 : 2;
                if (t === 'peninsula')
                    minLv = l.size >= 60 ? 1 : 2;
                if (t === 'peak')
                    minLv = l.rank < 24 ? 1 : 2;
                if (t === 'snow')
                    minLv = 1;
                if (t === 'lake')
                    minLv = l.size >= 60 ? 1 : 2; // 湖名随湖显示：区域级只注大湖，小湖放大到地方级（湖面清楚可见）再注
                if (t === 'island')
                    minLv = l.size >= 30 || l.arch && l.size >= 12 ? 1 : 2;
                if (l.referenceLevel !== undefined) minLv = l.referenceLevel;
                if (hist) {
                    if (t === 'peak' && !(l.rank < 24)) continue;
                    if (t === 'ocean')
                        minLv = Math.max(minLv, 0);
                    else if (t === 'sea' || t === 'bay')
                        minLv = Math.max(minLv, 1);
                    else if (t === 'island' || t === 'lake' || t === 'range')
                        minLv = Math.max(minLv, 2);
                    else
                        minLv = Math.max(minLv, 3);
                } // 历史图：地名让位给国名，全图只留大洋
                if (lv < minLv || lv > maxLv)
                    continue;
                const pr = major ? 20 + (({ ocean: 0, continent: 0, range: 1, plateau: 2, basin: 2, plain: 3 } as any)[t] || 0)
                    : 40 + (({ sea: 0, range: lv >= 3 ? 4 : 1, ridge: 4.5, hills: 5, snow: 1.5, plateau: 2, basin: 2, plain: 2.5, bay: 3, peninsula: 3, lake: 4, peak: 5 + Math.min(4, (l.rank || 0) / 40), island: 6 } as any)[t] ?? 7);
                items.push([pr, 'geo', l, 'label:' + li]);
            }
            // 河名：每一级河流在它显示出来的那一级起就有名字（全图不注河名）
            const bigKm = 2 * Math.PI * d.cfg.radius * 0.02;
            if (aux.rivers && !G.Studio?.replacesMapRivers && lv >= (hist || terrain ? 2 : 1))
                geography.riverNames.forEach((r: any, k: any) => {
                    const t = r.tier === undefined ? (r.minor ? 3 : 0) : r.tier;
                    if (((hist || terrain) && t > lv - 2) || r.offRiver || lv < Math.max(1, t) || (t === 1 && lv < 2 && (r.km || 0) < bigKm))
                        return;
                    const points: any = r.stem !== undefined ? stemPath(r.stem) : null;
                    if (points ? !pathInView(points) : r.minor || !pointInView(r.x, r.y))
                        return;
                    items.push([43 + t * 1.5 - Math.min(1, (r.km || 0) / 4000), 'river', r, 'river:' + k]);
                });
        }
        // 城市分级显示：按重要性（人口 × 都城 × 国家大小）排序，按屏幕面积给名额并保持最小间距——全图只见大国都城与大都会，越放大越多
        const showSettlements = topic !== 'trade' && aux.cities && tab !== 'plates' && !terrainDraft;
        const cityRoads: any = showSettlements && aux.roads && lv > 0 && !hist && !G.Studio?.roadDraft
            ? this.roadView().cityRoads : null;
        const regionalCapitals = showSettlements && !hist && tab === 'human' && topic === 'country' && lv >= 1 && !G.Studio?.politicalDraft && !G.Studio?.cityDraft;
        if (showSettlements && !G.Studio?.cityDraft) {
            const score = this.citySig(), zrC = Math.max(1, zr), cand: any = [];
            const countryFar = topic === 'country' && lv === 0;
            const minSep = countryFar ? 155 : terrain ? [130, 93, 64, 38][lv] : PHONE_W(this.vw) ? [110, 70, 40, 0][lv] : [96, 60, 34, 0][lv];
            const baseBudget = lv >= 3 ? 1e9 : Math.round(this.vw * this.vh / Math.pow([235, 160, 105][lv] / Math.sqrt(zrC / [1, 2.5, 7][lv]), 2));
            // 全图远景让国名唱绝对主角：仅保留当前选中城市，放大至 lv>=1 再展现首都与主要城名
            const budget = countryFar ? 0 : baseBudget;
            const sel = this.selCity;
            d.cities.forEach((ct: any, ci: any) => {
                const cap = ct.capital !== undefined;
                const ok = cap || (lv>=1 && ct.pop>0 && (ct.refuge || ct.ancientPort)) || ct.tier === 'metropolis' || (lv >= 1 && ct.tier === 'city') || (lv >= 2 && ct.tier === 'town' && ct.pop >= 2000) || lv >= 3 || (ct.seat !== undefined && topic === 'province' && lv >= 1);
                const terminal = cityRoads?.[ci] === 1;
                if (!ok && !terminal && ci !== sel)
                    return;
                const position = firstVisible(ct.x, ct.y, 10);
                if (!position) return;
                const [sx, sy] = position;
                const priority = score[ci] * (topic === 'province' && ct.seat !== undefined ? 3 : 1);
                cand.push([regionalCapitals && cap ? 1 : 0, ci === sel ? 1e12 : priority + (ct.pop>0 && (ct.refuge || ct.ancientPort) ? 2e6 : 0) + (terminal && !cap ? 16000 : 0), ci, sx, sy]);
            });
            cand.sort((a: any, b: any) => b[0] - a[0] || b[1] - a[1]);
            const kept: any = [];
            let n: any = 0;
            for (const [fixed, , ci, sx, sy] of cand) {
                const required = fixed || ci === sel;
                if (!required && n >= budget)
                    break;
                if (!required && minSep && kept.some((q: any) => Math.abs(q[0] - sx) < minSep && Math.abs(q[1] - sy) < minSep * 0.7))
                    continue;
                kept.push([sx, sy]);
                n++;
                const ct = d.cities[ci], cap = ct.capital !== undefined;
                const cwRec0 = this._cwCache && this._cwCache.byCity.get(ci);
                const isWonderCity = !!(cwRec0 && cwRec0.cityWonder);
                if (fixed && (!terrain || !terrain.hasModel(ct))) {
                    const port = G.MapIcons.portOf(ct) && ct.tier !== 'site';
                    const hasHoly = !!(ct.holy && ct.holy.length);
                    const hasPip = !!(cwRec0 && cwRec0.list.some((w: any) => w.base !== 'city' && w.now !== 'ruin' && w.now !== 'lost'));
                    each(ct.x, ct.y, (x: any, y: any) => reserve(cityIconBox(x, y, G.MapIcons.R0.capital, port, hasHoly, hasPip)));
                }
                const cityPrio = cap ? 25 : isWonderCity ? 26 : ct.tier === 'metropolis' ? 34 : ct.tier === 'city' ? 38 : ct.tier === 'site' ? 65 : ct.pop >= 2000 ? 60 : 75;
                items.push([cityPrio + n / 1e4, 'city', ct, 'city:' + ci]);
            }
        }
        const shownCitySet = new Set(items.filter((it: any) => it[1] === 'city').map((it: any) => +it[3].split(':')[1]));
        if (showSettlements && lv >= 1)
            (d.forts || []).forEach((f: any) => { if (!pointInView(f.x, f.y))
                return; const kind = G.FortLifecycle.kind(f, Infinity, lv); if (kind)
                items.push([kind === 'fort' ? 46 : 72, 'fort', f, 'fort:' + f.id]); });
        const isPoiTopic = human && (topic === 'poi' || topic === 'heritage');
        const pf = app.poiFilter || { wonders: 1, works: 1, naturals: 1, heritage: 1, status: 'all' };
        const statusPass = (st: any) => {
            if (pf.status === 'alive') return st === 'whole' || st === 'hurt' || st === 'convert' || st === 'active' || st === 'decay';
            if (pf.status === 'ruin') return st === 'ruin' || st === 'lost' || st === 'unfinished' || st === 'abandoned';
            return st !== 'lost' || !!pf.showLost;
        };
        const poiLv = zr < 2.2 ? 0 : zr < 5.0 ? 1 : zr < 11.0 ? 2 : 3;
        const cityModels = new Map<number, TerrainWonder>();
        const separateWonders = new Set<number>();
        const poiPlaced: [number, number][] = [];
        const poiSepOk = (sx: number, sy: number, minD: number) => !minD || !poiPlaced.some((q) => Math.hypot(q[0] - sx, q[1] - sy) < minD);
        // 1.6.7 严格四级 LOD 金字塔与共享像素最小间距排布：奇观 / 自然胜景 / 工程注记 / 历史遗迹
        if (!terrainDraft && !(G.Timeline && G.Timeline.on) && tab !== 'plates' && !(topic === 'country' && lv === 0 && !isPoiTopic)) {
            // (1) 奇观（严格优先级 30–33 低于大陆/国名/首都，无 prestige>=86 上限绕过，低缩放城内归入城徽）
            const showWonders = d.wonders && d.wonders.length && (isPoiTopic ? pf.wonders !== 0 : !!aux.wonders);
            if (showWonders) {
                const wBaseOn: Record<string, number> | null = isPoiTopic && app.wonderBase ? app.wonderBase : null;
                const sortedW = this.symbols.wonders;
                const wCap = poiLv === 0 ? (isPoiTopic ? 6 : 4) : poiLv === 1 ? (isPoiTopic ? 16 : 12) : Infinity;
                const wSep = [150, 96, 54, 26][poiLv];
                let wShown = 0;
                for (const w of sortedW) {
                    if (wShown >= wCap) break;
                    if (wBaseOn && wBaseOn[w.base] === 0) continue;
                    if (isPoiTopic && !statusPass(w.now)) continue;
                    if (!isPoiTopic && (w.now === 'ruin' || w.now === 'lost')) continue;
                    if (poiLv <= 1 && (w.now === 'ruin' || w.now === 'unfinished' || w.now === 'lost')) continue;
                    if (poiLv === 2 && w.now === 'lost' && !pf.showLost) continue;
                    // 奇观城和所在城市共用一个三维模型与城市入口。
                    const hostModel = w.city >= 0 && shownCitySet.has(w.city) && terrain?.hasModel(d.cities[w.city]);
                    if (hostModel && w.base === 'city' && w.now !== 'ruin' && w.now !== 'lost') {
                        cityModels.set(w.city, w);
                        continue;
                    }
                    // 城内单体奇观在 lv<=1 或非兴趣点图严格归入城徽右上角微金菱，避免叠压城徽与紫星
                    if (w.city >= 0 && w.base !== 'city' && (poiLv <= 1 || !isPoiTopic)) continue;
                    // 奇观城若该城已由城市层渲染双金框，则在低中缩放不重复另画独立图标
                    if (w.city >= 0 && w.base === 'city' && shownCitySet.has(w.city) && poiLv <= 1) continue;
                    const pos = firstVisible(w.x, w.y);
                    if (!pos) continue;
                    if (!poiSepOk(pos[0], pos[1], wSep)) continue;
                    poiPlaced.push(pos);
                    wShown++;
                    const prio = w.base === 'city' ? 27 : (w.now === 'ruin' || w.now === 'lost') ? 52 : (w.prestige >= 86 ? 30 : 32);
                    if (hostModel) separateWonders.add(w.city);
                    items.push([hostModel ? 76 : prio, 'wonder', w, 'wonder:' + w.id]);
                }
            }
            // (2) 自然胜景（与奇观共享 poiPlaced 防互压，严格执行四级上限与间距）
            const showNaturals = d.naturals && d.naturals.length && (isPoiTopic ? pf.naturals !== 0 : !!aux.naturals);
            if (showNaturals) {
                const nCatOn: any = isPoiTopic && app.natCat ? app.natCat : null;
                const sortedN = this.symbols.naturals;
                const nCap = poiLv === 0 ? (isPoiTopic ? 6 : 5) : poiLv === 1 ? (isPoiTopic ? 14 : 12) : Infinity;
                const nSep = [160, 104, 58, 28][poiLv];
                let nShown: any = 0;
                for (const nat of sortedN) {
                    if (nShown >= nCap) break;
                    if (showRealms && isRealm(nat)) continue;
                    if (nCatOn && nCatOn[nat.cat] === 0) continue;
                    if (poiLv === 0 && (nat.prestige || 0) < 88) continue;
                    const pos = firstVisible(nat.x, nat.y);
                    if (!pos) continue;
                    if (!poiSepOk(pos[0], pos[1], nSep)) continue;
                    poiPlaced.push(pos);
                    nShown++;
                    items.push([nat.prestige >= 88 ? 31 : 33, 'natural', nat, 'natural:' + nat.id]);
                }
            }
            // (3) 线性重大工程沿线注记（过滤 supersededBy 已被长城升格的旧烽燧）
            const worksVisible = d.works && d.works.length && (isPoiTopic ? pf.works !== 0 : !!aux.works);
            if (worksVisible && lv >= 1 && (isPoiTopic || aux.names)) {
                const wCatOn: any = isPoiTopic ? (app.workCat || null) : null;
                for (const wk of d.works) {
                    if (wk.geom !== 'line' || wk.now === 'superseded' || (wCatOn && wCatOn[wk.cat] === 0)) continue;
                    if (isPoiTopic && pf.status === 'alive' && (wk.now === 'ruin' || wk.now === 'abandoned')) continue;
                    const isCanal = wk.style === 'canal';
                    if (!isPoiTopic && !isCanal && !(lv >= 2 && wk.style === 'wall')) continue;
                    let bestSeg: any = null, bestN: any = 0;
                    for (const sg of (wk.segs || [])) {
                        if (sg.supersededBy || sg.now === 'superseded') continue;
                        if (sg.pts && sg.pts.length > bestN) { bestN = sg.pts.length; bestSeg = sg; }
                    }
                    if (bestSeg && bestSeg.pts.length >= 4 && pathInView(bestSeg.pts)) {
                        items.push([isPoiTopic ? 42 : (isCanal ? 43.5 : 46), 'workLabel', wk, 'work:' + wk.id]);
                    }
                }
            }
            // (3b) 点状重大工程近景名称注记（zr >= 6.5 或 poiLv >= 3 显示文字）
            if (worksVisible && (zr >= 6.5 || poiLv >= 3) && this.workHitCache && this.workHitCache.workPoints.length) {
                for (const wp of this.workHitCache.workPoints) {
                    items.push([45, 'workPointLabel', wp, 'work:' + wp.work.id]);
                }
            }
            // 城内工程与城徽同址。仅在近景放置独立图标，留出城徽本身的点击范围。
            if (worksVisible && poiLv >= 2 && this.workHitCache) {
                for (const work of d.works) {
                    if (work.geom !== 'micro' || !work.segs?.length) continue;
                    if (isPoiTopic && (app.workCat?.[work.cat] === 0 || !statusPass(work.now))) continue;
                    const town = d.cities[work.city];
                    const center = town && firstVisible(town.x,town.y);
                    if (!center) continue;
                    items.push([76,'workPointLabel',{work,seg:work.segs[0],center},'work:'+work.id]);
                }
            }
            // 圣城光轮和单独的遗迹符号共用一个入口。关闭城镇层时仍按真实城址绘制圣地。
            if (isPoiTopic && pf.heritage !== 0 && poiLv >= 1 && d.heritage) {
                const on = app.herCat || { religious: 1, war: 1, culture: 1 };
                const hSep = [120, 90, 52, 26][poiLv];
                d.heritage.forEach((o: any, i: any) => {
                    if (o.absorbedBy || !on[o.cat]) return;
                    if (poiLv === 1 && o.imp < 3) return;
                    if (poiLv === 2 && o.imp < 2) return;
                    const ci = o.city>=0 ? o.city : o.mergedCity;
                    const host = d.cities[ci];
                    const pos = firstVisible(host?.x ?? o.x,host?.y ?? o.y);
                    if (!pos) return;
                    if (o.cat==='religious' && host?.holy?.length && shownCitySet.has(ci)) {
                        if (!this.holySites.has(ci)) this.holySites.set(ci,i);
                        return;
                    }
                    if (!poiSepOk(pos[0], pos[1], hSep)) return;
                    poiPlaced.push(pos);
                    items.push([o.imp >= 3 ? 50 : o.imp === 2 ? 58 : 68, 'heritage', host ? {...o,x:host.x,y:host.y} : o, 'heritage:' + i]);
                });
            }
        }
        // 自定义地图嵌字：与原生注记共用字体、描边与四级缩放体系，高优先级写入并让自动注记礼貌避让
        if ((aux.names || app.tool === 'inscribe') && tab !== 'plates' && !terrainDraft && Array.isArray(app.customLabels) && app.customLabels.length) {
            for (const cl of app.customLabels) {
                if (!cl || !cl.text || !Array.isArray(cl.pts) || !cl.pts.length)
                    continue;
                if (hist && cl.showInHistory === false && app.tool !== 'inscribe')
                    continue;
                const minLv = cl.minLv ?? 0, maxLv = cl.maxLv ?? 3;
                const inTier = lv >= minLv && lv <= maxLv;
                const editingGhost = !inTier && app.tool === 'inscribe' && app.activeCustomLabelId === cl.id;
                if (!inTier && !editingGhost)
                    continue;
                items.push([3, 'custom', { cl, ghost: editingGhost }, 'custom:' + cl.id]);
            }
        }
        items.sort((a: any, b: any) => a[0] - b[0] || (b[2].pop || b[2].size || 0) - (a[2].pop || a[2].size || 0));
        const PH = this.vw < 600, LS = PH ? 1.12 : 1, LP = terrain ? 6 : PH ? 4 : 2; // 手机：标注放大 12%、避让间距加倍，字更清楚、不挤
        const HALO = topic === 'compo' ? 'rgba(240,233,214,.9)' : 'rgba(255,255,255,.88)'; // 综合地图：纸色描边
        const text = (str: string, sx: number, sy: number, o: {
            size: number; color: string; weight?: number | string; ls?: number; angle?: number;
            align?: 'left' | 'center'; halo?: number; haloColor?: string; id?: string;
        }) => {
            o = PH ? { ...o, size: o.size * LS } : o;
            c.font = `${o.weight || 500} ${o.size}px ${FONT}`;
            if ('letterSpacing' in c)
                c.letterSpacing = (o.ls || 0) + 'px';
            const w = c.measureText(str).width, h = o.size, ang = o.angle || 0;
            const bw = Math.abs(Math.cos(ang)) * w + Math.abs(Math.sin(ang)) * h, bh = Math.abs(Math.sin(ang)) * w + Math.abs(Math.cos(ang)) * h;
            const left = o.align === 'left';
            const bx0 = sx - (left ? 0 : bw / 2) - LP, by0 = sy - bh / 2 - LP, bx1 = sx + (left ? bw : bw / 2) + LP, by1 = sy + bh / 2 + LP;
            if (!free(bx0, by0, bx1, by1)) {
                if ('letterSpacing' in c)
                    c.letterSpacing = '0px';
                return false;
            }
            if (o.id)
                this.hits.push({ id: o.id, box: [bx0, by0, bx1, by1], name: str, x: sx, y: sy });
            c.save();
            c.translate(sx, sy);
            c.rotate(ang);
            c.textAlign = left ? 'left' : 'center';
            c.textBaseline = 'middle';
            c.lineJoin = 'round';
            c.lineWidth = o.halo || 3;
            c.strokeStyle = o.haloColor || HALO;
            c.fillStyle = o.color;
            drawLabelMap(this.terrain3d, c, str, 0, 0);
            c.restore();
            if ('letterSpacing' in c)
                c.letterSpacing = '0px';
            return true;
        };
        this.tradeHits = topic === 'trade' && app.tradeDisplay && !terrainDraft && !G.Timeline?.on
            ? TradeView.draw(c,app.tradeDisplay,project,ks,this.W,this.vw,this.vh) : [];
        const tradeNamedIds = new Set<number>();
        if (this.tradeHits.length) {
            for (const th of this.tradeHits) {
                reserve([th.x - th.w - 4, th.y - th.h - 4, th.x + th.w + 4, th.y + th.h + 4]);
                if (th.country?.id !== undefined) tradeNamedIds.add(th.country.id);
            }
        }
        this.distributionHits = [];
        if (!terrainDraft && !G.Timeline?.on && (topic === 'species' || topic === 'resources' || topic === 'agri') && app.distributionLabels?.length) {
            const labels: DistributionZone[] = app.distributionLabels;
            const impact = topic === 'resources' && app.geoView(topic).balanceTrade === 'impact';
            const stamp = topic !== 'species';
            const detail = Math.min(2, lv + 1);
            const seen = new Map<string, number[][]>();
            for (const z of labels) each(z.x, z.y, (x, y) => {
                const prior = seen.get(z.itemId) || [];
                if (prior.some(([sx,sy]) => Math.hypot(sx - x, sy - y) < (stamp ? 86 : 155))) return;
                if (impact) {
                    if (!text(z.name, x + 7, y, { size: 13, weight: 700, color: z.ink, halo: 4, align: 'left' })) return;
                    c.save();
                    c.beginPath();
                    c.arc(x, y, 3.5, 0, Math.PI * 2);
                    c.fillStyle = z.ink;
                    c.fill();
                    c.lineWidth = 1.5;
                    c.strokeStyle = '#fff9e9';
                    c.stroke();
                    c.restore();
                    this.distributionHits.push({x,y,zone:z});
                    prior.push([x,y]);
                    seen.set(z.itemId,prior);
                    return;
                }
                if (stamp) {
                    if (!free(x - 14, y - 14, x + 14, y + 14)) return;
                    const source = app.data.cfg.resourceLibraries?.[z.c]?.sources[0];
                    const method = ResourceRules.templates.find(t => t.id === source?.template)?.method;
                    c.save();
                    c.translate(x,y);
                    drawMineralMap(c,z.itemId,z.ink,detail,0,method);
                    this.distributionHits.push({x,y,zone:z});
                    c.restore();
                }
                const name = z.name + (lv >= 2 && z.c >= 0 ? ' ' + Math.round(z.value) : '');
                if (!stamp || lv >= 1) {
                    const placed = text(name, stamp ? x+16+LP : x, y, {
                        size:stamp ? 12 : 13, align:stamp ? 'left' : 'center', weight:700, color:z.ink, halo:3, haloColor:'#fff9e9'
                    });
                    if (!stamp && !placed) return;
                }
                prior.push([x,y]);
                seen.set(z.itemId,prior);
            });
        }
        if (d.geo && !terrainDraft && !G.Timeline?.on) {
            const view = app.geoView(topic);
            geoMarksMap(d.geo, d.W, topic, view, aux.rivers, lv,
                (gx, gy, symbol, color, detail, grade, belt) => each(gx, gy, (x: number, y: number) => {
                    const ore = topic === 'resources', all = ore && !view.distributionIds?.length;
                    const r = ore ? [8, 11, 13, 15][detail] : symbol === 'anchor' ? 11 : 6;
                    const box = [x - r, y - r, x + r, y + (detail === 3 ? 25 : r)];
                    const gap = all ? [10, 10, 6, 2][detail] : 0;
                    if (!free(box[0] - gap, box[1] - gap, box[2] + gap, box[3] + gap)) return;
                    geoStampMap(c, x, y, symbol, color, detail, grade);
                    if (ore) this.distributionHits.push({x, y, zone: {x:gx, y:gy, deposit:true, name:belt?.name}});
                    if (!belt) return;
                    const id = 'mineral:' + belt.id;
                    this.hits.push({ id, box, name: belt.name, x, y });
                    text(belt.name, x + r + gap + 6, y, { align: 'left', size: lv ? 14 : 12, weight: 700, color, id, haloColor: '#fff5dd' });
                }));
        }
        // 沿线排字：河名沿河道、山名沿山脊。逐字取路径切线方向，保持从左往右读；弯得太急或被别的注记占住就换位置
        const pathText = (str: string, gpts: any, o: any) => {
            const chars = [...str], n = chars.length;
            if (!n)
                return 0;
            const size = o.size * (PH ? LS : 1);
            c.font = `${o.weight || 500} ${size}px ${FONT}`;
            let cw: any = null, tw: any = 0;
            const measure = () => { if (!cw) {
                cw = chars.map((ch) => c.measureText(ch).width);
                tw = cw.reduce((a: any, b: any) => a + b, 0);
            } };
            let placed: any = 0;
            const box = pathBounds(gpts);
            if (!overlapsLatitude(box, 20))
                return 0;
            for (const k of MapView.lineCopies(this.W, box[0], box[2], left, right)) {
                // 屏幕坐标下、视口内（含边距）的最长连续一段
                let run: any = [], best: any = [];
                for (let i = 0; i < gpts.length; i += 2) {
                    const point = visiblePoint(gpts[i] + k * this.W, gpts[i + 1], 20);
                    if (point) {
                        const [sx, sy] = point;
                        const q = run[run.length - 1];
                        if (!q || Math.hypot(sx - q[0], sy - q[1]) > 1.2)
                            run.push(point);
                    }
                    else {
                        if (run.length > best.length)
                            best = run;
                        run = [];
                    }
                }
                if (run.length > best.length)
                    best = run;
                if (best.length < 2)
                    continue;
                { // 按字号等距重采样并滑动平均：注记沿“抹平了小河曲”的走向排，不被每个小弯打断
                    const c0: any = [0];
                    for (let i: any = 1; i < best.length; i++)
                        c0.push(c0[i - 1] + Math.hypot(best[i][0] - best[i - 1][0], best[i][1] - best[i - 1][1]));
                    const L0 = c0[c0.length - 1], step = Math.max(2, size * 0.5), rs: any = [];
                    let j: any = 0;
                    for (let dd: any = 0; dd <= L0; dd += step) {
                        while (j < c0.length - 2 && c0[j + 1] < dd)
                            j++;
                        const t = (dd - c0[j]) / Math.max(1e-6, c0[j + 1] - c0[j]);
                        rs.push([best[j][0] + (best[j + 1][0] - best[j][0]) * t, best[j][1] + (best[j + 1][1] - best[j][1]) * t]);
                    }
                    const K = Math.max(1, Math.round(size * o.smooth / step));
                    if (rs.length > 2 * K + 1)
                        best = rs.map((p: any, i: any) => { if (i < K || i >= rs.length - K)
                            return p; let sx: any = 0, sy: any = 0; for (let q: any = -K; q <= K; q++) {
                            sx += rs[i + q][0];
                            sy += rs[i + q][1];
                        } return [sx / (2 * K + 1), sy / (2 * K + 1)]; });
                }
                const cum: any = [0];
                for (let i: any = 1; i < best.length; i++)
                    cum.push(cum[i - 1] + Math.hypot(best[i][0] - best[i - 1][0], best[i][1] - best[i - 1][1]));
                const L = cum[cum.length - 1];
                measure();
                const gap = n > 1 ? Math.max(o.minGap * size, Math.min(o.maxGap * size, (L * o.fill - tw) / (n - 1))) : 0, span = tw + gap * (n - 1);
                if (span > L * 0.92)
                    continue;
                const at = (d: any) => { d = Math.max(0, Math.min(L, d)); let lo: any = 0, hi: any = cum.length - 1; while (hi - lo > 1) {
                    const m = (lo + hi) >> 1;
                    if (cum[m] <= d)
                        lo = m;
                    else
                        hi = m;
                } const t = (d - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]); return [best[lo][0] + (best[hi][0] - best[lo][0]) * t, best[lo][1] + (best[hi][1] - best[lo][1]) * t]; };
                const tries: any = o.repeat && L > span * 4.5 ? [0.25, 0.75, 0.5, 0.15, 0.85, 0.35, 0.65] : [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9];
                let got: any = 0;
                const used: any = [];
                for (const f of tries) {
                    if (got >= (o.repeat && L > span * 4.5 ? 2 : 1))
                        break;
                    const d0 = L * f - span / 2;
                    if (d0 < 0 || d0 + span > L)
                        continue;
                    if (used.some((u: any) => Math.abs(u - L * f) < span * 1.6))
                        continue;
                    // 5 点主轴回归向量强制确定读序：横排恒从左往右，竖排恒从上往下，杜绝锯齿翻向导致倒字
                    const sPts: any = [at(d0), at(d0 + span * 0.25), at(d0 + span * 0.5), at(d0 + span * 0.75), at(d0 + span)];
                    let vxMain: any = 0, vyMain: any = 0;
                    for (let q: any = 1; q < sPts.length; q++) {
                        vxMain += sPts[q][0] - sPts[q - 1][0];
                        vyMain += sPts[q][1] - sPts[q - 1][1];
                    }
                    const steep = Math.abs(vyMain) > Math.abs(vxMain) * 1.15;
                    const rev = steep ? vyMain < 0 : vxMain < 0;
                    const maxTilt = Math.min(o.tilt ?? 1.05, Math.PI / 3); // 严格钳位 ±60°，字头恒朝上
                    const glyph: any = [];
                    let pos: any = 0, ok: any = true, prevAng: any = null, prevPt: any = null;
                    for (let j: any = 0; j < n; j++) {
                        const jj = j, mid = rev ? d0 + span - (pos + cw[jj] / 2) : d0 + pos + cw[jj] / 2, h = Math.max(size * 0.7, 3);
                        const p0 = at(mid - h), p1 = at(mid + h);
                        let dx: any = p1[0] - p0[0], dy: any = p1[1] - p0[1];
                        if (rev) { dx = -dx; dy = -dy; }
                        let ang: any;
                        if (steep) {
                            // 竖排以垂直向下 (0, +1) 为零基准计算偏离角，彻底杜绝 ±90° 符号跳变！
                            const tiltFromVert = Math.atan2(dx, Math.abs(dy) < 1e-4 ? 1e-4 : dy);
                            ang = Math.max(-0.42, Math.min(0.42, -tiltFromVert * 0.45));
                        } else {
                            ang = Math.atan2(dy, dx);
                            while (ang > Math.PI / 2) ang -= Math.PI;
                            while (ang < -Math.PI / 2) ang += Math.PI;
                            ang = Math.max(-maxTilt, Math.min(maxTilt, ang));
                        }
                        if (prevAng !== null) {
                            let da: any = ang - prevAng;
                            while (da > Math.PI) da -= 2 * Math.PI;
                            while (da < -Math.PI) da += 2 * Math.PI;
                            if (Math.abs(da) > o.maxTurn) {
                                ok = false;
                                break;
                            }
                        }
                        prevAng = ang;
                        let [x, y]: any = at(mid);
                        // 读序单调保护：若曲线剧烈折返导致下一字明显倒退则放弃该位置换段重排
                        if (prevPt) {
                            if (!steep && x < prevPt[0] - size * 0.35) { ok = false; break; }
                            if (steep && y < prevPt[1] - size * 0.35) { ok = false; break; }
                        }
                        prevPt = [x, y];
                        if (o.offset) {
                            const tx = p1[0] - p0[0], ty = p1[1] - p0[1], tl = Math.hypot(tx, ty) || 1;
                            let nx: any = ty / tl, ny: any = -tx / tl;
                            if (ny > 0 || (Math.abs(ny) < 0.2 && nx < 0)) {
                                nx = -nx;
                                ny = -ny;
                            }
                            x += nx * o.offset * size;
                            y += ny * o.offset * size;
                        } // 河名放在河道上方（竖向河段放右侧）
                        const r = size * 0.62;
                        const bx: any = [x - r, y - r, x + r, y + r];
                        if (overlaps(bx[0], bx[1], bx[2], bx[3])) {
                            ok = false;
                            break;
                        }
                        glyph.push([chars[jj], x, y, ang, bx]);
                        pos += cw[jj] + gap;
                    }
                    if (!ok)
                        continue;
                    // 读序：首字总在左端（竖排在上端），绘制顺序无关
                    let ux0: any = 1e9, uy0: any = 1e9, ux1: any = -1e9, uy1: any = -1e9;
                    for (const g of glyph) {
                        reserve(g[4]);
                        ux0 = Math.min(ux0, g[4][0]);
                        uy0 = Math.min(uy0, g[4][1]);
                        ux1 = Math.max(ux1, g[4][2]);
                        uy1 = Math.max(uy1, g[4][3]);
                    }
                    if (o.id)
                        this.hits.push({ id: o.id, box: [ux0, uy0, ux1, uy1], name: str, x: (ux0 + ux1) / 2, y: (uy0 + uy1) / 2,
                            workHit:o.workHit, glyphBoxes:o.workHit && glyph.map((g: any)=>g[4]) });
                    c.textAlign = 'center';
                    c.textBaseline = 'middle';
                    c.lineJoin = 'round';
                    for (const [ch, x, y, ang] of glyph) {
                        c.save();
                        c.translate(x, y);
                        c.rotate(ang);
                        c.lineWidth = o.halo || 3;
                        c.strokeStyle = o.haloColor || HALO;
                        c.fillStyle = o.color;
                        drawLabelMap(this.terrain3d, c, ch, 0, 0);
                        c.restore();
                    }
                    used.push(L * f);
                    got++;
                    placed++;
                }
            }
            return placed;
        };
        const drawCustomLabel = ({ cl, ghost }: any, id: any) => {
            const str = String(cl.text || '').trim();
            if (!str || !cl.pts?.length)
                return;
            const size = Math.max(8, Math.min(48, Number(cl.size) || 14)) * (PH ? LS : 1);
            const weight = cl.weight || 600;
            const fontStyle = cl.italic ? 'italic ' : '';
            const color = cl.color || '#3f3a36';
            const halo = cl.halo ?? 3.2;
            const ls = Number.isFinite(cl.ls) ? cl.ls : 2;
            const prevAlpha = c.globalAlpha;
            if (ghost)
                c.globalAlpha = 0.36;
            c.font = `${fontStyle}${weight} ${size}px ${FONT}`;
            if (cl.pts.length === 1) {
                const [gx, gy] = cl.pts[0];
                const ang = ((Number(cl.angle) || 0) * Math.PI) / 180;
                if ('letterSpacing' in c)
                    c.letterSpacing = ls + 'px';
                const w = c.measureText(str).width, h = size;
                const bw = Math.abs(Math.cos(ang)) * w + Math.abs(Math.sin(ang)) * h;
                const bh = Math.abs(Math.sin(ang)) * w + Math.abs(Math.cos(ang)) * h;
                each(gx, gy, (sx: any, sy: any) => {
                    const bx0 = sx - bw / 2 - LP, by0 = sy - bh / 2 - LP, bx1 = sx + bw / 2 + LP, by1 = sy + bh / 2 + LP;
                    if (!ghost)
                        reserve([bx0, by0, bx1, by1]);
                    this.hits.push({ id, box: [bx0, by0, bx1, by1], name: str, x: sx, y: sy });
                    c.save();
                    c.translate(sx, sy);
                    c.rotate(ang);
                    c.textAlign = 'center';
                    c.textBaseline = 'middle';
                    c.lineJoin = 'round';
                    c.lineWidth = halo;
                    c.strokeStyle = HALO;
                    c.fillStyle = color;
                    drawLabelMap(this.terrain3d, c, str, 0, 0);
                    c.restore();
                });
                if ('letterSpacing' in c)
                    c.letterSpacing = '0px';
                c.globalAlpha = prevAlpha;
                return;
            }
            // 沿自定义平滑曲线排字（支持 2 点直线或 3+ 点 Catmull-Rom 样条曲线）
            const sampled = MapView.sampleCurve(cl.pts, this.W, 24);
            if (!sampled || sampled.length < 4) {
                c.globalAlpha = prevAlpha;
                return;
            }
            const box = pathBounds(sampled);
            if (!overlapsLatitude(box, 40)) {
                c.globalAlpha = prevAlpha;
                return;
            }
            const chars = [...str], n = chars.length;
            const cw = chars.map((ch: any) => Math.max(size * 0.25, c.measureText(ch).width));
            const tw = cw.reduce((a: any, b: any) => a + b, 0);
            const fitCurve = cl.fitCurve !== false;
            const fillRatio = Math.max(0.25, Math.min(0.96, Number(cl.curveFill) || 0.78));
            for (const k of MapView.lineCopies(this.W, box[0], box[2], left, right)) {
                const pts: any = [];
                const cum: any = [0];
                for (let i = 0; i < sampled.length; i += 2) {
                    const [sx, sy] = project(sampled[i] + k * this.W, sampled[i + 1]);
                    if (!Number.isFinite(sx) || !Number.isFinite(sy)) {
                        pts.length = 0;
                        break;
                    }
                    if (pts.length) {
                        const prev = pts[pts.length - 1];
                        const dl = Math.hypot(sx - prev[0], sy - prev[1]);
                        if (dl < 0.35)
                            continue;
                        cum.push(cum[cum.length - 1] + dl);
                    }
                    pts.push([sx, sy]);
                }
                if (pts.length < 2)
                    continue;
                const L = cum[cum.length - 1];
                if (L < 4)
                    continue;
                const at = (d0: any) => {
                    const dd = Math.max(0, Math.min(L, d0));
                    let lo: any = 0, hi: any = cum.length - 1;
                    while (hi - lo > 1) {
                        const m = (lo + hi) >> 1;
                        if (cum[m] <= dd)
                            lo = m;
                        else
                            hi = m;
                    }
                    const t = (dd - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
                    return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * t, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * t];
                };
                // 自动字距：铺满曲线时随曲线实际屏幕长度优雅舒展，或使用固定字距居中排布
                let gap: any = ls;
                if (fitCurve && n > 1) {
                    const targetGap = (L * fillRatio - tw) / (n - 1);
                    gap = Math.max(ls, Math.min(size * 3.8, targetGap));
                }
                const span = tw + gap * Math.max(0, n - 1);
                const dStart = (L - span) * 0.5;
                const pStart = pts[0], pEnd = pts[pts.length - 1];
                const steep = Math.abs(pEnd[1] - pStart[1]) > Math.abs(pEnd[0] - pStart[0]) * 1.45;
                let rev: any = cl.autoOrient !== false ? (steep ? pEnd[1] < pStart[1] : pEnd[0] < pStart[0]) : false;
                if (cl.flip)
                    rev = !rev;
                let ux0: any = 1e9, uy0: any = 1e9, ux1: any = -1e9, uy1: any = -1e9, anyVisible: any = false;
                const glyphs: any = [];
                let pos: any = 0;
                const tanStep = Math.max(size * 0.55, 3);
                for (let j: any = 0; j < n; j++) {
                    const mid = rev ? dStart + span - (pos + cw[j] * 0.5) : dStart + pos + cw[j] * 0.5;
                    const [x, y] = at(mid);
                    const p0 = at(mid - tanStep), p1 = at(mid + tanStep);
                    let dx = p1[0] - p0[0], dy = p1[1] - p0[1];
                    if (rev) { dx = -dx; dy = -dy; }
                    let ang: number;
                    if (steep) {
                        const tiltFromVert = Math.atan2(dx, Math.abs(dy) < 1e-4 ? 1e-4 : dy);
                        ang = Math.max(-0.42, Math.min(0.42, -tiltFromVert * 0.45));
                    } else {
                        ang = Math.atan2(dy, dx);
                        while (ang > Math.PI / 2)
                            ang -= Math.PI;
                        while (ang < -Math.PI / 2)
                            ang += Math.PI;
                        ang = Math.max(-1.15, Math.min(1.15, ang));
                    }
                    const r = size * 0.58;
                    const bx: any = [x - r, y - r, x + r, y + r];
                    if (x > -size * 2 && x < this.vw + size * 2 && y > -size * 2 && y < this.vh + size * 2)
                        anyVisible = true;
                    ux0 = Math.min(ux0, bx[0]);
                    uy0 = Math.min(uy0, bx[1]);
                    ux1 = Math.max(ux1, bx[2]);
                    uy1 = Math.max(uy1, bx[3]);
                    glyphs.push([chars[j], x, y, ang, bx]);
                    pos += cw[j] + gap;
                }
                if (!anyVisible)
                    continue;
                c.textAlign = 'center';
                c.textBaseline = 'middle';
                c.lineJoin = 'round';
                for (const [ch, x, y, ang, bx] of glyphs) {
                    if (!ghost)
                        reserve(bx);
                    c.save();
                    c.translate(x, y);
                    c.rotate(ang);
                    c.lineWidth = halo;
                    c.strokeStyle = HALO;
                    c.fillStyle = color;
                    drawLabelMap(this.terrain3d, c, ch, 0, 0);
                    c.restore();
                }
                this.hits.push({ id, box: [ux0, uy0, ux1, uy1], name: str, x: (ux0 + ux1) / 2, y: (uy0 + uy1) / 2 });
            }
            c.globalAlpha = prevAlpha;
        };
        const zoneSeen = new Map();
        const ZONE_FONT = (z: any) => Math.max(11, Math.min(26, 2 * z.d * s * 0.42));
        for (const [, kind, o, id] of items) {
            if (kind === 'custom') {
                drawCustomLabel(o, id);
                continue;
            }
            if (kind === 'plate')
                each(o.x, o.y, (sx, sy, worldX) => {
                    if (!text(N_(id, o.name), sx, sy, { size: 14, weight: 700, color: '#2a3a46', id }))
                        return;
                    c.font = `11px ${FONT}`;
                    c.fillStyle = '#4a5965';
                    c.textAlign = 'center';
                    c.fillText(`运动 ${o.speed.toFixed(1)} cm/年`, sx, sy + 15);
                    const sp = Math.hypot(o.ve, o.vn) || 1;
                    let dx = o.ve / sp, dy = -o.vn / sp;
                    if (terrain) {
                        const [x, y] = project(worldX + dx * 16 / s, o.y + dy * 16 / s);
                        const length = Math.hypot(x - sx, y - sy);
                        if (!(length > 0)) return;
                        dx = (x - sx) / length;
                        dy = (y - sy) / length;
                    }
                    c.strokeStyle = '#2a3a46';
                    c.lineWidth = 2;
                    c.beginPath();
                    c.moveTo(sx - dx * 16, sy + 32 - dy * 16);
                    c.lineTo(sx + dx * 16, sy + 32 + dy * 16);
                    c.moveTo(sx + dx * 16, sy + 32 + dy * 16);
                    c.lineTo(sx + dx * 9 - dy * 5, sy + 32 + dy * 9 + dx * 5);
                    c.moveTo(sx + dx * 16, sy + 32 + dy * 16);
                    c.lineTo(sx + dx * 9 + dy * 5, sy + 32 + dy * 9 - dx * 5);
                    c.stroke();
                    reserve([sx - 20, sy + 15, sx + 20, sy + 50]);
                });
            else if (kind === 'confed') {
                const pxs = (o.size || 1) * 2 * s;
                if (pxs < 28)
                    continue;
                const size = Math.max(15, Math.min(23, 12 + pxs / 13));
                each(o.x, o.y, (sx: number, sy: number) => {
                    if (!text(o.name, sx, sy, { size, weight: 800, color: '#23487a', ls: 4, halo: 4.2, haloColor: 'rgba(255,255,255,.96)', id }))
                        return;
                    const sub = Math.max(10, size * 0.54);
                    text(`${o.nMembers} 国共主邦联`, sx, sy + (size + sub) * LS / 2 + 2 * LP + 1, { size: sub, weight: 700, color: '#466284', ls: 1.5, halo: 3.5, haloColor: 'rgba(255,255,255,.94)' });
                });
            }
            else if (kind === 'state') {
                if (topic === 'trade' && o.fromHistory !== undefined && tradeNamedIds.has(o.fromHistory))
                    continue;
                const subtleState = (topic === 'resources' || topic === 'trade') && !aux.borders && !polTopic;
                const pxs = (o.lsize || 1) * 2 * s;
                if (pxs < (topic === 'compo' ? 34 : subtleState ? 15 : (topic === 'country' && lv === 0 ? 20 : 14)))
                    continue;
                const rawSize = pxs >= 110
                    ? Math.min(22, 14 + pxs / 26)
                    : pxs >= 45
                        ? 12.5 + (pxs - 45) / 18
                        : Math.max(10.5, 9.5 + pxs / 14);
                const size = subtleState ? Math.max(10, Math.min(18, rawSize * 0.86)) : rawSize;
                const weight = subtleState ? 600 : pxs >= 45 ? 700 : 600;
                const ls = pxs >= 110
                    ? Math.min(subtleState ? 5 : 7.5, Math.max(2.0, pxs / 28))
                    : pxs >= 45
                        ? (subtleState ? 1.6 : 2.2)
                        : 1.0;
                const lord = o.liege !== undefined ? countries[o.liege] : null;
                const name = app.names?.[id] || (lv >= 1 || pxs > 60 ? o.name : o.short);
                let subLabel = '', subColor = '#58606d';
                if (!subtleState && lord && (lv >= 1 || pxs >= 42)) {
                    const lordName = lord.short || lord.name;
                    if (!G.AdminSys.canJoinConfederation(o)) {
                        const kind = o.protectorate ? 'protectorate' : o.vassalKind;
                        subLabel = (o.protectorate?.label || G.AdminSys.subjectLabel(kind)) + ' · ' + lordName;
                        if (kind === 'protectorate') subColor = '#5a6170';
                    } else if (lord.confederation) {
                        if (lv >= 1) subLabel = (o.isElector ? '★ 选侯 · ' : '邦联诸侯 · ') + lordName;
                        subColor = '#2e588c';
                    } else if (lord.personalUnion) {
                        subLabel = '联统 · 共奉' + lordName;
                        subColor = '#4b5a78';
                    } else {
                        subLabel = G.AdminSys.subjectLabel(o.vassalKind) + ' · 奉' + lordName + '为宗主';
                    }
                } else if (!subtleState && !lord && lv >= 1) {
                    if (o.confederation) {
                        subLabel = '邦联共主';
                        subColor = '#254a78';
                    } else if (o.personalUnion) {
                        subLabel = '联统主国';
                        subColor = '#4b5a78';
                    }
                }
                const stateColor = subtleState ? '#4c443c' : '#1e242d';
                const stateHaloColor = subtleState ? 'rgba(255,252,244,.90)' : 'rgba(255,255,255,.94)';
                each(o.lx, o.ly, (sx, sy) => {
                    const gap = regionalCapitals ? G.MapIcons.R0.capital + size * LS / 2 + LP + 3 : 0;
                    for (const dy of regionalCapitals ? [0, -gap, gap] : [0]) {
                        const y = sy + dy;
                        if (dy && (y < size || y + size > this.vh))
                            continue;
                        if (!text(name, sx, y, { size, weight, color: stateColor, ls, halo: subtleState ? 3.2 : 3.6, haloColor: stateHaloColor, id }))
                            continue;
                        if (subLabel) {
                            const sub = Math.max(9.5, size * 0.6);
                            text(subLabel, sx, y + (size + sub) * LS / 2 + 2 * LP + 1, { size: sub, weight: 600, color: subColor, ls: 1 });
                        }
                        break;
                    }
                });
            }
            else if (kind === 'province') {
                if (o.lx !== undefined) {
                    const pxs = (o.lsize || 1) * s;
                    if (pxs < 9)
                        continue;
                    const isFief = o.tier === 'fief' || o.tier === 'march';
                    const size = Math.max(10.5, Math.min(14, 9 + pxs / 10));
                    each(o.lx, o.ly, (sx: any, sy: any) => {
                        const ok = text(N_(id, o.name), sx, sy, { size, weight: isFief ? 700 : 600, color: isFief ? '#523426' : '#5c4f46', ls: isFief ? 2.5 : 2, id });
                        if (ok && lv >= 2 && isFief && o.holderLabel)
                            text(o.holderLabel, sx, sy + size + 2, { size: 9.5, weight: 500, color: 'rgba(92,58,44,.78)', ls: 0.5 });
                    });
                }
                else {
                    const ct = d.cities[o.seat];
                    if (ct)
                        each(ct.x, terrain ? ct.y : ct.y + 12 / s, (sx, sy) =>
                            text(N_(id, o.name), sx, terrain ? sy + 12 : sy, { size: 10.5, color: '#6a5f58', ls: 1, id }));
                }
            }
            else if (kind === 'tribe') {
                if (o.size * 4 * s * s < (o.unit ? 3000 : 700))
                    continue;
                each(o.x, o.y, (sx: any, sy: any) => text(N_(id, o.name), sx, sy, o.unit ? { size: 10.5, color: '#7d6448', ls: 1, weight: 500, id } : { size: 11.5, color: '#8a6a4a', ls: 2, weight: 500, id }));
            } // 松散政体的各部：放大到省份一级才显示
            else if (kind === 'jimi') {
                if (o.size * 4 * s * s < 500)
                    continue;
                each(o.x, o.y, (sx: any, sy: any) => text(N_(id, o.name), sx, sy, { size: 11, color: '#7a6a8a', ls: 1, weight: 500, id }));
            }
            else if (kind === 'geo') {
                const l = o, nm = N_(id, l.name);
                if (l.type === 'ocean')
                    each(l.x, l.y, (sx: any, sy: any) => text(nm, sx, sy, { size: 16, color: '#5f88a8', ls: 4, id }));
                else if (l.type === 'sea')
                    each(l.x, l.y, (sx: any, sy: any) => text(nm, sx, sy, { size: 12, color: '#6a93b3', ls: 2, id }));
                else if (l.type === 'continent')
                    each(l.x, l.y, (sx: any, sy: any) => text(nm, sx, sy, { size: 15, weight: 600, color: 'rgba(80,90,70,.75)', ls: 6, id }));
                else if (l.type === 'island')
                    each(l.x, l.y, (sx: any, sy: any) => text(nm, sx, sy, { size: 11, color: '#5a6550', id }));
                else if (l.type === 'lake')
                    each(l.x, l.y, (sx: any, sy: any) => text(nm, sx, sy, { size: 11, color: '#3f7fb0', id }));
                else if (l.type === 'plain' || l.type === 'plateau' && l.len === undefined || l.type === 'basin') {
                    const col = ({ plain: 'rgba(92,112,68,.9)', plateau: 'rgba(132,96,64,.92)', basin: 'rgba(112,96,70,.92)' } as any)[l.type], big = l.size >= (AREA_MAJOR[l.type] || 1e9);
                    each(l.x, l.y, (sx: any, sy: any) => text(nm, sx, sy, { size: big ? 13.5 : 12, weight: 600, color: col, ls: big ? 5 : 3, id }));
                }
                else if (l.type === 'peninsula')
                    each(l.x, l.y, (sx: any, sy: any) => text(nm, sx, sy, { size: 11.5, weight: 600, color: '#5e6852', ls: 2, id }));
                else if (l.type === 'bay')
                    each(l.x, l.y, (sx: any, sy: any) => text(nm, sx, sy, { size: 11.5, weight: 'italic 500', color: '#4b7fa6', ls: 1, id }));
                else if (l.type === 'peak' || l.type === 'snow')
                    each(l.x, l.y, (sx: any, sy: any) => {
                        const snow = l.type === 'snow';
                        if (!text(nm, sx + 6, sy - 6, { size: snow ? 11.5 : 11, weight: snow ? 600 : 500, color: snow ? '#4e7896' : '#6b4f3a', align: 'left', id }))
                            return;
                        c.beginPath();
                        c.moveTo(sx, sy - 4.5);
                        c.lineTo(sx + 4.2, sy + 3);
                        c.lineTo(sx - 4.2, sy + 3);
                        c.closePath();
                        c.fillStyle = snow ? '#ffffff' : '#7a5a44';
                        c.fill();
                        c.lineWidth = 1;
                        c.strokeStyle = snow ? '#5f86a3' : 'rgba(255,255,255,.9)';
                        c.stroke();
                        if (l.h)
                            text(l.h.toLocaleString() + ' m', sx + 6, sy + 9, { size: 9.5, weight: 500, color: snow ? '#5f86a3' : '#7d6a5a', align: 'left' });
                    });
                else if ((l.type === 'range' || l.type === 'ridge' || l.type === 'hills') && l.ridge && pathText(nm, l.ridge, { size: l.type === 'range' ? (l.size > 120 ? 14 : 13) : l.type === 'ridge' ? 12 : 11.5, weight: 600, color: l.type === 'hills' ? '#7d6a4e' : '#8a6446', minGap: 0.35, maxGap: 2.6, fill: 0.62, maxTurn: 0.6, tilt: 0.8, smooth: 1.6, id })) { /* 已沿山脊排字 */ }
                else if (l.type === 'ridge' || l.type === 'hills')
                    continue;
                else {
                    const len = l.len * s;
                    if (len < 40 && lv < 1)
                        continue;
                    let a: any = l.angle;
                    if (Math.cos(a) < 0)
                        a += Math.PI;
                    if (a > Math.PI / 2)
                        a -= Math.PI;
                    if (terrain || l.type === 'plateau' || len < 70)
                        a = 0;
                    each(l.x, l.y, (sx: any, sy: any) => text(nm, sx, sy, { size: 13, weight: 600, color: '#8a6446', ls: 3, angle: a * 0.85, id }));
                }
            }
            else if (kind === 'river') {
                const gp: any = o.stem !== undefined ? stemPath(o.stem) : null, t = o.tier === undefined ? 0 : o.tier;
                if (gp)
                    pathText(N_(id, o.name), gp, { size: t === 0 ? 12 : t === 1 ? 11.5 : 11, weight: t === 0 ? 600 : 500, color: '#2f72a8', minGap: 0.25, maxGap: 1.4, fill: 0.3, maxTurn: 0.7, tilt: 0.8, offset: 0.75, smooth: 1.4, repeat: !terrain && lv >= 2, id });
                else if (!o.minor)
                    each(o.x, o.y, (sx: any, sy: any) => text(N_(id, o.name), sx + 10, sy - 10, { size: 11, color: '#3f7fb0', ls: 1, id }));
            }
            else if (kind === 'zone') {
                const [nm, sub, col, rid] = app.zoneText(zt, o);
                if (!nm)
                    continue;
                let size: any = ZONE_FONT(o);
                const diam = 2 * 2 * o.d * s;
                let ang: any = 0, room: any = diam * 1.25;
                if (o.el > 1.7) {
                    ang = o.a;
                    if (ang > Math.PI / 2)
                        ang -= Math.PI;
                    if (ang < -Math.PI / 2)
                        ang += Math.PI;
                    ang = terrain ? 0 : Math.max(-0.6, Math.min(0.6, ang));
                    room = diam * Math.min(2.6, o.el * 0.9);
                }
                const nch = [...nm].length;
                c.font = `700 ${size}px ${FONT}`;
                let w: any = c.measureText(nm).width;
                if (w > room) {
                    size = Math.max(11, size * room / w);
                    c.font = `700 ${size}px ${FONT}`;
                    w = c.measureText(nm).width;
                }
                if (w > room * 1.15 || 2 * o.d * s < 7)
                    continue;
                const ls = nch > 1 ? Math.max(1, Math.min(size * 0.9, (room * 0.7 - w) / (nch - 1))) : 0;
                const half = (w + ls * (nch - 1)) / 2 * Math.abs(Math.cos(ang)) + size;
                const zkey = topic + ':' + o.c, sep = Math.max(160, w * 2.2);
                each(o.x, o.y, (sx: any, sy: any) => {
                    if (sx - half < 0 || sx + half > this.vw || sy < size || sy > this.vh - size)
                        return;
                    if ((sx + half > this.vw - 70 && sy > this.vh - 190) || (sx - half < 320 && sy > this.vh - 100))
                        return; // 不压在缩放按钮、图层与图例按钮下
                    if (o.sub && zoneSeen.has('g' + o.g))
                        return; // 分块锚点只在这片区域还没有任何注记时补上一个
                    const near = zoneSeen.get(zkey);
                    if (near && near.some(([px2, py2]: any) => Math.hypot(px2 - sx, py2 - sy) < sep))
                        return; // 同一类别相隔太近只写一次
                    const ok = text(nm, sx, sy, { size, weight: 700, color: col || '#33302c', ls, angle: ang, halo: 3.5, id: rid });
                    if (ok) {
                        if (!zoneSeen.has(zkey))
                            zoneSeen.set(zkey, []);
                        zoneSeen.get(zkey).push([sx, sy]);
                        zoneSeen.set('g' + o.g, 1);
                    }
                    if (ok && sub && size >= 12.5)
                        text(sub, sx - Math.sin(ang) * size * 1.05, sy + Math.cos(ang) * size * 1.05, { size: Math.max(9.5, size * 0.6), weight: 500, color: col || '#5a544c', ls: 0.5, angle: ang, halo: 3 });
                });
            }
            else if (kind === 'city') {
                const label = !aux.roads || lv >= 3 || o.capital !== undefined || o.tier === 'metropolis' ||
                    (o.tier === 'city' && (cityRoads?.[+id.slice(5)] !== -1 || G.MapIcons.portOf(o))) ||
                    id === 'city:' + this.selCity || (topic === 'province' && o.seat !== undefined);
                each(o.x, o.y, (sx: number, sy: number) => this.drawCity(o, sx, sy, free, lv, label, id, N_(id, o.name), regionalCapitals && o.capital !== undefined, cityModels.get(+id.slice(5)), separateWonders.has(+id.slice(5))));
            }
            else if (kind === 'fort')
                each(o.x, o.y, (sx:number, sy:number) => {
                    const ruin = G.FortLifecycle.kind(o, Infinity, lv)!=='fort';
                    const gate:TerrainPlacement|null = terrain?.fort(o,ruin);
                    if (gate) {
                        if(gate.hidden)return;
                        const r=gate.radius;
                        sx=gate.x; sy=gate.y;
                        if(!free(sx-r,sy-gate.top,sx+r,sy+gate.bottom))return;
                        terrain.submitCity(gate);
                        this.fortDots.push({fort:o,x:sx,y:sy,r});
                        if (aux.names) text(N_(id,o.name),sx,sy+gate.bottom+9,{size:11,weight:600,color:'#59493a',align:'center',id});
                        return;
                    }
                    if (topic === 'compo' && G.CompoMap && G.CompoMap.ready()) {
                        const fk = G.FortLifecycle.kind(o, Infinity, lv) === 'fort' ? 'fort' : 'ruin', bx = G.CompoMap.placeBox(fk, sx, sy, zr);
                        if (!free(bx[0] + 2, bx[1] + 2, bx[2] - 2, bx[3]))
                            return;
                        G.CompoMap.drawPlace(c, fk, sx, sy, zr, aux.humA > 0.04 ? 2 : 0);
                        this.fortDots.push({ fort: o, x: sx, y: sy });
                        c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
                        if (!aux.roads || lv >= 3) text(N_(id, o.name), bx[2] + 3, (bx[1] + bx[3]) / 2, { size: 10.5, weight: 600, color: '#5a3f30', align: 'left', id });
                        return;
                    }
                    if (!free(sx - 5, sy - 5, sx + 5, sy + 5))
                        return;
                    if (G.FortLifecycle.kind(o, Infinity, lv) === 'fort')
                        G.MapIcons.drawFort(c, sx, sy, 'fort', 4.2);
                    else
                        G.MapIcons.drawRuin(c, sx, sy, 12);
                    this.fortDots.push({ fort: o, x: sx, y: sy });
                    if (!aux.roads || lv >= 3) text(N_(id, o.name), sx + 8, sy, { size: 11, weight: 600, color: '#5a3f30', align: 'left', id });
                });
            else if (kind === 'wonder')
                each(o.x, o.y, (sx: number, sy: number) => this.drawWonder(o, sx, sy, overlaps, reserve, poiLv, id, N_(id, o.name), PH, LS, LP));
            else if (kind === 'natural')
                each(o.x, o.y, (sx: any, sy: any) => this.drawNatural(o, sx, sy, overlaps, reserve, poiLv, id, N_(id, o.name), PH, LS, LP));
            else if (kind === 'workPointLabel') {
                const wp = o, wName = N_(id, wp.work.name);
                if (wp.work.geom === 'micro') {
                    const [cx,cy] = wp.center;
                    const pos = [[cx,cy-23],[cx,cy+23],[cx-23,cy],[cx+23,cy]].find(([x,y]: any)=>
                        x>=9 && y>=9 && x<this.vw-9 && y<this.vh-9 &&
                        !this.cityDots.some((p: any)=>Math.hypot(x-p.x,y-p.y)<21) &&
                        !this.workHitCache.workPoints.some((p: any)=>Math.hypot(x-p.x,y-p.y)<20) && free(x-8,y-8,x+8,y+8));
                    if (!pos) continue;
                    [wp.x,wp.y]=pos;
                    wp.r=5.2;
                    G.MapIcons.drawWorkPoint(c,wp.x,wp.y,wp.work.glyph,G.DataWorks.CATS[wp.work.cat].col,wp.seg.now,wp.r);
                    this.workHitCache.workPoints.push(wp);
                    if (!isPoiTopic && !aux.names) continue;
                }
                const size = 10.5 * (PH ? LS : 1);
                c.font = `600 ${size}px ${FONT}`;
                const tw = c.measureText(wName).width, R = (wp.r || 5.2) + 2;
                const dirs: any = [
                    [wp.x + R + 3, wp.y, 'left'],
                    [wp.x - R - 3 - tw, wp.y, 'left'],
                    [wp.x, wp.y - R - size * 0.65, 'center'],
                    [wp.x, wp.y + R + size * 0.65, 'center']
                ];
                for (const [tx, ty, al] of dirs) {
                    const bx0 = al === 'left' ? tx - LP : tx - tw / 2 - LP;
                    const bx1 = al === 'left' ? tx + tw + LP : tx + tw / 2 + LP;
                    const by0 = ty - size / 2 - LP, by1 = ty + size / 2 + LP;
                    if (overlaps(bx0, by0, bx1, by1)) continue;
                    reserve([bx0, by0, bx1, by1]);
                    this.hits.push({ id, box: [bx0, by0, bx1, by1], name: wName, x: (bx0 + bx1) / 2, y: ty, workHit:wp });
                    c.save();
                    c.textAlign = al; c.textBaseline = 'middle'; c.lineJoin = 'round';
                    c.lineWidth = 3; c.strokeStyle = HALO; c.strokeText(wName, tx, ty);
                    c.fillStyle = '#2d4558'; c.fillText(wName, tx, ty);
                    c.restore();
                    break;
                }
            }
            else if (kind === 'workLabel') {
                let seg: any = null, bestN: any = 0;
                for (const s0 of (o.segs || [])) {
                    if (s0.supersededBy || s0.now === 'superseded') continue;
                    if (s0.pts && s0.pts.length > bestN) { bestN = s0.pts.length; seg = s0; }
                }
                if (seg && seg.pts && seg.pts.length >= 4) {
                    const gp: any = [];
                    let prevX: any = seg.pts[0];
                    for (let i: any = 0; i + 1 < seg.pts.length; i += 2) {
                        let gx: any = seg.pts[i];
                        if (i > 0 && Math.abs(gx - prevX) > this.W * 0.5) gx += Math.round((prevX - gx) / this.W) * this.W;
                        prevX = gx;
                        gp.push(gx, seg.pts[i + 1]);
                    }
                    if (o.style === 'canal') {
                        const isRuin = o.now === 'ruin' || o.now === 'abandoned';
                        const canalCol = isRuin ? '#6a8294' : (topic === 'compo' ? '#355f7a' : '#2f72a8');
                        pathText(N_(id, o.name), gp, {
                            size: lv >= 2 ? 11.5 : 11, weight: 500, color: canalCol,
                            minGap: 0.25, maxGap: 1.4, fill: 0.36, maxTurn: 0.75, tilt: 0.8,
                            offset: 0.75, smooth: 1.4, repeat: lv >= 2, halo: 3, haloColor: HALO, id, workHit:{work:o,seg}
                        });
                    } else {
                        const stCol = o.style === 'wall' || o.style === 'beacon' ? '#524034'
                            : o.style === 'coastdef' ? '#3c5a6e'
                            : o.style === 'rail' ? '#3a3f46'
                            : o.style === 'plank' ? '#8a562c' : '#9c432b';
                        pathText(N_(id, o.name), gp, {
                            size: lv >= 2 ? 10.8 : 10, weight: 600, color: stCol,
                            minGap: 0.25, maxGap: 1.4, fill: 0.35, maxTurn: 0.75, tilt: 0.8,
                            offset: 0.75, smooth: 1.5, repeat: lv >= 2, halo: 3, haloColor: HALO, id, workHit:{work:o,seg}
                        });
                    }
                }
            }
            else if (kind === 'heritage')
                each(o.x, o.y, (sx: any, sy: any) => this.drawHeritage(o, sx, sy, overlaps, reserve, poiLv, id, N_(id, o.name), PH, LS, LP));
        }
    };
    // 遗迹徽章：按类别着色（宗教紫、战争红、人文褐），中间一个字标明种类
