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
    const stage: any=document.getElementById('stage');
    const $ = (id: string): any => document.getElementById(id);
    const el=(tag: any,id: any)=>{
        const n=document.createElement(tag);
        n.id='deep-'+id;
        n.hidden=true;
        stage.append(n);
        return n;
    };
    const bar=el('nav','select'), modes=el('nav','mode'), canvas=el('canvas','map');
    const card=el('aside','card'), note=el('div','note');
    const keys: Record<string, string>={surface:'地表',cave:'地下',seabed:'海底'}, views: Record<string, string>={land:'地貌',lens:'透视',split:'对照',info:'聚落实景'};
    const topics: Record<string, string>={terrain:'地貌',species:'种族分布',country:'国家疆域',province:'省份疆域'};
    const ctx: any=canvas.getContext('2d');
    let app: any,kind: any=null,layer: any=null,year=0,mode='land',topic='terrain',active=-1,token=0,inHistory=false;
    let point: any,relief: any,political: any,record: any,chains: any,borders: any,events: any,frames: any,marks: any,frame=-1,selected=-1;
    const store=new Map(), labels: any=[];
    const opaque=()=>!!layer && mode!=='split' && mode!=='lens';
    let lastView='',painted='',settle=0,lensFrame=0;
    function syncSurface(){
        if(opaque())app.map.cancelTiles();
        else app.map.scheduleFrame();
    }
    const fmt=(n: number): string=>Math.round(n).toLocaleString('zh-CN');
    const esc=(s: unknown)=>String(s ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    const wrap=(x: number,w: number): number=>x-Math.floor(x/w)*w;
    const cityName=(c: { id: number; name: string }): string=>kind && app?.nameOf ? app.nameOf('deep:'+kind+':'+c.id, c.name) : c.name;
    function buttons(root: any,items: any,key: any){
        root.innerHTML=Object.entries(items).map(([k,v])=>`<button type="button" data-value="${k}" aria-pressed="${key===k}">${v}</button>`).join('');
    }
    // 外层抽屉与底部状态栏只接收当前空间的简表，地图网格留在引擎内。
    function summary(){
        if(!layer)return null;
        const ranked=layer.cities.filter((c: any)=>c.year<=year).map((c: any)=>{
            const state=atDate(c);
            return {name:cityName(c),id:c.id,pop:state.pop,species:layer.species[state.species].label};
        });
        ranked.sort((a: any,b: any)=>b.pop-a.pop);
        const n=layer.countries.filter((c: any)=>c.year<=year).length,p=layer.provinces.filter((p: any)=>p.year<=year).length;
        const groups=inHistory?Object.entries(types).map(([key,name])=>({
            key,name,count:layer.events.filter((e: any)=>e.type===key).length
        })).filter(g=>g.count>0):[];
        return {label:keys[kind],topic,title:topics[topic]+(mode==='land'?'':' · '+views[mode]),summary:n+' 个国家 · '+p+' 个省份 · '+ranked.length+' 处聚落',
            cities:ranked.slice(0,6),population:ranked.reduce((s: any,c: any)=>s+c.pop,0),groups,
            residents:topic==='species'?residents():[],empty:ranked.length?'':emptyMessage(),
            filter:inHistory && events?$('deep-filter').value:''};
    }
    function search(query: any){
        const q=query.trim();
        if(!layer || !q)return [];
        const hits=[];
        for(const c of layer.cities){
            const cn=cityName(c);
            if(c.year<=year && (cn.includes(q) || c.name.includes(q)))
                hits.push({index:c.id,name:cn,kind:c.type});
        }
        for(const civ of layer.cultures)if(civ.year<=year && civ.name.includes(q))
            hits.push({index:civ.origin,name:civ.name,kind:keys[kind]+'文明'});
        for(const p of layer.provinces)if(p.year<=year && p.name.includes(q))
            hits.push({index:p.capital,name:p.name,kind:keys[kind]+'省份'});
        for(const n of layer.countries)if(n.year<=year && n.name.includes(q))
            hits.push({index:n.capital,name:n.name,kind:keys[kind]+'国家'});
        return hits.sort((a,b)=>Number(b.name===q)-Number(a.name===q)).slice(0,80);
    }
    // 专题与对照方式独立。切换本层行政区划不触发地表换图，也不重新推演本层。
    function setTopic(key: any){
        if(!layer || !Object.hasOwn(topics,key))return false;
        if(topic!==key){
            topic=key;
            refresh();
        }
        return true;
    }
    function action(key: any){
        if(!layer || pendingLayer)return;
        if(key==='surface')surface();
        else if(key.startsWith('topic:'))setTopic(key.slice(6));
        else if(key.startsWith('city:')){G.Timeline.pause();locate(+key.slice(5))}
        else if(inHistory&&key.startsWith('event:')){
            const filter=$('deep-filter'),type=key.slice(6);
            filter.value=filter.value===type?'':type;
            filter.onchange();
        }
    }
    function refresh(){
        app.onDeepChange?.();
        buttons(modes,views,mode==='land' && topic!=='terrain'?null:mode);
        modes.querySelector('[data-value=info]').setAttribute('aria-expanded',String(!card.hidden));
        app.refreshLegend();
        app.map.draw();
    }
    function surface(){
        ++token; pendingLayer=null; note.hidden=true;
        if(!kind){
            for(const b of bar.children)b.setAttribute('aria-pressed',b.dataset.value==='surface');
            return;
        }
        canvas.hidden=modes.hidden=card.hidden=note.hidden=true;
        kind=layer=relief=political=record=chains=borders=point=frames=marks=null;
        clearTimeout(settle);settle=0;
        lastView=painted='';
        syncSurface();
        active=selected=-1;
        for(const b of bar.children)b.setAttribute('aria-pressed',b.dataset.value==='surface');
        if(G.Timeline.on)G.Timeline.syncAtlas();
        app.onDeepChange?.();
        app.refreshLegend();
        app.map.draw();
    }
    function reset(a: any){
        surface();
        app=a; store.clear();
        const m=a.data.cfg.magic;
        bar.hidden=!(m?.enabled && (m.cave||m.seabed));
        if(!bar.hidden)buttons(bar,Object.fromEntries(Object.entries(keys).filter(([k])=>k==='surface'||m[k])),'surface');
    }
    let pendingLayer: any=null;
    async function open(k: any){
        if(k==='surface')return surface();
        if(!app.data.cfg.magic?.[k] || k===pendingLayer)return;
        if(k===kind) {
            if(pendingLayer){
                ++token; pendingLayer=null; note.hidden=true;
                for(const b of bar.children)b.setAttribute('aria-pressed',b.dataset.value===kind);
            }
            return;
        }
        pendingLayer=k;
        card.hidden=true;
        const seq=++token;
        G.Timeline.pause();
        for(const b of bar.children)b.setAttribute('aria-pressed',b.dataset.value===k);
        note.textContent='正在推演'+keys[k]+'地貌与独立文明…';note.hidden=false;
        try {
            const data=store.get(k) || (await app.call('deepAtlas',{layerKind:k})).data;
            if(seq!==token)return;
            pendingLayer=null;
            store.set(k,data);
            if(!layer){
                mode='land';
                topic=Object.hasOwn(topics,app.topic())?app.topic():'terrain';
            }
            kind=k;layer=data;year=data.year;active=selected=-1;
            point=record=political=chains=borders=null;
            frames=[...new Set(data.cities.flatMap((c: any)=>c.timeline.map((t: any)=>t.year)))].sort((a: any,b: any)=>a-b);
            frame=frames.length-1;
            marks=landmarks(data);
            relief=G.DeepRelief.bake(layer,year,'terrain');
            card.hidden=note.hidden=true;
            note.textContent='';
            canvas.hidden=modes.hidden=false;
            app.onHover(null);
            syncSurface();
            if(G.Timeline.on)G.Timeline.syncAtlas();
            refresh();
        }catch (e: any){
            if(seq!==token)return;
            surface(); note.hidden=false;
            note.textContent='地图载入失败 · '+e.message;
        }
    }
    function atDate(t: any,date=year){
        for(let j=t.timeline.length-1;j>=0;j--)if(t.timeline[j].year<=date)return t.timeline[j];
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
        for(const n of layer.countries)if(n.year<=year){
            const state=atDate(n);
            for(let i=0;i<counts.length;i++)counts[i]+=state.composition[i];
        }
        return breakdown(counts);
    }
    function cultureLabel(c: any) {
        return layer.species.find((s: any)=>s.id===c.species).label+' · '+c.name;
    }
    function compositionRows(state: any){
        return breakdown(state.composition).map((s: any)=>`<div class="deep-share"><i style="background:${s.color}"></i><span>${esc(s.name)}</span><b>${fmt(s.pop)} 人</b><small>${(s.pop*100/state.pop).toFixed(1)}%</small></div>`).join('');
    }
    function locate(i: any,show=true){
        if(pendingLayer)return;
        const t=layer?.cities[i];
        if(!t || t.year>year)return;
        active=i; record=null; card.hidden=!show;
        if(!opaque()){mode='land';syncSurface()}
        point=null;
        cardBody();refresh();
        app.map.flyTo((t.x+.5)*layer.f,(t.y+.5)*layer.f,Math.max(5,Math.min(12,app.map.zoomRel())));
    }
    function cardBody(){
        if(!layer||card.hidden)return;
        const towns=layer.cities.filter((t: any)=>t.year<=year).sort((a: any,b: any)=>atDate(b).pop-atDate(a).pop);
        const t=layer.cities[active],state=t&&atDate(t),nation=t&&layer.countries[t.country-1],province=t&&layer.provinces[t.province-1];
        const pop=towns.reduce((s: any,c: any)=>s+atDate(c).pop,0),countries=layer.countries.filter((c: any)=>c.year<=year).length;
        card.innerHTML=`<header>${keys[kind]}聚落　<small>${towns.length} 城 · ${countries} 国</small><button type="button" aria-label="关闭聚落详情" id="deep-close">×</button></header>
        <select aria-label="选择本层城市" id="deep-city" ${towns.length?'':'disabled'}><option value="-1">${towns.length?'选择聚落查看实景':'暂无聚落'}</option>${towns.map((c: any)=>`<option value="${c.id}" ${active===c.id?'selected':''}>${esc(cityName(c))} · ${esc(c.type)}</option>`).join('')}</select>
        <div class="stat">${fmt(state?state.pop:pop)} <small>人</small></div>
        ${t?`<div>${esc(nation.name)} · ${esc(province.name)}</div>
            <div class="sub">建城文明　${esc(cultureLabel(layer.cultures[t.civ]))}</div>
        ${compositionRows(state)}
            ${state.cultures.length>1?`<details><summary>居民的文明归属</summary>${state.cultures.map(([id,n]: any)=>`<div class="sub">${esc(cultureLabel(layer.cultures[id]))}　${fmt(n)} 人</div>`).join('')}</details>`:''}
        <div class="sub">全省 ${fmt(atDate(province).area)} km² · ${fmt(atDate(province).pop)} 人<br>全国 ${fmt(atDate(nation).area)} km² · ${fmt(atDate(nation).pop)} 人</div>
        <details><summary>全国种族构成</summary>${compositionRows(atDate(nation))}</details>
        <div class="sub">年产粮 ${fmt(state.food)} · 需求 ${fmt(state.need)}<br>调入 ${fmt(state.imports)} · 调出 ${fmt(state.exports)} 人年</div>
        <button type="button" class="primary" id="deep-enter">${year===layer.year?'进入'+esc(cityName(t))+'实景':'回到当代查看聚落'}</button>`:
        `<small>${record?esc(record):towns.length?'点选地图上的城市或从上方选择聚落。':emptyMessage()}</small>`}`;
        $('deep-close').onclick=()=>{card.hidden=true;active=-1;refresh()};
        $('deep-city').onchange=(e: any)=>{
            const i=+e.target.value;
            if(i>=0)locate(i);else {active=-1;record=null;cardBody();draw()}
        };
        if(t)$('deep-enter').onclick=()=>{
            if(pendingLayer || layer?.cities[active]!==t)return;
            if(year!==layer.year) { G.Timeline.pause(); G.Timeline.setYear(layer.year); }
            else G.City.openDeep(kind,active);
        };
    }
    function legend(scaleLegend: any){
        $('currentKey').hidden=true;
        $('legendTitle').textContent=keys[kind]+topics[topic]+'图例';
        if(topic==='species'){
            const people=residents();
            $('legend').innerHTML=people.length?'<h5>各聚落人口最多的种族</h5><div class="sw">'+
                people.map((s: any)=>`<span><i style="background:${s.color}"></i><em>${esc(s.name)}</em></span>`).join('')+
                '</div><p>颜色表示该聚落及其辖地的主要种族。点击聚落查看各族人口。</p>':'<p>'+emptyMessage()+'</p>';
            return;
        }
        if(topic!=='terrain'){
            $('legend').innerHTML='<h5>'+keys[kind]+topics[topic]+'</h5><div class="deep-symbols"><span>━ 国界</span><span>┄ 省界</span><span>■ 首都</span><span>● 聚落</span></div>';
            return;
        }
        const {title,stops,marks}=G.DeepRelief.legend(layer);
        const lo=stops[0].value, hi=stops[stops.length-1].value;
        const ramp={lo,hi,stops:stops.map((s: any)=>[s.value,s.color])};
        const icons: any={'实岩墙':'▦','地下河':'∿','地下湖':'●','地热洞':'▲','菌田':'✤','非海床':'▰','海沟':'∨','热泉':'♨','海藻林':'✤','强流带':'≈'};
        const ticks=kind==='cave'?[lo,0,-3500,hi]:[lo,2500,5000,hi];
        const bands=scaleLegend(title+'（米） · '+(kind==='cave'?'高 → 低':'浅 → 深'),ramp,ticks.map(v=>[v,String(v)]));
        $('legend').innerHTML=bands+'<div class="deep-symbols">'+marks.filter((g: any)=>g.name!=='晶矿脉'&&g.name!=='珊瑚礁').map((g: any)=>`<span><b style="color:${g.color}">${icons[g.name]}</b>${esc(g.name)}</span>`).join('')+'</div>';
        const samples=kind==='cave'?[[10,'古洞口'],[8,'晶矿脉']]:[[11,'珊瑚礁'],[9,'晶矿脉']];
        const key=document.createElement('div');
        key.className='deep-symbols deep-marks';
        for(const [slot,name] of samples){
            const item=document.createElement('span'),image=document.createElement('canvas');
            image.width=68; image.height=68;
            const c: any=image.getContext('2d');
            c.scale(2,2);
            G.CompoMap.drawFeature(c,slot,17,32,31);
            item.append(image,name as unknown as string);key.append(item);
        }
        $('legend').append(key);
    }

    const startYear=()=>Math.max(1,layer.year-480);
    const position=(y: any)=>(y-startYear())/Math.max(1,layer.year-startYear());
    const yearAt=(t: any)=>startYear()+Math.round(t*(layer.year-startYear()));
    const types: any={found:'建城',trade:'贸易',conflict:'争端',alliance:'结盟',shortage:'灾荒',migration:'迁徙'};
    function historyMode(enabled: any){
        if(!enabled&&!inHistory)return;
        inHistory=enabled;
        app.onDeepChange?.();
        document.body.classList.toggle('deep-history',enabled);
        const speed=$('tlSpeed');
        if(!enabled){
            if(events)events.hidden=true;
            if(speed.dataset.surface) speed.title=speed.dataset.surface;
            if(layer){historyYear(layer.year);app.map.draw()}
            return;
        }
        if(!events){
            events=document.createElement('div'); events.id='deep-events';
            speed.before(events);
            speed.dataset.surface=speed.title;
            events.innerHTML=`<select id="deep-filter" aria-label="筛选本层历史事件"><option value="">全部事件</option>${Object.entries(types).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select>
                <button class="tl-chip" id="deep-prev" aria-label="上一事件">‹</button>
                <select id="deep-list" aria-label="本层事件"></select>
                <button class="tl-chip" id="deep-next" aria-label="下一事件">›</button>
                <button class="tl-chip" id="deep-focus">定位</button>`;
            $('deep-filter').onchange=()=>{selected=-1;eventList();app.onDeepChange?.()};
            $('deep-list').onchange=(e: any)=>focusEvent(+e.target.value);
            $('deep-prev').onclick=()=>skipEvent(-1);
            $('deep-next').onclick=()=>skipEvent(1);
            $('deep-focus').onclick=()=>focusEvent(+$('deep-list').value);
        }
        speed.title='1× 每秒推演一年，事件按结算年份记载';
        events.hidden=false;
        selected=-1;
        const available=new Set(layer.events.map((e: any)=>e.type));
        for(const option of $('deep-filter').options)option.disabled=!!option.value&&!available.has(option.value);
        $('deep-filter').value='';
        eventList();
    }
    // 下拉项本身保留原始事件序号，类型过滤不会改变所定位的城址。
    function eventList(){
        const filter=$('deep-filter').value;
        const list=$('deep-list');
        list.innerHTML=layer.events.map((e: any,i: any)=>filter&&filter!==e.type?'':`<option value="${i}">${e.year} 年　${types[e.type]} · ${esc(e.text)}</option>`).join('');
        list.disabled=$('deep-focus').disabled=$('deep-prev').disabled=$('deep-next').disabled=!list.length;
        if(!list.length)list.innerHTML='<option>本层暂无此类事件</option>';
        syncEvent();
    }
    function syncEvent(){
        const list=$('deep-list');
        if(list.disabled)return;
        if(selected<0 || layer.events[selected]?.year!==year){
            selected=-1;
            let low=0,high=list.length;
            while(low+1<high){
                const mid=(low+high)>>1;
                if(layer.events[+list.options[mid].value].year>year)high=mid;
                else low=mid;
            }
            list.selectedIndex=low;
        } else list.value=String(selected);
        list.title=list.options[list.selectedIndex]?.text||'';
    }
    function skipEvent(d: any){
        const list=$('deep-list');
        focusEvent(+list.options[wrap(list.selectedIndex+d,list.length)].value);
    }
    function focusEvent(i: any){
        const e=layer.events[i];
        if(!e)return;
        G.Timeline.pause();
        selected=i;
        G.Timeline.setYear(e.year);
        syncEvent();
        locate(e.city,false);
    }
    function historyYear(y: any){
        const prev=year;
        year=y;
        const index=frames.findLastIndex((t: any)=>t<=year);
        if(frame!==index){
            if(layer.cities.some((t: any)=>(t.year<=prev)!==(t.year<=y)))borders=political=null;
            else if(political?.topic==='species' && layer.cities.some((t: any)=>t.year<=year && atDate(t,prev).species!==atDate(t).species))
                political=null;
            frame=index;
            if(topic==='species')app.refreshLegend();
            app.onDeepChange?.();
            if(layer.cities[active]?.year>year)active=-1;
            record=null;cardBody();
        }
        if(inHistory){
            $('tlEra').textContent=keys[kind]+' · '+layer.cities.filter((t: any)=>t.year<=year).length+' 座聚落';
            syncEvent();
        }
    }
    function band(c: any,w: any,h: any){
        const counts=new Map();
        for(const e of layer.events)counts.set(e.year,(counts.get(e.year)||0)+1);
        const peak=Math.max(1,...counts.values());
        c.save();
        c.fillStyle=kind==='cave'?'#7a523c':'#1d5d78';
        c.fillRect(0,8,w,21);
        c.fillStyle=kind==='cave'?'#ffce89':'#95e2e0';
        for(const [date,n] of counts){
            const height=Math.max(2,Math.round(21*n/peak));
            c.fillRect(Math.max(0,Math.round(position(date)*w)-2),29-height,4,height);
        }
        c.font='11px ui-monospace,monospace';
        c.fillStyle=getComputedStyle($('tlYear')).color;c.textBaseline='bottom';
        const n=w>610?8:w>300?4:2;
        for(let i=0;i<=n;i++){
            c.textAlign=i===0?'left':i===n?'right':'center';
            c.fillText(String(yearAt(i/n)),Math.round(w*i/n),h);
        }
        c.restore();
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
        const {A,B,pts,off}=chains, visible=layer.cities.map((c: any)=>c.year<=year?c:null);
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
    function landmarks(d: any){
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
    function drawMarks(c: any,mv: any,s: any,occupied: any){
        const z=mv.zoomRel();
        if(z<2.3||topic!=='terrain')return;
        const size=Math.min(49,24+1.8*z),width=s*layer.W,done: any=[];
        for(const p of marks){
            const x=wrap(mv.view.x+p.x*s,width),y=mv.view.y+p.y*s;
            if(x<0||x>mv.vw||y<0||y>mv.vh)continue;
            if(occupied.some(([u,v,w]: any)=>x>u-size*.62&&x<u+w+size*.62&&Math.abs(y-v)<size+8))continue;
            if(labels.some(([u,v]: any)=>Math.abs(x-u)<size&&Math.abs(y-v)<size))continue;
            if(done.some(([u,v]: any)=>Math.hypot(x-u,y-v)<Math.max(110,size*3)))continue;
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
        if(bar.hidden!==hide)bar.hidden=hide;
        if(!layer)return;
        const mv=app.map,v=mv.view,{W,H,f,cities,roads}=layer;
        const s=v.s*f,dpr=mv.dpr,w=mv.vw,h=mv.vh;
        if(canvas.width!==mv.cv.width || canvas.height!==mv.cv.height){
            canvas.width=mv.cv.width;canvas.height=mv.cv.height;
        }
        const c=ctx, lens=mode==='lens', split=mode==='split';
        const [mx,my]=point || [w/2,h/2],radius=Math.min(w*.32,h*.31,230);
        const view=[v.x,v.y,s,w,h,dpr].join(':');
        // 连续滚动与惯性移动期间只变换已烘焙的底图，停稳后才绘制近景高程瓦片。
        if(lastView && view!==lastView){
            clearTimeout(settle);
            settle=setTimeout(()=>{settle=0;draw()},140);
        }
        lastView=view;
        const detailed=!settle && topic==='terrain' && W*s*dpr>=relief.width*1.64;
        const key=[kind,topic,mode,view,frame,active,mx,my,detailed,G.CompoMap.ready()].join('|');
        if(key===painted)return;
        labels.length=0;c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
        c.save();c.beginPath();
        if(lens)c.arc(mx,my,radius,0,Math.PI*2);
        else c.rect(split?w/2:0,0,w,h);
        c.clip();
        c.fillStyle=kind==='cave'?'#28272c':'#b8d2db';c.fillRect(0,0,w,h);
        const thematic=topic!=='terrain';
        if(thematic && political?.topic!==topic)
            political={topic,img:G.DeepRelief.bake(layer,year,topic)};
        const img=thematic?political.img:relief;
        const step=W*s,top=v.y;
        const occupied: any=[];
        const level=mv.zoomRel();
        const ordered=cities.filter((t: any)=>t.year<=year).sort((a: any,b: any)=>((b.id===active) as unknown as number)-((a.id===active) as unknown as number)||+!!b.capital- +!!a.capital||atDate(b).pop-atDate(a).pop);
        const copies=mv.copies();
        for(const k of copies){
            if(detailed)G.DeepRelief.draw(c,layer,img,v.x+k*step,top,step+.25,H*s);
            else c.drawImage(img,v.x+k*step,top,step+.25,H*s);
        }
        if(topic==='country'||topic==='province')drawBorders(c,mv);
        for(const k of copies){
            const left=v.x+k*step;
            c.lineJoin='round';
            for(const road of roads){
                if(road.year>year)continue;
                const chosen=active===road.a||active===road.b;
                if(!chosen && level<1.4 && !road.shipments.some((t: any)=>t.year===frames[frame]))continue;
                c.lineWidth=chosen?2:level>4?1.2:.7;
                c.strokeStyle=chosen?'#ffcc54':thematic?'#5b443c7d':kind==='cave'?'#f8dfae99':'#fff2cca1';
                c.beginPath();
                let last;
                for(const [x,y] of G.DeepRelief.path(layer,road)){
                    const u=left+(x+.5)*s,v=top+(y+.5)*s;
                    if(last==null || Math.abs(x-last)>W/2) c.moveTo(u,v);
                    else c.lineTo(u,v);
                    last=x;
                }
                c.stroke();
            }
            for(const t of ordered){
                const x=left+(t.x+.5)*s,y=top+(t.y+.5)*s, focus=active===t.id;
                if(x<0||y<0||x>w||y>h)continue;
                const district=layer.provinces[t.province-1], seat=topic==='province' && district.capital===t.id;
                if(!focus&&!seat&&!t.capital&&level<1.7&&cities.length>75)continue;
                const r=focus?6:t.capital?4:seat?3.5:2.9;
                const state=atDate(t);
                c.fillStyle=focus?'#ff7125':topic==='species'?'rgb('+layer.species[state.species].color.join(',')+')':
                    layer.countries[state.country-1].color;
                c.strokeStyle='#201e1c';c.lineWidth=1.3;c.beginPath();
                if(t.capital)c.rect(x-r,y-r,2*r,2*r);else c.arc(x,y,r,0,Math.PI*2);
                c.fill();c.stroke();
                c.strokeStyle='#fff4dd';c.lineWidth=.9;c.strokeRect(x-1.4,y-1.4,2.8,2.8);
                labels.push([x,y,t.id,0]);
                if(!focus&&!seat&&!t.capital&&level<2.2)continue;
                if(!focus&&!seat&&level<1.7&&layer.countries[t.country-1].cities.length<3)continue;
                const name=!focus && seat && level<12 ? district.name :
                    !focus && topic==='country' && level<7 && t.capital ? layer.countries[t.country-1].name :
                    !focus && topic==='country' && district.capital===t.id && level>=7 && level<12 ? district.name : cityName(t);
                c.font=(focus||t.capital?'bold 14px':'12px')+' "Microsoft YaHei", sans-serif';
                const a=c.measureText(name).width+12;
                if(!focus&&occupied.some(([u,b,len]: any)=>Math.abs(y-b)<18 && x<u+len && x+a>u))continue;
                c.lineWidth=3;c.strokeStyle='#182026ec';c.fillStyle='#fff5df';c.textBaseline='middle';
                c.strokeText(name,x+r+3,y);c.fillText(name,x+r+3,y);occupied.push([x,y,a]);
                labels[labels.length-1][3]=a;
            }
        }
        drawMarks(c,mv,s,occupied);
        c.restore();
        if(lens||split){
            c.beginPath();c.strokeStyle='#fff0ca';c.lineWidth=2;
            if(lens)c.arc(mx,my,radius,0,Math.PI*2);else{c.moveTo(w/2,0);c.lineTo(w/2,h)}
            c.stroke();
        }
        painted=key;
    }
    function move(x: any,y: any){
        if(mode==='lens'){
            point=[x,y];
            if(!lensFrame)lensFrame=requestAnimationFrame(()=>{lensFrame=0;draw()});
        }
        if(mode==='split'&&x<app.map.vw/2)return false;
        return !!hitAt(x,y);
    }
    const hitAt=(x: any,y: any)=>labels.find(([u,v,i,w]: any)=>Math.abs(y-v)<=10 && x>=u-10 && x<=u+Math.max(10,w));
    function click(x: any,y: any){
        if(mode==='split'&&x<app.map.vw/2)return;
        const hit=hitAt(x,y);
        if(hit){locate(hit[2]);return}
        const [gx,gy]=app.map.toGrid(x,y),{f,W,H,terrain,height,legend,seat,cities,provinces,countries}=layer;
        if(gy<0||gy>=H*f)return;
        const i=G.DeepRelief.cell(layer,gx/f,gy/f);
        const t=cities[seat[i]-1];
        const where=t&&t.year<=year?' · '+countries[t.country-1].name+' · '+provinces[t.province-1].name+' · '+cultureLabel(layer.cultures[t.civ])+' · 居民以'+layer.species[atDate(t).species].label+'为主':'';
        const altitude=kind==='seabed'?(terrain[i]?' · 水深 '+(-height[i])+' 米':''):' · 岩床标高 '+height[i]+' 米';
        record=legend[terrain[i]].name+altitude+where;
        active=-1;card.hidden=false;
        cardBody();refresh();
    }
    bar.onclick=(e: any)=>{const k=e.target.dataset.value;if(k)open(k)};
    modes.onclick=(e: any)=>{
        const k=e.target.dataset.value;if(!k)return;
        if(k==='info'){
            card.hidden=!card.hidden;
            cardBody();
        }else{
            const hidden=opaque();
            if(k==='land')topic='terrain';
            mode=k===mode?'land':k;point=null;
            if(opaque()!==hidden)syncSurface();
            card.hidden=true;
        }
        refresh();
    };
    function refreshNames(){
        if(!layer)return;
        painted='';
        cardBody();
        draw();
        refresh();
    }
    G.DeepMap={reset,draw,setTopic,summary,search,action,surface,locate,open,move,click,legend,position,yearAt,historyMode,historyYear,band,refreshNames,
        get topic(){return topic},get opaque(){return opaque()},get startYear(){return startYear()},get layer(){return layer},get kind(){return kind}};
})(window as unknown as DeepMapScope);
