// Schema 1 metadata shared by the page and classic workers. No package code runs here.
(function (G: typeof globalThis) {
    'use strict';
    type ModRules = Record<string,string>;
    type ModPackage = Readonly<{
        schema: 1; id:string; version:string; name:string; rules:ModRules; gameVersions:readonly string[];
        requires:ModRules; conflicts:readonly string[]; loadAfter:readonly string[];
        author?:string; description?:string; license?:string; homepage?:string;
    }>;
    type ModSpec = {scope:string; type:string; label:string; validate:(v:string)=>boolean; normalize?:(v:unknown)=>unknown};
    const metadata = Object.freeze({author:100, description:500, license:100, homepage:512});
    const fields = new Set([...Object.keys(metadata), 'schema', 'id', 'name', 'version', 'gameVersions', 'requires', 'loadAfter', 'conflicts', 'rules']);
    const version = /^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/;
    const gameVersion = /^\d{1,9}(?:\.\d{1,9}){2,3}$/;
    const id = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;
    const record = (v:unknown): v is Record<string,unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);
    function check(ok:unknown, message:string): asserts ok {
        if (!ok) throw new Error(message);
    }
    function matches(re:RegExp, v:unknown): v is string {
        return typeof v === 'string' && v.length <= 64 && re.test(v);
    }
    function list(values:unknown, re:RegExp, context:string):readonly string[] {
        check(Array.isArray(values) && values.length <= 256 &&
            values.every(v => matches(re, v)) && new Set(values).size === values.length,
            context + ' 格式错误或存在重复项');
        return Object.freeze(values.slice());
    }
    const target = /^\d{1,9}\.\d{1,9}\.(?:\*|\d{1,9}(?:\.(?:\*|\d{1,9}))?)$/;
    const color = (scope:string,label:string) => ({scope,label,type:'color',validate:(v:string) => /^#[a-f0-9]{6}$/i.test(v)});
    const SCHEMA:Readonly<Record<string,ModSpec>> = Object.freeze({
        accent: color('ui','强调色'),
        titleColor: color('ui','世界名称'),
        statsColor: color('ui','世界统计'),
        markerColor: color('map','图标色'),
        roadColor: color('map','陆路颜色'),
        townTint: color('town','城镇色调'),
        marker: {scope:'map',label:'地图图标',type:'bitmap',validate:(v:string) => /^[01]{81}$/.test(v),
            normalize:(v:unknown) => Array.isArray(v) && v.length===9 && v.every(row=>typeof row==='string' && /^[01]{9}$/.test(row)) ? v.join('') : v},
        'preset.*': {scope:'wizard',label:'预设',type:'choice',validate:(v:string) => /^[a-zA-Z0-9.]{1,24}$/.test(v)}
    });
    for (const spec of Object.values(SCHEMA)) Object.freeze(spec);
    function describe(name:string):ModSpec|undefined {
        if (/^preset\.[a-zA-Z]{1,32}$/.test(name)) return SCHEMA['preset.*'];
        return name !== 'preset.*' && Object.hasOwn(SCHEMA,name) ? SCHEMA[name] : undefined;
    }
    const capabilities = () => Object.freeze(Object.keys(SCHEMA));
    function pick(rules:ModRules,...scopes:string[]) {
        return Object.fromEntries(Object.entries(rules).filter(([k]) => scopes.includes(describe(k)?.scope ?? "")));
    }
    function validate(m:unknown):ModPackage {
        check(record(m) && m['schema'] === 1, '仅支持 schema 1，请检查清单或升级游戏客户端');
        for (const field of Object.keys(m))
            check(fields.has(field), '不支持的模组字段 ' + field + '，请检查拼写或升级游戏客户端');
        check(matches(id, m['id']), '无效的模组 ID');
        const key = m['id'];
        check(typeof m['name'] === 'string' && m['name'].trim() && m['name'].length <= 100 && !/[\x00-\x1f\x7f]/.test(m['name']), key + ' 名称无效');
        check(matches(version, m['version']), key + ' 版本无效');
        const info:ModRules = {};
        for (const [field,limit] of Object.entries(metadata)) {
            if (!Object.hasOwn(m,field)) continue;
            const v = m[field];
            check(typeof v==='string' && v.trim() && v.length<=limit && !/[\x00-\x1f\x7f]/.test(v), key+' 无效的 '+field);
            if (field==='homepage') {
                let url;
                try { url = new URL(v); } catch {}
                check(url && /^https?:$/.test(url.protocol) && !url.username && !url.password, key+' 无效的 homepage');
            }
            info[field]=v.trim();
        }
        const input = m['rules'] === undefined ? {} : m['rules'];
        check(record(input), key + ' 规则须为对象');
        const rules:ModRules = {};
        for (const [k,v] of Object.entries(input)) {
            const spec = describe(k);
            const value = spec?.normalize ? spec.normalize(v) : v;
            check(spec, key+' 不支持的扩展字段 '+k+'，请检查拼写或升级游戏客户端');
            check(typeof value==='string' && spec.validate(value), key+' 扩展字段值无效 '+k);
            rules[k]=value;
        }
        const games = list(m['gameVersions'], target, key + ' gameVersions');
        check(games.length, key + ' 未指定游戏版本');
        const deps = m['requires'] === undefined ? {} : m['requires'];
        check(record(deps) && Object.keys(deps).length <= 256, key + ' requires 必须为版本映射');
        for (const [dep, wanted] of Object.entries(deps))
            check(matches(id, dep) && (wanted === '*' || matches(version, wanted)), key + ' 依赖格式错误 ' + dep);
        const refs = (field:string) => list(m[field] === undefined ? [] : m[field], id, key + ' ' + field);
        return Object.freeze({
            ...info, rules: Object.freeze(rules), schema: 1, id: key, name: m['name'].trim(), version: m['version'], gameVersions: games,
            requires: Object.freeze({ ...deps } as ModRules), loadAfter: refs('loadAfter'), conflicts: refs('conflicts')
        });
    }
    function json(text:string) {
        const archive = (G as typeof globalThis & { ModArchive?: {parseJSON(value:string):unknown} }).ModArchive;
        if (!archive) throw Error('缺少模组解析器，请更新游戏客户端');
        return archive.parseJSON(text);
    }
    function parse(text:string) {
        check(typeof text === 'string' && text.length <= 65536 &&
            new TextEncoder().encode(text).length <= 65536, '模组清单须为不超过 64 KiB 的文本');
        return validate(json(text.replace(/^\uFEFF/, '')));
    }
    // Only already embedded schema-1 snapshots can skip the installation version gate.
    const snapshot = Symbol('stored snapshot');
    function resolve(selected:unknown, game:string|typeof snapshot) {
        check(game === snapshot || matches(gameVersion, game), '游戏版本格式错误');
        check(Array.isArray(selected) && selected.length <= 256, '组合最多允许 256 个模组');
        const byId = new Map<string,ModPackage>(), pending = new Map<string,Set<string>>(), result:ModPackage[] = [];
        for (const item of selected) {
            const m = validate(item);
            check(!byId.has(m.id), '组合中存在重复模组 ' + m.id);
            if (game !== snapshot) check(m.gameVersions.some(v => v.endsWith('*') ? game.startsWith(v.slice(0,-1)) : game===v), m.id + ' 不支持游戏版本 ' + game);
            byId.set(m.id, m);
        }
        const conflicts:string[]=[];
        for (const m of byId.values()) {
            for (const other of m.conflicts)
                if(byId.has(other)) conflicts.push(m.id + ' 与 ' + other + ' 互斥');
            for (const [dep, wanted] of Object.entries(m.requires)) {
                const found = byId.get(dep);
                if(!found)conflicts.push(m.id + ' 缺少依赖 ' + dep + ' ' + wanted);
                else if(wanted!=='*' && wanted!==found.version)conflicts.push(
                    m.id + ' 需要 ' + dep + ' ' + wanted + '，当前为 ' + found.version);
            }
            pending.set(m.id, new Set([...Object.keys(m.requires), ...m.loadAfter.filter(k => byId.has(k))]));
        }
        check(!conflicts.length,conflicts.join('\n'));
        while (pending.size) {
            // Map insertion order breaks ties between currently eligible packages.
            let next;
            for (const [key, deps] of pending) {
                if (!deps.size) { next = key; break; }
            }
            if (!next) {
                // Every remaining vertex has a predecessor. Follow one until it repeats.
                const path:string[] = [];
                let key = pending.keys().next().value!;
                while (!path.includes(key)) {
                    path.push(key);
                    key = pending.get(key)!.values().next().value!;
                }
                throw new Error('循环依赖 ' + path.slice(path.indexOf(key)).concat(key).join(' → '));
            }
            result.push(byId.get(next)!);
            pending.delete(next);
            for (const deps of pending.values()) deps.delete(next);
        }
        return Object.freeze(result);
    }
    function analyze(items:unknown, game:string|typeof snapshot) {
        const overrides = [];
        const rules:ModRules = {};
        const owners = new Map<string,string>();
        const ordered = resolve(items, game);
        check(JSON.stringify(ordered).length <= 262144, '组合快照超过容量限制');
        for (const m of ordered) {
            for (const [name, value] of Object.entries(m.rules)) {
                const previous = owners.get(name);
                if (previous) {
                    check(Object.hasOwn(m.requires,previous) || m.loadAfter.includes(previous),
                        m.id + ' 与 ' + previous + ' 重复定义规则 ' + name);
                    overrides.push(Object.freeze({name,from:previous,to:m.id}));
                }
                owners.set(name, m.id);
                rules[name] = value;
            }
        }
        return Object.freeze({rules:Object.freeze(rules), overrides:Object.freeze(overrides)});
    }
    function compile(items:unknown,game:string|typeof snapshot) {
        return analyze(items,game).rules;
    }
    // Read a bounded collection of data files in memory. No paths are extracted.
    async function unpack(bytes:Uint8Array) {
        const decode = (b:Uint8Array) => new TextDecoder('utf-8', {fatal:true}).decode(b);
        check(bytes.length <= 524288, '模组包超过 512 KiB');
        if (bytes[0] !== 80) return parse(decode(bytes));
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
        const u16 = (i:number) => view.getUint16(i,true), u32 = (i:number) => view.getUint32(i,true);
        const end = bytes.length - 22;
        check(end >= 85 && u32(end) === 0x06054b50 && !u32(end+4) && !u16(end+20), 'ZIP 目录错误');
        const count = u16(end+10), directory = u32(end+16);
        check(count && count <= 32 && count === u16(end+8) && directory+u32(end+12)===end, 'ZIP 项数或长度错误');
        const files = new Map<string,string>(), ranges:number[][] = [];
        let c = directory, total = 0;
        for(let i=0;i<count;i++) {
            check(c+46<=end && u32(c)===0x02014b50 && !u16(c+34), '无效的 ZIP 文件目录');
            const off=u32(c+42), len=u16(c+28), size=u32(c+24), packed=u32(c+20);
            const next=c+46+len+u16(c+30)+u16(c+32);
            check(next<=end && off+30<=directory && u32(off)===0x04034b50,'ZIP 文件头错误');
            const name=decode(bytes.subarray(c+46,c+46+len));
            check(/^(mod|[a-z][a-z0-9-]{0,31})\.json$/.test(name) && !files.has(name) &&
                len===u16(off+26) && name===decode(bytes.subarray(off+30,off+30+len)), 'ZIP 根目录文件名无效或重复');
            const method=u16(c+10), flags=u16(c+8), start=off+30+len+u16(off+28);
            total+=size;
            check(size<=65536 && total<=262144 && start+packed<=directory &&
                !(flags & ~2054) && flags===u16(off+6) && [0,8].includes(method) && method===u16(off+8) &&
                size===u32(off+22) && packed===u32(off+18) && u32(off+14)===u32(c+16),'不支持的 ZIP 或容量超限');
            ranges.push([off,start+packed]);
            let data=bytes.subarray(start,start+packed);
            if(method===8){
                const stream=new Blob([new Uint8Array(data)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
                const reader=stream.getReader();
                data=new Uint8Array(size);
                let n=0;
                for(;;){
                    const {done,value}=await reader.read();
                    if(done)break;
                    if(n+value.length>size){await reader.cancel();throw Error('解压超限');}
                    data.set(value,n);
                    n+=value.length;
                }
                check(n===size,'ZIP 长度错误');
            }
            let crc=-1;
            for(const b of data){
                crc^=b;
                for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
            }
            check(data.length===size && (~crc>>>0)===u32(c+16),'ZIP 校验失败');
            files.set(name,decode(data));
            c=next;
        }
        ranges.sort((a,b)=>a[0]-b[0]);
        check(c===end && ranges.every(([start],i)=>start===(i?ranges[i-1][1]:0)) &&
            ranges[count-1][1]===directory && files.has('mod.json'),'ZIP 缺少 mod.json 或区间异常');
        const manifest=json(files.get('mod.json')!);
        check(record(manifest),'清单须为对象');
        // Schema 1 reserves subdirectories for future formats. Only root JSON rule fragments are accepted.
        const combined=Object.create(null);
        for(const [name,text] of files){
            const fragment=name==='mod.json' ? (manifest['rules']===undefined ? {} : manifest['rules']) : json(text);
            check(record(fragment),name+' 需要对象');
            for(const [key,value] of Object.entries(fragment)){
                check(!Object.hasOwn(combined,key),name+' 重复定义 '+key);
                combined[key]=value;
            }
        }
        return validate({...manifest,rules:combined});
    }
    // Only built-in wizard choices may be preset. Never write arbitrary paths.
    function presets(rules:ModRules, questions:{id:string;o:string[][]}[]) {
        const values:ModRules = {};
        for (const [k,v] of Object.entries(rules)) {
            if (describe(k)?.type !== 'choice') continue;
            const id = k.slice(7);
            const question = questions.find(q => q.id === id);
            check(question?.o.some(option => option[0] === v), '无效向导选项 '+id+' '+v);
            values[id] = v;
        }
        return values;
    }
    function restore(items:unknown) {
        check(Array.isArray(items) && items.length > 0, '模组快照不能为空');
        return compile(items, snapshot);
    }
    function equivalent(a:unknown,b:unknown) {
        const stable = (value:unknown) => JSON.stringify(value, (_,v) => record(v)
            ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);
        return stable(a) === stable(b);
    }
    Object.assign(G, {ModManifest: Object.freeze({ SCHEMA, capabilities, describe, pick, analyze, restore, equivalent, validate, parse, resolve, compile, unpack, presets })});
})(globalThis);
