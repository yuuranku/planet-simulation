/* 原生高程格上的远古地貌。编辑器使用格心坐标，塑形器使用数组下标。
 * 手动位置固定，选址器只允许改变所选格上的朝向，不能另选落点。 */
(function (G: any) {
    'use strict';
    // 最小半径、推荐半径占赤道格数的比例、塑形外缘、独立种子。
    const specs: Record<string, any>={
        tree:    [6, .021,2.45,0x4b916b6f],
        ring:    [10,.040,1.90,0x3e4862ab],
        basin:   [8, .040,1.90,0x37ebf721],
        rift:    [10,.039,1.65,0x21c52613],
        shatter: [14,.051,1.65,0x1ba97285],
        spine:   [8, .029,1.25],
        terrace: [6, .025,1.25],
        pearls:  [8, .021,1.25],
        sails:   [8, .020,1.25]
    };
    function limits(kind: string,W: number) {
        if(!Object.hasOwn(specs,kind))throw new Error('请选择一种有效的远古地貌。');
        const [min,ratio,reach]=specs[kind],max=Math.floor(W*(kind==='tree'?.04:.06));
        return {min,max,reach,recommended:Math.min(max,Math.max(min,Math.round(W*ratio)))};
    }
    function check(W: number,H: number,places: any) {
        if(!Array.isArray(places))throw new Error('请在高程图上指定远古地貌的位置和半径。');
        const list: any[]=[], step=Math.PI/H;
        for(const place of places) {
            const {kind,radius}=place || {};
            const {min,max,reach}=limits(kind,W),name=G.DataNaturals.ancientNames[kind];
            if(list.some(p=>p.kind===kind))throw new Error(name+'只能设置一处，请移动原来的地貌或删除重复标记。');
            if(!Number.isFinite(place.x)||!Number.isFinite(place.y)||place.y<0||place.y>=H)
                throw new Error(name+'的中心超出地图，请在地图内重新选点。');
            if(!Number.isFinite(radius)||radius<min||radius>max)
                throw new Error(name+'的半径须在 '+min+' 至 '+max+' 格之间。');
            const x=((Math.floor(place.x)%W)+W)%W,y=Math.floor(place.y);
            const size=reach*radius+2, margin=Math.ceil(size)+2;
            if(y<margin||y>=H-margin)
                throw new Error(name+'太靠近极点，请移到距极点至少 '+margin+' 格处或减小半径。');
            const lat=Math.PI/2-(y+.5)*step;
            for(const other of list) {
                // 以球面弧长判断，跨越经线时不产生额外的空隙。
                const h=Math.sin((lat-other.lat)/2)**2+
                    Math.cos(lat)*Math.cos(other.lat)*Math.sin((x-other.x)*step/2)**2;
                const distance=2*Math.asin(Math.sqrt(Math.min(1,h)))/step;
                if(distance<size+other.size)
                    throw new Error(name+'与'+other.name+'的外围重叠，请将中心间距增至至少 '+
                        Math.ceil(size+other.size)+' 格或缩小半径。');
            }
            list.push({kind,name,x,y,radius,size,lat});
        }
        return list;
    }
    const tips: Record<string, string>={
        tree:'请选靠近外海、海拔低于 2200 米的平缓陆地，距海岸约四分之一至半个半径，背后保留连片陆地。',
        ring:'请在大陆上选点，距外海约一个半径，让周围能形成山环、海峡和港湾。',
        basin:'请移至一整圈陆地包围的内陆，或减小半径以容纳完整的盆地。',
        rift:'请移至靠海的大陆，距外海约一个半径，给裂谷留出通向外海的出口。',
        shatter:'请移至外海边缘的丘陵或山地，距海岸约一个半径，留出足够陆地形成断崖和残岛。'
    };
    function sculpt(P: any,cfg: any,seed: number,places: any) {
        const {W,H}=P, list=check(W,H,places);
        const features: any={};
        if(!list.length)return features;
        // 多处地貌全部通过海岸及地形实测后才写回。草图高程可能直接由编辑器持有。
        const draft={W,H,elev:P.elev.slice(),lakeSeed:P.lakeSeed?.slice() || new Uint8Array(W*H),
            minE:P.minE,maxE:P.maxE};
        for(const place of list) {
            const {kind,name,x,y}=place, z=draft.elev[y*W+x];
            const help=tips[kind] || '请在海拔不高于 3100 米的连片陆地上选点，或减小半径。';
            if(!(z>0))throw new Error(name+'的中心在水中。'+help);
            const input={...cfg,magic:{...cfg.magic,ancient:kind}};
            const salt=specs[kind][3] ?? Math.imul(0x9e3779b1,G.DataNaturals.ancientKinds.indexOf(kind)+1);
            const s=seed^salt;
            let shape;
            if(kind==='tree')shape=G.WorldTree.build(draft,input,s,null,null,place);
            else if(kind==='ring'||kind==='basin')shape=G.AncientSea.build(draft,input,s,null,place);
            else if(kind==='rift'||kind==='shatter')shape=G.AncientFault.build(draft,input,s,null,place);
            else shape=G.AncientUplands.build(draft,input,s,null,list.length,place);
            if(!shape)throw new Error(name+'无法在此处形成。'+help);
            features[kind]=shape;
        }
        let minE=Infinity,maxE=-Infinity;
        for(const z of draft.elev) {
            minE=Math.min(minE,z);
            maxE=Math.max(maxE,z);
        }
        P.elev.set(draft.elev);
        if(P.lakeSeed)P.lakeSeed.set(draft.lakeSeed);
        else P.lakeSeed=draft.lakeSeed;
        P.minE=minE; P.maxE=maxE;
        P.ancient=features;
        P.ancientSelection=Object.keys(features);
        P.ancientTarget=list.length;
        return features;
    }
    G.AncientPlacement={limits,sculpt};
})(globalThis);
