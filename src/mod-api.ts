// Mod package format v2 (logic packages) and the shared, machine-readable capability registry.
// Schema 1 packages remain handled exclusively by ModManifest. No package code runs in this file.
(function (G: typeof globalThis) {
    'use strict';
    type ModRules = Record<string, string>;
    type Hook = {key:string;mode:'before'|'replace'|'after';code:(string|number)[]};
    type DeclaredPackage = {
        hooks?:readonly Hook[];
        framework?:number;
        workerOverlay?:string;
        schema?: number; id: string; name: string; version: string; gameVersions: readonly string[];
        requires: ModRules; conflicts: readonly string[]; loadAfter: readonly string[]; rules: ModRules;
        periods?: readonly unknown[]; libraries?: readonly unknown[]; regions?: readonly unknown[]; system?: readonly unknown[]; scope?: string;
        author?: string; description?: string; license?: string; homepage?: string;
        apiVersion?: string; logic?: readonly LogicModule[];
        [key: string]: unknown;
    };
    const M = (G as typeof globalThis & {
        ModManifest: {
            programs(raw:unknown):unknown[];
            validate(input: unknown): DeclaredPackage;
            analyze(items: unknown, game: string): { rules: ModRules; overrides: readonly unknown[]; periods: readonly unknown[]; content: readonly unknown[]; regions: readonly unknown[]; cells: boolean };
            plan(items: unknown): { rules: ModRules; overrides: readonly unknown[]; periods: readonly unknown[]; content: readonly unknown[]; regions: readonly unknown[]; cells: boolean };
            unpack(bytes: Uint8Array): Promise<DeclaredPackage>;
            SCHEMA: Record<string, { scope: string; type: string; label: string; validate: (v: string) => boolean }>;
            describe(key: string): { scope: string; type: string; label: string } | undefined;
            equivalent(a: unknown, b: unknown): boolean;
        };
    }).ModManifest;

    const HOST_API = '1.0.0';
    const ABI = 1;
    const PACKAGE_SCHEMA = 2;
    const STATE_SCHEMA = 1;
    const MAX_MODULES = 8;
    const MAX_MODULE_BYTES = 262144;
    const MAX_ARCHIVE_BYTES = 2 * 1024 * 1024;
    const MAX_TOTAL_BYTES = 1024 * 1024;
    const PERMISSIONS = ['read', 'write', 'register', 'render', 'interact', 'persist', 'advance'] as const;
    type Permission = typeof PERMISSIONS[number];
    const PHASES = ['world.beforeCreate', 'world.afterCreate', 'human.afterCreate', 'history.afterSolve', 'world.edit', 'world.export', 'world.unload', 'tick', 'event.handle', 'state.migrate'] as const;
    type Phase = typeof PHASES[number];
    type LogicModule = Readonly<{ id: string; file: string; sha256: string; bytes: number; permissions: readonly Permission[]; phases: readonly Phase[]; stateSchema: number; apiVersion: string; abi: number }>;
    type Package2 = Readonly<DeclaredPackage & {
        schema: 2; id: string; name: string; version: string; apiVersion: string; gameVersions: readonly string[];
        requires: ModRules; conflicts: readonly string[]; loadAfter: readonly string[]; rules: ModRules;
        periods?: readonly unknown[]; libraries?: readonly unknown[]; regions?: readonly unknown[]; system?: readonly unknown[]; scope?: string;
        author?: string; description?: string; license?: string; homepage?: string; logic: readonly LogicModule[];
    }>;
    type VersionedPackage = DeclaredPackage;
    type Capability = Readonly<{
        id: string; kind: string; input: string; output: string; unit: string; range: string; permission: Permission;
        lifecycle: readonly Phase[]; cost: string; conflict: string; dependsOn: readonly string[]; since: string; notes: string;
    }>;

    const json = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
    function check(ok: unknown, message: string): asserts ok {
        if (!ok) throw new Error(message);
    }
    function stable(value: unknown): string {
        if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
        if (json(value)) {
            return '{' + Object.keys(value).sort().filter((k) => value[k] !== undefined)
                .map((k) => JSON.stringify(k) + ':' + stable(value[k])).join(',') + '}';
        }
        return JSON.stringify(value === undefined ? null : value);
    }
    function digestBytes(value: unknown): string {
        const text = typeof value === 'string' ? value : stable(value);
        let a = 2166136261, b = 2246822519;
        for (let i = 0; i < text.length; i++) {
            const n = text.charCodeAt(i);
            a = Math.imul(a ^ n, 16777619);
            b = Math.imul(b ^ n, 16777619);
        }
        return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
    }
    async function sha256(bytes: Uint8Array | string): Promise<string> {
        const data = typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes;
        const subtle = (G as typeof globalThis & { crypto?: { subtle?: { digest(alg: string, data: ArrayBufferView): Promise<ArrayBuffer> } } }).crypto?.subtle;
        check(subtle, '当前环境缺少 SHA-256 能力');
        const copy = new Uint8Array(data.byteLength);
        copy.set(data);
        const hash = await subtle.digest('SHA-256', copy);
        return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
    }
    const idPattern = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;
    const filePattern = /^logic\/[a-z0-9][a-z0-9-]{0,31}\.wasm$/;
    const gameVersion = /^\d{1,9}(?:\.\d{1,9}){2,3}$/;
    const hex64 = /^[a-f0-9]{64}$/;
    const fields2 = new Set(['schema', 'id', 'name', 'version', 'apiVersion', 'gameVersions', 'requires', 'loadAfter', 'conflicts', 'rules',
        'periods', 'libraries', 'regions', 'system', 'scope', 'author', 'description', 'license', 'homepage', 'logic','framework','hooks','workerOverlay']);
    const declarativeKeys = ['id', 'name', 'version', 'rules', 'gameVersions', 'requires', 'loadAfter', 'conflicts', 'system', 'scope', 'regions',
        'libraries', 'periods', 'author', 'description', 'license', 'homepage'];

    function validateLogic(raw: unknown, context: string): readonly LogicModule[] {
        check(Array.isArray(raw), context + ' logic 必须为数组');
        check(raw.length <= MAX_MODULES, context + ' 逻辑模块超过 ' + MAX_MODULES + ' 个');
        const ids = new Set<string>(), files = new Set<string>();
        const result: LogicModule[] = [];
        for (const entry of raw) {
            check(json(entry), context + ' 逻辑模块声明无效');
            const allowed = ['id', 'file', 'sha256', 'bytes', 'permissions', 'phases', 'stateSchema', 'apiVersion', 'abi'];
            for (const key of Object.keys(entry)) check(allowed.includes(key), context + ' 未知逻辑模块字段 ' + key);
            const { id, file, sha256: hash, bytes, permissions, phases, stateSchema, apiVersion, abi } = entry;
            check(typeof id === 'string' && idPattern.test(id) && id.length <= 32 && !ids.has(id), context + ' 逻辑模块 ID 无效或重复');
            check(typeof file === 'string' && filePattern.test(file) && !files.has(file), context + ' 逻辑模块文件路径无效或重复');
            check(typeof hash === 'string' && hex64.test(hash), context + ' 逻辑模块摘要需为 64 位小写十六进制');
            check(typeof bytes === 'number' && Number.isInteger(bytes) && bytes >= 1 && bytes <= MAX_MODULE_BYTES, context + ' 逻辑模块大小超限');
            check(Array.isArray(permissions) && permissions.length <= PERMISSIONS.length && permissions.every((p) => typeof p === 'string' && (PERMISSIONS as readonly string[]).includes(p)) && new Set(permissions).size === permissions.length, context + ' 权限清单无效');
            check(Array.isArray(phases) && phases.length > 0 && phases.length <= PHASES.length && phases.every((p) => typeof p === 'string' && (PHASES as readonly string[]).includes(p)) && new Set(phases).size === phases.length, context + ' 阶段清单无效');
            check(apiVersion === HOST_API, context + ' 需要宿主 API ' + HOST_API);
            check(abi === ABI, context + ' 需要模块 ABI ' + ABI);
            check(typeof stateSchema === 'number' && Number.isInteger(stateSchema) && stateSchema >= 1 && stateSchema <= 1000, context + ' 状态版本无效');
            ids.add(id); files.add(file);
            result.push(Object.freeze({ id, file, sha256: hash, bytes, permissions: Object.freeze(permissions.slice() as Permission[]), phases: Object.freeze(phases.slice() as Phase[]), stateSchema, apiVersion, abi }));
        }
        return Object.freeze(result);
    }

    function validate2(input: unknown): Package2 {
        check(json(input), '模组清单须为对象');
        check(input['schema'] === PACKAGE_SCHEMA, '仅支持 schema 2 逻辑包');
        const packageId = typeof input['id'] === 'string' ? input['id'] : '?';
        for (const key of Object.keys(input)) check(fields2.has(key), '不支持的模组字段 ' + key + '，请检查拼写或升级游戏客户端');
        const projection: Record<string, unknown> = { schema: 1 };
        for (const key of declarativeKeys) if (input[key] !== undefined) projection[key] = input[key];
        const declarative = M.validate(projection);
        const apiVersion = input['apiVersion'];
        if (apiVersion !== HOST_API) throw new Error(packageId + ' 需要宿主 API ' + HOST_API);
        const logic = validateLogic(input['logic'] === undefined ? [] : input['logic'], packageId);
        const workerOverlay=input['workerOverlay'];
        if(workerOverlay!==undefined)check(typeof workerOverlay==='string'&&/^[0-9a-f]{64}$/.test(workerOverlay),'无效的推演模块摘要');
        const hooks: Hook[] = [];
        if(input['framework']!==undefined || input['hooks']!==undefined){
            check(input['framework']===1 && Array.isArray(input['hooks']) && input['hooks'].length>0 && input['hooks'].length<=48, '仅支持扩展框架 1 和 1–48 个挂钩');
            for(const h of input['hooks']){
                check(json(h)&&Object.keys(h).every(k=>['key','mode','code'].includes(k))&&typeof h['key']==='string'&&
                    (h['mode']==='before'||h['mode']==='after'||h['mode']==='replace')&&Array.isArray(h['code']),'挂钩格式错误');
                const code=h['code'].slice();
                hooks.push({key:h['key'],mode:h['mode'],code});
            }
            M.programs(hooks.map(h=>({...h,owner:declarative.id+'@'+declarative.version+'#hooks'})));
        }
        const rulesFilled = json(input['rules']) && Object.keys(input['rules']).length > 0;
        check(workerOverlay!==undefined || hooks.length>0 || logic.length > 0 || rulesFilled || input['libraries'] !== undefined || input['periods'] !== undefined || input['regions'] !== undefined || input['system'] !== undefined,
            packageId + ' 逻辑包需要至少一项声明或逻辑模块');
        return Object.freeze({ ...declarative, schema: PACKAGE_SCHEMA, apiVersion, logic, ...(workerOverlay?{workerOverlay}:{}), ...(hooks.length?{framework:1,hooks}: {}) });
    }
    function validate(input: unknown): VersionedPackage {
        if (json(input) && input['schema'] === PACKAGE_SCHEMA) return validate2(input);
        return M.validate(input);
    }
    function schemaOf(value: VersionedPackage): 1 | 2 {
        return value.schema === 2 ? 2 : 1;
    }
    function projectionOf(m: VersionedPackage): Record<string, unknown> {
        if (schemaOf(m) === 1) return m;
        const out: Record<string, unknown> = { schema: 1 };
        for (const key of declarativeKeys) {
            const v = m[key];
            if (v !== undefined) out[key] = v;
        }
        return out;
    }
    // Project mixed packages (including schema 2) into schema-1 shape for evaluators that only understand declarations.
    function evaluatePackages(items: unknown): readonly unknown[] {
        check(Array.isArray(items), '模组列表无效');
        return Object.freeze(items.filter(json).map((m) => {
            if (m['schema'] !== PACKAGE_SCHEMA) return m;
            const out: Record<string, unknown> = { schema: 1 };
            for (const key of declarativeKeys) if (m[key] !== undefined) out[key] = m[key];
            return out;
        }));
    }
    function resolve(items: unknown, game: string | null): readonly VersionedPackage[] {
        check(game === null || (typeof game === 'string' && gameVersion.test(game)), '游戏版本格式错误');
        check(Array.isArray(items) && items.length <= 256, '组合最多允许 256 个模组');
        const byId = new Map<string, VersionedPackage>(), pending = new Map<string, Set<string>>(), result: VersionedPackage[] = [];
        for (const raw of items) {
            const m = validate(raw);
            const id = m.id;
            check(!byId.has(id), '组合中存在重复模组 ' + id);
            const versions = m.gameVersions;
            if (game !== null) check(versions.some((v) => v.endsWith('*') ? game.startsWith(v.slice(0, -1)) : game === v), id + ' 不支持游戏版本 ' + game);
            byId.set(id, m);
        }
        for (const m of byId.values()) {
            const rec = m;
            const conflicts = rec.conflicts;
            for (const other of conflicts) check(!byId.has(other), rec.id + ' 与 ' + other + ' 互斥');
            const requires = rec.requires;
            for (const [dep, wanted] of Object.entries(requires)) {
                const found = byId.get(dep);
                check(found, rec.id + ' 缺少依赖 ' + dep + ' ' + wanted);
                check(wanted === '*' || wanted === found.version, rec.id + ' 需要 ' + dep + ' ' + wanted + '，当前为 ' + found.version);
            }
            const loadAfter = rec.loadAfter;
            pending.set(rec.id, new Set([...Object.keys(requires), ...loadAfter.filter((k) => byId.has(k))]));
        }
        while (pending.size) {
            let next: string | undefined;
            for (const [key, deps] of pending) if (!deps.size) { next = key; break; }
            if (next === undefined) {
                const path: string[] = [];
                let key = pending.keys().next().value as string;
                while (!path.includes(key)) { path.push(key); key = pending.get(key)!.values().next().value as string; }
                throw new Error('循环依赖 ' + path.slice(path.indexOf(key)).concat(key).join(' → '));
            }
            result.push(byId.get(next)!);
            pending.delete(next);
            for (const deps of pending.values()) deps.delete(next);
        }
        return Object.freeze(result);
    }
    const EXECUTION_ABI = 1;
    // Keep the lock independent of mutable module state. The latter is already in the world key.
    async function lockFor(items:unknown) {
        if(items===undefined || (Array.isArray(items)&&!items.length))return undefined;
        const ordered=resolve(items,null);
        if(!ordered.some(m=>m.framework||m.workerOverlay||m.logic?.length))return undefined;
        const settings={resolver:1,channels:1,execution:EXECUTION_ABI,api:HOST_API};
        const order=ordered.map(m=>m.id+'@'+m.version);
        const resolved=analyze(ordered,null);
        const hash=await sha256(stable({settings,ordered,rules:resolved.rules,hooks:'hooks' in resolved?resolved.hooks:[]}));
        return {...settings,order,hash};
    }
    async function prepareWorld(st: {modSnapshot?:unknown;modLock?:unknown}) {
        const overlay=workerFor(st.modSnapshot);
        const lock=await lockFor(st.modSnapshot);
        if(st.modLock!==undefined)check(lock&&stable(st.modLock)===stable(lock),'扩展顺序、内容或执行契约与存档不一致，请恢复原组合或使用兼容版本');
        if(overlay){
            const files=(G as typeof globalThis & {InstalledModFiles?:unknown}).InstalledModFiles;
            check(Array.isArray(files)&&files.length>0&&files.length<=128,'独立构建缺少文件摘要表');
            const read=async(name:string,hash:string)=>{
                const response=await fetch('core/'+name,{cache:'no-store',redirect:'error'});
                check(response.ok,'本地推演模块丢失 '+name);
                const bytes=new Uint8Array(await response.arrayBuffer());
                check(await sha256(bytes)===hash,'本地推演模块摘要不符 '+name);
            };
            await read('worker-'+overlay+'.js',overlay);
            for(const hash of files){
                check(typeof hash==='string'&&/^[0-9a-f]{64}$/.test(hash),'模块摘要错误');
                await read('extension-'+hash+'.js',hash);
            }
        }
        // Old logic-only worlds keep their original identity when opened.
        const packages=st.modSnapshot;
        if(lock && Array.isArray(packages)&&packages.some(m=>m.framework||m.workerOverlay)) st.modLock=lock;
        return overlay;
    }
    function workerFor(items: unknown):string {
        if(items===undefined)return '';
        check(Array.isArray(items),'无效的模组列表');
        const chosen=items.filter(json).filter(m=>m['workerOverlay']!==undefined);
        check(chosen.length<=1,'完整推演模块冲突，请仅保留一个版本，或先生成合并包');
        if(!chosen.length)return '';
        const key=chosen[0]['workerOverlay'];
        const installed=(G as typeof globalThis & { InstalledModWorker?:string }).InstalledModWorker;
        check(typeof key==='string' && /^[0-9a-f]{64}$/.test(key) && key===installed,
            '此组合需要匹配的本地推演模块，请使用作者提供的可信独立构建');
        return key;
    }
    function analyze(items: unknown, game: string | null) {
        const ordered = resolve(items, game);
        if (!ordered.length) {
            return Object.freeze({ rules: Object.freeze({}) as ModRules, overrides: Object.freeze([]), periods: Object.freeze([]), content: Object.freeze([]), regions: Object.freeze([]), cells: false, modules: Object.freeze([]) });
        }
        if(game!==null)workerFor(ordered);
        if(ordered.some(m=>m.framework||m.workerOverlay))
            check(JSON.stringify(ordered).length<=262144,'扩展组合快照超过容量限制');
        const projected = ordered.map(projectionOf);
        const base = game === null ? M.plan(projected) : M.analyze(projected, game);
        const modules = Object.freeze(ordered.flatMap((m) => {
            if (m.schema !== 2 || !m.logic) return [];
            return m.logic.map((lg) => Object.freeze({ ...lg, modId: m.id, modVersion: m.version }));
        }));
        const hooks=ordered.flatMap(m=>(m.hooks??[]).map(h=>({...h,owner:m.id+'@'+m.version+'#hooks'})));
        const replacements=new Map<string,string>();
        for(const h of hooks)if(h.mode==='replace'){
            const old=replacements.get(h.key);
            check(!old,'计算点 '+h.key+' 替换冲突 '+old+' 与 '+h.owner+'，请禁用其中一个替换或改用 after');
            replacements.set(h.key,h.owner);
        }
        if(hooks.length)M.programs(hooks);
        return Object.freeze({ ...base, modules, ...(hooks.length?{hooks}: {}) });
    }

    // ---------- capability registry ----------
    const capabilities = (): readonly Capability[] => {
        const list: Capability[] = [
            { id:'write.program',kind:'write',input:'{op:"set"|"remove",target:"program",key,code?}',output:'modRuntime.programs → 生成或历史计算',unit:'目标字段单位',range:'每条 48 指令，栈深 12，合计 48 条',permission:'write',lifecycle:['world.edit','tick','world.afterCreate','history.afterSolve'],cost:'按目标调用次数 × 指令数',conflict:'同一目标仅允许一个模块持有',dependsOn:[],since:'1.0.0',notes:'ModManifest.programKeys 和 programInputs(key) 查询局部目标及参数，数值规则也可作为目标；保存后重算。'},
            { id: 'read.world', kind: 'read', input: '{scopes:["meta","stats","cities","countries","rules"]}', output: 'bounded read-only snapshot', unit: '无', range: '需 read 授权；城市与国家各最多 48 条；最近事件最多 64 条', permission: 'read', lifecycle: ['world.beforeCreate', 'world.afterCreate', 'human.afterCreate', 'history.afterSolve', 'world.edit', 'world.export', 'world.unload', 'tick'], cost: '完整输入 ≤ 1 MiB，共享投影按剩余预算裁剪', conflict: '只读无冲突', dependsOn: [], since: '1.0.0', notes: '投影由宿主裁剪，不含整份世界对象、DOM 或网络能力' },
            { id: 'write.rules', kind: 'write', input: '{key:规则ID,value:十进制字符串}', output: 'state.modRuntime.rules', unit: '由规则定义', range: '由 ModManifest.SCHEMA 逐项校验', permission: 'write', lifecycle: ['world.beforeCreate', 'world.edit', 'tick'], cost: '每事务 ≤ 64 条', conflict: '同事务同键独占，后到写入需新修订号', dependsOn: ['read.world'], since: '1.0.0', notes: '进入 Config.toCfg，被气候/人文/历史算法真实消费' },
            { id: 'write.state', kind: 'persist', input: 'JSON 对象', output: 'state.modRuntime.modules[模块键].state', unit: '无', range: '≤ 16 KiB/模块，禁止原型键', permission: 'persist', lifecycle: ['world.beforeCreate', 'world.afterCreate', 'world.edit', 'world.export', 'tick'], cost: '≤ 16 KiB', conflict: '按模块命名空间隔离，串行提交', dependsOn: ['read.world'], since: '1.0.0', notes: '随世界保存，不携带授权' },
            { id: 'write.entity', kind: 'write', input: '{collection:名称,id:稳定ID,value?:JSON}', output: 'state.modRuntime.modules[模块键].entities[collection][id]', unit: '无', range: '每包 ≤ 256 实体，每个 ≤ 2 KiB', permission: 'write', lifecycle: ['world.afterCreate', 'world.edit', 'tick'], cost: '≤ 256 次操作/事务', conflict: '同集合同 ID 独占', dependsOn: ['read.world'], since: '1.0.0', notes: '自定义系统的命名空间实体，宿主不内置专有分支' },
            { id: 'write.terrain', kind: 'write', input: '{op:"set"|"remove",target:"terrain",id,patch?:{x,y,radius,delta}}', output: 'state.modRuntime.terrainPatches -> cfg.terrainPatches', unit: '网格坐标（x 环绕、y 行）/格 / 米', range: '每补丁半径 1–64 格，delta ±3000 米，合计 ≤ 32 条且无重复位置；仅适用于程序生成地形（拒绝地球参考底图、上传地图、创作底稿）', permission: 'write', lifecycle: ['world.beforeCreate', 'world.edit'], cost: '每条最多扫描 (2r+1)² 格', conflict: '同模块同 id 覆盖，跨模块位置+半径重复拒绝', dependsOn: ['read.world'], since: '1.0.0', notes: '修改真实高程；下接海岸判据与气候/水文重算，不改变湖盆种子' },
            { id: 'write.registry', kind: 'write', input: '{op:"set"|"create"|"remove",target:"registry",collection,id,value?:JSON对象}', output: 'state.modRuntime.registries[modId][collection][id]', unit: '无', range: '集合 1–32 字符、id 1–64 字符、单值 ≤2 KiB JSON 对象、合计 ≤256 条', permission: 'register', lifecycle: ['world.afterCreate', 'world.edit', 'tick'], cost: '每事务 ≤64 条', conflict: '同模块同集合同 id 独占；create 冲突；remove 缺失报 MISSING_REGISTRY', dependsOn: ['read.world'], since: '1.0.0', notes: '公共只读注册表，随 snapshot.registries（≤32 KiB）向其他 Mod 共享自定义定义' },
            { id: 'write.modifier', kind: 'write', input: '{op:"set"|"remove",target:"modifier",id,key,mode,value,scope?,scopeId?,fromYear?,untilYear?}', output: 'state.modRuntime.modifiers → cfg.modifiers；world 作用域叠加到数值 cfg 字段；city/country/province 作用域经 CityInput.applyCityModifiers 修改城镇尺度', unit: '对应规则值单位', range: 'mode=add/multiply/set/min/max；value 有限数且 |v|≤1e9；world 可用任意数值规则键；country/province/city 仅允许 town.density/blockLength/blockDepth/storeys/coverage/lotFront；合计 ≤128 条；年份 −100000..1000000', permission: 'write', lifecycle: ['world.edit', 'tick', 'human.afterCreate', 'history.afterSolve', 'world.afterCreate'], cost: '每条一次算术/极值运算', conflict: '同模块同 id 覆盖，跨模块同 id 独立；缺失 remove 报 MISSING_MODIFIER', dependsOn: ['read.world'], since: '1.0.0', notes: 'world：Config.toCfg 在显式运行时规则之后按序叠加，并按 endYear 过滤年份窗口；city：CityInput.buildAt 按 scopeId=城名，country：按 scopeId=国名，province：按 c.prov/c.province 查 Cv.provinces[].name 作为 scopeId，与查询年份对上述六项 town 尺度在同一输入上按声明顺序应用；非 world 作用域写入其他键在提交时以 BAD_INTENT 拒绝（不保存无消费点的假修正器）；这些作用域在历史政体/经济/魔法/外交求解器中的消费点尚未接入' },
            { id: 'write.event', kind: 'write', input: '{op:"emit",target:"event",type,subject?,message?,year?,data?}', output: 'state.modRuntime.events（最近 128 条环形日志）与 snapshot.events（最近 64 条）', unit: '无', range: 'type ^[a-z][a-z0-9._-]{0,47}$；subject ≤96；message ≤200；year 整数 −100000..1000000；data ≤2 KiB JSON 对象', permission: 'write', lifecycle: ['world.edit', 'tick', 'human.afterCreate', 'history.afterSolve', 'world.afterCreate', 'world.export', 'event.handle'], cost: '每次 emit 追加一条；提交后向订阅模块派发（每次级联 ≤64 次投递）', conflict: '仅追加不修改；超过 128 条丢弃最旧；不可撤回（可用备份回滚）', dependsOn: ['read.world'], since: '1.0.0', notes: '公开事件日志，适用于历史/外交/经济/魔法等自建系统的公开时间线；提交后自动派发给声明 event.handle 且订阅匹配的模块，其他模块也可在自身运行时读取 snapshot.events 主动响应' },
            { id: 'subscribe.events', kind: 'interact', input: '输出字段 subscriptions:[事件类型|"*"]（≤16 个，去重）', output: '宿主在事件提交后以 phase:"event.handle"、输入 event:{id,modId,type,at,year?,subject?,message?,data?} 自动调用订阅模块', unit: '无', range: '每次级联最多 64 次投递；type 同事件规则；模块需声明 read 权限与 event.handle 阶段并已授予 read', permission: 'read', lifecycle: ['event.handle'], cost: '每次投递一次受限运行（串行、事务提交）', conflict: '订阅列表随模块状态覆盖；缺包/摘要不符/未声明阶段/未授权记失败；仅同事务新提交事件参与派发', dependsOn: ['write.event'], since: '1.0.0', notes: '事件处理器可继续 emit，派发器按队列继续投递并在 64 次投递上限处截断丢弃剩余队列；处理器失败只回滚该处理器本次提交，不影响发布者与其他订阅者' },
            { id: 'register.library', kind: 'register', input: 'culture/religion/species 资料条目', output: 'state.modRuntime.libraries', unit: '无', range: '按人文资料规则，组合 ≤ 128', permission: 'register', lifecycle: ['world.beforeCreate', 'world.edit'], cost: '每包 ≤ 32', conflict: '同 kind+id 唯一', dependsOn: ['read.world'], since: '1.0.0', notes: '合并进 Config.toCfg 的实际资料候选库' },
            { id: 'register.period', kind: 'register', input: '{from,until,target,value,label}', output: 'state.modRuntime.periods', unit: '年/倍率', range: '目标 history.birthRate/culture.assimilation/religion.spread，区间不重叠', permission: 'register', lifecycle: ['world.beforeCreate', 'world.edit'], cost: '每包 ≤ 32', conflict: '同目标区间不可重叠', dependsOn: ['read.world'], since: '1.0.0', notes: '写入 cfg.historyPeriods，不延长推演' },
            { id: 'register.region', kind: 'register', input: '{target,field,low,high,factor,offset}', output: 'state.modRuntime.regions', unit: '归一化/倍率', range: 'factor 0–4，|offset| ≤ 1', permission: 'register', lifecycle: ['world.beforeCreate', 'world.edit'], cost: '每包 ≤ 16', conflict: '组合 ≤ 24 条，有序执行', dependsOn: ['read.world'], since: '1.0.0', notes: '写入 cfg.regionRules，参与人文潜力计算' },
            { id: 'register.metric', kind: 'register', input: '{scope,system:[{key,label,op,a,b}]}', output: 'state.modRuntime.metrics', unit: '作者定义', range: '1–32 行，只读表达式', permission: 'register', lifecycle: ['world.beforeCreate', 'world.edit'], cost: '每包 ≤ 32 行', conflict: '按模块键命名空间隔离', dependsOn: ['read.world'], since: '1.0.0', notes: '派生指标与地图叠加，不写回世界' },
            { id: 'render.panel', kind: 'render', input: '{title,rows:[{label,value}],actions?,fields?,table?:{columns,rows},notice?}', output: '宿主渲染的受控面板（纯文本行/字段/表格/提示）', unit: '无', range: '≤16 行、≤8 动作、≤8 字段、表格 ≤8列×64行、notice ≤300 字符', permission: 'render', lifecycle: ['world.afterCreate', 'world.edit', 'tick'], cost: '≤ 8 KiB', conflict: '每模块一个面板', dependsOn: [], since: '1.0.0', notes: '宿主用原生控件与 textContent 渲染，不含 HTML/CSS/脚本' },
            { id: 'interact.action', kind: 'interact', input: 'panel 声明的 actionId + 其 fields 声明范围内的 inputs', output: '同一次 run 的 intents/state/panel', unit: '无', range: '≤ 8 个声明动作；inputs 仅限已提交面板字段', permission: 'interact', lifecycle: ['world.afterCreate', 'world.edit', 'tick'], cost: '一次模块调用', conflict: '串行，每动作新任务号', dependsOn: ['render.panel'], since: '1.0.0', notes: '未声明动作 UNDECLARED_ACTION；未声明/类型不符输入 INVALID_INPUT' },
            { id: 'advance.tick', kind: 'advance', input: '显式 tick 序号 + 独立随机种子', output: '模块状态与意图', unit: '模块定义', range: '只能由用户显式触发，一次 +1', permission: 'advance', lifecycle: ['tick'], cost: '一次模块调用', conflict: '旧 tick 任务号被拒绝', dependsOn: ['write.state'], since: '1.0.0', notes: '独立系统时间模拟；不代表原版历史续演' },
        ];
        const rules: Capability[] = Object.keys(M.SCHEMA).filter((key) => key !== 'preset.*').map((key) => {
            const spec = M.SCHEMA[key];
            return Object.freeze({
                id: 'rule.' + key, kind: 'declarative-rule', input: 'String', output: 'cfg.' + key, unit: spec.type === 'number' ? '作者单位（规则范围）' : '枚举/颜色/位图',
                range: '由注册表 ' + key + ' 校验器约束', permission: 'write' as Permission, lifecycle: Object.freeze(['world.beforeCreate', 'world.edit'] as Phase[]),
                cost: '写入 1 项规则', conflict: '同键独占，仅声明 loadAfter/requires 可覆盖', dependsOn: Object.freeze(['read.world']), since: HOST_API,
                notes: spec.label + ' / scope ' + spec.scope,
            });
        }).map((c) => Object.freeze(c));
        return Object.freeze([...list.map((c) => Object.freeze(c)), ...rules]);
    };

    // ---------- ZIP v2 ----------
    type ZipEntry = { name: string; method: number; flags: number; crc: number; packed: number; size: number; off: number; start: number };
    function zipEntries(bytes: Uint8Array, limit: number): ZipEntry[] {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
        const u16 = (i: number) => view.getUint16(i, true), u32 = (i: number) => view.getUint32(i, true);
        const end = bytes.length - 22;
        check(end >= 85 && u32(end) === 0x06054b50 && !u32(end + 4) && !u16(end + 20), 'ZIP 目录错误');
        const count = u16(end + 10), directory = u32(end + 16);
        check(count && count <= limit && count !== 0xffff && count === u16(end + 8) && directory + u32(end + 12) === end, 'ZIP 项数或长度错误');
        const entries: ZipEntry[] = [];
        let c = directory, names = new Set<string>();
        for (let i = 0; i < count; i++) {
            check(c + 46 <= end && u32(c) === 0x02014b50 && !u16(c + 34), '无效的 ZIP 文件目录');
            const off = u32(c + 42), len = u16(c + 28), size = u32(c + 24), packed = u32(c + 20);
            check(size !== 0xffffffff && packed !== 0xffffffff && off !== 0xffffffff && len <= 128, 'ZIP64 不受支持');
            const next = c + 46 + len + u16(c + 30) + u16(c + 32);
            check(next <= end && off + 30 <= directory && u32(off) === 0x04034b50, 'ZIP 文件头错误');
            const name = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(c + 46, c + 46 + len));
            check(!names.has(name), 'ZIP 文件名重复 ' + name);
            names.add(name);
            const flags = u16(c + 8), method = u16(c + 10), start = off + 30 + len + u16(off + 28);
            check(len === u16(off + 26) && name === new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(off + 30, off + 30 + len)), 'ZIP 根目录文件名无效或重复');
            check(start + packed <= directory && !(flags & ~2054) && flags === u16(off + 6) && [0, 8].includes(method) && method === u16(off + 8)
                && size === u32(off + 22) && packed === u32(off + 18) && u32(off + 14) === u32(c + 16), '不支持的 ZIP 或容量超限');
            entries.push({ name, method, flags, crc: u32(c + 16), packed, size, off, start });
            c = next;
        }
        check(c === end, 'ZIP 长度错误');
        const ranges = entries.map((e) => [e.off, e.start + e.packed]).sort((a, b) => a[0] - b[0]);
        check(ranges.every((r, i) => r[0] === (i ? ranges[i - 1][1] : 0)) && ranges[ranges.length - 1][1] === directory, 'ZIP 区间异常');
        return entries;
    }
    async function readEntry(bytes: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
        let data = bytes.subarray(entry.start, entry.start + entry.packed);
        if (entry.method === 8) {
            const stream = new Blob([new Uint8Array(data)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
            const reader = stream.getReader();
            const out = new Uint8Array(entry.size);
            let n = 0;
            for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                if (n + value.length > entry.size) { await reader.cancel(); throw Error('解压超限'); }
                out.set(value, n); n += value.length;
            }
            check(n === entry.size, 'ZIP 长度错误');
            data = out;
        } else {
            check(entry.packed === entry.size, 'ZIP 长度错误');
        }
        check(data.length === entry.size, 'ZIP 长度错误');
        let crc = -1;
        for (const b of data) { crc ^= b; for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
        check((~crc >>> 0) === entry.crc, 'ZIP 校验失败');
        return data;
    }
    const blobs = new WeakMap<object, ReadonlyMap<string, Uint8Array>>();
    function moduleBytes(pkg: unknown, moduleId: string): Uint8Array | undefined {
        check(json(pkg), '缺少逻辑包');
        return blobs.get(pkg)?.get(moduleId);
    }
    async function unpackWithFiles(bytes: Uint8Array): Promise<{ mod: VersionedPackage; files: ReadonlyMap<string, Uint8Array> }> {
        check(bytes.length > 0, '模组包为空');
        check(bytes.length <= MAX_ARCHIVE_BYTES, '模组包超过 2 MiB');
        if (bytes[0] !== 80) {
            let raw: unknown;
            try { raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '')); } catch { throw Error('无法读取模组清单'); }
            const mod = validate(raw);
            return { mod, files: new Map() };
        }
        check(bytes[1] === 75, 'ZIP 文件头错误');
        const entries = zipEntries(bytes, 33);
        const manifestEntry = entries.find((e) => e.name === 'mod.json');
        check(manifestEntry, 'ZIP 缺少 mod.json');
        check(manifestEntry.size<=65536,'mod.json 超过 64 KiB');
        let manifestRaw: unknown;
        try { manifestRaw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readEntry(bytes, manifestEntry))); } catch { throw Error('无法读取模组清单'); }
        if (json(manifestRaw) && manifestRaw['schema'] !== 2) {
            return { mod: await M.unpack(bytes), files: new Map() };
        }
        // Resolve package-local resources before storage. Snapshots carry their normalized content.
        const resources=new Set<string>();
        let expanded=0;
        if(json(manifestRaw) && manifestRaw['resources']!==undefined){
            const refs=manifestRaw['resources'];
            check(Array.isArray(refs)&&refs.length>0&&refs.length<=24,'resources 需包含 1–24 个文件');
            for(const path of refs){
                check(typeof path==='string'&&/^(hooks|rules|regions|periods|libraries)\/[a-z][a-z0-9-]{0,47}\.json$/.test(path)&&!resources.has(path),'资源路径无效或重复 '+String(path));
                resources.add(path);
                const entry=entries.find(e=>e.name===path);
                check(entry && entry.size<=65536,'资源缺失或超过 64 KiB '+path);
                expanded+=entry.size;
                check(expanded<=262144,'数据资源总量超过 256 KiB');
                const role=path.split('/')[0];
                const data:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await readEntry(bytes,entry)));
                const previous=manifestRaw[role];
                if(role==='rules'){
                    check(json(data)&&(previous===undefined||json(previous)),'规则文件格式错误');
                    for(const key of Object.keys(data))check(!(previous&&Object.hasOwn(previous,key)),'规则重复 '+key);
                    manifestRaw[role]={...previous,...data};
                }else{
                    check(Array.isArray(data)&&(previous===undefined||Array.isArray(previous)),'资源文件需要数组 '+path);
                    manifestRaw[role]=[...(previous??[]),...data];
                }
            }
            delete manifestRaw['resources'];
        }
        const mod = validate2(manifestRaw);
        const files = new Map<string, Uint8Array>();
        const declared = new Set(mod.logic.map((m) => m.file));
        let total = 0;
        for (const entry of entries) {
            if (entry.name === 'mod.json'||resources.has(entry.name)) continue;
            check(declared.has(entry.name), 'ZIP 含未声明的文件 ' + entry.name);
            check(entry.size <= MAX_MODULE_BYTES, '逻辑模块超过 256 KiB');
            total += entry.size;
            check(total + expanded <= MAX_TOTAL_BYTES, '解压总量超过 1 MiB');
            const data = await readEntry(bytes, entry);
            files.set(entry.name, data);
        }
        for (const lg of mod.logic) {
            const data = files.get(lg.file);
            check(data && data.length === lg.bytes, mod.id + ' 逻辑模块长度与声明不符 ' + lg.file);
            check(await sha256(data) === lg.sha256, mod.id + ' 逻辑模块摘要不符 ' + lg.file);
        }
        check(entries.length === files.size + resources.size + 1, 'ZIP 文件清单不完整');
        const byId = new Map<string, Uint8Array>();
        for (const lg of mod.logic) byId.set(lg.id, files.get(lg.file) as Uint8Array);
        blobs.set(mod, byId);
        return { mod, files };
    }
    // Cheap routing probe so the schema-1 manager can point logic packages at the runtime dialog.
    // Convert runtime metric blocks into schema-1 style packages so the existing indicator/map-layer evaluator consumes them.
    function metricPackages(world: unknown): readonly unknown[] {
        if (!json(world) || !json(world['modRuntime']) || !Array.isArray(world['modRuntime']['metrics'])) return Object.freeze([]);
        const out: unknown[] = [];
        for (const raw of world['modRuntime']['metrics']) {
            if (out.length >= 32) break;
            if (!json(raw) || typeof raw['modId'] !== 'string' || typeof raw['scope'] !== 'string' || !Array.isArray(raw['rows'])) continue;
            const id = 'runtime.' + digestBytes([raw['modId'], raw['moduleKey'] ?? '', out.length]);
            if (!idPattern.test(id) || id.length > 64 || !Array.isArray(raw['rows']) || raw['rows'].length === 0 || raw['rows'].length > 32) continue;
            out.push({ schema: 1, id, name: ('运行时指标 · ' + (raw['moduleKey'] ?? raw['modId'])).slice(0, 100), version: '1.0.0', gameVersions: ['9999.0.0.0'], scope: raw['scope'], system: raw['rows'] });
        }
        return Object.freeze(out);
    }
    async function packageSchema(bytes: Uint8Array): Promise<1 | 2> {
        check(bytes.length > 0 && bytes.length <= MAX_ARCHIVE_BYTES, '模组包为空或超过 2 MiB');
        if (bytes[0] !== 80) {
            let raw: unknown;
            try { raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '')); } catch { throw Error('无法读取模组清单'); }
            return json(raw) && raw['schema'] === PACKAGE_SCHEMA ? 2 : 1;
        }
        check(bytes[1] === 75, 'ZIP 文件头错误');
        const entries = zipEntries(bytes, 33);
        const manifestEntry = entries.find((e) => e.name === 'mod.json');
        check(manifestEntry, 'ZIP 缺少 mod.json');
        check(manifestEntry.size<=65536,'mod.json 超过 64 KiB');
        let raw: unknown;
        try { raw = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readEntry(bytes, manifestEntry))); } catch { throw Error('无法读取模组清单'); }
        return json(raw) && raw['schema'] === PACKAGE_SCHEMA ? 2 : 1;
    }

    Object.assign(G, {
        ModApi: Object.freeze({
            HOST_API, ABI, PACKAGE_SCHEMA, STATE_SCHEMA, PERMISSIONS, PHASES, LIMITS: Object.freeze({
                MAX_MODULES, MAX_MODULE_BYTES, MAX_ARCHIVE_BYTES, MAX_TOTAL_BYTES, MAX_OUTPUT_BYTES: 65536, MAX_INPUT_BYTES: 1048576,
                MAX_MEMORY_PAGES: 64, MAX_INTENTS: 64, MAX_STATE_BYTES: 16384, MAX_ENTITIES: 256, RUN_TIMEOUT_MS: 1500,
            }),
            capabilities, lockFor, prepareWorld, workerFor, validate, validate2, resolve, analyze, unpack: async (bytes: Uint8Array) => (await unpackWithFiles(bytes)).mod,
            zipEntries, readEntry, unpackWithFiles, packageSchema, metricPackages, evaluatePackages, moduleBytes, sha256, digestBytes, stable,
        }),
    });
})(globalThis);
