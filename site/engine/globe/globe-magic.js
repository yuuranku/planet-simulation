/* 沿用球体的经纬度、相机、主题纹理与遮挡检测。地貌和节点都锚在主星表面。 */
(function (G) {
    'use strict';
    G.loadAtlasTheme = async (world, key) => {
        const item = world.themes[key];
        if (!item.pending) item.pending = G.parent.app.globeTheme(key, structuredClone(world.magic));
        try {
            const bitmap = await item.pending;
            if (item.bitmap && item.bitmap !== bitmap) bitmap.close();
            else item.bitmap = bitmap;
        } finally { delete item.pending; }
    };
    G.mountGlobeMagic = ({world,places,planet,camera,controls,sky,draw,textures}) => {
        const state=world.magic, $=id=>document.getElementById(id), theme=$('globe-theme');
        const panel=document.createElement('div');
        panel.id='globe-magic';
        panel.innerHTML=`<div class="gm-options" aria-busy="false" hidden>
            <label class="field">魔力分布<select id="gm-mode"><option value="total">魔力强度</option><option value="dominant">主导风系</option></select></label>
            <div id="gm-legend"></div>
            <div id="gm-seasons" class="gm-row" aria-label="显示季节"></div>
            <div id="gm-layers" class="gm-row" aria-label="风系叠图"></div>
          </div>
          <label class="field">循迹探访<select id="gm-sites"><option value="">选择地貌或节点</option></select></label>
          <div id="gm-readout" role="status"></div>`;
        theme.parentElement.after(panel);
        const mode=$('gm-mode'),sites=$('gm-sites'),info=$('gm-readout'),options=panel.querySelector('.gm-options');
        const groups=new Map();
        for (const [i,p] of places.entries()) {
            if (!['realm','wind'].includes(p.kind)) continue;
            const key=p.kind==='wind'?'魔力节点':p.category;
            if (!groups.has(key)) {
                const group=document.createElement('optgroup');
                group.label=key; groups.set(key,group); sites.append(group);
            }
            groups.get(key).append(new Option(p.name,i));
            p.el.style.setProperty('--gm-color',p.kind==='wind'?state.schools[p.wind].color:
                p.span ? '#99c488' : ['','#68ddf0','#ff9650','#a5e6ff','#c3afff','#8feaaa','#ce91ec','#d895e5'][p.zone]);
        }
        state.schools.forEach((s,i)=>mode.add(new Option(s.name,i)));
        mode.value=state.mode;
        const seasons=$('gm-seasons'), layers=$('gm-layers');
        function addButton(group,name,active,press) {
            const b=document.createElement('button');
            b.type='button'; b.textContent=name;
            b.setAttribute('aria-pressed',active());
            b.addEventListener('click',()=>{press(); update();});
            group.append(b);
            return b;
        }
        ['春分','夏至','秋分','冬至'].forEach((s,i)=>
            addButton(seasons,s,()=>state.season===i,()=>{state.season=i;}));
        for (const [k,label] of [['flows','流线'],['ley','灵脉'],['marks','异境'],['monsoon','季风'],['currents','洋流']]) {
            if(k==='marks' && !places.some(p=>p.kind==='realm')) continue;
            const b=addButton(layers,label,()=>state[k],()=>{state[k]=!state[k];});
            b.dataset.key=k;
        }
        function legend() {
            const box=$('gm-legend');
            box.replaceChildren();
            if (state.mode==='dominant') {
                for(const s of state.schools) {
                    const item=document.createElement('span');
                    item.style.setProperty('--gm-color',s.color); item.textContent=s.name;
                    box.append(item);
                }
            } else box.innerHTML='<small>0</small><i></i><small>100</small>';
        }
        const targetOrigin = location.origin && location.origin !== 'null' ? location.origin : '*';
        const tell=data=>parent.postMessage(data,targetOrigin);
        let request=0, probe=0, timer, picked=null;
        function read(lon,lat,title='') {
            picked={lon,lat,title};
            tell({type:'globe-magic-probe',id:++probe,lon,lat,season:state.season});
        }
        function update() {
            for(const [i,b] of [...seasons.children].entries()) b.setAttribute('aria-pressed',i===state.season);
            for(const b of layers.children) b.setAttribute('aria-pressed',state[b.dataset.key]);
            legend();
            if(picked) read(picked.lon,picked.lat,picked.title);
            const id=++request;
            clearTimeout(timer);
            options.setAttribute('aria-busy','true');
            if (!picked) info.textContent='正在更新球面…';
            timer=setTimeout(()=>tell({type:'globe-magic-texture',id,options:state}),100);
        }
        G.addEventListener('message',e=>{
            if(e.source!==parent || (targetOrigin !== '*' && e.origin!==location.origin)) return;
            if (!e.data || typeof e.data !== 'object') return;
            const {type,id,bitmap,probe:sample,error}=e.data;
            if(type==='globe-magic-view'){
                const next=e.data.options;
                picked=null; probe++; sites.value='';
                info.textContent=''; $('globe-coordinates').textContent='';
                if(next.theme==='magic'){
                    Object.assign(state,next);
                    mode.value=state.mode;
                    if(world.themes?.magic?.bitmap){
                        update();
                    }else{
                        for(const [i,b] of [...seasons.children].entries()) b.setAttribute('aria-pressed',i===state.season);
                        for(const b of layers.children) b.setAttribute('aria-pressed',state[b.dataset.key]);
                        legend();
                    }
                }
                selectTheme(next.theme);
            } else if(type==='globe-magic-texture'){
                if (id!==request) {bitmap?.close(); return;}
                options.setAttribute('aria-busy','false');
                if(error){info.textContent=error;return;}
                if (!picked) info.textContent='';
                const texture=textures.get('magic');
                world.themes.magic.bitmap?.close();
                world.themes.magic.bitmap=bitmap;
                if(texture){texture.image=bitmap;texture.needsUpdate=true;}
                draw();
            } else if(type==='globe-magic-probe' && id===probe) {
                if(!sample){info.textContent=error||'';return;}
                const s=state.schools[sample.wind];
                info.textContent=(picked.title?picked.title+'\n':'')+'魔力 '+sample.mana+' / 100　'+s.name+' '+sample.share+'%\n风向 '+sample.direction+'　最近节点 '+sample.node;
            }
        });
        function clearLocation() {
            sites.value=''; info.textContent=''; picked=null; probe++;
            draw();
        }
        $('globe-reset').addEventListener('click',clearLocation);
        function showTheme(){
            options.hidden=theme.value!=='magic';
            panel.hidden=!['magic','terrain','terrainMap','compo','poi'].includes(theme.value);
            if (options.hidden && places[sites.value]?.kind==='wind') return clearLocation();
            draw();
        }
        mode.onchange=()=>{state.mode=mode.value; update();};
        theme.addEventListener('change',showTheme);
        function selectTheme(value){
            theme.value=value;
            theme.dispatchEvent(new Event('change'));
        }
        function focus(index){
            const p=places[index];
            if (!p) return;
            if(p.kind==='wind'){
                if (theme.value!=='magic') selectTheme('magic');
                if(!state.ley){state.ley=true;update();}
            } else if (theme.value==='magic' && !state.marks) {
                state.marks=true; update();
            }
            if ($('globe-play').getAttribute('aria-pressed')==='true') $('globe-play').click();
            if ($('globe-day-night').checked) $('globe-day-night').click();
            sky?.resetCamera();
            planet.updateWorldMatrix(true,false);
            const center=planet.getWorldPosition(p.v.clone());
            const normal=p.v.clone().transformDirection(planet.matrixWorld);
            controls.target.copy(center);
            camera.position.copy(center).addScaledVector(normal,p.kind==='wind'?3.15:2.78);
            controls.update();
            $('globe-coordinates').textContent=Math.abs(p.lat).toFixed(2)+'° '+(p.lat>=0?'N':'S')+' · '+Math.abs(p.lon).toFixed(2)+'° '+(p.lon>=0?'E':'W');
            const detail=p.kind==='realm'?p.category+' · '+(p.span ? '约 '+p.span.toLocaleString('zh-CN')+' km' : p.area.toLocaleString('zh-CN')+' km²'):p.degree+' 条灵脉';
            read(p.lon,p.lat,p.span ? detail : p.name+' · '+detail);
            draw();
        }
        sites.onchange=()=>{
            if(sites.value!=='') focus(+sites.value);
            else clearLocation();
        };
        sites.title='定位时暂停自转、关闭昼夜光照，可在下方重新开启';
        legend(); showTheme();
        sky?.resetCamera();
        // 初次进入先展示日照全图，保留天体时间与自转控制。
        if ($('globe-day-night').checked) $('globe-day-night').click();
        if (state.theme!=='terrain') selectTheme(state.theme);
        return {
            pick(lon,lat){ if (!panel.hidden){sites.value=''; read(lon,lat);draw();} },
            visible(p,distance){
                const kind=theme.value;
                if(distance>5.5) return false;
                const focus=places[sites.value];
                if(focus && p!==focus && focus.v.dot(p.v)>.997) return false;
                if (p.kind==='wind') return kind==='magic' && state.ley && (distance<3.3 || p.degree>=3);
                if (p.kind==='realm') return !panel.hidden && (kind!=='magic'||state.marks) && (p.span || p.zone<=3 || distance<3.2);
                if (kind==='magic') return false;
                if (kind==='terrain' || kind==='terrainMap' || kind==='compo') return distance<2.6 || (p.kind==='state' && distance<4.5);
                return true;
            }
        };
    };
})(globalThis);
