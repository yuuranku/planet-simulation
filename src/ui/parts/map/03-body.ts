    const HER_COL: Record<string, string> = { religious: '#6b3fa0', war: '#a8322a', culture: '#8a6a2e' };
    // 遗迹图标与城市符号：与历史时间线共用 app/icons.js
    const HER_ICON = G.MapIcons.GLYPH;
    const herKey = (o: {cat:string; kind:string}) => o.cat === 'war' && o.kind === 'ruin' ? 'burned' : o.kind;
    const herSvg = (k: string, col: string, size = 20) => G.MapIcons.svgBadge(k, col, size);
    MapView.HER_COL = HER_COL;
    MapView.HER_ICON = HER_ICON;
    MapView.herKey = herKey;
    MapView.herSvg = herSvg;
    // 城市重要性：人口为本；都城按其国家大小加权（大国之都先于小国之都），大都会再加权
    MP.citySig = function (this: any) {
        if (this.cityScore && this.cityScore.d === this.d)
            return this.cityScore.v;
        const d = this.d, K = d.countries || [], maxA = Math.max(1, ...K.map((k: any) => k.area || 0));
        const v = d.cities.map((ct: any) => { const cap = ct.capital !== undefined, k: any = cap ? K[ct.capital] : null; return Math.max(1, ct.pop || 1) * (cap ? 2.2 + 6 * Math.sqrt((k && k.area || 0) / maxA) : 1) * (ct.tier === 'metropolis' ? 1.6 : 1) * (ct.tier === 'site' ? 0.3 : 1); });
        this.cityScore = { d, v };
        return v;
    };
    // 原子化 POI 排布：四向（右→左→上→下）先探测图标盒 + 文字盒均不碰撞后再统一占位绘制，彻底杜绝孤标挤字
    MP._placePoiAtomic = function (this: any, sx: any, sy: any, R: any, label: any, style: any, overlaps: any, reserve: any, lv: any, id: any, PH: any, LS: any, LP: any) {
        const iconBox: any = [sx - R - 2, sy - R - 2, sx + R + 2, sy + R + 2];
        if (overlaps(iconBox[0], iconBox[1], iconBox[2], iconBox[3])) return null;
        if (!label) {
            reserve(iconBox);
            return { iconBox, textSpec: null };
        }
        const c = this.ctx;
        const size = (style.size || 11) * (PH ? LS : 1);
        c.font = `${style.weight || 600} ${size}px ${FONT}`;
        const tw = c.measureText(label).width;
        const pad = LP || 2;
        const dirs: any = [
            [sx + R + 4, sy, 'left'],
            [sx - R - 4 - tw, sy, 'left'],
            [sx, sy - R - 4 - size * 0.5, 'center'],
            [sx, sy + R + 4 + size * 0.5, 'center']
        ];
        let picked: any = null;
        for (const [tx, ty, align] of dirs) {
            const bx0 = align === 'left' ? tx - pad : tx - tw / 2 - pad;
            const bx1 = align === 'left' ? tx + tw + pad : tx + tw / 2 + pad;
            const by0 = ty - size / 2 - pad, by1 = ty + size / 2 + pad;
            if (bx0 < 2 || bx1 > this.vw - 2 || by0 < 2 || by1 > this.vh - 2) continue;
            if (overlaps(bx0, by0, bx1, by1)) continue;
            picked = { tx, ty, align, size, box: [bx0, by0, bx1, by1] };
            break;
        }
        // 低中缩放（lv <= 1）四向文字全碰撞则连图标一并放弃，保持全图干净清爽
        if (!picked && lv <= 1) return null;
        reserve(iconBox);
        if (picked) {
            reserve(picked.box);
            if (id && this.hits) this.hits.push({ id, box: picked.box, name: label, x: (picked.box[0] + picked.box[2]) / 2, y: picked.ty });
        }
        return { iconBox, textSpec: picked };
    };
    MP._drawPoiText = function (
        this: any,
        label: string,
        spec: { tx: number; ty: number; align: CanvasTextAlign; size: number } | null,
        style: { weight?: number | string; halo?: number; haloColor?: string; color: string }
    ) {
        if (!spec) return;
        const c = this.ctx;
        c.save();
        c.font = `${style.weight || 600} ${spec.size}px ${FONT}`;
        c.textAlign = spec.align;
        c.textBaseline = 'middle';
        c.lineJoin = 'round';
        c.lineWidth = style.halo || 3.1;
        c.strokeStyle = style.haloColor || 'rgba(255,253,247,0.95)';
        c.fillStyle = style.color;
        drawLabelMap(this.terrain3d, c, label, spec.tx, spec.ty);
        c.restore();
    };
    MP.drawWonder = function (this: any, w: { proto:string; now:string; culture:string; x:number; y:number; city:number; prestige:number; legendary?:boolean; vague:number },
        sx:number, sy:number, overlaps:(x0:number,y0:number,x1:number,y1:number)=>boolean, reserve:(box:number[])=>void,
        lv:number, id:string, label:string, PH:boolean, LS:number, LP:number) {
        const c = this.ctx, terrain = this.terrain3d?.active ? this.terrain3d : null;
        let model: TerrainPlacement|null = terrain?.wonder(w) ?? null;
        if (model?.hidden) return;
        const originX = sx, originY = sy;
        let R = wonderRadius(w, lv);
        if (model) {
            sx = model.x;
            sy = model.y + (model.bottom - model.top) / 2;
            R = Math.max(model.radius, (model.top + model.bottom) / 2);
        }
        const baseLabel = label;
        if (w.legendary) label += ' · 传说方位';
        const hostCityLabel = w.city >= 0 ? this._drawnCityLabels?.get(w.city) : undefined;
        // 同址宿主城已绘出完全相同的城名（例如奇观城）时，仅绘上移奇观徽标，不重复写第二遍地名。
        const dupHostName = !w.legendary && hostCityLabel !== undefined && hostCityLabel === baseLabel;
        const wantText = (w.prestige >= 82 || lv >= 1) && !dupHostName;
        const col = w.now === 'ruin' || w.now === 'lost' ? '#6f6150' : '#7a5210';
        const tStyle = { size: w.prestige >= 88 ? 11.5 : 10.8, weight: 700, color: col, halo: 3.1, haloColor: 'rgba(255,253,247,0.95)' };
        const place=(x:number,y:number,radius=R)=>this._placePoiAtomic(x,y,radius,wantText?label:null,tStyle,overlaps,reserve,lv,id,PH,LS,LP);
        let res=place(sx,sy);
        // 独立奇观可能与后建的首都同址。只移动符号，原址仍用于取景和范围标注。
        if (!res && lv >= 2 && this.cityDots.some((d: {x: number; y: number; r?: number}) =>
            Math.hypot(d.x - originX, d.y - originY) < R + (d.r ?? 8))) {
            const gap = model ? 2 * R + 12 : 27;
            for (const [dx,dy] of [[0,-gap],[0,gap],[-gap,0],[gap,0]]) {
                let x = sx + dx, y = sy + dy, nextR = R;
                if (x < R || x > this.vw - R || y < R || y > this.vh - R) continue;
                const moved: TerrainPlacement | null = model ? terrain.wonder(w, ...terrain.pick(x, y + (model.top - model.bottom) / 2)) : null;
                if (model && (!moved || moved.hidden)) continue;
                if (moved) {
                    x = moved.x;
                    y = moved.y + (moved.bottom - moved.top) / 2;
                    nextR = Math.max(moved.radius, (moved.top + moved.bottom) / 2);
                }
                res = place(x, y, nextR);
                if (!res) continue;
                R = nextR;
                if (moved) {
                    model = moved;
                    sx = x;
                    sy = y;
                    break;
                }
                c.save();
                c.beginPath();
                c.moveTo(sx+dx*.32,sy+dy*.32);
                c.lineTo(x,y);
                c.lineWidth=1;
                c.strokeStyle=col;
                c.stroke();
                c.restore();
                sx=x;sy=y;
                break;
            }
        }
        if (!res) return;
        if (w.legendary || w.now === 'lost' && w.vague > 0) {
            c.save();
            c.setLineDash([4, 4]);
            c.beginPath();
            c.arc(originX, originY, Math.max(16, (w.vague || 0) * this.view.s), 0, Math.PI * 2);
            c.fillStyle = 'rgba(200,148,42,0.08)';
            c.fill();
            c.strokeStyle = 'rgba(150,116,56,0.55)';
            c.lineWidth = 1.2;
            c.stroke();
            c.restore();
        }
        this.wonderDots.push({ wonder: w, x: sx, y: sy, r: R });
        if (model) terrain.submitCity(model);
        else this.symbols.wonder(c, sx, sy, w, R);
        this._drawPoiText(label, res.textSpec, tStyle);
    };
    MP.drawNatural = function (this: any, nat: any, sx: number, sy: number, overlaps: (x0:number,y0:number,x1:number,y1:number)=>boolean, reserve: (box:number[])=>void, lv: number, id: string, label: string, PH: boolean, LS: number, LP: number) {
        const c = this.ctx, terrain = this.terrain3d?.active ? this.terrain3d : null;
        const model: TerrainPlacement|null = terrain?.landform(nat) ?? null;
        if (model?.hidden) return;
        if (model) {
            sx = model.x;
            sy = model.y + (model.bottom-model.top)/2;
        }
        const R = model ? Math.max(model.radius,(model.bottom+model.top)/2) : naturalRadius(nat, lv);
        const wantText = nat.prestige >= 86 || lv >= 1;
        const tStyle: any = { size: 10.6, weight: 600, color: nat.col || '#1f5e54', halo: 3, haloColor: 'rgba(255,253,247,0.93)' };
        // 大坝与瀑布常落在同一个河网节点。仅错开图标和点击框，保留原始取景点。
        const points: {x:number; y:number}[] = this.workHitCache?.workPoints || [];
        const clear = (x:number,y:number) => !points.some(p => Math.hypot(x-p.x,y-p.y)<R+12);
        const place = (x:number,y:number) => this._placePoiAtomic(x,y,R,wantText ? label : null,tStyle,
            overlaps,reserve,lv,id,PH,LS,LP);
        let res;
        if (!model && lv >= 1 && !clear(sx,sy)) {
            const gap = R + 21;
            for (const [x,y] of [[sx,sy-gap],[sx,sy+gap],[sx-gap,sy],[sx+gap,sy]]) {
                if (x<R || x>this.vw-R || y<R || y>this.vh-R || !clear(x,y)) continue;
                res=place(x,y);
                if (res) { sx=x; sy=y; break; }
            }
        } else res=place(sx,sy);
        if (!res) return;
        this.naturalDots.push({ natural: nat, x: sx, y: sy, r: R });
        if (model) terrain.submitCity(model);
        else this.symbols.natural(c, sx, sy, nat, R);
        this._drawPoiText(label, res.textSpec, tStyle);
    };
    MP.wonderAt = function (this: any, sx:number, sy:number) {
        let best = null, bd = Infinity;
        for (const d of (this.wonderDots || [])) {
            const dd = Math.hypot(d.x - sx, d.y - sy);
            if (dd < bd && dd < (d.pip ? 4.5 : Math.max(12,d.r))) { bd = dd; best = d.wonder; }
        }
        if (best) return best;
        const hit = (this.hits || []).find((h: any) => h.id?.startsWith('wonder:') && sx >= h.box[0] && sx <= h.box[2] && sy >= h.box[1] && sy <= h.box[3]);
        return hit ? (this.d?.wonders || []).find((w: any) => 'wonder:' + w.id === hit.id) : null;
    };
    MP.naturalAt = function (this: any, sx: any, sy: any) {
        let best: any = null, bd: any = 11;
        for (const d of (this.naturalDots || [])) {
            if(d.glyph) {
                if(d.glyph.contains(sx,sy))return d.natural;
                continue;
            }
            const dd = Math.hypot(d.x - sx, d.y - sy);
            if (dd < Math.max(11,d.r) && (!best || dd < bd)) { bd = dd; best = d.natural; }
        }
        if (best) return best;
        const hit = (this.hits || []).find((h: any) => h.id?.startsWith('natural:') && sx >= h.box[0] && sx <= h.box[2] && sy >= h.box[1] && sy <= h.box[3]);
        return hit ? (this.d?.naturals || []).find((n: any) => 'natural:' + n.id === hit.id) : null;
    };
    MP.workAt = function (this: any, sx: any, sy: any, maxDist: any) {
        if (!this.workHitCache || !G.PoiRender) return null;
        const inside=(b: any)=>sx>=b[0] && sx<=b[2] && sy>=b[1] && sy<=b[3];
        const label=this.hits?.find((h: any)=>h.workHit && inside(h.box) && (!h.glyphBoxes || h.glyphBoxes.some(inside)));
        if(label)return label.workHit;
        return G.PoiRender.hitWork(sx, sy, this.workHitCache, { W: this.W, vx: this.view.x, vy: this.view.y, s: this.view.s }, maxDist || 9);
    };
    // 单击只认已画出的标记、文字和工程段。滚轮的邻近取景不能抢走空白处的点击。
    MP.detailAt = function (this: any, sx: number, sy: number) {
        if (!this.d || !this.detail.supported) return null;
        const poi = this.app.tab==='human' && ['poi','heritage'].includes(this.app.topic());
        if(poi) {
            const o=(this.d.heritage || [])[this.heritageAt(sx,sy)];
            if(o)return {kind:'heritage',id:o.id,segIndex:0};
        }
        const fort = this.fortAt(sx, sy);
        if (fort) return {kind:'fort',id:fort.id,segIndex:0};
        const wonder = this.wonderAt(sx, sy);
        if (wonder) return {kind:'wonder',id:wonder.id,segIndex:0};
        const city = this.cityAt(sx, sy);
        if (city) return {kind:'city',id:Number(city.slice(5)),segIndex:0};
        const natural = this.naturalAt(sx, sy);
        if (natural) return {kind:'natural',id:natural.id,segIndex:0};
        const hit = this.workAt(sx, sy, poi ? 10 : 7);
        if (!hit) return null;
        const segIndex = hit.work.segs.indexOf(hit.seg);
        return segIndex<0 ? null : {kind:'work',id:hit.work.id,segIndex};
    };
    MP.setHoverWork = function (this: any) {
        // 1.6.7：彻底取消工程悬停高光与触发 draw() 重绘，保留空接口向后兼容
        this.hoverWorkId = null;
    };
    MP.drawHeritage = function (this: any, o: { imp: number; cat: string; kind: string; city?: number; mergedCity?: number }, sx: number, sy: number, overlaps: (x0: number, y0: number, x1: number, y1: number) => boolean, reserve: (box: number[]) => void, lv: number, id: string, label: string, PH: boolean, LS: number, LP: number) {
        const c = this.ctx, R = o.imp >= 3 ? 9.5 : 8.2;
        const hostCi = typeof o.city === 'number' && o.city >= 0 ? o.city : (typeof o.mergedCity === 'number' ? o.mergedCity : -1);
        const dupHostName = hostCi >= 0 && this._drawnCityLabels?.get(hostCi) === label;
        const wantText = (o.imp >= 2 || lv >= 2) && !dupHostName;
        const tStyle = { size: o.imp >= 3 ? 11.5 : 10.8, weight: 600, color: HER_COL[o.cat] || '#444', halo: 3, haloColor: 'rgba(255,255,255,0.92)' };
        const res = this._placePoiAtomic(sx, sy, R, wantText ? label : null, tStyle, overlaps, reserve, lv, id, PH, LS, LP);
        if (!res) return;
        this.heritageDots.push({ i: +id.split(':')[1], x: sx, y: sy });
        G.MapIcons.drawBadge(c, sx, sy, herKey(o), HER_COL[o.cat], R);
        this._drawPoiText(label, res.textSpec, tStyle);
    };
    MP.heritageAt = function (this: any, sx: number, sy: number) { let best = -1, bd = 12; for (const d of this.heritageDots || []) {
        const dd = Math.hypot(d.x - sx, d.y - sy);
        if (dd < bd && (!d.halo || dd<=5)) {
            bd = dd;
            best = d.i;
        }
    }
        if(best>=0)return best;
        const text=this.hits?.find((h: any)=>h.id?.startsWith('heritage:') &&
            sx>=h.box[0] && sy>=h.box[1] && sx<=h.box[2] && sy<=h.box[3]);
        return text ? Number(text.id.slice(9)) : -1;
    };
    MP.fortAt = function (this: any, sx: number, sy: number) {
        let best = null, bd = 1;
        for (const d of this.fortDots || []) {
            const distance = Math.hypot(d.x - sx, d.y - sy)/Math.max(11,d.r||0);
            if (distance < bd) {
                bd = distance;
                best = d.fort;
            }
        }
        if (best)
            return best;
        const hit = (this.hits || []).find((h: any) => h.id?.startsWith('fort:') && sx >= h.box[0] && sx <= h.box[2] && sy >= h.box[1] && sy <= h.box[3]);
        return hit ? (this.d?.forts || []).find((f: {id: number}) => 'fort:' + f.id === hit.id) : null;
    };
    MP.drawCity = function (this: any, ct: TerrainSettlement & {holy?:unknown[];magicCity?:{color:string;legendary:boolean}}, sx: number, sy: number,
        free:(x0:number,y0:number,x1:number,y1:number)=>boolean, lv:number, names:boolean, id:string, label:string, iconReserved=false, cityWonder?: TerrainWonder, separateWonder=false) {
        const c = this.ctx, cap = ct.capital !== undefined;
        const port = G.MapIcons.portOf(ct) && ct.tier !== 'site';
        const ciNum = +id.split(':')[1];
        const terrain = this.terrain3d?.active ? this.terrain3d : null;
        const model: TerrainPlacement|null = terrain?.city(ct,ciNum,port,cityWonder) ?? null;
        if (model?.hidden) return;
        if (model) { sx=model.x; sy=model.y; }
        if (!model && this.app.topic() === 'compo' && G.CompoMap && G.CompoMap.ready())
            return this.drawCityCompo(ct, sx, sy, free, lv, names, id, label);
        const kind = cityKind(ct), r = model ? model.radius : G.MapIcons.R0[kind];
        const cwRec = this._cwCache && this._cwCache.byCity.get(ciNum);
        const showWonderDeco = cwRec && (this.app.aux.wonders !== false || this.app.topic() === 'poi' || this.app.topic() === 'heritage');
        const hasHoly = !!(ct.holy && ct.holy.length);
        const hasWonderPip = !!(showWonderDeco && cwRec.list.some((w: any) => w.base !== 'city' && w.now !== 'ruin' && w.now !== 'lost'));
        const top = model ? model.top : r;
        if (model) {
            if (!free(sx-r,sy-top,sx+r,sy+model.bottom) && !iconReserved) return;
            terrain.submitCity(model);
            this.cityDots.push({id,x:sx,y:sy,r,top,bottom:model.bottom});
        } else {
            if (!iconReserved && !free(...cityIconBox(sx,sy,r,port,hasHoly,hasWonderPip))) return;
            this.cityDots.push({ id, x: sx, y: sy });
        }
        if (names) {
            const size = cap ? 13 : ct.tier === 'metropolis' ? 12.5 : ct.tier === 'city' ? 12 : 11;
            c.font = `${cap || ct.tier === 'metropolis' ? 600 : 500} ${size}px ${FONT}`;
            const w = c.measureText(label).width;
            const offsets: [number,number][] = model
                ? [[-w/2,model.bottom+size*.5+4],[r+3,0],[-r-3-w,0],[-w/2,-top-4-size/2]]
                : [[r + 4, 0], [-r - 4 - w, 0]];
            if (iconReserved && !model)
                offsets.push([-w / 2, -r - 4 - size / 2], [-w / 2, r + 4 + size / 2 + (port ? 10 : 0)]);
            for (const [dx, dy] of offsets) {
                const x = sx + dx, y = sy + dy;
                if ((iconReserved || model) && (x < 0 || x + w > this.vw || y - size / 2 < 0 || y + size / 2 > this.vh))
                    continue;
                const box: [number,number,number,number] = [x - 1, y - size / 2 - 2, x + w + 1, y + size / 2 + 2];
                if (!free(...box))
                    continue;
                this.hits.push({ id, box, name: label, x: x + w / 2, y });
                this._drawnCityLabels?.set(ciNum, label);
                c.textAlign = 'left';
                c.textBaseline = 'middle';
                c.lineWidth = 3;
                c.strokeStyle = 'rgba(255,255,255,.9)';
                c.lineJoin = 'round';
                c.fillStyle = cap ? '#14191e' : ct.tier === 'site' ? '#5a3f30' : '#2b343c';
                drawLabelMap(this.terrain3d, c, label, x, y);
                break;
            }
        }
        if (!model?.design.wonder && showWonderDeco && cwRec.cityWonder) {
            G.MapIcons.drawWonderCityHalo(c, sx, sy, r, cwRec.cityWonder.now === 'ruin');
        }
        if (!model) {
            if (ct.magicCity) G.MagicMap.halo(c, sx, sy, r + 3, ct.magicCity.color, ct.magicCity.legendary);
            if (G.City && G.City.current !== null && id === 'city:' + G.City.current)
                G.MapIcons.drawCity(c, sx, sy, kind, { r, port, sel: true });
            else this.symbols.city(c, sx, sy, kind, r, port);
        }
        if (hasHoly) {
            const x=sx-r-4, y=sy-r-4;
            G.MapIcons.drawHoly(c,x,y);
            if (this.holySites.has(ciNum)) this.heritageDots.push({i:this.holySites.get(ciNum),x,y,halo:true});
        }
        if (showWonderDeco && !separateWonder) {
            const innerAlive = cwRec.list.filter((w: any) => w.base !== 'city' && w.now !== 'ruin' && w.now !== 'lost');
            if (innerAlive.length) {
                G.MapIcons.drawCityWonderPip(c, sx, sy, r, innerAlive.length);
                this.wonderDots.push({wonder:innerAlive[0],x:sx+r+2.6,y:sy-r-2.2,pip:true});
            }
        }
    };
    // 综合地图：聚落画成手绘图例符号（都城、大都会、城市、城镇、村落、港口、圣城），城名写在符号右侧，纸色描边
    MP.drawCityCompo = function (this: any, ct: any, sx: any, sy: any, free: any, _lv: unknown, names: any, id: any, label: any) {
        const c = this.ctx, cap = ct.capital !== undefined, port = G.MapIcons.portOf(ct) && ct.tier !== 'site', holy = ct.holy && ct.holy.length;
        const kind = ct.refuge?'refuge':ct.ancientPort?'pier':ct.magicCity?.key==='shrine'?'sanctuary':ct.magicCity && !cap?'wizard': cap ? 'capital' : ct.tier === 'metropolis' ? 'metro' : holy && ct.tier !== 'site' ? 'holy' : port && ct.tier !== 'town' ? 'port' : ct.tier === 'city' ? 'city' : ct.tier === 'site' ? 'site' : 'town';
        const zr = this.zoomRel(), bx = G.CompoMap.placeBox(kind, sx, sy, zr);
        if (!free(bx[0] + 2, bx[1] + 2, bx[2] - 2, bx[3]))
            return;
        this.cityDots.push({ id, x: sx, y: sy });
        const hum = this.app.aux.humA > 0.04 ? Math.round(Math.min(1, this.app.aux.humA) * 2) : 0;
        G.CompoMap.drawPlace(c, kind, sx, sy, zr, hum);
        if (G.City && G.City.current !== null && id === 'city:' + G.City.current) {
            c.save();
            c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
            c.strokeStyle = '#1a73e8';
            c.lineWidth = 1.5;
            c.strokeRect(bx[0] - 2, bx[1] - 2, bx[2] - bx[0] + 4, bx[3] - bx[1] + 4);
            c.restore();
        }
        if (!names)
            return;
        const size = cap ? 13.5 : ct.tier === 'metropolis' ? 13 : ct.tier === 'city' ? 12 : 11, cy = (bx[1] + bx[3]) / 2 + 1;
        c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        c.font = `${cap || ct.tier === 'metropolis' ? 700 : 600} ${size}px ${FONT}`;
        const w = c.measureText(label).width;
        for (const x0 of [bx[2] + 3, bx[0] - 3 - w])
            if (free(x0 - 1, cy - size / 2 - 2, x0 + w + 1, cy + size / 2 + 2)) {
                this.hits.push({ id, box: [x0 - 1, cy - size / 2 - 2, x0 + w + 1, cy + size / 2 + 2], name: label, x: x0 + w / 2, y: cy });
                this._drawnCityLabels?.set(+id.split(':')[1], label);
                c.textAlign = 'left';
                c.textBaseline = 'middle';
                c.lineWidth = 3.2;
                c.strokeStyle = 'rgba(240,232,212,.92)';
                c.lineJoin = 'round';
                c.fillStyle = cap ? '#3a2412' : ct.tier === 'site' ? '#6a5236' : '#4a3520';
                drawLabelMap(this.terrain3d, c, label, x0, cy);
                break;
            }
    };
    // ---------- 相机手势（原版：滚轮累积、捏合、惯性、键盘） ----------
    MP.bindInput = function (this: any) {
        const cv: HTMLCanvasElement = this.cv, ptrs = new Map<number, [number, number, number, number]>(), samples: [number, number, number][] = [];
        let moved = false, multi = false, downAt: [number, number] | null = null, customDrag: number | null = null, wheelExp = 0;
        const commit = () => {
            this.clearMotionPreview?.();
            this.scheduleFrame();
        };
        const record = () => { const t = performance.now(); samples.push([t, this.view.x, this.view.y]); while (samples.length && t - samples[0][0] > 160)
            samples.shift(); };
        const coast = () => {
            if (samples.length < 2)
                return false;
            const t = performance.now();
            while (samples.length && t - samples[0][0] > 160)
                samples.shift();
            if (samples.length < 2)
                return false;
            let first = Math.max(0, samples.length - 2);
            while (first > 0 && samples[first - 1][0] >= t - 60)
                first--;
            const [t0, x0, y0] = samples[first], dx = this.view.x - x0, dy = this.view.y - y0, dist = Math.hypot(dx, dy), el = t - t0;
            if (el <= 0 || dist < 1)
                return false;
            const speed = Math.min(1400, dist * 0.3 / (el / 1000)), secs = speed / (2500 * 0.3), travel = speed * secs / 2;
            if (travel < 1)
                return false;
            const sx = this.view.x, sy = this.view.y, st = performance.now();
            const step = (now: number) => {
                const p = Math.min(1, (now - st) / (secs * 1000)), amt = travel * (2 * p - p * p) / dist;
                this.view.x = sx + dx * amt;
                this.view.y = sy + dy * amt;
                this.clamp();
                if (p >= 1) {
                    this.motion = 0;
                    this.clearMotionPreview?.();
                }
                this.draw();
                if (p < 1)
                    this.motion = requestAnimationFrame(step);
                else
                    this.scheduleFrame();
            };
            this.motion = requestAnimationFrame(step);
            return true;
        };
        cv.addEventListener('pointerdown', (e: PointerEvent) => {
            this.stopMotion();
            if (this.stillView?.captured) {
                this.stillView=null;
                this.lastViewKey=undefined;
                this.render();
            }
            if (customDrag !== null) return;
            if (e.button === 0 && !ptrs.size && this.app.onCanvasPointerDown && this.app.onCanvasPointerDown(e, this)) {
                customDrag = e.pointerId;
                try { cv.setPointerCapture(e.pointerId); } catch (_err) { /* ignore */ }
                cv.focus({ preventScroll: true });
                return;
            }
            try { cv.setPointerCapture(e.pointerId); } catch (_err) { /* ignore */ }
            if (!ptrs.size) {
                moved = false;
                multi = false;
                samples.length = 0;
                record();
                downAt = [e.offsetX, e.offsetY];
            }
            ptrs.set(e.pointerId, [e.offsetX, e.offsetY, e.offsetX, e.offsetY]);
            if (ptrs.size > 1)
                multi = true;
            cv.focus({ preventScroll: true });
        });
        const gesture = (): [number, number, number] => { const p = [...ptrs.values()].slice(0, 2); if (p.length === 1)
            return [p[0][0], p[0][1], 0]; return [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2, Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1])]; };
        cv.addEventListener('pointermove', (e: PointerEvent) => {
            if (customDrag === e.pointerId) {
                this.app.onCanvasPointerMove && this.app.onCanvasPointerMove(e, this);
                return;
            }
            const p = ptrs.get(e.pointerId);
            if (!p) {
                if (!this.d) { cv.style.cursor = ''; return; }
                if (G.DeepMap?.layer) {
                    cv.style.cursor = G.DeepMap.move(e.offsetX, e.offsetY) && !this.app.tool ? 'pointer' : '';
                    this.app.onHover?.(e);
                    return;
                }
                if (this.detail.active) { cv.style.cursor = ''; return; }
                const customCur = this.app.getCanvasCursor ? this.app.getCanvasCursor(e, this) : '';
                const clickable = !this.app.tool && (this.cityAt(e.offsetX, e.offsetY) || this.wonderAt(e.offsetX, e.offsetY) || this.naturalAt(e.offsetX, e.offsetY) || this.fortAt(e.offsetX, e.offsetY) || this.workAt(e.offsetX, e.offsetY, 7));
                cv.style.cursor = customCur || (clickable ? 'pointer' : '');
                this.app.onHover && this.app.onHover(e);
                return;
            }
            const before = gesture();
            p[0] = e.offsetX;
            p[1] = e.offsetY;
            const after = gesture();
            if (Math.hypot(e.offsetX - p[2], e.offsetY - p[3]) > 5)
                moved = true;
            if (!moved && !multi)
                return;
            if (!cv.classList.contains('dragging')) {
                cv.classList.add('dragging');
                this.app.onHover?.(null);
            }
            const rawRatio = before[2] >= 10 && after[2] >= 10 ? after[2] / before[2] : 1;
            const ratio = Math.max(0.5, Math.min(2, rawRatio));
            const ns = this.detail.scale(this.view.s * ratio, before[0], before[1]);
            const [gx, gy] = this.toGrid(before[0], before[1]);
            if (this.terrain3d?.active) this.terrain3d.place(gx, gy, after[0], after[1], ns);
            else Object.assign(this.view, { s: ns, x: after[0] - gx * ns, y: after[1] - gy * ns });
            this.clamp();
            this.draw();
            if (!multi)
                record();
        });
        const up = (e: PointerEvent) => {
            if (customDrag === e.pointerId) {
                customDrag = null;
                this.app.onCanvasPointerUp && this.app.onCanvasPointerUp(e, this);
                return;
            }
            if (!ptrs.has(e.pointerId))
                return;
            ptrs.delete(e.pointerId);
            if (ptrs.size)
                return;
            cv.classList.remove('dragging');
            if (!(e.type === 'pointerup' && moved && !multi && coast())) {
                if (moved || multi) {
                    this.clearMotionPreview?.();
                    this.draw();
                }
                commit();
            }
            if (e.type === 'pointerup' && e.button === 0 && !moved && !multi && downAt && this.d) {
                const [gx, gy] = this.toGrid(downAt[0], downAt[1]);
                if (G.DeepMap?.layer&&!this.app.tool)
                    G.DeepMap.click(downAt[0], downAt[1]);
                else if (this.detail.active && this.detail.regionFade)
                    this.detail.selectAt(downAt[0], downAt[1]);
                else
                    this.app.onMapClick && this.app.onMapClick(gx, gy, downAt[0], downAt[1], e);
            }
            samples.length = 0;
        };
        cv.addEventListener('pointerup', up);
        cv.addEventListener('pointercancel', up);
        cv.addEventListener('lostpointercapture', up);
        // 失焦、切后台或切换 3D 城景时兜底清空残留指针，防止捕获失败产生僵尸 pointerId 锁死后续单指点击与拖拽。
        const resetPointers = () => {
            if (customDrag !== null) {
                const dragId = customDrag;
                const fakeCancel = { type: 'pointercancel', pointerId: dragId } as PointerEvent;
                customDrag = null;
                try { if (cv.hasPointerCapture?.(dragId)) cv.releasePointerCapture(dragId); } catch (_err) { /* ignore */ }
                this.app.onCanvasPointerUp && this.app.onCanvasPointerUp(fakeCancel, this);
            }
            if (ptrs.size) {
                for (const id of ptrs.keys()) {
                    try { if (cv.hasPointerCapture?.(id)) cv.releasePointerCapture(id); } catch (_err) { /* ignore */ }
                }
                ptrs.clear();
                moved = false;
                multi = false;
                samples.length = 0;
                cv.classList.remove('dragging');
            }
        };
        this.resetPointers = resetPointers;
        if (typeof window !== 'undefined') window.addEventListener?.('blur', resetPointers);
        if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', () => { if (document.hidden) resetPointers(); });
        cv.addEventListener('contextmenu', (e: MouseEvent) => {
            if (G.DeepMap?.layer || this.app.onCanvasContextMenu && this.app.onCanvasContextMenu(e, this))
                e.preventDefault();
        });
        cv.addEventListener('pointerleave', () => this.app.onHover && this.app.onHover(null));
        let wheelX = 0, wheelY = 0;
        const followWheel = () => {
            this.wheelFrame = 0;
            if (!this.d || !wheelExp) return;
            const follow = this.terrain3d?.active || (G.DeepMap?.canZoom && !this.detail.active);
            const x = follow ? wheelX : this.vw / 2;
            const y = follow ? wheelY : this.vh / 2;
            const f = Math.exp(Math.max(-Math.log(4), Math.min(Math.log(4), wheelExp)));
            const d = this.detail, s = this.view.s;
            // 实景刚生成时，沿用已累计的放大量。生成中的目标由 detail.scale 单独处理。
            if (d.glide && f > 1 && d.active) {
                d.glide = Math.min(d.glide*f,8*d.metres);
                this.zoomAt(x,y,d.glide/s,240);
                return;
            }
            // 同向滚动从上一次目标累加，反向立刻从当前画面走。平面以画布中心缩放，三维锚定指针下的地表。
            const goal = !d.deferred && this.wheelGoal && (this.wheelGoal-s)*(f-1)>0 ? this.wheelGoal : s;
            this.wheelGoal = this.zoomAt(x,y,goal*f/s,130);
        };
        cv.addEventListener('wheel', (e: WheelEvent) => {
            e.preventDefault();
            wheelX = e.offsetX;
            wheelY = e.offsetY;
            const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.vh : 1;
            if (!this.wheelFrame) {
                wheelExp = 0;
                this.wheelFrame = requestAnimationFrame(followWheel);
            }
            wheelExp -= Math.max(-240, Math.min(240, e.deltaY * unit)) * (e.ctrlKey ? 0.01 : 0.0025);
        }, { passive: false });
        cv.addEventListener('dblclick', (e: MouseEvent) => {
            if (!this.d) return;
            if(!this.detail.active && G.DeepMap?.canZoom && !e.shiftKey) {
                const site=G.DeepMap.pickSite(e.offsetX,e.offsetY);
                if(site){e.preventDefault();G.City.openDeep(site.deep,site.id);return;}
            }
            if (this.detail.active || G.DeepMap?.layer) {
                e.preventDefault();
                this.zoomAt(this.vw / 2, this.vh / 2, e.shiftKey ? 0.5 : 2);
                return;
            }
            if (this.app.tool === 'measure' || this.app.tool === 'inscribe')
                return;
            e.preventDefault();
            if (this.detailAt(e.offsetX,e.offsetY)) return;
            const hit = (this.hits || []).slice().reverse().find((h: { box: [number, number, number, number]; id: string; name: string }) => e.offsetX >= h.box[0] - 3 && e.offsetX <= h.box[2] + 3 && e.offsetY >= h.box[1] - 3 && e.offsetY <= h.box[3] + 3);
            if (hit && this.app.onRename) {
                this.app.onRename(hit.id, hit.name, e.clientX, e.clientY);
                return;
            }
            this.zoomAt(e.offsetX, e.offsetY, e.shiftKey ? 0.5 : 2);
        });
        cv.tabIndex = 0;
        cv.addEventListener('keydown', (e: KeyboardEvent) => {
            if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || G.Studio?.isOpen || document.querySelector('dialog[open]')) return;
            if (e.key === 'Escape' && this.detail.active) {
                const info = document.getElementById('detailInfo');
                if (info && !info.hidden) {
                    this.detail.inspector?.show?.(false);
                } else {
                    this.detail.back();
                }
                e.preventDefault();
                e.stopPropagation();
                return;
            }
            if (['+', '='].includes(e.key)) {
                e.preventDefault();
                if (e.repeat) return;
                this.zoomAt(this.vw / 2, this.vh / 2, 2);
            }
            else if (['-', '_'].includes(e.key)) {
                e.preventDefault();
                if (e.repeat) return;
                this.zoomAt(this.vw / 2, this.vh / 2, 0.5);
            }
            else if (e.key === '0') {
                e.preventDefault();
                this.stopMotion();
                this.clearMotionPreview?.();
                this.fit();
                this.draw();
                commit();
            }
            else if (e.key.startsWith('Arrow')) {
                e.preventDefault();
                const dist = e.shiftKey ? 180 : 80;
                const arrowDx: Record<string, number> = { ArrowLeft: dist, ArrowRight: -dist };
                const arrowDy: Record<string, number> = { ArrowUp: dist, ArrowDown: -dist };
                this.view.x += arrowDx[e.key] || 0;
                this.view.y += arrowDy[e.key] || 0;
                this.clamp();
                this.clearMotionPreview?.();
                this.draw();
                commit();
            }
        });
    };
    // 穿过控制点的平滑 Centripetal Catmull-Rom 曲线采样（经度跨接缝连续展开）
    MapView.sampleCurve = function (rawPts: any, W: any, stepsPerSeg: any = 24) {
        if (!Array.isArray(rawPts) || rawPts.length < 2)
            return null;
        const pts: any = [[rawPts[0][0], rawPts[0][1]]];
        for (let i: any = 1; i < rawPts.length; i++) {
            let x: any = rawPts[i][0], y: any = rawPts[i][1];
            const px = pts[pts.length - 1][0];
            if (W > 0)
                x += Math.round((px - x) / W) * W;
            pts.push([x, y]);
        }
        if (pts.length === 2)
            return [pts[0][0], pts[0][1], pts[1][0], pts[1][1]];
        const out: any = [];
        const n = pts.length;
        // 端点外推虚拟控制点，确保曲线首尾自然顺滑
        const ext = (i: any) => {
            if (i < 0)
                return [2 * pts[0][0] - pts[1][0], 2 * pts[0][1] - pts[1][1]];
            if (i >= n)
                return [2 * pts[n - 1][0] - pts[n - 2][0], 2 * pts[n - 1][1] - pts[n - 2][1]];
            return pts[i];
        };
        const alpha = 0.5;
        for (let seg: any = 0; seg < n - 1; seg++) {
            const p0 = ext(seg - 1), p1 = ext(seg), p2 = ext(seg + 1), p3 = ext(seg + 2);
            const d01 = Math.pow(Math.max(1e-4, Math.hypot(p1[0] - p0[0], p1[1] - p0[1])), alpha);
            const d12 = Math.pow(Math.max(1e-4, Math.hypot(p2[0] - p1[0], p2[1] - p1[1])), alpha);
            const d23 = Math.pow(Math.max(1e-4, Math.hypot(p3[0] - p2[0], p3[1] - p2[1])), alpha);
            const t0 = 0, t1 = d01, t2 = t1 + d12, t3 = t2 + d23;
            const steps = seg === n - 2 ? stepsPerSeg : stepsPerSeg - 1;
            for (let k: any = 0; k <= steps; k++) {
                const t = t1 + (t2 - t1) * (k / stepsPerSeg);
                const lerp = (a: any, b: any, ta: any, tb: any) => {
                    const f = (t - ta) / Math.max(1e-6, tb - ta);
                    return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
                };
                const A1 = lerp(p0, p1, t0, t1), A2 = lerp(p1, p2, t1, t2), A3 = lerp(p2, p3, t2, t3);
                const B1 = lerp(A1, A2, t0, t2), B2 = lerp(A2, A3, t1, t3);
                const C = lerp(B1, B2, t1, t2);
                out.push(C[0], C[1]);
            }
        }
        return out;
    };
    MapView.LEVELS = LEVELS;
    MapView.levelOf = levelOf;
    G.MapView = MapView;
    // 点城市：命中城市圆点或城市名
    MP.cityAt = function (this: {
        cityDots?: {id:string; x:number; y:number; r?:number; top?:number; bottom?:number}[];
        hits?: {id?:string; box:number[]}[];
    }, sx: number, sy: number) {
        let best: string|null = null, bd = 1;
        for (const d of this.cityDots || []) {
            // The projected roof and base can be very different at a steep pitch.
            // Use the same bounds the renderer reserved, including the corner towers.
            const dd = d.top !== undefined && d.bottom !== undefined
                ? Math.max(Math.abs(d.x-sx) / Math.max(11,(d.r ?? 0)+2),
                    Math.abs(d.y-sy) / Math.max(11,(sy<d.y ? d.top : d.bottom)+2))
                : Math.hypot(d.x-sx,d.y-sy) / 11;
            if (dd < bd) {
                bd = dd;
                best = d.id;
            }
        }
        if (best)
            return best;
        const h = this.hits?.find(h => h.id?.startsWith('city:') && sx >= h.box[0] - 2 && sx <= h.box[2] + 2 && sy >= h.box[1] - 2 && sy <= h.box[3] + 2);
        return h ? h.id : null;
    };
    // ---------- 风格装饰（屏幕空间）：图框、罗盘玫瑰、恒向线、网格、标题栏、印章、暗角 ----------
    MP.drawDecor = function (this: any, c: any, st: any) {
        if (st === 'default' || st === 'modern')
            return;
        const dpr = this.dpr, w = this.vw, h = this.vh;
        c.save();
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        const vignette = (col: any, a: any) => { const g = c.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.62); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(${col},${a})`); c.fillStyle = g; c.fillRect(0, 0, w, h); };
        const rose = (x: any, y: any, r: any, ink: any, fill: any, lines: any) => {
            c.save();
            c.translate(x, y);
            if (lines) {
                c.strokeStyle = lines;
                c.lineWidth = 0.7;
                for (let k: any = 0; k < 16; k++) {
                    const a = k / 16 * Math.PI * 2;
                    c.beginPath();
                    c.moveTo(0, 0);
                    c.lineTo(Math.cos(a) * Math.hypot(w, h), Math.sin(a) * Math.hypot(w, h));
                    c.stroke();
                }
            }
            c.beginPath();
            c.arc(0, 0, r * 1.08, 0, 7);
            c.strokeStyle = ink;
            c.lineWidth = 1;
            c.stroke();
            c.beginPath();
            c.arc(0, 0, r * 0.98, 0, 7);
            c.stroke();
            for (let k: any = 0; k < 8; k++) {
                const a = k / 8 * Math.PI * 2 - Math.PI / 2, L = k % 2 ? r * 0.55 : r * 0.95, wd = k % 2 ? r * 0.1 : r * 0.16;
                for (const side of [1, -1]) {
                    c.beginPath();
                    c.moveTo(0, 0);
                    c.lineTo(Math.cos(a + side * Math.PI / 2) * wd, Math.sin(a + side * Math.PI / 2) * wd);
                    c.lineTo(Math.cos(a) * L, Math.sin(a) * L);
                    c.closePath();
                    c.fillStyle = side > 0 ? ink : fill;
                    c.fill();
                    c.strokeStyle = ink;
                    c.lineWidth = 0.6;
                    c.stroke();
                }
            }
            c.font = `600 ${Math.round(r * 0.32)}px ${FONT}`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillStyle = ink;
            c.fillText('北', 0, -r * 1.3);
            c.restore();
        };
        const frame = (ink: any, inset: any, dbl: any, ticks: any) => {
            c.strokeStyle = ink;
            c.lineWidth = 1.6;
            c.strokeRect(inset, inset, w - 2 * inset, h - 2 * inset);
            if (dbl) {
                c.lineWidth = 0.7;
                c.strokeRect(inset + 5, inset + 5, w - 2 * inset - 10, h - 2 * inset - 10);
            }
            if (ticks && this.W > 0 && this.view.s > 0 && Number.isFinite(this.view.x) && Number.isFinite(this.view.s)) {
                const v = this.view;
                c.lineWidth = 0.8;
                c.font = `10px ${FONT}`;
                c.fillStyle = ink;
                c.textAlign = 'center';
                c.textBaseline = 'top';
                const pxPerDeg = this.W * v.s / 360;
                const startLon = Math.floor(((inset + 10 - v.x) / pxPerDeg - 180) / 15) * 15;
                if (Number.isFinite(startLon)) {
                    for (let lon: any = startLon, guard = 0; guard < 512; lon += 15, guard++) {
                        const sx = v.x + (lon + 180) * pxPerDeg;
                        if (sx > w - inset - 10)
                            break;
                        if (sx < inset + 10)
                            continue;
                        let norm = ((lon + 180) % 360 + 360) % 360 - 180;
                        if (norm === -180 && lon > 0) norm = 180;
                        c.beginPath();
                        c.moveTo(sx, inset);
                        c.lineTo(sx, inset + 7);
                        c.moveTo(sx, h - inset);
                        c.lineTo(sx, h - inset - 7);
                        c.stroke();
                        c.fillText(Math.abs(norm) + '°' + (norm < 0 ? 'W' : norm > 0 ? 'E' : ''), sx, inset + 9);
                    }
                }
            }
        };
        if (st === 'antique') {
            vignette('92,64,30', 0.42);
            frame('rgba(90,62,34,.85)', 10, true, false);
            rose(w - 92, h - 170, 42, 'rgba(96,64,36,.92)', 'rgba(236,222,190,.95)', null);
        }
        else if (st === 'nautical') {
            rose(w - 110, h - 190, 46, 'rgba(40,52,60,.9)', 'rgba(250,246,234,.95)', 'rgba(40,52,60,.10)');
            frame('rgba(40,52,60,.85)', 8, true, true);
        }
        else if (st === 'blueprint') {
            c.strokeStyle = 'rgba(200,225,255,.10)';
            c.lineWidth = 1;
            c.beginPath();
            for (let x: any = 0; x < w; x += 40) {
                c.moveTo(x + 0.5, 0);
                c.lineTo(x + 0.5, h);
            }
            for (let y: any = 0; y < h; y += 40) {
                c.moveTo(0, y + 0.5);
                c.lineTo(w, y + 0.5);
            }
            c.stroke();
            frame('rgba(220,236,255,.8)', 8, true, true);
            const bw = 230, bh = 58, bx = w - bw - 76, by = h - bh - 18;
            c.fillStyle = 'rgba(15,47,90,.85)';
            c.fillRect(bx, by, bw, bh);
            c.strokeStyle = 'rgba(220,236,255,.85)';
            c.lineWidth = 1;
            c.strokeRect(bx, by, bw, bh);
            c.beginPath();
            c.moveTo(bx, by + 26);
            c.lineTo(bx + bw, by + 26);
            c.moveTo(bx + 150, by + 26);
            c.lineTo(bx + 150, by + bh);
            c.stroke();
            c.fillStyle = 'rgba(230,242,255,.95)';
            c.font = `600 13px ${FONT}`;
            c.textAlign = 'left';
            c.textBaseline = 'middle';
            c.fillText((document.getElementById('worldName') || {}).textContent || '星球', bx + 10, by + 13);
            c.font = `11px ${FONT}`;
            c.fillText('总图 · 地形与水系', bx + 10, by + 42);
            c.fillText('图号 PF-01', bx + 158, by + 42);
        }
        else if (st === 'ink') {
            vignette('60,52,40', 0.18);
            const nm = ((document.getElementById('worldName') || {}).textContent || '星球').replace(/星$/, '').slice(0, 4), sx = w - 120, sy = h - 210, sz = 52;
            c.fillStyle = 'rgba(178,34,34,.86)';
            c.beginPath();
            c.roundRect ? c.roundRect(sx, sy, sz, sz, 4) : c.rect(sx, sy, sz, sz);
            c.fill();
            c.fillStyle = 'rgba(255,245,235,.95)';
            c.font = `700 ${nm.length > 2 ? 19 : 22}px ${SERIFMap}`;
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            const ch: any = [...nm];
            if (ch.length <= 2)
                ch.forEach((t: any, k: any) => c.fillText(t, sx + sz / 2, sy + sz / 2 + (k - (ch.length - 1) / 2) * 22));
            else
                ch.forEach((t: any, k: any) => c.fillText(t, sx + (k < 2 ? sz * 0.72 : sz * 0.28), sy + (k % 2 ? sz * 0.7 : sz * 0.3)));
        }
        else if (st === 'night')
            vignette('0,0,0', 0.45);
        else if (st === 'political') { // 地图集式图例框：国界、部族边疆、经纬线
            const bw = 132, bh = 74, bx = w - bw - 76, by = h - bh - 46;
            c.fillStyle = 'rgba(255,255,255,.92)';
            c.fillRect(bx, by, bw, bh);
            c.strokeStyle = 'rgba(78,78,92,.7)';
            c.lineWidth = 1;
            c.strokeRect(bx + 0.5, by + 0.5, bw, bh);
            const row = (k: any, label: any, col: any, wd: any, dash: any) => {
                const y = by + 16 + k * 21;
                c.strokeStyle = col;
                c.lineWidth = wd;
                c.setLineDash(dash);
                c.beginPath();
                c.moveTo(bx + 12, y);
                c.lineTo(bx + 48, y);
                c.stroke();
                c.setLineDash([]);
                c.fillStyle = 'rgba(50,50,62,.9)';
                c.font = `12px ${FONT}`;
                c.textAlign = 'left';
                c.textBaseline = 'middle';
                c.fillText(label, bx + 58, y);
            };
            row(0, '国界', 'rgba(78,78,92,.9)', 1.2, []);
            row(1, '部族边疆', 'rgba(96,96,110,.75)', 1, [3, 2.5]);
            row(2, '经纬线', 'rgba(70,140,200,.6)', 1, []);
        }
        c.restore();
    };
