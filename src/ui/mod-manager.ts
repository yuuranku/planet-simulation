(function (hostGlobal: typeof globalThis) {
    'use strict';
    type ModRules = Record<string,string>;
    const G = hostGlobal as typeof globalThis & {
        Config:{APP_VERSION:string;Q:unknown;validateCodeMount(v:unknown):void};
        Studio:{draftStates():AsyncIterable<unknown>};
        WorldStore:{init():Promise<void>;withWorldSnapshot<T>(fn:(list:{state?:unknown}[])=>Promise<T>):Promise<T>};
        WorldPackage:{zipModFilesAsync(files:Record<string,Uint8Array>):Promise<Uint8Array>};
        ModArchive:{parseJSON(text:string):unknown;inspect(blob:Blob):Promise<Index>;readEntry(index:Index,path:string):Promise<Uint8Array>};
        ModOverlay:{read(blob:Blob,stage?:(digest:string,data:Blob)=>Promise<void>):Promise<CodePackage>;hash(value:unknown):Promise<string>};
        ModLibrary:{raw():Promise<unknown>;version():Promise<number>;checkVersions(refs:Ref[]):Promise<void>;holdAndroidSession():Promise<void>;load():Promise<ModState>;commit(state:ModState,revision:number,job?:string,blocks?:ReadonlyMap<string,Blob>,undo?:UndoMap):Promise<ModState>;
            undoKeys(items:CodePackage[]):Set<string>;
            missingUndo(keys:ReadonlySet<string>):Promise<Set<string>>;
            lookupMany(contents:string[]):Promise<(CodePackage|undefined)[]>;receipt(mountId:string):Promise<Receipt|undefined>;
            getBlob(digest:string):Promise<Blob>;
            collect(protectedDigests:string[],confirm:boolean,revision?:number):Promise<{bytes:number;count:number;undoCount:number}>};
        ModLaunch:{preview(items:CodePackage[],blocks?:ReadonlyMap<string,Blob>,undo?:UndoMap):Promise<{catalog:{build:string};codeKey:string;plan:{packages:Ref[];targets:{path:string;owner?:string;contributors?:string[];original?:string}[];entries:{context:string;path:string}[]}}>;
            collectUndo(items:CodePackage[],blocks?:ReadonlyMap<string,Blob>,undo?:UndoMap,include?:ReadonlySet<string>):Promise<{records:Map<string,Undo>;missing:string[]}>;
            verifyUndo(items:CodePackage[],blocks:ReadonlyMap<string,Blob>,records:UndoMap):Promise<void>;
            start(items:CodePackage[],revision:number,expected?:Binding):Promise<void>;restore(binding:Binding,hash:string):Promise<void>};
        NativeMods:unknown;
        ModManifest:{
            resolve(input:unknown,version:string):readonly ModItem[];
            analyze(items:readonly ModItem[],version:string):{rules:ModRules;overrides:readonly ModOverride[]};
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
    const L=G.ModLibrary;
    let host: Document = document;
    const hostConfirm = (msg: string): boolean => {
        try {
            if (host !== document && host?.defaultView && !host.defaultView.closed && typeof host.defaultView.confirm === 'function')
                return host.defaultView.confirm(msg);
        } catch (_) { /* Cross-origin embeds fall back to local window. */ }
        try {
            if (host !== document && parent && parent !== window && !parent.closed && typeof parent.confirm === 'function')
                return parent.confirm(msg);
        } catch (_) { /* ignore */ }
        return confirm(msg);
    };
    const hostPrompt = (msg: string, def = ''): string | null => {
        try {
            if (host !== document && host?.defaultView && !host.defaultView.closed && typeof host.defaultView.prompt === 'function')
                return host.defaultView.prompt(msg, def);
        } catch (_) { /* Cross-origin embeds fall back to local window. */ }
        try {
            if (host !== document && parent && parent !== window && !parent.closed && typeof parent.prompt === 'function')
                return parent.prompt(msg, def);
        } catch (_) { /* ignore */ }
        return prompt(msg, def);
    };
    type Ref={id:string;version:string;content:string};
    type Binding={codeKey:string;packages:Ref[]};
    type Receipt=Binding & {files:{path:string;source:string}[];platform:string;build:string;mountId:string;manifestDigest:string};
    type Index={kind:'schema1'|'schema3'|'profile';manifest:unknown;entries:{path:string}[]};
    type CodePackage={ref:Ref;manifest:Omit<ModItem,'rules'>&{schema:3;add:string[];replace:{target:string;baseSha256:string}[];entries:{context:string;path:string}[]};files:{path:string;digest:string;size:number}[]};
    type Profile={name:string;order:string[];members?:string[];pins?:Record<string,string>};
    type Undo={input:string;base:string;edits:[number,number,string][]};
    type UndoMap=ReadonlyMap<string,Undo>;
    type Mixed={packages:unknown;order:string[];codePackages:Ref[]}&({profile:2}|{profile:3;undo:Undo[]});
    type ModItem = {id:string; name:string; version:string; rules:Record<string,string>;
        requires:Record<string,string>; gameVersions:readonly string[]; conflicts:readonly string[]; loadAfter:readonly string[];
        author?:string; description?:string; license?:string; homepage?:string};
    type ModState = {packages:ModItem[]; current:number; profiles:Profile[];codePackages?:CodePackage[];format?:2; revision:number};
    type ModOverride = {from:string;to:string;name:string};
    let state:ModState, revision:number;
    const key = (m:{id:string;version:string}) => m.id + '@' + m.version;
    const currentSet=()=>state.profiles[state.current];
    const active=()=>currentSet().order;
    // order 始终只含启用项。旧版编辑后若顺序已变，以实际启用项为准。
    function members(profile=currentSet()){
        const {members,order}=profile;
        if(!Array.isArray(members)||members.some(k=>typeof k!=='string'))return order;
        const enabled=new Set(order);
        const on=members.filter(k=>enabled.has(k));
        return on.length===order.length&&on.every((k,i)=>k===order[i])?members:order;
    }
    function updateSet(profile:Profile,items:string[],enabled:Set<string>){
        profile.order=items.filter(k=>enabled.has(k));
        if(profile.order.length===items.length)delete profile.members;
        else profile.members=items;
    }
    const codes=(s=state)=>s.codePackages??[];
    const codeFor=(k:string,s=state)=>codes(s).find(p=>key(p.ref)===k);
    function chosen(s=state){
        const order=s.profiles[s.current].order;
        return order.flatMap(k=>codeFor(k,s)??[]);
    }
    const resolve = (s=state) => M.resolve(s.profiles[s.current].order.filter(k=>!codeFor(k,s)).map(k => {
        const item=s.packages.find(m=>key(m)===k);
        if(!item)throw Error('组合缺少模组 '+k+'，请重新导入或移除缺失项');
        return item;
    }), version);
    // 实际运行的代码可能与编辑中的组合不同。恢复、创建和保存均核对两个域的元数据。
    function checkDomains(plain:readonly ModItem[],code:readonly CodePackage[],existingWorld=false){
        // 旧世界仍可按原样打开，但不能再生成无法导回的组合。
        if(!existingWorld && plain.length+code.length>256)throw Error('组合最多允许 256 个模组，请将代码包和声明式模组分开备份');
        const pids=new Set(plain.map(p=>p.id)), cids=new Set(code.map(p=>p.ref.id));
        if(pids.size!==plain.length||cids.size!==code.length)throw Error('同一组合只能启用一个版本');
        function checkSide(items:readonly Pick<ModItem,'id'|'requires'|'loadAfter'|'conflicts'>[],other:Set<string>){
            for(const item of items){
                if(other.has(item.id))throw Error('跨类型 ID 冲突 '+item.id);
                for(const id of item.conflicts??[])if(other.has(id))throw Error(item.id+' 与 '+id+' 互斥');
                for(const id of [...Object.keys(item.requires??{}),...(item.loadAfter??[])])
                    if(other.has(id))throw Error(item.id+' 不支持跨类型依赖或排序 '+id);
            }
        }
        checkSide(plain,cids);checkSide(code.map(p=>p.manifest),pids);
    }
    function validateSelection(s=state){
        const code=chosen(s), raw=s.profiles[s.current].order.flatMap(k=>s.packages.find(p=>key(p)===k)??[]);
        checkDomains(raw,code);
        const plain=resolve(s),overrides:ModOverride[]=[];
        compile(plain,overrides);
        return {plain,code,overrides};
    }
    const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
    let worldBoot=false;
    const requiresWorldBoot=()=>worldBoot;
    let runningCode:CodePackage[]=[],missingRefs:Ref[]=[];
    let running:Binding|undefined,receiptError:unknown,runningBuild='';
    const mount=hostGlobal.location?.pathname.match(/\/__mods\/([a-f0-9]{64})\//)?.[1];
    const binding=()=>{
        if(receiptError)throw receiptError;
        return running?structuredClone(running):undefined;
    };
    function worldBinding(st:unknown):Binding|undefined{
        if(!record(st)||st['codeMount']===undefined)return;
        const b=st['codeMount'];
        G.Config.validateCodeMount(b);
        return structuredClone(b as Binding);
    }
    async function loadReceipt(){
        if(!mount){
            if(hostGlobal.location?.pathname.includes('/__mods/'))throw Error('挂载路径无效，请返回原版');
            return;
        }
        const stored=await L.receipt(mount);
        if(!stored||stored.mountId!==mount)throw Error('找不到当前挂载收据，请返回原版');
        const {manifestDigest,...body}=stored;
        if(await G.ModOverlay.hash(body)!==manifestDigest)throw Error('挂载收据损坏，请返回原版');
        const wrappedPaths=new Set<string>();
        for(const file of stored.files){
            if(file.source!=='wrapped')continue;
            wrappedPaths.add(file.path);
            const context=file.path==='index.html'?'shell':file.path==='engine/index.html'?'engine':undefined;
            if(!context)continue;
            const scope=context==='shell'?parent:hostGlobal;
            const boot=(scope as {__modBoot?:unknown}).__modBoot;
            if(!record(boot)||boot['ready']!==true||boot['protocol']!==2||boot['mountId']!==mount||boot['context']!==context||boot['error'])
                throw Error(file.path+' 模组入口未完成初始化，请返回原版');
        }
        try {
            Object.assign(hostGlobal, { __modWrappedPaths: wrappedPaths });
            if (parent && parent !== window) Object.assign(parent, { __modWrappedPaths: wrappedPaths });
        } catch { /* 跨域父窗口忽略 */ }
        if(stored.platform==='android')await L.holdAndroidSession();
        worldBoot=stored.files.some(f=>f.path==='engine/core/worker.js');
        runningBuild=stored.build;
        running=worldBinding({codeMount:{codeKey:stored.codeKey,packages:stored.packages}});
        runningCode=await requireInstalled(stored);
    }
    const same=(b:Binding|undefined)=>b?.codeKey===running?.codeKey&&b?.packages.length===running?.packages.length&&
        (!b||b.packages.every((p,i)=>p.content===running?.packages[i].content&&key(p)===key(running.packages[i])));
    const vanilla=()=> (parent as Window & {__modVanilla:()=>void|Promise<void>}).__modVanilla();
    async function requireInstalled(required:Binding){
        const found:CodePackage[]=[],missing:Ref[]=[];
        const packages=await L.lookupMany(required.packages.map(ref=>ref.content));
        for(const [i,ref] of required.packages.entries()){
            const item=packages[i];
            if(!item||key(item.ref)!==key(ref)||item.ref.content!==ref.content||
                await G.ModOverlay.hash({manifest:item.manifest,files:item.files})!==ref.content)missing.push(ref);
            else found.push(item);
        }
        missingRefs=missing;
        if(missing.length)throw Error('缺少或损坏 '+missing.map(r=>key(r)).join('、')+'，请导入对应原包或组合备份');
        return found;
    }
    function worldPlain(st:unknown){
        if(!record(st)||st['modSnapshot']===undefined)return [];
        const list=st['modSnapshot'];
        if(Array.isArray(list)&&!list.length)return [];
        M.restore(list);
        return list as ModItem[];
    }
    async function verifyActual(st:unknown,required:Binding|undefined){
        if(!required)return;
        checkDomains(worldPlain(st),same(required)?runningCode:await requireInstalled(required),true);
    }
    async function assertWorld(st:unknown){
        await ready;
        if(receiptError)throw receiptError;
        const required=worldBinding(st);
        await verifyActual(st,required);
        if(same(required))return;
        if(!required)throw Error('请返回原版后再打开此世界');
        throw Error('此世界需要切换组合 '+required.packages.map(key).join('、'));
    }
    // Android 每次导航重建 WebView。只交接短时定位信息，不能以此代替启动授权或复核文件。
    const transferKey='planet-world-transfer';
    function transferStore(){
        try { return (parent as Window & {AndroidDownload?:unknown}).AndroidDownload?localStorage:sessionStorage; }
        catch { return undefined; }
    }
    const transferTTL=600000;
    async function consumeWorld(){
        let item:unknown;
        try {
            const storage=transferStore(), raw=storage?.getItem(transferKey);
            if(!storage||!raw)return;
            storage.removeItem(transferKey);
            item=JSON.parse(raw);
        } catch { return; }
        await ready;
        if(!record(item))return;
        const expires=item['expires'],hash=item['hash'],digest=item['digest'];
        if(typeof expires!=='number'||expires<=Date.now()||expires>Date.now()+transferTTL||
            item['next']!==(binding()?.codeKey??''))return;
        if(typeof hash==='string'&&/^#[^#\r\n]+$/.test(hash)&&!mount)return {hash};
        if(typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest))return;
        let codeMount:Binding|undefined;
        try { codeMount=worldBinding(item); } catch { return; }
        if(mount&&!same(codeMount))return;
        return {digest,expires,codeMount};
    }
    async function switchWorld(st:unknown,hash='',digest='',expires=Date.now()+transferTTL){
        await ready;
        if(receiptError)throw receiptError;
        const required=worldBinding(st);
        await verifyActual(st,required);
        if(same(required))return false;
        const switchConfirm = typeof parent?.confirm === 'function' ? (msg: string) => parent.confirm(msg) : hostConfirm;
        if(running&&!switchConfirm('当前正在运行代码模组。是否返回原版继续切换？'))throw Error('已取消切换');
        if(!running&&!required)throw Error('世界引用无效');
        const pending=digest||running&&hash?JSON.stringify({hash,digest,expires,codeMount:required,next:running?'':required?.codeKey}):'';
        const storage=pending?transferStore():undefined;
        if(pending){
            if(!storage)throw Error('无法暂存世界信息，请允许本地存储后重试');
            try { storage.setItem(transferKey,pending); }
            catch { throw Error('无法暂存世界信息，请检查存储权限和剩余空间后重试'); }
        }
        try{
            if(running)await vanilla();
            else await G.ModLaunch.restore(required!,hash);
            return true;
        }catch(error){
            try { if(storage&&storage.getItem(transferKey)===pending)storage.removeItem(transferKey); }
            catch { /* 保留原始导航错误，交接记录将在到期后失效。 */ }
            throw error;
        }
    }
    const button = document.createElement('button');
    button.className = 'hbtn';
    button.textContent = '模组';
    document.getElementById('homeCreate')!.before(button);
    const panel = document.createElement('dialog');
    panel.id = 'modCenter';
    panel.innerHTML = `
      <header><button id="mcClose">← 返回</button><strong>模组管理</strong>
        <button id="mcImport">导入 JSON / ZIP</button><input type="file" hidden accept=".json,.zip,application/json,application/zip">
        <button id="mcHelp" aria-controls="mcGuide" aria-expanded="false">使用帮助</button>
        <details id="mcTools"><summary>工具 ▾</summary><div>
          <button id="mcExport">导出组合</button><button id="mcReport">导出诊断</button>
          <button id="mcReload">重新载入</button><button id="mcCleanup">清理空间</button><small id="mcScope"></small>
        </div></details>
      </header>
      <div class="mc-grid">
        <section><div class="mc-heading">播放集<button id="mcNew">＋ 新建</button></div>
          <select aria-label="当前播放集"></select><div id="mcSets"></div>
          <div class="mc-manage"><button id="mcCopy">复制</button><button id="mcRename">改名</button>
          <button id="mcReset">清空</button><button id="mcDelete">删除</button></div>
        </section>
        <div class="mc-index">
          <div class="mc-tabs"><button id="mcLibrary">全部模组</button><button id="mcPlayset">当前播放集</button></div>
          <div class="mc-search"><input type="search" aria-label="搜索模组" placeholder="搜索名称或 ID">
          <select id="mcFilter" aria-label="筛选模组"><option value="all">全部类型</option><option value="on">已启用</option><option value="off">未启用</option><option value="code">代码与资源</option><option value="scene">3D 地图与城市</option><option value="geo">地理基座</option><option value="theme">外观</option><option value="preset">向导预设</option></select></div>
          <main></main><div id="mcEmpty" class="mc-empty" hidden></div></div>
        <aside><div id="mcDetail"></div><div id="mcGuide" hidden>
        <strong>第一次使用</strong>
        <ol>
          <li>新建或选择播放集，在「全部模组」里加入模组。可导入 JSON、模组 ZIP 或组合备份。导入不会运行脚本。</li>
          <li>在「当前播放集」中用开关启用或禁用模组，用 ↑↓ 排序。禁用保留位置，移出只影响这个播放集。依赖可能改变实际执行顺序。点“启动前检查”核对。保存组合或仅保存都不执行代码；保存并启动会另行确认，保存并回原版会退出当前代码会话。</li>
          <li>代码包可读写游戏数据。检查替换文件和入口，仅启动可信来源。运行后，新世界会绑定代码组合。</li>
          <li>保存时会尝试保留 JS 升级资料。换设备前请导出组合。自动合成仅通过静态检查，无法保证玩法兼容。</li>
        </ol>
        <strong>3D 地图与城市</strong>
        <p>选择示例下载，导入并启用，保存组合后创建世界。切到 3D 查看，点选城市进入三维实景。五个示例可叠加。</p>
        <p><select id="mcScenePack" aria-label="3D 示例类型"><option value="0">建筑风格 · 丹阙</option><option value="1">地形景观 · 青岚</option><option value="2">城市设施 · 石埠</option><option value="3">奇观模型 · 日轮陵</option><option value="4">渲染风格 · 柔光</option></select>
        <button id="mcSceneExample">下载 3D 示例</button></p>
        <strong>地理基座</strong>
        <p>规则接受 0–300 的整数百分比。下载示例，修改数值后导入并启用，保存组合，再创建世界。无需启动代码包。</p>
        <p><button id="mcGeoExample">下载地理基座示例</button></p>
        <p>同一模组只启用一个版本。缺少前置包时先安装并启用它。只有直接声明前置关系才能覆盖同名规则。↑↓ 调整同等条件下的加载顺序。</p>
        <p>清空会移出当前播放集的所有成员。关闭前记得保存。工具里的「导出组合」只备份启用项。退出代码会话请点“返回原版”。换设备前导出组合，并另外导出世界文件。反馈问题可使用导出诊断。</p>
      </div>
</aside>
      </div>
      <div class="mc-notices"><button id="mcBackup" hidden>重新下载升级备份</button><button id="mcMerge" hidden>合并草稿副本</button><button id="mcRaw" hidden>导出原始元数据</button><footer aria-live="polite"></footer></div>
      <div class="mc-bar"><div><b id="mcTotal"></b> 已启用　<span id="mcStatus" role="status"></span></div>
        <button id="mcExit" hidden>返回原版</button><button id="mcPreview">启动前检查</button><button id="mcSave">保存组合</button><button id="mcStart">保存并启动</button></div>`;
    // The visible home page belongs to the shell. Keep storage and the
    // world lifecycle in the engine, with the dialog in the active document.
    host = document;
    try {
        if (parent.document.getElementById('openNativeMods')) host=parent.document;
    } catch (_) { /* Cross-origin embeds use the local dialog. */ }
    host.getElementById('modCenter')?.remove();
    host.body.append(panel);
    function count() {
        const n=saved.length+(running?.packages.length??0);
        button.textContent='模组 · '+n;
        const total=host.getElementById('modCount');
        if(total)total.textContent=String(n);
    }
    function el(s: 'select' | '#mcFilter' | '#mcScenePack'): HTMLSelectElement;
    function el(s: '[type=search]' | '[type=file]'): HTMLInputElement;
    function el(s: 'footer' | 'main' | '#mcGuide'): HTMLElement;
    function el(s: string): HTMLButtonElement;
    function el(s: string): HTMLElement {
        const node = panel.querySelector<HTMLElement>(s);
        if (!node) throw Error('缺少模组控件 '+s);
        return node;
    }
    panel.addEventListener('click',event=>{
        const tools=panel.querySelector<HTMLDetailsElement>('#mcTools');
        if(tools && !(event.target as Element).closest('#mcTools summary'))tools.open=false;
    });
    el('#mcHelp').onclick = () => {
        const guide = el('#mcGuide');
        guide.hidden = !guide.hidden;
        el('#mcDetail').hidden=!guide.hidden;
        el('#mcHelp').setAttribute('aria-expanded', String(!guide.hidden));
        if (!guide.hidden && host.defaultView?.matchMedia?.('(max-width:680px),(max-height:540px)').matches) guide.scrollIntoView({block:'nearest'});
        else el('aside').scrollTop=0;
    };
    const message = (text:string) => {
        const footer=el('footer');
        footer.textContent=text;
        footer.scrollTop=0;
    };
    const detailOf=(e:unknown)=>record(e)&&typeof e['message']==='string'?e['message']:String(e);
    // 只在界面转换提示。保留底层诊断，供制作工具和排错使用。
    function explain(e:unknown, importing=false):string {
        const text=detailOf(e);
        const name=record(e)?e['name']:undefined;
        if(name==='QuotaExceededError'||/QuotaExceededError|配额不足/.test(text))
            return '存储空间不足。请先备份模组和世界，再腾出空间重试。';
        if(name==='SecurityError'||name==='NotAllowedError'||/SecurityError|NotAllowedError/.test(text))
            return '浏览器拒绝了访问请求。请检查网站权限和本地存储设置后重试。';
        if(/其他窗口已保存|组合库已在其他窗口变更/.test(text))return '其他窗口已保存新的组合。请先导出当前草稿，再重新载入或合并修改。';
        // 合并时底层异常会带有文件冲突前缀，先区分环境故障与代码冲突。
        if(/兼容线程未能完成检查/.test(text))return '兼容检查未完成。请重试「启动前检查」，如果仍然失败请刷新游戏。';
        if(/Failed to fetch|NetworkError|Load failed|缺少发布资源/.test(text))return '游戏资源暂时无法读取。请检查网络或本机启动器是否正常，再试一次。';
        if(/^(已取消|已保存，未启动|未确认备份|请先|文件为空|无法识别此模组|这看起来是世界存档|模组配置文件藏在|压缩包最外层)/.test(text))return text;
        if(/仅支持组合格式 1/.test(text))return '当前游戏的 JSON 文件仅支持组合格式 1。请更新游戏，或选择原来的组合 ZIP 备份。';
        if(/schema|不支持的组合版本/.test(text)&&!/容量|文件名|内嵌/.test(text))
            return '游戏无法识别此模组或组合的格式。请确认选对了文件，或向作者索取适用于当前游戏版本的包。';
        if(/不支持游戏版本|无效向导选项|构建不支持入口|入口已更新/.test(text))
            return '此模组与当前游戏版本不兼容。请更新游戏或换用兼容的模组版本。';
        if(/UTF-8|Unicode/.test(text))return '文件中的文字无法识别。请重新下载，或请作者使用 UTF-8 编码保存文件。';
        if(/非法路径|路径重复|路径大小写|目录冲突|特殊文件|根目录文件名/.test(text))
            return '压缩包中有重名文件或不支持的文件名、链接。请让作者检查文件名和目录后重新打包。';
        if(/已加密|不要设置密码/.test(text))return '无法解压已加密的压缩包。请重新压缩且不要设置密码。';
        if(/压缩方式/.test(text))return '无法解压这个压缩包，仅支持标准未压缩或 Deflate 压缩的普通 ZIP 格式，请重新压缩。';
        if(/超限|超过|不能超过|最多允许/.test(text)){
            if(/请|最多允许|不能超过/.test(text))return text;
            const limit=text.match(/\d+ (?:KiB|MiB)/)?.[0];
            return limit?'文件太大，允许的上限为 '+limit+'。请减小文件或分开打包。':'文件过大或数量过多。请减少文件数量或分开打包。';
        }
        if(/CRC|解压|ZIP 目录|ZIP 文件|ZIP 数据|ZIP 路径|ZIP 项数|区间异常/.test(text))
            return '无法完整读取压缩包。请确认下载已完成，并选择未经修改的 ZIP 文件。';
        if(/JSON 清单语法错误|JSON 清单重复键/.test(text))return '配置文件写法有误。请重新下载原包，或请作者检查括号、引号和重复的设置。';
        if(/同版本内容不同/.test(text))return '已安装同名同版本的模组，但文件内容不同。请先核对来源，或请作者更改版本号再发布。';
        if(/缺少依赖/.test(text))return '请先安装并启用所需的前置模组。'+text.replace(/ 缺少依赖 (\S+) \*/g,' 缺少依赖 $1（任意版本）');
        if(/循环依赖/.test(text))return '这些模组互相要求对方先加载。请停用其中一项，并联系作者调整加载顺序。';
        if(/跨类型 ID 冲突/.test(text))return '两个不同类型的模组用了同一个标识，无法一起安装。请联系作者更换模组标识。';
        if(/跨类型依赖或排序/.test(text))return '外观预设包和代码包不能互相指定加载顺序（跨类型依赖）。请联系作者调整组合。';
        if(/恢复资料|恢复记录|历史原文/.test(text))return '无法核实模组制作时的原版文件。请导入带恢复资料的组合备份，或使用支持本版的模组。';
        if(/互斥|ID 冲突|同一组合只能|重复定义规则|组合中存在重复模组/.test(text))return '这些模组不能同时启用，请在当前播放集中禁用其中一个。'+text;
        if(/身份不符/.test(text))return '模组与备份中记录的版本或内容不一致（身份不符）。请重新导入原始模组包。';
        if(/未声明|缺少已声明|资源必须位于/.test(text))return '模组包里的文件与配置不一致，可能有未声明或缺失的文件。请让作者检查后重新打包。';
        if(/第 \d+ 个代码包引用无效/.test(text))return text.split('，')[0].replace('代码包引用无效','模组的信息不完整或有误')+'。请重新导出组合备份。';
        if(/未知字段|不支持的.*字段/.test(text))return '文件包含游戏无法识别的未知设置。请检查是否需要更新游戏或模组。';
        if(/收据|挂载路径|未完成初始化/.test(text))return '当前模组没有正确启动。请返回原版，重新打开模组管理并启动组合。';
        if(/摘要|文件缺失|长度错误/.test(text))return '所需文件缺失或内容有变化。请重新导入原包，如果仍无法启动，请检查游戏文件是否完整。';
        if(/文件冲突|无法自动合并/.test(text))return '这些修改无法可靠合并。请查看技术详情，停用冲突的模组或使用兼容补丁。';
        if(/模组库|组合库|IndexedDB|InvalidStateError|AbortError/.test(text))return '无法正常读写模组库。请保留现有数据，关闭其他游戏窗口后重试。';
        if(/缺少模组 |，请|，当前为|，已保留|，保留草稿|请返回原版|请保留|请重新|正在准备/.test(text)&&!/[a-f0-9]{64}/.test(text))return text;
        if(importing||/JSON|清单|规则|字段|格式|无效的模组/.test(text))
            return '无法读取模组配置。请确认选中了本游戏的模组或组合备份，或联系作者检查配置文件。';
        return '操作未完成。请检查当前组合后重试。如果仍然失败，请联系作者。';
    }
    function error(e:unknown, importing=false){
        const hint=explain(e,importing),raw=detailOf(e);
        message(hint);
        if(hint!==raw)showDetails(raw);
    }
    function showDetails(raw:string){
        const details=document.createElement('details'),summary=document.createElement('summary');
        summary.textContent='技术详情';
        const body=document.createElement('div');
        body.textContent=raw;
        details.append(summary,body);
        el('footer').append(details);
    }
    const draftBlocks=new Map<string,Blob>();
    const draftUndo=new Map<string,Undo>();
    const draftImports=new Set<string>();
    const getFile=async(hash:string)=>draftBlocks.get(hash)??await L.getBlob(hash);
    let lastPlan:Awaited<ReturnType<typeof G.ModLaunch.preview>>|undefined;
    let checkNumber=0, previewResult:ReturnType<typeof G.ModLaunch.preview>|undefined;
    let previewTimer:ReturnType<typeof setTimeout>|undefined;
    function clearPreviewTimer(){
        if(previewTimer!==undefined){clearTimeout(previewTimer);previewTimer=undefined;}
    }
    function invalidatePreview(){clearPreviewTimer();lastPlan=undefined;previewResult=undefined;checkNumber++;}
    function pruneDraftCaches(){
        const remaining=codes();
        const usedDigests=new Set<string>();
        const usedContents=new Set<string>();
        for(const p of remaining){
            usedContents.add(p.ref.content);
            for(const f of p.files)usedDigests.add(f.digest);
        }
        const usedUndo=remaining.length&&typeof L.undoKeys==='function'?L.undoKeys(remaining):new Set<string>();
        for(const digest of [...draftBlocks.keys()])
            if(!usedDigests.has(digest))draftBlocks.delete(digest);
        for(const pair of [...draftUndo.keys()])
            if(!usedUndo.has(pair))draftUndo.delete(pair);
        for(const content of [...draftImports])
            if(!usedContents.has(content))draftImports.delete(content);
    }
    function preview(items:CodePackage[]){
        lastPlan=undefined;
        const task=previewResult=G.ModLaunch.preview(items,draftBlocks,draftUndo);
        void task.then(plan=>{if(task===previewResult)lastPlan=plan;},()=>{
            if(task===previewResult)previewResult=undefined;
        });
        return task;
    }
    function discard(){draftBlocks.clear();draftUndo.clear();draftImports.clear();invalidatePreview();}
    async function perform(label:string,fn:()=>Promise<void>,importing=false){
        if(panel.inert)return;
        panel.inert=true;message(label);
        try{await fn();}
        catch(e){if(/其他窗口/.test(String(e)))el('#mcMerge').hidden=false;error(e,importing);}
        finally{panel.inert=false;}
    }
    function compile(mods:readonly ModItem[], report?:ModOverride[]) {
        const {rules,overrides}=M.analyze(mods,version);
        if(report) report.push(...overrides);
        for (const m of mods) M.presets(m.rules,G.Config.Q);

        return rules;
    }
    function download(name:string,value:unknown){
        const a=document.createElement('a');
        const zip=value instanceof Uint8Array;
        const blob=zip?new Blob([new Uint8Array(value)],{type:'application/zip'}):new Blob([JSON.stringify(value)],{type:'application/json'});
        a.href=URL.createObjectURL(blob);
        a.download=name+(zip?'.zip':'.json');
        document.body.append(a);
        try{a.click();}finally{a.remove();}
        setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }
    const encode=(value:unknown)=>new TextEncoder().encode(JSON.stringify(value));
    const MiB=1024*1024;
    let cancelExport=false;
    function checkExport(){
        if(cancelExport)throw Error('已取消导出，原组合未改变');
    }
    function checkBudget(plain:readonly ModItem[],code:CodePackage[],order:string[],records?:UndoMap){
        const profile=code.length?{
            ...(records?.size?{profile:3,undo:[...records.values()]}:{profile:2}),packages:plain,order,codePackages:code.map(p=>p.ref)
        }:{profile:1,packages:plain};
        const manifest=encode(profile);
        if(manifest.length>MiB)throw Error('组合清单超过 1 MiB');
        let total=manifest.length;
        for(const p of code){
            const bytes=encode(p.manifest).length;
            if(bytes>MiB)throw Error(key(p.ref)+' 清单超过 1 MiB');
            total+=bytes+p.files.reduce((sum,f)=>sum+f.size,0);
        }
        if(total>256*MiB)throw Error('组合展开超过 256 MiB，请导出诊断中的精确版本清单并按包备份');
        return {manifest,total,profile};
    }
    async function backup(plain:readonly ModItem[],code:CodePackage[],order:string[],world?:Binding){
        if(!code.length)return buildBackup(plain,code,order);
        // 单独的顶层对话框在工作台锁定时仍可由触屏取消。
        const progress=host.createElement('dialog'),label=host.createElement('p'),stop=host.createElement('button');
        progress.id='mcExportProgress';
        stop.textContent='取消导出';
        const cancel=()=>{cancelExport=true;stop.disabled=true;label.textContent='正在取消…';};
        stop.onclick=cancel;
        progress.addEventListener('cancel',e=>{e.preventDefault();cancel();});
        progress.append(label,stop);host.body.append(progress);
        try{
            progress.showModal();
            // 旧世界可能仍有全部原包，但本体更新会改变合成结果。已在运行的精确组合无需重复预览。
            if(world&&!same(world)&&code.some(p=>p.manifest.replace.length)){
                label.textContent='核对旧世界组合…';
                let warning='';
                try{
                    const plan=await G.ModLaunch.preview(code);
                    if(plan.codeKey!==world.codeKey)warning='当前构建生成的代码组合与旧世界绑定的组合不同。';
                }catch(e){warning='无法核对旧世界的代码组合。'+explain(e);}
                checkExport();
                if(warning&&!hostConfirm(warning+'备份会保留原包，不能保证在当前构建打开旧世界。仍要导出？'))throw Error('已取消导出');
            }
            await buildBackup(plain,code,order,label);
        }finally{progress.close();progress.remove?.();}
    }
    async function buildBackup(plain:readonly ModItem[],code:CodePackage[],order:string[],label?:HTMLElement){
        const ordinary=checkBudget(plain,code,order);
        if(!code.length){download('planet-mod-profile',ordinary.profile);return;}
        if(label)label.textContent='核对跨版本恢复资料…';
        let manifest=ordinary.manifest,warning='';
        try{
            const {records,missing}=await G.ModLaunch.collectUndo(code,draftBlocks,draftUndo);
            if(records.size)manifest=checkBudget(plain,code,order,records).manifest;
            if(missing.length)warning='以下替换缺少升级资料，换机后可能无法适配。仍要导出？\n'+missing.slice(0,6).join('\n');
        }catch(e){
            warning=explain(e)+' 无法导出完整升级资料。仅导出普通备份？换机后可能无法启动。';
        }
        checkExport();
        if(warning&&!hostConfirm(warning))throw Error('已取消导出');
        const files:Record<string,Uint8Array>={'profile.json':manifest};
        let packed=0;
        for(const [i,p] of code.entries()){
            checkExport();
            if(label)label.textContent='构建备份 '+(i+1)+' / '+code.length+' · '+key(p.ref);
            const inner:Record<string,Uint8Array>={'mod.json':encode(p.manifest)};
            for(const f of p.files){
                checkExport();
                inner[f.path]=new Uint8Array(await (await getFile(f.digest)).arrayBuffer());
            }
            const zip=await G.WorldPackage.zipModFilesAsync(inner);
            packed+=zip.length;
            if(packed>256*MiB)throw Error('内嵌包总量超过 256 MiB，请分开备份');
            files['packages/'+p.ref.content+'.zip']=zip;
        }
        checkExport();
        if(label)label.textContent='压缩并复核组合…';
        const zip=await G.WorldPackage.zipModFilesAsync(files);
        if(zip.length>128*MiB)throw Error('组合 ZIP 超过 128 MiB，请按诊断中的精确版本分开备份');
        checkExport();
        const index=await G.ModArchive.inspect(new Blob([new Uint8Array(zip)]));
        if(new TextDecoder().decode(manifest)!==JSON.stringify(index.manifest))throw Error('重建组合清单与恢复资料不符');
        for(const p of code){
            checkExport();
            const bytes=await G.ModArchive.readEntry(index,'packages/'+p.ref.content+'.zip');
            const rebuilt=await G.ModOverlay.read(new Blob([new Uint8Array(bytes)]));
            if(key(rebuilt.ref)!==key(p.ref)||rebuilt.ref.content!==p.ref.content)throw Error('重建包身份不符 '+key(p.ref)+'，请重新安装原包');
        }
        checkExport();download('planet-mod-profile',zip);
    }
    let exportingWorldProfile = false;
    async function exportWorldProfile(st:unknown){
        if(exportingWorldProfile)throw Error('正在导出世界模组组合，请稍候');
        exportingWorldProfile=true;
        try{
            cancelExport=false;
            const binding=worldBinding(st),plain=worldPlain(st),code=binding?await requireInstalled(binding):[];
            checkDomains(plain,code);
            await backup(plain,code,[...plain.map(key),...code.map(p=>key(p.ref))],binding);
        }finally{
            exportingWorldProfile=false;
        }
    }
    async function exportProfile(){
        cancelExport=false;
        const {plain,code}=validateSelection();
        let warning='';
        if(code.length){
            try{await preview(code);}
            catch(e){
                warning='暂时无法启动 · '+explain(e);
                if(!hostConfirm(warning+'。仅导出备份，不保证能够启动，继续？'))return message('已取消导出');
            }
        }
        await backup(plain,code,active());
        message('已请求下载组合，请核对保存结果。世界文件需单独备份。'+warning);
    }
    el('#mcReport').onclick=()=>{
        try {
            if(receiptError)return download('mod-report',{game:version,error:detailOf(receiptError)});
            const pkgs = state ? state.packages : [];
            const codeList = state ? codes() : [];
            download('mod-report',{
                game:version,build:lastPlan?.catalog.build??runningBuild,selected:state?active():[],installed:[...pkgs.map(key),...codeList.map(p=>key(p.ref))],
                codePackages:codeList.map(p=>p.ref),running:binding(),missingRefs,plan:lastPlan?.plan,
                candidates:state?chosen().map(p=>({ref:p.ref,requires:p.manifest.requires,replace:p.manifest.replace})):[],status:el('footer').textContent
            });
        } catch(e){error(e);}
    };
    el('#mcExport').onclick=()=>perform('正在构建组合备份…',exportProfile);
    async function scanStates<T>(visit:(st:unknown)=>void,finish:()=>Promise<T>){
        await G.WorldStore.init();
        return G.WorldStore.withWorldSnapshot(async list=>{
            for(const world of list)visit(world.state);
            for await(const state of G.Studio.draftStates())visit(state);
            return finish();
        });
    }
    function withReferences<T>(fn:(refs:string[])=>Promise<T>){
        const keep=new Set<string>();
        if(mount)keep.add(mount);
        return scanStates(st=>{
            for(const ref of worldBinding(st)?.packages??[])keep.add(ref.content);
        },()=>fn([...keep].sort()));
    }
    el('#mcCleanup').onclick=()=>perform('正在核对世界、草稿、组合和运行窗口…',async()=>{
        const {refs,stats}=await withReferences(async refs=>({refs,stats:await L.collect(refs,false,revision)}));
        const size=(n:number)=>(n/1048576).toFixed(2)+' MiB';
        const usage=new Map<string,{n:number;size:number}>();
        for(const p of codes(baseline))for(const f of p.files)usage.set(f.digest,{size:f.size,n:(usage.get(f.digest)?.n??0)+1});
        let shared=0,unique=0;
        for(const row of usage.values())if(row.n>1)shared+=row.size;else unique+=row.size;
        if(!hostConfirm('已安装文件独占 '+size(unique)+'，共享 '+size(shared)+'。\n清理过期挂载、任务、'+stats.count+' 个无引用文件（正文 '+size(stats.bytes)+'）和 '+stats.undoCount+' 份恢复资料？仅核对当前目录的世界，其他目录或外部备份所需的包请先单独导出。'))return message('未清理');
        const result=await withReferences(async latest=>{
            if(latest.join()!==refs.join())throw Error('世界已变化，请重新检查');
            return L.collect(latest,true,revision);
        });
        message('已移除 '+result.count+' 个文件（正文 '+size(result.bytes)+'）和 '+result.undoCount+' 份恢复资料');
    });
    el('#mcExit').onclick=()=>perform('正在返回原版…',async()=>{await vanilla();});
    el('#mcPreview').onclick=()=>perform('正在核对依赖和发布目录…',async()=>{
        const {plain,code}=validateSelection();
        const lines=['声明式加载顺序 · '+(plain.map(key).join(' → ')||'无')];
        if(code.length){
            const task=preview(code);
            if(running)controls(state.packages.length+codes().length,code);
            const {plan,codeKey}=await task;
            const {total}=checkBudget(plain,code,active());
            lines.push('代码编辑顺序 · '+code.map(p=>key(p.ref)).join(' → '),'普通备份展开 '+total+' 字节，压缩后上限 128 MiB');
            lines.push('代码加载顺序 · '+plan.packages.map(key).join(' → '),'组合摘要 '+codeKey,
                '第三方脚本可读写本机游戏数据。仅启动可信来源。',
                ...plan.entries.map(e=>'入口 '+e.context+' · '+e.path),
                ...plan.targets.map(t=>t.contributors?'自动合成 '+t.path+' · '+t.contributors.join('、'):(t.original?'替换 ':'新增 ')+t.path+' · '+t.owner));
        }
        if(!el('#mcGuide').hidden)el('#mcHelp').click();
        const detail=el('#mcDetail');
        detail.replaceChildren(...lines.slice(0,128).map(text=>{const p=document.createElement('p');p.textContent=text;return p;}));
        if(lines.length>128)detail.append('其余 '+(lines.length-128)+' 项见诊断文件');
        message('检查通过 · '+lines.slice(0,code.length?4:1).join(' ｜ ')+'。未运行脚本，静态检查无法保证玩法兼容。');
    });
    el('#mcDelete').onclick=()=>{
        if(state.profiles.length===1)return message('请保留至少一个播放集');
        if(hostConfirm('删除当前播放集？已安装的模组将保留。')){
            state.profiles.splice(state.current,1);
            state.current=0;resetView(true);render();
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
        const pkg=codeFor(key(m));
        if(pkg){
            line('内容摘要',pkg.ref.content);
            line('权限','脚本可读写游戏数据，仅启动可信来源。');
            line('文件',pkg.files.length+' 项 · '+pkg.files.reduce((n,f)=>n+f.size,0)+' 字节');
            for(const item of pkg.manifest.entries)line('入口 '+item.context,item.path);
            for(const item of pkg.manifest.replace.slice(0,32))line('替换',item.target);
            if(pkg.manifest.replace.length>32)line('更多替换','见导出诊断');
        }
        for(const [label,v] of Object.entries({'作者':m.author,'简介':m.description,'协议':m.license,'主页':m.homepage,
            '适用':m.gameVersions.join(' / '),'依赖':Object.entries(m.requires).map(([k,v])=>k+' '+v).join('、'),
            '后置于':m.loadAfter.join('、'),'互斥':m.conflicts.join('、')}))if(v)line(label,v);
        if (Object.keys(M.pick(m.rules,'scene')).length)
            line('3D 地图与城市','只改变三维显示。新世界使用保存的组合，已有世界沿用存档中的规则。');
        if (Object.keys(M.pick(m.rules,'geo')).length)
            line('地理基座','影响新世界的地理生成与推演。100% 为原值，手绘覆盖优先。旧世界沿用存档里的组合。');
        for(const [k,v] of Object.entries(m.rules)){
            const spec=M.describe(k);
            const row=line((spec?.label??'')+' · '+k,k==='marker'?'':spec?.type==='model'?JSON.parse(v).length+' 个构件':spec?.type==='percent'?v+'%':v);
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
        const remove=document.createElement('button');
        remove.textContent='卸载';
        remove.onclick=()=>perform('正在检查引用…',async()=>{
            if(pkg&&running?.packages.some(ref=>ref.content===pkg.ref.content))throw Error('当前正在运行此包，请先返回原版');
            const updates=state.profiles.map(profile=>{
                const removed=new Set<string>();
                if(profile.order.includes(key(m)))removed.add(m.id);
                let changed=true;
                while(changed){
                    changed=false;
                    for(const id of profile.order){
                        const item=codeFor(id)?.manifest??state.packages.find(x=>key(x)===id);
                        if(item&&!removed.has(item.id)&&Object.keys(item.requires??{}).some(dep=>removed.has(dep))){
                            removed.add(item.id);changed=true;
                        }
                    }
                }
                return {profile,removed};
            });
            const affected=updates.filter(x=>members(x.profile).includes(key(m))).map(x=>
                x.profile.name+([...x.removed].length>1?'（同时禁用 '+[...x.removed].slice(1).join('、')+'）':''));
            let count=0;
            const usage=await scanStates(st=>{
                const used=pkg?worldBinding(st)?.packages.some(ref=>ref.content===pkg.ref.content)
                    :worldPlain(st).some(item=>key(item)===key(m));
                if(used)count++;
            },async()=>count?count+' 份存档或创作草稿仍在使用此版本。':'').catch(()=>'无法核对存档和草稿引用。');
            const note=usage+(pkg?'卸载后保留本地归档，可能不会立即释放空间。其他目录或外部存档可能仍需原始 ZIP，请先备份。':'已有世界保留声明式规则副本。');
            if(!hostConfirm('卸载 '+key(m)+'？保存后生效，不会删除存档。\n'+note+
                (affected.length?'\n将从以下播放集移出：\n'+affected.join('\n'):'')))return render(false);
            if(pkg){state.codePackages=codes().filter(p=>p!==pkg);pruneDraftCaches();}
            else state.packages=state.packages.filter(item=>key(item)!==key(m));
            for(const {profile,removed} of updates){
                const enabled=profile.order.filter(id=>!removed.has(id.split('@')[0]));
                updateSet(profile,members(profile).filter(k=>k!==key(m)),new Set(enabled));
            }
            render();
            if(!el('#mcSave').disabled)message('已从草稿移除 '+key(m)+'，保存后完成卸载。');
        });
        detail.append(remove);
    }
    let backupRevision:number|undefined;
    let dirty=false,selectionCache:ReturnType<typeof validateSelection>|undefined;
    function controls(installed:number,code:CodePackage[],immediate=false){
        // 组合变更会先调用 invalidatePreview。仅重绘筛选或详情时保留原定时任务及其检查序号。
        if(!immediate && !previewResult && previewTimer!==undefined)return;
        clearPreviewTimer();
        const turn=++checkNumber;

        const save=el('#mcSave'),start=el('#mcStart');
        const dir=host.getElementById('storagePathNote');
        el('#mcScope').textContent='世界存档 · '+(dir?.title||dir?.textContent||'浏览器本地')+'\n模组库 · '+(hostGlobal.location?.origin??'当前来源')+'（同来源共享）';
        const update=(matches:boolean|undefined)=>{
            if(turn!==checkNumber)return;
            const change=!!(running||code.length)&&(matches===false||(!!running&&matches===undefined&&dirty));
            el('#mcStatus').title=running?.packages.map(key).join('、')??'';
            el('#mcStatus').textContent=(dirty?'未保存':'已保存')+' · '+(running?'运行中 '+running.packages.length+' 个代码包':'当前运行原版')+
              (matches===undefined?' · 未能核对组合，请重试启动前检查':change&&code.length?' · 待启动 '+code.length+' 个代码包':'');
            el('#mcLibrary').textContent='全部模组 · '+installed;
            el('#mcExit').hidden=!mount;
            start.hidden=!change;
            start.textContent=running?'保存并回原版':'保存并启动';
            save.textContent=change?'仅保存':'保存组合';
            el('#mcCleanup').disabled=dirty;
        };
        update(false);
        if(!running||!code.length)return;
        start.hidden=true;
        const run=()=>{
            if(turn!==checkNumber)return;
            previewTimer=undefined;
            const task=previewResult??preview(code);
            void task.then(plan=>update(plan.codeKey===running?.codeKey&&plan.catalog.build===runningBuild),()=>update(undefined));
        };
        if(immediate||previewResult)run();
        else previewTimer=setTimeout(run,180);
    }
    async function pendingPreview(){await previewResult?.catch(()=>undefined);}
    function render(change=true,immediate=false) {
        if(change){dirty=true;selectionCache=undefined;invalidatePreview();}
        try{draw(immediate);}catch(e){error(e);el('#mcRaw').hidden=false;el('#mcSave').disabled=el('#mcStart').disabled=true;}
    }
    let playset=false;
    function resetView(showSet:boolean){
        playset=showSet;
        selected=null;
        el('#mcFilter').value='all';
        el('[type=search]').value='';
        el('main').scrollTop=0;
        if(!el('#mcGuide').hidden)el('#mcHelp').click();
    }
    function switchSet(index:number){
        const change=state.current!==index;
        state.current=index;
        resetView(true);
        render(change);
    }
    el('#mcLibrary').onclick=()=>{resetView(false);render(false);};
    el('#mcPlayset').onclick=()=>{resetView(true);render(false);};
    function draw(immediatePreview=false){
        el('#mcTotal').textContent=String(active().length);
        const visible:ModItem[]=[];
        const code=chosen(), installed=[...state.packages,...codes().map(p=>({...p.manifest,rules:{}}))];
        controls(installed.length,code,immediatePreview);
        el('select').replaceChildren(...state.profiles.map((p,i) => new Option(p.name,String(i),false,i===state.current)));
        el('#mcSets').replaceChildren(...state.profiles.map((p,i)=>{
            const b=document.createElement('button'),count=document.createElement('small');
            b.textContent=p.name;
            count.textContent=String(p.order.length);
            b.append(count);
            b.setAttribute('aria-pressed',String(i===state.current));
            b.onclick=()=>switchSet(i);
            return b;
        }));
        el('#mcDelete').disabled=state.profiles.length===1;
        el('#mcLibrary').setAttribute('aria-pressed',String(!playset));
        el('#mcPlayset').setAttribute('aria-pressed',String(playset));
        el('#mcPlayset').textContent='当前播放集 · '+currentSet().name;
        const list = el('main'), q = el('[type=search]').value.toLowerCase();
        list.replaceChildren();
        const items=members(),enabled=new Set(active());
        const ids = playset?items:[...new Set([...items,...installed.map(key)])];
        const remove=(id:string)=>updateSet(currentSet(),items.filter(k=>k!==id),enabled);
        const indexed = new Map(installed.map(m => [key(m),m]));
        for (const id of ids) {
            const m = indexed.get(id);
            if (!m) {
                const missing = document.createElement('button');
                missing.textContent = '移除缺失项 '+id;
                missing.onclick = () => { remove(id); render(); };
                list.append(missing);
                continue;
            }
            const filter=el('#mcFilter').value;
            if(filter==='on' && !enabled.has(id) || filter==='off' && enabled.has(id)) continue;
            if(filter==='code'&&!codeFor(id))continue;
            if(filter==='preset' && !Object.keys(M.pick(m.rules,'wizard')).length) continue;
            if(filter==='scene' && !Object.keys(M.pick(m.rules,'scene')).length) continue;
            if(filter==='geo' && !Object.keys(M.pick(m.rules,'geo')).length) continue;
            if(filter==='theme' && !Object.keys(M.pick(m.rules,'ui','map','town')).length) continue;
            if (!(m.name + id).toLowerCase().includes(q)) continue;
            const row = document.createElement('article'), name = document.createElement('button');
            const i = items.indexOf(id),on=enabled.has(id);
            const action = (title:string, fn:()=>void, disabled=false) => {
                const b = document.createElement('button');
                b.textContent = title;
                b.setAttribute('aria-label',(title==='↑'?'上移':title==='↓'?'下移':title)+' '+m.name);
                if(playset&&(title==='启用'||title==='禁用')){
                    b.className='mc-toggle';
                    b.title=title;
                    b.setAttribute('role','switch');
                    b.setAttribute('aria-checked',String(on));
                    b.setAttribute('aria-label','启用 '+m.name);
                }
                b.disabled = disabled;
                b.onclick = () => {
                    if((title==='启用'||title==='加入')&&active().length>=256)return message('组合最多允许 256 个模组');
                    selected=id;
                    fn();
                    if((filter==='on'||filter==='off')&&title!=='↑'&&title!=='↓')el('#mcFilter').value='all';
                    render();
                };
                row.append(b);
            };
            visible.push(m);
            const tags=[Object.keys(M.pick(m.rules,'scene')).length?'3D 地图与城市':'',codeFor(id)?'代码 / 资源':'',Object.keys(M.pick(m.rules,'geo')).length?'地理基座':'',Object.keys(M.pick(m.rules,'wizard')).length?'预设':'',Object.keys(M.pick(m.rules,'town','map','ui')).length?'外观':''].filter(Boolean);
            row.className=on?'mc-on':'';
            name.textContent=(playset?String(i+1).padStart(2,'0')+'　':'')+m.name;
            name.className='mc-name';
            name.onclick=()=>{
                selected=id;
                if(!el('#mcGuide').hidden)el('#mcHelp').click();
                render(false);
                el('aside').scrollTop=0;
                if(host.defaultView?.matchMedia?.('(max-width:680px)').matches)el('#mcDetail').scrollIntoView({block:'nearest'});
            };
            const info=document.createElement('small');
            info.textContent=(!playset&&i>=0?(on?'已启用 · ':'已禁用 · '):'')+id+'　'+tags.join(' / ');
            name.append(info);
            if(playset)action(on?'禁用':'启用',()=>{
                if(on)enabled.delete(id);else enabled.add(id);
                updateSet(currentSet(),items,enabled);
            });
            else if(i>=0)action('移出',()=>remove(id));
            else action('加入',()=>updateSet(currentSet(),[...items,id],enabled.add(id)));
            row.append(name);
            if(playset){
                for(const n of [-1,1])action(n<0?'↑':'↓',()=>{
                    const next=[...items];
                    next.splice(i+n,0,...next.splice(i,1));
                    updateSet(currentSet(),next,enabled);
                },i+n<0||i+n>=items.length);
                action('移出',()=>remove(id));
            }
            list.append(row);
        }
        const item=visible.find(m=>key(m)===selected)??visible[0];
        selected=item?key(item):null;
        if(item)details(item);
        else {
            const hint=document.createElement('p');
            hint.textContent=installed.length?'选择模组查看详情':'开始使用';
            el('#mcDetail').replaceChildren(hint,installed.length?'点击列表中的名称，查看版本、依赖和卸载选项。':'导入模组文件，在「全部模组」中点加入。保存前可切换播放集继续编辑。');
        }
        list.querySelectorAll?.('.mc-name').forEach((node,i)=>node.setAttribute('aria-pressed',String(visible[i]===item)));
        const empty=el('#mcEmpty');
        empty.hidden=!!list.children.length;
        list.hidden=!empty.hidden;
        if(!empty.hidden){
            empty.textContent=!installed.length?'尚未安装模组':playset&&!items.length?'这个播放集还是空的':'没有匹配结果';
            const link=document.createElement('button');
            link.textContent=!installed.length?'导入第一个模组':playset&&!items.length?'从全部模组添加':'清除筛选';
            link.onclick=()=>{if(!installed.length)el('#mcImport').click();else{resetView(playset&&!!items.length);render(false);}};
            empty.append(link);
        }
        try {
            const {plain:mods,overrides}=selectionCache??=validateSelection();
            if(item){
                const pos=codeFor(key(item))?active().indexOf(key(item)):mods.findIndex(m=>key(m)===selected);
                const order=document.createElement('p');
                order.textContent=(pos<0?'未启用':(codeFor(key(item))?'组合位次 ':'声明式加载位次 ')+(pos+1))+overrides.filter(o=>o.from===item.id||o.to===item.id).map(o=>' · '+o.to+' 覆盖 '+o.from+' 的 '+o.name).join('');
                const detail=el('#mcDetail');
                if(detail.lastElementChild) detail.lastElementChild.before(order);
                else detail.append(order);
            }
            message((code.length?'代码编辑顺序 · '+code.map(p=>key(p.ref)).join(' → ')+' ｜ 声明式 · ':'加载顺序 · ')+(mods.map(key).join(' → ') || '原版')+
                overrides.map(o=>' · '+o.to+' 覆盖 '+o.from+' 的 '+o.name).join(''));
            el('#mcSave').disabled=el('#mcStart').disabled=false;
        } catch(e) { error(e); el('#mcSave').disabled=el('#mcStart').disabled=true; }
    }
    let saved:readonly ModItem[] = [];
    let opening=false, baseline:ModState, selected:string|null=null;
    async function refresh(){
        state=await L.load();dirty=false;selectionCache=undefined;
        el('#mcMerge').hidden=true; el('#mcBackup').hidden=true;backupRevision=undefined;
        revision=state.revision;
        baseline=structuredClone(state);
        button.title='';
        saved=[];
        try{ saved=validateSelection().plain; }
        catch(e){button.title=explain(e);}
        const launcher=host.getElementById('openNativeMods');
        if(launcher)launcher.title=button.title;
        count();
    }
    const ready=loadReceipt().catch(e=>{receiptError=e;}).then(refresh).catch(e=>{
        button.title=explain(e);
        const launcher=host.getElementById('openNativeMods');
        if(launcher)launcher.title=button.title;
        count();
    });
    button.onclick=async()=>{
        await ready;
        if(panel.open||opening)return;
        opening=true;
        try{
            if(receiptError)throw receiptError;
            el('#mcRaw').hidden=true;
            await refresh();
            resetView(false);
            invalidatePreview();
            verifiedUndo.clear();
            panel.querySelectorAll?.<HTMLInputElement>('button,input,select').forEach(b=>b.disabled=false);
            panel.showModal();
            render(false,true);
            opening=false;
            await pendingPreview();
        }catch(e){
            if(!panel.open)panel.showModal();
            error(e);
            el('#mcRaw').hidden=false;
            el('#mcReload').disabled=!!receiptError;
            el('#mcReport').disabled=false;
            el('#mcExit').hidden=!mount;
            panel.querySelectorAll?.<HTMLInputElement>('button:not(#mcClose):not(#mcHelp):not(#mcExit):not(#mcRaw):not(#mcReload):not(#mcReport),input,select').forEach(b=>b.disabled=true);
        }finally{opening=false;}
    };
    panel.addEventListener('cancel',e=>{if(panel.inert){cancelExport=true;e.preventDefault();}});
    const onHostEsc = (e: KeyboardEvent) => { if (panel.inert && e.key === 'Escape') cancelExport = true; };
    host.addEventListener?.('keydown', onHostEsc);
    if (typeof window !== 'undefined') window.addEventListener?.('pagehide', () => {
        cancelExport = true;
        clearPreviewTimer();
        host.removeEventListener?.('keydown', onHostEsc);
        const prog = host.getElementById?.('mcExportProgress');
        if (prog) {
            if ('close' in prog && typeof (prog as HTMLDialogElement).close === 'function') {
                try { (prog as HTMLDialogElement).close(); } catch { /* ignore */ }
            }
            prog.remove?.();
        }
    }, { once: true });
    panel.addEventListener('close',()=>{ if(!panel.open && baseline) {state=structuredClone(baseline); discard();} });

    el('#mcClose').onclick=()=>panel.close();
    el('#mcRaw').onclick=()=>perform('正在读取原始元数据…',async()=>{
        download('planet-mod-recovery',{raw:await L.raw()});
        message('已请求下载原始元数据，不含文件正文。请保留原库和包文件，用备份在独立浏览器资料中恢复并核对。');
    });
    el('#mcMerge').onclick=()=>perform('将当前草稿组合另存为副本…',async()=>{
        const latest=await L.load(), merged=structuredClone(latest);
        const selected=new Set(members());
        const recovered=new Map<string,Blob>();
        for(const p of state.packages)
            if(selected.has(key(p))||!baseline.packages.some(old=>key(old)===key(p)))addPlain(merged,p,true);
        for(const p of codes()){
            const id=key(p.ref);
            if(!selected.has(id)&&codeFor(id,baseline))continue;
            const restoredFromMissing=!codeFor(id,latest);
            if(restoredFromMissing){
                for(const file of p.files){
                    if(draftBlocks.has(file.digest)||recovered.has(file.digest))continue;
                    const blob=await L.getBlob(file.digest);
                    if(blob.size!==file.size)throw Error('请重新导入 '+id);
                    recovered.set(file.digest,blob);
                }
                draftImports.add(p.ref.content);
                checkedUndo.delete(p.ref.content);
            }
            addCode(merged,p);
        }
        await L.checkVersions(codes(merged).map(p=>p.ref));
        let n=1;
        while(merged.profiles.some(p=>p.name==='草稿副本 '+n))n++;
        merged.profiles.push({...structuredClone(currentSet()),name:'草稿副本 '+n});
        merged.current=merged.profiles.length-1;
        for(const [hash,blob] of recovered)draftBlocks.set(hash,blob);
        baseline=latest;state=merged;revision=latest.revision;
        backupRevision=undefined;el('#mcMerge').hidden=true;el('#mcBackup').hidden=true;
        render();
        message('已合并当前组合与模组包。其他窗口的组合均保留，请检查副本后保存。');
    });
    el('#mcReload').onclick=()=>perform('重新读取组合…',async()=>{
        if(receiptError)throw receiptError;
        if(dirty&&!hostConfirm('重新载入将丢弃草稿。请先用“导出组合”备份当前选择，确定重新载入？'))return message('已保留草稿');
        await refresh();
        discard();
        el('#mcRaw').hidden=true;
        panel.querySelectorAll?.<HTMLInputElement>('button,input,select').forEach(b=>b.disabled=false);
        render(false);
    });
    const sceneExamples = [
        {id:"example.scene.palace", name:"建筑风格 · 丹阙", description:"东亚传统采用江南民居式样、深青瓦和更低的檐坡，大都会换成双阙重檐标志。", rules:{
            "scene.arch.east.style":"jiangnan",
            "scene.arch.east.roof":"#315762",
            "scene.arch.east.wall":"#E5CEAC",
            "scene.arch.east.pitch":82,
            "scene.arch.east.height":110,
            "scene.icon.east.4":[
                ["box",0,0,0,19,15,1.2,"#ACA088"],
                ["box",0,-1,1.2,11,7,4,"#943F30"],
                ["hip",0,-1,5.2,14,9,2.4,"#294956"],
                ["box",0,-1,7.6,7,4,2,"#A7442A"],
                ["hip",0,-1,9.6,10,6,2.4,"#BB8C41"],
                ["box",-7,5,1.2,3,3,4,"#8B4034"],
                ["box",7,5,1.2,3,3,4,"#8B4034"],
                ["hip",-7,5,5.2,5,5,2,"#315762"],
                ["hip",7,5,5.2,5,5,2,"#315762"]
            ],
        }},
        {id:"example.scene.landscape", name:"地形景观 · 青岚", description:"加强地形起伏，统一地表、海岸、地下与海底的色调。", rules:{
            "scene.relief":116,
            "scene.ground":"#B9C498",
            "scene.sea":"#77ADC3",
            "scene.water":"#509AA7",
            "scene.trees":"#648052",
            "scene.treeSize":90,
            "scene.cave":"#816779",
            "scene.reef":"#327A82",
        }},
        {id:"example.scene.facilities", name:"城市设施 · 石埠", description:"青灰石墙与驳岸、浅色铺路、低饱和度田野和木港。", rules:{
            "scene.roads":"#C1AE90",
            "scene.banks":"#AD9C85",
            "scene.walls":"#928C81",
            "scene.wallHeight":114,
            "scene.fields":"#A6AC75",
            "scene.pastures":"#819568",
            "scene.harbor":"#946C47",
            "scene.works":"#998776",
        }},
        {id:"example.scene.wonders", name:"奇观模型 · 日轮陵", description:"以阶台、金顶和双碑重建完好的金字塔。", rules:{
            "scene.wonder.tomb-pyramid":[
                ["box",0,0,0,20,20,0.6,"#B89969"],
                ["box",0,-1,0.6,17,17,1,"#C9A679"],
                ["box",0,-1,1.6,16,16,0.7,"#D5B884"],
                ["spire",0,-1,2.3,15,15,11,"#E5CAA1"],
                ["spire",0,-1,11.9,2.2,2.2,1.6,"#EAC356"],
                ["box",0,6.3,2.3,3,1.2,2,"#8A6141"],
                ["box",0,7,2.3,1.5,0.5,1.6,"#473529"],
                ["box",-4,8,0.6,1,1,3.6,"#D8B579"],
                ["box",4,8,0.6,1,1,3.6,"#D8B579"],
                ["spire",-4,8,4.2,1,1,1,"#EBC55E"],
                ["spire",4,8,4.2,1,1,1,"#EBC55E"]
            ],
            "scene.naturals":"#689F94",
        }},
        {id:"example.scene.light", name:"渲染风格 · 柔光", description:"稍稍提亮日照，减淡建筑投影，缩小地图标志。", rules:{
            "scene.sun":106,
            "scene.shadow":76,
            "scene.icons":93,
        }},
    ];
    el('#mcSceneExample').onclick=()=>{
        const item=sceneExamples[Number(el('#mcScenePack').value)];
        download(item.id,{schema:1,version:'1.0.3',gameVersions:[version],...item});
    };
    el('#mcGeoExample').onclick=()=>download('geo-riverlands',{
        schema:1, id:'example.riverlands', name:'沃野水乡', version:'1.0.3', gameVersions:[version],
        description:'增强地下水补给和近海生产力，降低泥沙和灾害风险。',
        rules:{'geo.volcanicRock':100,'geo.minerals':110,'geo.recharge':160,'geo.sediment':75,
            'geo.upwelling':120,'geo.productivity':135,'geo.hazard':80}
    });
    el('#mcFilter').onchange=()=>render(false);
    el('[type=search]').oninput=()=>render(false);
    el('select').onchange=()=>switchSet(Number(el('select').value));
    function editSet(mode:'new'|'copy'|'rename'){
        const current=currentSet();
        const name=hostPrompt(mode==='rename'?'修改播放集名称':mode==='copy'?'副本名称':'新播放集名称',
            mode==='new'?'':current.name+(mode==='copy'?' 副本':''))?.trim();
        if(!name||mode==='rename'&&name===current.name)return;
        if(name.length>48||state.profiles.some(p=>p.name===name))return message('播放集名称不能重复，最多 48 个字符');
        if(mode==='rename')current.name=name;
        else{
            state.profiles.push(mode==='copy'?{...structuredClone(current),name}:{name,order:[]});
            state.current=state.profiles.length-1;
            resetView(mode==='copy');
        }
        render();
        if(mode!=='rename')el('#mcSets').lastElementChild?.scrollIntoView?.({block:'nearest'});
    }
    el('#mcRename').onclick=()=>editSet('rename');
    el('#mcNew').onclick=()=>editSet('new');
    el('#mcCopy').onclick=()=>editSet('copy');
    el('#mcReset').onclick=()=>{
        if(members().length&&!hostConfirm('清空「'+currentSet().name+'」中的所有成员？已安装的模组将保留。'))return;
        updateSet(currentSet(),[],new Set());
        resetView(false);render();
    };
    el('#mcImport').onclick=()=>el('[type=file]').click();
    function addPlain(draft:ModState,item:ModItem,archive=false){
        if(!archive)M.presets(item.rules,G.Config.Q);
        if(codes(draft).some(p=>p.ref.id===item.id))throw Error('跨类型 ID 冲突 '+item.id);
        const old=draft.packages.find(x=>key(x)===key(item));
        if(!old)draft.packages.push(item);
        else if(!M.equivalent(old,item))throw Error('同版本内容不同 '+key(item));
    }
    function addCode(draft:ModState,item:CodePackage){
        if(draft.packages.some(m=>m.id===item.ref.id))throw Error('跨类型 ID 冲突 '+item.ref.id);
        const old=codeFor(key(item.ref),draft);
        if(!old)(draft.codePackages??=[]).push(item);
        else if(old.ref.content!==item.ref.content)throw Error('同版本内容不同 '+key(item.ref));
        else draft.codePackages![codes(draft).indexOf(old)]=item;
    }
    function archivedItems(input:unknown){
        if(!Array.isArray(input))throw Error('组合缺少声明式包数组');
        if(input.length)M.restore(input);
        return input.map(m=>M.validate(m));
    }
    function addProfile(draft:ModState,order:string[]){
        let n=1;
        while(draft.profiles.some(p=>p.name==='导入组合 '+n))n++;
        draft.profiles.push({name:'导入组合 '+n,order});
        const previous=draft.current;
        draft.current=draft.profiles.length-1;
        try{validateSelection(draft);}
        catch(e){
            if(!/不支持游戏版本|无效向导选项/.test(String(e)))throw e;
            draft.current=previous;
            return ' · 当前游戏不兼容，已保留为未启用备份。'+explain(e);
        }
        return '';
    }
    function fields(value:unknown,keys:string[],label:string):asserts value is Record<string,unknown>{
        if(!record(value)||Object.keys(value).some(k=>!keys.includes(k))||keys.some(k=>!Object.hasOwn(value,k)))
            throw Error(label+' 缺少必填字段或含未知字段，请检查文件版本');
    }
    function restoreLibrary(data:unknown,draft:ModState){
        fields(data,['profiles','current','revision','packages'],'声明式整库备份');
        if(!Array.isArray(data['packages'])||!Array.isArray(data['profiles'])||!data['profiles'].length||
            !Number.isSafeInteger(data['current'])||typeof data['current']!=='number'||data['current']<0||data['current']>=data['profiles'].length)
            throw Error('声明式备份结构无效');
        const packages=data['packages'].map(m=>M.validate(m));
        const keys=new Set(packages.map(key));
        for(const item of packages)addPlain(draft,item,true);
        const offset=draft.profiles.length;
        for(const profile of data['profiles']){
            fields(profile,record(profile)&&Object.hasOwn(profile,'members')?['name','order','members']:['name','order'],'备份组合');
            if(typeof profile['name']!=='string'||!profile['name'].trim()||!Array.isArray(profile['order'])||profile['order'].some(k=>!keys.has(k)))throw Error('备份组合名称或顺序无效');
            let name=profile['name'],n=1;
            while(draft.profiles.some(p=>p.name===name))name=profile['name']+' '+n++;
            const next:Profile={name,order:profile['order']};
            const all=profile['members'];
            if(all!==undefined){
                if(!Array.isArray(all)||all.some(k=>!keys.has(k))||new Set(all).size!==all.length)throw Error('播放集成员无效');
                next.members=all;
                if(members(next)!==all)throw Error('播放集顺序无效');
            }
            draft.profiles.push(next);
        }
        draft.current=offset+data['current'];
    }
    async function importProfile(index:Index,draft:ModState,stage:(hash:string,data:Blob)=>Promise<void>,undo:Map<string,Undo>){
        const required=['profile','packages','order','codePackages'];
        if(record(index.manifest)&&index.manifest['profile']===3)required.push('undo');
        fields(index.manifest,required,'混合组合');
        const profile=index.manifest as Mixed;
        if(!Array.isArray(profile.order)||!Array.isArray(profile.codePackages)||!profile.codePackages.length||profile.codePackages.length>256)throw Error('组合引用无效');
        for(const [i,ref] of profile.codePackages.entries()){
            try{G.Config.validateCodeMount({codeKey:'0'.repeat(64),packages:[ref]});}
            catch{throw Error('第 '+(i+1)+' 个代码包引用无效，请核对 id、version、content 与字段数量');}
        }
        const plain=archivedItems(profile.packages);
        for(const m of plain)addPlain(draft,m,true);
        const ids=new Set(plain.map(key));
        const paths=new Set(index.entries.map(e=>e.path));
        paths.delete('profile.json');
        for(const ref of profile.codePackages){
            const path='packages/'+ref.content+'.zip';
            if(!paths.delete(path)||ids.has(key(ref)))throw Error('缺少或重复内嵌包 '+path);
            ids.add(key(ref));
        }
        if(paths.size||profile.order.length!==ids.size||!profile.order.every(k=>ids.delete(k)))throw Error('组合顺序与文件不符');

        const imported:CodePackage[]=[];
        for(const ref of profile.codePackages){
            const bytes=await G.ModArchive.readEntry(index,'packages/'+ref.content+'.zip');
            const item=await G.ModOverlay.read(new Blob([new Uint8Array(bytes)]),stage);
            if(key(item.ref)!==key(ref)||item.ref.content!==ref.content)throw Error('组合内嵌包身份不符 '+key(ref));
            addCode(draft,item);
            imported.push(item);
        }
        if(profile.profile===3){
            // 只匹配本次备份携带的包，不能借用库里的同名文件。具体编辑由 Worker 有界还原并核验摘要。
            const available=L.undoKeys(imported);
            for(const r of profile.undo){
                fields(r,['input','base','edits'],'恢复资料');
                if(typeof r.input!=='string'||typeof r.base!=='string'||!Array.isArray(r.edits))throw Error('恢复资料格式错误');
                const pair=r.input+'/'+r.base;
                if(!available.delete(pair))throw Error('恢复资料重复或不属于组合内的文件');
                undo.set(pair,r);
            }
        }
        return addProfile(draft,profile.order);
    }
    async function importFile(f:File){
        if(receiptError)throw receiptError;
        const draft=structuredClone(state);
        let focus:string|null=null,warning='',diagnostic='';
        const blocks=new Map<string,Blob>();
        const undo=new Map<string,Undo>();
        const stage=async(hash:string,data:Blob)=>{blocks.set(hash,data);};
        if(!f.size)throw Error('文件为空，请选择 JSON 或 ZIP');
        if((await f.slice(0,1).text())==='P'){
            const index=await G.ModArchive.inspect(f);
            if(index.kind==='schema1'){
                const item=await M.unpack(new Uint8Array(await f.arrayBuffer()));
                addPlain(draft,item);focus=key(item);
            }else if(index.kind==='schema3'){
                const item=await G.ModOverlay.read(f,stage);
                addCode(draft,item);focus=key(item.ref);
            }else warning=await importProfile(index,draft,stage,undo);
        }else{
            if(f.size>32*MiB)throw Error('声明式备份超过 32 MiB');
            let text:string;
            try{text=new TextDecoder('utf-8',{fatal:true}).decode(await f.arrayBuffer());}
            catch{throw Error('无法读取文件，请选择 UTF-8 JSON 或有效 ZIP');}
            const profile=G.ModArchive.parseJSON(text);
            if(record(profile)&&profile['library']===1){
                fields(profile,['library','data'],'声明式整库备份');
                restoreLibrary(profile['data'],draft);
            }else if(record(profile)&&Object.hasOwn(profile,'profile')){
                if(f.size>MiB)throw Error('组合超过 1 MiB');
                if(profile['profile']!==1)throw Error('JSON 仅支持组合格式 1，混合组合请选择 ZIP');
                fields(profile,['profile','packages'],'声明式组合');
                const items=archivedItems(profile['packages']);
                for(const m of items)addPlain(draft,m,true);
                warning=addProfile(draft,items.map(key));
            }else{
                if(f.size>65536)throw Error('单包 JSON 不能超过 64 KiB');
                const item=M.validate(profile);
                addPlain(draft,item);focus=key(item);
            }
        }
        if(blocks.size){
            await L.checkVersions(codes(draft).map(p=>p.ref));
            const next=new Map([...draftBlocks,...blocks]);
            if([...next.values()].reduce((n,v)=>n+v.size,0)>256*MiB)throw Error('待保存文件超过 256 MiB，请先保存已有草稿');
            const check=focus?chosen(draft):chosen({...draft,current:draft.profiles.length-1});
            if(focus){
                const item=codeFor(focus,draft)!;
                const pos=check.findIndex(p=>p.ref.id===item.ref.id);
                if(pos<0)check.push(item);
                else check[pos]=item;
            }
            // 导入与保存都先预览，验证完成前不污染已有草稿。损坏的恢复资料不能降级为未启用备份。
            if(undo.size)await G.ModLaunch.verifyUndo(check,blocks,undo);
            const combined=new Map([...draftUndo,...undo]);
            if(combined.size>256||encode([...combined.values()]).length>16*MiB)throw Error('待保存恢复资料过多，请先保存已有草稿');
            try{await G.ModLaunch.preview(check,next,combined);}
            catch(e){
                warning+=' · 暂时无法启动 · '+explain(e);
                diagnostic=detailOf(e);
                if(!focus)draft.current=state.current;
            }
            for(const [hash,blob] of blocks)draftBlocks.set(hash,blob);
            for(const [pair,r] of undo)draftUndo.set(pair,r);
            for(const p of check)if(!focus||key(p.ref)===focus)draftImports.add(p.ref.content);
        }
        if(!panel.open)return discard();
        state=draft;resetView(false);selected=focus;
        render();
        if(focus)el('main').querySelector?.('[aria-pressed=true]')?.scrollIntoView?.({block:'nearest'});
        const note=!focus?'已导入组合 '+state.profiles[state.profiles.length-1].name+(state.current!==state.profiles.length-1?' · 未启用':''):
            '已导入 '+focus+(active().includes(focus)?' · 已启用':members().includes(focus)?
                ' · 已在播放集中，切到「当前播放集」打开开关即可启用':' · 尚未启用，点「加入」添加到播放集');
        message(note+(el('#mcSave').disabled?' · 请先修复组合':' · 请点击保存组合')+' ｜ '+el('footer').textContent+warning);
        if(diagnostic)showDetails(diagnostic);
    }
    el('[type=file]').onchange=async()=>{
        const f=el('[type=file]').files?.[0];
        el('[type=file]').value='';
        if(!f)return;
        await perform('正在检查模组文件…',()=>importFile(f),true);
    };
    function downloadUpgrade(){
        const data={library:1,data:baseline};
        if(encode(data).length>32*MiB)throw Error('声明式整库备份超过 32 MiB，停止升级');
        download('planet-mod-library-v1',data);
        backupRevision=revision;
        el('#mcBackup').hidden=false;
        message('已请求下载单份模组库备份。请等待保存完成并核对文件，再次点击保存以确认升级。');
    }
    el('#mcBackup').onclick=()=>perform('准备备份…',async()=>downloadUpgrade());
    // 禁用的旧包每页查缺一次。每次打开后首次保存启用包或重装时，即使记录存在也要核验，便于修复损坏。
    let checkedUndo=new Set<string>();
    const verifiedUndo=new Set<string>();
    async function savePackages(code:CodePackage[]){
        const installed=codes(), required=draftUndo;
        if(!installed.length)return L.commit(state,revision,undefined,draftBlocks);
        const imported=installed.filter(p=>draftImports.has(p.ref.content));
        const priority=new Set([...imported,...code.filter(p=>!verifiedUndo.has(p.ref.content))]);
        const others=installed.filter(p=>!priority.has(p)&&!checkedUndo.has(p.ref.content));
        const needed=L.undoKeys([...priority]), unchecked=L.undoKeys(others);
        for(const pair of needed)unchecked.delete(pair);
        for(const pair of required.keys()){needed.delete(pair);unchecked.delete(pair);}
        for(const pair of await L.missingUndo(unchecked))needed.add(pair);
        const commit=(records:UndoMap)=>L.commit(state,revision,undefined,draftBlocks,records);
        if(!needed.size)return commit(required);
        // 包首次保存或旧库升级时补建。导入的恢复资料是必需数据，任何重试均保留。
        const {records,missing}=await G.ModLaunch.collectUndo([...priority,...others],draftBlocks,draftUndo,needed)
            .catch((e:unknown)=>({records:new Map<string,Undo>(),missing:[detailOf(e)]}));
        if(missing.length&&!hostConfirm('部分包未能保留升级资料，游戏更新后可能需重新适配。仍要保存？\n'+missing.slice(0,6).join('\n')))
            throw Error('已取消保存，草稿仍保留');
        if(!records.size)return commit(required);
        try{return await commit(new Map([...required,...records]));}
        catch(e){
            if(!record(e)||e['name']!=='QuotaExceededError'||!hostConfirm('存储空间不足。跳过本次补建的升级资料，仍保存原包与导入资料？'))throw e;
            return commit(required);
        }
    }
    async function save(start:boolean){
        if(receiptError)throw receiptError;
        const {plain,code}=validateSelection();
        if(start&&!code.length&&!mount)throw Error('请选择代码组合');
        if(code.length)try{checkBudget(plain,code,active());}catch(e){
            if(!hostConfirm(explain(e)+' 组合将无法完整导出。请保留原始 ZIP 并下载诊断中的精确包清单，仍要保存？'))throw Error('已取消保存，草稿仍保留');
        }
        const plan=code.length?await preview(code):undefined;
        if(codes().length&&!baseline.format&&await L.version()===1){
            if((await L.load()).revision!==revision)throw Error('其他窗口已保存新版本，请先导出草稿再重新载入');
            if(await L.raw()!==undefined){
                // Android 选择器异步打开。结束本次保存，等用户核对文件后主动再次保存。
                if(backupRevision!==revision){
                    if(!hostConfirm('首次保存代码包会升级本机模组库，旧版本无法再打开。先下载包含所有组合与禁用包的单份备份？'))throw Error('已取消升级，保留草稿');
                    return downloadUpgrade();
                }
                if(!hostConfirm('已核对本次升级备份文件保存成功？确认后旧客户端将无法打开模组库。'))throw Error('未确认备份，已保留草稿，可重新下载');
            }else if(!hostConfirm('首次保存代码包会升级本机模组库，旧版本将无法打开。继续？'))throw Error('已取消升级，保留草稿');
        }
        const next=await savePackages(code);
        checkedUndo=new Set(codes(next).map(p=>p.ref.content));
        for(const p of code)verifiedUndo.add(p.ref.content);
        discard();dirty=false;selectionCache=undefined;backupRevision=undefined;el('#mcBackup').hidden=true;el('#mcMerge').hidden=true;
        baseline=structuredClone(next);
        state=next;revision=next.revision;saved=plain;
        button.title='';
        const opener=host.getElementById('openNativeMods');
        if(opener)opener.title='';
        count();
        if(start&&mount){
            message('已保存，正在返回原版。新组合需在原版页面确认启动。');
            await vanilla();
        }else if(start&&plan){
            render(false);
            message('已保存，正在准备启动…');
            await G.ModLaunch.start(code,revision,{codeKey:plan.codeKey,packages:plan.plan.packages});
        }else panel.close();
    }
    el('#mcSave').onclick=()=>perform('正在保存组合…',()=>save(false));
    el('#mcStart').onclick=()=>perform('正在核对资源和入口…',()=>save(true));
    function apply(st:{modSnapshot?:unknown[]}) {
        let theme:ModRules = {};
        try {
            if (st?.modSnapshot?.length) theme = M.pick(M.restore(st.modSnapshot),'ui');
        } catch {
            theme = {};
        }
        if (typeof document === 'undefined') return;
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
        return (st:{a:Record<string,string>;modSnapshot?:readonly ModItem[];codeMount?:Binding}) => {
            if(receiptError)throw receiptError;
            if(running)st.codeMount=structuredClone(running);
            else delete st.codeMount;
            if (applied.has(st.a)) return;
            if (!saved.length) {delete st.modSnapshot;applied.add(st.a);return;}
            selected ??= hostConfirm((running?'使用当前声明式预设？取消仅关闭预设，已运行代码仍会绑定到新世界。':'使用当前声明式组合创建世界？取消将使用原版。')+'\n'+saved.map(key).join('\n'));
            if (!selected) {delete st.modSnapshot;applied.add(st.a);return;}
            try{
                checkDomains(saved,runningCode);
                const presets=M.presets(compile(saved),G.Config.Q);
                st.modSnapshot=structuredClone(saved);
                Object.assign(st.a,presets);
                applied.add(st.a);
            }catch(e){selected=undefined;throw e;}
        };
    }
    G.NativeMods={ready,apply,open:button.onclick,selection,binding,assertWorld,switchWorld,consumeWorld,exportWorldProfile,requiresWorldBoot};
})(globalThis);
