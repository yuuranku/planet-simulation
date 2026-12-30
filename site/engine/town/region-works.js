/* 将世界工程的各个实测段投到当前实景。只有选中段的近端沿局部设计线接出。 */
(function (G) {
    'use strict';
    const dist = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
    const lerp = (a,b,t) => ({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t});
    const extent = p => Math.max(Math.abs(p.x),Math.abs(p.y));

    function localAxis(sk,style) {
        const geo=sk.siteGeo;
        if (!geo) return [];
        let pts=geo.corridorPts;
        if (style==='wall' || style==='beacon') pts=geo.ridgePts;
        if (style==='levee' || style==='seawall') {
            // 匹配城图中工程所在的那一岸，不连接同一河段的对岸。
            const coast=geo.coast;
            if (!coast) return [];
            let best=Infinity;
            for (const line of sk.shoreLines) {
                if (line.d!==0 || line.closed || line.pts.length<6) continue;
                for (let i=0;i<line.pts.length;i+=2) {
                    const d=Math.hypot(line.pts[i]-coast.x,line.pts[i+1]-coast.y);
                    if (d<best) { best=d; pts=line.pts; }
                }
            }
        }
        if (style==='coastdef' && geo.landward) {
            const {x,y,heading,paths}=geo.landward;
            const a=Math.cos(heading), b=Math.sin(heading);
            const axis=[];
            for (const p of paths) for (let i=0;i<p.length;i+=2)
                axis.push({x:x+a*p[i]-b*p[i+1],y:y+b*p[i]+a*p[i+1],u:p[i]});
            return axis.sort((p,q)=>p.u-q.u);
        }
        const axis=[];
        if (pts) for (let i=0;i<pts.length;i+=2) axis.push({x:pts[i], y:pts[i+1]});
        return axis;
    }

    // 世界取景点可能位于一条很长的边中间，也可能就是运河入河口。
    function station(line,p) {
        let best=Infinity, s=0;
        for (let i=1;i<line.length;i++) {
            const a=line[i-1], b=line[i], dx=b.x-a.x, dy=b.y-a.y;
            const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));
            const d=dist(p,lerp(a,b,t));
            if (d<best) {best=d; s=a.s+(b.s-a.s)*t;}
        }
        return s;
    }
    function splitAt(line,s) {
        const i=line.findIndex(p=>p.s>=s);
        if (i<0) return line.length-1;
        if (i===0 || line[i].s===s) return i;
        const a=line[i-1], b=line[i];
        const span=b.s-a.s;
        if (!(span>0)) return i;
        line.splice(i,0,{...lerp(a,b,(s-a.s)/span),s});
        return i;
    }
    function tangent(a,b,length) {
        const f=length/Math.max(1,dist(a,b));
        return {x:(b.x-a.x)*f,y:(b.y-a.y)*f};
    }
    function append(path,points) {
        for (const p of points) path.lineTo(p.x,p.y);
    }
    function stitch(path,line,axis,origin,half) {
        if (axis.length<2) {
            path.moveTo(line[0].x,line[0].y);
            append(path,line.slice(1));
            return;
        }
        const s=station(line,origin), end=line.at(-1).s;
        const reach=2.6*half+.8*Math.hypot(origin.x,origin.y);
        const i=splitAt(line,Math.max(0,s-reach));
        const j=splitAt(line,Math.min(end,s+reach));
        const a=line[i], b=line[j];
        if (dist(a,axis[0])+dist(b,axis.at(-1))>dist(a,axis.at(-1))+dist(b,axis[0])) axis.reverse();
        // 真实端点落在场地内时终止于该端，不向反方向补画另一段工程。
        const startInside=i===0 && extent(a)<half;
        const endInside=j===line.length-1 && extent(b)<half;
        if (startInside) while (axis.length>2 && extent(axis[0])>half*.42) axis.shift();
        if (endInside) while (axis.length>2 && extent(axis.at(-1))>half*.42) axis.pop();
        path.moveTo(line[0].x,line[0].y);
        append(path,line.slice(1,i+1));
        const p=axis[0], q=axis.at(-1);
        const d1=dist(a,p)*.33, d2=dist(b,q)*.33;
        const u=tangent(line[i-1] || a,a,d1), v=tangent(p,axis[1],d1);
        path.bezierCurveTo(a.x+u.x,a.y+u.y,p.x-v.x,p.y-v.y,p.x,p.y);
        append(path,axis.slice(1));
        const w=tangent(axis.at(-2),q,d2), z=tangent(b,line[j+1] || b,d2);
        path.bezierCurveTo(q.x+w.x,q.y+w.y,b.x-z.x,b.y-z.y,b.x,b.y);
        append(path,line.slice(j+1));
    }

    function prepare(r,sk,input,item,segIndex,worldWidth) {
        if (item?.geom!=='line' || !input.city.workSite) return;
        const {originX,originY,metresX,metresY}=input.frame;
        const wrap=d=>d-Math.round(d/worldWidth)*worldWidth;
        const work=input.city.workSite, style=item.style;
        const origin={x:wrap(work.x-originX)*metresX,y:(work.y-originY)*metresY};
        const segments=[];
        item.segs.forEach((seg,index)=>{
            const pts=seg.pts, line=[];
            // 逐边展开经度。相邻顶点即使跨越日界线，仍沿世界上的短弧连接。
            let x=0;
            for (let k=0;k+1<pts.length;k+=2) {
                x+=wrap(pts[k]-originX-x);
                const p={x:x*metresX,y:(pts[k+1]-originY)*metresY};
                const prev=line.at(-1);
                if (prev && dist(prev,p)<.01) continue;
                p.s=prev?prev.s+dist(prev,p):0;
                line.push(p);
            }
            if (line.length<2) return;
            const path=new Path2D();
            stitch(path,line,index===segIndex?localAxis(sk,style):[],origin,sk.half);
            segments.push({path,now:seg.now});
        });
        r.workRoute={segments,style,width:sk.siteGeo?.lock?.width};
    }

    function draw(c,r,cam,px) {
        if (!r.workRoute) return;
        const {segments,style,width}=r.workRoute;
        c.save();
        c.lineJoin='round';
        c.lineCap='butt';
        const opacity=c.globalAlpha;
        for (const {path,now} of segments) {
            const ruined=now==='ruin' || now==='abandoned';
            c.globalAlpha=opacity*(ruined?.59:now==='decay'?.82:1);
            const stroke=(color,w,dashes=[])=>{
                c.strokeStyle=color;
                c.lineWidth=w;
                c.setLineDash(dashes);
                c.stroke(path);
            };
            if (style==='canal') {
                const span=Math.max(width || 78,px*2.25);
                stroke('#967c57',span+Math.max(19,px*1.9));
                stroke('#e6d5ae',span+Math.max(15,px*1.15));
                stroke('#50798c',span);
                stroke(ruined?'#93a294':'#72a1b7',span-Math.max(5,.7*px));
            } else if (style==='levee' || style==='seawall') {
                const w=Math.max(15,px*1.7);
                stroke('#74644e',w+Math.max(4,px));
                stroke('#c4ae88',w);
                stroke('#f0deb1',w*.5);
            } else if (style==='wall' || style==='beacon' || style==='coastdef') {
                const wall=style==='wall';
                const w=Math.max(wall?10:5,px*(wall?1.6:1));
                stroke('#69523f',w+Math.max(4,px));
                stroke(wall?'#cdb895':'#ddc6a0',w);
                const size=Math.max(wall?24:20,px*3.7);
                const interval=Math.max(wall?430:style==='beacon'?285:780,size*4);
                stroke('#594031',size,[size,interval-size]);
                stroke('#d5b894',size*.58,[size*.58,interval-size*.58]);
            } else {
                const rail=style==='rail', plank=style==='plank';
                const w=Math.max(rail?8:plank?6:18,px*1.65);
                stroke('#856d4d',w+Math.max(3,px));
                stroke(rail?'#62594e':plank?'#ccaa77':'#f0dfbd',w);
                if (cam.s>.16) {
                    if (plank || rail) stroke('#775c45',w*1.23,[1.8,5.2]);
                    else stroke('#b59a72',1.2,[8,6]);
                }
            }
        }
        c.restore();
    }
    G.RegionWorks={prepare,draw};
})(window);
