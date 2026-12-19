(function (hostGlobal: typeof globalThis) {
    'use strict';
    type ModRules = Record<string,string>;
    const G = hostGlobal as typeof globalThis & {
        Config:{APP_VERSION:string;Q:unknown};
        WorldStore:{openDb(name:string,version:number,store:string,options:{blockedMessage:string}):Promise<IDBDatabase>};
        ModApi?:{
            packageSchema(bytes:Uint8Array):Promise<1|2>;metricPackages?(world:unknown):readonly unknown[];
            unpackWithFiles?(bytes:Uint8Array):Promise<Prepared>;validate?(input:unknown):ModItem;unpack?(bytes:Uint8Array):Promise<ModItem>;
            resolve?(items:unknown,game:string):readonly ModItem[];analyze?(items:unknown,game:string|null):{overlapReport?:unknown;poolReport?:unknown;rules:ModRules;overrides:readonly ModOverride[]};
            evaluatePackages?(items:unknown):readonly unknown[];
        };
        ModHost?:{
            useIndexedDb?():Promise<void>;
            libraryDatabase?():Promise<IDBDatabase>;
            preparePackage(mod:ModItem,files:ReadonlyMap<string,Uint8Array>):Promise<Prepared>;
            stagePackages(tx:IDBTransaction,items:Map<string,Prepared>,removed:string[]):void;
            packages():Promise<ModItem[]>;storedFiles(mod:ModItem):ReadonlyMap<string,Uint8Array>;
        };
        NativeMods:unknown;
        ModManifest:{
            evaluate(items:unknown,world:unknown,index:number):Result[];
            resolve(input:unknown,version:string):readonly ModItem[];
            analyze(items:readonly ModItem[],version:string):{rules:ModRules;overrides:readonly ModOverride[]};
            settings(rules:ModRules):Record<string,unknown>;
            presets(rules:ModRules,questions:unknown):ModRules;
            pick(rules:ModRules,...scopes:string[]):ModRules;
            restore(input:unknown):ModRules;
            equivalent(a:unknown,b:unknown):boolean;
            validate(input:unknown):ModItem;
            unpack(bytes:Uint8Array):Promise<ModItem>;
            describe(key:string):{label:string;type:string}|undefined;
        }
    };
    const M = G.ModManifest, version = G.Config.APP_VERSION;
    type Prepared = {mod:ModItem;files:Map<string,Uint8Array>};
    const pending=new Map<string,Prepared>();
    const profileLimit=16*1024*1024;
    const dbName = 'planet-native-mods-1';
    type ModItem = {workerOverlay?:string;hooks?:readonly {key:string;mode:string}[];periods?:readonly unknown[];libraries?:readonly unknown[];regions?:readonly unknown[];system?:readonly {label:string}[];scope?:string;logic?:readonly {id:string;file:string;sha256:string;bytes:number}[];schema?:number;id:string; name:string; version:string; rules:Record<string,string>;
        requires:Record<string,string>; gameVersions:readonly string[]; conflicts:readonly string[]; loadAfter:readonly string[];
        author?:string; description?:string; license?:string; homepage?:string};
    type ModState = {packages:ModItem[]; current:number; profiles:{name:string;order:string[]}[]; revision:number};
    type ModOverride = {from:string;to:string;name:string};
    let state:ModState, revision:number;
    const key = (m:ModItem) => m.id + '@' + m.version;
    const active = () => state.profiles[state.current].order;
    const resolve = () => (G.ModApi?.resolve ? G.ModApi.resolve(active().map(k => {
        const item=state.packages.find(m=>key(m)===k);
        if(!item)throw Error('组合缺少模组 '+k+'，请重新导入或移除缺失项');
        return item;
    }), version) : M.resolve(active().map(k => {
        const item=state.packages.find(m=>key(m)===k);
        if(!item)throw Error('组合缺少模组 '+k+'，请重新导入或移除缺失项');
        return item;
    }), version));
    const button = document.createElement('button');
    button.className = 'hbtn';
    button.textContent = '模组';
    document.getElementById('homeCreate')!.before(button);
    const panel = document.createElement('dialog');
    panel.id = 'modCenter';
    panel.innerHTML = `
      <header><button id="mcClose">← 返回</button><strong>模组管理</strong>
        <button id="mcImport">导入 JSON / ZIP</button><button id="mcExport">导出组合</button>
        <button id="mcReport">导出诊断</button><button id="mcSave">保存组合</button></header>
      <div class="mc-grid">
        <section><small>已启用</small><b id="mcTotal"></b><select aria-label="当前组合"></select>
        <button id="mcRename">改名</button><button id="mcNew">复制组合</button>
        <button id="mcDelete">删除组合</button><button id="mcReset">恢复原版</button><input type="file" hidden accept=".json,.zip,application/json,application/zip"><select id="mcFilter" aria-label="筛选模组"><option value="all">全部</option><option value="on">已启用</option><option value="off">已禁用</option><option value="system">系统</option><option value="theme">外观</option><option value="preset">向导预设</option></select>
        <p>只影响新建世界。关闭将放弃未保存的更改。</p></section>
        <div class="mc-index"><input type="search" aria-label="搜索模组" placeholder="搜索名称或 ID">
        <small>状态　位次　名称与版本　／　排序</small><main></main></div>
        <aside><button id="mcCode">代码模组</button><button id="mcHelp" aria-controls="mcGuide" aria-expanded="false">使用帮助</button>
        <div id="mcDetail"></div>      <div id="mcGuide" hidden>
        <strong>第一次使用</strong>
        <ol>
          <li>导入 JSON 或 ZIP。ZIP 根目录须直接包含 mod.json。</li>
          <li>启用模组，检查窗口底部的加载顺序，点击保存组合。</li>
          <li>新建世界时确认使用组合。旧世界继续使用各自的快照。</li>
        </ol>
        <p>同一模组只启用一个版本。缺少前置包时先安装并启用它。只有直接声明前置关系才能覆盖同名规则。↑↓ 调整同等条件下的加载顺序。</p>
        <p>恢复原版只清空当前组合。换设备前导出组合，并另外导出世界文件。反馈问题可使用导出诊断。</p>
      </div>
</aside>
      </div><footer aria-live="polite"></footer>`;
    // The visible home page belongs to the shell. Keep storage and the
    // world lifecycle in the engine, with the dialog in the active document.
    let host = document;
    try {
        if (parent.document.getElementById('openNativeMods')) host=parent.document;
    } catch (_) { /* Cross-origin embeds use the local dialog. */ }
    host.getElementById('modCenter')?.remove();
    host.body.append(panel);
    function count() {
        button.textContent='模组 · '+saved.length;
        const total=host.getElementById('modCount');
        if(total)total.textContent=String(saved.length);
    }
    function el(s: 'select' | '#mcFilter'): HTMLSelectElement;
    function el(s: '[type=search]' | '[type=file]'): HTMLInputElement;
    function el(s: 'footer' | 'main' | '#mcGuide'): HTMLElement;
    function el(s: string): HTMLButtonElement;
    function el(s: string): HTMLElement {
        const node = panel.querySelector<HTMLElement>(s);
        if (!node) throw Error('缺少模组控件 '+s);
        return node;
    }
    el('#mcCode').onclick = () => {
        const href = host.location.href.replace(/\/__mods\/[a-f0-9]{64}\//, '/');
        host.location.assign(new URL('mods.html',href).href);
    };
    el('#mcHelp').onclick = () => {
        const guide = el('#mcGuide');
        guide.hidden = !guide.hidden;
        el('#mcDetail').hidden=!guide.hidden;
        el('#mcHelp').setAttribute('aria-expanded', String(!guide.hidden));
        if (!guide.hidden && host.defaultView?.matchMedia?.('(max-width:680px),(max-height:540px)').matches) guide.scrollIntoView({block:'nearest'});
        else el('aside').scrollTop=0;
    };
    const message = (text:string) => { el('footer').textContent = text; };
    const error = (e:unknown) => message('操作失败 · ' + (e instanceof Error ? e.message : String(e)));
    const legacyDb = ():Promise<IDBDatabase> => G.WorldStore.openDb(dbName,1,'library',{
        blockedMessage:'请关闭占用模组库的其他标签页'
    });
    const openDb=()=>G.ModHost?.libraryDatabase?.()??legacyDb();
    async function read() {
        const load=(db:IDBDatabase)=>new Promise<ModState|undefined>((ok, fail) => {
            const get = db.transaction('library').objectStore('library').get('data');
            get.onerror = () => fail(get.error);
            get.onsuccess = () => ok(get.result);
        });
        state=await load(await openDb()) ?? (G.ModHost?.libraryDatabase ? await load(await legacyDb()) : undefined) ?? { current: 0, profiles: [{name:'默认',order:[]}], packages:[], revision:0 };
        revision=state.revision;
    }
    function compile(mods:readonly ModItem[], report?:ModOverride[]) {
        const {rules,overrides}=G.ModApi?.analyze ? G.ModApi.analyze(mods,version) : M.analyze(mods,version);
        if(report) report.push(...overrides);
        for (const m of mods) M.presets(m.rules,G.Config.Q);

        return rules;
    }
    function download(name:string, value:unknown) {
        const a=document.createElement('a');
        const blob=new Blob([JSON.stringify(value,null,2)],{type:'application/json'});
        if(blob.size>profileLimit)throw Error('组合超过 16 MiB，请拆分导出');
        a.href=URL.createObjectURL(blob);
        a.download=name+'.json';
        document.body.append(a);
        try { a.click(); } finally { a.remove(); }
        setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }
    function diagnostics(){
        try {
            const result=G.ModApi?.analyze?.(resolve(),version);
            return {overlapReport:result?.overlapReport??[],poolReport:result?.poolReport??[]};
        } catch(error){return {error:String(error)};}
    }
    el('#mcReport').onclick=()=>download('mod-report',{
        ...diagnostics(),game:version, selected:active(), installed:state.packages.map(key), status:el('footer').textContent
    });
    el('#mcExport').onclick=()=>{
        try {
            const packages=resolve();
            compile(packages);
            const logicFiles:{id:string;version:string;file:string;data:string}[]=[];
            for(const m of packages) if(m.schema===2) for(const lg of m.logic??[]){
                const data=(pending.get(key(m))?.files??G.ModHost?.storedFiles(m))?.get(lg.file);
                if(!data||data.length!==lg.bytes) throw Error('组合中的逻辑包 '+key(m)+' 缺少模块字节，请重新导入对应 ZIP 后再导出');
                let bin='';
                for(let i=0;i<data.length;i+=0x8000) bin+=String.fromCharCode(...data.subarray(i,i+0x8000));
                logicFiles.push({id:m.id,version:m.version,file:lg.file,data:btoa(bin)});
            }
            download('planet-mod-profile',{profile:1,packages,...(logicFiles.length?{logicFiles}:{})});
        } catch(e){error(e);}
    };
    el('#mcDelete').onclick=()=>{
        if(state.profiles.length===1)return message('请保留至少一套组合');
        if(confirm('删除组合？已安装的模组将保留。')){
            state.profiles.splice(state.current,1);
            state.current=0;
            render();
        }
    };
    function details(m:ModItem){
        const detail=el('#mcDetail');
        detail.replaceChildren();
        const line=(title:string,value:string)=>{
            const p=document.createElement('p');
            p.textContent=title+'　'+value;
            detail.append(p);
            return p;
        };
        line(m.name,key(m));
        for(const [label,v] of Object.entries({'作者':m.author,'简介':m.description,'协议':m.license,'主页':m.homepage,
            '适用':m.gameVersions.join(' / '),'依赖':Object.entries(m.requires).map(([k,v])=>k+' '+v).join('、'),
            '后置于':m.loadAfter.join('、'),'互斥':m.conflicts.join('、')}))if(v)line(label,v);
        for(const [k,v] of Object.entries(m.rules)){
            const spec=M.describe(k);
            const row=line((spec?.label??'')+' · '+k,k==='marker'?'':v);
            if(spec?.type==='color'&&/^#[0-9a-f]{6}$/i.test(v)){
                const chip=document.createElement('i');chip.style.backgroundColor=v;row.append(chip);
            }
            if(k==='marker'){
                const grid=document.createElement('div');
                grid.className='mc-marker';
                grid.style.color=m.rules['markerColor'] || '#173957';
                for(const bit of v){
                    const pixel=document.createElement('span');
                    if(bit==='1') pixel.style.background='currentColor';
                    grid.append(pixel);
                }
                detail.append(grid);
            }
        }
        for(const [label,count] of [
            ['历史阶段',m.periods?.length],['人文资料',m.libraries?.length],['区域规则',m.regions?.length],['派生指标',m.system?.length],['逻辑模块',m.logic?.length],['计算挂钩',m.hooks?.length],['独立推演构建',m.workerOverlay?1:0]
        ] as const) if(count)line(label,'× '+count);
        const remove=document.createElement('button');
        remove.textContent='卸载';
        remove.onclick=()=>{
            if(!confirm('从所有组合移除 '+key(m)+'？已有世界保留规则副本。'))return;
            pending.delete(key(m));
            state.packages=state.packages.filter(item=>key(item)!==key(m));
            for(const p of state.profiles)p.order=p.order.filter(id=>id!==key(m));
            render();
        };
        detail.append(remove);
    }
    function render() {
        el('#mcTotal').textContent=String(active().length);
        const visible:ModItem[]=[];

        el('select').replaceChildren(...state.profiles.map((p,i) => new Option(p.name,String(i),false,i===state.current)));
        const list = el('main'), q = el('[type=search]').value.toLowerCase();
        list.replaceChildren();
        const ids = [...new Set([...active(),...state.packages.map(key)])];
        const indexed = new Map(state.packages.map(m => [key(m),m]));
        for (const id of ids) {
            const m = indexed.get(id);
            if (!m) {
                const missing = document.createElement('button');
                missing.textContent = '移除缺失项 '+id;
                missing.onclick = () => { active().splice(active().indexOf(id),1); render(); };
                list.append(missing);
                continue;
            }
            const filter=el('#mcFilter').value;
            if(filter==='on' && !active().includes(id) || filter==='off' && active().includes(id)) continue;
            if(filter==='system' && !m.hooks?.length && !m.workerOverlay && !m.periods?.length && !m.libraries?.length && !m.regions?.length && !m.system?.length && !m.logic?.length && !Object.keys(M.pick(m.rules,'simulation')).length) continue;
            if(filter==='preset' && !Object.keys(M.pick(m.rules,'wizard','poi')).length) continue;
            if(filter==='theme' && !Object.keys(M.pick(m.rules,'ui','map','town')).length) continue;
            if (!(m.name + id).toLowerCase().includes(q)) continue;
            const row = document.createElement('article'), name = document.createElement('button');
            const i = active().indexOf(id);
            const action = (title:string, fn:()=>void, disabled=false) => {
                const b = document.createElement('button');
                b.textContent = title;
                b.disabled = disabled;
                b.onclick = () => {
                    selected=id;
                    fn();
                    if((filter==='on'&&title==='禁用')||(filter==='off'&&title==='启用'))el('#mcFilter').value='all';
                    render();
                };
                row.append(b);
            };
            visible.push(m);
            const tags=[
                m.periods?.length?'历史阶段 × '+m.periods.length:'',
                m.libraries?.length?'资料 × '+m.libraries.length:'',
                m.regions?.length?'区域规则 × '+m.regions.length:'',
                m.hooks?.length?'挂钩 × '+m.hooks.length:'',m.workerOverlay?'独立推演构建':'',
                m.system?.length?'指标 × '+m.system.length:'',
                m.logic?.length?'逻辑模块 × '+m.logic.length:'',
                Object.keys(M.pick(m.rules,'wizard')).length?'预设':'',
                Object.keys(M.pick(m.rules,'town','map','ui')).length?'外观':''
            ].filter(Boolean);
            name.textContent=(i<0?'—':String(i+1))+'　'+m.name;
            name.className='mc-name';
            name.onclick=()=>{
                selected=id;
                if(!el('#mcGuide').hidden)el('#mcHelp').click();
                render();
                if(host.defaultView?.matchMedia?.('(max-width:680px),(max-height:540px)').matches)el('#mcDetail').scrollIntoView();
            };
            const info=document.createElement('small');
            info.textContent=id+'　'+tags.join(' / ');
            name.append(info);
            action(i<0?'启用':'禁用',()=> i<0 ? active().push(id) : active().splice(i,1));
            row.append(name);
            for(const n of [-1,1]) action(n<0?'↑':'↓',()=>active().splice(i+n,0,active().splice(i,1)[0]),i<0||i+n<0||i+n>=active().length);
            list.append(row);
        }
        const item=visible.find(m=>key(m)===selected)??visible[0];
        selected=item?key(item):null;
        if(item)details(item);
        else el('#mcDetail').replaceChildren();
        list.querySelectorAll?.('.mc-name').forEach((node,i)=>node.setAttribute('aria-pressed',String(visible[i]===item)));
        if (!list.children.length) list.textContent = state.packages.length?'没有匹配结果':'尚未安装模组。可导入 JSON 或含 mod.json 的 ZIP。';
        try {
            const mods=resolve();
            const overrides:ModOverride[]=[];
            compile(mods,overrides);
            if(item){
                const pos=mods.findIndex(m=>key(m)===selected);
                const order=document.createElement('p');
                order.textContent=(pos<0?'未启用':'实际加载位次 '+(pos+1))+overrides.filter(o=>o.from===item.id||o.to===item.id).map(o=>' · '+o.to+' 覆盖 '+o.from+' 的 '+o.name).join('');
                const detail=el('#mcDetail');
                if(detail.lastElementChild) detail.lastElementChild.before(order);
                else detail.append(order);
            }
            message('加载顺序 · '+(mods.map(key).join(' → ') || '原版')+
                mods.map(m=>(m.workerOverlay?' · 可信推演构建 '+m.workerOverlay.slice(0,12):'')+(m.hooks?.length?' · '+m.id+' '+m.hooks.map(h=>h.key+' '+h.mode).join('、'):'')).join('')+
                overrides.map(o=>' · '+o.to+' 覆盖 '+o.from+' 的 '+o.name).join(''));
            el('#mcSave').disabled=false;
        } catch(e) { error(e); el('#mcSave').disabled=true; }
    }
    let saved:readonly ModItem[] = [];
    let opening=false, baseline:ModState, selected:string|null=null;
    async function refresh(){
        await read();
        baseline=structuredClone(state);
        button.title='';
        saved=[];
        try{ const mods=resolve(); compile(mods); saved=mods; }
        catch(e){button.title=e instanceof Error?e.message:String(e);}
        const launcher=host.getElementById('openNativeMods');
        if(launcher)launcher.title=button.title;
        count();
    }
    const ready=Promise.all([refresh(), G.ModHost?.useIndexedDb?.()]).catch(e=>{
        button.title=e.message;
        const launcher=host.getElementById('openNativeMods');
        if(launcher)launcher.title=button.title;
        count();
    });
    button.onclick=async()=>{
        await ready;
        if(panel.open||opening)return;
        opening=true;
        try{
            await refresh();
            panel.querySelectorAll?.<HTMLInputElement>('button,input,select').forEach(b=>b.disabled=false);
            panel.showModal();
            render();
        }catch(e){
            if(!panel.open)panel.showModal();
            error(e);
            panel.querySelectorAll?.<HTMLInputElement>('button:not(#mcClose):not(#mcHelp),input,select').forEach(b=>b.disabled=true);
        }finally{opening=false;}
    };
    panel.addEventListener('cancel',e=>{if(panel.inert)e.preventDefault();});
    panel.addEventListener('close',()=>{ if(!panel.open && baseline){pending.clear();state=structuredClone(baseline);} });

    el('#mcClose').onclick=()=>panel.close();
    el('#mcFilter').onchange=render;
    el('[type=search]').oninput=render;
    el('select').onchange=()=>{state.current=Number(el('select').value);render();};
    el('#mcRename').onclick=()=>{
        const current=state.profiles[state.current];
        const name=prompt('组合名称',current.name)?.trim();
        if(!name || name===current.name)return;
        if(name.length>48 || state.profiles.some(p=>p.name===name))return message('名称过长或已有同名组合');
        current.name=name;
        render();
    };
    el('#mcNew').onclick=()=>{
        const name=prompt('新组合名称')?.trim();
        if(!name) return;
        if(name.length>48 || state.profiles.some(p=>p.name===name)) return message('名称过长或已有同名组合');
        state.profiles.push({name,order:[...active()]});
        state.current=state.profiles.length-1;
        render();
    };
    el('#mcReset').onclick=()=>{active().length=0;if(el('#mcFilter').value==='on')el('#mcFilter').value='all';render();};
    el('#mcImport').onclick=()=>el('[type=file]').click();
    el('[type=file]').onchange=async()=>{
        const f=el('[type=file]').files?.[0], draft=state;
        el('[type=file]').value='';
        if(!f)return;
        el('#mcSave').disabled=true;
        el('#mcImport').disabled=true;
        try {
            if(f.size>profileLimit) throw Error('组合超过 16 MiB');
            const bytes=new Uint8Array(await f.arrayBuffer());
            if(!bytes.length)throw Error('文件为空，请选择 JSON 或 ZIP');
            const zip=bytes[0]===80 && bytes[1]===75;
            if(zip&&bytes.length>2*1024*1024)throw Error('ZIP 超过 2 MiB');
            let profile;
            if(!zip){
                try{profile=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
                catch{throw Error('无法读取文件，请选择 UTF-8 JSON 或有效 ZIP');}
            }
            if(profile && Object.hasOwn(profile,'profile') && profile.profile!==1)
                throw Error('仅支持组合格式 1，请升级游戏客户端');
            if(profile?.profile===1){
                const items=G.ModApi?.resolve ? G.ModApi.resolve(profile.packages,version) : M.resolve(profile.packages,version);
                compile(items);
                const batch=new Map<string,Prepared>();
                for(const m of items) if(m.schema===2 && G.ModHost){
                    const installed=(await G.ModHost.packages()).find(x=>key(x)===key(m));
                    if(installed && M.equivalent(installed,m)) continue;
                    const files=new Map<string,Uint8Array>();
                    for(const lg of m.logic??[]){
                        const list:unknown[]=Array.isArray(profile.logicFiles)?profile.logicFiles:[];
                        const entry=list.find(x=>!!x&&typeof x==='object'&&(x as {id?:unknown}).id===m.id&&(x as {version?:unknown}).version===m.version&&(x as {file?:unknown}).file===lg.file) as {data?:unknown}|undefined;
                        if(!entry||typeof entry.data!=='string'||entry.data.length>400000) throw Error('组合缺少逻辑包 '+key(m)+' 的模块字节，请先单独导入对应 ZIP');
                        let raw:string;
                        try{raw=atob(entry.data);}catch{throw Error('组合中逻辑包字节编码无效 '+key(m));}
                        if(raw.length!==lg.bytes) throw Error('组合中逻辑包长度不符 '+key(m));
                        const arr=new Uint8Array(raw.length);
                        for(let i=0;i<raw.length;i++) arr[i]=raw.charCodeAt(i);
                        files.set(lg.file,arr);
                    }
                    batch.set(key(m),await G.ModHost.preparePackage(m,files));
                }
                const additions=[];
                for(const m of items){
                    const old=state.packages.find(x=>key(x)===key(m));
                    if(!old) additions.push(m);
                    else if(!M.equivalent(old,m)) throw Error('同版本内容不同 '+key(m));
                }
                if(state!==draft || !panel.open)return;
                for(const [id,item] of batch)pending.set(id,item);
                state.packages.push(...additions);
                let n=1;
                const names=new Set(state.profiles.map(p=>p.name));
                while(names.has('导入组合 '+n)) n++;
                state.profiles.push({name:'导入组合 '+n,order:items.map(key)});
                state.current=state.profiles.length-1;
                selected=null;
            }else{
                if(!zip&&bytes.length>65536)throw Error('单包 JSON 不能超过 64 KiB');
                const unpacked=zip?await G.ModApi?.unpackWithFiles?.(bytes):undefined;
                const m=unpacked?.mod??(zip?(G.ModApi?.unpack?await G.ModApi.unpack(bytes):await M.unpack(bytes)):(G.ModApi?.validate?G.ModApi.validate(profile):M.validate(profile)));
                const item=m.schema===2 && G.ModHost?await G.ModHost.preparePackage(m,unpacked?.files??new Map()):null;
                M.presets(m.rules,G.Config.Q);
                if(state!==draft || !panel.open)return;
                if(state.packages.some(x=>key(x)===key(m))) throw Error('同版本已安装');
                if(item)pending.set(key(m),item);
                state.packages.push(m);
                selected=key(m);
            }
            el('#mcFilter').value='all';
            el('[type=search]').value='';
            if (!el('#mcGuide').hidden) el('#mcHelp').click();
            render();
            const note=profile?.profile===1?'已导入组合 '+state.profiles[state.current].name:'已导入 '+selected+' · 尚未启用';
            message(note+(el('#mcSave').disabled?' · 请先修复组合':' · 请点击保存组合')+' ｜ '+el('footer').textContent);
        } catch(err){
            if (panel.open && state===draft) { render(); error(err); }
        } finally {
            el('#mcImport').disabled=false;
        }
    };
    el('#mcSave').onclick=async()=>{
        try {
            if (el('#mcImport').disabled) return message('请等待导入完成');
            const mods=resolve(), next=structuredClone(state);
            compile(mods);
            panel.inert=true;
            const db=await openDb();
            const runtime=G.ModHost?.libraryDatabase?G.ModHost:null;
            const tx=db.transaction(runtime?['library','packages']:'library','readwrite'), store=tx.objectStore('library');
            tx.addEventListener('abort',()=>panel.inert=false);
            tx.addEventListener('complete',()=>panel.inert=false);
            const get=store.get('data');
            let stale=false;
            get.onsuccess=()=>{
                if((get.result?.revision??(runtime?revision:0))!==revision){stale=true;return tx.abort();}
                next.revision=revision+1;
                const keep=new Set(next.packages.map(key));
                const removed=(baseline?.packages??[]).filter(m=>m.schema===2&&!keep.has(key(m))).map(key);
                runtime?.stagePackages(tx,new Map(pending),removed);
                store.put(next,'data');
            };
            tx.onabort=()=>message(stale?'其他窗口已保存新组合。请关闭并重新打开模组管理，再应用本次修改。':'保存失败，请检查存储空间。');
            tx.oncomplete=()=>{
                baseline=next; revision=next.revision; saved=mods;
                button.title='';
                const opener=host.getElementById('openNativeMods');
                if(opener)opener.title='';
                count();
                panel.close();
            };
        }catch(e){panel.inert=false;error(e);}
    };
    function apply(st:{modSnapshot?:unknown[]}) {
        const restored = st.modSnapshot?.length ? (G.ModApi?.analyze ? G.ModApi.analyze(st.modSnapshot,null).rules : M.restore(st.modSnapshot)) : {};
        const theme:ModRules = M.pick(restored,'ui');
        for (const [element, prop, value] of [
            [document.documentElement,'--accent',theme['accent']],
            [document.getElementById('worldName'),'color',theme['titleColor']],
            [document.getElementById('worldStats'),'color',theme['statsColor']]
        ] as const) {
            if(!element) continue;
            if(value) element.style.setProperty(prop,value,'important');
            else element.style.removeProperty(prop);
        }
    }
    // Ask once per wizard, only after a supported source has been chosen.
    function selection() {
        const applied = new WeakSet();
        let selected:boolean|undefined;
        return (st:{a:Record<string,string>;custom?:Record<string,unknown>;poi?:ModRules;modRuntime?:unknown;modLock?:unknown;modSnapshot?:readonly ModItem[]}) => {
            if (applied.has(st.a)) return;
            applied.add(st.a);
            delete st.modSnapshot;
            delete st.modLock;
            // A new wizard can start from a copy of the last world. Never inherit its runtime.
            delete st.modRuntime;
            if (!saved.length) return;
            selected ??= confirm('使用当前组合创建世界？取消将使用原版。\n'+saved.map(key).join('\n'));
            if (!selected) return;
            st.modSnapshot=structuredClone(saved);
            const rules=compile(saved);
            Object.assign(st.a,M.presets(rules,G.Config.Q));
            Object.assign(st.custom??={},M.settings(rules));
            Object.assign(st.poi??={},M.pick(rules,'poi'));
        };
    }
    type Result={name:string;x?:number;y?:number;values:(number|null)[]};
    type View={W:number;vw:number;vh:number;draw():void;toScreen(x:number,y:number):number[]};
    let overlay:{view:View;points:number[][]}|undefined;
    function drawLayer(ctx:CanvasRenderingContext2D,view:View,copies:number[]){
        if(!overlay || overlay.view!==view)return;
        ctx.save();
        ctx.globalAlpha=.72;
        for(const k of copies)for(const [x,y,v] of overlay.points){
            const [sx,sy]=view.toScreen(x+k*view.W,y);
            if(sx<-6||sy<-6||sx>view.vw+6||sy>view.vh+6)continue;
            ctx.fillStyle=v<0?'#fc6755':'#00a89d';
            const r=2+4*Math.sqrt(Math.abs(v));
            ctx.fillRect(sx-r,sy-r,r*2,r*2);
        }
        ctx.restore();
    }
    function syncSystems(items:ModItem[]|undefined,world:unknown,view:View,state?:unknown) {
        overlay=undefined;
        host.getElementById('modReport')?.remove();
        host.getElementById('modReportButton')?.remove();
        const runtime = G.ModApi?.metricPackages?.(state ?? world);
        const projected = G.ModApi?.evaluatePackages ? G.ModApi.evaluatePackages(items??[]) : (items??[]);
        const all:ModItem[]=[...(projected as readonly ModItem[]),...(runtime?runtime as readonly ModItem[]:[])];
        if(!all.some(m=>m.system))return;
        const make=<T extends keyof HTMLElementTagNameMap>(tag:T,text='')=>{
            const node=host.createElement(tag);node.textContent=text;return node;
        };
        const report=make('dialog'), launch=make('button','系统指标'), close=make('button','关闭');
        const systems=make('select'), fields=make('select'), pager=make('span'), body=make('div');
        const back=make('button','上一页'), next=make('button','下一页');
        const layer=make('button','显示图层'), off=make('button','关闭图层');
        const status=make('p'), search=make('input');
        search.placeholder='搜索对象';
        systems.setAttribute('aria-label','系统');fields.setAttribute('aria-label','指标');
        all.forEach((m,i)=>{if(m.system){const opt=make('option',m.name);opt.value=String(i);systems.append(opt);}});
        let rows:Result[]=[],page=0;
        function renderPage(){
            const col=fields.selectedIndex, q=search.value.trim();
            const result=q?rows.filter(r=>r.name.includes(q)):rows;
            const pages=Math.max(1,Math.ceil(result.length/30));
            page=Math.min(pages-1,Math.max(0,page));
            pager.textContent=' '+(page+1)+' / '+pages+' · '+result.length+' 项 ';
            back.disabled=!page;next.disabled=page+1>=pages;
            body.replaceChildren();
            for(const row of result.slice(page*30,page*30+30)){
                const line=make('div'), value=row.values[col];
                line.append(make('span',row.name),make('strong',value==null?'暂无数据':value.toLocaleString('zh-CN',{maximumFractionDigits:3})));
                body.append(line);
            }
        }
        function clearLayer(){overlay=undefined;view.draw();}
        function update(){
            rows=M.evaluate(all,world,Number(systems.value));
            status.textContent='当前世界 · 绿色为正，红色为负，零值隐藏';
            layer.disabled=!rows.some(r=>Number.isFinite(r.x)&&Number.isFinite(r.y));
            page=0;renderPage();
        }
        systems.onchange=()=>{
            fields.replaceChildren();
            for(const metric of all[Number(systems.value)].system??[])fields.append(make('option',metric.label));
            search.value='';update();
        };
        search.oninput=fields.onchange=()=>{page=0;renderPage();};
        back.onclick=()=>{page--;renderPage();};
        next.onclick=()=>{page++;renderPage();};
        off.onclick=clearLayer;
        layer.onclick=()=>{
            const points:number[][]=[];
            let max=0;
            for(const row of rows){
                const value=row.values[fields.selectedIndex];
                if(!value||!Number.isFinite(row.x)||!Number.isFinite(row.y))continue;
                max=Math.max(max,Math.abs(value));
                points.push([row.x!,row.y!,value]);
            }
            for(const point of points)point[2]/=max;
            overlay={view,points};report.close();view.draw();
        };
        report.id='modReport';
        report.setAttribute('aria-label','世界系统指标');
        launch.id='modReportButton';
        close.onclick=()=>report.close();
        launch.onclick=()=>{if(!report.open){if(!fields.length)systems.dispatchEvent(new Event('change'));report.showModal();}};
        report.append(close,systems,fields,search,status,layer,off,make('hr'),back,pager,next,body);
        host.body.append(report);
        (host.getElementById('statusbar')??host.body).append(launch);
    }
    G.NativeMods={drawLayer,syncSystems,ready,apply,open:button.onclick,selection};
})(globalThis);
