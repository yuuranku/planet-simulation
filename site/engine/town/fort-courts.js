// 关城按通街分院。独立堡的配屋也使用相同的当地屋顶、进深和间距。
(function (G) {
  "use strict";
  const {min,max,hypot,ceil,round,abs} = Math;

  function frontage({p,site,fort,blocks,g,clear,insert,narrowPass}) {
    const pass = fort.passPlan, gates = fort.gates;
    let count = 0;
    // 沿实测街道作垂线。任一边与道路、已建院或坡岸冲突，都先减少进深再缩短面宽。
    function place(a,b,side,offset,outside) {
      const dx=b[0]-a[0],dy=b[1]-a[1],length=hypot(dx,dy);
      if(length<9)return false;
      const ux=dx/length,uy=dy/length,nx=-uy*side,ny=ux*side;
      const at=(u,v)=>[a[0]+ux*u+nx*v,a[1]+uy*u+ny*v];
      const maxW=min(length-2, outside ? 29:39);
      for(const width of [maxW,maxW*.76,maxW*.52]) {
        if(width<7)break;
        const l=(length-width)/2, r=length-l;
        for(const depth of [27,20,15,11,8,6,4.7]) {
          if(depth>width*1.42 || outside && depth>20)continue;
          const u=side>0?l:r,v=side>0?r:l;
          const q=[...at(u,offset),...at(v,offset),...at(v,offset+depth),...at(u,offset+depth)];
          if(!clear(q,outside))continue;
          const roles=["barracks","yamen","warehouse","stable","granary","kitchen"];
          const role=outside ? "caravanserai" : narrowPass && count>=roles.length ? "barracks" : roles[count%roles.length];
          insert(q,role,outside);
          if(!outside)count++;
          return true;
        }
      }
      return false;
    }
    if(narrowPass) {
      // 随山势筑成的关堡未必有完整街坊，沿实际道路分院，先排通行主街，再用支巷余地。
      const lanes=[];
      for(let e=0;e<g.ea.length;e++) {
        if(!g.alive[e] || g.ebridge[e])continue;
        const a=g.ea[e],b=g.eb[e],x=g.x[a],y=g.y[a],dx=g.x[b]-x,dy=g.y[b]-y;
        const length=hypot(dx,dy);
        if(length<9 || !fort.inside(x+dx/2,y+dy/2))continue;
        lanes.push({e,x,y,dx,dy,length});
      }
      lanes.sort((a,b)=>g.ecls[a.e]-g.ecls[b.e] || b.length-a.length);
      for(const {e,x,y,dx,dy,length} of lanes) {
        const n=max(1,round(length/21)),at=k=>[x+dx*k/n,y+dy*k/n];
        for(let k=0;k<n;k++)for(const side of [1,-1])place(at(k),at(k+1),side,g.ew[e]/2+1.25,false);
      }
      if(!pass)return;
    } else if(pass && (pass.compact || !blocks.some(b=>!b.village && fort.inside((b.bbox[0]+b.bbox[2])/2,(b.bbox[1]+b.bbox[3])/2)))) {
      const pts=pass.street;
      const order=pts.slice(1).map((_,i)=>i).sort((a,b)=>abs(a+1-pts.length/2)-abs(b+1-pts.length/2));
      for(const i of order) {
        const a=pts[i],b=pts[i+1],length=hypot(a[0]-b[0],a[1]-b[1]);
        const start=i===0?min(11,length*.27):0,end=i===pts.length-2?min(11,length*.27):0;
        const n=max(1,round((length-start-end)/30));
        const pAt=k=>{const t=(start+(length-start-end)*k/n)/length;return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];};
        for(let k=0;k<n;k++)for(const side of [1,-1])place(pAt(k),pAt(k+1),side,p.wArterial/2+1.25,false);
      }
    }
    // 驿院只沿已连通的门外引道落位。小哨所、撤防和废弃地点不再生出新驿院。
    if(p.garrison<170 || !pass && p.garrison<360)return;
    for(const gate of gates) {
      if(!gate.fixed || !Number.isFinite(gate.exitX))continue;
      const x=gate.x+gate.ox*gate.reach,y=gate.y+gate.oy*gate.reach;
      const node=g.nearestNode(x,y,3);
      if(node<0 || !g.degree(node))continue;
      const side=(p.seed&1)?-1:1;
      const a=[x,y],b=[gate.exitX,gate.exitY];
      for(const sign of [side,-side])if(place(a,b,sign,p.wArterial/2+2.2,true))break;
      if(p.capacity<950)break;
    }
  }

  function roadCourt(q,role,style) {
    const {roof,roofTone,tile,flat,subRect}=style;
    const w=hypot(q[2]-q[0],q[3]-q[1]),d=hypot(q[6]-q[0],q[7]-q[1]);
    const roofs=[],yards=[],walls=[];
    const yard=(l,r,t,b,kind,surface)=>yards.push({poly:subRect(q,l/w,r/w,t/d,b/d),kind,surface});
    const room=(l,r,t,b,kind,tone,h,use)=>{
      if(r-l<3 || b-t<3)return;
      const dx=r-l, dy=b-t;
      const nx=ceil(dx/min(office?22:16,dy*2.55)),ny=ceil(dy/min(16,dx*2.55));
      const px=(dx+.75)/nx,py=(dy+.75)/ny;
      for(let i=0;i<nx;i++)for(let j=0;j<ny;j++)roofs.push({
        poly:subRect(q,(l+i*px)/w,(l+(i+1)*px-.75)/w,(t+j*py)/d,(t+(j+1)*py-.75)/d),
        kind,tone,height:h,use,axis:px>py?0:1});
    };
    const office=role==="yamen", store=role==="warehouse" || role==="granary";
    const back=d-.65, front=max(.85,back-max(3.08,min(d*.59,office?9:7.6)));
    const h=office?4:store?2:3;
    yard(.18,w-.18,.16,d-.18,7);
    if(store && w>=15 && d>=12) {
      // 并排小仓让出一侧的卸货空地，长轴垂直于街道。
      const bay=min(7.2,w*.31),start=w*.085;
      for(let i=0;i<2;i++){
        const l=start+i*(bay+1.1);
        room(l,l+bay,4,back,tile,roofTone,2,role);
      }
      yard(start,w*.83,.45,3.85,5,"terrace");
      if(w-5.9>start+2*bay+2)room(w-5.9,w-.9,d*.48,back,flat?roof.flat:roof.shed,3,2,"storehouse");
      return {roofs,yards,walls};
    }
    if(office && d>=14 && w>=16) {
      const f=d*.54, inset=w*.12;
      room(inset,w-inset,f,back,flat?roof.flat:roof.hip,2,4,role);
      yard(inset,w-inset,1,f,5);
      yard(w*.35,w*.65,f-1.6,f,5,"steps");
      for(const l of [.7,w*.75])room(l,l+w*.21,1.2,f-1.3,tile,roofTone,2,"lodge");
      return {roofs,yards,walls};
    }
    room(.8,w-.8,front,back,office&&!flat?roof.hip:tile,office?2:roofTone,h,role);
    if(front>1)yard(w*.43,w*.57,.18,front,5,"walk");
    const side=min(w*.26,6.5);
    if(front>5.8 && side>=3.3) {
      room(.8,.8+side,1.4,front-1.2,flat?roof.flat:roof.shed,4,2,"storehouse");
      if(w>17 && front>8 && role==="caravanserai")room(w-.8-side,w-.8,2.1,front-1.2,tile,roofTone,2,"stable");
      else if(w>14 && role==="kitchen")yard(w-5.5,w-2,1.3,4.8,4,"well");
      else if(w>14)yard(w-5,w-1.2,1.3,front-1.1,6);
    }
    return {roofs,yards,walls};
  }

  // 长条用地分幢，中间留缝。关城里来自普通街坊的仓廊、驿舍也按同一尺度分段。
  function splitBays(roofs,subRect) {
    return roofs.flatMap(r=>{
      const q=r.poly;
      if(q.length!==8)return [r];
      const w=hypot(q[2]-q[0],q[3]-q[1]),d=hypot(q[6]-q[0],q[7]-q[1]);
      if(min(w,d)<=0)return [];
      const len=max(w,d), n=ceil(len/min(2.92*min(w,d),r.height>=4?38:26));
      if(n===1)return [r];
      const gap=min(2.4/len,.08,.36/n);
      return Array.from({length:n},(_,i)=>{
        const l=i*(1+gap)/n, h=(i+1)*(1+gap)/n-gap;
        return {...r,poly:w>d?subRect(q,l,h,0,1):subRect(q,0,1,l,h)};
      });
    });
  }

  // 在主院两翼寻找能独立成院的地块。
  function furnish(layout,b,F,style) {
    const {roof,tile,flat,roofTone,subRect,valid,blocked,distance,seed,abandoned}=style;
    const {W,D}=F, roofs=[], yards=layout.yards;
    const [gx,gy]=b.gatePoint, [ox,oy]=b.front;
    const entry=[gx-ox*b.gateDepth,gy-oy*b.gateDepth];
    const protectedGround=yards.filter(y=>y.kind===4);
    const access=q=>distance(q,gx,gy,...entry)>2.1;
    let covered=0;
    const vacant=(q,margin)=>access(q) && !roofs.some(r=>blocked(q,r.poly,margin)) &&
      !protectedGround.some(y=>blocked(q,y.poly,margin)) && valid(q);
    const build=(r,q)=>{
      if(!vacant(q,0))return;
      roofs.push({...r,poly:q});
      covered+=hypot(q[2]-q[0],q[3]-q[1])*hypot(q[6]-q[0],q[7]-q[1]);
    };
    const original=layout.roofs.slice().sort((x,y)=>y.height-x.height);
    for(const r of splitBays(original,subRect)) {
      const q=r.poly, w=hypot(q[2]-q[0],q[3]-q[1]),d=hypot(q[6]-q[0],q[7]-q[1]);
      if(min(w,d)>=2.2)build(r,q);
    }
    layout.roofs=roofs;
    // 街巷、内墙、土台、门洞和水池均需留空。大院的边缘可安排侧厅或小庭。
    const fixed=yards.filter(y=>y.kind!==7 || y.surface);
    const plots=[];
    const open=q=>vacant(q,.8) && !fixed.some(y=>blocked(q,y.poly,.55)) &&
      !layout.walls.some(line=>distance(q,...line)<.75) && !plots.some(p=>blocked(p,q,1.1));
    const side=seed&1?1:-1;
    const target=b.area*(b.capacity<120?.205:b.stronghold==="motte"?.265:.325);
    const cap=min(14,max(2,ceil(b.area/2450)));
    // 坐标在纵轴指向入口的局部院框中。中间预留一条通往正厅的长轴。
    const slots=[];
    for(const u of [.225,.125,.31,.055,.39])for(const v of [.21,.78,.50,.34,.64,.1,.9,.42,.58])
      for(const sign of [side,-side])slots.push([.5+(u-.5)*sign,v,sign]);
    for(const [w,d] of [[32,28],[24,21],[18,14],[13,11],[9.5,8],[7,6]]) {
      if(w>W*.46 || d>D*.6)continue;
      for(const [u,v,sign] of slots) {
        if(covered>=target || plots.length>=cap)break;
        if(abs(u-.5)*W-w/2<min(W*.056,5))continue;
        const q=F.RM(u,v,w,d);
        if(!open(q))continue;
        plots.push(q);
        const role=["stable","kitchen","storehouse","residence","chapel"][(plots.length-1+seed)%5];
        const rect=(l,r,t,h)=>sign>0?subRect(q,l,r,t,h):subRect(q,1-r,1-l,t,h);
        const house=(plot,kind,h,tone,use)=>{
          const w=hypot(plot[2]-plot[0],plot[3]-plot[1]),d=hypot(plot[6]-plot[0],plot[7]-plot[1]);
          if(min(w,d)>=2.65 && max(w,d)<2.98*min(w,d))
            build({kind,tone,height:h,use,axis:w>d?0:1},plot);
        };
        yards.push({poly:q,kind:7});
        if(w>=18) {
          house(rect(.06,.38,.08,.9),flat?roof.flat:roof.hip,3,roofTone,role);
          house(rect(.43,.93,.08,.39),tile,2,4,"storehouse");
          if(d>=20) {
            house(rect(.43,.72,.72,.93),flat?roof.flat:roof.shed,2,3,"lodge");
            yards.push({poly:rect(.79,.94,.72,.93),kind:6});
          }
          yards.push({poly:rect(.38,.99,.43,.66),kind:5});
        } else {
          house(rect(.055,.89,.075,.65),tile,2,roofTone,role);
          yards.push({poly:rect(.21,.91,.65,.93),kind:5});
        }
      }
    }
    // 院角的井台和菜圃既不占用主轴，也不截断房门前的路径。
    const extras=min(12,1+Math.floor(b.area/3200));
    let planted=0,well=!yards.some(y=>y.kind===4);
    for(const [u,v] of slots) {
      if(planted>=extras)break;
      const w=well?4.6:min(13,W*.145),d=well?w:min(8,D*.12);
      if(abs(u-.5)*W<w/2+2.6)continue;
      const q=F.RM(u,v,w,d);
      if(!open(q))continue;
      plots.push(q);
      if(well) {
        yards.push({poly:q,kind:5,surface:"terrace"},{poly:subRect(q,.18,.82,.18,.82),kind:4,surface:"well"});
        well=false;
      } else yards.push({poly:q,kind:6});
      planted++;
    }
    // 废弃记录只保留部分屋面，坍塌房舍留下原位基址。
    if(abandoned)layout.roofs=roofs.filter((r,i)=>{
      if(i===0 || (i*23+seed)%11<3)return true;
      yards.push({poly:r.poly,kind:7,surface:"foundation"});
      return false;
    });
    return layout;
  }
  // 环境院落在已经通过地形、墙体、道路净距检查的屋基内分隔，不向城外扩建。
  const environments={
    2:{material:"brick",title:"火原蓄水院",kind:"flat",tone:4,ground:"well"},
    3:{material:"rubble",title:"霜晶暖廊与粮窖",kind:"gable",tone:1,ground:"porch"},
    4:{material:"stone",title:"晶矿分拣场",kind:"shed",tone:5,ground:"terrace"},
    5:{material:"log",title:"灵林育苗院",kind:"hip",tone:2,ground:"garden"},
    6:{material:"rubble",title:"裂隙避险棚",kind:"hip",tone:4,ground:"terrace"},
    7:{material:"wood",title:"瘴泽净水房",kind:"gable",tone:3,ground:"well"},
    8:{material:"brickTimber",title:"禁魔驿粮库",kind:"gable",tone:0,ground:"porch"},
    9:{material:"stone",title:"雾岭晾粮廊",kind:"gable",tone:1,ground:"porch"},
    10:{material:"brick",title:"沙海井院",kind:"flat",tone:4,ground:"well"},
    11:{material:"wood",title:"春谷苗圃",kind:"hip",tone:2,ground:"garden"},
    12:{material:"rubble",title:"雷原避雨廊",kind:"gable",tone:5,ground:"porch"}
  };
  function adapt(blocks,env,labels,roof,subRect) {
    // 关城优先改造仓房，独立堡优先取侧院。保持主楼的轮廓和原有出入口。
    let best=null;
    for(const b of blocks) {
      if(!b.assembly || b.village || !b.stronghold && !b.fortCourt &&
         !["barracks","warehouse","granary","stable","caravanserai","kitchen"].includes(b.role))continue;
      for(const r of b.assembly.roofs) {
        const q=r.poly;
        if(q.length!==8)continue;
        const w=hypot(q[2]-q[0],q[3]-q[1]),d=hypot(q[6]-q[0],q[7]-q[1]);
        if(min(w,d)<2.6)continue;
        const side=["storehouse","kitchen","lodge","stable","warehouse","granary","residence","barracks"].includes(r.use);
        const score=(side?500:0)+(max(w,d)>8.5?200:0)+min(w*d,180)-r.height*8;
        if(!best || score>best.score)best={r,b,q,w,d,score,side};
      }
    }
    if(!best)return;
    const {r,b,q,w,d,side}=best;
    const rect=(l,h,t=0,z=1)=>w>=d?subRect(q,l,h,t,z):subRect(q,t,z,l,h);
    const yard=(poly,kind,surface)=>b.assembly.yards.push({poly,kind,surface});
    // 大屋基让出短边的一段。寒地加低檐暖廊，缺水地区挖井，林地留苗圃。
    if(max(w,d)>=8.5 && min(w,d)>=3.8 && min(w,d)<=16 && (side || r.height<=4)) {
      const f=min(.41,5/max(w,d));
      r.poly=rect(f,1);
      if(env.ground==="porch") {
        const edge=max(.08,.5-1.1*f*max(w,d)/min(w,d));
        b.assembly.roofs.push({poly:rect(0,f-.024,edge,1-edge),height:2,tone:3,kind:roof.shed,use:"lodge",axis:w>=d?1:0});
      } else {
        yard(rect(0,f),5,"terrace");
        if(env.ground==="well")yard(rect(.12*f,.78*f,.26,.74),4,"well");
        if(env.ground==="garden")yard(rect(.06*f,.88*f,.08,.92),6);
      }
    }
    r.use="environment-court";
    r.kind=roof[env.kind];
    r.tone=env.tone;
    const x=(r.poly[0]+r.poly[2]+r.poly[4]+r.poly[6])/4;
    const y=(r.poly[1]+r.poly[3]+r.poly[5]+r.poly[7])/4;
    labels.unshift({kind:"landmark",text:env.title,x,y,municipal:true,signature:true});
  }
  G.TownFortCourts={frontage,roadCourt,splitBays,furnish,environments,adapt};
})(self);
