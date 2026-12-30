/* 各层沿用地图镜头。栅格只表示本层地质，城址、道路与国界均读取本层推演。 */
interface DeepMapScope {
    Timeline: any;
    DeepRelief: any;
    City: any;
    CompoMap: any;
    Edges: any;
    MapView: any;
    Studio: any;
    DeepMap: any;
    [key: string]: any;
}

(function (G: DeepMapScope) {
    'use strict';
    const stage=document.getElementById('stage')!;
    const $ = (id: string): any => document.getElementById(id);
    const el=(tag: 'canvas',id: string)=>{
        const n=document.createElement(tag);
        n.id='deep-'+id;
        n.hidden=true;
        stage.append(n);
        return n;
    };
    const canvas=el('canvas','map');
    const keys:Record<string,string>={surface:'地表',cave:'地下',seabed:'海底'};
    const views:Record<string,string>={land:'平面',lens:'透视',split:'对照'};
    const topics: Record<string, string>={terrain:'地形与水系',wonders:'奇观与魔法地形',pop:'人口分布',species:'物种分布',culture:'文明影响范围',language:'语言影响范围',
        religion:'宗教影响范围',country:'国家疆域',govern:'实际治理',system:'行政制度',army:'军制',alliance:'同盟',province:'省份疆域',dejure:'法理疆域',trade:'贸易地图'};
    const ctx=canvas.getContext('2d')!;
    let app: any,kind: string='',layer: any=null,year=0,mode='land',topic='terrain',active=-1,token=0,inHistory=false;
    let point: any,relief: any,political: any,chains: any,borders: any,frames:number[]=[],marks: any,frame=-1;
    interface DeepViewport {
        W:number; vw:number; vh:number; dpr:number;
        view:{x:number;y:number;s:number};
        zoomRel():number;
        copies():number[];
        terrain3d:{ deepSymbol(design:ReliefTown,gx:number,gy:number):TerrainPlacement|null };
    }
    interface Town {
        id:number; name:string; x:number; y:number; year:number;
        province:number; country:number; capital:boolean; aquatic:boolean;
    }
    type Projection=(gx:number,gy:number)=>[number,number];
    type Label={x:number;y:number;id:number;r:number;top:number;bottom:number;text:number};
    const store=new Map(), labels:Label[]=[];
    const opaque=()=>!!layer && (app.map.terrain3d?.active || mode!=='split' && mode!=='lens');
    function syncTerrain(){
        if(!layer)return;
        const mv=app.map, raised=!!mv.terrain3d?.active;
        canvas.hidden=raised||!!mv.detail?.inTerrain;
        if(raised){
            painted='';
            if(mode!=='land'){
                mode='land';point=null;
            }
        }
    }
    // 以格心对齐本层岩床。海床叠合两倍密度的实测海湾，陆地只保留压低的参照起伏。
    // 地形引擎会裁平负高程，故仅在上传前平移基准。原始标高和水深仍供点查。
    function terrainGrid(){
        const {W:fullW,H:fullH}=app.map;
        const {W,H,height,terrain,topography}=layer;
        const sea=kind==='seabed', w=sea?2*W:W,h=sea?2*H:H;
        const z=new Float32Array(w*h);
        let low=Infinity,high=-Infinity;
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
            const j=y*w+x, i=sea?(y>>1)*W+(x>>1):j, t=terrain[i];
            if(sea){
                const local=topography[j];
                z[j]=local>0?local*.12:local*.66+height[i]*.34-(t===4?530:0);
            }else z[j]=height[i]+(t===0?390:t===4||t===5?-86:0);
            low=Math.min(low,z[j]);high=Math.max(high,z[j]);
        }
        const scale=Math.min(1,9000/Math.max(1,high-low));
        for(let i=0;i<z.length;i++)z[i]=32+(z[i]-low)*scale;
        if(w===fullW && h===fullH)return {full:z,fullW,fullH};
        const full=new Float32Array(fullW*fullH);
        const left=new Int32Array(fullW),right=new Int32Array(fullW),mix=new Float32Array(fullW);
        for(let x=0;x<fullW;x++){
            const u=(x+.5)*w/fullW-.5,a=Math.floor(u);
            left[x]=wrap(a,w);right[x]=(a+1)%w;mix[x]=u-a;
        }
        for(let y=0;y<fullH;y++){
            const v=Math.min(h-1,Math.max(0,(y+.5)*h/fullH-.5));
            const a=Math.floor(v),p=a*w,q=Math.min(h-1,a+1)*w,dy=v-a;
            for(let x=0;x<fullW;x++){
                const l=left[x],r=right[x],dx=mix[x];
                const lo=z[p+l]*(1-dx)+z[p+r]*dx,hi=z[q+l]*(1-dx)+z[q+r]*dx;
                full[y*fullW+x]=lo+(hi-lo)*dy;
            }
        }
        return {full,fullW,fullH};
    }
    let lastView='',painted='',settle=0,lensFrame=0;
    function syncSurface(){
        if(opaque())app.map.cancelTiles();
        else app.map.scheduleFrame();
    }
    const fmt=(n: number): string=>Math.round(n).toLocaleString('zh-CN');
    const esc=(s: unknown)=>String(s ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
    const wrap=(x: number,w: number): number=>x-Math.floor(x/w)*w;
    const cityName=(c: { id: number; name: string }): string=>kind && app?.nameOf ? app.nameOf('deep:'+kind+':'+c.id, c.name) : c.name;
    const historyTopics:Record<string,string>={state:'country',alliance:'alliance',prov:'province',dejure:'dejure',sys:'system',army:'army',pop:'pop',culture:'culture',religion:'religion',trade:'trade'};
    function distance(r:number,s:number){
        const {cx,cy,FW}=layer.history;
        const dx=wrap(cx[s]-cx[r]+FW/2,FW)-FW/2;
        const cos=Math.sin(Math.PI*(cy[s]+cy[r])/(2*layer.history.FH));
        return Math.hypot(dx*cos,cy[s]-cy[r])*app.map.kmPerGrid;
    }
    function spaces(){
        const magic=app?.data?.cfg?.magic;
        if(!magic?.enabled||!(magic.cave||magic.seabed))return null;
        return {current:kind||'surface',choices:Object.entries(keys).filter(([k])=>k==='surface'||magic[k]),
            views:layer&&!app.map.terrain3d?.active?Object.entries(views):[],mode};
    }
    // 地下和海底的选址使用本层格心，不能拿地表行政区号当作奇观位置。
    const sights: {site:DeepLandmark; x:number; y:number; r:number; top:number; bottom:number; text:number}[]=[];
    let selectedSight=-1;
    const visibleSights=():DeepLandmark[]=>layer.wonders.filter((n:DeepLandmark)=>n.year<=year);
    function locateSight(index:number){
        const n:DeepLandmark|undefined=layer?.wonders[index];
        if(!n || n.year>year || pendingLayer)return;
        G.Timeline.pause();
        if(inHistory){
            if(n.city!==undefined)G.Timeline.inspectCity(n.city);
        }else topic='wonders';
        selectedSight=n.index;
        active=-1;
        if(!opaque()){mode='land';syncSurface();}
        point=null;
        refresh();
        const zoom=n.cells ? 17 : 42;
        app.map.flyTo((n.x+.5)*layer.f,(n.y+.5)*layer.f,zoom);
    }
    const ageOf=(site:DeepLandmark):'whole'|'ruin'|'lost'=>G['DataWonders'].deepChange(site,year)?.state??'whole';
    const conditionOf=(n:DeepLandmark)=>({whole:'完好',ruin:'废墟',lost:'旧址'})[ageOf(n)];
    function sightDetail(id:string){
        const n=visibleSights().find(s=>String(s.y*layer.W+s.x)===id);
        if(!n)return null;
        const city=n.city===undefined?null:layer.cities[n.city];
        const facts=[['位置',keys[kind]],['类型',n.category],['地形',layer.legend[layer.terrain[Number(id)]].name]];
        if(city){
            const change=G['DataWonders'].deepChange(n,year);
            facts.push(['建造城市',cityName(city)],['落成',n.year+' 年'],['保存状况',conditionOf(n)]);
            if(change)facts.push(['最近变迁',change.year+' 年']);
        }
        facts.push(['选址',n.condition],['形制',n.desc]);
        return {kind:city?'wonder':'natural',deep:kind,id,index:n.index,name:n.name,item:n,facts,year,
            x:(n.x+.5)*layer.f,y:(n.y+.5)*layer.f,radius:city?440:1100};
    }
    function visitSight(index:number){
        const n:DeepLandmark|undefined=layer?.wonders[index];
        if(!n || n.year>year || pendingLayer)return;
        const target=sightDetail(String(n.y*layer.W+n.x));
        if(!target)return;
        G.Timeline.pause();
        const city=n.city===undefined?null:layer.cities[n.city];
        if(city && n.x===city.x && n.y===city.y){
            const host=G.City.deepSite(n.city);
            if(host)app.map.detail.go(host,undefined,target);
        }else app.map.detail.go(target);
    }
    function sightAt(x:number,y:number) {
        return sights.find(l=>Math.abs(l.x-x)<=l.r && y>=l.y-l.top && y<=l.y+l.bottom ||
            l.text>0 && Math.abs(x-l.x)<=l.text/2 && Math.abs(y-l.y-l.bottom-12)<10)?.site;
    }
    function drawSights(c:CanvasRenderingContext2D,mv:DeepViewport,occupied:number[][],project?:Projection){
        const focus=topic==='wonders', level=mv.zoomRel();
        if(!focus && (inHistory ? topic!=='country'||level<4 : topic!=='terrain'))return;
        const {view:v}=mv, f:number=layer.f;
        const sorted=visibleSights().sort((a,b)=>Number(b.index===selectedSight)-Number(a.index===selectedSight)||
            Number(b.category==='远古巨景')-Number(a.category==='远古巨景'));
        for(const k of project?[0]:mv.copies()){
            const screen=(u:number,w:number):[number,number]=>project ? project(nearX(mv,u*f),w*f)
                : [v.x+(u*f+k*mv.W)*v.s,v.y+w*f*v.s];
            for(const n of sorted){
                const selected=n.index===selectedSight;
                const [x,y]=screen(n.x+.5,n.y+.5);
                const span=Math.min(365,(focus?36:25)+level*7);
                const r=span*.44;
                if(x<-r || x>mv.vw+r || y<-r || y>mv.vh+span)continue;
                if(!selected && (labels.some(l=>Math.hypot(l.x-x,l.y-y)<l.r+r)||
                    sights.some(l=>Math.hypot(l.x-x,l.y-y)<l.r+r)))continue;
                const formSeed=LandmarkKits.seed(layer.seed,n.y*layer.W+n.x), age=ageOf(n);
                const form=project && mv.terrain3d.deepSymbol({
                    tradition:kind==='cave'?'dwarven':'astral',landform:n.proto,formSeed,age,rank:2,variant:0,port:false
                },nearX(mv,(n.x+.5)*f),(n.y+.5)*f);
                if(form?.hidden)continue;
                // 高耸或悬挂的造型从正上方只能看见一个盖，留出观察立面的角度。
                const plan=focus && level>20 && LandmarkKits.height(n.proto,formSeed,age)<8;
                if(!form)LandmarkKits.draw(c,n.proto,x,y,span,plan?'plan':'atlas',age,formSeed);
                const mark={site:n,x,y,r:form?.radius??r,top:form?.top??(plan?r:span*.8),
                    bottom:form?.bottom??(plan?r:span*.29),text:0};
                sights.push(mark);
                if(!focus && level<2.4)continue;
                c.font=(selected?'bold 15px':'bold 13px')+' "Microsoft YaHei", sans-serif';
                const mid=y+mark.bottom+12, w=c.measureText(n.name).width+6, start=x-w/2;
                if(!selected && occupied.some(([left,my,len])=>Math.abs(my-mid)<19 && left<start+w && start<left+len))continue;
                c.lineWidth=3.6;c.strokeStyle='#142133ea';c.fillStyle=selected?'#ffe49b':n.magic?'#edf9ff':'#fff2d3';
                c.lineJoin='round';c.textBaseline='middle';c.textAlign='center';
                c.strokeText(n.name,x,mid);c.fillText(n.name,x,mid);
                occupied.push([start,mid,w]);mark.text=w;
            }
        }
    }
    function summary(){
        if(!layer)return null;
        const towns=layer.cities.filter((c:Town)=>c.year<=year);
        const number=layer.countries.filter(alive).length;
        const provinces=layer.provinces.filter((p:{year:number})=>p.year<=year).length;
        const wonders=visibleSights().map(n=>({name:n.name,index:n.index,category:n.category,selected:n.index===selectedSight,
            detail:n.index===selectedSight ? (n.city===undefined?'':conditionOf(n)+' · ')+n.condition+'。'+n.desc+'。' : '',
            town:n.city===undefined?'':cityName(layer.cities[n.city])+' · '+n.year+' 年落成',city:n.city}));
        return {label:keys[kind],topic,title:topics[topic],wonders,
            summary:number+' 个国家 · '+provinces+' 个省份 · '+towns.length+' 座城市',
            topics:Object.keys(topics).filter(k=>k!=='army'&&k!=='alliance'),historyTopics:Object.keys(historyTopics),
            residents:topic==='species'?residents():[],population:towns.reduce((sum:number,c:Town)=>sum+atDate(c).pop,0),
            empty:towns.length?'':emptyMessage()};
    }
    type SearchHit={index:number;name:string;kind:string;country?:number;province?:boolean;wonder?:boolean};
    function search(query:string){
        const q=query.trim();
        if(!layer || !q)return [];
        const hits:SearchHit[]=[];
        for(const n of visibleSights())if(n.name.includes(q)||n.category.includes(q))
            hits.push({index:n.index,name:n.name,kind:n.category,wonder:true});
        for(const c of layer.cities){
            const cn=cityName(c);
            if(c.year<=year && (cn.includes(q) || c.name.includes(q)))
                hits.push({index:c.id,name:cn,kind:c.type});
        }
        for(const civ of layer.cultures)if(civ.year<=year){
            for(const [name,label] of [[civ.name,'文明'],[civ.language,'语言'],[civ.religion,'宗教']]){
                if(name.includes(q)&&!hits.some(h=>h.name===name))hits.push({index:civ.origin,name,kind:label});
            }
        }
        for(const p of layer.provinces)if(p.year<=year && p.name.includes(q))
            hits.push({index:p.capital,name:p.name,kind:'省份',province:true});
        for(const n of layer.countries)if(alive(n) && n.name.includes(q))
            hits.push({index:atDate(n).capital,name:n.name,kind:'国家',country:n.id-1});
        return hits.sort((a,b)=>Number(b.name===q)-Number(a.name===q)).slice(0,80);
    }
    function locateResult(hit:SearchHit){
        if(hit.wonder){locateSight(hit.index);return;}
        if(hit.country===undefined&&!hit.province){locate(hit.index);return}
        if(!inHistory)setTopic(hit.province?'province':'country');
        locate(hit.index,false);
        if(!inHistory)return;
        if(hit.province)G.Timeline.openProv(hit.index+1);
        else G.Timeline.setFocus(hit.country);
    }
    // 专题与对照方式独立。切换本层行政区划不触发地表换图，也不重新推演本层。
    function setTopic(key:string){
        if(!layer || !Object.hasOwn(topics,key))return false;
        if(topic!==key){
            if(key!=='wonders')selectedSight=-1;
            topic=key;
            refresh();
        }
        return true;
    }
    function action(key:string){
        if(key.startsWith('space:')){void open(key.slice(6));return}
        if(!layer||pendingLayer)return;
        if(key.startsWith('topic:'))setTopic(key.slice(6));
        else if(key.startsWith('sight:'))locateSight(Number(key.slice(6)));
        else if(key.startsWith('visit:'))visitSight(Number(key.slice(6)));
        else if(key.startsWith('host:'))locate(Number(key.slice(5)));
        else if(key.startsWith('view:')){
            const next=key.slice(5);
            if(!Object.hasOwn(views,next))return;
            mode=next;point=null;syncSurface();refresh();
        }
    }
    function refresh(){
        app.onDeepChange?.();
        app.refreshLegend();
        app.map.draw();
    }
    function surface(){
        ++token;pendingLayer=null;
        if (lensFrame) { cancelAnimationFrame(lensFrame); lensFrame = 0; }
        if (inHistory) {
            inHistory = false;
            document.body.classList.remove('deep-history');
        }
        if(!kind){
            return;
        }
        app.resetMapRoute?.();
        app.map.detail?.menu?.(false);
        app.map.detail?.exit?.();
        canvas.hidden=true;
        kind='';layer=relief=political=chains=borders=point=marks=null;frames=[];
        labels.length = sights.length = 0;selectedSight=-1;
        mode = 'land';
        clearTimeout(settle);settle=0;
        lastView=painted='';
        syncSurface();
        active=-1;
        if(G.Timeline.on)G.Timeline.syncAtlas();
        app.onDeepChange?.();
        app.refreshLegend();
        app.map.draw();
    }
    function reset(a: any){
        surface();
        app=a; store.clear();
    }
    let pendingLayer:string|null=null;
    async function open(k:string):Promise<void>{
        if(k==='surface')return surface();
        if(!app?.data?.cfg?.magic?.[k] || k===pendingLayer)return;
        if(k===kind) {
            if(pendingLayer){
                ++token;pendingLayer=null;
            }
            return;
        }
        pendingLayer=k;
        const seq=++token;
        // 允许在三维地形中切层。等待期间从平面切入三维时，旧请求不得接管新视图。
        const startedInTerrain=!!app.map?.terrain3d?.active;
        G.Timeline.pause();
        try {
            if(!store.has(k))app.toast?.(k==='cave'?'正在载入地下地图…':'正在载入海底地图…');
            const data=store.get(k) || (await app.call('deepAtlas',{layerKind:k})).data;
            if(seq!==token) return;
            const townView = G['TownView'] as { isOpen?: boolean } | undefined;
            if(G.Studio?.isOpen || townView?.isOpen || app.map?.terrain3d?.active && !startedInTerrain ||
                (typeof document!=='undefined' && (document.body?.classList?.contains?.('atlas-overview') || !document.getElementById('globeWrap')?.hidden))) {
                pendingLayer=null;
                return;
            }
            // 先完成可能失败的预处理，避免坏数据污染缓存或覆盖正在看的图层。
            const nextFrames=data.history?.human.snapshots.map((s:{year:number})=>s.year)??[];
            const nextMarks=landmarks(data);
            const nextRelief=G.DeepRelief.bake(data,data.year,'terrain');
            pendingLayer=null;
            store.set(k,data);
            if(!layer){
                mode='land';
                topic=Object.hasOwn(topics,app.topic())?app.topic():'terrain';
            }
            app.resetMapRoute?.();
            app.map.detail?.menu?.(false);
            app.map.detail?.exit?.();
            kind=k;layer=data;year=data.year;active=selectedSight=-1;labels.length=sights.length=0;
            point=political=chains=borders=null;
            frames=nextFrames;
            frame=frames.length-1;
            marks=nextMarks;
            relief=nextRelief;
            canvas.hidden=false;
            app.onHover(null);
            syncSurface();
            if(G.Timeline.on)G.Timeline.syncAtlas();
            refresh();
        }catch (e: unknown){
            if(seq!==token)return;
            pendingLayer=null;
            if(!kind) surface();
            app.toast?.('地图载入失败 · '+(e instanceof Error ? e.message : String(e)));
        }
    }
    const alive=(n:{year:number;died?:number})=>n.year<=year && (!n.died||n.died>year);
    function atDate(t: any,date=year){
        if(!t?.timeline)return;
        let lo=0,hi=t.timeline.length;
        while(lo<hi){
            const mid=(lo+hi)>>>1;
            if(t.timeline[mid].year<=date)lo=mid+1;else hi=mid;
        }
        return t.timeline[lo-1];
    }
    function emptyMessage(){
        return !layer.species.length?'没有种族可在'+keys[kind]+'定居。':'这一时期本层暂无聚落。';
    }
    // 各城及本层人口取同一年度快照，迁徙之后的构成不能套用到往年。
    function breakdown(composition: any){
        return layer.species.map((s: any,i: any)=>({name:s.label,color:'rgb('+s.color.join(',')+')',pop:composition[i]}))
            .filter((s: any)=>s.pop>0).sort((a: any,b: any)=>b.pop-a.pop);
    }
    function residents(){
        const counts=layer.species.map(()=>0);
        for(const n of layer.countries)if(alive(n)){
            const state=atDate(n);
            for(let i=0;i<counts.length;i++)counts[i]+=state.composition[i];
        }
        return breakdown(counts);
    }
    function locate(i:number,show=true){
        const t=layer?.cities[i];
        if(!t||pendingLayer||t.year>year)return;
        G.Timeline.pause();
        active=i;
        if(!opaque()){mode='land';syncSurface()}
        point=null;
        if(show&&!inHistory){G.City.openDeep(kind,i);return}
        if(show)G.Timeline.inspectCity(i);
        app.map.flyTo((t.x+.5)*layer.f,(t.y+.5)*layer.f,Math.max(5,Math.min(12,app.map.zoomRel())));
    }
    type Reign = [number,string,string,number,number,string,string,number,string];
    function rulerNumber(p:number,date=year):number{
        const rows=layer.history.polities[p].rulers;
        return rows.findLastIndex((r:Reign)=>r[0]<=date);
    }
    function office(id:number){
        const city=layer?.cities?.[id],s=atDate(city);
        if(!s || !(s.country > 0))return null;
        const p=s.country-1,h=layer.history,q=h?.polities?.[p];
        if(!q)return null;
        const i=rulerNumber(p),r=i>=0?q.rulers?.[i]:null;
        const army=G['MilitaryUI'],guard=army.garrisonOf(h,{region:id+1,owner:p,pop:s.pop,capital:s.capital,time:year,walls:s.walls});
        const houseRow = r && Array.isArray(q.houses) ? q.houses[r[3]] : null;
        return {p,i,r,house:houseRow?.[2] || '',leader:r?r[2]+' '+r[1]:'',system:army.sysName(guard.sys),guard:guard.total};
    }
    function legend(scaleLegend: any){
        $('currentKey').hidden=true;
        $('legendTitle').textContent=keys[kind]+topics[topic]+'图例';
        if(topic==='wonders'){
            const n:DeepLandmark|undefined=layer.wonders[selectedSight];
            $('legend').innerHTML=n && n.year<=year ?
                '<h5>'+esc(n.name)+' · '+esc(n.category)+(n.city===undefined?'':' · '+conditionOf(n))+'</h5><p>'+esc(n.condition)+'。'+esc(n.desc)+'。</p>' :
                '<h5>本层共 '+visibleSights().length+' 处</h5><p>点选名称定位，再点标记或「进入实景」。</p>';
            return;
        }
        if(topic==='species'){
            const people=residents();
            $('legend').innerHTML=people.length?'<h5>各城主要种族</h5><div class="sw">'+
                people.map((s: any)=>`<span><i style="background:${s.color}"></i><em>${esc(s.name)}</em></span>`).join('')+
                '</div><p>按各城人口最多的种族着色。</p>':'<p>'+emptyMessage()+'</p>';
            return;
        }
        if(topic!=='terrain'){
            if(topic==='army'){
                const keys=new Set<string>();
                for(const n of layer.countries)if(alive(n))keys.add(G['MilitaryUI'].msysAt(layer.history,n.id-1,year));
                $('legend').innerHTML='<h5>军制</h5><div class="sw">'+[...keys].map(k=>'<span><i style="background:rgb('+G.DeepRelief.categoryColor(k).join(',')+')"></i><em>'+esc(G['MilitaryUI'].sysName(k))+'</em></span>').join('')+'</div><p>点选国家，在「兵制与战史」中查看驻地和历次战役。</p>';
                return;
            }
            const notes:Record<string,string>={pop:'颜色由浅至深表示各城人口由少至多。',culture:'按城内人口最多的文明着色。',language:'按当地主要文明的语言着色。',religion:'按当地主要文明的信仰着色。',govern:'暖色为控制较弱地区，蓝绿色为控制较强地区。按通达性与征调能力计算。',system:'同色表示实行同一政体。',dejure:'各省以建省时的所属国家着色，实线为当年国界。',trade:'金线表示当期运粮商路，线越粗运量越大。'};
            if(notes[topic]){
                $('legend').innerHTML='<h5>'+keys[kind]+topics[topic]+'</h5><p>'+notes[topic]+'</p>';
                return;
            }
            $('legend').innerHTML='<h5>'+keys[kind]+topics[topic]+'</h5><div class="deep-symbols"><span>━ 国界</span><span>┄ 省界</span><span>'+G['MapIcons'].svgCity('capital')+' 都城</span><span>'+G['MapIcons'].svgCity('city')+' 城市</span></div><p>点选城市进入实景，切换到历史查看国家沿革。</p>';
            return;
        }
        const {title,stops,marks}=G.DeepRelief.legend(layer);
        const lo=stops[0].value, hi=stops[stops.length-1].value;
        const ramp={lo,hi,stops:stops.map((s: { value: number; color: string })=>[s.value,s.color])};
        const icons: Record<string,string>={'实岩墙':'▦','地下河':'∿','地下湖':'●','地热洞':'▲','菌田':'✤','非海床':'▰','海沟':'∨','热泉':'♨','海藻林':'✤','强流带':'≈'};
        const ticks=kind==='cave'?[lo,0,-3500,hi]:[lo,2500,5000,hi];
        const bands=scaleLegend(title+'（米） · '+(kind==='cave'?'高 → 低':'浅 → 深'),ramp,ticks.map(v=>[v,String(v)]));
        $('legend').innerHTML=bands+'<div class="deep-symbols">'+marks.filter((g: { name: string; color: string })=>g.name!=='晶矿脉'&&g.name!=='珊瑚礁').map((g: { name: string; color: string })=>`<span><b style="color:${g.color}">${icons[g.name]}</b>${esc(g.name)}</span>`).join('')+'</div>';
        const samples=kind==='cave'?[[10,'古洞口'],[8,'晶矿脉']]:[[11,'珊瑚礁'],[9,'晶矿脉']];
        const key=document.createElement('div');
        key.className='deep-symbols deep-marks';
        for(const [slot,name] of samples){
            const item=document.createElement('span'),image=document.createElement('canvas');
            image.width=68; image.height=68;
            const c=image.getContext('2d')!;
            c.scale(2,2);
            G.CompoMap.drawFeature(c,slot,17,32,31);
            item.append(image,String(name));key.append(item);
        }
        $('legend').append(key);
    }

    const startYear=()=>1;
    let mapTopic='terrain';
    function historyMode(enabled:boolean){
        if(enabled===inHistory)return;
        inHistory=enabled;
        document.body.classList.toggle('deep-history',enabled);
        if(enabled)mapTopic=topic;
        else if(layer){
            topic=mapTopic;political=null;active=-1;
            historyYear(layer.year);
            refresh();
        }
        app.onDeepChange?.();
    }
    function historyYear(y:number){
        const prev=year;
        year=y;
        let index=frames.length-1;
        while(index>=0&&frames[index]>year)index--;
        if(frame===index)return false;
        if(layer.cities.some((t:Town)=>{
            const a=atDate(t,prev), b=atDate(t);
            return a?.country!==b?.country || a?.province!==b?.province;
        }))borders=political=null;
        else if(topic!=='country'&&topic!=='province')political=null;
        frame=index;
        if(layer.cities[active]?.year>year)active=-1;
        app.onDeepChange?.();
        return true;
    }
    // 用实际着色的聚落腹地提取曲线。年表切换时只更改曲线归属，不重复扫描整幅图。
    function borderPaths(mv: any){
        if(!chains){
            const field=G.DeepRelief.field(layer);
            // 与地表排除海岸的规则一致。岩墙、陆地和海沟等无腹地格不画成行政线。
            chains=G.Edges.chains(field.seat,field.W,field.H,(a: any,b: any)=>a>0&&b>0);
            const q=mv.W/field.W;
            for(let i=0;i<chains.pts.length;i++)chains.pts[i]*=q;
        }
        const {A,B,pts,off}=chains, visible=layer.cities.map((c:Town)=>atDate(c));
        const province=mv.newPath(),country=mv.newPath(),frontier=mv.newPath();
        for(let k=0;k<A.length;k++){
            const a=visible[A[k]-1],b=visible[B[k]-1];
            if((!a&&!b) || (a&&b&&a.province===b.province))continue;
            const path=!a||!b?frontier:a.country!==b.country?country:province;
            G.MapView.traceLine(path,pts.subarray(off[k],off[k+1]),mv.W);
        }
        return {country,province,frontier};
    }
    function drawBorders(c: any,mv: any){
        if(!borders)borders=borderPaths(mv);
        const {x,y,s}=mv.view, paths=Object.values(borders);
        const west=Math.min(0,...paths.map((p: any)=>p.west??0)),east=Math.max(mv.W,...paths.map((p: any)=>p.east??mv.W));
        c.save();c.lineJoin=c.lineCap='round';
        for(const k of mv.lineCopies(west,east)){
            const left=x+k*mv.W*s;
            const visible=(p: any)=>p._view?p._view(-left/s,-y/s,(mv.vw-left)/s,(mv.vh-y)/s):p;
            c.setTransform(mv.dpr*s,0,0,mv.dpr*s,mv.dpr*left,mv.dpr*y);
            if(topic==='province'||mv.level()>=2)mv.strokeProvinces(c,1/s,visible(borders.province));
            mv.strokeCountries(c,1/s,visible(borders.country),visible(borders.frontier));
        }
        c.restore();
    }
    // 随地貌挑少量版画锚点，洞口取狭道接入主洞厅的过渡处。
    function landmarks(d: { W:number; H:number; seed:number; kind:string; terrain:ArrayLike<number> }){
        const list=[],{terrain,seed,W,H}=d;
        for(let y=1;y<H-1;y++)for(let x=0;x<W;x++){
            const i=y*W+x,t=terrain[i],mix=Math.imul(i^seed,0x9e3779b1)>>>0;
            let slot;
            if(t===(d.kind==='cave'?8:7))slot=8+(mix>>>31);
            else if(d.kind==='seabed'&&t===3)slot=11;
            else if(d.kind==='cave' && t===3 && (terrain[i-W]===1||terrain[i+W]===1||
                terrain[y*W+wrap(x-1,W)]===1||terrain[y*W+wrap(x+1,W)]===1))slot=10;
            else continue;
            if(mix%5===0)list.push({x:x+.5,y:y+.5,slot,mix});
        }
        return list.sort((a,b)=>a.mix-b.mix);
    }
    function drawMarks(c:CanvasRenderingContext2D,mv:DeepViewport,s:number,occupied:number[][],project?:Projection){
        const z=mv.zoomRel();
        if(z<2.3||topic!=='terrain')return;
        const size=Math.min(49,24+1.8*z),width=s*layer.W,done:number[][]=[];
        for(const p of marks){
            const [x,y]=project?project(nearX(mv,p.x*layer.f),p.y*layer.f):
                [wrap(mv.view.x+p.x*s,width),mv.view.y+p.y*s];
            if(x<0||x>mv.vw||y<0||y>mv.vh)continue;
            if(occupied.some(([u,v,w])=>x>u-size*.62&&x<u+w+size*.62&&Math.abs(y-v)<size+8))continue;
            if(labels.some(({x:u,y:v})=>Math.abs(x-u)<size&&Math.abs(y-v)<size))continue;
            if(done.some(([u,v])=>Math.hypot(x-u,y-v)<Math.max(110,size*3)))continue;
            G.CompoMap.drawFeature(c,p.slot,x,y+size*.28,size);
            done.push([x,y]);
            if(done.length>=Math.ceil(mv.vw*mv.vh/62000))break;
        }
    }

    function draw(){
        const m=app?.data?.cfg?.magic;
        if(!m?.enabled || !(m.cave||m.seabed))return;
        const hide=!!G.Studio?.active||!$('globeWrap').hidden;
        if(hide&&kind)surface();
        if(!layer)return;
        syncTerrain();
        if(canvas.hidden)return;
        const mv=app.map,v=mv.view,{W,f}=layer;
        const s=v.s*f,dpr=mv.dpr,w=mv.vw,h=mv.vh;
        if(canvas.width!==mv.cv.width || canvas.height!==mv.cv.height){
            canvas.width=mv.cv.width;canvas.height=mv.cv.height;
        }
        if(inHistory)active=G.Timeline.selectedCity;
        const c=ctx, lens=mode==='lens', split=mode==='split';
        const [mx,my]=point || [w/2,h/2],radius=Math.min(w*.32,h*.31,230);
        const view=[v.x,v.y,s,w,h,dpr].join(':');
        // 连续滚动与惯性移动期间只变换已烘焙的底图，停稳后才绘制近景高程瓦片。
        if(lastView && view!==lastView){
            clearTimeout(settle);
            settle=setTimeout(()=>{settle=0;draw()},140);
        }
        lastView=view;
        const detailed=!settle && (topic==='terrain'||topic==='wonders') && W*s*dpr>=relief.width*1.64;
        const key=[kind,topic,mode,view,frame,active,selectedSight,mv.baseRevision,mx,my,detailed,G.CompoMap.ready()].join('|');
        if(key===painted&&!mv.detail?.active&&!inHistory)return;
        if(mv.detail?.opaque){mv.detail.paint(c);painted='';return;}
        c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
        c.save();c.beginPath();
        if(lens)c.arc(mx,my,radius,0,Math.PI*2);
        else c.rect(split?w/2:0,0,w,h);
        c.clip();
        drawTerrain(mv,c,detailed);
        drawLabels(mv,c);
        if(!mv.detail?.active)app.drawTools?.(c,mv,mv.copies());
        if(inHistory&&!mv.detail?.active){
            const army=G['MilitaryMap'], boxes:number[][]=[];
            const overlaps=(x:number,y:number,x2:number,y2:number)=>boxes.some(([a,b,u,v])=>x<u&&x2>a&&y<v&&y2>b);
            army.layout(mv,layer.history,year,()=>true,(box:number[])=>boxes.push(box),overlaps);
            c.setTransform(dpr,0,0,dpr,0,0);
            army.draw(c,mv);
            G['Person'].draw(c,mv,mv.copies(),year);
        }
        c.restore();
        if(lens||split){
            c.beginPath();c.strokeStyle='#fff0ca';c.lineWidth=2;
            if(lens)c.arc(mx,my,radius,0,Math.PI*2);else{c.moveTo(w/2,0);c.lineTo(w/2,h)}
            c.stroke();
        }
        if(mv.detail?.active)mv.detail.paint(c);
        painted=mv.detail?.active?'':key;
    }
    function drawTerrain(mv:DeepViewport,c:CanvasRenderingContext2D,detailed=true){
        if(!layer)return;
        const {W,H,f,roads}=layer,v=mv.view,s=v.s*f,w=mv.vw,h=mv.vh;
        c.save();
        c.setTransform(mv.dpr,0,0,mv.dpr,0,0);
        c.fillStyle=kind==='cave'?'#28272c':'#b8d2db';c.fillRect(0,0,w,h);
        const thematic=topic!=='terrain'&&topic!=='wonders';
        if(thematic && political?.topic!==topic)
            political={topic,img:G.DeepRelief.bake(layer,year,topic)};
        const img=thematic?political.img:relief;
        const step=W*s,top=v.y;
        const level=mv.zoomRel();
        const copies=mv.copies();
        for(const k of copies){
            if(detailed&&!thematic)G.DeepRelief.draw(c,layer,img,v.x+k*step,top,step+.25,H*s);
            else c.drawImage(img,v.x+k*step,top,step+.25,H*s);
        }
        if(['country','alliance','province','system','army','govern','dejure'].includes(topic))drawBorders(c,mv);
        if(inHistory&&topic==='alliance')G.Timeline.drawAllianceLinks(c,mv,copies);
        if(topic==='wonders'){c.restore();return;}
        if(inHistory&&!G.Timeline.showCities&&topic!=='trade'){c.restore();return}
        for(const k of copies){
            const left=v.x+k*step;
            c.lineJoin=c.lineCap='round';
            for(const road of roads){
                if(road.year>year)continue;
                const trade=road.shipments.find((t:{year:number})=>t.year===frames[frame]);
                if(topic==='trade'&&!trade)continue;
                const chosen=active===road.a||active===road.b;
                if(!chosen && level<1.4 && !trade)continue;
                c.beginPath();
                let last;
                for(const [x,y] of G.DeepRelief.path(layer,road)){
                    const u=left+(x+.5)*s,v=top+(y+.5)*s;
                    if(last==null || Math.abs(x-last)>W/2) c.moveTo(u,v);
                    else c.lineTo(u,v);
                    last=x;
                }
                const width=topic==='trade'?1+Math.min(4,trade.food/700):chosen?2.4:level>4?1.7:.85;
                if(level>4||chosen){
                    c.lineWidth=width+1.4;
                    c.strokeStyle=kind==='cave'?'#36231d91':'#14334085';
                    c.stroke();
                }
                c.lineWidth=width;
                c.strokeStyle=chosen||topic==='trade'?'#ffcc54':thematic&&level<=4?'#5b443cb5':kind==='cave'?'#f8dfaece':'#c4f6f0d1';
                c.stroke();
            }
        }
        c.restore();
    }
    function nearX(mv:DeepViewport,x:number){
        const cx=(mv.vw*.5-mv.view.x)/mv.view.s;
        return x+Math.round((cx-x)/mv.W)*mv.W;
    }
    function drawLabels(mv:DeepViewport,c:CanvasRenderingContext2D,project?:Projection){
        labels.length=sights.length=0;
        if(!layer||inHistory&&!G.Timeline.showCities)return;
        const {f}=layer,cities:Town[]=layer.cities;
        const v=mv.view,s=v.s*f,level=mv.zoomRel(),occupied:number[][]=[];
        const p=inHistory?G.Timeline.focus:-1;
        const alliances=inHistory&&topic==='alliance'?G.Timeline.alliances:null;
        const pact=alliances?.get(p)?.group;
        const ordered=topic==='wonders'?[]:cities.filter(t=>t.year<=year).map(t=>({...t,...atDate(t)})).sort((a,b)=>Number(b.id===active)-Number(a.id===active)||
            Number(b.capital)-Number(a.capital)||atDate(b).pop-atDate(a).pop);
        c.save();
        c.setTransform(mv.dpr,0,0,mv.dpr,0,0);
        for(const k of project?[0]:mv.copies()){
            for(const t of ordered){
                const focus=active===t.id;
                const own=p<0||p===t.country-1||pact?.members.includes(t.country-1);
                if(!focus&&alliances&&(!t.capital||!own||!alliances.has(t.country-1)))continue;
                if(!focus&&!own&&!t.capital)continue;
                c.globalAlpha=own||focus?1:.4;
                const district=t.province>0?layer.provinces[t.province-1]:undefined, seat=topic==='province' && !!district && district.capital===t.id;
                if(!focus&&!seat&&!t.capital&&level<1.7&&cities.length>75)continue;
                const gx=project?nearX(mv,(t.x+.5)*f):(t.x+.5)*f+k*mv.W,gy=(t.y+.5)*f;
                let [x,y]=project?project(gx,gy):[v.x+gx*v.s,v.y+gy*v.s];
                if(x<0||y<0||x>mv.vw||y>mv.vh)continue;
                const state=atDate(t);
                let r=focus?6:t.capital?4:seat?3.5:2.9;
                let model:TerrainPlacement|null=null;
                if(project){
                    if(!focus&&labels.some(l=>Math.hypot(l.x-x,l.y-y)<l.r+7))continue;
                    const n=state.pop,cave=kind==='cave';
                    const design:ReliefTown={
                        tradition:cave?'dwarven':'astral',deep:cave?'cave':t.aquatic?'reef':'sealed',
                        rank:n>=25000?4:n>=10000?3:n>=3000?2:n>=1000?1:0,variant:t.id%3,port:false,
                        office:t.capital?'capital':district?.capital===t.id?'seat':undefined
                    };
                    model=mv.terrain3d.deepSymbol(design,gx,gy);
                    if(model?.hidden)continue;
                }
                if(model){
                    x=model.x;y=model.y;r=model.radius;
                }else{
                    const rank=t.capital?'capital':state.pop>=(layer.history?.tiers?.metropolis||300000)?'metro':state.pop>=(layer.history?.tiers?.city||20000)?'city':'town';
                    r=G['MapIcons'].drawCity(c,x,y,rank,{r,sel:focus,port:false});
                }
                const hit={x,y,id:t.id,r,top:model?.top??r,bottom:model?.bottom??r,text:0};
                labels.push(hit);
                if(!focus&&!seat&&!t.capital&&level<2.2)continue;
                const countryObj = t.country > 0 ? layer.countries[t.country-1] : undefined;
                if(!focus&&!seat&&level<1.7&&(!countryObj || atDate(countryObj).count<3))continue;
                const stateCountry = state.country > 0 ? layer.countries[state.country-1] : undefined;
                const name=topic==='army' ? (level>=5||focus ? cityName(t)+' · 守军 '+fmt(office(t.id)?.guard ?? 0) : (stateCountry?.name || cityName(t))) :
                    !focus && seat && district && level<12 ? district.name :
                    !focus && topic==='country' && level<7 && t.capital ? (stateCountry?.name || cityName(t)) :
                    !focus && topic==='country' && district && district.capital===t.id && level>=7 && level<12 ? district.name : cityName(t);
                c.font=(focus||t.capital?'bold 14px':'12px')+' "Microsoft YaHei", sans-serif';
                const a=c.measureText(name).width+r+7;
                if(!focus&&occupied.some(([u,b,len])=>Math.abs(y-b)<18 && x<u+len && x+a>u))continue;
                c.lineWidth=3;c.strokeStyle='#182026ec';c.fillStyle=focus?'#ffe39e':'#fff5df';c.textBaseline='middle';
                c.strokeText(name,x+r+3,y);c.fillText(name,x+r+3,y);occupied.push([x,y,a]);
                hit.text=a;
            }
        }
        c.globalAlpha=1;
        drawMarks(c,mv,s,occupied,project);
        drawSights(c,mv,occupied,project);
        c.restore();
    }
    function move(x:number,y:number){
        if(!layer||app.map.detail?.active||app.map.detail?.inTerrain)return false;
        if(mode==='lens'){
            point=[x,y];
            if(!lensFrame)lensFrame=requestAnimationFrame(()=>{lensFrame=0;draw()});
        }
        if(mode==='split'&&x<app.map.vw/2)return false;
        return !!hitAt(x,y) || !!sightAt(x,y);
    }
    // 投影后的屋顶与地面有高差，先试真实轮廓，再试同一城市的文字。
    function hitAt(x:number,y:number){
        return labels.find(l=>Math.abs(x-l.x)<=Math.max(9,l.r+2)&&
            y>=l.y-Math.max(9,l.top+2)&&y<=l.y+Math.max(9,l.bottom+2))||
            labels.find(l=>l.text&&Math.abs(y-l.y)<=10&&x>=l.x&&x<=l.x+l.text);
    }
    function pickSite(x:number,y:number,limit=22){
        const hit=hitAt(x,y);
        if(hit)return G.City.deepSite(hit.id);
        if(app.map.terrain3d?.active&&Number.isFinite(limit))return null;
        const m=app.map,[u,v]=m.toGrid(x,y);
        let best=-1,distance=limit/m.view.s;
        for(const t of layer.cities){
            if(t.year>year)continue;
            const dx=wrap((t.x+.5)*layer.f-u+m.W/2,m.W)-m.W/2;
            const d=Math.hypot(dx,(t.y+.5)*layer.f-v);
            if(d<distance){best=t.id;distance=d;}
        }
        if(best<0 && x===m.vw/2 && y===m.vh/2 && active>=0){
            const [fx,fy]=m.focusCenter();
            if(hitAt(fx,fy)?.id===active)best=active;
        }
        return best<0?null:G.City.deepSite(best);
    }
    function click(x:number,y:number){
        if(!layer||pendingLayer||app.map.detail?.active||app.map.detail?.inTerrain||mode==='split'&&x<app.map.vw/2)return;
        if(inHistory&&G['MilitaryMap'].hit(x,y))return;
        G.Timeline.pause();
        const sight=sightAt(x,y);
        if(sight){
            if(selectedSight===sight.index)visitSight(sight.index);
            else locateSight(sight.index);
            return;
        }
        if(topic==='wonders'){
            if(selectedSight>=0){selectedSight=-1;refresh();}
            return;
        }
        const hit=hitAt(x,y);
        if(hit){
            active=hit.id;
            if(inHistory)G.Timeline.inspectCity(active);
            else G.City.openDeep(kind,active);
            return;
        }
        const town=territoryAt(x,y);
        active=-1;
        if(inHistory){
            if(town&&town.year<=year)G.Timeline.inspectRegion(town.id+1);
            else G.Timeline.clearDetails();
        }else if(town&&town.year<=year&&topic!=='terrain')locate(town.id);
    }
    function territoryAt(x:number,y:number){
        const [gx,gy]=app.map.toGrid(x,y);
        if(gy<0||gy>=layer.H*layer.f)return;
        const field=G.DeepRelief.field(layer);
        const col=Math.floor(wrap(gx,app.map.W)*field.W/app.map.W);
        const row=Math.floor(gy*field.H/(layer.H*layer.f));
        return layer.cities[field.seat[row*field.W+col]-1];
    }
    function probe(x:number,y:number,on:Set<string>){
        if(mode==='split'&&x<app.map.vw/2)return;
        const sight=sightAt(x,y);
        if(sight){
            const rows=[['选址',sight.condition],['景观',sight.desc]];
            if(sight.city!==undefined)rows.push(['建造',cityName(layer.cities[sight.city])+' · '+sight.year+' 年'],['保存状况',conditionOf(sight)]);
            return {title:sight.name,sub:keys[kind]+' · '+sight.category,rows};
        }
        const hit=hitAt(x,y);
        const [gx,gy]=app.map.toGrid(x,y),{W,H,f}=layer;
        if(!hit&&(gy<0||gy>=H*f||app.map.terrain3d?.active))return;
        const c=hit?layer.cities[hit.id]:territoryAt(x,y),s=c&&atDate(c);
        const col=hit?c.x:Math.floor(wrap(gx,W*f)/f),row=hit?c.y:Math.floor(gy/f);
        const q=row*W+col,land=layer.legend[layer.terrain[q]].name;
        const rows:string[][]=[];
        const put=(key:string,label:string,value:string)=>{if(on.has(key))rows.push([label,value])};
        const cave=kind==='cave';
        put('elev',cave?'岩床标高':'海深',fmt(cave?layer.height[q]:-layer.height[q])+' 米');
        const stateCountry = s && s.country > 0 ? layer.countries[s.country-1] : undefined;
        const title=hit?cityName(c):s&&topic!=='terrain'&&topic!=='wonders'?(stateCountry?.name || land):land;
        const sub=[inHistory?G['HistoryDate'].label(year):keys[kind]];
        if(title!==land)sub.push(land);
        if(on.has('coord')){
            const lat=90-(row+.5)/H*180,lon=(col+.5)/W*360-180;
            sub.push(Math.abs(lat).toFixed(1)+'°'+(lat>=0?'N':'S'),Math.abs(lon).toFixed(1)+'°'+(lon>=0?'E':'W'));
        }
        if(s){
            const p=c && c.province>0?layer.provinces[c.province-1]:undefined,country=stateCountry,civ=layer.cultures[s.dominant];
            if(hit||on.has('city'))rows.push([hit?'人口':'城市', (hit?'':cityName(c)+' · ')+fmt(s.pop)+' 人']);
            if(!hit&&!on.has('city'))put(inHistory?'density':'pop','人口',fmt(s.pop)+' 人');
            if(country && country.name!==title)put('polity','国家',country.name);
            if(p)put('province','省份',p.name);
            const dejureCountry = p && p.origin > 0 ? layer.countries[p.origin-1] : undefined;
            if(dejureCountry)put('dejure','法理归属',dejureCountry.name);
            if(country)put('admin','政体',atDate(country).system);
            put('govern','控制力',Math.round(s.control)+'%');
            if(layer.species[s.species])put('distribution','主要种族',layer.species[s.species].label);
            if(civ){
                put('culture','文明',civ.name);
                put('language','语言',civ.language);
                put('religion','宗教',civ.religion);
            }
            put('food','本地产粮',fmt(s.food)+' 人年');
            put('trade','运入 / 运出',fmt(s.imports)+' / '+fmt(s.exports)+' 人年');
            if(on.has('army')||on.has('ruler')){
                const court=office(c.id);
                if(court){
                    put('army','守军',fmt(court.guard)+' 人 · '+court.system);
                    put('ruler','统治者',court.leader);
                }
            }
        }
        return {title,sub:sub.join(' · '),rows};
    }
    function refreshNames(){
        if(!layer)return;
        painted='';
        draw();
        refresh();
    }
    G.DeepMap={sightDetail,distance,spaces,historyTopics,office,reset,draw,setTopic,summary,search,locateResult,action,surface,locate,open,move,click,legend,historyMode,historyYear,refreshNames,
        terrainGrid,drawTerrain,drawLabels,syncTerrain,atDate,pickSite,probe,
        get year(){return Math.floor(year)},
        get canZoom(){return !!layer && !app.tool && !pendingLayer && mode==='land' && !G.Studio?.isOpen},
        get terrainKey(){return [kind,topic,year,frame,active].join('|')},
        get topic(){return topic},get opaque(){return opaque()},get startYear(){return startYear()},get layer(){return layer},get kind(){return kind}};
})(window as unknown as DeepMapScope);
