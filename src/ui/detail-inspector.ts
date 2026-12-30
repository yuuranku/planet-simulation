/* 实景中的介绍与选中对象共用一处。城内奇观、车站、引水渠保留所在城市的坐标系。 */
(function(G: any) {
    'use strict';
    const $ = (id: any): any=>document.getElementById(id);
    const types: Record<string, string>={fort:'边关',wonder:'人文奇观',natural:'自然奇观',work:'重大工程',heritage:'历史遗迹'};
    class DetailInspector {
        declare detail: any;
        declare panel: any;
        declare toggle: any;
        constructor(detail: any) {
            this.detail=detail;
            this.panel=$('detailInfo');
            this.toggle=$('detailInfoToggle');
            this.toggle.onclick=()=>this.show(this.panel.hidden);
            $('detailInfoClose').onclick=()=>this.show(false);
            $('detailParent').onclick=()=>detail.selectedLayer?.site && detail.inspect(detail.selectedLayer.site);
            this.panel.addEventListener('keydown',(e: any)=>{
                if(e.key==='Escape'){e.stopPropagation();this.show(false);this.toggle.focus();}
            });
        }
        show(open: boolean) {
            const d=this.detail, t=d.selected;
            const active = !!open && !!t;
            this.panel.hidden=!active;
            this.toggle.setAttribute('aria-expanded',String(active));
            const body=$('detailContent');
            body.replaceChildren();
            if(!active)return;
            const parent=d.selectedLayer?.site;
            $('detailPlace').textContent=d.title(t);
            $('detailType').textContent=t.kind==='city' ? G.DetailInfo.settlementLabel(t.item) : types[t.kind] || '';
            $('detailParent').hidden=!parent || t.kind===parent.kind;
            if(parent && t.kind!==parent.kind)$('detailParent').textContent='返回'+d.title(parent);
            G.DetailInfo.render(d.map.app,t,body);
            body.scrollTop=0;
        }
        set(layer: any,ref: any) {
            const d=this.detail, t=layer.site;
            const collections = {
                city: d.map.d.cities,
                fort: d.map.d.forts,
                wonder: d.map.d.wonders,
                natural: d.map.d.naturals,
                work: d.map.d.works,
                heritage: d.map.d.heritage
            };
            const list = Object.hasOwn(collections, ref.kind) ? collections[ref.kind as keyof typeof collections] : undefined;
            if(t.deep && ref.kind==='wonder' && t.kind==='city'){
                ref=G.DeepMap.sightDetail(String(ref.id));
                if(!ref)return;
            }
            const item = ref.kind===t.kind ? t.item : ref.deep ? ref.item :
                ref.kind==='city' ? (list?.[ref.id] ?? list?.find((o: { id?: unknown }) => o?.id === ref.id)) :
                list?.find((o: { id?: unknown }) => o?.id === ref.id);
            if (!item && ref.kind !== t.kind) return;
            d.selectedLayer=layer;
            d.selected=ref.kind===t.kind ? t : {...ref,item,name:item?.name ?? '',segIndex:ref.segIndex??0};
            $('detailPlaceName').textContent=d.title(d.selected);
            if(!this.panel.hidden)this.show(true);
        }
        // 精确取景仅使用引擎已经放置在地面的对象。整个城市型奇观沿用全城的边界。
        bounds(layer: any) {
            const t=this.detail.selected,r=layer.renderer,sk=r?.sk;
            if(!sk || !t || t.kind==='city')return null;
            const district = t.kind==='wonder' && LandmarkDistricts.has(t.item?.proto);
            if(layer.site.kind!=='city' && !(district && layer.site.kind==='wonder'))return null;
            if(t.kind==='natural' && r.treeCenter) {
                const [cx,cy]=r.treeCenter;
                return {cx,cy,width:1890,height:1890};
            }
            if(t.kind==='wonder' && t.item?.base!=='city') {
                G.TownWonderGrounds.ensurePlacements(r,sk,r.wonderInput);
                const p=G.TownWonderGrounds.placementOf(r,t.id);
                if(p)return {cx:p.x,cy:p.y,width:Math.max(135,p.bw*1.8),height:Math.max(135,p.bd*1.8), district};
            }
            if(t.kind==='work' && t.item) {
                if(t.item.proto==='work-railway' && sk.station)
                    return {cx:sk.station.x,cy:sk.station.y,width:340,height:340};
                const a=G.TownWonderGrounds.microSpan(sk,t.item.proto);
                if(a)return {cx:(a.x0+a.x1)/2,cy:(a.y0+a.y1)/2,
                    width:Math.max(360,Math.abs(a.x1-a.x0)*1.3),height:Math.max(360,Math.abs(a.y1-a.y0)*1.3)};
            }
            return null;
        }
        hit(sx: any,sy: any) {
            const d=this.detail, cam=d.camera;
            const wx=cam.cx+(sx-cam.w/2)/cam.s, wy=cam.cy+(sy-cam.h/2)/cam.s;
            let closest=null,dist=Infinity;
            for(const layer of [...d.neighbours,d]) {
                const r=layer.renderer,sk=r?.sk;
                if(!sk)continue;
                const x=wx-(layer.x||0), y=wy-(layer.y||0), snap=layer.snapshot;
                const near: any=(u: any,v: any)=>Math.hypot(x-u,y-v);
                const title=snap && r.labelHits.find((h: any)=>h.kind==='wonder' &&
                    Math.abs((x-snap.cx)*snap.s+snap.w/2-h.x)<=h.r && Math.abs((y-snap.cy)*snap.s+snap.h/2-h.y)<12);
                if(title)return [layer,{kind:'wonder',id:title.id}];
                if(layer.site.kind==='city') {
                    if(r.treeCenter && near(...r.treeCenter)>545 && near(...r.treeCenter)<820) {
                        const nat=(d.map.d.naturals||[]).find((n: any)=>n.treeCity===layer.site.id);
                        if(nat)return [layer,{kind:'natural',id:nat.id}];
                    }
                    const p=r._wonderPlacements?.find((o: any)=>near(o.x,o.y)<=Math.max(9/cam.s,Math.max(o.bw,o.bd)*.55));
                    if(p)return [layer,{kind:'wonder',id:p.w.id}];
                    for(const w of r.wonderInput?.microWorks||[]) {
                        const a=G.TownWonderGrounds.microSpan(sk,w.proto);
                        if(!a)continue;
                        if(w.proto==='work-breakwater') {
                            const dx=x-a.x0-145,dy=y-a.y0-145,theta=Math.atan2(dy,dx);
                            if(theta>=-.4 && theta<=1.85 && Math.abs(Math.hypot(dx,dy)-145)<=Math.max(7/cam.s,11))
                                return [layer,{kind:'work',id:w.id}];
                            continue;
                        }
                        const u=a.x1-a.x0,v=a.y1-a.y0;
                        const f=Math.max(0,Math.min(1,((x-a.x0)*u+(y-a.y0)*v)/(u*u+v*v||1)));
                        if(near(a.x0+f*u,a.y0+f*v)<=Math.max(7/cam.s,11))return [layer,{kind:'work',id:w.id}];
                    }
                }
                const [u,v]=sk.center, radius=sk.sitePlan?.radius||sk.half*.35, offset=near(u,v);
                if(offset<dist && offset<=Math.max(14/cam.s,radius)) {
                    dist=offset;closest=[layer,layer.site];
                }
            }
            return closest;
        }
    }
    G.DetailInspector=DetailInspector;
})(window);

