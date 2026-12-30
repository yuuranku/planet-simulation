/* 只列出能生成独立实景的地表地点。取景范围用于预选，生成后以输入中的 frame 为准。 */
(function (G: any) {
    'use strict';
    function list(data: any) {
        const { W, H, cities = [], wonders = [], works = [], naturals = [] } = data;
        if (!(W > 0 && H > 0)) return [];
        const sites: any = [], seen = new Set();
        function add(kind: any, id: any, item: any, point: any, radius: any, segIndex = 0) {
            let { x, y } = point;
            if (id == null || !Number.isFinite(x) || !Number.isFinite(y) || y < 0 || y >= H || !(radius > 0)) return;
            if (x < 0 || x >= W) x = ((x % W) + W) % W;
            const key = kind + ':' + id + ':' + segIndex;
            if (seen.has(key)) return;
            seen.add(key);
            sites.push({ kind, id, segIndex, x, y, name: item.name, radius, item });
        }
        const density = data.stats?.era === 'industrial' ? 15000 : 11000;
        cities.forEach((city: any, idx: any) => {
            if (!city || !Number.isFinite(city.pop)) return;
            const built = Math.sqrt(Math.max(200, city.pop) / density / Math.PI);
            add('city', idx, city, city, Math.min(6500, Math.max(1300, Math.round(2400 * built + 700))));
        });
        for (const f of data.forts || []) {
            if (G.FortLifecycle.kind(f,Infinity,3)) add('fort',f.id,f,f,1300);
        }
        for (const w of wonders) {
            const proto = w && G.DataWonders.PROTO_BY_ID[w.proto];
            if (!proto || (w.proto !== 'fort-sea' && w.host?.kind !== 'wild' && cities[w.city]?.pop > 0)) continue;
            add('wonder', w.id, w, w, Math.min(1150, Math.max(720, Math.round(proto.compoundRadius * 3.1))));
        }
        for (const nat of naturals) {
            const proto=G.DataNaturals.BY_ID[nat.proto];
            if(!proto || proto.worldOnly)continue;
            // 大湖和树冠直接看原址周围的地表，其他胜景还可查看中心的精细地形。
            add('natural',nat.id,nat,nat,proto.hasSiteView ? proto.siteHalf : nat.proto==='magic-worldtree' ? 2900 : 16000);
        }
        for (const o of data.heritage || []) {
            if (o.absorbedBy || o.city>=0 || o.mergedCity>=0) continue;
            add('heritage',o.id,o,o,o.kind==='mountain'?1900:850);
        }
        for (const work of works) {
            const proto = work && G.DataWorks.BY_ID[work.proto];
            // 铁路各站、城内渡槽等直接绘在所在城市，不为同一实景增加第二个入口。
            if (!proto || work.proto === 'work-railway' || (work.geom === 'micro' && cities[work.city]?.pop > 0)) continue;
            work.segs?.forEach((seg: any, i: any) => {
                if (!seg?.pts || seg.pts.length < (work.geom === 'line' ? 4 : 2)) return;
                const point = G.DataWorks.siteAnchor(work, seg, W, H);
                add('work', work.id, work, point, proto.siteHalf, i);
            });
        }
        return sites;
    }
    // 选中的对象可以位于另一个实景中。这里仅决定加载哪张图，介绍与聚焦仍使用原对象。
    function resolve(detail: any, {kind,id,segIndex=0}: any, grid: any) {
        const {sites,map}=detail;
        const direct=sites.find((s: any)=>s.kind===kind && s.id===id && s.segIndex===segIndex);
        const city=(idx: any)=>sites.find((s: any)=>s.kind==='city' && s.id===idx) || null;
        // 树干与树中城共用完整实景。远处树冠下的任意地点仍按原点取景。
        if(kind==='natural' && direct?.item.proto==='magic-worldtree' && Number.isInteger(direct.item.treeCity))
            return city(direct.item.treeCity);
        if(direct)return direct;
        if(kind==='fort') {
            const f=(map.d?.forts || []).find((o: { id: unknown })=>o.id===id);
            const state=f && G.FortLifecycle.at(f,Infinity);
            return state?.status==='settlement' ? city(state.settlementIndex) : null;
        }
        if(kind==='wonder')return city((map.d?.wonders || []).find((w: { id: unknown })=>w.id===id)?.city);
        if(kind==='heritage') {
            const o=(map.d?.heritage || []).find((item: { id: unknown })=>item.id===id);
            if(!o)return null;
            return city(o.city>=0 ? o.city : o.mergedCity);
        }
        if(kind!=='work')return null;
        const work=(map.d?.works || []).find((w: { id: unknown })=>w.id===id);
        const leg=Array.isArray(work?.segs) ? work.segs[segIndex] : null;
        if(!leg)return null;
        if(work.geom==='micro')return city(work.city);
        if(work.proto!=='work-railway')return null;
        // 铁路沿命中的那一段找站。跨日期线时按点击位置所在的世界副本比较距离。
        let best=null, distance=Infinity;
        for(const idx of (Array.isArray(leg.cities) ? leg.cities : [])) {
            const station=city(idx);
            if(!station)continue;
            if(!grid)return station;
            const d=Math.hypot(detail.wrap(station.x,grid[0])-grid[0],station.y-grid[1]);
            if(d<distance){best=station;distance=d;}
        }
        return best;
    }
    G.ZoomSites = { list, resolve };
})(window);
