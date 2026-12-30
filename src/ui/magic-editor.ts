/* 世界编辑器中的魔法设置和地貌定位。所有坐标、半径都以物理高程网格为单位。 */
(function(G: any) {
    'use strict';
    const {ancientKeys,ancientKinds,BY_ID}=G.DataNaturals;
    const ancient=Object.fromEntries(ancientKinds.map((k: any)=>[ancientKeys[k],k]));
    const regions: string[]=G.DataNaturals.regions.slice(1);
    const colors=[null,[34,94,163],[188,76,46],[228,251,255],[135,130,211],[38,131,76],[97,73,110],[119,140,57],[153,151,146],
        [69,127,120],[189,113,55],[70,131,84],[104,103,151]];
    const points=['spring','hub','isle','crater','storm','fall'];
    const name=(k: string)=>BY_ID['magic-'+k].name;
    const hint: any={
        worldtree:'沿海平地 · 建议离岸约三分之一半径', ringsea:'临海大陆 · 建议离岸约一个半径',
        saltbasin:'内陆 · 需要整圈陆地',greatrift:'近海陆地 · 需要面向大海的出口',shatter:'近海山地 · 离岸约一个半径',
        storm:'无冰的海面', maelstrom:'无冰外海 · 水深超过 120 米',hub:'陆地或海面',fall:'河段上 · 避开源头和河口'
    };
    const clamp=(x: number,a: number,b: number)=>Math.min(b,Math.max(a,x));
    function limits(kind: string,W: number) {
        if(ancient[kind])return G.AncientPlacement.limits(ancient[kind],W);
        const t=points.includes(kind)?.003:G.DataNaturals.wideRegion(regions.indexOf(kind)+1)?.018:.012;
        return {min:1,max:Math.floor(W/8),recommended:Math.max(3,Math.round(t*W))};
    }
    // 高程、坡向和河道来自与发布相同的物理网格，标记可独立重绘。
    function relief(W: any,H: any,field: any) {
        const c=document.createElement('canvas');
        c.width=W; c.height=H;
        const g: any=c.getContext('2d'), f=g.createImageData(W,H), e=field.elev;
        for(let i=0;i<e.length;i++) {
            const z=e[i], water=z<=0 || field.lakes?.[i];
            const light=clamp(((e[i-1]??z)+(e[i-W]??z)-2*z)/60,-36,36);
            const t=water?clamp(-z/6500,0,1):clamp(z/3600,0,1);
            const ice=clamp((z-3200)/2100,0,1);
            const r=water?105-t*65:161+50*t+32*ice+light;
            const b=water?202-t*78:117-18*t+130*ice+light;
            const v=water?177-t*95:187-30*t+76*ice+light;
            const tone=colors[field.zone?.[i]];
            const a=tone?.length ? .28+.54*field.strength[i]/255 : 0;
            f.data[4*i]=tone?r+(tone[0]-r)*a:r;
            f.data[4*i+1]=tone?v+(tone[1]-v)*a:v;
            f.data[4*i+2]=tone?b+(tone[2]-b)*a:b;
            f.data[4*i+3]=255;
        }
        g.putImageData(f,0,0);
        if(field.rivers) {
            const {offs,pts}=field.rivers;
            g.strokeStyle='#427d9e'; g.lineWidth=1;
            g.beginPath();
            for(let i=1;i<offs.length;i++)
                for(let j=offs[i-1];j<offs[i];j++) {
                    const x=pts[j*7],y=pts[j*7+1];
                    if(j===offs[i-1]||Math.abs(x-pts[(j-1)*7])>W/2)g.moveTo(x,y);
                    else g.lineTo(x,y);
                }
            g.stroke();
        }
        return c;
    }
    let activeForceClose: (() => void) | null = null;
    function forceClose() {
        if (activeForceClose) activeForceClose();
    }
    function open(modal: any,state: any,hm: any,existing: any,run: any) {
        const W=hm.width,H=hm.height, scale=2*Math.PI*G.Config.toCfg(state).radius/W;
        const options=(title: string,list: string[])=>`<optgroup label="${title}">${list.map(k=>`<option value="${k}">${name(k)}</option>`).join('')}</optgroup>`;
        const dialog=document.createElement('dialog');
        dialog.className='mge';
        dialog.setAttribute('aria-label','魔法与地貌');
        dialog.innerHTML=`
          <header><strong>魔法与地貌</strong><nav><button data-do="map">地貌位置</button><button data-do="settings">魔法设置</button></nav>
            <button data-do="close" data-r="0" aria-label="关闭" title="取消修改">×</button></header>
          <div class="mge-map">
            <div class="mge-view"><canvas aria-label="地貌选址地图"></canvas>
              <div class="mge-line"><span data-pos>滚轮缩放 · 拖动平移</span><button data-do="fit">全图</button></div>
            </div>
            <aside><div class="mge-mode"><button data-do="auto">自动选址</button><button data-do="manual">手动放置</button></div>
              <p data-guide></p>
              <section data-opts>
                <label>地貌类型<select data-kind>${options('区域地貌',regions)}${options('地点',points)}${options('远古地貌 · 每种限一处',Object.keys(ancient))}</select></label>
                <p data-tip></p>
                <label>半径 <input type="number" step="1" data-rad> 格 <small data-km></small></label>
                <div class="mge-mode"><button data-do="add">新增</button><button data-do="move">移动所选</button><button data-do="del">删除</button></div>
              </section>
              <div class="mge-caption"><b data-count></b><button data-do="undo">撤销</button><button data-do="clear">清空</button></div>
              <div data-list></div>
            </aside>
          </div>
          <div class="mge-settings wiz" hidden></div>
          <footer><span role="status"></span><button data-do="preview">预览地貌</button><button class="primary" data-do="save">保存到草稿</button></footer>`;
        const $=(s: any)=>dialog.querySelector(s), button=(k: any)=>$('[data-do="'+k+'"]');
        const canvas=$('canvas'), g=canvas.getContext('2d'), kind=$('[data-kind]'), rad=$('[data-rad]'), view=$('.mge-view');
        const settings=$('.mge-settings'), status=$('[role=status]');
        const original=relief(W,H,{elev:hm.elev,lakes:hm.outlineLakes});
        let bg=original, sel=-1, action='add', busy=false, settled=false, mode='map', previewed='', automatic=existing;
        let zoom=1, cx=W/2,cy=H/2, drag: { id: number; x: number; y: number; cx: number; cy: number; moved: boolean } | null = null;
        const undo: any=[];
        const manual=()=>state.magic?.terrain && state.magic.places;
        const sites=()=>manual() || (state.magic?.terrain ? automatic : []);
        const tell=(text: any,error=false)=>{status.textContent=text;status.classList.toggle('err',error);};
        const resetSettings=()=>{
            settings.replaceChildren(document.createElement('div'));
            G.Wizard.editMagic(settings.firstChild,state,{hideSpecies:true});
        };
        const tab=(k: any)=>{
            mode=k;
            settings.hidden=k!=='settings'; $('.mge-map').hidden=!settings.hidden;
            for(const b of ['settings','map']) button(b).classList.toggle('on',b===k);
            if(k==='settings')resetSettings();
            else render();
        };
        const projection=()=>{
            const w=canvas.clientWidth,h=canvas.clientHeight,s=Math.min(w/W,h/H)*zoom;
            cx=s*W<=w?W/2:clamp(cx,w/2/s,W-w/2/s);
            cy=s*H<=h?H/2:clamp(cy,h/2/s,H-h/2/s);
            return {w,h,s,l:w/2-cx*s,t:h/2-cy*s};
        };
        function draw() {
            if(mode!=='map')return;
            const {w,h,s,l,t}=projection(), ratio=window.devicePixelRatio || 1;
            if(!w || !h)return;
            canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
            g.setTransform(ratio,0,0,ratio,0,0);
            g.drawImage(bg,l,t,W*s,H*s);
            g.beginPath();g.rect(l,t,W*s,H*s);g.clip();
            sites().forEach((p: any,i: any)=>{
                const y=t+p.y*s,r=(p.radius||limits(p.kind,W).recommended)*s;
                const rx=Math.min(W*s*.5,r/Math.max(.05,Math.sin(Math.PI*p.y/H)));
                for(const x of [p.x*s+l,(p.x-W)*s+l,(p.x+W)*s+l]){
                    if(x+rx+10<0 || x-rx-10>w)continue;
                    g.strokeStyle=i===sel?'#ff5f00':'#283536';
                    g.lineWidth=i===sel?2:1;
                    g.fillStyle=i===sel?'#ff7c203d':'#f5e2be36';
                    g.beginPath();g.ellipse(x,y,rx,r,0,0,Math.PI*2);g.fill();g.stroke();
                    g.fillStyle=i===sel?'#ea5100':'#27343c';g.strokeStyle='#fff9e6';g.lineWidth=1.3;
                    g.beginPath();g.arc(x,y,8,0,Math.PI*2);g.fill();g.stroke();
                    g.fillStyle='#fff';g.font='bold 10px sans-serif';g.textAlign='center';g.textBaseline='middle';g.fillText(i+1,x,y+.5);
                }
            });
        }
        function position(e: any) {
            const {s,l,t}=projection();
            if (!(s > 0)) return { x: -1, y: -1 };
            return {x:Math.floor((e.offsetX-l)/s)+.5,y:Math.floor((e.offsetY-t)/s)+.5};
        }
        function guide() {
            const {min,max}=limits(kind.value,W);
            rad.min=min; rad.max=max;
            $('[data-km]').textContent='约 '+Math.round(rad.value*scale)+' 公里';
            $('[data-tip]').textContent=(hint[kind.value] || (ancient[kind.value]?'连续陆地 · 海拔不超过 3100 米':'陆地 · 避开湖泊'))+'，半径 '+min+'–'+max+' 格';
        }
        function render() {
            const m=manual(), all=sites(), p=all[sel];
            button('auto').classList.toggle('on',!!state.magic?.terrain&&!m);
            button('manual').classList.toggle('on',!!m);
            button('undo').disabled=!undo.length;
            button('clear').disabled=!m?.length;
            button('move').disabled=button('del').disabled=!p;
            button('move').classList.toggle('on',action==='move');
            button('add').classList.toggle('on',action==='add');
            $('[data-opts]').hidden=!m;
            $('[data-guide]').textContent=m ? (action==='move'?'在图上点击新位置，也可以直接修改半径。':'选择类型后点击地图放置。只生成清单中的地貌。选中后可移动或更改半径。') :
                state.magic?.terrain?'预览可查看自动选址。切到手动会复制当前位置，可逐项调整。':'魔法地貌已关闭。选择选址方式即可开启，也可单独设置魔法之风。';
            $('[data-count]').textContent='地貌 · '+all.length+' 处';
            const list=$('[data-list]'), top=list.scrollTop;
            list.replaceChildren(...all.map((item: any,i: any)=>{
                const b=document.createElement('button');
                b.dataset['site']=i;b.classList.toggle('on',i===sel);
                b.textContent=(i+1)+'　'+name(item.kind);
                const small=document.createElement('small');
                small.textContent=Math.floor(item.x)+' , '+Math.floor(item.y);
                b.append(small);return b;
            }));
            list.scrollTop=top;
            if(m)guide();
            draw();
        }
        function select(i: any) {
            sel=i;action=i>=0?'move':'add';
            const p=sites()[i];
            if(p){kind.value=p.kind;rad.value=p.radius || limits(p.kind,W).recommended;}
            render();
            if(p)$('[data-site="'+i+'"]')?.scrollIntoView({block:'nearest'});
        }
        function changed(){
            bg=original;previewed='';
            tell('位置和范围已调整。预览会重算海岸、气候与河道。');
        }
        function remember(){
            undo.push({magic:structuredClone(state.magic),automatic});
            if(undo.length>60)undo.shift();
            changed();
        }
        function toManual() {
            const m=state.magic;
            m.ancient='none';delete m.ancientCount;delete m.ancientKinds;
            m.places=automatic.map((p: any)=>{
                const {min,max,recommended}=limits(p.kind,W);
                return {kind:p.kind,x:p.x,y:p.y,radius:clamp(Math.round(p.radius||recommended),min,max)};
            });
        }
        function place(p: { x: number; y: number }){
            const list = manual();
            if(!list)return;
            if(!(p.x>=0 && p.y>=0 && p.x<W && p.y<H))return;
            const k=kind.value;
            if(action==='add' && ancient[k] && list.some((a: { kind: string })=>a.kind===k)){
                tell(name(k)+'只能有一处，请选中已有地貌后移动。',true);return;
            }
            const lim = limits(k, W);
            const radius = clamp(Math.round(+rad.value || lim.recommended), lim.min, lim.max);
            remember();
            if(action==='add'){list.push({...p,kind:k,radius});sel=list.length-1;}
            else if(sel>=0 && sel<list.length) Object.assign(list[sel],p);
            else return;
            select(sel);
        }
        function check(){
            if(state.magic)G.MagicSettings.validate(state.magic);
        }
        async function preview() {
            check();
            const key=JSON.stringify(state.magic || null);
            if(!state.magic?.terrain){bg=original;draw();tell('未启用特殊地貌，将使用自然地形。');return;}
            if(previewed===key){tell('预览完成 · '+sites().length+' 处');return;}
            const opener=document.activeElement;
            busy=true;
            dialog.inert=true;
            tell('正在推演地形、气候与河道…');
            try {
                const data=await run(state);
                if (settled) return;
                automatic=data.sites;
                bg=relief(W,H,data);
                previewed=key;
                const missed=(data.selection||[]).filter((k: any)=>!automatic.some((p: any)=>p.kind===ancientKeys[k]));
                render();
                tell('预览完成 · '+automatic.length+' 处'+(missed.length?'。未找到适宜位置　'+missed.map((k: any)=>G.DataNaturals.ancientNames[k]).join('、'):''),!!missed.length);
            } finally {
                busy=false;
                if (!settled) {
                    dialog.inert=false;
                    if (opener instanceof HTMLElement && dialog.contains(opener)) opener.focus({preventScroll:true});
                }
            }
        }
        modal.onclick=null;
        modal.hidden=false;
        modal.replaceChildren(dialog);
        rad.value=limits(kind.value,W).recommended;
        const observer=new ResizeObserver(draw);observer.observe(view);
        canvas.onpointerdown=(e: PointerEvent)=>{
            // 第二根手指参与时，原指针即使未移动也不再是一次点按。
            if (drag && e.pointerId!==drag.id) {
                drag=null;
                return;
            }
            if (!e.isPrimary || e.button !== 0 || drag) return;
            drag={id:e.pointerId,x:e.clientX,y:e.clientY,cx,cy,moved:false};
            try { canvas.setPointerCapture(e.pointerId); } catch { /* 合成事件忽略 */ }
        };
        canvas.onpointermove=(e: PointerEvent)=>{
            const p=position(e);
            if(p.x>=0 && p.x<W && p.y>=0 && p.y<H)
                $('[data-pos]').textContent=(p.x*360/W-180).toFixed(1)+'°　'+(90-p.y*180/H).toFixed(1)+'°　'+Math.round(hm.elev[Math.floor(p.y)*W+Math.floor(p.x)])+' m（底图）';
            if(!drag || !e.isPrimary || e.pointerId!==drag.id)return;
            const dx=e.clientX-drag.x,dy=e.clientY-drag.y,s=projection().s;
            if(dx*dx+dy*dy>16)drag.moved=true;
            if(drag.moved && s>0){cx=drag.cx-dx/s;cy=drag.cy-dy/s;draw();}
        };
        canvas.onlostpointercapture=canvas.onpointercancel=(e: PointerEvent)=>{ if (drag && e.pointerId === drag.id) drag=null; };
        canvas.onpointerup=(e: PointerEvent)=>{
            if (!drag || !e.isPrimary || e.pointerId!==drag.id) return;
            const click=!drag.moved && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<=4;
            drag=null;
            if(!click)return;
            const {s}=projection();
            if(!(s>0))return;
            const p=position(e);
            const i=sites().findIndex((a: any)=>{
                const rawDx = Math.abs(a.x - p.x);
                const dx = Math.min(rawDx, W - rawDx);
                return Math.hypot(dx, a.y - p.y) * s < 9;
            });
            if(i!==-1)select(i);
            else place(p);
        };
        canvas.onwheel=(e: any)=>{
            e.preventDefault();
            const {s,w,h}=projection(), prev=zoom;
            if (!(s > 0)) return;
            zoom=clamp(zoom*Math.exp(-e.deltaY*.0015),1,24);
            cx+=(e.offsetX-w/2)/s*(1-prev/zoom);cy+=(e.offsetY-h/2)/s*(1-prev/zoom);draw();
        };
        rad.onchange=()=>{
            const {min,max,recommended}=limits(kind.value,W);
            rad.value=clamp(Math.round(+rad.value||recommended),min,max);
            if(manual()?.[sel]){remember();manual()[sel].radius=+rad.value;}
            render();
        };
        kind.onchange=()=>{rad.value=limits(kind.value,W).recommended;select(-1);};
        for(const event of ['change','click'])settings.addEventListener(event,(e: any)=>{
            if(event==='click'&&!e.target.closest('button'))return;
            sel=-1;action='add';changed();
            if(!state.magic?.places)automatic=[];
        });
        return new Promise<boolean>(resolve=>{
            const first=button('map'), last=button('save');
            // 原生模态框使底层编辑器不可操作。首尾循环还要避免 Tab 跳出地图 iframe。
            const keepFocus=(e: KeyboardEvent)=>{
                if (e.isComposing || e.keyCode===229) return;
                if (e.key==='Enter' && e.repeat && e.target instanceof HTMLButtonElement) e.preventDefault();
                if (e.key!=='Tab') return;
                const current=document.activeElement;
                if (!busy && current!==dialog && dialog.contains(current) && current!==(e.shiftKey?first:last)) return;
                e.preventDefault();
                if (!busy) (e.shiftKey?last:first).focus();
            };
            const finish=(result: boolean)=>{
                if (settled) return;
                settled = true;
                if (activeForceClose === forced) activeForceClose = null;
                observer.disconnect();
                document.removeEventListener('keydown',keepFocus);
                dialog.close();
                modal.hidden=true;modal.replaceChildren();
                // 保存会重绘侧栏，原来的入口按钮将被替换。
                if (result || document.activeElement===document.body)
                    document.getElementById('edOverlay')?.focus({preventScroll:true});
                resolve(result);
            };
            const forced = () => finish(false);
            activeForceClose = forced;
            dialog.oncancel=e=>{
                e.preventDefault();
                if (!busy) finish(false);
            };
            dialog.onclick=async e=>{
                if(busy)return;
                const target=e.target instanceof Element ? e.target.closest('button') : null;
                if(!target)return;
                const op=target.dataset['do'];
                if(target.dataset['site']!=null){select(+target.dataset['site']);return;}
                try{
                    if(op==='close')finish(false);
                    if(op==='settings'||op==='map')tab(op);
                    if(op==='fit'){zoom=1;cx=W/2;cy=H/2;draw();}
                    if(op==='add')select(-1);
                    if(op==='move')select(sel);
                    if(op==='del'||op==='clear'){
                        const list = manual();
                        if(!list)return;
                        if(op==='clear'){
                            if(!list.length)return;
                            remember();
                            list.length=0;
                        } else {
                            if(sel<0 || sel>=list.length)return;
                            remember();
                            list.splice(sel,1);
                        }
                        select(-1);
                    }
                    if(op==='auto'||op==='manual'){
                        if(op==='manual' && manual())return;
                        if(op==='auto' && state.magic?.terrain && !manual())return;
                        remember();
                        state.magic ||= G.MagicSettings.defaults();
                        state.magic.terrain=true;
                        if(op==='manual')toManual();
                        else {delete state.magic.places;state.magic.ancient='rare';automatic=[];}
                        select(-1);
                    }
                    if(op==='undo'){
                        const entry=undo.pop();automatic=entry.automatic;
                        if(entry.magic)state.magic=entry.magic;else delete state.magic;
                        changed();select(-1);
                    }
                    if(op==='preview'){tab('map');await preview();}
                    if(op==='save'){
                        check();
                        if(manual()?.length)await preview();
                        if(settled)return;
                        finish(true);
                    }
                }catch(err: any){tell(err.message,true);}
            };
            dialog.showModal();
            document.addEventListener('keydown',keepFocus);
            tab('map');first.focus();
            tell('保存到草稿后，生成世界时生效。改变地貌会重新推演水系和历史。');
        });
    }
    G.MagicEditor={open,limits,forceClose};
})(window);
