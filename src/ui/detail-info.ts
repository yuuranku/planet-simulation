/* 同一张地图中的地点资料。关联项只切换主地图选中对象，详情从本次推演读取。 */
(function (G: any) {
    'use strict';
    const number = (n: any) => n.toLocaleString('zh-CN');
    const date = (y: any) => G.HistoryDate.shortLabel(y);
    function node(parent: any, tag: any, cls?: any, text?: any) {
        const el=document.createElement(tag);
        if(cls)el.className=cls;
        if(text!=null)el.textContent=text;
        parent.append(el);
        return el;
    }
    function section(parent: any,title?: any) {
        const el=node(parent,'section','di-section');
        if(title)node(el,'h4','',title);
        return el;
    }
    function more(parent: any,title: any) {
        const el=node(parent,'details','di-more');
        node(el,'summary','',title);
        return el;
    }
    function facts(parent: any,rows: any) {
        const dl=node(parent,'dl','di-facts');
        for(const [k,v] of rows) {
            if(v==null || v==='')continue;
            const row=node(dl,'div');
            node(row,'dt','',k);
            node(row,'dd','',v);
        }
    }
    function prose(parent: any,title: any,text: any) {
        if(text)node(section(parent,title),'p','di-prose',text);
    }
    function log(parent: any,title: any,entries: any) {
        if(!entries?.length)return;
        const list=node(more(parent,title+'（'+entries.length+'）'),'ul','di-log');
        for(const [year,,text] of entries) {
            const row=node(list,'li');
            node(row,'b','',date(year));
            node(row,'span','',text);
        }
    }
    function button(group: any,label: any,click: any) {
        const btn=node(group,'button','',label);
        btn.type='button';
        btn.onclick=click;
        return btn;
    }
    function links(parent: any,app: any,title: any,items: any) {
        if(!items.length)return;
        const group=node(section(parent,title),'div','di-actions');
        for(const [kind,id,item,segIndex=0] of items) {
            const name=app.nameOf(kind+':'+id,item.name);
            button(group,name,()=>app.map.detail.inspect({kind,id,segIndex}));
        }
    }
    function cities(parent: any,app: any,title: any,indices: any) {
        const items=[];
        for(const i of new Set(indices)) {
            const c=app.data.cities[i as any];
            if(c?.pop>0 && !c.ruined)items.push(['city',i,c]);
        }
        links(parent,app,title,items);
    }
    // 人口组成来自城址所在地区的历史快照，展开才查询，不增加缩放时的工作量。
    function population(parent: any,c: any) {
        const el=more(parent,'地区人口组成');
        el.ontoggle=async()=>{
            if(!el.open)return;
            el.ontoggle=null;
            const note=node(el,'p','di-note','正在读取人口快照…');
            try {
                const {mix,mixNote}=await G.City.townMix(c);
                if(!el.isConnected)return;
                note.textContent=mixNote;
                if(mix) {
                    const rows=[['种族',mix.species],['文化',mix.culture],['信仰',mix.religion]];
                    facts(el,rows.map(([key,list])=>[key,list.filter(([,p]: any)=>p>=.001)
                        .map(([name,p]: any)=>name+' '+(p*100).toFixed(p<.1?1:0)+'%').join('、')]));
                }
            } catch {
                note.textContent='该地区的人口快照未能读出。';
            }
        };
    }
    function localSites(parent: any,detail: any,r: any) {
        const {station,labels}=r.sk, layer=detail.selectedLayer;
        const placed=(l: any)=>Number.isFinite(l.x) && Number.isFinite(l.y);
        const focus=(l: any,size: any)=>detail.focusLayer(layer,{cx:l.x,cy:l.y,width:size,height:size});
        if(station && placed(station)) {
            const el=section(parent,'铁路车站');
            node(el,'p','di-prose',station.line+' · '+station.name+' · '+(station.through?'中途站':'终点站'));
            button(node(el,'div','di-actions'),'查看站区',()=>focus(station,340));
        }
        const buildings=labels.filter((l: any)=>l.kind==='landmark' && placed(l) &&
            (l.generic || l.municipal) && !(station && station.x===l.x && station.y===l.y));
        if(!buildings.length)return;
        const group=node(more(parent,'主要建筑'),'div','di-actions');
        const seen=new Map();
        for(const l of buildings) {
            const name=G.TownView.displayLabel(l,r.cityName,r.labelNames);
            const n=(seen.get(name)||0)+1;
            seen.set(name,n);
            button(group,n===1?name:name+' '+n,()=>focus(l,Math.max(175,(l.roofRadius||0)*3.6))).title=l.generic||name;
        }
    }
    function town(parent: any,app: any,c: any,id: number,r: any) {
        const {data:d}=app, sk=r?.sk, info=r?.wonderInput || c;
        const {facts:rows,eyebrowParts}=G.City.cityProfile(d,id);
        if(c.pop===0) {
            rows.splice(1,1,['聚落状态','无人聚落']);
        }
        for(const [fort,st] of G.FortLifecycle.linked(d.forts||[],id,Infinity,false))
            rows.push(['旧关沿革',app.nameOf('fort:'+fort.id,fort.name)+' · '+date(st.since)+'并入聚落']);
        const role=eyebrowParts.slice(0,-1).filter((text: any)=>!rows.some(([,v]: any)=>v===text));
        if(role.length)rows.splice(2,0,['城市特征',role.join(' · ')]);
        if(Number.isFinite(c.founded))rows.push(['建城',date(c.founded)]);
        facts(section(parent),rows);
        if(c.treeCity)prose(parent,'树中城','古树中空，内壁凿作层层台地。木廊沿树壁盘旋而上，四座长桥自泉岸直抵水心的泉心大殿。民居以弯木撑起叶形长檐，最上一层开圆窗纳光。');
        if(info.formerCapital)prose(parent,info.formerCapital.name,info.formerCapital.history);
        const m=info.magicCity;
        if(m) {
            const lore=!sk || sk.labels.some((l: any)=>l.magicKey===m.key)?m.lore:'城中已无临街空地，'+m.institution+'无从另立院舍。';
            const title=[m.kind,m.level,m.wind].filter(Boolean).join(' · ');
            prose(parent,title,['本地魔力 '+m.mana+'/100',m.node,lore].filter(Boolean).join(' · '));
        }
        const refuge=info.refuge;
        if(refuge?.rows?.length) {
            const winter=more(parent,'越冬收支');
            facts(winter,[['补给距离',refuge.supplyKm+' km'],['月需粮食',refuge.rows[0].demand+' 份'],
                ['最低供暖人数',Math.min(...refuge.rows.map((row: any)=>row.heat))],['最多需救济',refuge.peakDisplaced+' 人']]);
        }
        const wonders=(d.wonders||[]).filter((w: any)=>w.city===id && w.host?.kind!=='wild');
        links(parent,app,'城中奇观',wonders.map((w: any)=>['wonder',w.id,w]));
        const history=(d.heritage||[]).filter((o: any)=>!o.absorbedBy && (o.city===id || o.mergedCity===id));
        links(parent,app,'城中遗迹',history.map((o: any)=>['heritage',o.id,o]));
        const micro=[], near=[];
        for(const work of d.works||[]) {
            if(work.geom==='micro' && work.city===id)micro.push(['work',work.id,work]);
            else {
                const i=(work.segs||[]).findIndex((s: any)=>s.cities?.includes(id) && !s.siteLost && G.DataWorks.strength(s.now));
                if(i>=0)near.push(['work',work.id,work,i]);
            }
        }
        links(parent,app,'城域工程',micro);
        for(const nat of d.naturals||[])if(nat.cities?.includes(id))near.push(['natural',nat.id,nat]);
        links(parent,app,'周边山川与工程',near);
        if(!sk?.city)return;
        localSites(parent,app.map.detail,r);
        const {stats:s,city,axes}=sk, labels=G.TownView.AXIS_LABEL;
        const walls: Record<string,string>={rect:'方城',follow:'顺地形城墙',round:'圆城',bastion:'棱堡',none:'不筑城'};
        const area=sk.params.builtArea;
        const shape=c.treeCity ? [['类型','树中城'],['形制','树腔环台'],['主要建材','弯木与树皮瓦'],
            ['街坊',s.blocks],['通往树根的出口',sk.treeGates.length],['跨水长桥',s.bridges],['水榭',s.docks]] :
            [['类型',city.kind==='town' && c.populationTier==='site'?'聚落':labels.kind[city.kind]],['形制',labels.plan[city.plan]],['建筑传统',labels.culture[axes.culture]],
            ['主要建材',labels.material[axes.material]],['城防',walls[city.wall]],['城门',(sk.fort?.gates.length||0)+(city.daughterCity?.addedGateCount||0)],
            ['街廓',s.blocks],['建成区',area<1e4?number(Math.round(area))+' m²':(area/1e6).toFixed(2)+' km²'],
            ['桥',s.bridges],['码头',s.docks],['郊外村落',s.villages||0]];
        facts(more(parent,'城市形制'),shape);
        const h=s.housing;
        if(h) {
            const housing=more(parent,'城内住宅');
            facts(housing,[['住宅楼栋',number(h.buildings)],['平均层数',h.meanFloors.toFixed(1)],
                ['住宅占地',number(h.footprint)+' m²'],['住宅楼面',number(h.floorArea)+' m²'],['参考容量',number(h.capacity)+' 人'],
                h.capacity>=h.population?['估算空置率',(h.vacancy*100).toFixed(1)+'%']:['人均楼面',(h.floorArea/h.population).toFixed(1)+' m²'],
                ['常住人口',number(h.population)+' 人'],['折合空置 / 总套数',number(h.vacant)+' / '+number(h.units)]]);
            if(h.history)facts(housing,[['近 60 年人口峰值',number(h.history.recent)+' 人'],['聚落年龄',number(h.history.age)+' 年']]);
            node(housing,'p','di-note',c.treeCity?'合计叶形住宅各层楼面，按每人 18 平方米折算。':'按每户 '+h.household+' 人、楼面 '+h.unitArea+' 平方米估算。按整套计空置，只计城内及沿街近郊的住宅。');
        }
        if(sk.streets?.length)node(more(parent,'主要街道'),'p','di-prose',sk.streets.slice(0,14).map((s: any)=>r.labelNames?.['street|'+s.name]||s.name).join('、'));
        population(parent,c);
    }
    function heritageFacts(d: any,o: any) {
        const category: any={religious:'宗教遗迹',war:'战争遗迹',culture:'人文遗迹'};
        const type: any={holy:'圣地',mountain:'圣山',tomb:'圣墓',siege:'围城',battle:'古战场',ruin:'遗址',fort:'旧关塞',
            revolt:'起事处',capital:'古都',mausoleum:'帝王陵',cradle:'文明摇篮'};
        const rows=[['分类',[category[o.cat],type[o.kind]].filter(Boolean).join(' · ')]];
        if(o.founded!=null)rows.push(['建城',G.HistoryDate.label(o.founded)]);
        if(o.year!=null && o.year!==o.ruined)rows.push(['年代',G.HistoryDate.label(o.year)]);
        if(o.ruined!=null)rows.push(['弃城',G.HistoryDate.label(o.ruined)]);
        if(d.religions?.[o.rel])rows.push(['宗教',d.religions[o.rel].name]);
        if(d.cities[o.city])rows.push(['所在城市',d.cities[o.city].name]);
        return rows;
    }
    function render(app: any,{kind,id,segIndex=0}: {kind:string;id:number;segIndex?:number},root: HTMLElement) {
        root.replaceChildren();
        root.scrollTop=0;
        const d=app.data, detail=app.map.detail, r=detail.selectedLayer?.renderer;
        if (detail.selected?.deep) {
            facts(section(root), detail.selected.facts);
            return;
        }
        const collections = {
            city: d.cities,
            fort: d.forts,
            wonder: d.wonders,
            natural: d.naturals,
            work: d.works,
            heritage: d.heritage
        };
        const list = Object.hasOwn(collections, kind) ? collections[kind as keyof typeof collections] : undefined;
        const item = kind==='city' ? (list?.[id] ?? list?.find((v: { id?: unknown }) => v?.id === id)) : list?.find((v: { id?: unknown }) => v?.id === id);
        if(!item)return;
        let year: any, position=item, caption: any;
        if(kind==='city') {
            town(root,app,item,id,r);
            year=item.founded;
            caption=settlementLabel(item)+(item.pop?' · '+number(item.pop)+' 人':'');
        } else if(kind==='fort') {
            const state=G.FortLifecycle.at(item,Infinity);
            const {rows}=app.fortInfo(item);
            if(r?.sk?.city && state.status!=='settlement')
                rows.unshift(['形制',r.sk.city.kind==='pass'?'关城':'要塞']);
            facts(section(root),rows);
            log(root,'关塞沿革',item.statusLog.map(([when,status,,,reason]: any)=>
                [when,status,G.FortLifecycle.reasons[reason]||G.FortLifecycle.labels[status]]));
            if(state.status==='settlement') {
                cities(root,app,'现属聚落',[state.settlementIndex]);
                position=d.cities[state.settlementIndex]||item;
            }
            year=item.year;
            caption=G.FortLifecycle.label(item,Infinity);
        } else if(kind==='heritage') {
            const rows=heritageFacts(d,item),record=r?.wonderInput?.heritage;
            if(record?.years!=null)rows.push(['距弃城',number(record.years)+' 年']);
            if(item.elev!=null)rows.push(['海拔',number(Math.round(item.elev))+' m']);
            facts(section(root),rows);
            prose(root,'遗迹沿革',item.text);
            if(record?.years!=null)prose(root,'遗址现状',record.years<120?'屋宇半存，院墙犹立，门巷历历可辨。':record.years<600?'屋舍尽圮，断垣之间仍可辨认旧日街巷。':'城郭湮没，唯余断墙、台基与依稀可循的旧街。');
            year=item.year??item.founded;
            position=d.cities[item.city]||item;
            caption=rows[0][1];
        } else if(kind==='wonder') {
            const {facts:rows}=G.City.wonderProfile(item);
            if(item.builder?.ruler)rows.push(['营造君主',item.builder.ruler]);
            rows.push(['总营造师',item.builder?.architect?.name||'无名巧匠']);
            if(item.core && item.core!==item.form)rows.push(['主体',item.core]);
            if(item.traits?.length)rows.push(['建筑特征',item.traits.map((t: any)=>t.name||t.id||t).join('、')]);
            facts(section(root),rows);
            prose(root,'史志与传说',item.legend);
            log(root,'一生沿革',item.log);
            if(item.host?.kind!=='wild' && d.cities[item.city]) {
                cities(root,app,'所在城市',[item.city]);
                position=d.cities[item.city];
            }
            year=item.done??item.start;
            caption=item.form || '人文奇观';
        } else if(kind==='natural') {
            const {facts:rows,metricLabel,metricVal,proto}=G.PoiUI.naturalProfile(app,item);
            if(metricLabel!=='测绘声望')rows.splice(1,0,[metricLabel,metricVal]);
            facts(section(root),rows);
            prose(root,'山川志略',item.text||item.legend);
            prose(root,'对周边的影响',item.impact);
            if(item.text && item.text!==item.legend)prose(root,'地方传闻',item.legend);
            if(item.proto==='magic-worldtree') {
                cities(root,app,'树中城',[item.treeCity]);
                cities(root,app,'附近城镇',(item.cities || []).filter((i: any)=>i!==item.treeCity));
            } else cities(root,app,item.proto==='nat-strait'?'两岸港城':item.proto==='nat-oasis'?'绿洲城':'附近城镇',item.cities);
            if(item.metrics?.ancient) {
                const group=node(section(root),'div','di-actions');
                button(group,'查看整片地貌',()=>detail.overview(item));
            }
            caption=proto.name;
        } else if(kind==='work') {
            const {facts:rows,kpiLabel,kpiVal,seg0,effTags,prose:base,proto}=G.PoiUI.workProfile(item,segIndex);
            const site=r?.wonderInput?.workSite;
            if(site?.riverW>0)rows.push(['河道宽度',Math.round(site.riverW)+' m']);
            if(item.segs.length>1)rows.unshift(['当前区段','第 '+(segIndex+1)+' / '+item.segs.length+' 段']);
            rows.splice(1,0,[kpiLabel,kpiVal]);
            facts(section(root),rows);
            prose(root,'工程效用',effTags.join('、'));
            prose(root,'工程志略',item.legend||base);
            const magic=G.DataWorks.MAGIC[seg0?.magic];
            if(item.legend && magic && !item.legend.includes(magic.desc))prose(root,magic.name,magic.desc);
            log(root,'本段沿革',seg0?.log);
            cities(root,app,'关联城镇',[item.city,...(seg0?.cities||[])]);
            if(item.segs.length>1) {
                const group=node(section(root,'工程分段'),'div','di-actions');
                item.segs.forEach((s: any,i: any)=>{
                    const text='第 '+(i+1)+' 段 · '+(s.builder?.country || '古国');
                    button(group,text,()=>detail.inspect({kind,id,segIndex:i})).disabled=i===segIndex;
                });
            }
            year=seg0?.start;
            position=G.DataWorks.siteAnchor(item,seg0,d.W,d.H);
            caption=proto.name+' · '+kpiVal;
        }
        if(r?.sk) {
            const sk=r.sk;
            facts(section(root,'当地环境'),[['气候',r.climate?.koppenName],['地貌',G.TownView.landscapeLabel(sk.landscape,sk.axes.terrain)]]);
            if(sk.notes?.length) {
                const notes=more(root,'推导说明');
                for(const text of sk.notes)node(notes,'p','di-note',text);
            }
        }
        const actions=node(section(root),'div','di-actions');
        if(kind==='city') {
            button(actions,'设为起点',()=>{detail.exit();app.routeFromCity(id,0);});
            button(actions,'设为终点',()=>{detail.exit();app.routeFromCity(id,1);});
        }
        if(Number.isFinite(year))button(actions,'时间线回望',()=>{
            detail.exit();
            app.jumpToHistoryYear(year,position.x,position.y);
        });
        button(actions,'标到世界地图',()=>G.PoiUI.pinToMap(app,app.nameOf(kind+':'+id,item.name),caption,position.x,position.y));
    }
    function settlementLabel(city: { pop: number; populationTier?: string }): string {
        return !city.pop ? '无人聚落' : city.populationTier==='site' ? '聚落' : '城市';
    }
    G.DetailInfo={render,heritageFacts,settlementLabel};
})(window);
