/* 魔法专题的矢量、探访索引与图层状态。主图、球面和分带导出共用同一套投影。 */
(function (G: any) {
    'use strict';
    const origins: Record<string,string> = { poles:'双极裂隙', north:'北极裂隙', south:'南极裂隙', ley:'地脉', sky:'天体', scattered:'散布魔源' };
    const visits = new WeakMap();
    function create(d: any) {
        const m = d.magic, catalog: any = {
            node: m.nodes.map((n: any) => ({ ...n, n:n.name, t:'魔力节点', z:5, detail:m.schools[n.wind].name + ' · ' + n.degree + ' 条灵脉' })),
            city: [], natural: [], wonder: []
        };
        d.cities.forEach((c: any,ci: number) => {
            if (c.magicCity) catalog.city.push({ x:c.x, y:c.y, ci, n:c.name, t:'城市', detail:c.magicCity.kind, z:9 });
        });
        for (const n of m.sites) {
            // 小片花坡、盐台在世界级地图上很窄，定位时按覆盖范围选择视野。
            const cells = n.metrics.cells?.length;
            const z = cells ? Math.min(36, Math.max(9, d.H * .2 / Math.sqrt(cells))) : 9;
            const entry = {x:n.x, y:n.y, natural:n.id, n:n.name, t:'胜景', z};
            catalog.natural.push(entry);
            if (n.metrics.region || n.metrics.cells) (catalog[n.proto] ??= []).push(entry);
        }
        const areas: {id:string; count:number}[] = G.DataNaturals.realmIds.filter((id: string) => catalog[id]?.length)
            .map((id: string) => ({id, count: catalog[id].length}));
        const landforms = areas.filter(a => G.DataNaturals.BY_ID[a.id].kit !== 'terrain');
        const sights = areas.filter(a => G.DataNaturals.BY_ID[a.id].kit === 'terrain');
        for (const w of d.wonders || []) if (w.proto?.startsWith('magic-') && w.now !== 'lost')
            catalog.wonder.push({x:w.x, y:w.y, wonder:w.id, n:w.name, t:'奇观', z:9});
        visits.set(d, catalog);
        return {
            mode:'total', flows:true, ley:true, labels:true, marks:true, monsoon:false, currents:false,
            source:origins[m.source], schools:m.schools, tide:d.cfg.magic.flow === 'tide',
            sites:m.sites.length, landforms, sights, leys:m.ley.length, cursor:{},
            count:Object.fromEntries(Object.entries(catalog).map(([k,list]: any) => [k,list.length]))
        };
    }
    function command(app: any, key: any, pick: any) {
        const state = app.magic;
        const [action, value] = key.split(':');
        if (action === 'visit') {
            const list = visits.get(app.data)?.[value];
            if (!Array.isArray(list) || !list.length) return;
            const index = state.cursor[value] || 0, r = list[index];
            state.cursor[value] = (index + 1) % list.length;
            const rName = typeof app?.nameOf === 'function'
                ? (r.ci !== undefined ? app.nameOf('city:' + r.ci, r.n)
                    : r.natural !== undefined ? app.nameOf('natural:' + r.natural, r.n)
                    : r.wonder !== undefined ? app.nameOf('wonder:' + r.wonder, r.n) : r.n)
                : r.n;
            state.focus = (index + 1) + ' / ' + list.length + '  ' + rName + ' · ' + (r.detail || r.t);
            if (value === 'node') state.ley = true;
            if (value.startsWith('magic-')) {
                state.marks = true;
                pick({x:r.x, y:r.y, n:rName, t:'地貌', z:r.z});
            } else pick(r);
        } else if (action === 'mode') {
            if (value !== 'total' && value !== 'dominant' && !state.schools[Number(value)]) return;
            state.mode = value;
            app.ui.refresh();
        } else if (['flows','ley','labels','marks','monsoon','currents'].includes(action)) {
            state[action] = !state[action];
            app.map.draw();
        }
    }
    const tau = Math.PI * 2;
    function circle(c: any,x: any,y: any,r: any) {
        c.beginPath();
        c.arc(x,y,r,0,tau);
    }
    function halo(c: any,x: any,y: any,r: any,color: any,legendary: any) {
        c.save();
        if (legendary) { c.setLineDash([3,3]); r += 3; }
        circle(c,x,y,r);
        c.strokeStyle = '#1a233c99';
        c.lineWidth = 3.4; c.stroke();
        c.strokeStyle = color;
        c.lineWidth = 2; c.stroke();
        c.restore();
    }
    // x 可越过日界线；箭头和端点使用同一世界副本，避免横穿整张图。
    function copies(W: any,v: any,width: any,paint: any) {
        const span = W * v.s;
        for (let k=Math.floor(-v.x/span)-1; k<=Math.floor((width-v.x)/span)+1; k++)
            paint(v.x + span*k);
    }
    function stroke(c: any,pts: any,ox: any,v: any,width: any,height: any,color: any,weight: any,arrow: any) {
        if (pts.length < 2) return;
        let left=Infinity, top=Infinity, right=-Infinity, bottom=-Infinity;
        for (const [x,y] of pts) {
            left=Math.min(left,x); right=Math.max(right,x);
            top=Math.min(top,y); bottom=Math.max(bottom,y);
        }
        if (right*v.s+ox < -8 || left*v.s+ox > width+8 || top*v.s+v.y > height+8 || bottom*v.s+v.y < -8) return;
        c.beginPath();
        for (const [x,y] of pts) c.lineTo(x*v.s+ox,y*v.s+v.y);
        c.lineWidth=weight+1.55; c.strokeStyle='#0e153a72'; c.stroke();
        c.lineWidth=weight; c.strokeStyle=color; c.stroke();
        if (!arrow) return;
        let gap=40;
        for(let i=1;i<pts.length;i++){
            const [x,y]=pts[i], dx=x-pts[i-1][0], dy=y-pts[i-1][1], len=Math.hypot(dx,dy);
            gap += len*v.s;
            if (len === 0 || gap < 82) continue;
            gap = 0;
            const ax=x*v.s+ox, ay=y*v.s+v.y, u=dx/len, w=dy/len, a=3.7+weight;
            c.beginPath();
            c.moveTo(ax+u*2,ay+w*2);
            c.lineTo(ax-a*u-0.52*a*w,ay-a*w+0.52*a*u);
            c.lineTo(ax-a*u+0.52*a*w,ay-a*w-0.52*a*u);
            c.closePath(); c.fillStyle=color; c.fill();
        }
    }
    // 一处地貌只画一个符号。全图优先显示大漩涡、火原、冰原和各类地带的代表点。
    function sites(c: CanvasRenderingContext2D, d: MagicAtlas, v: {x:number;y:number;s:number;sphere?:boolean}, width:number, height:number, lv:number) {
        copies(d.W,v,width,(ox: number) => {
            const seen = new Set<string>();
            for (const n of d.magic!.sites) {
                if (!n.metrics.region && !n.metrics.cells && n.proto !== 'magic-isle') continue;
                if (!lv && !G.DataNaturals.wideRegion(n.metrics.region) && (!n.metrics.cells || seen.has(n.proto))) continue;
                const x=n.x*v.s+ox, y=n.y*v.s+v.y;
                if (x < -16 || y < -16 || x > width+16 || y > height+16) continue;
                seen.add(n.proto);
                c.save();
                c.translate(x, y);
                if (v.sphere) c.scale(1/Math.max(.25,Math.sin(Math.PI*n.y/d.H)),1);
                G.MapIcons.drawNatural(c, 0, 0, n, {size: lv ? 9 : 7});
                c.restore();
            }
        });
    }
    interface MagicPoint { x:number; y:number }
    interface MagicAtlas {
        W:number; H:number; cfg:{magic:unknown};
        magic?: {
            schools: {name:string;color:string}[];
            lines: {tier:number;wind:number;points:number[][]}[];
            ley: {pts:number[][]}[];
            storms: MagicPoint[];
            sites: (MagicPoint & {proto:string; metrics:{region?:number; cells?:readonly number[]}})[];
            nodes: (MagicPoint & {name:string;wind:number;degree:number;power:number;id:number})[];
        };
    }
    interface MagicDisplay { mode:string; flows:boolean; ley:boolean; marks:boolean; labels:boolean }
    function draw(c: CanvasRenderingContext2D,d:MagicAtlas,v: {x:number;y:number;s:number;sphere?:boolean},
        width:number,height:number,lv:number,options:MagicDisplay,season:number,
        raised?: {gx:number;gy:number;offset:number;text:string}[]) {
        const m=d.magic;
        if (!m || !options) return;
        const {mode,flows,ley,marks,labels}=options;
        const single=m.schools[Number(mode)] ? Number(mode) : -1;
        c.save();
        c.lineJoin=c.lineCap='round';
        if(marks) sites(c,d,v,width,height,lv);
        const occupied: [number,number,number][]=[];
        c.font='600 12px "Microsoft YaHei", sans-serif';
        c.textAlign='center';
        copies(d.W,v,width,(ox: number) => {
            if (flows) for(const l of m.lines) {
                if (l.tier>lv || (single>=0 && single!==l.wind)) continue;
                c.globalAlpha=[.93,.77,.62][l.tier];
                stroke(c,l.points,ox,v,width,height,m.schools[l.wind].color,[1.85,1.36,.92][l.tier],true);
            }
            if (ley) {
                c.setLineDash([5,4]);
                c.globalAlpha=.94;
                for(const l of m.ley) stroke(c,l.pts,ox,v,width,height,'#ffe49c',1.25,false);
                c.setLineDash([]);
            }
            c.globalAlpha=1;
            for (const n of m.storms) {
                const x=n.x*v.s+ox, y=n.y*v.s+v.y;
                c.strokeStyle='#f1efff'; c.lineWidth=1.4;
                for(let arm=0;arm<2;arm++) {
                    c.beginPath();
                    for(let i=0;i<28;i++) {
                        const a=arm*Math.PI+i*.19, r=1+i*.37;
                        c.lineTo(x+Math.cos(a)*r,y+Math.sin(a)*r);
                    }
                    c.stroke();
                }
            }
            const district=(x:number,y:number,text:string,offset=0) => {
                if (x < -80 || y-offset < -15 || x > width+80 || y-offset > height+18) return;
                // Keep the label offset in screen pixels even on a steeply tilted surface.
                if (raised) {
                    raised.push({gx:(x-v.x)/v.s, gy:(y-v.y)/v.s, offset, text});
                    return;
                }
                y-=offset;
                const w=c.measureText(text).width/2+7;
                if (occupied.some(([u,z,a])=>Math.abs(x-u)<w+a && Math.abs(y-z)<23)) return;
                occupied.push([x,y,w]);
                c.lineWidth=3.6; c.strokeStyle='#151932df'; c.strokeText(text,x,y);
                c.fillStyle='#fff4c9'; c.fillText(text,x,y);
            };
            if (labels && lv) for (const n of m.sites)
                if (n.proto === 'magic-null') district(n.x*v.s+ox,n.y*v.s+v.y,'禁魔区',14);
            if (!ley && !labels) return;
            for (const n of m.nodes) {
                const x=n.x*v.s+ox,y=n.y*v.s+v.y;
                if (x < -80 || y < -50 || x > width+80 || y > height+50) continue;
                const region=n.degree>=3 ? '魔力汇聚区' : m.schools[n.wind].name+'盛行区';
                if (!ley) {
                    if (lv || n.degree>=3) district(x,y,region);
                    continue;
                }
                const tide=G.Render.magicTide({settings:d.cfg.magic}, n.y/d.H, season);
                const r=2.6+Math.min(100,n.power*tide)*.039+Math.min(lv,2);
                if (v.sphere) {
                    c.save();
                    c.translate(x,y);
                    c.scale(1/Math.max(.25,Math.sin(Math.PI*n.y/d.H)),1);
                    c.translate(-x,-y);
                }
                circle(c,x,y,r+.6);
                c.fillStyle='#171935'; c.fill(); c.lineWidth=1.4; c.strokeStyle='#ffe6a6'; c.stroke();
                c.beginPath();
                for(let i=0;i<8;i++) {
                    const a=i*Math.PI/4, t=i%2 ? r*.34 : n.degree>=3 ? r*1.63 : r*.88;
                    c.lineTo(x+t*Math.cos(a),y+t*Math.sin(a));
                }
                c.closePath(); c.fillStyle=m.schools[n.wind].color; c.fill();
                circle(c,x,y,1.75); c.fillStyle='#fff7d3'; c.fill();
                if (v.sphere) c.restore();
                if (!labels || (!lv && n.degree<3 && n.id>=4)) continue;
                district(x,y,n.name + (lv>1 ? ' · '+region : ''),r+6);
            }
        });
        c.restore();
    }
    function weather(c: any,d: any,map: any,options: any,season: any,copies: any) {
        if (options.currents) G.MapView.drawCurrentPaths(c,map,d.currents);
        if (options.monsoon) G.MapView.drawWindArrows(c,map,copies,d.winds[season],d.weatherGridWidth);
    }
    function globeOptions(app: any) {
        const {mode,flows,ley,marks,schools,tide,monsoon,currents} = app.magic;
        return {mode,flows,ley,marks,schools,tide,monsoon,currents,season:app.season || 0,
            theme:['magic','compo'].includes(app.topic()) ? app.topic() : 'terrain'};
    }
    function globePlaces(app: any) {
        const d=app.data, result=[];
        const point = (n: {x:number; y:number}) => ({lon:n.x/d.W*360-180, lat:90-n.y/d.H*180, major:true});
        for (const n of d.naturals) {
            if (n.cat!=='magic' || !n.metrics.region && !n.metrics.ancient && !n.metrics.cells) continue;
            const proto=G.DataNaturals.BY_ID[n.proto];
            result.push({...point(n),kind:'realm',zone:n.metrics.cells ? G.DataNaturals.realmIds.indexOf(n.proto) : n.metrics.region,category:proto.name,
                wide:G.DataNaturals.wideRegion(n.metrics.region), color:proto.col,
                name:app.nameOf('natural:'+n.id,n.name),area:n.metrics.areaKm2,span:n.metrics.spanKm});
        }
        for (const n of d.magic.nodes)
            result.push({...point(n),kind:'wind',name:n.name,wind:n.wind,degree:n.degree});
        return result;
    }
    interface GlobeMagicApp {
        data: MagicAtlas & { currents?: unknown; winds?: unknown[]; weatherGridWidth?: number };
        render(req: Record<string, unknown>): Promise<ImageBitmap | null> & { renderId?: number };
        cancelRender?(id: number): void;
    }
    interface GlobeMagicOptions extends MagicDisplay {
        season?: number;
        monsoon?: boolean;
        currents?: boolean;
    }
    async function globeTexture(app: GlobeMagicApp, options: GlobeMagicOptions, signalOrReq?: AbortSignal | { signal?: AbortSignal }) {
        const signal = signalOrReq && 'aborted' in signalOrReq ? signalOrReq : signalOrReq?.signal;
        const d = app.data, w = 3072, h = w / 2, mode = options.mode, season = options.season ?? 0;
        if (signal?.aborted) throw new DOMException('已取消魔力球面生成', 'AbortError');
        const task = app.render({ w, h, x0: 0, y0: 0, s: d.W / w, topic: 'magic', season, aux: { magicMode: mode, coast: true } });
        const cancel = () => { if (typeof task.renderId === 'number') app.cancelRender?.(task.renderId); };
        signal?.addEventListener('abort', cancel, { once: true });
        const img = await task.finally(() => signal?.removeEventListener('abort', cancel));
        if (!img) throw new Error('魔力底图渲染失败');
        if (signal?.aborted) {
            img?.close?.();
            throw new DOMException('已取消魔力球面生成', 'AbortError');
        }
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        try {
            const x = c.getContext('2d');
            if (!x) throw new Error('无法创建画布上下文');
            x.drawImage(img, 0, 0);
            weather(x, d, { view: { x: 0, y: 0, s: w / d.W }, W: d.W, H: d.H, dpr: 1, vw: w, vh: h }, options, season, [0]);
            draw(x, d, { x: 0, y: 0, s: w / d.W, sphere: true }, w, h, 1, { ...options, labels: false }, season);
            if (signal?.aborted) throw new DOMException('已取消魔力球面生成', 'AbortError');
            return await createImageBitmap(c, { imageOrientation: 'flipY' });
        } finally {
            img?.close?.();
            c.width = 0; c.height = 0;
        }
    }
    let activeGlobeTextureCtrl: AbortController | null = null;
    async function globeRequest(app: any,ev: any) {
        const win=ev.source, d=app.data, {id,options,type}=ev.data;
        const targetOrigin = typeof location !== 'undefined' && location.origin && location.origin !== 'null' ? location.origin : '*';
        const reply=(result: any,transfer: Transferable[] =[])=>{
            if (!win || win.closed) return false;
            try { win.postMessage({type,id,...result},targetOrigin,transfer); return true; }
            catch { return false; }
        };
        if (!d) {
            reply({error:'当前没有已加载的世界'});
            return;
        }
        try {
            if (type==='globe-magic-probe') {
                const {lon,lat,season}=ev.data;
                const gx=(((lon+180)/360*d.W)%d.W+d.W)%d.W, gy=Math.max(0,Math.min(d.H-1,(90-lat)/180*d.H));
                const m=await app.call('probe',{gx,gy,season,topic:'magic'});
                if (app.data===d) reply({probe:m.data.magic});
            } else {
                activeGlobeTextureCtrl?.abort();
                const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
                activeGlobeTextureCtrl = ctrl;
                try {
                    const bitmap=await globeTexture(app,options,ctrl?.signal);
                    if (ctrl?.signal.aborted || app.data!==d || !reply({bitmap},[bitmap])) bitmap.close();
                } finally {
                    if (activeGlobeTextureCtrl === ctrl) activeGlobeTextureCtrl = null;
                }
            }
        } catch(e: any) {
            if (e?.name === 'AbortError') return;
            reply({error:e?.message || String(e)});
        }
    }
    G.MagicMap={create,command,draw,weather,halo,globeOptions,globePlaces,globeTexture,globeRequest};
})(globalThis);
