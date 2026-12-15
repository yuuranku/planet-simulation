/* 魔法专题的矢量、探访索引与图层状态。主图、球面和分带导出共用同一套投影。 */
(function (G: any) {
    'use strict';
    const origins: any = { poles:'双极裂隙', north:'北极裂隙', south:'南极裂隙', ley:'地脉', sky:'天体', scattered:'散布魔源' };
    const visits = new WeakMap();
    function create(d: any) {
        const m = d.magic, catalog: any = {
            node: m.nodes.map((n: any) => ({ ...n, n:n.name, t:'魔力节点', z:5, detail:m.schools[n.wind].name + ' · ' + n.degree + ' 条灵脉' })),
            city: [], natural: [], wonder: []
        };
        d.cities.forEach((c: any,ci: any) => {
            if (c.magicCity) catalog.city.push({ x:c.x, y:c.y, ci, n:c.name, t:'城市', detail:c.magicCity.kind, z:9 });
        });
        for (const n of d.naturals) if (n.cat === 'magic')
            catalog.natural.push({x:n.x, y:n.y, natural:n.id, n:n.name, t:'胜景', z:9});
        for (const w of d.wonders || []) if (w.proto?.startsWith('magic-') && w.now !== 'lost')
            catalog.wonder.push({x:w.x, y:w.y, wonder:w.id, n:w.name, t:'奇观', z:9});
        visits.set(d, catalog);
        return {
            mode:'total', flows:true, ley:true, labels:true, marks:true, monsoon:false, currents:false,
            source:origins[m.source], schools:m.schools, tide:d.cfg.magic.flow === 'tide',
            sites:m.sites.length, leys:m.ley.length, cursor:{},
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
            pick(r);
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
    const patterns: any = {
        'magic-maelstrom':['#76d7f2','M-12 0 C-10 -9 9 -10 9 -2 C9 4 -5 5 -4 0 Q-3 -3 2 -2 M12 0 C11 8 -8 10 -9 3'],
        'magic-isle':['#c5f6ff','M-9 -3 Q0 -12 9 -3 L2 6 L-1 9 Z M-9 -3 Q0 1 9 -3 M-6 10 Q0 12 6 10'],
        'magic-grove':['#71efbc','M0 7 V-4 M-6 -1 L0 4 L6 -1 M-8 0 L0 -9 L8 0 Z M-4 7 H4'],
        'magic-ember':['#ff9154','M0 8 Q-8 6 -5 -3 L-2 0 L2 -9 Q11 6 0 8 Z M1 6 L2 1'],
        'magic-crystal':['#e3cbff','M-4 -3 L0 -10 L4 -3 L0 8 Z M0 -10 V8 M-4 -3 H4'],
        'magic-frost':['#d9fbff','M0 -8 V8 M-7 -4 L7 4 M-7 4 L7 -4 M-3 -6 L0 -3 L3 -6 M-3 6 L0 3 L3 6'],
        'magic-rift':['#ea9fff','M-13 4 L-5 -4 L-4 2 L6 -5 L4 0 L14 -5 L2 6 L2 1 L-6 7 L-8 1 Z'],
        'magic-miasma':['#d19bf3','M-9 -4 Q-4 -7 1 -4 T10 -4 M-10 1 Q-5 -2 0 1 T10 1 M-8 6 Q-4 3 0 6 T8 6'],
        'magic-null':['#ccd2dd','M-8 0 L0 -8 M-8 7 L7 -8 M-1 8 L8 -1']
    };
    const stamps = new Map();
    function sites(c: any,d: any,v: any,width: any,height: any,lv: any) {
        c.save();
        copies(d.W,v,width,(ox: any) => {
            for(const n of d.magic.sites){
                if (!lv && !(n.metrics.region >= 1 && n.metrics.region <= 3)) continue;
                const p=patterns[n.proto];
                if (!p) continue;
                const x=n.x*v.s+ox, y=n.y*v.s+v.y;
                if (x < -90 || y < -90 || x > width+90 || y > height+90) continue;
                if (!stamps.has(n.proto)) stamps.set(n.proto,new Path2D(p[1]));
                const stamp=stamps.get(n.proto);
                const count=lv<=1?1:lv===2?5:9;
                for(let i=0;i<count;i++) {
                    const dist=9*Math.sqrt(i)*lv;
                    c.save();
                    c.translate(x+Math.sin(i*2.4)*dist,y+Math.cos(i*2.4)*dist*.68);
                    const k=i ? .48 : .91;
                    c.scale(v.sphere ? k/Math.max(.25,Math.sin(Math.PI*n.y/d.H)) : k,k);
                    c.globalAlpha=i ? .65 : .94;
                    c.strokeStyle='#261c43'; c.lineWidth=3.7; c.stroke(stamp);
                    c.strokeStyle=p[0]; c.lineWidth=1.6; c.stroke(stamp);
                    c.restore();
                }
            }
        });
        c.restore();
    }
    function draw(c: any,d: any,v: any,width: any,height: any,lv: any,options: any,season: any) {
        const m=d.magic;
        if (!m || !options) return;
        const {mode,flows,ley,marks,labels}=options;
        const single=m.schools[mode] ? Number(mode) : -1;
        c.save();
        c.lineJoin=c.lineCap='round';
        if(marks) sites(c,d,v,width,height,lv);
        const occupied: any=[];
        c.font='600 12px "Microsoft YaHei", sans-serif';
        c.textAlign='center';
        copies(d.W,v,width,(ox: any) => {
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
            const district=(x: any,y: any,text: any) => {
                if (x < -80 || y < -15 || x > width+80 || y > height+18) return;
                const w=c.measureText(text).width/2+7;
                if (occupied.some(([u,z,a]: any)=>Math.abs(x-u)<w+a && Math.abs(y-z)<23)) return;
                occupied.push([x,y,w]);
                c.lineWidth=3.6; c.strokeStyle='#151932df'; c.strokeText(text,x,y);
                c.fillStyle='#fff4c9'; c.fillText(text,x,y);
            };
            if (labels && lv) for (const n of m.sites)
                if (n.proto === 'magic-null') district(n.x*v.s+ox,n.y*v.s+v.y-14,'禁魔区');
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
                district(x,y-r-6,n.name + (lv>1 ? ' · '+region : ''));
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
        const point = (n: any) => ({lon:n.x/d.W*360-180, lat:90-n.y/d.H*180, major:true});
        for (const n of d.naturals) {
            if (n.cat!=='magic' || !n.metrics.region && !n.metrics.ancient) continue;
            const proto=G.DataNaturals.BY_ID[n.proto];
            result.push({...point(n),kind:'realm',zone:n.metrics.region,category:proto.name,
                name:app.nameOf('natural:'+n.id,n.name),area:n.metrics.areaKm2,span:n.metrics.spanKm});
        }
        for (const n of d.magic.nodes)
            result.push({...point(n),kind:'wind',name:n.name,wind:n.wind,degree:n.degree});
        return result;
    }
    async function globeTexture(app: any,options: any) {
        const d=app.data, w=3072,h=w/2, {mode,season}=options;
        const img=await app.render({w,h,x0:0,y0:0,s:d.W/w,topic:'magic',season,aux:{magicMode:mode,coast:true}});
        const c=document.createElement('canvas');
        c.width=w; c.height=h;
        const x: any=c.getContext('2d');
        x.drawImage(img,0,0);
        img.close?.();
        weather(x,d,{view:{x:0,y:0,s:w/d.W},W:d.W,H:d.H,dpr:1,vw:w,vh:h},options,season,[0]);
        draw(x,d,{x:0,y:0,s:w/d.W,sphere:true},w,h,1,{...options,labels:false},season);
        return createImageBitmap(c,{imageOrientation:'flipY'});
    }
    async function globeRequest(app: any,ev: any) {
        const win=ev.source, d=app.data, {id,options,type}=ev.data;
        const reply=(result: any,transfer: any[] =[])=>win.postMessage({type,id,...result},location.origin,transfer);
        try {
            if (type==='globe-magic-probe') {
                const {lon,lat,season}=ev.data;
                const gx=(lon+180)/360*d.W%d.W, gy=Math.max(0,Math.min(d.H-1,(90-lat)/180*d.H));
                const m=await app.call('probe',{gx,gy,season,topic:'magic'});
                if (app.data===d) reply({probe:m.data.magic});
            } else {
                const bitmap=await globeTexture(app,options);
                if (app.data!==d) return bitmap.close();
                reply({bitmap},[bitmap]);
            }
        } catch(e: any) {
            reply({error:e.message});
        }
    }
    G.MagicMap={create,command,draw,weather,halo,globeOptions,globePlaces,globeTexture,globeRequest};
})(globalThis);
