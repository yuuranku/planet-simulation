/* 奇观建筑群。先分出主院、配院和通道，再让各院按自己的用途拼装。
 * 所有坐标都相对实测入口，配院的正面为本地 +y。 */
(function (G) {
    'use strict';
    const { hash32, mkRng } = G.TownPrefabKit;
    const { min, max, abs, PI, hypot, cos, sin } = Math;
    const sides = [-1, 1];

    // 首项是地标的专属配院，其余从同一功能谱系搭配。
    const families = {
        palace:    ['audience', 'residence', 'library', 'water', 'garden', 'bell'],
        academy:   ['lecture', 'library', 'dial', 'residence', 'cloister', 'garden'],
        tower:     ['bell', 'dial', 'cloister', 'library', 'spring'],
        sanctuary: ['oratory', 'cloister', 'shrine', 'bell', 'spring', 'garden'],
        garden:    ['water', 'garden', 'spring', 'residence', 'music'],
        tomb:      ['burial', 'offering', 'stele', 'oratory', 'garden'],
        monument:  ['stele', 'offering', 'music', 'garden', 'cloister'],
        fort:      ['watch', 'store', 'lodge', 'bell', 'cistern'],
        bridge:    ['lodge', 'watch', 'scales', 'store'],
        market:    ['scales', 'bazaar', 'store', 'lodge', 'cistern'],
        harbor:    ['quay', 'scales', 'store', 'watch', 'lodge'],
        arena:     ['music', 'baths', 'bazaar', 'lodge', 'cloister'],
        city:      ['audience', 'garden', 'bazaar', 'lecture', 'bell', 'water']
    };
    const specific = {
        'palace-hanging':'garden', 'palace-water':'water', 'palace-summer':'music', 'palace-peak':'bell',
        'sanc-complex':'shrine', 'sanc-ziggurat':'shrine', 'sanc-dome':'cloister',
        'sanc-altar':'offering', 'sanc-grotto':'stele', 'sanc-sea':'water',
        'tomb-dome':'oratory', 'tomb-rockcut':'stele', 'tomb-terracotta':'offering',
        'tower-spiral':'dial', 'tower-leaning':'cloister', 'monu-arch':'offering',
        'acad-library':'library', 'acad-observatory':'dial', 'arena-baths':'baths',
        'market-caravan':'lodge', 'market-bazaar':'bazaar', 'harbor-lighthouse':'watch',
        'fort-sea':'quay', 'fort-cliff':'lodge', 'fort-star':'watch',
        'city-canal':'water', 'city-reef':'quay', 'city-lake':'quay', 'city-temples':'shrine',
        'city-peak':'bell', 'city-mudtower':'watch', 'city-floating':'dial', 'city-round':'cloister'
    };

    // 以一个院子的宽、深为单位，台阶、天井和入口留白也在占地内。
    // 只以真实开间采用地方构件，狭窄地块改用小型双屋或亭廊。
    function furnish(a, kind, turn, w, d, support) {
        const m = min(w,d), east = a.p.culture === 'east';
        const rule = { zone:'annex', role:kind, turn, supportedBy:support };
        const emit = (type, ...args) => a.op(type, args, rule);
        const hall = (x,y,b,h,main=false) => {
            const width=min(w*b,d*h*2.8), depth=min(d*h,w*b*2.8);
            emit('hall',x*w-width/2,y*d-depth/2,width,depth,
                { h:min(14,m*(main ? .35 : .22)), style:a.look.roof, doubleEave:east && main, isHall:main });
        };
        const dome = (x,y,r) => emit('dome', x*w,y*d,r*m,{h:r*m*1.4,ribs:10,drum:true});
        const turret = (x,y,r) => emit('tower',x*w,y*d,r*m,{tiers:3,h:min(22,m*.58),oct:east});
        const column = (x,y,u,v) => {
            const span=hypot((u-x)*w,(v-y)*d), n=max(3,Math.round(span/4));
            emit('colonnade',x*w,y*d,u*w,v*d,n,min(1,m*.028));
        };
        const tree = (x,y) => emit('treeRaw',x*w,y*d,min(3.6,m*.075));
        const steps = (x,y,b) => emit('stair',w*(x-b/2),y*d,b*w,d*.10,false);
        const mirror = (x,y,b,h) => emit('gardenPool',w*(x-b/2)+3,d*(y-h/2)+3,b*w-6,h*d-6,
            {style:'mirror',trees:false,register:false});
        const local = G.TownCivicPrefabs;
        const tradition = local.traditions[a.sk.params?.tradition || a.p.culture];
        function part(id,x,y,b,h) {
            const [width,depth] = local.modules[id];
            if (width+1.5>b*w || depth+1.5>h*d) return false;
            for (const [type,...args] of local.recipe(id,x*w,y*d)) emit(type,...args);
            return true;
        }
        const high = (x,y,b,h) => {
            if (!part(tradition[3],x,y,b,h)) hall(x,y,b*.93,h*.9,true);
        };
        const wing = (s,y,b,h) => {
            if (!part(tradition[5],s,y,b,h)) hall(s,y,b*.9,h*.94);
        };
        if (m < 17) {
            // 短地块仍保留两座有间隙的独立配屋，长边可再接一段廊。
            if (['shrine','burial','stele','offering'].includes(kind)) {
                for (const s of sides) emit('pyramid',s*w*.224,-d*.06,m*.34,{kind:'stepped',tiers:2,stairSides:[]});
            } else if (['bell','watch','dial','oratory','baths'].includes(kind)) {
                hall(-.18,-.06,.39,.62);
                if (kind==='baths' || kind==='oratory') dome(.226,0,.16);
                else turret(.23,.04,.12);
            } else if (w>d) {
                hall(-.204,-.09,.46,.50,true); hall(.25,-.005,.33,.67);
            } else {
                hall(-.08,-.214,.66,.36,true); hall(.11,.216,.60,.29);
            }
            if (w>18) column(-.36,.36,.36,.36);
            return;
        }
        switch (kind) {
        case 'audience':
            high(0,-.21,.73,.42);
            steps(0,.013,.28);
            for (const s of sides) wing(s*.34,.205,.206,.38);
            if (w>=32) part(tradition[4],0,.36,.48,.24);
            break;
        case 'residence':
            high(-.04,-.263,.74,.31);
            for (const s of sides) {
                hall(s*.34,.103,.18,.35);
                column(s*.219,-.062,s*.219,.272);
                tree(s*.12,.16);
            }
            hall(.22,.375,.39,.11);
            break;
        case 'lecture':
            hall(0,-.255,.81,.28,true);
            column(-.34,-.056,.34,-.056);
            for (const s of sides) {
                wing(s*.344,.21,.17,.36);
                column(s*.201,.08,s*.201,.35);
            }
            break;
        case 'library':
            // 藏书楼分仓，中间的抄写院向廊下开门。
            for (const s of sides) {
                hall(.261*s,-.259,.363,.29,true);
                hall(.312*s,.18,.226,.40);
                column(.144*s,.012,.144*s,.36);
            }
            tree(0,.02);
            break;
        case 'dial':
            emit('stoneCircle',0,-.067,m*.22,{kind:'observatory',stones:10,register:false});
            for (const s of sides) {
                turret(.34*s,-.30,.083);
                hall(.337*s,.223,.186,.316);
            }
            steps(0,.25,.23);
            break;
        case 'cloister':
            hall(0,-.325,.82,.18);
            for (const s of sides) {
                hall(.345*s,.12,.145,.623);
                column(.214*s,-.148,.214*s,.36);
            }
            dome(0,.02,.145);
            break;
        case 'oratory':
            dome(0,-.163,.228);
            for (const s of sides) {
                dome(s*.334,.01,.089);
                hall(s*.32,.269,.246,.192);
            }
            column(-.162,.19,.162,.19);
            break;
        case 'shrine':
        case 'burial':
            emit('pyramid',0,-.15,m*.53,{kind:kind==='shrine'?'stepped':'frustum',
                tiers:3, topShrine:kind==='shrine',stairSides:['south']});
            for (const s of sides) emit('pyramid',.31*s*w,.274*d,m*.24,{kind:'stepped',tiers:2,stairSides:[]});
            break;
        case 'stele':
            for (const s of sides) {
                hall(.384*s,0,.106,.76);
                for (const y of [-.31,-.10,.11,.32]) emit('monolith',.174*s*w,y*d,m*.054,6,'stone');
            }
            break;
        case 'offering':
            hall(0,-.243,.71,.34,true);
            steps(0,-.067,.304);
            for (const s of sides) {
                emit('monolith',s*.298*w,d*.256,m*.067,9,'stone');
                column(s*.316,.02,s*.156,.02);
            }
            break;
        case 'bell':
            turret(-.183,-.137,.157);
            hall(.25,-.05,.297,.685,true);
            hall(-.183,.296,.393,.19);
            column(-.33,.07,-.016,.07);
            break;
        case 'water':
        case 'garden':
        case 'spring':
        case 'cistern':
            if (kind==='garden' && w>=30 && d>=29) {
                emit('gardenPool',-.374*w,-.31*d,.748*w,.60*d,{style:'chahar-bagh',trees:true});
                for (const s of sides) hall(.272*s,.382,.3,.102);
            } else {
                hall(-.097,-.321,.65,.182,true);
                mirror(-.076,.094,.607,.55);
                if (kind==='water' || kind==='cistern') hall(.346,.022,.142,.714);
                else {
                    tree(.339,-.297); tree(.318,.264);
                    emit('pavilion',w*.328,0,m*.087,{h:8,style:a.look.tower});
                }
                column(-.327,.421,.164,.421);
            }
            break;
        case 'music':
            hall(0,-.275,.54,.284,true);
            steps(0,-.117,.28);
            for (const s of sides) {
                hall(s*.343,.155,.154,.446);
                column(s*.21,.03,s*.21,.354);
                tree(s*.377,-.262);
            }
            break;
        case 'baths':
            for(const s of sides) {
                dome(.242*s,-.233,.182);
                hall(.36*s,.21,.127,.39);
            }
            mirror(0,.227,.562,.404);
            break;
        case 'watch':
            for (const s of sides) turret(s*.289,-.259,.108);
            hall(0,.096,.768,.25,true);
            column(-.315,.331,.315,.331);
            break;
        case 'quay':
        case 'store': {
            const count = kind==='quay' ? 3 : 2;
            for(let i=0;i<count;i++) {
                const x=(i-(count-1)/2)*.846/count;
                hall(x,-.12,.704/count,.572,kind==='quay' && i===1);
                if(kind==='quay') steps(x,.254,.17);
            }
            if(kind==='store') column(-.35,.286,.35,.286);
            break;
        }
        case 'lodge':
            high(0,-.286,.77,.28);
            for(const s of sides) {
                hall(s*.334,.144,.204,.52);
                tree(s*.132,.1);
            }
            break;
        case 'bazaar':
        case 'scales': {
            const rows=kind==='bazaar'?3:2;
            for (const s of sides) for(let i=0;i<rows;i++) {
                const y=(i-(rows-1)/2)*.786/rows;
                if(kind==='scales' && i===0 && s>0) turret(.279,y,.11);
                else if (a.p.culture==='mideast' && kind==='bazaar') dome(.27*s,y,.108);
                else hall(.27*s,y,.317,.624/rows,i===0);
            }
            column(-.052,-.356,-.052,.356);
            break;
        }
        }
    }

    // 主院留出一整块连续的地，雨廊和支院在余地各占一块。狭长地优先横列。
    function survey(a, rng) {
        const { p }=a, wild=p.isWild;
        const w=wild ? max(a.w,min(p.compoundR*1.34,a.w*1.95)) : a.w;
        const d=wild ? max(a.d,min(p.compoundR*1.31,a.d*1.91)) : a.d;
        const bays=[];
        const precinct=(x,y,b,h)=>({x:x*w,y:y*d,w:b*w,d:h*d});
        const bay=(x,y,b,h,angle=0)=>bays.push({...precinct(x,y,b,h),angle});
        const base=p.w.base || G.DataWonders.PROTO_BY_ID[p.protoId].base;
        const axial=['palace','academy','market','city'].includes(base);
        const circular=['bp-circular-altar','bp-grand-dome','bp-monument-plaza','bp-tall-tower','bp-pyramid-tomb'].includes(p.bp);
        let forms=axial ? ['avenue','forecourt','east-garden','terraces'] :
            circular ? ['ring','forecourt','avenue','terraces'] : ['avenue','east-garden','forecourt','terraces'];
        if(w<65 || d<62) forms=['forecourt','east-garden'];
        if(w<45 || d<40) forms=['forecourt'];
        if(w>d*1.44) forms=['avenue','east-garden'];
        if(d>w*1.4 || p.bp==='bp-cliff-sanctuary') forms=['forecourt','terraces'];
        const keep=p.protoId==='fort-cliff' || p.protoId==='fort-sea';
        if (keep) forms=w>d*1.24 ? ['avenue'] : d>w*1.18 ? ['forecourt'] : ['forecourt','avenue'];
        if (p.protoId==='fort-star') forms=['ring'];
        const form=p.bp==='bp-round-harbor' ? 'waterfront' : forms[Math.floor(rng()*forms.length)];
        const sign=rng()<.5?-1:1;
        const sideRange=(s,x,y,b,h,n)=>{
            for(let j=0;j<n;j++){
                const center=y+h*((j+.5)/n-.5);
                bay(x,center,h/n-.021,b,s*PI/2);
            }
        };
        let core;
        switch(form) {
        case 'avenue': {
            core=precinct(0,-.04,keep ? .628 : .514,.792);
            const n=d>=148 && rng()<.58 ? 3 : d<70 ? 1 : 2;
            for (const s of sides) {
                if (keep) sideRange(s,s*.407,-.025,.135,.82,n);
                else sideRange(s,s*.385,-.029,.185,.856,n);
            }
            break;
        }
        case 'east-garden': {
            core=precinct(-sign*.15,-.049,.583,.753);
            sideRange(sign,sign*.346,-.04,.244,.828,d>=115 ? 3 : 2);
            if(d>94) bay(-sign*.315,.405,.29,.108,PI);
            break;
        }
        case 'forecourt': {
            if (keep) {
                core=precinct(0,-.124,.876,.667);
                for (const s of sides) bay(.279*s,.347,.34,.212,PI);
            } else {
                core=precinct(0,-.166,.86,.55);
                for (const s of sides) bay(.276*s,.294,.377,.31,PI);
            }
            break;
        }
        case 'terraces': {
            core=precinct(0,-.041,.826,.487);
            for (const s of sides) {
                bay(.229*s,-.399,.423,.153);
                bay(.281*s,.359,.356,.213,PI);
            }
            break;
        }
        case 'ring': {
            if (p.protoId==='fort-star') {
                // 环形主院留出四个角庭。各自按实测圆周退让，入口位于中轴。
                core=precinct(0,-.019,.85,.841);
                for(const s of sides) for(const t of sides)
                    bay(s*.36,t*.35,.206,.208,s*PI/2);
                break;
            }
            core=precinct(0,0,.521,.55);
            for(const s of sides) {
                for(const t of sides) bay(s*.374,t*.237,.335,.186,s*PI/2);
                if (s<0) bay(0,-.397,.373,.141);
            }
            break;
        }
        case 'waterfront': {
            core=precinct(0,0,.74,.76);
            // 海面一侧只保留港口和引航口，仓房朝水而立。
            const angle=a.plan.waterAngle-a.entry.frame.angle-PI/2;
            const r=min(w,d);
            for (const s of [-1,0,1]){
                const theta=angle+s*.86;
                const x=sin(theta)*.381*r,y=-cos(theta)*.381*r;
                bays.push({x,y,w:.26*r,d:.164*r,angle:theta});
            }
            for (const s of sides) bay(s*.358,.268,.222,.183,PI);
            break;
        }
        }
        // 定形建筑保持自身长宽。余下的长边分给另一排院落，不拉动主楼。
        const square=p.protoId==='garden-menagerie';
        const ratio=square ? 1 : circular || base==='arena' && p.protoId!=='arena-ballcourt' ? 1.04 : 1.38;
        const width=min(core.w,core.d*ratio), depth=min(core.d,core.w*(square ? 1 : 1.26));
        const side=(core.w-width)/2, rear=core.d-depth;
        if (side>=12) for (const s of sides) {
            bays.push({x:core.x+s*(width+side)/2,y:core.y,w:core.d*.87,d:side-3,angle:s*PI/2});
        }
        if (rear>=15) {
            bays.push({x:core.x,y:core.y-depth/2,w:width*.88,d:rear-4,angle:0});
            core.y+=rear/2;
        }
        core.w=width;
        core.d=depth;
        // 狭长的整排拆成有缝隙的独立开间，各院都有朝向主院的入口。
        const plots=[];
        for (const b of bays) {
            const n=max(1,Math.round(b.w/min(68,max(22,b.d*1.5))));
            const span=b.w/n;
            for (let i=0;i<n;i++) {
                const u=span*(i-(n-1)/2);
                plots.push({...b,x:b.x+u*cos(b.angle),y:b.y+u*sin(b.angle),w:span-(n>1 ? 2.2 : 0)});
            }
        }
        return {form,base,core,bays:plots,sign};
    }

    function layCourt(a,kind,bay) {
        const {x,y,angle}=bay;
        const turn={x,y,angle};
        // 整院按同一包络验地。先退让侧廊，再减进深，保留独立小院的比例。
        for(const [sx,sy] of [[1,1],[.80,1],[1,.72],[.69,.68],[.52,.54]]) {
            const w=min(70,bay.w*sx,bay.d*sy*1.65), d=min(56,bay.d*sy,w*1.42);
            if (min(w,d)<9) continue;
            a.kit.pushFrame(x,y,angle);
            const shape=a.kit.makeOBB(-w/2,-d/2,w,d);
            a.kit.popFrame();
            // 配院铺装跟随地表。单独抬高整块地板会切进坡地，并盖住水池和残墙。
            const opts={kind:['garden','spring','water'].includes(kind)?'walk':'stone',steps:2,h:0};
            const id=a.group('terrace',[-w/2,-d/2,w,d,opts],[shape],
                {role:kind,zone:'annex',turn,pass:0,pad:.47});
            if (!id) continue;
            furnish(a,kind,turn,w,d,id);
            a.plan.courts.push({kind,x,y,angle,w,d,support:id});
            return true;
        }
        return false;
    }

    function pave(a,core) {
        const seaFort=a.p.protoId==='fort-sea';
        if (['gate','bridge'].includes(a.p.mode) || !seaFort && ['harbor','offshore'].includes(a.p.mode)) return;
        const ground=(x,y,w,d,kind,steps)=>{
            const rect=[x-w/2,y-d/2,w,d];
            if (!a.occ.blocked(a.kit.makeOBB(...rect),'road',0,false,{},true))
                a.op('terrace',[...rect,{kind,steps,h:steps===1 ? 0 : 1}],
                    {pass:0,zone:'landscape',role:'precinct-paving'});
        };
        if (a.p.precinct) ground(0,0,a.w*.975,a.d*.957,'walk',1);
        if (a.p.precinct || seaFort || a.p.isWild && ['processional','trail'].includes(a.p.roadPolicy))
            ground(core.x,core.y,core.w*.967,core.d*.951,'stone',2);
    }

    function mainCourt(a,core,drawCore) {
        const old={w:a.w,d:a.d,m:a.m,approachStart:a.approachStart};
        const {w,d,x,y}=core;
        const first=a.plan.ops.length;
        a.kit.pushFrame(x,y,0);
        Object.assign(a,{w,d,m:min(w,d),
            approachStart:old.approachStart==null ? undefined : old.approachStart-y});
        try { drawCore(); }
        finally { a.kit.popFrame(); Object.assign(a,old); }
        // 核心在自己的局部坐标里测地。重放时保持测地和绘制共用同一个原点。
        if (x || y) for (const op of a.plan.ops.slice(first)) {
            if (op.type==='terrainPatch') continue;
            const r=op.turn;
            op.turn={x:x+(r?.x||0),y:y+(r?.y||0),angle:r?.angle||0};
        }
    }

    // 步道只连接实际落地的院门。逐段验地，整条线通得过才落笔。
    function walk(a,points,width,role) {
        const legs=[];
        for(let i=1;i<points.length;i++) {
            const [x,y]=points[i-1], [u,v]=points[i], len=hypot(u-x,v-y);
            if (len<.01) continue;
            const shape=a.segment(x,y,u,v,width);
            // 允许线段端点恰好贴着配院台阶，消除旋转造成的浮点误差。
            if (a.occ.blocked(shape,'road',-1e-7,false,{})) return false;
            const turn={x:(x+u)/2,y:(y+v)/2,angle:Math.atan2(v-y,u-x)-PI/2};
            legs.push({len,shape,turn});
        }
        for (const {len,shape,turn} of legs) {
            a.group('streetMouth',[-width/2,-len/2,width,len,false],[shape],
                {pass:1,layer:'road',zone:'landscape',role,turn,pad:-1e-7});
        }
        return true;
    }

    function entrance(a,c) {
        const op=a.plan.ops[a.plan.entrance.approachId-1];
        if (!op) return;
        const args=op.args, street=op.type==='streetMouth';
        const x=args[0]+(street ? args[2]/2 : 0), y=args[1];
        const ring=a.plan.ops.find(o=>o.type==='starBastionRing' && o.role==='principal');
        const front=ring ? c.y+ring.args[1]+ring.args[2]*1.155+.65 : c.y+c.d*.475;
        if (y<=front && abs(x-c.x)<c.w*.46) return;
        const gate=[c.x,front], elbow=min(y,front+c.d*.067);
        const w=min(street ? args[2] : args[4].width, max(2.4,a.m*.055));
        const route=abs(x-c.x)<.01 ? [[x,y],gate] : [[x,y],[x,elbow],[c.x,elbow],gate];
        if (!walk(a,route,w,'entry-walk')) walk(a,[[x,y],gate],w*.66,'entry-walk');
    }

    function paths(a,c) {
        if (a.p.mode==='offshore' || a.p.isWild && ['none','water'].includes(a.p.roadPolicy)) return;
        const width=max(1.35,min(4,a.m*.024));
        const rx=.49*c.w, ry=.475*c.d;
        if (a.p.protoId==='tomb-pyramid') a.plan.courtRing={x:c.x-rx,y:c.y-ry,w:2*rx,d:2*ry,width};
        for (const b of a.plan.courts) {
            const x=b.x-sin(b.angle)*b.d/2, y=b.y+cos(b.angle)*b.d/2;
            const u=c.x+max(-rx,min(rx,x-c.x));
            const v=c.y+max(-ry,min(ry,y-c.y));
            const elbow=abs(sin(b.angle))>.8 ? [u,y] : [x,v];
            if (walk(a,[[x,y],elbow,[u,v]],width,'court-walk')) continue;
            // 正面有院墙时，沿墙外转入正门，避免步道顶着墙。
            if (y>c.y+c.d*.5 && abs(x-c.x)<c.w*.5) {
                const laneY=min(y,c.y+c.d*.526);
                if (walk(a,[[x,y],[x,laneY],[c.x,laneY],[c.x,c.y+c.d*.475]],width,'court-walk')) continue;
            }
            walk(a,[[x,y],[u,v]],width*.75,'court-walk');
        }
        if (['tundra','ice','desert'].includes(a.sk.landscape?.zone)) return;
        const r=min(3.6,a.m*.024);
        if(r>=1.3) for(const side of sides) {
            for(const t of [-.35,-.185,.085,.251,.36])
                a.tree(c.x+side*c.w*.413,c.y+c.d*t,r,'landscape');
        }
    }

    function compose(a,drawCore) {
        a.plan.courts=[];
        const {p}=a;
        if (p.mode==='gate' || p.opt.kind==='grand-gate' || p.opt.kind==='covered-bridge' || p.opt.kind==='grand-bridge'
            || a.m<34) {
            drawCore();
            return;
        }
        const rng=mkRng(hash32(p.seed+':compound'));
        const layout=survey(a,rng);
        const {form,base,core,bays}=layout;
        a.plan.arrangement=form;
        pave(a,core);
        mainCourt(a,core,drawCore);
        entrance(a,core);
        const pool=families[base];
        const first=specific[p.protoId] || pool[0];
        const mix=pool.filter(id=>id!==first);
        const tradition=G.TownCivicPrefabs.traditions[a.sk.params?.tradition || p.culture];
        const regional={water:'water',garden:'garden',veranda:'spring',stars:'dial',grove:'garden',
            terraces:'shrine',steps:'shrine',forum:'lecture',camp:'lodge',hearth:'residence'}[tradition[2]];
        for(let i=mix.length-1;i>0;i--){
            const j=Math.floor(rng()*(i+1));
            [mix[j],mix[i]]=[mix[i],mix[j]];
        }
        if (mix.includes(regional) && rng()<.57) mix.unshift(...mix.splice(mix.indexOf(regional),1));
        if (layout.sign<0) bays.reverse();
        const types=[first,...mix];
        for(const bay of bays) {
            const kind=types[a.plan.courts.length%types.length];
            layCourt(a,kind,bay);
        }
        if (a.plan.courts.length) paths(a,core);
    }

    // 史前遗址靠陪葬区、观测石列或圣林组织，始终保留中央图案与观测缺口。
    function ancient(a) {
        if (!a.p.isWild) return;
        const {compoundR:r,protoId:id}=a.p;
        const rng=mkRng(hash32(a.p.seed+':ritual'));
        const angle=rng()*PI, sign=rng()<.5 ? 1 : -1;
        const rule={zone:'annex',role:'ritual-group'};
        const stone=(x,y)=>a.stone(x,y,min(4,r*.014),7+rng()*5,rule);
        const burial=id==='tomb-dolmen' || id==='tomb-kurgan';
        if (id==='monu-geoglyph') {
            for (const s of sides) for (const t of sides) {
                const x=s*r*.61,y=t*r*.555;
                stone(x,y);
                stone(x+s*r*.046,y);
            }
            return;
        }
        for (const s of sides) {
            const t=angle+s*(1.26+rng()*.29), x=r*.625*cos(t), y=r*.625*sin(t);
            if (burial) {
                if (id==='tomb-dolmen' && s===sign) {
                    a.box('dolmenChamber',x,y,r*.132,r*.092,[a.height*.55],rule);
                } else a.mound(x,y,r*.068,false,rule,false);
                for (const k of [-1,0,1]) stone(x+k*r*.066,y+r*.106);
            } else if (id==='sanc-tree' || id==='sanc-henge' && s===sign) {
                a.circle(x,y,r*.094,'henge',{stones:8,solsticeAngle:t+PI},rule);
                if (id==='sanc-tree') {
                    a.tree(x,y,r*.039,'annex');
                    for (const k of [-1,0,1]) a.tree(x+k*r*.081,y-r*.146,r*.028,'annex');
                } else a.mound(x,y,r*.033,false,rule,false);
            } else {
                for (const k of [-2,-1,0,1,2]) stone(x-k*r*.06*sin(t),y+k*r*.06*cos(t));
                a.mound(x*.864,y*.864,r*.044,false,rule,false);
            }
        }
        if (id==='sanc-henge' || burial) {
            const axis=id==='sanc-henge' ? -PI/4-a.entry.frame.angle : angle;
            for(const s of sides) for(let j=0;j<4;j++) {
                const u=r*(.401+j*.108),v=r*s*.047;
                stone(u*cos(axis)-v*sin(axis),u*sin(axis)+v*cos(axis));
            }
        }
    }

    G.TownWonderCompounds={compose,ancient};
})(globalThis);
