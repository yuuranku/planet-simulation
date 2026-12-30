/* 树腔内的城镇平面。道路、宅地、桥和地名都使用相同的米制坐标。 */
(function(G) {
    'use strict';
    const {sin,cos,PI,abs,round,floor,min,max,hypot,atan2}=Math, TAU=PI*2;
    const rim=a=>630+22*sin(3*a+.6)+13*sin(5*a+1.3)+9*cos(8*a+1);
    const polar=(a,r)=>[r*cos(a),r*sin(a)];
    function path(fn,n,closed=true) {
        const p=new Path2D();
        for(let i=0;i<=n;i++) {
            const [x,y]=fn(i/n);
            if(i)p.lineTo(x,y);else p.moveTo(x,y);
        }
        if(closed)p.closePath();
        return p;
    }
    const disk=(x,y,r)=>{const p=new Path2D();p.arc(x,y,r,0,TAU);return p;};
    function plan(sk,city) {
        let seed=sk.params.seed>>>0;
        function random() {
            seed=(Math.imul(seed,1664525)+1013904223)>>>0;
            return seed/4294967296;
        }
        const phase=random()*TAU, houses=[],walks=[],trees=[],bridges=[],roads=[],steps=[],grooves=[],docks=[],lights=[];
        const names=['议事厅','林间集市','医馆','藏书楼','染织坊','客舍','育苗圃','歌厅'];
        const lanes=['泉畔长廊','花市街','上层木廊','树壁街'];
        const ring=[210,288,394,494];
        function at(a,r) {
            const b=a+.091*sin(2*a+r/114+phase)+.055*cos(a+phase+r/226);
            const scale=min(1,r/230)*(1-.75*max(0,(r-365)/175));
            const t=r+scale*(16*sin(3*a+.2+phase)+10*sin(5*a-r/210)+5*sin(9*a+1));
            return polar(b,t);
        }
        const loop=r=>path(t=>at(t*TAU,r),220);
        const road=(a,start,end)=>path(t=>at(a,start+(end-start)*t),30,false);
        const edge=(a,r)=>polar(a,rim(a)-r+3*sin(16*a+r/23)+1.3*cos(35*a+r/24));
        const wall=path(t=>edge(t*TAU,0),260);
        for(let i=0;i<34;i++)grooves.push(path(t=>edge(t*TAU,2.9*i),260));
        const terraces=ring.map((r,i)=>{
            const a=phase+i*2.16,x=at(a,r),dx=at(a+.01,r);
            let ang=atan2(dx[1]-x[1],dx[0]-x[0]);
            if(cos(ang)<0)ang+=PI;
            sk.labels.push({kind:'street',x:x[0],y:x[1],text:lanes[i],len:120,ang});
            sk.streets.push({name:lanes[i]});
            return {p:loop(r-16),road:loop(r)};
        });
        // 无论从哪条世界道路进来，最后一段都越过树壁，落在同一条外环廊上。
        const gates=[];
        for(const [x,y,w] of sk.treeGates) {
            const a=atan2(y,x);
            let b=a;
            for(let j=0;j<6;j++){
                const [u,v]=at(b,494);
                b+=atan2(sin(a-atan2(v,u)),cos(a-atan2(v,u)));
            }
            const target=at(b,494), outer=polar(a,rim(a)+17);
            const p=new Path2D();p.moveTo(...outer);p.lineTo(x,y);p.lineTo(...target);
            gates.push({p,a,b,target,w:max(11,min(21,w||11)),pos:polar(a,rim(a)-57)});
        }
        // 主街分开街坊。宅地沿两道木廊间的弧段排列，转角给楼梯、灯座和花树留空。
        const spokes=Array.from({length:8},(_,i)=>phase+i*TAU/8+.12*(random()-.5));
        // 对齐靠近入口的主街；同一街坊内的其他入口就近接入外环。
        const delta=(a,b)=>atan2(sin(a-b),cos(a-b));
        for(const gate of gates) {
            const j=spokes.findIndex(a=>abs(delta(gate.b,a))<.24);
            if(j<0 || spokes.some((a,i)=>i!==j && abs(delta(gate.b,a))<.53))continue;
            spokes[j]+=delta(gate.b,spokes[j]);
        }
        const rows=[249,323,359,427,461,521];
        const buildings=[];
        function porch(t,r,lane,width) {
            const start=at(t,r),end=at(t,lane);
            walks.push({p:road(t,r,lane),start,end,width});
        }
        let floorArea=0, footprint=0;
        for(let j=0;j<8;j++) {
            const a=spokes[j], b=spokes[(j+1)%8]+(j===7?TAU:0);
            roads.push(road(a,209,494));
            for(const r of [224,300,406])steps.push([at(a,r),at(a,r+14)]);
            if(j%2===0)bridges.push({p:road(a,66,210),a,from:at(a,85),to:at(a,187)});
            else docks.push({p:road(a,160,210),pos:at(a,160),a});
            const plaza=a+(b-a)*(.38+.24*random()), band=[248,341,444][j%3];
            const [x,y]=at(plaza,band);
            porch(plaza,band,[210,288,394][j%3],8);
            buildings.push({x,y,a:atan2(y,x),size:band===248?25:29,role:j});
            sk.labels.push({kind:'landmark',text:names[j],x,y,roofRadius:band===248?28:33,generic:names[j]});
            for(const r of rows) {
                const n=max(1,floor(((b-a)*r-36)/(34+6*random())));
                for(let i=0;i<n;i++) {
                    const t=a+18/r+((i+.5+.14*(random()-.5))/n)*(b-a-36/r);
                    const here=r+4*(random()-.5), [u,v]=at(t,here), h=10+3*random();
                    if(hypot(u-x,v-y)<h+36)continue;
                    if(r>490 && gates.some(g=>abs(delta(atan2(v,u),g.a))*r<h+g.w/2+6))continue;
                    if((j+1)%3===0 && i===1 || random()<.13) {
                        trees.push([u,v,h*1.16,j%3,random()*TAU]); continue;
                    }
                    if(houses.some(o=>(u-o.x)**2+(v-o.y)**2<(h+o.size+3)**2))continue;
                    const lane=r<260?210:r<350?288:r<443?394:494;
                    porch(t,here,lane,3.7);
                    const floors=2+floor(2*random()), area=PI*h*h*.66;
                    houses.push({x:u,y:v,a:atan2(v,u),size:h,floors,outward:lane>r,style:floor(random()*4),tint:(j+floor(random()*2))%4});
                    floorArea+=area*floors;footprint+=area;
                    if(random()<.67)trees.push([...at(t+19/r,r+4),4+3*random(),j%4,random()*TAU]);
                }
            }
        }
        for(let i=0;i<550;i++) {
            const a=TAU*random(),r=rim(a)-random()*33;
            trees.push([...polar(a,r),6+random()*17,random()>.88?1:0,random()*TAU]);
        }
        for(let i=0;i<170;i++)lights.push([...at(i*TAU/170,185+random()*7),1+random()*1.7]);
        const shore=a=>polar(a,82+6*sin(8*a)+2*cos(4*a));
        const island=path(t=>shore(TAU*t),146);
        const ripples=Array.from({length:26},(_,i)=>path(t=>at(t*TAU,93+i*3.63+2*sin(t*TAU*11+i)),167));
        // 树心的苔地、树皮细纹和泉眼。几何只在建城时采样一次。
        const grain=Array.from({length:5},()=>new Path2D());
        for(let i=0;i<5600;i++){
            const a=random()*TAU, r=230+random()*311;
            const q=grain[i%5],length=(2+random()**3*23)/r;
            q.moveTo(...at(a,r));q.lineTo(...at(a+length,r+random()-.5));
        }
        const pads=Array.from({length:46},()=>{
            const a=random()*TAU;
            return [...at(a,156+random()*27),2+random()*2.3,a];
        });
        sk.labels.unshift({kind:'landmark',text:'泉心大殿',x:0,y:0,roofRadius:88,generic:'泉心大殿'});
        const area=round(footprint), capacity=floor(floorArea/18);
        sk.stats.blocks=8;
        sk.stats.bridges=bridges.length;
        sk.stats.docks=docks.length;
        const units=max(1,round(floorArea/72)), vacant=max(0,units-Math.ceil(city.population/4));
        sk.stats.housing={population:city.population,history:city.housingHistory,units,vacant,buildings:houses.length,meanFloors:floorArea/footprint,footprint:area,
            floorArea:round(floorArea),capacity,vacancy:vacant/units,household:4,unitArea:72};
        sk.params.builtArea=area+round(buildings.reduce((s,b)=>s+PI*b.size**2,0)+PI*55*55);
        // 树冠落在宅地一旁，不能压住屋面、入口或巷道。
        const greens=trees.filter(([x,y,r])=>{
            if(hypot(x,y)>492 && gates.some(g=>abs(delta(atan2(y,x),g.a))*490<r+g.w*.5+5))return false;
            return !houses.some(o=>(x-o.x)**2+(y-o.y)**2<(r+o.size+1.5)**2)
                && !buildings.some(o=>(x-o.x)**2+(y-o.y)**2<(r+o.size+3)**2);
        });
        return {at,shore,ring,spokes,houses,walks,grain,pads,buildings,lights,bridges,docks,roads,steps,grooves,wall,terraces,trees:greens,gates,island,ripples};
    }

    const roofs=[
        ['#183847','#227071','#63b0a1','#afdeba'],
        ['#212c48','#38537b','#8798ba','#bdccd5'],
        ['#382c4b','#604c7a','#aa86ac','#d9c2cf'],
        ['#173e40','#326055','#7ca778','#c5ce88']
    ];
    const crowns=[
        ['#162f2b','#254a3f','#49734d','#78984c','#b2bd69'],
        ['#432740','#6b4162','#a56a8b','#dba1ac','#f7c7b9'],
        ['#1e3040','#214a52','#36706c','#67a189','#90c7a0'],
        ['#3f3551','#524770','#7867a1','#aa94c1','#dec4da']
    ];
    function draw(c,p,cam,city3d) {
        const {cx,cy,w,h,s}=cam, W=w/(2*s),H=h/(2*s);
        if(abs(cx)>W+740||abs(cy)>H+740)return;
        const visible=(x,y,r)=>abs(x-cx)<W+r && abs(y-cy)<H+r;
        const near=s>.79, close=s>1.9;
        const fill=(q,color)=>{c.fillStyle=color;c.fill(q);};
        const line=(q,color,width)=>{c.strokeStyle=color;c.lineWidth=width;c.stroke(q);};
        const circle=(x,y,r,color)=>{c.beginPath();c.arc(x,y,r,0,TAU);c.fillStyle=color;c.fill();};
        const grad=(x,y,r,colors)=>{
            const g=c.createRadialGradient(x,y,0,x,y,r);
            colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));return g;
        };
        const join=(a,b,col,d)=>{
            c.strokeStyle=col;c.lineWidth=d;c.beginPath();c.moveTo(...a);c.lineTo(...b);c.stroke();
        };
        c.save();c.lineJoin='round';c.lineCap='round';
        // 深浅相间的木质部、纵裂、内壁的阴影。
        line(p.wall,'#241b1a55',18);
        fill(p.wall,'#674028');
        line(p.wall,'#33271d',4);
        const wood=['#a17e4d','#bb9353','#825737','#64432d','#91623b','#a47743','#71452e','#472e23'];
        p.grooves.forEach((q,i)=>{
            line(q,i>=28?'#2a211c':wood[(i+floor(i/3))%8],i%4===1?4.4:2.7);
        });
        for(let i=0;i<184;i++) {
            const a=i*2.4,d=sin(i*187)*.029,r=rim(a),t=r-(33+30*cos(i*5));
            const end=polar(a+d,t);
            if(!visible(...end,99))continue;
            const q=new Path2D();
            q.moveTo(...polar(a,r));q.quadraticCurveTo(...polar(a-.008,r-25),...end);
            line(q,'#31211f88',1.5+sin(i)*.7);
        }
        circle(0,0,547,grad(0,0,547,['#275852','#2e695b','#476a4b','#334734','#132426']));
        if(s>.29){
            const colors=['#d1ed8438','#80be7938','#0e242546','#75bba632','#0e241f55'];
            p.grain.forEach((q,i)=>line(q,colors[i],.8+i*.4));
        }
        // 中央泉池，被不同标高的木质环台包围。
        fill(p.terraces[0].p,grad(-42,-59,266,['#16445d','#207379','#419789','#163e42']));
        for(const q of p.ripples)line(q,'#b5f7d631',.95);
        for(const [x,y,r] of p.lights)circle(x,y,r,'#cbdd92');
        if(s>.35)for(const [x,y,r,a] of p.pads) {
            if(!visible(x,y,10))continue;
            circle(x,y,r,'#104e50');circle(x-.3,y-.7,r*.92,'#5b9e67');
            circle(x+cos(a)*r,y+sin(a)*r,r*.69,'#93b577');
            if(r>3.4){
                for(let j=0;j<5;j++)circle(x+r*.4*cos(j*TAU/5),y+r*.4*sin(j*TAU/5),r*.31,'#f6d9d8');
                circle(x,y,.83,'#ffda86');
            }
        }
        // The 3D pass shares the plan and supplies all occupied surfaces above the spring.
        if(city3d){c.restore();return;}
        for(const [i,level] of p.terraces.entries()) {
            const q=level.p, road=level.road;
            line(q,'#12242d8f',22);line(q,'#432f29',13);line(q,'#b87f49',8);line(q,'#503a29',3);
            line(road,'#1c322cc7',i?16:22);line(road,'#b18c50',i?12:17);
            line(road,'#e6cca0',i?8:12);
            if(near) {
                c.save();c.lineCap='butt';c.setLineDash([.18,2.3]);
                line(road,'#997449',i?8:12);c.restore();
            }
            line(road,'#b59766',i?.8:2);
        }
        // 支巷落在主环廊的内侧，视距足够时再细画铺板、细栏与灯柱。
        c.lineCap='butt';
        for(const {p:q,start:[x,y],width:d} of p.walks) {
            if(!visible(x,y,76))continue;
            line(q,'#1c2525a0',d+3);line(q,'#8c613e',d+1.6);line(q,'#d4ae78',d);
            if(close) {
                c.setLineDash([.22,1.65]);line(q,'#80542a',d);c.setLineDash([]);
            }
        }
        for(const q of p.roads){
            line(q,'#674c37',14);line(q,'#e0c397',11);
            if(close){c.setLineDash([.19,1.7]);line(q,'#a58159',10.8);c.setLineDash([]);}
        }
        c.lineCap='round';
        for(const [a,b] of p.steps) {
            const t=atan2(b[1]-a[1],b[0]-a[0]);
            for(let i=0;i<=6;i++){
                const x=a[0]+(b[0]-a[0])*i/6,y=a[1]+(b[1]-a[1])*i/6;
                join([x-5*sin(t),y+5*cos(t)],[x+5*sin(t),y-5*cos(t)],'#876742',.82);
            }
        }
        function bridge(b,w) {
            c.save();c.translate(5,9);line(b.p,'#18222689',w+5);c.restore();
            line(b.p,'#412d29',w+4);line(b.p,'#ffd998',w+1);line(b.p,'#725335',w-1);
            line(b.p,'#be945d',w-4);
            if(near){
                c.save();c.lineCap='butt';c.setLineDash([.38,1.9]);line(b.p,'#6c523b',w-4);
                c.setLineDash([.5,6]);line(b.p,'#ffdf9d',w+1);c.restore();
            }
            if(b.from)for(const v of [b.from,b.to]) {
                circle(...v,w*.69,'#5a3a2a');circle(...v,w*.58,'#e3c28b');circle(...v,w*.38,'#a0794b');
            }
        }
        for(const b of p.bridges)bridge(b,17);
        for(const d of p.docks){bridge(d,9);circle(...d.pos,8,'#7d5839');circle(...d.pos,6,'#eacb95');}
        line(p.island,'#192d32a8',19);line(p.island,'#9b7146',10);fill(p.island,'#e6c78f');
        if(near)for(let j=0;j<128;j++){
            const a=TAU*j/128;
            join(polar(a,54),polar(a,80+6*sin(8*a)+2*cos(4*a)),'#96643f99',.34);
        }
        for(let i=0;i<4;i++)line(disk(0,0,64+4*i),i%2?'#887053':'#f0dda2',1.3);
        // 住屋的檐线向两端挑起，正脊形似叶脉。楼层、翼廊和檐饰随宅地变化。
        function house({x,y,a,size:r,floors,style,tint,outward}) {
            if(!visible(x,y,r*2))return;
            const pal=roofs[tint], tall=floors===3;
            const rot=a+(outward?-PI/2:PI/2)+(style===3?.21:style===0?-.18:0);
            c.save();c.translate(x,y);
            c.beginPath();c.ellipse(2.8,4.5,r*1.16,r*.89,rot,0,TAU);c.fillStyle='#08151e7d';c.fill();
            c.rotate(rot);c.scale(r,r);
            // 顺着弧形木台开门。叶屋有挑出的门廊、半圆露台或侧楼。
            const plinth=new Path2D();
            plinth.ellipse(0,.06,1.12,1.04,0,0,TAU);
            line(plinth,'#221d20',.14);fill(plinth,'#86563d');line(plinth,'#d6ac69',.075);
            if(near) {
                c.save();c.clip(plinth);
                for(let j=-6;j<=7;j++)join([-1.15,j*.159],[1.15,j*.159],'#593b2f',.025);
                c.restore();
                c.fillStyle='#452c29';c.fillRect(-.23,.62,.46,.62);
                c.fillStyle='#d4ab6d';c.fillRect(-.19,.77,.38,.45);
                for(let i=0;i<4;i++)join([-.19,.88+.1*i],[.19,.88+.1*i],'#7b4b2e',.035);
                for(const side of [-1,1]){
                    for(let i=0;i<4;i++) {
                        const t=.34+.247*i;
                        circle(side*sin(t)*1.11,.06+cos(t)*1.03,.058,'#452921');
                        circle(side*sin(t)*1.11,.06+cos(t)*1.03,.039,'#f2d58c');
                    }
                }
            }
            const b=new Path2D();
            b.moveTo(-1.16,-.2);b.bezierCurveTo(-.29,-.5,-.35,-1.13,.29,-.76);
            b.quadraticCurveTo(.75,-.61,1.17,.06);
            b.bezierCurveTo(.51,.17,.2,1.03,-.44,.66);b.quadraticCurveTo(-.87,.49,-1.16,-.2);
            c.save();c.translate(0,.23);fill(b,'#513a32');line(b,'#291e20',.08);
            if(near)for(let i=-3;i<=3;i++){
                const u=i*.226,v=.64-.32*i*i/9;
                c.fillStyle='#302428';c.fillRect(u-.078,v-.085,.156,.2);
                c.fillStyle='#ffdf8d';c.fillRect(u-.052,v-.065,.104,.16);
            }
            c.restore();
            const tile=c.createLinearGradient(-.16,-.66,.18,.62);
            tile.addColorStop(0,pal[3]);tile.addColorStop(.42,pal[1]);tile.addColorStop(.53,pal[2]);tile.addColorStop(1,pal[0]);
            line(b,'#1d222a',.23);fill(b,tile);line(b,'#e8c888',.067);
            const spine=new Path2D();spine.moveTo(-1.13,-.18);spine.quadraticCurveTo(0,.11,1.18,.04);
            line(spine,'#f8df99',.075);
            if(near) {
                c.save();c.clip(b);
                for(let j=-5;j<6;j++){
                    const u=j*.205;
                    join([u,.045*u],[u+.42,.9],'#0c23266e',.045);
                    join([u,.045*u],[u+.28,-.9],'#eee4b963',.038);
                }
                c.restore();
            }
            if(near && (style===0 || style===3)){
                // 两侧卧房有独立的拱顶与半月窗。
                for(const side of style===0?[-1,1]:[1]){
                    c.save();c.translate(.48*side,.41);c.rotate(side*.41);
                    c.scale(.52,.43);
                    circle(0,0,.77,'#39292c');circle(0,0,.69,'#c59654');circle(0,0,.62,pal[0]);
                    circle(-.04,-.1,.56,tile);circle(0,0,.27,'#fee5ab');circle(0,0,.18,pal[1]);
                    join([-.41,.39],[.41,.39],'#e4c685',.07);
                    c.restore();
                }
            }
            if(near && style===1) {
                c.save();c.translate(0,.31);c.scale(.7,.7);
                line(b,pal[0],.21);fill(b,tile);line(b,'#f0da97',.066);line(spine,'#f6ce82',.056);
                c.restore();
            }
            if(tall||style===2) {
                circle(0,0,.36,pal[0]);circle(0,0,.3,'#edc379');circle(0,0,.236,pal[1]);
                circle(-.064,-.065,.128,pal[3]);circle(0,0,.068,'#ffefb7');
            }
            c.restore();
        }
        // 伸出式花瓣檐廊。主殿有双重回廊、挑梁、采光井和环廊灯。
        function hall(x,y,r,n,rot,tint,main=false) {
            c.save();c.translate(x,y);c.scale(r,r);
            circle(.11,.17,1.04,'#102425a8');circle(0,0,1.05,'#392c2c');circle(0,0,1,'#dfc288');
            circle(0,0,.93,'#745145');circle(0,0,.89,'#eddfa5');
            const colors=roofs[tint], shape=new Path2D();
            shape.moveTo(.07,0);shape.bezierCurveTo(.24,-.35,.63,-.36,1.12,0);
            shape.bezierCurveTo(.6,.35,.23,.33,.07,0);
            const tile=c.createLinearGradient(0,-.29,0,.3);
            tile.addColorStop(0,colors[0]);tile.addColorStop(.36,colors[2]);tile.addColorStop(.5,colors[3]);tile.addColorStop(.57,colors[1]);tile.addColorStop(1,colors[0]);
            c.rotate(rot);
            for(let j=0;j<n;j++) {
                c.rotate(TAU/n);
                circle(.97,0,.059,'#543b26');circle(.97,0,.043,'#ffefaa');
                if(main||near){
                    join([.65,0],[1.22,0],'#764c33',.047);
                    join([.86,0],[1.22,0],'#ffe499',.025);
                    circle(1.21,0,.031,'#fff4bb');
                }
            }
            for(let layer=0;layer<(main?2:1);layer++) {
                if(layer){c.scale(.64,.64);c.rotate(PI/n);}
                for(let j=0;j<n;j++) {
                    c.rotate(TAU/n);
                    line(shape,'#1b2330',.072);fill(shape,tile);
                    line(shape,'#f6d898',.031);join([.13,0],[1.12,0],'#edcd86',.033);
                    if(close || main)for(let l=0;l<5;l++){
                        const t=.33+l*.109;
                        join([t,0],[t+.14,.165-(l*.018)],'#e7d79b9a',.013);
                        join([t,0],[t+.14,-.165+l*.018],'#f4e8bb99',.012);
                    }
                }
            }
            circle(0,0,.47,'#392a30');circle(0,0,.436,'#f6d894');circle(0,0,.39,colors[0]);
            for(let j=0;j<12;j++){c.rotate(PI/6);circle(.344,0,.028,'#fdd479');}
            circle(0,0,.277,'#f0c578');
            circle(0,0,.222,grad(-.056,-.063,.303,['#fffce2','#b5f4d8','#318484','#0a374c']));
            c.restore();
        }
        for(const h of p.houses)house(h);
        // 街坊的公共院落按用途布置。沿环廊设双排摊棚，苗圃沿木槽种植，
        // 其余院落围绕主厅连接角楼、天井或两翼。
        function court({x,y,size:r,a,role}) {
            if(!visible(x,y,r*1.5))return;
            c.save();c.translate(x,y);c.rotate(a+PI/2);
            circle(3,5,r*1.16,'#0d1c20a3');circle(0,0,r*1.1,'#402a23');circle(0,0,r*1.04,'#c6a067');
            circle(0,0,r*.96,'#584434');circle(0,0,r*.91,role===6?'#486249':'#e1bf84');
            if(near)for(let i=-8;i<=8;i++){
                const u=i*r*.11,v=Math.sqrt((r*.9)**2-u*u);
                join([-v,u],[v,u],'#482e214d',.42);
            }
            // 局部坐标中的厅阁沿院落转向。
            if(role===1 || role===6) {
                for(const side of [-1,1])for(let j=-2;j<=2;j++){
                    const u=j*r*.316,v=side*r*(.56-.048*j*j);
                    c.save();c.translate(u,v);c.rotate(side*j*-.15);
                    c.fillStyle='#513127';c.fillRect(-4,-3.8,8,8);
                    if(role===1) {
                        for(let k=0;k<4;k++){
                            c.fillStyle=k%2?'#fff0bb':side<0?'#ae594d':'#328385';
                            c.fillRect(-3.7+k*1.8,-3.6,1.86,6.9);
                        }
                        join([-4,0],[4,0],'#e3bd73',.8);
                    }else {
                        for(const d of [-1,1]){
                            circle(1.8*d,0,2.3,'#83ac56');
                            circle(1.8*d-.4,-.35,1.47,'#cde088');
                        }
                    }
                    c.restore();
                }
                join([-r*.85,0],[r*.85,0],'#856343',4);join([-r*.85,0],[r*.85,0],'#eace98',2.7);
                hall(0,0,.34*r,6,.2,role===1?1:3);
            } else {
                const wings=role===0 ? 4 : role===3 ? 3 : role===7 ? 1 : 2;
                const tint=[0,1,2,1,3,0,2,2][role];
                for(let i=0;i<wings;i++){
                    const b=TAU*i/wings+(wings===4?PI/4:0);
                    const pt=polar(b,r*.815);
                    join([0,0],pt,'#714f34',6);join([0,0],pt,'#efd4a6',3.9);
                    hall(...pt,r*.248,5,b,tint);
                }
                hall(0,0,r*(wings===1?.79:.66),5+role%4,0,tint);
            }
            c.restore();
        }
        for(const b of p.buildings)court(b);
        if(visible(0,0,90))hall(0,0,55,10,-.26,1,true);
        for(let i=0;i<8;i++) {
            const a=(i+.46)*PI/4;
            hall(...polar(a,72),8.8,5,a,0);
        }
        for(const [x,y,r,t,a] of p.trees) {
            if(!visible(x,y,r*1.65))continue;
            const ink=crowns[t];
            circle(x+2.8,y+5.7,r,'#06171977');circle(x,y,r*.84,ink[0]);
            for(let j=0;j<7;j++) {
                const theta=a+TAU*j/7, u=x+r*.54*cos(theta),v=y+r*.54*sin(theta);
                circle(u,v,r*.53,ink[1]);circle(u-r*.05,v-r*.076,r*.42,ink[2]);
                if(near) {
                    circle(u-r*.17,v-r*.15,r*.26,ink[3]);
                    if(close)for(let i=0;i<6;i++)circle(u+r*(.27*cos(theta+i)-.12),v+r*(.26*sin(theta+i)-.14),.108*r,ink[3+(i%3===0)]);
                }
            }
            circle(x-r*.12,y-r*.13,.55*r,ink[2]);circle(x-r*.21,y-r*.23,.358*r,ink[3]);
            if(near)for(let j=0;j<7;j++)circle(x+r*(.325*cos(j+a)-.2),y+r*(.3*sin(j+a)-.25),.12*r,ink[4]);
        }
        for(const g of p.gates) {
            bridge(g,g.w);
            circle(...g.target,11,'#533420');circle(...g.target,9.8,'#e3c389');circle(...g.target,6.5,'#c3995a');
            circle(...g.target,5.2,'#eedbb3');
            for(const side of [-1,1])hall(g.pos[0]-sin(g.a)*side*(g.w/2+13),g.pos[1]+cos(g.a)*side*(g.w/2+13),11.5,6,g.a,0);
        }
        c.restore();
    }
    G.HollowCity={plan,draw};
})(globalThis);

