    let gv: any = null, gctx: any = null, gimg: any = null, gbuf: any = null, gR: any, gG: any, gB: any, gA: any, crisp: any, prevGA: any = null, prevOwn: any = -1, cR: any, cG: any, cB: any, cAa: any, cN: any, CW: any = 0, CH: any = 0, UXr: any, UYr: any, UZr: any;
    function prepGradient() {
        gv = document.createElement('canvas');
        gv.width = H.W;
        gv.height = H.H;
        gctx = gv.getContext('2d');
        gimg = gctx.createImageData(H.W, H.H);
        gbuf = gimg.data;
        const n = H.nR + 1;
        gR = new Float32Array(n);
        gG = new Float32Array(n);
        gB = new Float32Array(n);
        gA = new Float32Array(n);
        crisp = new Uint8Array(n);
        prevGA = null;
        prevOwn = -1;
        CW = Math.ceil(H.W / GB);
        CH = Math.ceil(H.H / GB);
        cR = new Float32Array(CW * CH);
        cG = new Float32Array(CW * CH);
        cB = new Float32Array(CW * CH);
        cAa = new Float32Array(CW * CH);
        cN = new Float32Array(CW * CH);
        for (let i: any = 0; i < H.regionOf.length; i++)
            if (H.regionOf[i]) {
                const y = (i / H.W) | 0, x = i - y * H.W;
                cN[((y / GB) | 0) * CW + ((x / GB) | 0)]++;
            }
        UXr = new Float64Array(n);
        UYr = new Float64Array(n);
        UZr = new Float64Array(n);
        for (let r: any = 1; r < n; r++) {
            const lon = H.cx[r] / H.FW * 2 * Math.PI, lat = (0.5 - H.cy[r] / H.FH) * Math.PI;
            UXr[r] = Math.cos(lat) * Math.cos(lon);
            UYr[r] = Math.cos(lat) * Math.sin(lon);
            UZr[r] = Math.sin(lat);
        }
    }
    const kmR = (a: any, b: any) => { const dx = UXr[a] - UXr[b], dy = UYr[a] - UYr[b], dz = UZr[a] - UZr[b]; return Math.sqrt(dx * dx + dy * dy + dz * dz) * (H.Rkm || 6371); };
    const trapMapTl: WeakMap<object, Set<() => void>> = ((G as any).__atlasWasmTraps ||= new WeakMap());
    function registerWasmTrapTl(ex: object | null | undefined, fb: () => void) {
        if (!ex || typeof ex !== 'object') return;
        let set = trapMapTl.get(ex);
        if (!set) trapMapTl.set(ex, set = new Set());
        set.add(fb);
    }
    function poisonWasmTl(ex: object | null | undefined, fb: () => void) {
        const set = ex && trapMapTl.get(ex);
        if (set) {
            trapMapTl.delete(ex);
            for (const fn of set) try { fn(); } catch (_) { }
        }
        fb();
    }
    let gradientKernel: any;
    function bindGradient(instance: any) {
        const exgradientKernel = instance && instance.exports;
        // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
        if (!exgradientKernel || !exgradientKernel.memory || ['gradient_buffer','gradient_prepare','gradient_run'].some(n => typeof exgradientKernel[n] !== 'function')) { bindGradientFallback(); return; }
        gradientKernel = exgradientKernel;
        registerWasmTrapTl(exgradientKernel, () => { if (gradientKernel === exgradientKernel) bindGradientFallback(); });
    }
    function bindGradientFallback() {
        gradientKernel = null; // JS 兜底即下方 buildGradientJs 原实现
    }
    function buildGradient() {
        const n = H.nR + 1;
        const own = layer === 'state' || layer === 'sys' || layer === 'prov' ? .74 : 0;
        let changed: any = !prevGA || own !== prevOwn;
        if (!changed)
            for (let r: any = 1; r < n; r++)
                if (gA[r] !== prevGA[r * 4] || (gA[r] && (gR[r] !== prevGA[r * 4 + 1] || gG[r] !== prevGA[r * 4 + 2] || gB[r] !== prevGA[r * 4 + 3]))) {
                    changed = true;
                    break;
                }
        if (!changed)
            return;
        prevOwn = own;
        if (!prevGA)
            prevGA = new Float32Array(n * 4);
        for (let r = 1; r < n; r++) {
            prevGA[r * 4] = gA[r];
            prevGA[r * 4 + 1] = gR[r];
            prevGA[r * 4 + 2] = gG[r];
            prevGA[r * 4 + 3] = gB[r];
        }
        const W = H.W, Hh = H.H, reg = H.regionOf;
        let wasmDone = false;
        if (gradientKernel && typeof gradientKernel.gradient_prepare === 'function'
            && Number.isInteger(W) && W > 0 && Number.isInteger(Hh) && Hh > 0
            && Number.isInteger(CW) && CW > 0 && Number.isInteger(CH) && CH > 0
            && reg && reg.length === W * Hh && gbuf && gbuf.length >= W * Hh * 4) {
            const kernel = gradientKernel;
            try {
                const { memory, gradient_prepare, gradient_buffer, gradient_run } = kernel;
                const cells = W * Hh, coarse = CW * CH;
                if (gradient_prepare(cells, n, coarse, cells * 4)) {
                    let buffer = memory.buffer;
                    new Uint32Array(buffer, gradient_buffer(0) >>> 0, cells).set(reg);
                    new Float32Array(buffer, gradient_buffer(1) >>> 0, n).set(gR);
                    new Float32Array(buffer, gradient_buffer(2) >>> 0, n).set(gG);
                    new Float32Array(buffer, gradient_buffer(3) >>> 0, n).set(gB);
                    new Float32Array(buffer, gradient_buffer(4) >>> 0, n).set(gA);
                    new Uint8Array(buffer, gradient_buffer(5) >>> 0, n).set(crisp);
                    new Float32Array(buffer, gradient_buffer(10) >>> 0, coarse).set(cN);
                    gradient_run(W, Hh, GB, CW, CH, own);
                    buffer = memory.buffer;
                    cR.set(new Float32Array(buffer, gradient_buffer(6) >>> 0, coarse));
                    cG.set(new Float32Array(buffer, gradient_buffer(7) >>> 0, coarse));
                    cB.set(new Float32Array(buffer, gradient_buffer(8) >>> 0, coarse));
                    cAa.set(new Float32Array(buffer, gradient_buffer(9) >>> 0, coarse));
                    gbuf.set(new Float32Array(buffer, gradient_buffer(11) >>> 0, cells * 4));
                    wasmDone = true;
                }
            } catch (e) {
                poisonWasmTl(kernel, () => { if (gradientKernel === kernel) bindGradientFallback(); });
            }
        }
        if (!wasmDone)
            buildGradientJs(W, Hh, reg, n, own);
        gctx.putImageData(gimg, 0, 0);
    }
    function buildGradientJs(W: number, Hh: number, reg: ArrayLike<number>, _n: number, own: number) {
        cR.fill(0);
        cG.fill(0);
        cB.fill(0);
        cAa.fill(0);
        for (let y = 0; y < Hh; y++) {
            const cy = ((y / GB) | 0) * CW;
            for (let x: any = 0; x < W; x++) {
                const r = reg[y * W + x];
                if (!r)
                    continue;
                const a = gA[r];
                if (!a)
                    continue;
                const k = cy + ((x / GB) | 0);
                cR[k] += gR[r] * a;
                cG[k] += gG[r] * a;
                cB[k] += gB[r] * a;
                cAa[k] += a;
            }
        }
        for (let k: any = 0; k < cN.length; k++)
            if (cN[k]) {
                cR[k] /= cN[k];
                cG[k] /= cN[k];
                cB[k] /= cN[k];
                cAa[k] /= cN[k];
            }
        gbuf.fill(0);
        for (let y: any = 0; y < Hh; y++) {
            const v = (y + 0.5) / GB - 0.5, y0 = Math.max(0, Math.min(CH - 1, Math.floor(v))), y1 = Math.min(CH - 1, y0 + 1), fy = Math.max(0, Math.min(1, v - y0));
            for (let x: any = 0; x < W; x++) {
                const i = y * W + x, r = reg[i];
                if (!r || crisp[r])
                    continue;
                const u = (x + 0.5) / GB - 0.5, xf = Math.floor(u), fx = u - xf, x0 = ((xf % CW) + CW) % CW, x1 = (x0 + 1) % CW;
                let sw: any = 0, R0: any = 0, G0: any = 0, B0: any = 0, A0: any = 0;
                const acc = (k: any, w: any) => { if (!cN[k] || !w)
                    return; sw += w; R0 += cR[k] * w; G0 += cG[k] * w; B0 += cB[k] * w; A0 += cAa[k] * w; };
                acc(y0 * CW + x0, (1 - fx) * (1 - fy));
                acc(y0 * CW + x1, fx * (1 - fy));
                acc(y1 * CW + x0, (1 - fx) * fy);
                acc(y1 * CW + x1, fx * fy);
                if (!sw || A0 <= 0)
                    continue;
                // 松散政权仍按距离渐淡，但在区域内以当年的本国颜色为主，避免相邻诸部混成一片。
                const al = A0 / sw * (1 - own) + gA[r] * own, o = i * 4;
                gbuf[o] = R0 / A0 * (1 - own) + gR[r] * own;
                gbuf[o + 1] = G0 / A0 * (1 - own) + gG[r] * own;
                gbuf[o + 2] = B0 / A0 * (1 - own) + gB[r] * own;
                gbuf[o + 3] = al * 255;
            }
        }
    }
    // 凹形疆域、湖泊和飞地不能把国名或省名挤进邻国。
    function labelPoint(regs: any, x: any, y: any) {
        const W = H.FW, row = Math.floor(y), col = ((Math.floor(x) % W) + W) % W;
        const at = row >= 0 && row < H.FH ? H.regionF[row * W + col] : 0;
        if (at > 0 && regs.includes(at))
            return [x, y];
        let best: any = null, distance: any = Infinity;
        for (const r of regs) {
            if (!regionLabelPoints.has(r)) {
                let point: any = null, dmin: any = Infinity;
                for (let i: any = pxOff[r]; i < pxOff[r + 1]; i++) {
                    const f = pxList[i], py = Math.floor(f / W) + 0.5, px = f % W + 0.5;
                    let dx: any = Math.abs(px - H.cx[r]);
                    dx = Math.min(dx, W - dx);
                    const d = dx * dx + (py - H.cy[r]) ** 2;
                    if (d < dmin) {
                        dmin = d;
                        point = [px, py];
                    }
                }
                regionLabelPoints.set(r, point);
            }
            const point = regionLabelPoints.get(r);
            if (!point)
                continue;
            let dx: any = Math.abs(point[0] - x);
            dx = Math.min(dx, W - dx);
            const d = dx * dx + (point[1] - y) ** 2;
            if (d < distance) {
                distance = d;
                best = point;
            }
        }
        return best;
    }
    // ---------- 着色 ----------
    function recolor() {
        const nR = H.nR, y = year;
        const { byCountry } = diplomacy.at(y), pact = byCountry.get(focusP)?.group;
        const isAlly = (p: any) => pact && pact.members.includes(p) && p !== focusP;
        const opponent = layer === 'alliance' ? pact?.against : undefined;
        polN.fill(0);
        ownedN.fill(0);
        const labG = new Map();
        const addLab = (k: any, name: any, r: any, w: any, s: any) => {
            let g: any = labG.get(k);
            if (!g)
                labG.set(k, g = { key: k, name, cs: 0, sn: 0, sy: 0, w: 0, px: 0, regs: [], st: new Float64Array(9) });
            if (H.newW && H.newW[r] > 0.5)
                g.nw = true;
            if (k[0] === 'v' || k[0] === 'p')
                g.regs.push(r);
            g.px += pxOff[r + 1] - pxOff[r]; // 全分辨率像素数：换算成屏幕上的实际大小，决定缩放到哪一级才标名
            const ang = H.cx[r] / (H.W * 2) * 2 * Math.PI;
            g.cs += Math.cos(ang) * w;
            g.sn += Math.sin(ang) * w;
            g.sy += H.cy[r] * w;
            g.w += w;
            if (s)
                g.st[s] += w;
        };
        const provSeen = new Set();
        col[0] = 0;
        key[0] = -9;
        crisp[0] = 0;
        gA[0] = 0;
        if (!rkey || rkey.length !== nR + 1)
            rkey = new Int32Array(nR + 1);
        rkey.fill(-9);
        vasN = {};
        sysTally = { _w: 0, _tribal: 0 };
        const systems: any = layer==='sys' ? [] : null;
        armyTally = { _w: 0, _tribal: 0 };
        popTally = { sum: 0, area: 0, pop: [0, 0, 0, 0, 0], ar: [0, 0, 0, 0, 0] };
        for (let r: any = 1; r <= nR; r++) {
            const s = stageAt(r, y), cu = cultureAt(r, y, s), cuSince = LOG_SINCE;
            let rgb: any = null, a: any = 0, grad: any = false;
            key[r] = cu === null ? -9 : cu; // 发展阶段图层里，不同文明之间也画界线（国家图层按政权）
            let strp: any = 0;
            pkey[r] = -1;
            const fv = focusP >= 0 && layer !== 'alliance' && FOCUS_LAYERS.has(layer) ? (() => { const o = ownerAt(r, y); return o >= 0 && !inFocus(o, y) && focusVassal(o, y); })() : false;
            fvas[r] = fv ? 1 : 0;
            if (layer === 'alliance') {
                const p = ownerAt(r, y), country = p >= 0 ? countryOf(p, y) : -1;
                key[r] = country;
                if (country >= 0) {
                    polN[p]++;
                    ownedN[country]++;
                    const group = byCountry.get(country)?.group;
                    const target = country === opponent;
                    const selected = focusP >= 0 && inFocus(country, y);
                    // 同盟图由盟约着色，国界依然保留。只在聚焦后突出共同防范的对象。
                    const highlight = group && (focusP < 0 || isAlly(country) || selected);
                    rgb = target ? rivalColor(pact) : highlight ? group.color : selected ? mapColor(country) : [220, 214, 201];
                    a = target || highlight || selected ? .89 : .43;
                    rkey[r] = target ? -2 : highlight ? group.id : -1;
                    if (highlight || target || selected)
                        addLab('p' + country + ':' + H.landComp[r], '', r, H.area[r], s);
                }
            }
            else if (layer === 'state' || layer === 'prov') {
                const p = ownerAt(r, y), country = p >= 0 ? countryOf(p, y) : -1;
                key[r] = country >= 0 ? country : -9;
                rkey[r] = country >= 0 ? realmAt(country, y) : -9;
                if (p >= 0) {
                    rgb = mapColor(country);
                    if (layer === 'state' && (inFocus(p, y) || fv || isAlly(p)))
                        addLab('p' + p + ':' + H.landComp[r], '', r, H.area[r], s);
                    polN[p]++;
                    ownedN[countryOf(p, y)]++;
                    const cp = capAt(p, y), cs = cp ? stageAt(cp[2], y) : 4;
                    if (isRebel(p, y)) {
                        rgb = mixTl(rgb, [200, 40, 32], 0.55);
                        a = 0.8;
                        strp = 1;
                        pkey[r] = -2;
                    } // 起义军控制：红色斜纹
                    else if (cs <= 2 || looseAtY(H.polities[p], y)) {
                        grad = true;
                        a = (layer === 'prov' ? 0.4 : 0.88) * Math.max(0.3, Math.min(1, 1.25 - kmR(cp ? cp[2] : r, r) / (cs <= 3 ? 320 : 900)));
                    } // 只有游牧、部落、落后政体与酋邦画成由都城向外渐淡；城邦、王国已是成形的国家，画实色（古典时代的列国不是“落后文明”）
                    else {
                        a = layer === 'state' ? .85 : .74;
                        const v = orgAt(p, y) ? provAt(r, y) : -2;
                        pkey[r] = v;
                        if (v === -1) {
                            if (y - ownSince(r, y) < OCC_YEARS)
                                strp = 1;
                            else
                                a = 0.5;
                        } // 新占领、尚未建制：斜纹；久已据有却在行政所及之外的边地只淡涂，不算“被占领”
                        else if (layer === 'prov' && v >= 0) {
                            rgb = H.provinces[v].color;
                            addLab('v' + v, provName(v, y), r, H.area[r], 0);
                            provSeen.add(v);
                        }
                        else if (layer === 'prov')
                            a = 0.35;
                    }
                }
                else if (s >= 1) {
                    rgb = FARMER;
                    a = 0.2;
                    grad = true;
                }
            }
            else if (layer === 'sys') {
                const p = ownerAt(r, y), country = p >= 0 ? countryOf(p, y) : -1;
                key[r] = p >= 0 ? (isRebel(p, y) ? p : country) : -9;
                rkey[r] = country >= 0 && !isRebel(p, y) ? realmAt(country, y) : key[r];
                if (p >= 0) {
                    polN[p]++;
                    ownedN[country]++;
                    const top = rkey[r], cl = systems[p] ??= sysAt(p, y);
                    rgb = sysColor(cl);
                    a = 0.8;
                    if (top !== country && !isRebel(p, y))
                        rgb = mixTl(rgb, [255, 255, 255], 0.22);
                    if (cl === 'rebel')
                        strp = 1;
                    else if (cl === 'tribal' || cl === 'nomad' || cl==='arcane-tribal' || cl==='arcane-nomad' || looseAtY(H.polities[p], y)) {
                        const cp = capAt(p, y), cs = cp ? stageAt(cp[2], y) : 3;
                        grad = true;
                        a = 0.88 * Math.max(0.3, Math.min(1, 1.25 - kmR(cp ? cp[2] : r, r) / (cs <= 3 ? 320 : 900)));
                    }
                    const T = sysTally[cl] || (sysTally[cl] = { w: 0, ps: new Map() });
                    T.w += H.weight[r];
                    T.ps.set(country, (T.ps.get(country) || 0) + 1);
                    sysTally._w += H.weight[r];
                    if (inFocus(p, y) || fv)
                        addLab('p' + p + ':' + H.landComp[r], '', r, H.area[r], s);
                }
                else if (s >= 1) {
                    rgb = FARMER;
                    a = 0.2;
                    grad = true;
                    sysTally._w += H.weight[r];
                    sysTally._tribal += H.weight[r];
                }
            }
            else if (layer === 'army') {
                const p = ownerAt(r, y);
                key[r] = p >= 0 ? p : -9;
                if (p >= 0) {
                    polN[p]++;
                    ownedN[countryOf(p, y)]++;
                    const k = isRebel(p, y) ? 'levy' : (G.MilitaryUI.msysAt(H, p, y) || 'levy'), S = G.Military.SYSTEMS[k];
                    rgb = mixTl(S.color, [255, 255, 255], [0.42, 0.52, 0.34, 0.47][((p * 2654435761) >>> 0) % 4]);
                    a = 0.8;
                    if (isRebel(p, y))
                        strp = 1;
                    const T = armyTally[k] || (armyTally[k] = { w: 0, ps: new Map() });
                    T.w += H.weight[r];
                    T.ps.set(countryOf(p, y), (T.ps.get(countryOf(p, y)) || 0) + 1);
                    armyTally._w += H.weight[r];
                    if (inFocus(p, y) || fv)
                        addLab('p' + p + ':' + H.landComp[r], '', r, H.area[r], s);
                }
                else if (s >= 1) {
                    rgb = FARMER;
                    a = 0.2;
                    grad = true;
                    armyTally._w += H.weight[r];
                    armyTally._tribal += H.weight[r];
                }
            }
            else if (layer === 'stage') {
                if (ideaSel >= 0 && H.ideas) {
                    const t = ideaAt(ideaSel, r);
                    if (t <= y) {
                        rgb = STAGE_COL[H.ideas[ideaSel].s];
                        a = 0.42 + 0.4 * Math.min(1, (y - t) / 200);
                        key[r] = 1;
                    }
                    else if (s >= 1) {
                        rgb = [176, 170, 160];
                        a = 0.5;
                        key[r] = 0;
                    }
                }
                else if (s >= 1) {
                    rgb = STAGE_COL[s];
                    a = s >= 3 ? 0.74 : 0.5;
                }
            } /* 思潮：默认按接纳到的阶段着色；选中一条思潮则看它的传播 */
            else if (layer === 'dejure') {
                const DJ = H.dejure, t = DJ ? G.HistoryDejure.topAt(DJ, r, y) : -1, p = ownerAt(r, y);
                key[r] = t >= 0 ? t : -9; // 法理：最高法理头衔；被他国占据的法理之地画斜纹
                if (p >= 0) {
                    polN[p]++;
                    ownedN[countryOf(p, y)]++;
                }
                if (t >= 0) {
                    const X = DJ.titles[t], h = G.HistoryDejure.holderAt(X, y);
                    rgb = X.color;
                    a = h < 0 ? 0.4 : X.rank === 'e' ? 0.82 : 0.74;
                    if (!djCard || djIn(t, y))
                        addLab('j' + t, djName(X), r, H.area[r], 0);
                    if (h >= 0 && p >= 0 && realmAt(countryOf(p, y), y) !== realmAt(h, y))
                        strp = 1;
                }
                if (djCard && rgb) {
                    if (!djIn(t, y)) {
                        rgb = mixTl(rgb, [208, 203, 194], 0.85);
                        a = Math.min(a, 0.26);
                        strp = 0;
                    }
                    else
                        a = Math.max(a, 0.66);
                } // 选中一个头衔：其法理之外变灰，之内（含空缺）画足
                if (!rgb && s >= 1) {
                    rgb = FARMER;
                    a = 0.2;
                    grad = true;
                }
            } // 只有尚无法理的人居之地才画部族底色（以前未选头衔时会把所有头衔的颜色盖掉）
            else if (layer === 'pop') {
                const pp = regPopAt(r, y), ar = H.area[r];
                if (pp >= 1 && ar > 0) {
                    const ps = popPos(pp / ar), b = Math.min(4, Math.floor(ps));
                    rgb = popColor(ps);
                    a = 0.55 + 0.35 * Math.min(1, ps / 4);
                    grad = true;
                    popTally.sum += pp;
                    popTally.area += ar;
                    popTally.pop[b] += pp;
                    popTally.ar[b] += ar;
                }
            } // 人口：当年的区块人口密度
            else if (layer === 'culture') {
                if (cu !== null) {
                    rgb = cuColor(cu);
                    a = cu === -1 ? 0.25 : 0.32 + 0.5 * Math.min(1, (y - cuSince) / 700);
                    grad = true;
                }
            } // 辐射圈：传入越久越浓
            else {
                const f = religionAt(r, y, cu), fSince = LOG_SINCE;
                key[r] = f === null ? -9 : f >= 0 ? f : -100 + (cu || 0);
                if (f === null) { }
                else if (f >= 0) {
                    rgb = relColor(f);
                    a = 0.32 + 0.5 * Math.min(1, (y - fSince) / 500);
                    if ((!relCard || relCard.f === f) && H.religions[f])
                        addLab('r' + f, H.religions[f].name, r, H.area[r], 0);
                }
                else {
                    rgb = mixTl(cuColor(cu), [250, 246, 236], 0.55);
                    a = 0.32;
                }
                if (relCard && rgb && f !== relCard.f) {
                    rgb = mixTl(rgb, [208, 203, 194], 0.82);
                    a = Math.min(a, 0.3);
                }
                else if (relCard && rgb)
                    a = Math.max(a, 0.7); // 选中一个宗教：其余信仰变灰
                grad = f !== null;
            }
            if (layer !== 'alliance' && focusP >= 0 && FOCUS_LAYERS.has(layer) && !fv) {
                const o = ownerAt(r, y);
                if (!inFocus(o, y) && !(layer === 'state' && isAlly(o)) && rgb) {
                    rgb = mixTl(rgb, [208, 203, 194], 0.82);
                    a = Math.min(a, 0.32);
                    strp = 0;
                }
            } // 单国视角：其他国家变灰
            if (grad) {
                crisp[r] = 0;
                col[r] = VEIL;
                gR[r] = rgb[0];
                gG[r] = rgb[1];
                gB[r] = rgb[2];
                gA[r] = Math.round(a * 16) / 16;
            }
            else {
                crisp[r] = rgb ? 1 : 0;
                col[r] = rgb ? overVeil(rgb, a) : VEIL;
                gA[r] = 0;
            }
            if (strp)
                col[r] = (col[r] & 0x00ffffff) | (((col[r] >>> 24) - 1) << 24) >>> 0;
            stripe[r] = strp; // 斜纹区块颜色略作区分以便增量重涂
            if (layer !== 'pop' && layer !== 'religion' && layer !== 'state' && layer !== 'alliance' && layer !== 'sys' && layer !== 'army' && layer !== 'dejure' && cu !== null && cu !== -1) {
                const cdef = cu >= 0 ? H.civs[cu] : H.ancient[-2 - cu];
                if (cdef) addLab(cu >= 0 ? 'c' + cu : 'a' + (-2 - cu), cdef.name, r, H.area[r], s);
            }
        }
        // 清晰层：全分辨率区块编号图查色，只重涂变了颜色的区块
        {
            let x0: any = 1e9, y0: any = 1e9, x1: any = -1, y1: any = -1, first: any = prevCol[0] === 1;
            for (let r: any = 1; r <= nR; r++) {
                const c = col[r];
                if (c === prevCol[r])
                    continue;
                prevCol[r] = c;
                if (stripe[r]) {
                    const c2 = overVeil([c & 255, (c >> 8) & 255, (c >> 16) & 255], .72), FW = H.FW;
                    for (let i: any = pxOff[r]; i < pxOff[r + 1]; i++) {
                        const px = pxList[i], yy = (px / FW) | 0;
                        buf[px] = (px - yy * FW + yy) % 4 === 0 ? c2 : c;
                    }
                }
                else
                    for (let i: any = pxOff[r]; i < pxOff[r + 1]; i++)
                        buf[pxList[i]] = c;
                const b = 4 * r;
                if (pxBox[b + 2] < 0)
                    continue;
                if (pxBox[b] < x0)
                    x0 = pxBox[b];
                if (pxBox[b + 1] < y0)
                    y0 = pxBox[b + 1];
                if (pxBox[b + 2] > x1)
                    x1 = pxBox[b + 2];
                if (pxBox[b + 3] > y1)
                    y1 = pxBox[b + 3];
            }
            prevCol[0] = 0;
            if (first)
                ovCtx.putImageData(img, 0, 0);
            else if (x1 >= 0)
                ovCtx.putImageData(img, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
        }
        buildGradient();
        // 界线只画在清晰层上（古典时代以后的国家、发展阶段）
        const O = H.outline;
        edgePath = new Path2D();
        vasEdgePath = new Path2D();
        fvEdgePath = new Path2D();
        fvEdgePath.segs = [];
        provEdgePath = new Path2D();
        edgePath.segs = [];
        vasEdgePath.segs = [];
        provEdgePath.segs = [];
        for (let k: any = 0; k < O.segA.length; k++) {
            const a = O.segA[k], b = O.segB[k];
            if ((fvas[a] || fvas[b]) && a && b && key[a] !== key[b]) {
                fvEdgePath.addPath(segPath[k]);
                fvEdgePath.segs.push(k);
                continue;
            } // 单国视角：附庸一圈虚线（与宗主之间、与外国之间都是）
            if (!crisp[a] && !crisp[b])
                continue;
            if (layer === 'alliance') {
                if (key[a] === key[b]) continue;
                const samePact = rkey[a] >= 0 && rkey[a] === rkey[b];
                const neutral = (rkey[a] === -1 || rkey[a] === -9) && (rkey[b] === -1 || rkey[b] === -9);
                const path = samePact ? vasEdgePath : neutral ? provEdgePath : edgePath;
                path.addPath(segPath[k]);
                path.segs.push(k);
            }
            else if (key[a] !== key[b] && (layer === 'state' || layer === 'prov' || layer === 'sys') && rkey[a] >= 0 && rkey[a] === rkey[b]) {
                vasEdgePath.addPath(segPath[k]);
                vasEdgePath.segs.push(k);
            } // 宗主与附庸之间：虚线（同一宗藩体系）
            else if (layer === 'sys' && key[a] !== key[b] && crisp[a] && crisp[b] && col[a] === col[b] && !stripe[a] && !stripe[b]) {
                provEdgePath.addPath(segPath[k]);
                provEdgePath.segs.push(k);
            } // 制度图：同一制度的邻国之间只画细线，制度连成一片
            else if (key[a] !== key[b] || (layer !== 'state' && layer !== 'prov' && col[a] !== col[b])) {
                edgePath.addPath(segPath[k]);
                edgePath.segs.push(k);
            }
            else if ((layer === 'state' || layer === 'prov') && pkey[a] !== pkey[b] && pkey[a] !== -2 && pkey[b] !== -2) {
                provEdgePath.addPath(segPath[k]);
                provEdgePath.segs.push(k);
            }
        } // 国界粗线，国内省界细虚线
        tlLabels = [];
        for (const g of labG.values()) {
            if (g.w <= 0)
                continue;
            let ang: any = Math.atan2(g.sn, g.cs);
            if (ang < 0)
                ang += 2 * Math.PI;
            let name: any = g.name, tribal: any = false;
            if (g.key[0] === 'p') {
                {
                    const pp = +g.key.slice(1).split(':')[0], cq = capAt(pp, y);
                    tribal = !!looseAtY(H.polities[pp], y) || !cq || stageAt(cq[2], y) <= 2;
                } /* 部落、游牧与松散政体：全图时让位给成形的国家 */
                const [ps, lcs] = g.key.slice(1).split(':'), p = +ps;
                name = polName(p, y, isRebel(p, y) ? polN[p] : ownedN[p]);
                if (p === opponent)
                    g.sub = '共同对手';
                else if (isAlly(p) && (layer === 'state' || layer === 'alliance'))
                    g.sub = '盟国';
                else if (layer === 'alliance' && p === focusP)
                    g.sub = '本国';
                else if (isRebel(p, y))
                    g.rebel = true;
                else {
                    const lg = liegeAt(p, y);
                    if (lg >= 0 && lg !== p)
                        g.sub = '附庸 · 奉' + polName(lg, y, Math.max(1, ownedN[lg] || 1)) + '为宗主';
                }
                const cp = capAt(p, y);
                if (lcs !== undefined && cp && String(H.landComp[cp[2]]) !== lcs) {
                    if (g.w < 40000 || (layer === 'alliance' && focusP >= 0))
                        continue;
                    if (g.nw && !(H.newW[cp[2]] > 0.5))
                        name = unpre(polNameEntry(p, y)[1] + polTitlesAt(p, y).colony);
                }
            } // 跨海的部分：另标“某国殖民地”
            else if (layer === 'stage' && g.key[0] !== 'r') {
                let bs: any = 0, bw: any = 0;
                for (let s: any = 1; s <= 8; s++)
                    if (g.st[s] > bw) {
                        bw = g.st[s];
                        bs = s;
                    }
                const names = g.key[0] === 'c' ? H.civs[+g.key.slice(1)]?.stageNames : H.ancient[+g.key.slice(1)]?.stageNames;
                if (bs && names?.[bs])
                    name = name.replace(/文明$/, '') + ' · ' + names[bs];
            }
            const isV = g.key[0] === 'v';
            const point = g.regs.length ? labelPoint(g.regs, ang / (2 * Math.PI) * H.FW, g.sy / g.w) : [ang / (2 * Math.PI) * H.FW, g.sy / g.w];
            if (!point)
                continue;
            // 聚焦盟约时，狭小的盟国可能夹在两个长国名之间。次选位置仍须在本国境内。
            const sites = layer === 'alliance' && focusP >= 0
                ? g.regs.map((r: any) => labelPoint([r], H.cx[r], H.cy[r])).filter(Boolean)
                    .sort((a: any, b: any) => Math.hypot(a[0] - point[0], a[1] - point[1]) - Math.hypot(b[0] - point[0], b[1] - point[1]))
                : null;
            tlLabels.push({ name, sites, x: point[0], y: point[1], px: g.px, prov: isV, tribal, ancient: g.key[0] === 'a', state: g.key[0] === 'p', rebel: !!g.rebel, sub: g.sub });
        }
        tlLabels.sort((a: any, b: any) => b.px - a.px);
        provCount = provSeen.size;
        shownYear = y;
        shownLayer = layer;
        dirty = false;
        if (layer === 'state' || layer === 'alliance' || layer === 'prov' || layer === 'sys' || layer === 'army' || layer === 'dejure' || layer === 'pop')
            renderLegendTl();
    }
    // ---------- 国名分级 ----------
    // 全图只标大国：按疆域在屏幕上的实际大小排名并限额，部落、游牧与附庸往后排；放大一级放出中等国家，再放大才标小国、部落与宗主注记。
    // 名字比疆域还宽的不标，等放大后再出现，免得一片字压着一片字。
    const labFont = (l: any, fs: any) => `${l.ancient ? 'italic ' : ''}${fs >= 17 && !l.tribal ? 700 : 500} ${fs}px ${SERIF}`;
    function labTier(map: any) { const zr = map.zoomRel(); return focusP >= 0 ? 2 : zr < 1.6 ? 0 : zr < 3.2 ? 1 : 2; }
    function placeLabels(c: any, map: any, ks: any, free: any) {
        const v = map.view, W = map.W, s = v.s, unit = W / H.FW * s, tier = labTier(map), area = map.vw * map.vh;
        const budget = Math.max(8, Math.round(area / [85000, 40000, 21500][tier]));
        const fit = [1.55, 1.65, 1.85][tier], hasSpace = 'letterSpacing' in c;
        const cand = [];
        for (const l of tlLabels) {
            const span = Math.sqrt(l.px) * unit;
            if (layer !== 'alliance' && span < (l.tribal ? 33 : l.prov ? 21 : 26))
                continue;
            cand.push([span * (l.tribal ? (tier === 0 ? 0.45 : 0.7) : 1) * (l.sub ? 0.75 : 1) * (l.rebel ? 0.8 : 1), span, l]);
        }
        cand.sort((a: any, b: any) => b[0] - a[0]);
        const out = [];
        let n: any = 0;
        for (const [, span, l] of cand) {
            if (n >= budget)
                break;
            const maxSize = l.prov ? 15 : l.tribal ? 17 : tier ? 23 : 19;
            let fs: any = Math.round(Math.max(11.5, Math.min(maxSize, 8 + span / 10)) * 2) / 2, ls: any = 0, w: any = 0;
            for (let tries: any = 0; tries < 3; tries++) { // 放不下就先缩小字号、去掉字距，再放不下才留到下一级
                ls = hasSpace && !l.prov && fs >= 17 && [...l.name].length <= 7 && !/[·\s]/.test(l.name) ? Math.round(fs * 0.16) : 0;
                c.font = labFont(l, fs);
                if (ls)
                    c.letterSpacing = ls + 'px';
                w = c.measureText(l.name).width;
                if (ls)
                    c.letterSpacing = '0px';
                if (w <= span * fit || fs <= 11)
                    break;
                fs = Math.max(11, Math.floor(fs * span * fit / w * 2) / 2);
            }
            if (!(layer === 'alliance' && focusP >= 0) && w > span * fit && !(tier === 2 && span > 60))
                continue;
            let hit: any = false;
            for (const k of ks) {
                let sx: any = v.x + (k * W + l.x) * s, sy: any = v.y + l.y * s;
                if (sx < -200 || sx > map.vw + 200 || sy < -40 || sy > map.vh + 40)
                    continue;
                const room = (x: any, y: any) => free(x - w / 2 - 7, y - fs / 2 - 5, x + w / 2 + 7, y + fs / 2 + 5);
                if (!room(sx, sy)) {
                    const site = l.sites?.find(([x, y]: any) => room(v.x + (k * W + x) * s, v.y + y * s));
                    if (!site) continue;
                    sx = v.x + (k * W + site[0]) * s;
                    sy = v.y + site[1] * s;
                }
                const o: any = { l, sx, sy, fs, ls, w, sub: null };
                if (l.sub && tier === 2 && (fs >= 15 || layer === 'alliance') && (focusP >= 0 || map.zoomRel() >= 7)) {
                    const f2 = Math.max(9.5, Math.min(12, fs * 0.58)), sy2 = sy + fs / 2 + f2 / 2 + 7;
                    c.font = `600 ${f2}px ${SERIF}`;
                    const w2 = c.measureText(l.sub).width;
                    if (free(sx - w2 / 2 - 2, sy2 - f2 / 2 - 1, sx + w2 / 2 + 2, sy2 + f2 / 2 + 1))
                        o.sub = [f2, sy2];
                } // 附庸：放大后在国名下注明宗主
                out.push(o);
                hit = true;
            }
            if (hit)
                n++;
        }
        return out;
    }
    function drawLabels(c: any, placed: any) {
        for (const { l, sx, sy, fs, ls, sub } of placed) {
            c.font = labFont(l, fs);
            if (ls)
                c.letterSpacing = ls + 'px';
            const x = sx + ls / 2; // 字距会在末尾多出半格，往回挪齐
            c.strokeStyle = 'rgba(255,253,246,.94)';
            c.lineWidth = fs >= 17 ? 4 : 3.2;
            c.strokeText(l.name, x, sy);
            c.fillStyle = l.rebel ? '#a01e14' : l.tribal ? '#63544a' : l.ancient ? '#5a4632' : fs >= 17 ? '#1d1a17' : '#2b2622';
            c.fillText(l.name, x, sy);
            if (ls)
                c.letterSpacing = '0px';
            if (sub) {
                c.font = `600 ${sub[0]}px ${SERIF}`;
                c.lineWidth = 3;
                c.strokeText(l.sub, sx, sub[1]);
                c.fillStyle = l.sub === '盟国' ? '#075952' : l.sub === '共同对手' ? '#982e22' : '#7a5a2a';
                c.fillText(l.sub, sx, sub[1]);
            }
        }
    }
    let shoreOverlay: any;
    function drawOverlay(c: any, map: any, ks: any) {
        if (!tlOn || !H || !ov)
            return;
        if (dirty || Math.floor(shownYear) !== Math.floor(year) || stateRevision(shownYear) !== stateRevision(year) || shownLayer !== layer)
            recolor();
        const v = map.view, dpr = map.dpr, W = map.W, Hh = map.H, s = v.s;
        c.save();
        c.imageSmoothingEnabled = true;
        c.imageSmoothingQuality = map.motionFrame ? 'low' : 'high';
        const each = (x: any, fn: any) => { for (const k of ks) {
            x.setTransform(dpr * s, 0, 0, dpr * s, dpr * (v.x + k * W * s), dpr * v.y);
            fn(k);
        } };
        const canvas = tlApp.historyShore ? (shoreOverlay ||= document.createElement('canvas')) : null;
        if (canvas && (canvas.width !== c.canvas.width || canvas.height !== c.canvas.height)) {
            canvas.width = c.canvas.width;
            canvas.height = c.canvas.height;
        }
        const paint = canvas ? canvas.getContext('2d') : c;
        if (canvas) {
            paint.setTransform(1, 0, 0, 1, 0, 0);
            paint.clearRect(0, 0, canvas.width, canvas.height);
            paint.imageSmoothingQuality = c.imageSmoothingQuality;
        }
        each(paint, () => {
            paint.drawImage(ov, 0, 0, W, Hh);
            paint.drawImage(gv, 0, 0, W, Hh);
        });
        each(paint, (k: any) => {
            const c = paint;
            const edgePath_ = culledEdges(edgePath, map, k), vasEdgePath_ = culledEdges(vasEdgePath, map, k), provEdgePath_ = culledEdges(provEdgePath, map, k);
            c.lineJoin = 'round';
            c.lineCap = 'round';
            const zr = map.zoomRel();
            if (provEdgePath && (layer === 'prov' || layer === 'alliance' || zr >= 3.5)) {
                c.strokeStyle = layer === 'prov' ? 'rgba(69,54,49,.55)' : layer === 'alliance' ? 'rgba(89,78,68,.26)' : 'rgba(72,61,59,.30)';
                c.lineWidth = (layer === 'prov' ? 1.05 : .77) / s;
                c.setLineDash(layer === 'sys' || layer === 'alliance' ? [] : [3 / s, 2.5 / s]);
                c.stroke(provEdgePath_);
                c.setLineDash([]);
            }
            const border = (path: any, width: any, color: any, dash: any) => {
                c.setLineDash(dash);
                if (zr >= 1.8) {
                    c.strokeStyle = 'rgba(255,253,246,.83)';
                    c.lineWidth = (width + 2.1) / s;
                    c.stroke(path);
                }
                c.strokeStyle = color;
                c.lineWidth = width / s;
                c.stroke(path);
                c.setLineDash([]);
            };
            // 沿边界压一层浅墨，再落细线。全图阶段不描宽边，避免小国挤成黑块。
            if ((layer === 'state' || layer === 'alliance') && zr >= 2.2) {
                c.strokeStyle = 'rgba(79,48,41,.075)';
                c.lineWidth = Math.min(10, 3 + zr) / s;
                c.stroke(edgePath_);
            }
            if (layer === 'alliance')
                border(vasEdgePath_, 1, 'rgba(75,54,55,.55)', []);
            else
                border(vasEdgePath_, zr >= 3 ? 1.55 : 1, 'rgba(79,53,58,.80)', [7 / s, 4 / s]);
            border(edgePath_, zr < 1.8 ? .82 : zr < 5 ? 1.25 : 1.75, 'rgba(64,45,50,.83)', []);
            if (provPath) {
                c.strokeStyle = 'rgba(255,255,255,.95)';
                c.lineWidth = 4.5 / s;
                c.setLineDash(provPath.gone ? [5 / s, 4 / s] : []);
                c.stroke(provPath.p);
                c.strokeStyle = provPath.gone ? 'rgba(120,96,70,.9)' : 'rgba(176,58,46,.95)';
                c.lineWidth = 2.2 / s;
                c.stroke(provPath.p);
                c.setLineDash([]);
            }
            if (fvEdgePath && fvEdgePath.segs.length) {
                const fp = culledEdges(fvEdgePath, map, k);
                c.strokeStyle = 'rgba(255,253,246,.9)';
                c.lineWidth = 3.4 / s;
                c.stroke(fp);
                c.strokeStyle = 'rgba(112,64,18,.95)';
                c.lineWidth = 1.7 / s;
                c.setLineDash([6 / s, 4 / s]);
                c.stroke(fp);
                c.setLineDash([]);
            }
            if (djPath) {
                c.strokeStyle = 'rgba(255,253,246,.95)';
                c.lineWidth = 4.5 / s;
                c.setLineDash(djPath.gone ? [5 / s, 4 / s] : []);
                c.stroke(djPath.p);
                c.strokeStyle = djPath.gone ? 'rgba(120,96,70,.9)' : 'rgba(38,30,24,.92)';
                c.lineWidth = 2.2 / s;
                c.stroke(djPath.p);
                c.setLineDash([]);
            }
            if (ghostPath && layer !== 'alliance') {
                c.strokeStyle = 'rgba(26,90,200,.85)';
                c.lineWidth = 2 / s;
                c.setLineDash([6 / s, 4 / s]);
                c.stroke(ghostPath);
                c.setLineDash([]);
            }
        }); // 单国视角：鼎盛时的疆域
        if (canvas) {
            paint.setTransform(1, 0, 0, 1, 0, 0);
            paint.globalCompositeOperation = 'destination-in';
            const masked = map.drawSurfaceMask(paint, canvas.width, canvas.height);
            paint.globalCompositeOperation = 'source-over';
            if (masked) {
                c.setTransform(1, 0, 0, 1, 0, 0);
                c.drawImage(canvas, 0, 0);
            }
        }
        c.restore();
    }
    function drawAllianceLinks(c: any, map: any, ks: any) {
        const { active, byCountry } = diplomacy.at(year), chosen = byCountry.get(focusP)?.group;
        const { x, y, s } = map.view, W = map.W;
        const seat = (p: number) => {
            const cap = capAt(p, year);
            if (!cap) return null;
            const [, i, r] = cap, ct = H.cities[i];
            return ct && alive(ct, year) ? [ct.x, ct.y] : [H.cx[r], H.cy[r]];
        };
        c.save();
        c.lineCap = 'round';
        for (const group of active) {
            if (focusP >= 0 && chosen !== group) continue;
            const p = chosen ? focusP : group.members[0];
            const anchor = seat(p);
            if (!anchor) continue;
            const [cx, cy] = anchor;
            const line = new Path2D(), ends = new Path2D();
            for (const other of group.members) {
                if (other === p) continue;
                const target = seat(other);
                if (!target) continue;
                const [tx, ty] = target;
                const dx = (tx - cx - Math.round((tx - cx) / W) * W) * s, dy = (ty - cy) * s;
                const d = Math.hypot(dx, dy), bend = Math.min(.19, 62 / d);
                if (d < 14) continue;
                for (const k of ks) {
                    const ax = x + (cx + k * W) * s, ay = y + cy * s;
                    line.moveTo(ax, ay);
                    line.quadraticCurveTo(ax + dx / 2 - dy * bend, ay + dy / 2 + dx * bend, ax + dx, ay + dy);
                    for (const [u, v] of [[ax, ay], [ax + dx, ay + dy]]) {
                        ends.moveTo(u + 3.3, v);
                        ends.arc(u, v, 3.3, 0, Math.PI * 2);
                    }
                }
            }
            c.strokeStyle = 'rgba(255,254,245,.9)';
            c.lineWidth = chosen ? 4 : 3;
            c.stroke(line);
            c.strokeStyle = 'rgb(' + group.color.map((v: any) => Math.round(v * .45)) + ')';
            c.lineWidth = chosen ? 2 : 1.5;
            c.setLineDash([4, 4]);
            c.stroke(line);
            c.setLineDash([]);
            c.fillStyle = '#fffdf4';
            c.fill(ends);
            c.stroke(ends);
        }
        c.restore();
    }
    function drawTop(c: any, map: any, ks: any, free: any, reserve: any, overlaps: any) {
        if (!tlOn || !H)
            return;
        const v = map.view, dpr = map.dpr, W = map.W, s = v.s;
        c.save();
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.lineJoin = 'round';
        const zr = map.zoomRel();
        const military = layer === 'army' || ((layer === 'state' || layer === 'sys' || layer === 'alliance') && (zr >= 2.5 || focusP >= 0));
        const involved = (cp: any) => {
            if (layer === 'alliance' && !cp.allies?.attacker?.length && !cp.allies?.defender?.length) return false;
            return focusP < 0 || G.MilitaryUI.involves(cp, (p: any) => inFocus(p, year));
        };
        G.MilitaryMap?.layout(map, H, year, military && involved, reserve, overlaps);
        if (layer === 'alliance') drawAllianceLinks(c, map, ks);
        else if (showCities) drawTransport(c, map, ks, zr < 2.5 ? 0 : zr < 7 ? 1 : 2);
        // 重大工程历史回放：按当前年份逐段墨线生长、落成泥金余辉
        tlWorkCache = null;
        if (layer !== 'alliance' && G.PoiRender && tlApp.data?.works?.length) {
            tlWorkCache = G.PoiRender.drawWorks(c, { W, vx: v.x, vy: v.y, s, vw: map.vw, vh: map.vh, lv: map.level(), zr, copies: ks }, tlApp.data.works, { year, detailed: zr >= 7 });
        }
        if (layer === 'stage' && H.ideas)
            H.ideas.forEach((I: any, k: any) => {
                if (I.born === null || year < I.born)
                    return; /* 思潮兴起之地：兴起后三百年内标出；选中的思潮一直标出 */
                for (const [ox, oy, orr] of I.origins) {
                    const localYear = ideaAt(k, orr);
                    if (year < localYear || (ideaSel !== k && year > localYear + 300))
                        continue;
                    for (const kk of ks) {
                        const sx = v.x + (kk * W + ox) * s, sy = v.y + oy * s;
                        if (sx < -60 || sx > map.vw + 60 || sy < -30 || sy > map.vh + 30)
                            continue;
                        const col = `rgb(${STAGE_COL[I.s]})`;
                        G.MapIcons.drawBadge(c, sx, sy, 'idea', col, 9, true);
                        free(sx - 10, sy - 10, sx + 10, sy + 10);
                        c.font = `600 12px ${SERIF}`;
                        const t = I.name + ' · 兴起', w = c.measureText(t).width;
                        if (free(sx + 12, sy - 9, sx + 16 + w, sy + 9)) {
                            c.textAlign = 'left';
                            c.strokeStyle = 'rgba(255,255,255,.92)';
                            c.lineWidth = 3.5;
                            c.strokeText(t, sx + 13, sy);
                            c.fillStyle = col;
                            c.fillText(t, sx + 13, sy);
                            c.textAlign = 'center';
                        }
                    }
                }
            });
        H.cradles.forEach((cr: any) => {
            if (year < cr.year || eraIdx(year) > 3 || (layer !== 'stage' && layer !== 'culture' && year - cr.year > 300))
                return; /* 摇篮只在史前与城邦时代标出 */
            for (const k of ks) {
                const sx = v.x + (k * W + cr.x) * s, sy = v.y + cr.y * s;
                if (sx < -60 || sx > map.vw + 60 || sy < -30 || sy > map.vh + 30)
                    continue;
                G.MapIcons.drawBadge(c, sx, sy, 'cradle', G.MapView.HER_COL.culture, 9);
                c.font = `600 12px ${SERIF}`;
                const t = cr.name + ' · 摇篮', w = c.measureText(t).width;
                free(sx - 10, sy - 10, sx + 10, sy + 10);
                if (free(sx + 11, sy - 9, sx + 15 + w, sy + 9)) {
                    c.textAlign = 'left';
                    c.strokeStyle = 'rgba(255,255,255,.92)';
                    c.lineWidth = 3.5;
                    c.strokeText(t, sx + 13, sy);
                    c.fillStyle = G.MapView.HER_COL.culture;
                    c.fillText(t, sx + 12, sy);
                    c.textAlign = 'center';
                }
            }
        });
        if (layer === 'religion')
            H.religions.forEach((rg: any, _f: unknown) => {
                if (year < rg.founded)
                    return;
                for (const k of ks) {
                    const sx = v.x + (k * W + rg.x) * s, sy = v.y + rg.y * s;
                    if (sx < -20 || sx > map.vw + 20 || sy < -20 || sy > map.vh + 20)
                        continue;
                    G.MapIcons.drawBadge(c, sx, sy, 'holy', rg.color ? `rgb(${rg.color})` : G.MapView.HER_COL.religious, 8);
                    free(sx - 9, sy - 9, sx + 9, sy + 9);
                }
            }); // 宗教发源地：与遗迹图的“圣地”同一枚徽章，取宗教自己的颜色
        fortDots = [];
        armyDots = [];
        if (layer !== 'alliance' && showCities && map.zoomRel() >= 2.5 && (layer === 'army' || map.zoomRel() >= 7))
            for (const fort of H.forts || []) { /* 关塞：军制图在区域级显示，其他图层到地方级才显示 */
                const fortKind = G.FortLifecycle.kind(fort, year, map.level());
                if (!fortKind)
                    continue;
                for (const k of ks) {
                    const sx = v.x + (k * W + fort.x) * s, sy = v.y + fort.y * s;
                    if (sx < 0 || sx > map.vw || sy < 0 || sy > map.vh || !free(sx - 5, sy - 5, sx + 5, sy + 5))
                        continue;
                    if (fortKind === 'fort')
                        G.MapIcons.drawFort(c, sx, sy, 'fort', 4.2);
                    else
                        G.MapIcons.drawRuin(c, sx, sy, 12);
                    const dot: any = { fort, x: sx, y: sy, labelBox: null };
                    fortDots.push(dot);
                    if (zr < 10 && layer !== 'army') continue;
                    const label = tlApp.nameOf('fort:' + fort.id, fort.name);
                    c.font = `600 11px ${SERIF}`;
                    const width = c.measureText(label).width;
                    if (free(sx + 8, sy - 7, sx + 10 + width, sy + 7)) {
                        dot.labelBox = [sx + 8, sy - 7, sx + 10 + width, sy + 7];
                        c.textAlign = 'left';
                        c.strokeStyle = 'rgba(255,253,246,.94)';
                        c.lineWidth = 3;
                        c.strokeText(label, sx + 9, sy);
                        c.fillStyle = '#5a3f30';
                        c.fillText(label, sx + 9, sy);
                        c.textAlign = 'center';
                    }
                }
            }
        if (layer === 'army' && H.military?.armies)
            drawArmies(c, map, ks, free);
        // 历史奇观回放：在建金色进度环 + 建成泥金菱印 + 随劫难变残损/废墟
        wonderDots = [];
        if (layer !== 'alliance' && tlApp.data?.wonders?.length && G.MapIcons?.drawWonder) {
            const zRel = map.zoomRel();
            const wonderStateAt = (w: { start: number; done?: number | null; log?: Array<[number, string, string]> }, y: number) => {
                if (y < w.start) return null;
                const done = typeof w.done === 'number' && Number.isFinite(w.done) ? w.done : null;
                let st: string | null = null;
                for (const ev of w.log || []) {
                    if (ev[0] > y) break;
                    if (ev[1] === 'hurt') st = 'damaged';
                    else if (ev[1] === 'ruin' || ev[1] === 'rediscover') st = 'ruin';
                    else if (ev[1] === 'lost') st = 'lost';
                    else if (ev[1] === 'rebuild' || ev[1] === 'fix') st = 'whole';
                    else if (ev[1] === 'convert') st = 'converted';
                    else if (ev[1] === 'unfinished') st = 'unfinished';
                    else if (ev[1] === 'done' || ev[1] === 'whole') st = 'whole';
                    else if (ev[1] === 'build') st = 'building';
                }
                if (st && st !== 'building') return { state: st, prog: 1 };
                if (done != null && done > w.start && y < done)
                    return { state: 'building', prog: Math.max(0.05, Math.min(0.99, (y - w.start) / (done - w.start))) };
                if (st === 'building' || done == null) {
                    const estDur = Math.max(12, done != null ? done - w.start : 25);
                    return { state: 'building', prog: Math.max(0.05, Math.min(0.95, (y - w.start) / estDur)) };
                }
                return { state: 'whole', prog: 1 };
            };
            for (const w of tlApp.data.wonders) {
                if (zRel < 2.5 && (w.base === 'city' || zRel < 1.6)) continue;
                const ws = wonderStateAt(w, year);
                if (!ws) continue;
                if (ws.state === 'lost' && zRel < 2.2) continue;
                const sz = zRel >= 7 ? 9 : 7;
                for (const k of ks) {
                    const sx = v.x + (k * W + w.x) * s, sy = v.y + w.y * s;
                    if (sx < -24 || sx > map.vw + 24 || sy < -24 || sy > map.vh + 24) continue;
                    if (!free(sx - sz - 3, sy - sz - 3, sx + sz + 3, sy + sz + 3)) continue;
                    const fake = ws.state === 'building' ? { ...w, now: 'whole' } : { ...w, now: ws.state };
                    G.MapIcons.drawWonder(c, sx, sy, fake, { size: sz, building: ws.state === 'building' ? ws.prog : 0 });
                    wonderDots.push({ w, x: sx, y: sy, r: sz });
                    if (zRel >= 7 || (ws.state === 'building' && zRel >= 3.5)) {
                        const wLabel = tlApp.nameOf ? tlApp.nameOf('wonder:' + w.id, w.name) : w.name;
                        const nm = ws.state === 'building' ? `${wLabel}（营建中）` : wLabel;
                        c.font = `600 11px ${SERIF}`;
                        const tw = c.measureText(nm).width;
                        if (free(sx + sz + 4, sy - 7, sx + sz + 8 + tw, sy + 7)) {
                            c.textAlign = 'left';
                            c.strokeStyle = 'rgba(255,252,244,.94)';
                            c.lineWidth = 3.2;
                            c.strokeText(nm, sx + sz + 5, sy);
                            c.fillStyle = ws.state === 'ruin' || ws.state === 'lost' ? '#705e45' : '#7b4c0d';
                            c.fillText(nm, sx + sz + 5, sy);
                            c.textAlign = 'center';
                        }
                    }
                }
            }
        }
        const placed = placeLabels(c, map, ks, free); // 先给国名占位：城市名让开国名，而不是反过来
        const named = showCities && H.cities ? drawCities(c, map, ks, free) : (dots = [], []);
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        drawLabels(c, placed);
        drawCityNames(c, named, free);
        c.restore();
    }
    function drawDynamic(c: any, map: any, ks: any) {
        if (!tlOn || !H)
            return;
        c.save();
        c.setTransform(map.dpr, 0, 0, map.dpr, 0, 0);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        drawPulses(c, map, ks);
        G.MilitaryMap?.draw(c, map);
        drawEvHi(c, map, ks);
        if (G.Person)
            G.Person.draw(c, map, ks, year);
        c.restore();
    }
    // ---------- 时间 ----------
    // 事件、归属与军队按月查询；人口继续使用已有的年度采样。
    const monthIndex = (y: any) => Math.floor(y * 12 + 1e-7);
    function setYear(y: any, force: any = false) {
        if (!H || !Number.isFinite(y))
            return;
        const d = deep();
        if (d) {
            const next = Math.max(G.DeepMap.startYear, Math.min(d.year, Math.floor(y)));
            if (!force && next === year) return;
            year = next;
            dirty = true;
            tlDollar('tip').hidden = true;
            tlDollar('tlYear').textContent = '第 ' + year + ' 年';
            tlDollar('tlThumb').style.left = (G.DeepMap.position(year) * 100) + '%';
            G.DeepMap.historyYear(year);
            tlApp.map.draw();
            return;
        }
        const y0 = year, next = Math.max(0, Math.min(H.E * 12 + 11, monthIndex(y))) / 12;
        if (!force && next === year)
            return;
        year = next;
        tlDollar('tip').hidden = true;
        const annual = force || Math.floor(y0) !== Math.floor(year);
        const changed = annual || stateRevision(y0) !== stateRevision(year);
        tlDollar('tlYear').textContent = `第 ${Math.floor(year)} 年 · ${monthIndex(year) % 12 + 1} 月`;
        tlDollar('tlThumb').style.left = (tOf(year) * 100) + '%';
        spawnPulses(y0, year);
        renderFeed();
        if (changed) {
            dirty = true;
            tlDollar('tlEra').textContent = eraName(year);
            if (eraIdx(year) !== bandEra)
                drawBand();
            const search = tlDollar('q'), results = tlDollar('results');
            if (search && results && !results.hidden && search.value.trim())
                search.dispatchEvent(new Event('input'));
            if (layer === 'religion' || layer === 'stage' || layer === 'culture')
                renderLegendTl();
            if (!tlDollar('tlDrawer').hidden)
                drawRows();
            if (cardCity >= 0)
                renderCityCard();
            if (provCard)
                renderProvCard();
            if (djCard)
                renderDjCard();
            if (relCard)
                renderRelCard();
            if (!tlDollar('tlRiver').hidden)
                drawRiver();
        }
        if (focusP >= 0)
            renderFocusLive();
        G.MilitaryMap?.onTime(year, { animate: playing, duration: Math.min(420, 900 / speed) });
        G.Person?.onYear(year);
        G.PowerRank?.onYear();
        if (changed)
            tlApp.map.draw();
        else
            tlApp.map.drawDynamic();
    }
    // 近事：最近一段时间里各地发生的几件事（播放越快，回看的年数越长），地图上同时以涟漪标出发生地
    // ---------- 事件简报：战斗只说结果（谁、在哪、胜负），伤亡与过程留在战事簿 ----------
    const NOISE_FEED = new Set(['fortStatus', 'frontierAffiliation', 'territoryIntegrate', 'tribalFree']); // 关塞撤守、边地归附之类：只记在关塞与城市卡里
    const MINOR_FEED = new Set(['fort', 'fortStatus', 'territoryIntegrate', 'frontierAffiliation', 'tribalFree', 'provSplit', 'transfer', 'organize', 'house', 'stage', 'exclave']);
    function placeOf(r: any, y: any) {
        if (!r)
            return '';
        const L = cityByRegion && cityByRegion.get(r);
        let best: any = -1, bp: any = -1;
        if (L)
            for (const i of L) {
                const c = H.cities[i];
                if (!alive(c, y))
                    continue;
                const pp = popAt(i, y);
                if (pp > bp) {
                    bp = pp;
                    best = i;
                }
            }
        if (best >= 0)
            return cityName(best, y);
        const v = provAt(r, y);
        return v >= 0 ? provName(v, y) : '';
    }
    // 战事在编年史里已按“一场战争一条”合并（谁与谁、几战、得失几地），近事条只取它的简称
    function briefText(e: any) {
        const text = unpre(e.kind === 'campaign' && e.brief ? e.brief : e.text);
        return e.unlocatedReason ? text + '（工程未单独落图，' + e.unlocatedReason + '）' : text;
    }
    function feedWindow() { const t = tOf(year), back = yOf(Math.max(0, t - 4 * Math.max(1, playing ? speed : 1) / 180)); return Math.max(25, Math.min(160, year - back)); }
    // 近事条只留三条：先政局大事，再是有得失的战争；边塞与行政琐事只进“查看全部”
    function feedList() {
        const L = capEvents, win = feedWindow();
        let hi: any = lastEventIdx();
        const big: any = [], wars = [];
        let total: any = 0;
        for (let i: any = hi; i >= 0 && L[i].time > year - win; i--) {
            const e = L[i];
            if (!feedFocusOk(e))
                continue;
            total++;
            if (e.kind === 'campaign') {
                if (e.gain > 0 || e.major)
                    wars.push(i);
                continue;
            }
            if (MINOR_FEED.has(e.kind))
                continue;
            const key = e.p !== undefined ? 'p' + e.p : 'r' + e.r;
            if (!big.some((x: any) => x.key === key))
                big.push({ i, key });
        }
        if (layer === 'alliance') big.sort((a: any, b: any) => Number(L[b.i].allianceId != null) - Number(L[a.i].allianceId != null));
        const rows = big.slice(0, 3).map((x: any) => ({ i: x.i }));
        wars.sort((a: any, b: any) => (L[b].major ? 1 : 0) - (L[a].major ? 1 : 0) || (L[b].gain || 0) - (L[a].gain || 0) || b - a);
        for (const i of wars) {
            if (rows.length >= 3)
                break;
            rows.push({ i });
        }
        rows.sort((a: any, b: any) => a.i - b.i);
        return { rows, idx: rows.map((r: any) => r.i), more: total - rows.length, win };
    }
    function feedRowText(row: any) { return briefText(capEvents[row.i]); }
    let feedSig: any = '', feedAllOpen: any = false, faLock: any = false, legMore: any = false;
    let legMin: any;
    try {
        const choice = localStorage.getItem('terrain-tlleg-min');
        if (choice != null) legMin = choice === '1';
    }
    catch (e: any) { /* */ }
    // 单国视角：近事只看本国（及同一国统）牵涉的事
    const feedFocusOk = (e: any) => focusP < 0 || e.paths?.some((t: any)=>t.country===focusP) || diplomacy.concerns(e, focusP) || [e.p, e.q].some((x: any) => x !== undefined && x >= 0 && focusLin && focusLin.has(x)) || (e.r && ownerAt(e.r, e.time) >= 0 && inFocus(ownerAt(e.r, e.time), e.time));
    const EV_CAT: any = (() => {
        const m: any = {}, put = (cat: any, ks: any) => ks.split(' ').forEach((k: any) => m[k] = cat);
        put('war', 'campaign militaryMarch militaryEncounter militaryTactic militaryAttack militaryResult militaryRetreat militarySupply fortStatus holyWarStart holyWarWon holyWarFail annex sack nomad fromState horde hordeFall defeat');
        put('state', 'territoryIntegrate crown uncrown regal wane decay perish eraCrisis hegemony imperium imperialFall subjugate apoikia looseForm looseRise looseJoin islandSettle');
        put('state', 'hordeJoin steppeHome steppeRevolt unify split dynasty house restore secede rise rebelState overthrow coup revolution independence vassal vassalFree vassalAnnex settle sedent organize provSecede capital mandate partition union exclave islandAnnex');
        put('pact', 'alliance allianceJoin allianceLeave allianceEnd');
        put('revolt', 'revolt suppress rebelDisperse');
        put('idea', 'idea adopt');
        put('faith', 'religion convert schism theocracy heresy heresyEnd heresyRevive heresyMajor faithEnd seeMove seeReturn seeVacant headTransfer investiture');
        put('city', 'city found ruin milestone leader colonyCity colony discovery nwLane migrate');
        put('woe', 'plague disaster');
        put('people', 'depop prosper displacement mageMigration resettle');
        put('state', 'mageState');
        put('civ', 'cradle civ stage kingdom empire fall');
        put('wonder', 'wonderStart wonderDone wonderHurt wonderRuin wonderRebuild wonderConvert wonderLegend wonderRediscover wonderList wonderFall wonderLost wonderFix workSeg workRepair workStart workDone workExtend workDecay workBreach workAbandon workRebuild');
        return m;
    })();
    const CAT_NAME: any = { war: '征战', state: '政权', pact: '盟约', wonder: '奇观大工', revolt: '民变', idea: '思潮', faith: '宗教', city: '城市', woe: '灾异', people: '户口', civ: '文明' };
    function renderFeed() {
        const cap = tlDollar('tlTicker'), f = feedList(), sig = f.rows.map((r: any) => r.i).join(',') + '|' + f.more;
        if (feedAllOpen && !faLock)
            renderFeedAll();
        if (sig === feedSig)
            return;
        const prev = new Set(feedSig.split('|')[0].split(','));
        feedSig = sig;
        if (!f.idx.length) {
            cap.hidden = true;
            cap.innerHTML = '';
            return;
        }
        cap.hidden = feedAllOpen;
        cap.innerHTML = f.rows.map((row: any) => { const i = row.i, e = capEvents[i], age = (year - e.time) / f.win, cat = EV_CAT[e.kind] || 'state'; return `<button class="tl-feed-row c-${cat}${prev.has(String(i)) ? '' : ' flash'}" data-e="${i}" title="${escTl(unpre(e.text))}" style="opacity:${(1 - 0.5 * Math.min(1, age)).toFixed(2)}"><i class="tl-feed-dot"></i><small>${shortDate(e.time)}</small><span>${escTl(feedRowText(row))}</span></button>`; }).join('')
            + (f.rows.length + f.more > 3 ? `<button class="tl-feed-more" data-all="1" title="展开这段时间各地发生的全部大事">同期 ${f.rows.length + f.more} 件<b>全部</b><svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg></button>` : '');
    }
    // 同期大事的完整列表：按时间倒序，带类别；点一条跳过去
    function feedAllList() { const L = capEvents, win = feedWindow(), out = []; for (let i: any = lastEventIdx(); i >= 0 && L[i].time > year - win; i--)
        if (feedFocusOk(L[i]) && !NOISE_FEED.has(L[i].kind))
            out.push(i); return { out, win }; }
    let feedAllSig: any = '';
    let magicEvents: any = [], magicFeed: any = false, magicFilter: any='', magicPage: any=0;
    const feedClose = '<button class="tl-icon" data-x="1" title="收起"><svg viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg></button>';
    function renderFeedAll() {
        const el = tlDollar('tlFeedAll');
        if (!el)
            return;
        // 魔潮纪事覆盖全部年代，展开时不受当前月份的简报窗口限制。
        if (magicFeed) {
            const sig = `magic:${magicFilter}:${magicPage}`;
            if (feedAllSig === sig)
                return;
            feedAllSig = sig;
            const kinds=[['','全部'],['crown','法师王朝'],['mages','战争'],['idea','魔法思潮'],['people','迁徙与立国'],['disaster','魔灾与收成']];
            const indexes=magicFilter ? magicEvents.filter((i: any)=>{
                const k=H.events[i].arcane;
                return magicFilter===(k==='mages'||k==='crown'||k==='idea'?k:k==='wind'||k==='college'?'people':'disaster');
            }):magicEvents;
            const size=80, pages=Math.max(1,Math.ceil(indexes.length/size));
            const pick=kinds.map(([k,v]: any)=>`<button data-arcane-filter="${k}" aria-pressed="${k===magicFilter}">${v}</button>`).join('');
            const pager=pages<2?'':`<div class="tl-arc-nav"><button data-arcane-page="${magicPage-1}" ${magicPage?'':'disabled'}>上一页</button><span>${magicPage+1} / ${pages}</span><button data-arcane-page="${magicPage+1}" ${magicPage+1===pages?'disabled':''}>下一页</button></div>`;
            const rows = indexes.slice(magicPage*size,magicPage*size+size).map((i: any) => {
                const e = H.events[i];
                if (e.arcane) {
                    const [mark,title]=e.arcane==='idea'?['思',escTl(H.ideas?.[e.k]?.name || '思潮')+(e.kind==='idea'?'兴起':'获接纳')]:
                        e.arcane==='winter'?['冬','冰缘越冬']:
                        e.arcane==='rift'?['裂','裂隙爆发']:e.arcane==='mages'?['战','法师战争']:
                        e.arcane==='wind'?['风','法师迁徙']:e.arcane==='college'?['法','法师国家']:
                        e.arcane==='crown'?['冠',e.kind==='mageDynasty'?'法师王朝百年':e.kind==='mageFall'?'护国术中断':'法师登基']:
                        e.arcane==='recovery'?['复','灾后安置']:['记','魔法纪事'];
                    return `<li class="tl-magic-event" data-e="${i}" role="button" tabindex="0"><i class="c-woe">${mark}</i><b>${shortDate(e.time)} · ${title}</b><span>${escTl(briefText(e))}</span></li>`;
                }
                const { percent, before, after } = e.magic;
                const population = before.toLocaleString('zh-CN') + ' → ' + after.toLocaleString('zh-CN');
                return `<li class="tl-magic-event" data-e="${i}" role="button" tabindex="0"><i class="${percent > 0 ? 'c-idea' : 'c-woe'}">${percent > 0 ? '涨' : '落'}</i><b>${shortDate(e.time)} · 人口 ${population}</b><span>${escTl(briefText(e))}</span></li>`;
            }).join('');
            el.innerHTML = `<header><div><b>魔潮纪事</b><small>共 ${indexes.length} 件 · 点选可回到当年</small></div>${feedClose}</header><div class="tl-arc-filter">${pick}</div><ul>${rows||'<li>本世界没有这类事件</li>'}</ul>${pager}`;
            return;
        }
        const { out, win } = feedAllList(), sig = out.length + ':' + (out[0] ?? -1) + ':' + monthIndex(year);
        if (sig === feedAllSig)
            return;
        feedAllSig = sig;
        const n: any = {};
        out.forEach((i: any) => { const c = EV_CAT[capEvents[i].kind] || 'state'; n[c] = (n[c] || 0) + 1; });
        const sum = Object.keys(CAT_NAME).filter((c: any) => n[c]).map((c: any) => `<span class="c-${c}${feedCatFilter === c ? ' on' : ''}" data-cat="${c}" title="点击只看「${CAT_NAME[c]}」类别">${CAT_NAME[c]} ${n[c]}</span>`).join('');
        const filtered = feedCatFilter ? out.filter((i: any) => (EV_CAT[capEvents[i].kind] || 'state') === feedCatFilter) : out;
        let lastY: any = null;
        const rows = filtered.map((i: any) => {
            const e = capEvents[i], c = EV_CAT[e.kind] || 'state', head = e.time !== lastY ? `<b>${shortDate(e.time)}</b>` : '<b class="same"></b>';
            lastY = e.time;
            return `<li data-e="${i}" title="${escTl(unpre(e.text))}">${head}<i class="c-${c}">${CAT_NAME[c]}</i><span>${escTl(briefText(e))}</span></li>`;
        }).join('');
        el.innerHTML = `<header><div><b>第 ${Math.max(0, Math.round(year - win))}–${Math.floor(year)} 年 · 各地大事${feedCatFilter ? ` · ${CAT_NAME[feedCatFilter]}` : ''}</b><small>${filtered.length} 件 · 点分类筛选，点一件事地图飞到那里</small></div>${feedClose}</header><div class="tl-fa-sum">${sum}</div><ul>${rows || '<li class="none">这段时间暂无此类大事</li>'}</ul>`;
    }
    function toggleFeedAll(force: any, magic: any = false) {
        feedAllOpen = force === undefined ? !feedAllOpen : force;
        magicFeed = feedAllOpen && magic;
        if(magicFeed){magicFilter='';magicPage=0;}
        tlDollar('tlMagic').setAttribute('aria-expanded', String(magicFeed));
        tlDollar('tlMagic').classList.toggle('on', magicFeed);
        const el = tlDollar('tlFeedAll');
        el.hidden = !feedAllOpen;
        tlDollar('tlTicker').hidden = feedAllOpen || !feedSig.split('|')[0];
        if (feedAllOpen) {
            G.Person?.hide();
            G.PowerRank?.hide();
            setPlaying(false);
            tlDollar('tlCity').hidden = true;
            cardCity = -1;
            feedAllSig = '';
            renderFeedAll();
            el.querySelector('ul').scrollTop = 0;
        }
    }
    /* 事件发生地的涟漪：时间走到一件事时在那里荡开一圈，一秒多就消失；暂停时不会停在地图上 */
    let pulses: any = [], pulseRaf: any = 0;
    const PULSE_MS = 1250, PULSE_MAX = 8;
    function spawnPulses(y0: any, y1: any) {
        if (!H || !capEvents.length || !(y1 > y0))
            return;
        const L = capEvents, now = performance.now(), fresh = [];
        for (let i: any = lastEventIdx(); i >= 0 && L[i].time > y0 && fresh.length < 10; i--) {
            const e = L[i];
            if (e.r && H.cx[e.r] !== undefined)
                fresh.push(e);
        } // 一次跳得很远：只荡开最近的几件
        fresh.slice(0, 4).reverse().forEach((e: any, k: any) => pulses.push({ r: e.r, col: KIND_COL[e.kind] || '#c0392b', t0: now + k * 70 }));
        if (pulses.length > PULSE_MAX)
            pulses.splice(0, pulses.length - PULSE_MAX);
        if (!pulseRaf)
            pulseRaf = requestAnimationFrame(pulseLoop);
    }
    function pulseLoop() { pulseRaf = 0; const now = performance.now(); pulses = pulses.filter((p: any) => now - p.t0 < PULSE_MS); if (!tlOn) {
        pulses = [];
        return;
    } tlApp.map.drawDynamic(); if (pulses.length)
        pulseRaf = requestAnimationFrame(pulseLoop); }
    function drawPulses(c: any, map: any, ks: any) {
        if (!pulses.length)
            return;
        const v = map.view, s = v.s, W = map.W, now = performance.now();
        for (const p of pulses) {
            const a = (now - p.t0) / PULSE_MS;
            if (a < 0 || a >= 1)
                continue;
            const ease = 1 - Math.pow(1 - a, 3);
            for (const k of ks) {
                const sx = v.x + (k * W + H.cx[p.r]) * s, sy = v.y + H.cy[p.r] * s;
                if (sx < -40 || sx > map.vw + 40 || sy < -40 || sy > map.vh + 40)
                    continue;
                c.globalAlpha = 0.85 * Math.pow(1 - a, 1.4);
                c.beginPath();
                c.arc(sx, sy, 4 + 18 * ease, 0, 7);
                c.strokeStyle = p.col;
                c.lineWidth = 2.2 * (1 - 0.5 * a);
                c.stroke();
                if (a < 0.6) {
                    c.globalAlpha = 1 - a / 0.6;
                    c.beginPath();
                    c.arc(sx, sy, 3, 0, 7);
                    c.fillStyle = p.col;
                    c.fill();
                    c.strokeStyle = 'rgba(255,255,255,.9)';
                    c.lineWidth = 1.2;
                    c.stroke();
                }
            }
        }
        c.globalAlpha = 1;
    }
    function lastEventIdx() { const L = capEvents; let lo: any = 0, hi: any = L.length - 1, best: any = -1; while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (L[m].time <= year) {
            best = m;
            lo = m + 1;
        }
        else
            hi = m - 1;
    } return best; }
    function lastEvent() { if (!H)
        return null; const L = capEvents; let lo: any = 0, hi: any = L.length - 1, best: any = -1; while (lo <= hi) {
        const m = (lo + hi) >> 1;
        if (L[m].time <= year) {
            best = m;
            lo = m + 1;
        }
        else
            hi = m - 1;
    } return best >= 0 ? L[best] : null; }
    /* 点一件事：跳到那一年，镜头按牵涉疆域的大小拉近，钉上标记并描出当事国（或起义军）的疆域 */
