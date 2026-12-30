// 城市公共建筑。预制件使用米制原尺寸，具体院落在城图生成阶段决定。
(function(G) {
  "use strict";
  // 每个构件包含占地和 TownPrefabKit 的装配指令。只有地坪、围墙和道路现场放线。
  const hall=(w,d,h,main=false,glazed=false)=>[w,d,(x,y)=>["hall",x-w/2,y-d/2,w,d,
    {h,doubleEave:main,isHall:main,glazed}]];
  const circle=(type,r,opts)=>[2*r,2*r,(x,y)=>[type,x,y,r,opts]];
  const modules={
    throne:hall(28,13,13,true,true), audience:hall(20,10,10,true,true), shrine:hall(14,8,8,true),
    chapel:hall(10,6,6,true), archive:hall(10,6,6), wing:hall(7,16,7), gallery:hall(5,10,5),
    gate:[12,6,(x,y)=>["archGate",x,y,12,6,{}]], porch:[8,4,(x,y)=>["archGate",x,y,8,4,{}]],
    rotunda:circle("dome",11,{h:14,ribs:16,drum:true}), forum:circle("dome",7,{h:9,ribs:12,drum:true}),
    gazebo:circle("pavilion",4,{h:7}), kiosk:circle("pavilion",2.6,{h:6}),
    pagoda:circle("tower",7,{h:26,tiers:6,oct:true}), spire:circle("tower",4,{h:14,tiers:3,oct:true}),
    tower:circle("tower",5,{h:19,tiers:3}), tree:circle("treeRaw",2.35), cypress:circle("treeRaw",1.7),
    pond:[28,18,(x,y)=>["gardenPool",x-14,y-9,28,18,{style:"golden-stream",bridges:1}]],
    pool:[14,8,(x,y)=>["gardenPool",x-7,y-4,14,8,{style:"mirror"}]],
    well:[8,6,(x,y)=>["gardenPool",x-4,y-3,8,6,{style:"mirror"}]],
    stationHall:hall(26,9,8,true), ticketOffice:hall(10,7,6), depot:hall(19,8,6),
    shed:hall(12,7,5), clock:circle("tower",3.5,{h:11,tiers:2,oct:true}),
    lodge:hall(8,14,7), storey:hall(9,9,11,true), house:hall(7,7,7)
  };
  // 每行分别选择建筑谱系、主材、院落组织、正厅、入口、侧翼和站房。
  const traditions={
    east:          ["east","auto","axis","throne","paifang","wing","tileStop"],
    jiangnan:      ["east","auto","water","riverHall","moonGate","coveredWalk","canopyStop"],
    shancheng:     ["east","redstone","terraces","ridgeHall","tileGate","gallery","tileStop"],
    japanese:      ["east","auto","veranda","shinden","tileGate","coveredWalk","canopyStop"],
    korean:        ["east","glaze","axis","audience","tileGate","library","tileStop"],
    west:          ["west","auto","close","guild","gate","belfry","stationHall"],
    mediterranean: ["west","marble","forum","basilica","gate","portico","arcadeStop"],
    slavic:        ["west","bronze","close","onionHall","timberGate","chapel","timberStop"],
    celtic:        ["west","stone","hearth","greatHall","timberGate","roundhouse","timberStop"],
    boreal:        ["west","auto","hearth","longhouse","timberGate","logStore","timberStop"],
    fjord:         ["west","redstone","hearth","greatHall","timberGate","logStore","timberStop"],
    arctic:        ["west","stone","hearth","turfHall","timberGate","roundhouse","timberStop"],
    steppe:        ["mideast","mudbrick","camp","greatTent","timberGate","tent","timberStop"],
    iranian:       ["mideast","glaze","garden","diwan","iwan","windTower","arcadeStop"],
    mideast:       ["mideast","auto","court","vault","iwan","arcade","flatStop"],
    southasian:    ["mideast","redstone","steps","mandapa","gateTower","chhatri","arcadeStop"],
    swahili:       ["mideast","marble","court","coralHall","stoneGate","arcade","flatStop"],
    archipelago:   ["east","redstone","water","pileHall","timberGate","logStore","canopyStop"],
    sylvan:        ["east","bronze","grove","treeHall","moonGate","gazebo","canopyStop"],
    astral:        ["west","glaze","stars","observatory","starGate","needle","arcadeStop"],
    dwarven:       ["west","stone","terraces","stoneHall","stoneGate","bastion","flatStop"]
  };
  const gateType=style=>[12,6,(x,y)=>["archGate",x,y,12,6,{style}]];
  const group=(w,d,run)=>[w,d,(x,y)=>run(x,y)];
  const portico=(x,y)=>["colonnade",x-8,y,x+8,y,6,.82];
  const roof=(x,y,w,d,h,opts={})=>["hall",x-w/2,y-d/2,w,d,{h,...opts}];
  const plinth=(x,y,w,d)=>["terrace",x-w/2,y-d/2,w,d,{steps:2,h:1.6}];
  const cupola=(x,y,r)=>["dome",x,y,r,{h:r*1.35,ribs:10,drum:true}];
  Object.assign(modules,{
    mageSpire:circle("tower",6,{h:34,tiers:7,beacon:true,oct:true}),
    wardTower:circle("tower",5,{h:21,tiers:3,beacon:true,oct:true}),
    windShrine:circle("stoneCircle",7,{kind:"altar"}),
    lensCourt:circle("stoneCircle",8,{kind:"observatory"}),
    arcaneHall:group(21,13,(x,y)=>[plinth(x,y,21,13),roof(x,y-2,20,8,9),cupola(x,y-2,4.3),portico(x,y+4.5)]),
    kiln:group(11,10,(x,y)=>[plinth(x,y,11,10),roof(x-2.5,y,6,9,5),["tower",x+2.8,y,2.3,{h:9,tiers:2,beacon:true}]]),
    distillery:group(12,10,(x,y)=>[plinth(x,y,12,10),cupola(x-2.2,y,3.6),cupola(x+3.5,y,2.1)]),
    // 朝向为正 y。廊、门、台基可以独立安装，主殿组合保留真实开间。
    paifang:gateType("paifang"),iwan:gateType("iwan"),stoneGate:gateType("triumphal"),
    tileGate:group(14,7,(x,y)=>[roof(x,y,14,6,6,{doubleEave:true}),["colonnade",x-5,y+3,x+5,y+3,2,.75]]),
    timberGate:group(10,5,(x,y)=>[roof(x-3.5,y,3,5,4),roof(x+3.5,y,3,5,4)]),
    moonGate:group(11,5,(x,y)=>[roof(x,y,11,4,5),["archGate",x,y+.5,7,3,{style:"paifang"}]]),
    starGate:group(13,6,(x,y)=>[["monolith",x-5,y,1.4,9],["monolith",x+5,y,1.4,9]]),
    gateTower:group(12,8,(x,y)=>[plinth(x,y,12,8),roof(x,y,10,6,7),roof(x,y,7,4,9,{glazed:true})]),
    shinden:group(28,15,(x,y)=>[plinth(x,y,28,15),roof(x,y-1,24,10,9,{doubleEave:true}),["colonnade",x-11,y+5,x+11,y+5,8,.72]]),
    ridgeHall:group(19,14,(x,y)=>[plinth(x,y,19,14),roof(x,y-2,16,8,9),["stair",x-4,y+2,8,5]]),
    riverHall:group(23,12,(x,y)=>[roof(x-5,y-1,12,9,7),roof(x+6,y+1,9,7,5),portico(x,y+5)]),
    library:hall(7,12,6),coveredWalk:group(5,17,(x,y)=>[roof(x,y,4,17,4),["colonnade",x-2,y-7,x-2,y+7,5,.45]]),
    guild:group(25,14,(x,y)=>[roof(x-3,y,18,12,10),["tower",x+8,y,4,{h:16,tiers:2}]]),
    basilica:group(26,17,(x,y)=>[plinth(x,y,26,17),roof(x,y-2,23,10,9),portico(x,y+5.7)]),
    belfry:circle("pavilion",4.5,{style:"west-belfry",h:14}),
    portico:group(5,17,(x,y)=>[plinth(x,y,5,17),["colonnade",x,y-7,x,y+7,6,.92]]),
    onionHall:group(22,14,(x,y)=>[roof(x,y,22,12,9),cupola(x,y,5.6),cupola(x-8,y,2.5),cupola(x+8,y,2.5)]),
    longhouse:hall(25,9,7),greatHall:group(27,13,(x,y)=>[roof(x,y,25,9,7),roof(x,y,7,13,8)]),
    logStore:hall(7,11,4),turfHall:group(19,11,(x,y)=>[plinth(x,y,19,11),roof(x,y,15,8,4)]),
    roundhouse:circle("dome",4,{h:3,ribs:7}),greatTent:circle("dome",8,{h:6,ribs:16}),tent:circle("dome",4.5,{h:4,ribs:12}),
    diwan:group(26,16,(x,y)=>[roof(x,y-1,26,13,7,{style:"flat"}),cupola(x,y-1,6),["archGate",x,y+5,12,5,{style:"iwan"}]]),
    vault:group(22,16,(x,y)=>[plinth(x,y,22,16),cupola(x-7,y,3),cupola(x+7,y,3),cupola(x,y,6)]),
    windTower:group(7,8,(x,y)=>[roof(x,y,7,8,12,{style:"flat"}),roof(x,y,3.5,4,13,{style:"flat"})]),
    arcade:group(6,16,(x,y)=>[roof(x,y,6,16,5,{style:"flat"}),["colonnade",x-2.5,y-7,x-2.5,y+7,5,.65]]),
    mandapa:group(22,17,(x,y)=>[plinth(x,y,22,17),roof(x,y,16,12,7),cupola(x,y,5),portico(x,y+7)]),
    chhatri:circle("pavilion",4,{style:"east-oct",h:8}),
    coralHall:group(22,12,(x,y)=>[roof(x,y-1,22,10,7,{style:"flat"}),portico(x,y+4.9)]),
    pileHall:group(20,14,(x,y)=>[["colonnade",x-9,y+5,x+9,y+5,7,.75],roof(x,y-1,20,10,7)]),
    treeHall:group(22,12,(x,y)=>[["pavilion",x-6,y,5,{style:"east-oct"}],["pavilion",x+6,y,5,{style:"east-oct"}],roof(x,y,6,4,3)]),
    observatory:group(22,18,(x,y)=>[plinth(x,y,22,18),["dome",x,y,8,{h:14,ribs:8,drum:true}],["monolith",x,y,1.8,9]]),
    needle:circle("tower",3,{h:13,tiers:4,oct:true}),stoneHall:group(26,16,(x,y)=>[plinth(x,y,26,16),plinth(x,y-1,21,12),roof(x,y-2,16,8,10,{style:"flat"})]),
    bastion:circle("tower",4,{h:9,tiers:2,oct:true}),
    tileStop:group(28,10,(x,y)=>[roof(x,y,28,8,7,{doubleEave:true}),roof(x,y,11,10,9,{glazed:true})]),
    arcadeStop:group(24,10,(x,y)=>[roof(x,y-1,24,7,7),portico(x,y+4)]),
    timberStop:group(24,9,(x,y)=>[roof(x,y,24,7,6),roof(x-6,y,7,9,8)]),
    canopyStop:group(26,9,(x,y)=>[roof(x-6,y,14,8,6),roof(x+7,y,11,6,4)]),
    flatStop:group(24,10,(x,y)=>[roof(x,y,24,10,7,{style:"flat"}),cupola(x,y,4)]),
    // 整组按米占地，坐标原点在组心，前方为 +y。侧院和工程用同一套构件。
    bellCourt:group(18,16,(x,y)=>[plinth(x,y,18,16),roof(x-4,y-2,8,10,7),["tower",x+4,y-2,2.9,{h:15,tiers:3}],portico(x,y+6)]),
    scriptorium:group(20,14,(x,y)=>[roof(x,y-4,20,6,7),roof(x-7,y+3,6,7,5),roof(x+7,y+3,6,7,5)]),
    shadeCourt:group(21,16,(x,y)=>[roof(x-8,y,5,16,5),roof(x+8,y,5,16,5),["gardenPool",x-3,y-6,6,9,{style:"mirror"}]]),
    twinVault:group(22,12,(x,y)=>[plinth(x,y,22,12),cupola(x-5.5,y,4.6),cupola(x+5.5,y,4.6)]),
    springHall:group(18,18,(x,y)=>[roof(x,y-5,18,8,6,{doubleEave:true}),["gardenPool",x-5,y+1,10,6,{style:"mirror"}]]),
    vowStones:group(16,12,(x,y)=>[plinth(x,y,16,12),...[-5,0,5].map(dx=>["monolith",x+dx,y,1.6,dx?5:9,"stone"])]),
    pierStore:group(24,14,(x,y)=>[roof(x-6,y-1,11,11,6),roof(x+6,y-3,10,7,4),["colonnade",x+2,y+4,x+10,y+4,4,.64]]),
    watchLodge:group(19,14,(x,y)=>[roof(x-4,y,10,13,5),["tower",x+5.5,y,3.1,{tiers:2,h:11}]]),
    pumpHall:group(22,12,(x,y)=>[roof(x-4,y,14,11,7),cupola(x+7,y,3.6)]),
    twinShed:group(21,10,(x,y)=>[roof(x-5.5,y,9,10,5),roof(x+5.5,y,9,10,5)]),
    relayCourt:group(20,15,(x,y)=>[roof(x-6,y,7,15,6),roof(x+5,y-4,9,7,6),["pavilion",x+5,y+4,2.2,{h:5}]]),
    scaleHouse:group(16,12,(x,y)=>[plinth(x,y,16,12),roof(x,y-2,14,7,5),["colonnade",x-6,y+4,x+6,y+4,4,.65]]),
    // 小城保留本地建筑做法。小堂、穹顶庙和木屋有自己的开间。
    smallCourt:group(12,8,(x,y)=>[roof(x,y-1,12,6,5,{doubleEave:true}),["colonnade",x-5,y+2.6,x+5,y+2.6,4,.48]]),
    smallVault:group(10,9,(x,y)=>[roof(x,y,10,9,5,{style:"flat"}),cupola(x,y,3.4)]),
    timberHut:group(12,7,(x,y)=>[roof(x,y-1,12,5,4),roof(x,y+1.6,5,3.8,5)]),
    dais:group(11,9,(x,y)=>[plinth(x,y,11,9),roof(x,y-1,7,5.5,6,{style:"flat"})]),
    smallTent:circle("dome",4.5,{h:4,ribs:14}),
    roundChapel:group(11,9,(x,y)=>[plinth(x,y,11,9),cupola(x,y,3.8)]),
    // 水岸院落。成组柱廊、分隔水庭、装卸台和铺棚可以独立摆放。
    lotusCourt:group(26,18,(x,y)=>[["gardenPool",x-13,y-9,26,18,{style:"chahar-bagh"}]]),
    waterGallery:group(6,24,(x,y)=>[roof(x,y,4.5,24,4),["colonnade",x-2.5,y-10,x-2.5,y+10,7,.48]]),
    waterStair:group(12,10,(x,y)=>[plinth(x,y,12,10),["stair",x-5,y-3,10,7,false]]),
    marketAwning:group(13,7,(x,y)=>[roof(x-3.5,y,6,6,4),roof(x+3.5,y,6,6,4),["colonnade",x-6,y+3,x+6,y+3,4,.42]]),
    weighHouse:group(11,11,(x,y)=>[plinth(x,y,11,11),roof(x,y-1,9,7,6),["colonnade",x-4,y+4,x+4,y+4,3,.52]]),
    landing:group(9,15,(x,y)=>[plinth(x,y,9,15),roof(x,y-2,8,9,5),["stair",x-3,y+3,6,4,false]]),
    countingRoom:group(9,14,(x,y)=>[roof(x,y-2,9,9,6),roof(x+2,y+4,5,6,5)]),
    cargoBay:group(16,9,(x,y)=>[plinth(x,y,16,9),roof(x-3.5,y,9,8,5),roof(x+4.5,y-2,6,4,3)])
  });
  function recipe(id,x,y) {
    const draw=modules[id][2](x,y);
    return Array.isArray(draw[0])?draw:[draw];
  }
  function assemble(b, fitsTree, tradition, seed) {
    const [culture,mat,layout,principal,entrance,sideBuilding,stop]=traditions[tradition];
    const kind=b.wonderQuarter,{x,y,angle,w,d,entry}=b.courtFrame;
    const ops=[],parts=[],surface=[],green=[],kept=[];
    const choice=((seed ^ Math.imul(b.id+1,0x9e3779b1))>>>0)%3;
    const emit=(list,type,...args)=>list.push({type,args});
    const ca=Math.cos(angle),sa=Math.sin(angle);
    const point=(u,v)=>[x+ca*u-sa*v,y+sa*u+ca*v];
    // 先检验真实地块，再检验各构件之间的间距。入口中线始终留给步行。
    function place(id,u,v,outer=false) {
      const [width,depth]=modules[id],a=width/2,h=depth/2;
      if(!outer && (Math.abs(u)+a>w-.35 || Math.abs(v)+h>d-.35))return false;
      if(parts.some(p=>Math.abs(p.u-u)<(p.width+width)/2+.95 && Math.abs(p.v-v)<(p.depth+depth)/2+.95))return false;
      parts.push({id,u,v,width,depth});
      for(const [type,...args] of recipe(id,u,v))emit(type==="treeRaw"?green:ops,type,...args);
      return true;
    }
    function pair(id,u,v) {for(const side of [-1,1])place(id,side*u,v);}
    const ground=(a,b,width,depth,steps=1)=>emit(surface,"terrace",a-width/2,b-depth/2,width,depth,{h:.8,steps,paving:true});
    const path=(points,width=3)=>emit(surface,"road",points,width,"paved",false);
    const stairs=(u,v,width)=>emit(surface,"stair",u-width/2,v,width,3,false);
    const large=w>=21 && d>=21;
    const gate=()=>place(entrance,0,d-modules[entrance][1]/2-1) || place("porch",0,d-3);
    const wings=()=>pair(sideBuilding,w-modules[sideBuilding][0]/2-1.5,0);
    const smallHall=({camp:"smallTent",garden:"smallVault",court:"smallVault",hearth:"timberHut",
      stars:"roundChapel",steps:"dais",terraces:"dais",grove:"gazebo",forum:"roundChapel"})[layout]
      || (culture==="east"?"smallCourt":"chapel");
    function mainHall(){
      for(const id of [principal,smallHall]){
        const [a,h]=modules[id],v=-d+h/2+2;
        if(!place(id,0,v))continue;
        ground(0,v,a+2,h+2,2);stairs(0,v+h/2+1,Math.min(a*.5,10));
        return;
      }
    }
    // 入口和主厅之间的路线要连续。廊院、水院、台地和营帐各按自己的通行方式组织。
    function palace() {
      const rear=-d+2, front=d-4;
      const fence=(pts,width=1.4)=>emit(surface,"wallSegSolid",pts,width);
      const walk=(x0,y0,x1,y1)=>path([x0,y0,x1,y1],2.1);
      if(!large){
        mainHall();gate();if(w>=15)wings();path([0,entry,0,rear+8],2.8);return;
      }
      if(layout==="camp" || layout==="grove" || layout==="hearth"){
        const grove=layout==="grove", camp=layout==="camp";
        const y0=camp?-4:-8;
        if(!place(principal,0,y0))mainHall();
        const ring=[];
        for(let k=0;k<=20;k++) {
          const a=k*Math.PI/10;
          ring.push(Math.sin(a)*16,Math.cos(a)*16-2);
        }
        if(camp || grove)path(ring,2);
        path([0,entry,0,y0+3],3.4);
        if(camp){
          for(let k=1;k<8;k++){
            const a=k*Math.PI/4;
            place("tent",21*Math.sin(a),21*Math.cos(a)-2);
          }
          pair("logStore",w-5,d-7);gate();
        }else{
          place(sideBuilding,-w+6,5);place(sideBuilding,w-6,-d+8);
          place("archive",w-8,10);place("roundhouse",-w+9,-d+6);
          walk(-w+8,5,w-8,5);
          if(grove)for(let i=0;i<10;i++)place("tree",11*Math.cos(i*1.8),11*Math.sin(i*1.8)-2);
          else {fence([-w,d-1,-w,rear,w,rear,w,0]);gate();}
        }
        return;
      }
      if(layout==="close" || layout==="forum"){
        // 市民街市围绕铺石场。钟楼一侧与主街相接，廊柱沿场边逐跨拼接。
        const west=layout==="close",u=west?-6:0,v=rear+10;
        ground(0,2,2*w-2,2*d-6);
        place(principal,u,v);stairs(u,v+8,10);gate();
        path([0,entry,0,7,u,1,u,v+8],4);
        for(let j=0;j<2;j++)place("portico",-w+4,-4+j*18);
        if(west) {
          place(sideBuilding,w-7,rear+8);place("wing",w-5,4);
          place("archive",w-8,front-2);place("lodge",-w+12,front-5);
          ground(6,6,12,12,2);place("well",6,6);
        }else{
          for(let j=0;j<2;j++)place("portico",w-4,-4+j*18);
          pair("archive",w-10,front-2);
          emit(ops,"colonnade",-12,v+9,12,v+9,9,.8);
          place("kiosk",11,7);place("kiosk",-11,7);
        }
        return;
      }
      if(layout==="water"||layout==="veranda"){
        mainHall();gate();
        const v=rear+16;
        const walkX=w-5;
        path([0,entry,0,front-5,-walkX+3,front-5,-walkX+3,v,0,v],2.6);
        for(const sign of [-1,1]){
          const sx=sign*walkX;
          path([0,v,sx,v,sx,front-3,sign*6,front-3],2.5);
          place(sideBuilding,sx,v+8);
          place("archive",sign*(w-6),front-1);
        }
        if(!place("pond",0,6))place("pool",0,6);
        place("kiosk",w-6,front-10);
        pair("tree",w-6,rear+5);
        fence([7,d-1,w-1,d-1,w-1,rear,-w+1,rear,-w+1,d-1,-7,d-1]);
        return;
      }
      // 封闭式院落共用临街门洞，内院按主殿规模和朝向选择花园、天井、仪式庭或台阶。
      mainHall();gate();wings();
      fence([8,d-1,w-1,d-1,w-1,-d+1,-w+1,-d+1,-w+1,d-1,-8,d-1]);
      const end=rear+modules[principal][1]+1;
      if(layout==="garden" || layout==="court"){
        const wide=layout==="garden";
        if(wide){
          emit(surface,"gardenPool",-13,-7,26,24,{style:"chahar-bagh"});
          pair("windTower",w-6,d-7);
        }else{
          ground(0,4,22,25,1);place("pool",0,3);
          pair("arcade",w-5,d-10);
          for(const u of [-10,10])emit(ops,"colonnade",u,-8,u,16,7,.68);
        }
        const edge=wide?14:9;
        for(const sign of [-1,1])path([0,entry,0,front-3,sign*edge,front-3,sign*edge,end,0,end],2.25);
        return;
      }
      if(layout==="stars"){
        const ring=[];
        for(let i=0;i<=16;i++)ring.push(12*Math.sin(i*Math.PI/8),12*Math.cos(i*Math.PI/8)+4);
        path(ring,3);path([0,entry,0,end],3.4);
        pair("needle",w-6,d-7);pair("kiosk",w-6,-d+7);
        ground(0,4,13,13,3);emit(ops,"stoneCircle",0,4,4,{stones:8,kind:"observatory"});
      }else if(layout==="terraces"||layout==="steps"){
        ground(0,5,26,20,3);ground(0,1,21,13,2);
        path([0,entry,0,end],5);stairs(0,14,14);stairs(0,7,10);stairs(0,-5,8);
        pair(layout==="steps"?"chhatri":"bastion",w-6,d-7);
        if(layout==="steps")pair("well",8,2);
      }else{
        ground(0,2,Math.min(29,2*w-11),Math.max(15,front-end-4));
        path([0,entry,0,end],4);
        for(const sign of [-1,1]){
          walk(0,2,sign*(w-6),2);
          emit(ops,"colonnade",sign*(w-10),-6,sign*(w-10),10,6,.72);
        }
        place("tileGate",0,front-11);
        fence([-w+1,front-11,-7,front-11]);fence([7,front-11,w-1,front-11]);
        pair("archive",w-7,front-3);
      }
    }
    function oldCapital(){
      // 院界和铺道来自现役宫城的分院结果。只留下部分屋盖、柱础和断续的墙基。
      const {rooms,paths,years=0}=b.remains;
      const decay=1-Math.exp(-years/720);
      let seed=(b.id*2654435761+Math.round(w*71+d*13))>>>0;
      const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
      const remnant=(x,y,dx,dy,len,thick)=>{
        let s=0;
        while(s<len-4){
          const end=Math.min(len,s+(11+random()*(thick>3?64:30))*(1-.7*decay));
          emit(ops,"wallPolyline",[x+s*dx,y+s*dy,x+end*dx,y+end*dy],thick,{register:false});
          s=end+3+random()*(thick>3?14:9)+decay*15;
        }
      };
      const a=w-3,z=d-3;
      for(const sign of [-1,1]){
        remnant(sign*a,-z,0,1,z*2,4.5);
        remnant(sign*10,z,sign,0,a-10,4.5);
        ground(sign*(a-2),z-2,9,9,2);
        ground(sign*(a-2),-z+2,9,9,2);
      }
      remnant(-a,-z,1,0,2*a,4.5);
      for(const p of paths){
        const xs=p.filter((_,i)=>!(i%2)),ys=p.filter((_,i)=>i%2);
        const l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),h=Math.max(...ys);
        if(r-l>h-t)path([l,(t+h)/2,r,(t+h)/2],h-t);
        else {
          path([(l+r)/2,t,(l+r)/2,h],r-l);
          if(b.remains.terraces && h-t>17)stairs((l+r)/2,(h+t)/2,r-l);
        }
      }
      path([0,entry,0,d-13],7);
      place(entrance,0,d-5);
      let shrine=false,lake=false;
      for(const room of rooms){
        const {box:[l,t,r,h],use,entry:[ex,ey]}=room;
        const cx=(l+r)/2,cy=(t+h)/2,rw=r-l,rh=h-t;
        function put(id,u,v){
          const [a,b]=modules[id];
          return u-a/2>=l+.5 && u+a/2<=r-.5 && v-b/2>=t+.5 && v+b/2<=h-.5 && place(id,u,v);
        }
        function base(u,v,width,depth){
          ground(u,v,width,depth,2);
          const count=Math.max(3,Math.floor((width-4)/4));
          for(const sign of [-1,1])emit(ops,"colonnade",u-width/2+2,v+sign*(depth/2-1.7),u+width/2-2,v+sign*(depth/2-1.7),count,.74);
        }
        if(use==="palace"){
          const u=Math.min(54,rw-9),v=Math.min(28,rh*.47);
          ground(cx,cy,Math.min(89,rw-2),Math.min(76,rh-2));
          base(cx,t+v*.5+4,u,v);
          if(years<300)emit(ops,"hall",cx-u*.40,t+7,u*.80,v-6,{h:5});
          for(let i=0;i<8;i++) {
            const side=i%2?-1:1;
            const x=cx+side*(7+random()*Math.max(4,u*.39-8)),y=t+v+10+random()*Math.max(0,rh-v-21);
            emit(ops,"wallSegSolid",[x,y,x+side*(1+random()*4),y+random()*2-1],.55+random()*.9);
          }
          stairs(cx,t+v+4,Math.min(18,u*.5));
          path([ex,ey,cx,h-5,cx,t+v+7],6);
          for(const sign of [-1,1]){
            const x=cx+sign*(rw*.5-7);
            for(let y=t+13;y<h-9;y+=21)
              if(random()<.48)put("coveredWalk",x,y);
              else if(Math.abs(x-cx)>u/2+3 || y>t+v+11)base(x,y,6,15);
          }
          put(entrance,cx,h-5);
        }else if(use==="forecourt"){
          ground(cx,cy,rw-2,rh-2);
          path([ex,ey,cx,t],7);
          for(const s of [-1,1])emit(ops,"colonnade",cx+s*rw*.33,t+4,cx+s*rw*.33,h-4,Math.max(3,Math.round(rh/6)),1);
        }else if(use==="garden" && !lake){
          lake=put(layout==="garden" || layout==="steps"?"lotusCourt":"pond",cx,cy)||put("pool",cx,cy);
          put("gazebo",l+6,t+6);put("kiosk",r-6,h-5);
          path([ex,ey,ex,t+3,r-4,t+3,r-4,h-4],2);
        }else if(use==="office" && !shrine){
          const py=t+Math.max(9,Math.min(rh*.36,21));
          ground(cx,py,Math.min(34,rw-3),Math.min(19,rh-2),2);
          const at=ops.length;
          shrine=put(principal,cx,py)||put(smallHall,cx,py);
          kept.push(...ops.splice(at));
          path([ex,ey,cx,ey,cx,py+4],3);
          put(sideBuilding,l+6,h-11);put("archive",r-8,h-7);
        }else if(use==="residence" || use==="service" || use==="guard" || use==="office"){
          if(ey>t+1)remnant(l+2,t+2,1,0,rw-4,1.8);
          if(ex>l+1)remnant(l+2,t+2,0,1,rh-4,1.6);
          if(rw>=23 && rh>=16){
            const x=cx,y=t+Math.min(15,rh*.44);
            if(use==="residence" && rw>46 && random()>.36)put(principal,x,y);
            else if(random()<.42)put(use==="guard"?"logStore":"house",x,y);
            else base(x,y,Math.min(32,rw-8),Math.min(13,rh-6));
            if(rh>37)put(use==="service"?"shed":"archive",l+10,h-7);
            if(rh>54 && rw>34)put(sideBuilding,r-8,h-16);
          }
        }
        // 残墙边的树群与仍通行的御道、建筑基址分别留距。
        if(use==="palace" || use==="forecourt")continue;
        for(let i=0;i<Math.min(52,rw*rh/118);i++){
          const x=l+3+random()*(rw-6),y=t+3+random()*(rh-6);
          if(Math.abs(x-ex)<3 || Math.abs(y-ey)<3 || (use!=="garden" && Math.abs(x-cx)<17 && y<t+24))continue;
          put(random()<.26?"cypress":"tree",x,y);
        }
      }
    }
    if(b.remains)oldCapital();
    else if(kind==="rail-station"){
      // 售票、站务、行包和货运分开布置，两个站台之间保留到发线。
      ground(0,0,111,43);
      ground(3,0,63,3.4);
      for(const side of [-1,1])ground(3,side*8,68,3.8);
      path([0,19,0,entry],5);
      place(stop,0,15.5);
      if(culture==="east"){
        pair("ticketOffice",22,15);
        place("kiosk",-37,15);
      }else{
        place("ticketOffice",-21,15);place(culture==="west"?"clock":"windTower",20,15);
      }
      if(choice===0){place("depot",12,-15);place("shed",-9,-14.5);place("shed",-24,-14.5);}
      else if(choice===1){place("twinShed",16,-15);place("depot",-13,-15);}
      else {place("shed",23,-15);place("depot",5,-15);place("cargoBay",-15,-15);}
      for(const u of [-46,-37,34,45])place("tree",u,16);
    }else{
      if(!["old-court","city-gleam","city-planned","old-garden","city-lake","city-reef","city-canal"].includes(kind)){
        ground(0,0,2*w-1,2*d-1);
        path([0,kind==="old-hall"?-d+8:0,0,entry],large?4.4:2.7);
      }
      switch(kind) {
        case "magic-tower": case "magic-cloud": case "magic-shrine": case "magic-ward":
        case "magic-veil": case "magic-mine": case "magic-college": case "magic-port":
        case "magic-forge": case "magic-alchemy": {
          const [main,wing]={
            "magic-tower":["mageSpire","library"], "magic-cloud":["lensCourt","needle"],
            "magic-shrine":["windShrine","chhatri"], "magic-ward":["wardTower","bastion"],
            "magic-college":[["arcaneHall","observatory","stoneHall","scriptorium"][b.college ?? 0],"library"], "magic-port":["wardTower","landing"],
            "magic-mine":["weighHouse","marketAwning"], "magic-veil":["shadeCourt","needle"],
            "magic-forge":["kiln","logStore"], "magic-alchemy":["distillery","well"]
          }[kind];
          const core=modules[main][0]<2*w-1 && modules[main][1]<2*d-1 ? main :
            kind==="magic-college"?"archive":kind==="magic-cloud"?"gazebo":kind==="magic-veil"?"well":"spire";
          const offset=-d+modules[core][1]/2+1;
          place(core,0,offset);
          // 盘面占院心，留门道直通街面。小院仅在屋前保留一块测风盘。
          const room=(d-offset-modules[core][1]/2-1.7)/2;
          const r=Math.min(room,large?6:3.7);
          if (r>1) {
            const v=offset+modules[core][1]/2+r+1;
            const feature=kind==="magic-mine" ? "crystalPit" : "windDial";
            parts.push({id:feature,u:0,v,width:r*2,depth:r*2});
            emit(ops,feature,0,v,r,b.windColor);
          }
          pair(wing,w-modules[wing][0]/2-1,0);
          if(kind==="magic-cloud"||kind==="magic-shrine") pair("needle",w-4,d-4);
          gate();
          break;
        }
        case "city-round": {
          // 议事厅的圆形鼓座保持正圆，柱列沿前场围合，入口接向主街。
          if(layout!=="close" && layout!=="forum") {
            mainHall();gate();wings();
            if(layout==="stars")pair("needle",10,d-7);
            else if(layout==="camp")pair("tent",8,4);
            else if(layout==="court"||layout==="garden")place("pool",0,6);
            else pair("cypress",6,5);
            break;
          }
          const great=w>=19&&d>=19,r=great?11:7,v=great?-5:-2;
          if(place(great?"rotunda":"forum",0,v)){
            stairs(0,v+r,Math.min(10,r));
            if(great)for(let k=0;k<24;k++){
              const a=(k+.5)*Math.PI/12;
              if(Math.sin(a)>.82)continue;
              const u=14.5*Math.cos(a),z=v+14.5*Math.sin(a);
              if(Math.abs(z)<d-1)emit(ops,"colonnade",u,z,u,z,1,.85);
            }
            if(great)pair(layout==="forum"?"portico":"wing",w-4.5,3);
            pair("gazebo",w-5,d-6);
          }else place("gazebo",0,-2);
          gate();break;
        }
        case "old-court": case "city-planned": case "city-gleam":
          palace();break;
        case "old-garden": {
          const courtyard=layout==="steps" || layout==="garden" || layout==="court";
          const timber=layout==="hearth" || layout==="grove" || layout==="camp";
          if(!place(courtyard?"lotusCourt":timber?"pool":"pond",0,-2) && !place("pool",0,-2))place("well",0,-2);
          const pavilion=timber?layout==="camp"?"tent":"roundhouse":courtyard?"chhatri":"gazebo";
          if(!place(pavilion,-w+5,d-5))place("kiosk",-w+3.3,d-3.3);
          path([0,entry,0,d-3,w-3,d-3,w-3,1],1.6);
          if(courtyard)pair("arcade",w-4,-3);
          else if(layout==="water" || layout==="veranda")place("coveredWalk",-w+4,-4);
          if(tradition!=="arctic")for(const u of [-w+2.4,w-2.4])for(let v=-d+2.5;v<d-4;v+=6)
            place(timber?"tree":"cypress",u,v);
          break;
        }
        case "old-hall": {
          const hallId=culture==="east"?"shrine":layout==="hearth"?"greatHall":principal;
          const chosen=place(hallId,0,-d+modules[hallId][1]/2+1.5)?hallId:smallHall;
          if(!parts.length)place(smallHall,0,-d+modules[smallHall][1]/2+1);
          stairs(0,-d+modules[chosen][1]+1.5,6);
          if(d>=15)gate();
          pair("gallery",w-3.6,3);pair("cypress",w-2.5,d-3);
          break;
        }
        case "city-temples":
          mainHall();place(culture==="east"?(d>=22?"pagoda":"spire"):culture==="west"?"belfry":"forum",0,3);
          pair(culture==="east"?"spire":sideBuilding,w-7,d-9);
          pair("gallery",w-4,-4);gate();break;
        case "city-mudtower":
          for(let j=0;j<3;j++)for(const side of [-1,1]){
            const v=-d+6+j*12;place(j===1?"tower":"storey",side*(w-6),v);
            if(j!==1)place("house",side*7,v+1);
          }
          place("shrine",0,-d+5);gate();break;
        case "city-cliff": case "city-peak":
          mainHall();pair("gazebo",w-6,3);
          if(d>15)stairs(0,d-7,10);
          break;
        case "city-under":
          for(let i=0;i<3;i++)stairs(0,-4+i*3,Math.min(14,w));
          place(d>=12?"gate":"porch",0,d>=12?-8:-d+3);pair("tower",w-6,3);break;
        case "city-floating":
          if(!place(layout==="stars"?"observatory":culture==="east"?"pagoda":"rotunda",0,-4))mainHall();
          pair(layout==="stars"?"needle":"gazebo",w-6,d-7);
          pair("kiosk",w-4,-d+5);gate();break;
        case "city-lake": {
          mainHall();gate();
          const pool=large && place(layout==="steps" || layout==="garden"?"lotusCourt":"pond",0,4);
          if(pool) {
            for(const side of [-1,1]){
              path([0,entry,0,16,side*16,16,side*16,-7,0,-7,0,-d+13],2.6);
              place("waterGallery",side*(w-5),1);
              place(sideBuilding,side*(w-6),-d+7);
              place(layout==="steps"?"chhatri":"kiosk",side*(w-7),d-7);
            }
            if(layout==="steps")place("waterStair",0,21);
          }else{
            path([0,entry,0,-d+7],3);
            wings();pair("kiosk",w-5,d-4);
          }
          break;
        }
        case "ice-hearth": case "ice-garden": case "ice-store": {
          const [hall,wing]=kind==="ice-hearth"?["wardTower","library"]:
            kind==="ice-store"?["pierStore","logStore"]:["forum","roundhouse"];
          const home=place(hall,0,-d+modules[hall][1]*.5+1);
          if(!home)place(kind==="ice-store"?"shed":"roundhouse",0,-d+5);
          path([0,entry,0,-d+6],3.6);
          for(const s of [-1,1]) {
            const edge=s*(w-modules[wing][0]/2-1);
            if(!place(wing,edge,-d+modules[wing][1]*.5+1))place("roundhouse",s*(w-5),0);
            place("coveredWalk",s*(w-4),d-10);
          }
          place("well",0,d-6);
          break;
        }
        case "deep-vault": case "deep-reef": case "deep-cistern":
        case "deep-pump": case "deep-seal": case "deep-beds": {
          const name={"deep-vault":"stoneHall","deep-reef":"coralHall","deep-cistern":"springHall",
            "deep-pump":"pumpHall","deep-seal":"observatory","deep-beds":"pileHall"}[kind];
          const size=modules[name];
          if(!place(name,0,-d+size[1]/2+1) && !place("forum",0,-d+8))place("roundhouse",0,-d+5);
          path([0,entry,0,-d+10],3.2);
          for(const sign of [-1,1]) {
            const x=sign*(w-5);
            if(kind==="deep-beds" || kind==="deep-cistern"){
              for(let i=d-5;i>-d+13;i-=8)place("well",x,i);
            } else {
              place(kind==="deep-vault"?"portico":"roundhouse",x,d-10);
              if(w>21)place("windTower",x,-d+6);
            }
          }
          break;
        }
        case "root-port":
        case "strait-port": {
          const root=kind==="root-port", head=root?"pierStore":"watchLodge";
          const home=place(head,0,-d+8) || place(root?"weighHouse":"spire",0,-d+6);
          if(!home)place("kiosk",0,-d+4);
          path([0,entry,0,-d+8],3.7);
          for(const sign of [-1,1]){
            const x=sign*(w-6);
            place(root?"logStore":"landing",x,1);
            place(root?"tree":"cypress",x,d-4);
            if(w>=24) place(root?"marketAwning":"countingRoom",sign*(w-9),-d+8);
          }
          break;
        }
        case "city-reef":
          ground(0,0,2*w-1,2*d-1);
          path([0,entry,0,-d+6],4);
          if(!place("weighHouse",0,-d+6.5))place("kiosk",0,-d+4);
          for(const side of [-1,1]) {
            place(side<0?"cargoBay":"shed",side*(w-9),-d+6);
            for(let v=-d+17;v<d-4;v+=11)place("marketAwning",side*Math.min(12,w-7),v);
            place(side<0?"landing":sideBuilding,side*(w-6),d-9);
          }
          break;
        case "city-canal":
          mainHall();gate();
          path([0,entry,0,-d+8],3.4);
          if(large) {
            path([-w+6,4,w-6,4],2.6);
            const bank=choice===1?-1:1;
            place("countingRoom",bank*(-w+6),1);place("landing",bank*(w-6),1);
            place(choice===2?"scaleHouse":"cargoBay",-w+10,d-7);place("archive",w-7,d-6);
            pair("cypress",9,10);pair("tree",9,-3);
          }else wings();
          break;
        case "oasis-inn":
          mainHall();pair("lodge",w-5,2);place("well",0,4);gate();break;
      }
      // 余地顺地块的折线补植，不将侧院和树列拉伸到整块地。
      const ring=b.poly;
      for(let i=0;i<ring.length && tradition!=="arctic";i+=2) {
        const j=(i+2)%ring.length,dx=ring[j]-ring[i],dy=ring[j+1]-ring[i+1],len=Math.hypot(dx,dy);
        for(let s=5+(b.id+i)%5;s<len-4;s+=layout==="grove"?6:layout==="camp"?17:10){
          const ax=ring[i]+(dx*s-dy*4)/len-x,ay=ring[i+1]+(dy*s+dx*4)/len-y;
          const u=ax*ca+ay*sa,v=-ax*sa+ay*ca;
          if(Math.abs(u)<w+2.8 && Math.abs(v)<d+2.8 || Math.abs(u)<5&&v>0)continue;
          const [wx,wy]=point(u,v);
          if(!fitsTree(ring,wx,wy,3))continue;
          place((i+s)%3?"tree":"cypress",u,v,true);
        }
      }
    }
    return {tradition,culture,mat,layout,parts,ops:[...surface,...ops,...green],kept};
  }
  G.TownCivicPrefabs={assemble,modules,traditions,recipe};
})(globalThis);
